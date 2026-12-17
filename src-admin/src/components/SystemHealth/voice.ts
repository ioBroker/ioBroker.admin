/**
 * The voice of Mio in the browser: listening on the page itself (only in a secure context: HTTPS or localhost),
 * reading answers aloud, and whether a short answer means yes or no. Over plain HTTP, the HTTPS page of the admin
 * adapter listens instead, in a window of its own (`src/lib/health/voicePage.ts`), with the same logic.
 */

/** What the microphone heard: the text of the speech recognition of the browser, or a recording */
export interface Heard {
    text?: string;
    audio?: { mime: string; data: ArrayBuffer };
}

/** `browser`: the speech recognition of the browser; `record`: a recording for the speech recognition of admin */
export type ListenMode = 'browser' | 'record';

/** A running listening, to stop it early */
export interface Listening {
    result: Promise<Heard>;
    stop: () => void;
}

interface RecognitionLike {
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    onresult:
        | ((event: {
              resultIndex: number;
              results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>>;
          }) => void)
        | null;
    onerror: ((event: { error?: string }) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
}

type RecognitionConstructor = new () => RecognitionLike;

/** The speech recognition of the browser (Chrome, Edge, Safari), not in Firefox */
export function recognitionOfBrowser(): RecognitionConstructor | null {
    const w = window as unknown as {
        SpeechRecognition?: RecognitionConstructor;
        webkitSpeechRecognition?: RecognitionConstructor;
    };
    return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/** May this page use the microphone itself? Else the HTTPS page of admin listens */
export function canListenHere(): boolean {
    return window.isSecureContext && !!navigator.mediaDevices;
}

/**
 * Listen with the speech recognition of the browser
 *
 * @param lang the language of the speech, e.g. `de`
 * @param onInterim what was heard so far
 */
function listenWithBrowser(lang: string, onInterim: (text: string) => void): Listening {
    const Recognition = recognitionOfBrowser();
    if (!Recognition) {
        return { result: Promise.reject(new Error('no-recognition')), stop: () => {} };
    }
    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    const result = new Promise<Heard>((resolve, reject) => {
        let heard = '';
        let error = '';
        recognition.onresult = event => {
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
                if (event.results[i].isFinal) {
                    heard += event.results[i][0].transcript;
                } else {
                    interim += event.results[i][0].transcript;
                }
            }
            onInterim(heard + interim);
        };
        recognition.onerror = event => {
            error = event.error || 'error';
        };
        recognition.onend = () =>
            heard.trim() ? resolve({ text: heard.trim() }) : reject(new Error(error || 'no-speech'));
    });
    recognition.start();
    return { result, stop: () => recognition.stop() };
}

/** The level of the microphone above which somebody speaks */
const SPEECH_LEVEL = 0.03;

/** Record until the speaker pauses, for the speech recognition of admin */
function listenWithRecorder(): Listening {
    let stopNow: () => void = () => {};
    const result = navigator.mediaDevices
        .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        .then(
            stream =>
                new Promise<Heard>((resolve, reject) => {
                    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
                    const type = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
                    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
                    const chunks: Blob[] = [];
                    const context = new AudioContext();
                    const analyser = context.createAnalyser();
                    analyser.fftSize = 1024;
                    context.createMediaStreamSource(stream).connect(analyser);
                    const samples = new Uint8Array(analyser.fftSize);
                    const started = Date.now();
                    let lastVoice = started;
                    let spoke = false;
                    // set below: the check of the level stops the recording
                    const level: { timer?: ReturnType<typeof setInterval> } = {};
                    const stop = (): void => {
                        clearInterval(level.timer);
                        if (recorder.state !== 'inactive') {
                            recorder.stop();
                        }
                    };
                    stopNow = stop;
                    // stops after a pause of the speaker, or when nobody speaks
                    level.timer = setInterval(() => {
                        analyser.getByteTimeDomainData(samples);
                        let sum = 0;
                        for (const sample of samples) {
                            const v = (sample - 128) / 128;
                            sum += v * v;
                        }
                        const now = Date.now();
                        if (Math.sqrt(sum / samples.length) > SPEECH_LEVEL) {
                            spoke = true;
                            lastVoice = now;
                        }
                        if (
                            (spoke && now - lastVoice > 1300) ||
                            (!spoke && now - started > 7000) ||
                            now - started > 20000
                        ) {
                            stop();
                        }
                    }, 100);
                    recorder.ondataavailable = event => {
                        if (event.data?.size) {
                            chunks.push(event.data);
                        }
                    };
                    recorder.onstop = () => {
                        stream.getTracks().forEach(track => track.stop());
                        void context.close();
                        if (!spoke) {
                            reject(new Error('no-speech'));
                            return;
                        }
                        const mime = recorder.mimeType || type || 'audio/webm';
                        new Blob(chunks, { type: mime })
                            .arrayBuffer()
                            .then(data => resolve({ audio: { mime, data } }), reject);
                    };
                    recorder.start(250);
                }),
        );
    return { result, stop: () => stopNow() };
}

/**
 * Listen on this page
 *
 * @param mode with the speech recognition of the browser, or as a recording
 * @param lang the language of the speech
 * @param onInterim what was heard so far, for the speech recognition of the browser
 */
export function listenHere(mode: ListenMode, lang: string, onInterim: (text: string) => void): Listening {
    return mode === 'browser' ? listenWithBrowser(lang, onInterim) : listenWithRecorder();
}

/** A recording as base64, for the message to admin */
export function toBase64(data: ArrayBuffer): string {
    const bytes = new Uint8Array(data);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
}

/** The text of an answer as it is read aloud: without Markdown, links and IDs in backticks */
export function speakable(text: string): string {
    return text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`[^`]*`/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(/[*_~]+/g, '')
        .replace(/[#>|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** At most about this many characters are read aloud: the whole answer stays in the captions */
export const SPOKEN_MAX = 350;

/**
 * The part of an answer that is read aloud: the first sentences up to {@link SPOKEN_MAX} characters, so that a long
 * answer does not keep Mio talking for minutes
 *
 * @param text the answer
 */
export function spokenPart(text: string): string {
    const said = speakable(text);
    if (said.length <= SPOKEN_MAX) {
        return said;
    }
    const head = said.slice(0, SPOKEN_MAX);
    const end = Math.max(...['. ', '! ', '? ', '。', '！', '？'].map(mark => head.lastIndexOf(mark)));
    if (end > SPOKEN_MAX / 3) {
        return head.slice(0, end + 1);
    }
    const space = head.lastIndexOf(' ');
    return `${head.slice(0, space > 0 ? space : SPOKEN_MAX)} …`;
}

/**
 * An answer of the AI as plain text, for the captions: without the marks of Markdown, the code and the links kept
 *
 * @param text the answer
 */
export function plainText(text: string): string {
    return text
        .replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/\[([^\]]+)\]\(([^)]*)\)/g, '$1 ($2)')
        .replace(/(\*\*|__)(.+?)\1/g, '$2')
        .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,!?:;]|$)/g, '$1$2')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^>\s?/gm, '')
        .trim();
}

/**
 * Read the beginning of a text aloud with the voice of the browser (see {@link spokenPart}). Works over plain HTTP too
 *
 * @param text what to say
 * @param lang its language
 * @param onEnd called when it was said or could not be said (`false`), or when it was stopped (`true`)
 * @returns a function that stops it
 */
export function speak(text: string, lang: string, onEnd: (stopped: boolean) => void): () => void {
    const synthesis = window.speechSynthesis;
    const said = spokenPart(text);
    if (!synthesis || !said) {
        onEnd(false);
        return () => {};
    }
    synthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(said);
    utterance.lang = lang;
    const voice = synthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
    if (voice) {
        utterance.voice = voice;
    }
    let done = false;
    const end = (stopped: boolean): void => {
        if (!done) {
            done = true;
            onEnd(stopped);
        }
    };
    utterance.onend = () => end(false);
    utterance.onerror = event => end(event.error === 'canceled' || event.error === 'interrupted');
    synthesis.speak(utterance);
    return () => {
        synthesis.cancel();
        end(true);
    };
}

const YES = [
    'ja',
    'jawohl',
    'jo',
    'klar',
    'gerne',
    'mach',
    'ok',
    'okay',
    'yes',
    'yeah',
    'yep',
    'sure',
    'do it',
    'go ahead',
    'да',
    'давай',
    'конечно',
    'так',
    'tak',
    'oui',
    'sí',
    'si',
    'sì',
    'sim',
    'graag',
    '是',
    '好',
    '对',
];
const NO = [
    'nein',
    'nee',
    'nö',
    'lieber nicht',
    'no',
    'nope',
    'not now',
    'нет',
    'не надо',
    'ні',
    'nie',
    'non',
    'não',
    'nao',
    '不',
];

/**
 * Is a short answer a yes, a no, or something else (a new question)?
 *
 * @param text what the user said
 */
export function yesOrNo(text: string): 'yes' | 'no' | null {
    const words = text
        .toLowerCase()
        .replace(/[.,!?¡¿;:"'«»„“]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!words || words.split(' ').length > 6) {
        return null;
    }
    const startsWith = (list: string[]): boolean =>
        list.some(
            word => words === word || words.startsWith(`${word} `) || (/^[一-鿿]/.test(word) && words.startsWith(word)),
        );
    // "nein, bitte nicht" starts with no; "ja, bitte" with yes
    if (startsWith(NO)) {
        return 'no';
    }
    return startsWith(YES) ? 'yes' : null;
}
