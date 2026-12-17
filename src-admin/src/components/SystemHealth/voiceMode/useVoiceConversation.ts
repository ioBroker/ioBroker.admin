/**
 * The conversation of the voice mode, like a call: Mio listens, the user speaks, Mio thinks, answers aloud and listens
 * again, until the user ends it, switches the microphone off or says nothing for a while.
 *
 * Everything runs where the voice mode is shown: in admin, or on the HTTPS page of the admin adapter. Only `backend`
 * differs.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { listenHere, speak, yesOrNo, type Heard, type Listening } from '../voice';
import type { MioBackend, Proposal, Turn, VoiceListenMode, VoiceTexts } from './types';

export type VoicePhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'repairing';

export interface VoiceConversation {
    phase: VoicePhase;
    muted: boolean;
    /** What the microphone hears right now */
    interim: string;
    /** What the user said or typed last */
    said: string;
    /** What Mio answered last */
    answer: string;
    /** The repairs that Mio proposes, waiting for a yes or no */
    proposals: Proposal[];
    error: string;
    /** Mio was tapped: start listening, or stop him talking */
    tap: () => void;
    /** Stop talking and do not listen: the user wants quiet */
    stop: () => void;
    toggleMute: () => void;
    /** A typed message */
    send: (text: string) => void;
    /** The answer to the proposed repairs, by a click */
    decide: (yes: boolean) => void;
}

interface Options {
    backend: MioBackend;
    /** The language of the speech, e.g. `de` or `zh-CN` */
    lang: string;
    mode: VoiceListenMode;
    texts: VoiceTexts;
    /** Start listening at once: only when the page was opened by a click, which lets it speak too */
    autoStart?: boolean;
}

/** At most this many turns go along with a question */
const HISTORY = 12;
/** After this many listenings without a word, Mio waits until he is tapped */
const SILENT_ROUNDS = 3;

export function useVoiceConversation({ backend, lang, mode, texts, autoStart }: Options): VoiceConversation {
    const [phase, setPhase] = useState<VoicePhase>('idle');
    const [muted, setMuted] = useState(false);
    const [interim, setInterim] = useState('');
    const [said, setSaid] = useState('');
    const [answer, setAnswer] = useState('');
    const [proposals, setProposals] = useState<Proposal[]>([]);
    const [error, setError] = useState('');

    // the callbacks below run from events of the browser: they read the latest of everything here
    const latest = useRef({ backend, lang, mode, texts });
    latest.current = { backend, lang, mode, texts };
    const alive = useRef(true);
    const mutedNow = useRef(false);
    const phaseNow = useRef<VoicePhase>('idle');
    const listening = useRef<Listening | null>(null);
    const stopSpeaking = useRef<(() => void) | null>(null);
    const history = useRef<Turn[]>([]);
    const pending = useRef<Proposal[]>([]);
    const silent = useRef(0);
    // every step gets a number: an answer to an older step, e.g. after the user interrupted, is dropped
    const step = useRef(0);

    const show = useCallback((value: VoicePhase): void => {
        phaseNow.current = value;
        setPhase(value);
    }, []);

    /** Stop listening and talking; what runs still is dropped when it ends */
    const quiet = useCallback((): number => {
        step.current++;
        listening.current?.stop();
        listening.current = null;
        stopSpeaking.current?.();
        stopSpeaking.current = null;
        return step.current;
    }, []);

    const propose = useCallback((list: Proposal[]): void => {
        pending.current = list;
        setProposals(list);
    }, []);

    /** What was said, for the brain with the next question: a yes and the repair too */
    const remember = useCallback((user: string, reply: string): void => {
        history.current = [
            ...history.current,
            { role: 'user' as const, content: user },
            { role: 'assistant' as const, content: reply },
        ].slice(-HISTORY);
    }, []);

    // set below: listening, asking and talking call each other
    const listenRef = useRef<() => void>(() => {});

    /** Say something, then listen again */
    const say = useCallback(
        (text: string): void => {
            const id = quiet();
            setAnswer(text);
            show('speaking');
            stopSpeaking.current = speak(text, latest.current.lang, stopped => {
                if (id !== step.current) {
                    return;
                }
                stopSpeaking.current = null;
                // stopped by a tap: the tap decides what comes next
                if (alive.current && !stopped) {
                    listenRef.current();
                }
            });
        },
        [quiet, show],
    );

    const fail = useCallback(
        (e: unknown): void => {
            const { texts: tx } = latest.current;
            const message = e instanceof Error ? e.message : String(e);
            setError(
                message === 'no-recognition'
                    ? tx.noRecognition
                    : message === 'not-allowed' || message === 'service-not-allowed' || message === 'NotAllowedError'
                      ? tx.microphoneBlocked
                      : message,
            );
            show('idle');
        },
        [show],
    );

    const repair = useCallback(
        (list: Proposal[], user: string): void => {
            const id = quiet();
            propose([]);
            show('repairing');
            latest.current.backend.repair(list.map(item => item.id)).then(
                result => {
                    if (id !== step.current || !alive.current) {
                        return;
                    }
                    const { texts: tx } = latest.current;
                    const reply = result.errors.length
                        ? tx.repairFailed.replace('%s', result.errors[0])
                        : tx.repaired.replace('%s', String(result.fixed));
                    remember(user, reply);
                    say(reply);
                },
                e => id === step.current && fail(e),
            );
        },
        [quiet, propose, show, say, fail, remember],
    );

    const ask = useCallback(
        (text: string): void => {
            const id = quiet();
            setAnswer('');
            show('thinking');
            latest.current.backend.ask(text, history.current.slice(-HISTORY)).then(
                reply => {
                    if (id !== step.current || !alive.current) {
                        return;
                    }
                    remember(text, reply.answer);
                    propose(reply.proposals);
                    say(reply.answer || latest.current.texts.noAnswer);
                },
                e => id === step.current && fail(e),
            );
        },
        [quiet, show, propose, say, fail, remember],
    );

    /** What the user said or typed: a yes or no to the proposed repairs, or a question */
    const handle = useCallback(
        (text: string): void => {
            silent.current = 0;
            setSaid(text);
            setInterim('');
            setError('');
            const open = pending.current;
            if (open.length) {
                const decision = yesOrNo(text);
                const { texts: tx } = latest.current;
                if (decision === 'yes') {
                    if (open.some(item => item.deletes)) {
                        say(tx.deleteByClick);
                    } else {
                        repair(open, text);
                    }
                    return;
                }
                propose([]);
                if (decision === 'no') {
                    remember(text, tx.alright);
                    say(tx.alright);
                    return;
                }
            }
            ask(text);
        },
        [say, repair, propose, ask, remember],
    );

    const heard = useCallback(
        (what: Heard): void => {
            if (what.text) {
                handle(what.text);
                return;
            }
            const id = quiet();
            show('thinking');
            latest.current.backend.transcribe(what.audio!).then(
                text => {
                    if (id !== step.current || !alive.current) {
                        return;
                    }
                    if (text) {
                        handle(text);
                    } else {
                        listenRef.current();
                    }
                },
                e => id === step.current && fail(e),
            );
        },
        [handle, quiet, show, fail],
    );

    const listen = useCallback((): void => {
        if (!alive.current || mutedNow.current) {
            show('idle');
            return;
        }
        const id = quiet();
        setInterim('');
        setError('');
        show('listening');
        const { mode: m, lang: l } = latest.current;
        const running = listenHere(m, l, setInterim);
        listening.current = running;
        running.result.then(
            what => {
                if (id === step.current) {
                    listening.current = null;
                    heard(what);
                }
            },
            (e: unknown) => {
                if (id !== step.current) {
                    return;
                }
                listening.current = null;
                const message = e instanceof Error ? e.message : String(e);
                if (message === 'no-speech' || message === 'aborted') {
                    // nobody said anything: listen on for a while, then wait for a tap
                    silent.current++;
                    if (silent.current < SILENT_ROUNDS) {
                        listenRef.current();
                    } else {
                        setInterim('');
                        show('idle');
                    }
                    return;
                }
                fail(e);
            },
        );
    }, [quiet, show, heard, fail]);
    listenRef.current = listen;

    const tap = useCallback((): void => {
        const current = phaseNow.current;
        if (current === 'listening') {
            quiet();
            show('idle');
        } else if (current === 'speaking' || current === 'idle') {
            silent.current = 0;
            if (mutedNow.current) {
                mutedNow.current = false;
                setMuted(false);
            }
            listen();
        }
    }, [quiet, show, listen]);

    const stop = useCallback((): void => {
        if (phaseNow.current === 'speaking') {
            quiet();
            show('idle');
        }
    }, [quiet, show]);

    const toggleMute = useCallback((): void => {
        const value = !mutedNow.current;
        mutedNow.current = value;
        setMuted(value);
        if (value && phaseNow.current === 'listening') {
            quiet();
            show('idle');
        } else if (!value && phaseNow.current === 'idle') {
            silent.current = 0;
            listen();
        }
    }, [quiet, show, listen]);

    const send = useCallback(
        (text: string): void => {
            const message = text.trim();
            if (message) {
                quiet();
                handle(message);
            }
        },
        [quiet, handle],
    );

    const decide = useCallback(
        (yes: boolean): void => {
            const open = pending.current;
            const { texts: tx } = latest.current;
            if (yes && open.length) {
                repair(open, tx.yesRepair);
            } else {
                propose([]);
                remember(tx.no, tx.alright);
                say(tx.alright);
            }
        },
        [repair, propose, say, remember],
    );

    useEffect(() => {
        alive.current = true;
        if (autoStart) {
            listenRef.current();
        }
        return () => {
            alive.current = false;
            quiet();
        };
        // only when the voice mode opens and closes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return { phase, muted, interim, said, answer, proposals, error, tap, stop, toggleMute, send, decide };
}
