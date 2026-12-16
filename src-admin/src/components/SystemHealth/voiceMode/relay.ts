/**
 * The HTTPS page of Mio, seen from admin: when admin runs over plain HTTP, the browser gives the microphone only to a
 * secure page. The admin adapter starts its HTTPS server for that (`admin:mio` `{cmd: 'server'}`), and admin opens the
 * page in a tab of its own. The page asks through this one (see `page.tsx`): only the tab that was opened here, with
 * the origin of the server, is answered.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminConnection } from '@iobroker/gui-components';
import { requestMio, speechLang } from '../useMio';
import type { MioBackend, VoiceListenMode, VoiceTexts } from './types';

export type RelayState = 'closed' | 'opening' | 'open';

export interface VoiceRelay {
    state: RelayState;
    error: string;
    /** Open the page in a tab: must be called on a click, else the browser blocks it */
    open: () => void;
    /** Bring the tab to the front */
    show: () => void;
    /** End the conversation: the tab closes */
    close: () => void;
}

interface Options {
    socket: AdminConnection;
    backend: MioBackend;
    lang: ioBroker.Languages;
    mode: VoiceListenMode;
    texts: VoiceTexts;
}

const SERVER_TIMEOUT = 30_000;

/** The host for a URL, an IPv6 address in brackets */
function urlHost(): string {
    const host = window.location.hostname;
    return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

export function useVoiceRelay(options: Options): VoiceRelay {
    const [state, setState] = useState<RelayState>('closed');
    const [error, setError] = useState('');
    const latest = useRef(options);
    latest.current = options;
    const tab = useRef<Window | null>(null);
    const tabOrigin = useRef('');

    const forget = useCallback((): void => {
        tab.current = null;
        tabOrigin.current = '';
        setState('closed');
    }, []);

    const open = useCallback((): void => {
        const current = tab.current;
        if (current && !current.closed) {
            current.focus();
            return;
        }
        setError('');
        // a tab of its own: opened on the click, the address follows when the server runs
        const w = window.open('', 'mio-voice');
        if (!w) {
            setError(latest.current.texts.blocked);
            return;
        }
        tab.current = w;
        setState('opening');
        requestMio<{ port: number }>(latest.current.socket, { cmd: 'server' }, SERVER_TIMEOUT).then(
            ({ port }) => {
                const origin = `https://${urlHost()}:${port}`;
                tabOrigin.current = origin;
                w.location.href = `${origin}/mio-voice?origin=${encodeURIComponent(window.location.origin)}`;
            },
            (e: unknown) => {
                w.close();
                forget();
                setError(e instanceof Error ? e.message : String(e));
            },
        );
    }, [forget]);

    const show = useCallback((): void => tab.current?.focus(), []);

    const close = useCallback((): void => {
        const w = tab.current;
        if (w && !w.closed) {
            if (tabOrigin.current) {
                w.postMessage({ type: 'mio-close' }, tabOrigin.current);
            }
            w.close();
        }
        forget();
    }, [forget]);

    // the messages of the tab
    useEffect(() => {
        const onMessage = (event: MessageEvent): void => {
            const w = tab.current;
            if (!w || event.source !== w || !tabOrigin.current || event.origin !== tabOrigin.current) {
                return;
            }
            const data = event.data as { type?: string; id?: number; method?: string; args?: Record<string, unknown> };
            const reply = (message: Record<string, unknown>): void => w.postMessage(message, tabOrigin.current);
            if (data?.type === 'mio-hello') {
                const { lang, mode, texts } = latest.current;
                reply({ type: 'mio-init', lang: speechLang(lang), mode, texts });
                setState('open');
            } else if (data?.type === 'mio-bye') {
                forget();
            } else if (data?.type === 'mio-call' && typeof data.id === 'number') {
                const { backend } = latest.current;
                const args = data.args || {};
                const run =
                    data.method === 'ask'
                        ? backend.ask(
                              typeof args.text === 'string' ? args.text : '',
                              Array.isArray(args.history) ? args.history : [],
                          )
                        : data.method === 'transcribe' && args.data instanceof ArrayBuffer
                          ? backend.transcribe({
                                mime: typeof args.mime === 'string' ? args.mime : 'audio/webm',
                                data: args.data,
                            })
                          : data.method === 'repair' && Array.isArray(args.ids)
                            ? backend.repair(args.ids.filter((id): id is string => typeof id === 'string'))
                            : Promise.reject(new Error(`Unknown call ${String(data.method)}`));
                run.then(
                    result => reply({ type: 'mio-result', id: data.id, result }),
                    (e: unknown) =>
                        reply({ type: 'mio-result', id: data.id, error: e instanceof Error ? e.message : String(e) }),
                );
            }
        };
        window.addEventListener('message', onMessage);
        // a closed tab ends the conversation
        const watch = setInterval(() => {
            if (tab.current?.closed) {
                forget();
            }
        }, 1000);
        return () => {
            window.removeEventListener('message', onMessage);
            clearInterval(watch);
        };
    }, [forget]);

    // leaving the page: the tab has nobody to ask any more
    useEffect(
        () => () => {
            const w = tab.current;
            if (w && !w.closed && tabOrigin.current) {
                w.postMessage({ type: 'mio-gone' }, tabOrigin.current);
            }
        },
        [],
    );

    return { state, error, open, show, close };
}
