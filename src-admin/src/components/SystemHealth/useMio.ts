/**
 * The conversation with Mio in his speech bubble on the health page: typed questions, "Ask Mio" on a finding, the
 * answer of the admin adapter (`admin:mio`) and the repairs that Mio proposes. Talking is the voice mode
 * (`voiceMode/`), like a call.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminConnection } from '@iobroker/gui-components';
import type { HealthFigure } from '../../helpers/adminSettings';
import { sendPushRequest } from '@/helpers/pushRequest';
import type { Item, Translate } from './messages';
import { yesOrNo } from './voice';
import { setLocationHash } from '../../helpers/locationHash';

export type MioPhase = 'idle' | 'thinking';

interface Turn {
    role: 'user' | 'assistant';
    content: string;
}

interface Options {
    socket: AdminConnection;
    lang: ioBroker.Languages;
    t: Translate;
    /** What the page shows, for the brain of Mio */
    context: () => string;
    /** The findings with these IDs that the page can repair */
    fixable: (ids: string[]) => Item[];
    /** The user wants these repairs: the dialog of the repairs shows what changes and does them */
    onRepair: (items: Item[]) => void;
    /** Without Mio: the AI does not speak as the cat */
    plain?: boolean;
    /** The AI speaks as Iobix, not as Mio */
    figure?: 'iobi';
}

export interface MioTalk {
    phase: MioPhase;
    /** A conversation is open */
    open: boolean;
    /** What the user asked last */
    heard: string;
    /** What Mio answered last */
    answer: string;
    error: string;
    /** The repairs that Mio proposes, waiting for a yes or no */
    proposals: Item[];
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
/** At most this many turns go along with a question */
const HISTORY = 12;

/**
 * The language for the speech recognition and the voice, e.g. `zh-CN`
 *
 * @param lang the language of admin
 */
export function speechLang(lang: ioBroker.Languages): string {
    return lang === 'zh-cn' ? 'zh-CN' : lang;
}

/**
 * Send a command to Mio in the admin adapter
 *
 * @param socket the connection
 * @param message the command and what goes with it
 * @param timeout how long to wait
 */
export async function requestMio<T>(
    socket: AdminConnection,
    message: Record<string, unknown>,
    timeout: number,
): Promise<T> {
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

export function useMio({ socket, lang, t, context, fixable, onRepair, plain, figure }: Options): MioTalk {
    const [phase, setPhase] = useState<MioPhase>('idle');
    const [open, setOpen] = useState(false);
    const [heard, setHeard] = useState('');
    const [answer, setAnswer] = useState('');
    const [error, setError] = useState('');
    const [proposals, setProposals] = useState<Item[]>([]);
    const history = useRef<Turn[]>([]);
    const proposed = useRef<Item[]>([]);
    // the latest of everything the callbacks below use
    const latest = useRef({ socket, lang, t, context, fixable, onRepair, plain, figure });
    latest.current = { socket, lang, t, context, fixable, onRepair, plain, figure };
    const mounted = useRef(true);
    // an answer to a conversation that was ended comes too late
    const conversation = useRef(0);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    const propose = useCallback((items: Item[]): void => {
        proposed.current = items;
        setProposals(items);
    }, []);

    const ask = useCallback(
        (text: string): void => {
            const question = text.trim();
            if (!question) {
                return;
            }
            setOpen(true);
            setHeard(question);
            setError('');
            const { t: tr, onRepair: repair } = latest.current;
            // a yes or no to proposed repairs: the dialog of the repairs shows what changes
            const items = proposed.current;
            const decision = items.length ? yesOrNo(question) : null;
            if (decision) {
                propose([]);
                if (decision === 'yes') {
                    repair(items);
                    setAnswer(tr('Fine! The dialog in admin shows what I change.'));
                } else {
                    setAnswer(tr('Alright, I leave it as it is.'));
                }
                return;
            }
            propose([]);
            setAnswer('');
            setPhase('thinking');
            const id = conversation.current;
            const { socket: s, context: ctx, fixable: canRepair, lang: l, plain: p, figure: f } = latest.current;
            requestMio<{ answer: string; fixes?: string[]; clientActions?: { type?: string; hash?: string }[] }>(
                s,
                {
                    cmd: 'ask',
                    text: question,
                    history: history.current.slice(-HISTORY),
                    context: ctx(),
                    lang: l,
                    plain: p,
                    figure: f,
                },
                ASK_TIMEOUT,
            ).then(
                result => {
                    if (!mounted.current || id !== conversation.current) {
                        return;
                    }
                    history.current = [
                        ...history.current,
                        { role: 'user' as const, content: question },
                        { role: 'assistant' as const, content: result.answer },
                    ].slice(-HISTORY);
                    propose(canRepair(result.fixes || []));
                    setAnswer(result.answer || latest.current.t('Mio has no answer'));
                    setPhase('idle');
                    const navigate = result.clientActions?.find(action => action.type === 'navigate' && action.hash);
                    if (navigate?.hash) {
                        setLocationHash(navigate.hash);
                    }
                },
                (e: unknown) => {
                    if (mounted.current && id === conversation.current) {
                        setError(e instanceof Error ? e.message : String(e));
                        setPhase('idle');
                    }
                },
            );
        },
        [propose],
    );

    const decide = useCallback(
        (yes: boolean): void => {
            const items = proposed.current;
            propose([]);
            if (yes && items.length) {
                latest.current.onRepair(items);
            }
        },
        [propose],
    );

    const close = useCallback((): void => {
        conversation.current++;
        history.current = [];
        propose([]);
        setOpen(false);
        setHeard('');
        setAnswer('');
        setError('');
        setPhase('idle');
    }, [propose]);

    const write = useCallback((): void => setOpen(true), []);

    return { phase, open, heard, answer, error, proposals, write, ask, decide, close };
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
 * @param figure who shows the system status: the AI speaks as Mio, as Iobix or, without a figure, as neither
 */
export function useMioSummary(
    socket: AdminConnection,
    lang: ioBroker.Languages,
    context: string | null,
    figure: HealthFigure = 'mio',
): MioSummary {
    // said by Mio, by Iobix or in plain words, the same state is another summary
    const key = context === null ? null : `${figure}\n${context}`;
    const [result, setResult] = useState<{ key: string; text: string } | null>(null);
    const [asked, setAsked] = useState('');
    // an answer for a state that is gone, e.g. after a repair, comes too late
    const current = useRef(key);
    current.current = key;

    useEffect(() => {
        if (!key || !context || result?.key === key) {
            return undefined;
        }
        const timer = setTimeout(() => {
            setAsked(key);
            requestMio<{ summary?: string }>(
                socket,
                {
                    cmd: 'summary',
                    context,
                    lang,
                    plain: figure === 'none',
                    figure: figure === 'iobi' ? figure : undefined,
                },
                ASK_TIMEOUT,
            ).then(
                answer => {
                    if (current.current === key) {
                        setResult({ key, text: answer.summary || '' });
                    }
                },
                () => {
                    // no AI, or it failed: Mio says what he always says
                    if (current.current === key) {
                        setResult({ key, text: '' });
                    }
                },
            );
        }, SUMMARY_DELAY);
        return () => clearTimeout(timer);
    }, [socket, lang, key, context, figure, result?.key]);

    return key && result?.key === key ? { text: result.text, busy: false } : { text: '', busy: !!key && asked === key };
}
