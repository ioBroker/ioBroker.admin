/**
 * The HTTPS page of Mio (see `src/lib/health/voiceServer.ts`), built on its own with esbuild into
 * `adminWww/mio-voice/voice.js`. A browser gives the microphone only to a page of a secure origin: when admin runs over
 * plain HTTP, the health page opens this page in a tab of its own. The page holds the whole conversation, the
 * listening and the voice, but has no data and no connection to ioBroker: it asks through the admin page that opened
 * it, with `postMessage`, and that page asks the admin adapter with the rights of its user.
 *
 * Messages to the admin page: `mio-hello`, `mio-call` `{id, method: 'ask' | 'transcribe' | 'repair', args}`,
 * `mio-bye`. From it: `mio-init` `{lang, mode, texts}`, `mio-result` `{id, result?, error?}`, `mio-close`, `mio-gone`.
 */
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import VoiceMode from './VoiceMode';
import { useVoiceConversation } from './useVoiceConversation';
import type { MioBackend, VoiceListenMode, VoiceTexts } from './types';
import './voiceModePage.css';

interface Init {
    lang: string;
    mode: VoiceListenMode;
    texts: VoiceTexts;
}

/**
 * The texts for the time before the admin page sends its own. They are built in, as the i18n files of admin would make
 * this small page many times bigger
 */
const TEXTS: Record<string, { notFromAdmin: string; lost: string }> = {
    en: {
        notFromAdmin: 'Open Mio with the microphone on the Health page of admin.',
        lost: 'The page of admin was closed. You can close this window.',
    },
    de: {
        notFromAdmin: 'Mio über das Mikrofon auf der Seite „Gesundheit“ von admin öffnen.',
        lost: 'Die Seite von admin wurde geschlossen. Dieses Fenster kann geschlossen werden.',
    },
    ru: {
        notFromAdmin: 'Открыть Мио с помощью микрофона на странице «Здоровье» в admin.',
        lost: 'Страница admin была закрыта. Это окно можно закрыть.',
    },
    pt: {
        notFromAdmin: 'Abrir o Mio com o microfone na página "Saúde" do admin.',
        lost: 'A página do admin foi fechada. Esta janela pode ser fechada.',
    },
    nl: {
        notFromAdmin: 'Mio openen met de microfoon op de pagina "Gezondheid" van admin.',
        lost: 'De pagina van admin is gesloten. Dit venster kan worden gesloten.',
    },
    fr: {
        notFromAdmin: "Ouvrir Mio avec le micro sur la page « Santé » d'admin.",
        lost: "La page d'admin a été fermée. Cette fenêtre peut être fermée.",
    },
    it: {
        notFromAdmin: 'Aprire Mio con il microfono nella pagina "Salute" di admin.',
        lost: 'La pagina di admin è stata chiusa. Questa finestra può essere chiusa.',
    },
    es: {
        notFromAdmin: 'Abrir Mio con el micrófono en la página "Salud" de admin.',
        lost: 'La página de admin se ha cerrado. Se puede cerrar esta ventana.',
    },
    pl: {
        notFromAdmin: 'Mio można otworzyć mikrofonem na stronie „Zdrowie” w admin.',
        lost: 'Strona admin została zamknięta. Można zamknąć to okno.',
    },
    uk: {
        notFromAdmin: 'Відкрити Міо за допомогою мікрофона на сторінці «Здоров’я» в admin.',
        lost: 'Сторінку admin закрито. Це вікно можна закрити.',
    },
    'zh-cn': {
        notFromAdmin: '请在 admin 的“健康”页面上通过麦克风打开 Mio。',
        lost: 'admin 页面已关闭。可以关闭此窗口。',
    },
};

/** The language of the built-in texts: the one of the browser, English if there are no texts in it */
function builtInLanguage(): string {
    const lang = (window.navigator.language || 'en').toLowerCase();
    const short = lang.split('-')[0];
    return [lang, short === 'zh' ? 'zh-cn' : short].find(name => TEXTS[name]) || 'en';
}

const LANGUAGE = builtInLanguage();
const { notFromAdmin: NOT_FROM_ADMIN, lost: LOST } = TEXTS[LANGUAGE];
// screen readers pronounce the texts in this language; admin sends its own one later
document.documentElement.lang = LANGUAGE;

/**
 * Only the admin page on the same host may use this page: it gets what the microphone heard
 *
 * @param value the origin of the admin page, from the address of this page
 */
function allowed(value: string): boolean {
    try {
        const url = new URL(value);
        return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname === window.location.hostname;
    } catch {
        return false;
    }
}

const origin = new URLSearchParams(window.location.search).get('origin') || '';
const admin = (window.opener as Window | null) && allowed(origin) ? (window.opener as Window) : null;

/** The calls to the admin page that wait for their result */
const calls = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>();
let lastCall = 0;
let lostText = LOST;

function call<T>(method: string, args: unknown, transfer: Transferable[] = []): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        if (!admin || admin.closed) {
            reject(new Error(lostText));
            return;
        }
        const id = ++lastCall;
        calls.set(id, { resolve, reject });
        admin.postMessage({ type: 'mio-call', id, method, args }, origin, transfer);
    });
}

const backend: MioBackend = {
    ask: (text, history) => call('ask', { text, history }),
    transcribe: audio => call('transcribe', audio, [audio.data]),
    repair: ids => call('repair', { ids }),
};

function Message({ text }: { text: string }): React.JSX.Element {
    return (
        <div className="mio-vm mio-vm-page">
            <div className="mio-vm-stage">
                <p className="mio-vm-status">{text}</p>
            </div>
        </div>
    );
}

function Conversation({ init }: { init: Init }): React.JSX.Element {
    const conversation = useVoiceConversation({ backend, lang: init.lang, mode: init.mode, texts: init.texts });
    return (
        <VoiceMode
            page
            conversation={conversation}
            texts={init.texts}
            onClose={() => {
                admin?.postMessage({ type: 'mio-bye' }, origin);
                window.close();
            }}
        />
    );
}

function App(): React.JSX.Element {
    const [init, setInit] = useState<Init | null>(null);
    const [lost, setLost] = useState(false);

    useEffect(() => {
        if (!admin) {
            return undefined;
        }
        let ready = false;
        const end = (): void => {
            setLost(true);
            for (const waiting of calls.values()) {
                waiting.reject(new Error(lostText));
            }
            calls.clear();
        };
        const onMessage = (event: MessageEvent): void => {
            if (event.source !== admin || event.origin !== origin) {
                return;
            }
            const data = event.data as {
                type?: string;
                id?: number;
                result?: never;
                error?: string;
            } & Partial<Init>;
            if (data?.type === 'mio-init' && data.texts && data.lang) {
                ready = true;
                lostText = data.texts.lost;
                document.title = data.texts.title;
                document.documentElement.lang = data.lang;
                setLost(false);
                setInit({ lang: data.lang, mode: data.mode === 'record' ? 'record' : 'browser', texts: data.texts });
            } else if (data?.type === 'mio-result' && typeof data.id === 'number') {
                const waiting = calls.get(data.id);
                calls.delete(data.id);
                if (data.error) {
                    waiting?.reject(new Error(data.error));
                } else {
                    waiting?.resolve(data.result!);
                }
            } else if (data?.type === 'mio-close') {
                window.close();
            } else if (data?.type === 'mio-gone') {
                ready = false;
                end();
            }
        };
        window.addEventListener('message', onMessage);
        const hello = (): void => admin.postMessage({ type: 'mio-hello' }, origin);
        hello();
        // until the admin page answers, and to notice that it was closed
        const watch = setInterval(() => {
            if (admin.closed) {
                end();
            } else if (!ready) {
                hello();
            }
        }, 1000);
        // the server stops when nobody uses it
        const ping = setInterval(() => void fetch('/ping', { cache: 'no-store' }).catch(() => {}), 60_000);
        return () => {
            window.removeEventListener('message', onMessage);
            clearInterval(watch);
            clearInterval(ping);
        };
    }, []);

    if (!admin) {
        return <Message text={NOT_FROM_ADMIN} />;
    }
    if (lost) {
        return <Message text={lostText} />;
    }
    if (!init) {
        return <Message text="" />;
    }
    return <Conversation init={init} />;
}

createRoot(document.getElementById('root')!).render(<App />);
