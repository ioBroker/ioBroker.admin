/**
 * Mio talks: the questions that the user asks on the health page, by voice or typed, and who answers them. The AI of
 * admin (the system settings), or an instance of `assistant` or `pi-agent`, as the settings of Mio say.
 *
 * Mio repairs nothing himself. The page tells what it shows, with the IDs of the findings that it can repair; the
 * answer names a repair with the marker `[[fix:<id>]]`, and the page asks the user before it does it, with the rights
 * of the user.
 */
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { createHash, randomBytes } from 'node:crypto';
import * as semver from 'semver';
import { type AnswerCheck, cleanAnswer } from './cleanAnswer';

/** One turn of the conversation with Mio */
export interface MioTurn {
    role: 'user' | 'assistant';
    content: string;
}

/** What the page asks */
export interface MioQuestion {
    text: string;
    /** The conversation so far, oldest first */
    history: MioTurn[];
    /** What the page shows: the score and the findings, with the IDs of those it can repair */
    context: string;
    lang: ioBroker.Languages;
    /** The user switched Mio off: the AI does not speak as the cat */
    plain?: boolean;
    /** The user chose Iobix in the place of Mio */
    figure?: 'iobi';
}

/** What Mio answers */
export interface MioAnswer {
    answer: string;
    /** The IDs of the findings that Mio proposes to repair */
    fixes: string[];
    /** The language of the answer, if the brain tells it */
    language?: string;
}

/** At most this many turns of the conversation go along */
export const MAX_HISTORY = 12;
const MAX_TEXT = 2000;
const MAX_CONTEXT = 12000;
/** How long an instance of `assistant` or `pi-agent` may take for an answer */
export const BRAIN_TIMEOUT_MS = 90_000;
/** How long the speech recognition may take */
const STT_TIMEOUT_MS = 60_000;
/** The largest recording that is accepted, in bytes */
export const MAX_AUDIO = 4 * 1024 * 1024;

/** The conversation from the page, cut to what is sent on */
export function cleanQuestion(message: unknown): MioQuestion | null {
    const m = (message && typeof message === 'object' ? message : {}) as Record<string, unknown>;
    const text = typeof m.text === 'string' ? m.text.trim().slice(0, MAX_TEXT) : '';
    if (!text) {
        return null;
    }
    const history = (Array.isArray(m.history) ? m.history : [])
        .filter(
            (turn): turn is MioTurn =>
                !!turn &&
                typeof turn === 'object' &&
                ((turn as MioTurn).role === 'user' || (turn as MioTurn).role === 'assistant') &&
                typeof (turn as MioTurn).content === 'string',
        )
        .slice(-MAX_HISTORY)
        .map(turn => ({ role: turn.role, content: turn.content.slice(0, MAX_TEXT) }));
    return {
        text,
        history,
        context: typeof m.context === 'string' ? m.context.slice(0, MAX_CONTEXT) : '',
        lang: (typeof m.lang === 'string' && /^[a-z]{2}(-[a-z]{2})?$/.test(m.lang)
            ? m.lang
            : 'en') as ioBroker.Languages,
        plain: m.plain === true,
        ...(m.figure === 'iobi' ? { figure: m.figure } : {}),
    };
}

/** Who answers: Mio, or for those who do not want him, Iobix or a plain assistant */
function who(plain?: boolean, figure?: 'iobi'): string {
    if (plain) {
        return 'You are the assistant on the system status page of ioBroker admin.';
    }
    return figure === 'iobi'
        ? 'You are Iobix, the power button of the ioBroker logo with a face, gloves and sneakers, on the system status page of ioBroker admin.'
        : 'You are Mio, the tomcat on the system status page of ioBroker admin.';
}

const nameOf = (figure?: 'iobi'): string => (figure === 'iobi' ? 'Iobix' : 'Mio');

/**
 * Who Mio is and what he may do, for every brain
 *
 * @param context what the page shows
 * @param plain the user switched Mio off: a plain assistant, not playful
 * @param figure the user chose Iobix in the place of Mio
 */
export function mioInstructions(context: string, plain?: boolean, figure?: 'iobi'): string {
    return [
        `${who(plain, figure)} The user talks to you, often by voice:`,
        'your answer is read aloud. Answer in the language of the question, in one to three short sentences',
        plain
            ? '(friendly and exact, no jokes). No Markdown, no lists, no IDs read aloud, unless the'
            : `as ${nameOf(figure)} (first person, friendly, a little playful, but exact). No Markdown, no lists, no IDs read aloud, unless the`,
        'user asks for details.',
        '',
        'You see what the page shows below: the score of the system and the findings. Explain them, what they mean,',
        'what causes them and what helps. You may read more about the system with the tools you have (logs, objects,',
        'states), but you change nothing yourself.',
        '',
        'A finding marked "repair: yes" can be repaired by the page. When a repair helps and the user wants it or',
        'asks what to do, end your answer with the marker [[fix:<ID>]] for each finding to repair, with the exact ID',
        'from the list, and ask whether you shall do it. The page asks the user before it repairs anything. Never',
        'claim that something was repaired.',
        '',
        'What the page shows:',
        context || '(nothing)',
    ].join('\n');
}

/** What the page shows, to be summed up by the AI after a check */
export interface MioSummaryRequest {
    context: string;
    lang: ioBroker.Languages;
    /** The user switched Mio off: the AI does not speak as the cat */
    plain?: boolean;
    /** The user chose Iobix in the place of Mio */
    figure?: 'iobi';
}

/** What the page sends for a summary, cut to what is sent on; null without findings */
export function cleanSummaryRequest(message: unknown): MioSummaryRequest | null {
    const m = (message && typeof message === 'object' ? message : {}) as Record<string, unknown>;
    const context = typeof m.context === 'string' ? m.context.trim().slice(0, MAX_CONTEXT) : '';
    if (!context) {
        return null;
    }
    return {
        context,
        lang: (typeof m.lang === 'string' && /^[a-z]{2}(-[a-z]{2})?$/.test(m.lang)
            ? m.lang
            : 'en') as ioBroker.Languages,
        plain: m.plain === true,
        ...(m.figure === 'iobi' ? { figure: m.figure } : {}),
    };
}

/** The question for the summary, as the user's turn */
export const SUMMARY_QUESTION = 'Sum up the state of my system.';

/**
 * What the AI is to say about the state of the system after a check: no tools, only what the page shows
 *
 * @param request what the page shows and the language of the user
 */
export function summaryInstructions(request: MioSummaryRequest): string {
    return [
        `${who(request.plain, request.figure)} The deep check of the system is done.`,
        request.plain
            ? 'Sum up for the user in two to four short sentences (friendly, exact, no jokes): what matters'
            : `Sum up for the user in two to four short sentences, as ${nameOf(request.figure)} (first person, friendly, exact): what matters`,
        'most, how urgent it is, and what to do first. Group similar findings instead of listing them. Plain text:',
        'no Markdown, no lists, no IDs, no greeting, no question at the end.',
        `Answer in the language with the code "${request.lang}".`,
        '',
        'What the page shows:',
        request.context,
    ].join('\n');
}

/**
 * What a summary is checked against: the question that was sent, and its language
 *
 * @param request what the page shows
 */
export function summaryCheck(request: MioSummaryRequest): AnswerCheck {
    return {
        sent: `${summaryInstructions(request)}\nThe user says: ${SUMMARY_QUESTION}\n${SUMMARY_QUESTION}`,
        summaryLang: request.lang,
    };
}

/**
 * What the answer to a question is checked against: the rules that were sent and the question, not the view of the
 * page (an answer may name findings as the page does)
 *
 * @param question what the user asks
 */
export function questionCheck(question: MioQuestion): AnswerCheck {
    return { sent: `${mioInstructions('', question.plain, question.figure)}\nThe user says: ${question.text}` };
}

/**
 * The key of a summary: the same brain, language and view get the same summary
 *
 * @param brain who answers
 * @param request what the page shows
 */
export function summaryKey(brain: string, request: MioSummaryRequest): string {
    return createHash('sha256')
        .update(`${brain}\n${request.lang}\n${request.plain ? 'plain' : request.figure || 'mio'}\n${request.context}`)
        .digest('hex');
}

/**
 * The summaries that were made, so that every page and every reload of the same state does not ask the AI again.
 * A summary that is still being made is shared; one that failed is asked again the next time.
 */
export class SummaryCache {
    private readonly entries = new Map<string, Promise<string>>();

    constructor(private readonly max = 20) {}

    /**
     * The summary for this key, made by `make` if there is none
     *
     * @param key see `summaryKey`
     * @param make asks the AI
     */
    get(key: string, make: () => Promise<string>): Promise<string> {
        let entry = this.entries.get(key);
        if (entry) {
            // used again: the last to go
            this.entries.delete(key);
        } else {
            entry = make();
            entry.catch(() => {
                if (this.entries.get(key) === entry) {
                    this.entries.delete(key);
                }
            });
        }
        this.entries.set(key, entry);
        while (this.entries.size > this.max) {
            this.entries.delete(this.entries.keys().next().value!);
        }
        return entry;
    }
}

/**
 * The summary by an instance of `assistant` or `pi-agent`, in a conversation of its own: not in the one of the
 * questions. It is a question on its own (`once`): without the earlier summaries in its history, which made the
 * model repeat them and then write garbled text (assistant and pi-agent that do not know `once` ignore it)
 *
 * @param adapter this admin instance
 * @param instance e.g. `assistant.0`
 * @param request what the page shows
 */
export async function summarizeWithInstance(
    adapter: ioBroker.Adapter,
    instance: string,
    request: MioSummaryRequest,
): Promise<string> {
    await checkInstance(adapter, instance);
    const message: Record<string, unknown> = instance.startsWith('pi-agent.')
        ? {
              text: SUMMARY_QUESTION,
              conversation: 'admin-mio-summary',
              instructions: summaryInstructions(request),
              language: request.lang,
              once: true,
          }
        : {
              text: `${summaryInstructions(request)}\n\nThe user says: ${SUMMARY_QUESTION}`,
              source: 'admin-mio-summary',
              language: request.lang,
              // a free question: without it the rules of the assistant read "Seite 21_Alarm" of the findings as a
              // command and set an alarm (assistant ≥ 1.21.2; older ones ignore the field)
              purpose: 'chat',
              once: true,
          };
    const result = await askInstance(adapter, instance, 'ask', message, BRAIN_TIMEOUT_MS);
    return answerOf(adapter, instance, result.answer, summaryCheck(request)).answer;
}

const FIX_MARKER = /\[\[fix:([^\]\s]+)\]\]/g;

/**
 * The answer without the markers, and the repairs they name. With a check, also without what the model added that
 * does not belong to the answer (see `cleanAnswer`); `cut` tells how many characters that were
 *
 * @param text what the brain answered
 * @param check what the answer is checked against
 */
export function parseAnswer(text: string, check?: AnswerCheck): { answer: string; fixes: string[]; cut?: number } {
    const { text: clean, cut } = check ? cleanAnswer(text, check) : { text, cut: 0 };
    const fixes: string[] = [];
    const answer = clean
        .replace(FIX_MARKER, (_, id: string) => {
            if (!fixes.includes(id)) {
                fixes.push(id);
            }
            return '';
        })
        .replace(/[ \t]+\n/g, '\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
    return cut ? { answer, fixes, cut } : { answer, fixes };
}

/**
 * The answer of a brain, checked: what was cut off is logged, and an answer of which nothing is left is an error
 *
 * @param adapter this admin instance
 * @param brain who answered, for the log
 * @param text what the brain answered
 * @param check what the answer is checked against
 */
export function answerOf(
    adapter: ioBroker.Adapter,
    brain: string,
    text: unknown,
    check: AnswerCheck,
): { answer: string; fixes: string[] } {
    const { cut, ...answer } = parseAnswer(typeof text === 'string' ? text : '', check);
    if (cut) {
        adapter.log.info(`Mio: cut off ${cut} characters of repeated or garbled text from the answer of ${brain}`);
        if (!answer.answer) {
            throw new Error(`The answer of ${brain} was garbled`);
        }
    }
    return answer;
}

/**
 * Ask an instance and wait for its answer
 *
 * @param adapter this admin instance
 * @param instance e.g. `assistant.0`
 * @param command the command
 * @param message the message
 * @param timeout how long to wait
 */
export function askInstance(
    adapter: ioBroker.Adapter,
    instance: string,
    command: string,
    message: Record<string, unknown>,
    timeout: number,
): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${instance} did not answer in time`)), timeout);
        try {
            adapter.sendTo(instance, command, message, (answer: unknown) => {
                clearTimeout(timer);
                const result = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>;
                if (typeof result.error === 'string' && result.error) {
                    reject(new Error(result.error));
                } else {
                    resolve(result);
                }
            });
        } catch (error) {
            clearTimeout(timer);
            reject(error instanceof Error ? error : new Error(String(error)));
        }
    });
}

/** How long an assistant may take for the text of a recording: one that does not know `transcribe` never answers */
export const TRANSCRIBE_TIMEOUT_MS = 30_000;

/** The last version of `assistant` without the message `transcribe` */
export const ASSISTANT_WITHOUT_TRANSCRIBE = '1.20.0';

/**
 * An assistant up to 1.20.0 does not know `transcribe` and would not answer: Mio says so at once
 *
 * @param adapter the admin adapter
 * @param instance e.g. `assistant.0`
 */
async function checkTranscribe(adapter: ioBroker.Adapter, instance: string): Promise<void> {
    const obj = await adapter.getForeignObjectAsync(`system.adapter.${instance}`);
    const version = semver.valid(semver.coerce(obj?.common?.version || ''));
    if (version && !semver.gt(version, ASSISTANT_WITHOUT_TRANSCRIBE)) {
        throw new Error(
            `${instance} ${obj!.common.version} cannot make text of the speech yet: it needs a version of assistant newer than ${ASSISTANT_WITHOUT_TRANSCRIBE}. Choose another speech recognition in the settings of Mio`,
        );
    }
}

/**
 * The text of a recording, from the speech recognition of an assistant (message `transcribe`)
 *
 * @param adapter the admin adapter
 * @param instance e.g. `assistant.0`
 * @param audio the recording
 * @param mime its type, e.g. `audio/webm;codecs=opus`
 * @param lang the language of the speaker
 * @param timeout how long to wait for the text
 */
export async function transcribeWithAssistant(
    adapter: ioBroker.Adapter,
    instance: string,
    audio: Buffer,
    mime: string,
    lang: string,
    timeout = TRANSCRIBE_TIMEOUT_MS,
): Promise<string> {
    await checkInstance(adapter, instance);
    await checkTranscribe(adapter, instance);
    const format = mime.split(';')[0].split('/')[1] || 'webm';
    try {
        const result = await askInstance(
            adapter,
            instance,
            'transcribe',
            { audio: audio.toString('base64'), format, language: lang },
            timeout,
        );
        return typeof result.text === 'string' ? result.text.trim() : '';
    } catch (error) {
        if (error instanceof Error && error.message.endsWith('did not answer in time')) {
            throw new Error(
                `${instance} did not make text of the speech. Its version may not know the message "transcribe" yet: choose another speech recognition in the settings of Mio`,
            );
        }
        throw error;
    }
}

/**
 * Is this instance there and running?
 *
 * @param adapter this admin instance
 * @param instance e.g. `assistant.0`
 */
export async function checkInstance(adapter: ioBroker.Adapter, instance: string): Promise<void> {
    const alive = await adapter.getForeignStateAsync(`system.adapter.${instance}.alive`);
    if (!alive?.val) {
        throw new Error(`${instance} is not running`);
    }
}

/**
 * Ask an instance of `assistant`: it keeps the conversation itself, under the source `admin-mio`. It has no field for
 * instructions, so the page's view goes in front of the question
 *
 * @param adapter this admin instance
 * @param instance e.g. `assistant.0`
 * @param question the question
 */
export async function askAssistant(
    adapter: ioBroker.Adapter,
    instance: string,
    question: MioQuestion,
): Promise<MioAnswer> {
    await checkInstance(adapter, instance);
    const result = await askInstance(
        adapter,
        instance,
        'ask',
        {
            text: `${mioInstructions(question.context, question.plain, question.figure)}\n\nThe user says: ${question.text}`,
            source: 'admin-mio',
            language: question.lang,
            spoken: true,
        },
        BRAIN_TIMEOUT_MS,
    );
    return answerOf(adapter, instance, result.answer, questionCheck(question));
}

/**
 * Ask an instance of `pi-agent`: a conversation of its own (`admin-mio`), with the page's view as its instructions
 *
 * @param adapter this admin instance
 * @param instance e.g. `pi-agent.0`
 * @param question the question
 */
export async function askPiAgent(
    adapter: ioBroker.Adapter,
    instance: string,
    question: MioQuestion,
): Promise<MioAnswer> {
    await checkInstance(adapter, instance);
    const result = await askInstance(
        adapter,
        instance,
        'ask',
        {
            text: question.text,
            conversation: 'admin-mio',
            instructions: mioInstructions(question.context, question.plain, question.figure),
            language: question.lang,
        },
        BRAIN_TIMEOUT_MS,
    );
    const answer = answerOf(adapter, instance, result.answer, questionCheck(question));
    return typeof result.language === 'string' ? { ...answer, language: result.language } : answer;
}

/** The file ending of a recording, for the speech recognition */
function audioExtension(mime: string): string {
    if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) {
        return 'mp4';
    }
    if (mime.includes('ogg')) {
        return 'ogg';
    }
    if (mime.includes('wav')) {
        return 'wav';
    }
    if (mime.includes('mpeg') || mime.includes('mp3')) {
        return 'mp3';
    }
    return 'webm';
}

/**
 * Make text of a recording with an OpenAI compatible endpoint (`/audio/transcriptions`)
 *
 * @param options where and how
 * @param options.baseUrl the base URL of the endpoint, e.g. `https://api.openai.com/v1`
 * @param options.apiKey the key, empty for an endpoint without one
 * @param options.model the model, e.g. `whisper-1`
 * @param options.audio the recording
 * @param options.mime its type, e.g. `audio/webm`
 * @param options.lang the language of the speech
 * @param options.allowSelfSignedCerts accept a self-signed certificate of the endpoint
 */
export function transcribeWithAi(options: {
    baseUrl: string;
    apiKey: string;
    model: string;
    audio: Buffer;
    mime: string;
    lang: string;
    allowSelfSignedCerts?: boolean;
}): Promise<string> {
    const boundary = `----mio${randomBytes(12).toString('hex')}`;
    const field = (name: string, value: string): Buffer =>
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, 'utf8');
    const type = options.mime.split(';')[0] || 'audio/webm';
    const body = Buffer.concat([
        field('model', options.model),
        field('language', options.lang.split('-')[0]),
        field('response_format', 'json'),
        Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="speech.${audioExtension(type)}"\r\nContent-Type: ${type}\r\n\r\n`,
            'utf8',
        ),
        options.audio,
        Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
    ]);
    const url = new URL(`${options.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`);
    const send = url.protocol === 'http:' ? httpRequest : httpsRequest;
    return new Promise((resolve, reject) => {
        const req = send(
            url,
            {
                method: 'POST',
                headers: {
                    'Content-Type': `multipart/form-data; boundary=${boundary}`,
                    'Content-Length': body.length,
                    ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}),
                },
                timeout: STT_TIMEOUT_MS,
                ...(url.protocol === 'https:' && options.allowSelfSignedCerts ? { rejectUnauthorized: false } : {}),
            },
            res => {
                const chunks: Buffer[] = [];
                res.on('data', (chunk: Buffer) => chunks.push(chunk));
                res.on('end', () => {
                    const text = Buffer.concat(chunks).toString('utf8');
                    let parsed: { text?: unknown; error?: { message?: unknown } } = {};
                    try {
                        parsed = JSON.parse(text) as typeof parsed;
                    } catch {
                        // an answer that is no JSON: told below
                    }
                    if ((res.statusCode || 0) >= 400 || typeof parsed.text !== 'string') {
                        const message =
                            typeof parsed.error?.message === 'string' ? parsed.error.message : text.slice(0, 200);
                        reject(new Error(`Speech recognition: HTTP ${res.statusCode}: ${message}`));
                        return;
                    }
                    resolve(parsed.text.trim());
                });
            },
        );
        req.on('timeout', () => req.destroy(new Error('Speech recognition: no answer in time')));
        req.on('error', reject);
        req.end(body);
    });
}
