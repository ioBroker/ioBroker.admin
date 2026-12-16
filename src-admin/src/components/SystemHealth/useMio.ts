/**
 * The conversation with Mio on the health page: listen, ask the admin adapter (`admin:mio`), read the answer aloud,
 * and the repairs that Mio proposes.
 *
 * The page listens itself in a secure context (HTTPS, localhost). Over plain HTTP, the admin adapter starts an HTTPS
 * page and the page opens it in a window of its own: that window listens and sends what it heard here with
 * `postMessage`. The answers are read aloud here: the voice of the browser works over HTTP too.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminConnection } from '@iobroker/gui-components';
import { sendPushRequest } from '@/helpers/pushRequest';
import type { Item, Translate } from './messages';
import type { VoiceSettings } from './types';
import { canListenHere, listenHere, speak, toBase64, yesOrNo, type Heard, type Listening } from './voice';

export type MioPhase = 'idle' | 'opening' | 'listening' | 'thinking' | 'speaking';

interface Turn {
    role: 'user' | 'assistant';
    content: string;
}

interface Options {
    socket: AdminConnection;
    lang: ioBroker.Languages;
    t: Translate;
    voice: VoiceSettings;
    /** What the page shows, for the brain of Mio */
    context: () => string;
    /** The findings with these IDs that the page can repair */
    fixable: (ids: string[]) => Item[];
    /** The user wants these repairs: the dialog of the repairs shows what changes and does them */
    onRepair: (items: Item[]) => void;
}

export interface MioTalk {
    phase: MioPhase;
    /** A conversation is open */
    open: boolean;
    /** What Mio heard last */
    heard: string;
    /** What Mio answered last */
    answer: string;
    error: string;
    /** A hint, e.g. about the certificate of the window for the microphone */
    hint: string;
    /** The repairs that Mio proposes, waiting for a yes or no */
    proposals: Item[];
    /** The microphone: listen, or stop listening */
    talk: () => void;
    /** Open the conversation, to type */
    write: () => void;
    /** A typed question */
    ask: (text: string) => void;
    /** The answer to the proposed repairs */
    decide: (yes: boolean) => void;
    /** End the conversation */
    close: () => void;
}

/** How long the AI may take for an answer, the tools included */
const ASK_TIMEOUT = 3 * 60_000;
const SERVER_TIMEOUT = 30_000;
/** At most this many turns go along with a question */
const HISTORY = 12;

/** The language for the speech recognition and the voice, e.g. `zh-CN` */
function speechLang(lang: ioBroker.Languages): string {
    return lang === 'zh-cn' ? 'zh-CN' : lang;
}

/**
 * Send a command to Mio in the admin adapter
 *
 * @param socket the connection
 * @param message the command and what goes with it
 * @param timeout how long to wait
 */
async function requestMio<T>(socket: AdminConnection, message: Record<string, unknown>, timeout: number): Promise<T> {
    const instance = await socket.getCurrentInstance();
    const result = await sendPushRequest<(T & { error?: string }) | null>(
        socket,
        instance,
        'admin:mio',
        message,
        timeout,
    );
    if (!result || result.error) {
        throw new Error(result?.error || 'No answer from admin');
    }
    return result;
}

/** The host for a URL, an IPv6 address in brackets */
function urlHost(): string {
    const host = window.location.hostname;
    return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

export function useMio({ socket, lang, t, voice, context, fixable, onRepair }: Options): MioTalk {
    const [phase, setPhase] = useState<MioPhase>('idle');
    const [open, setOpen] = useState(false);
    const [heard, setHeard] = useState('');
    const [answer, setAnswer] = useState('');
    const [error, setError] = useState('');
    const [hint, setHint] = useState('');
    const [proposals, setProposals] = useState<Item[]>([]);
    const history = useRef<Turn[]>([]);
    const proposed = useRef<Item[]>([]);
    const listening = useRef<Listening | null>(null);
    const stopSpeaking = useRef<(() => void) | null>(null);
    const popup = useRef<Window | null>(null);
    const popupOrigin = useRef('');
    const popupReady = useRef(false);
    // the latest of everything the callbacks below use: they are called from events of the window and the browser
    const latest = useRef({ socket, lang, t, voice, context, fixable, onRepair });
    latest.current = { socket, lang, t, voice, context, fixable, onRepair };
    const mounted = useRef(true);

    const mode = voice.stt === 'browser' ? 'browser' : 'record';

    const request = useCallback(
        <T>(message: Record<string, unknown>, timeout: number): Promise<T> =>
            requestMio<T>(latest.current.socket, message, timeout),
        [],
    );

    /** Tell the window of the microphone what Mio does */
    const toPopup = useCallback((message: Record<string, unknown>): void => {
        const w = popup.current;
        if (w && !w.closed && popupReady.current) {
            w.postMessage(message, popupOrigin.current);
        }
    }, []);

    const setPhaseEverywhere = useCallback(
        (value: MioPhase, text?: string): void => {
            setPhase(value);
            toPopup({ type: 'mio-voice-state', phase: value, ...(text !== undefined ? { text } : {}) });
        },
        [toPopup],
    );

    const fail = useCallback(
        (e: unknown): void => {
            const message = e instanceof Error ? e.message : String(e);
            const { t: tr } = latest.current;
            setError(
                message === 'no-speech'
                    ? tr('Mio did not hear anything')
                    : message === 'no-recognition'
                      ? tr('This browser has no speech recognition. Choose another one in the settings of Mio.')
                      : message,
            );
            setPhaseEverywhere('idle');
        },
        [setPhaseEverywhere],
    );

    /** Read aloud, then maybe listen again */
    const say = useCallback(
        (text: string, then?: () => void): void => {
            setAnswer(text);
            setPhaseEverywhere('speaking', text);
            stopSpeaking.current?.();
            stopSpeaking.current = speak(text, speechLang(latest.current.lang), stopped => {
                stopSpeaking.current = null;
                if (mounted.current) {
                    setPhaseEverywhere('idle');
                    // stopped by the user, who does something else now
                    if (!stopped) {
                        then?.();
                    }
                }
            });
        },
        [setPhaseEverywhere],
    );

    // set below: listening and asking call each other
    const listenRef = useRef<() => void>(() => {});

    const askBrain = useCallback(
        (text: string): void => {
            const { context: ctx, fixable: canRepair, lang: l } = latest.current;
            setHeard(text);
            setError('');
            setPhaseEverywhere('thinking');
            request<{ answer: string; fixes?: string[]; clientActions?: { type?: string; hash?: string }[] }>(
                { cmd: 'ask', text, history: history.current.slice(-HISTORY), context: ctx(), lang: l },
                ASK_TIMEOUT,
            )
                .then(result => {
                    if (!mounted.current) {
                        return;
                    }
                    history.current = [
                        ...history.current,
                        { role: 'user' as const, content: text },
                        { role: 'assistant' as const, content: result.answer },
                    ].slice(-HISTORY);
                    const items = canRepair(result.fixes || []);
                    proposed.current = items;
                    setProposals(items);
                    const navigate = result.clientActions?.find(action => action.type === 'navigate' && action.hash);
                    say(result.answer || latest.current.t('Mio has no answer'), () => {
                        if (navigate?.hash) {
                            window.location.hash = navigate.hash;
                        } else if (items.length) {
                            // a yes or no is expected now
                            listenRef.current();
                        }
                    });
                })
                .catch(fail);
        },
        [request, say, fail, setPhaseEverywhere],
    );

    /** What the microphone heard: a yes or no to proposed repairs, or a question */
    const onHeard = useCallback(
        (what: Heard): void => {
            setPhaseEverywhere('thinking');
            const text = what.text
                ? Promise.resolve(what.text)
                : request<{ text: string }>(
                      {
                          cmd: 'transcribe',
                          audio: toBase64(what.audio!.data),
                          mime: what.audio!.mime,
                          lang: speechLang(latest.current.lang),
                      },
                      ASK_TIMEOUT,
                  ).then(result => result.text);
            text.then(said => {
                if (!mounted.current) {
                    return;
                }
                if (!said) {
                    fail(new Error('no-speech'));
                    return;
                }
                const items = proposed.current;
                const decision = items.length ? yesOrNo(said) : null;
                if (decision) {
                    setHeard(said);
                    proposed.current = [];
                    setProposals([]);
                    const { t: tr, onRepair: repair } = latest.current;
                    if (decision === 'yes') {
                        repair(items);
                        say(tr('Fine! The dialog in admin shows what I change.'));
                    } else {
                        say(tr('Alright, I leave it as it is.'));
                    }
                    return;
                }
                proposed.current = [];
                setProposals([]);
                askBrain(said);
            }, fail);
        },
        [request, askBrain, fail, say, setPhaseEverywhere],
    );

    /** Open the window of the microphone on the HTTPS page of admin. Must be called on the click: else it is blocked */
    const openPopup = useCallback((): void => {
        const { t: tr } = latest.current;
        const w = window.open('', 'mio-voice', 'popup,width=440,height=620');
        if (!w) {
            fail(new Error(tr('The browser blocked the window for the microphone. Allow pop-ups for admin.')));
            return;
        }
        popup.current = w;
        popupReady.current = false;
        setPhase('opening');
        setHint(
            tr(
                'A window opens for the microphone, because admin runs without HTTPS. If the browser warns about the certificate: it is the self-signed certificate of ioBroker, choose "Advanced" and continue.',
            ),
        );
        request<{ port: number }>({ cmd: 'server' }, SERVER_TIMEOUT).then(
            ({ port }) => {
                const origin = `https://${urlHost()}:${port}`;
                popupOrigin.current = origin;
                w.location.href = `${origin}/mio-voice?origin=${encodeURIComponent(window.location.origin)}&lang=${encodeURIComponent(speechLang(latest.current.lang))}`;
            },
            e => {
                w.close();
                setHint('');
                fail(e);
            },
        );
    }, [request, fail]);

    const listen = useCallback((): void => {
        setOpen(true);
        setError('');
        stopSpeaking.current?.();
        if (!canListenHere()) {
            const w = popup.current;
            if (w && !w.closed && popupReady.current) {
                w.postMessage({ type: 'mio-voice-listen' }, popupOrigin.current);
                w.focus();
            } else {
                openPopup();
            }
            return;
        }
        setHeard('');
        setPhase('listening');
        const running = listenHere(mode, speechLang(latest.current.lang), setHeard);
        listening.current = running;
        running.result.then(
            what => {
                listening.current = null;
                onHeard(what);
            },
            e => {
                listening.current = null;
                fail(e);
            },
        );
    }, [mode, openPopup, onHeard, fail]);
    listenRef.current = listen;

    const talk = useCallback((): void => {
        if (phase === 'listening') {
            if (listening.current) {
                listening.current.stop();
            } else {
                toPopup({ type: 'mio-voice-stop' });
            }
            return;
        }
        listen();
    }, [phase, listen, toPopup]);

    // the messages of the window of the microphone
    useEffect(() => {
        const onMessage = (event: MessageEvent): void => {
            if (!popup.current || event.source !== popup.current || event.origin !== popupOrigin.current) {
                return;
            }
            const data = event.data as {
                type?: string;
                text?: string;
                mime?: string;
                data?: ArrayBuffer;
                error?: string;
            };
            const { t: tr, lang: l, voice: v } = latest.current;
            switch (data?.type) {
                case 'mio-voice-ready':
                    popupReady.current = true;
                    setHint('');
                    popup.current.postMessage(
                        {
                            type: 'mio-voice-init',
                            lang: speechLang(l),
                            mode: v.stt === 'browser' ? 'browser' : 'record',
                            texts: {
                                title: tr('Talk to Mio'),
                                talk: tr('Tap and speak'),
                                listening: tr('Listening... tap to stop'),
                                thinking: tr('Mio is thinking...'),
                                speaking: tr('Mio is speaking...'),
                                noRecognition: tr(
                                    'This browser has no speech recognition. Choose another one in the settings of Mio.',
                                ),
                                noRecorder: tr('This browser cannot record here.'),
                                lost: tr('The page of admin was closed. You can close this window.'),
                            },
                        },
                        popupOrigin.current,
                    );
                    popup.current.postMessage({ type: 'mio-voice-listen' }, popupOrigin.current);
                    break;
                case 'mio-voice-listening':
                    setHeard('');
                    setError('');
                    setPhase('listening');
                    break;
                case 'mio-voice-text':
                    if (typeof data.text === 'string') {
                        onHeard({ text: data.text });
                    }
                    break;
                case 'mio-voice-audio':
                    if (data.data instanceof ArrayBuffer) {
                        onHeard({ audio: { mime: data.mime || 'audio/webm', data: data.data } });
                    }
                    break;
                case 'mio-voice-error':
                    fail(new Error(data.error || 'error'));
                    break;
            }
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [onHeard, fail]);

    // leaving the page ends the conversation
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            listening.current?.stop();
            stopSpeaking.current?.();
            const w = popup.current;
            if (w && !w.closed) {
                w.close();
            }
        };
    }, []);

    const ask = useCallback(
        (text: string): void => {
            const question = text.trim();
            if (question) {
                setOpen(true);
                stopSpeaking.current?.();
                onHeard({ text: question });
            }
        },
        [onHeard],
    );

    const decide = useCallback(
        (yes: boolean): void => {
            const items = proposed.current;
            proposed.current = [];
            setProposals([]);
            listening.current?.stop();
            toPopup({ type: 'mio-voice-stop' });
            if (yes && items.length) {
                latest.current.onRepair(items);
            }
        },
        [toPopup],
    );

    const close = useCallback((): void => {
        listening.current?.stop();
        stopSpeaking.current?.();
        const w = popup.current;
        if (w && !w.closed) {
            w.close();
        }
        popup.current = null;
        popupReady.current = false;
        history.current = [];
        proposed.current = [];
        setProposals([]);
        setOpen(false);
        setHeard('');
        setAnswer('');
        setError('');
        setHint('');
        setPhase('idle');
    }, []);

    const write = useCallback((): void => setOpen(true), []);

    return { phase, open, heard, answer, error, hint, proposals, talk, write, ask, decide, close };
}

/** The findings come one after another: the summary is asked when what the page shows stays the same this long */
const SUMMARY_DELAY = 2000;

export interface MioSummary {
    /** What the AI said about what the page shows now; empty without findings, AI or when switched off */
    text: string;
    /** The AI is asked */
    busy: boolean;
}

/**
 * What the AI says about the state of the system after a check. The admin adapter keeps the summary of each state, so
 * another page or a reload does not ask the AI again
 *
 * @param socket the connection
 * @param lang the language of the user
 * @param context what the page shows, as for the questions; null while it checks, without findings or when switched off
 */
export function useMioSummary(socket: AdminConnection, lang: ioBroker.Languages, context: string | null): MioSummary {
    const [result, setResult] = useState<{ context: string; text: string } | null>(null);
    const [asked, setAsked] = useState('');
    // an answer for a state that is gone, e.g. after a repair, comes too late
    const current = useRef(context);
    current.current = context;

    useEffect(() => {
        if (!context || result?.context === context) {
            return undefined;
        }
        const timer = setTimeout(() => {
            setAsked(context);
            requestMio<{ summary?: string }>(socket, { cmd: 'summary', context, lang }, ASK_TIMEOUT).then(
                answer => {
                    if (current.current === context) {
                        setResult({ context, text: answer.summary || '' });
                    }
                },
                () => {
                    // no AI, or it failed: Mio says what he always says
                    if (current.current === context) {
                        setResult({ context, text: '' });
                    }
                },
            );
        }, SUMMARY_DELAY);
        return () => clearTimeout(timer);
    }, [socket, lang, context, result?.context]);

    return context && result?.context === context
        ? { text: result.text, busy: false }
        : { text: '', busy: !!context && asked === context };
}
