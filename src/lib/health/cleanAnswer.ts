/**
 * What a language model sometimes writes after a good answer: the same letters again and again ("aeraeraer…"), words
 * of Latin and Cyrillic letters mixed, the answer once more, a word that means nothing, or a piece of the question.
 * Such text is cut off, so that the page shows and speaks only the answer. Nothing is left when the answer itself is
 * garbled.
 */

/** What an answer is checked against */
export interface AnswerCheck {
    /** What was sent to the AI: a line of it in the answer is a piece of the question, not of the answer */
    sent?: string;
    /**
     * The language of a summary. A summary is one short text in this language: a later line in other letters, or one
     * that says an earlier line again in other words, is not part of it
     */
    summaryLang?: string;
}

/** A unit of 2 to 20 letters, said at least five times in a row: "aeraeraeraeraer", "тест тест тест тест тест" */
const REPEATED = /([\p{L}\p{M}]{2,20}?[\s,;]*)\1{4,}/gu;
/** Shorter runs are words like "hahahaha" */
const MIN_REPEATED = 15;
const WORD = /[\p{L}\p{M}]+/gu;
/** The markers of the answer, like `[[fix:<id>]]`: no words, and an ID may mix letters */
const MARKER = /\[\[[^\]\n]*\]\]/g;
const SENTENCE_END = /[.!?…。！？]/;
/** A line of the question that is this long is not said by chance */
const MIN_ECHO = 25;
/** A line that is said again with at least this share of the same words is a repetition (summary only) */
const SIMILAR = 0.8;
/** A line needs this many words to be compared by its words */
const MIN_SIMILAR_WORDS = 8;

type Script = 'latin' | 'cyrillic' | 'greek' | '';

const LATIN = /\p{Script=Latin}/u;
const CYRILLIC = /\p{Script=Cyrillic}/u;
const GREEK = /\p{Script=Greek}/u;

function scriptOf(letter: string): Script {
    if (LATIN.test(letter)) {
        return 'latin';
    }
    if (CYRILLIC.test(letter)) {
        return 'cyrillic';
    }
    return GREEK.test(letter) ? 'greek' : '';
}

/**
 * A word of Latin, Cyrillic or Greek letters mixed: "stąпporisiringe", "тестgеstraction". One short part of other
 * letters, like the Russian ending of "ioBrokerе", is a slip at most
 *
 * @param word the letters of one word
 */
function isMixed(word: string): boolean {
    const parts: number[] = [];
    let last: Script = '';
    for (const letter of word) {
        const script = scriptOf(letter);
        if (!script) {
            continue;
        }
        if (script === last) {
            parts[parts.length - 1]++;
        } else {
            parts.push(1);
            last = script;
        }
    }
    return parts.length > 2 || (parts.length === 2 && Math.min(parts[0], parts[1]) >= 3);
}

/**
 * Where the first word of mixed letters starts, or -1
 *
 * @param text the answer
 */
function mixedWord(text: string): number {
    WORD.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD.exec(text))) {
        if (isMixed(match[0])) {
            return match.index;
        }
    }
    return -1;
}

/**
 * Where the first run of the same letters again and again starts, or -1
 *
 * @param text the answer
 */
function repetition(text: string): number {
    REPEATED.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = REPEATED.exec(text))) {
        if (match[0].trim().length >= MIN_REPEATED) {
            return match.index;
        }
    }
    return -1;
}

/**
 * Where the sentence starts that holds this position: after the last end of a sentence in the same line, else at the
 * start of the line
 *
 * @param text the answer
 * @param position a position in the text
 */
function sentenceStart(text: string, position: number): number {
    const lineStart = position > 0 ? text.lastIndexOf('\n', position - 1) + 1 : 0;
    for (let i = position - 1; i >= lineStart; i--) {
        if (SENTENCE_END.test(text[i])) {
            return i + 1;
        }
    }
    return lineStart;
}

function wordsOf(line: string): string[] {
    return line.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

/**
 * The shorter line says mostly the same words as the longer one: the same sentence again, a little changed
 *
 * @param a one line
 * @param b another line
 */
function similar(a: string, b: string): boolean {
    const [short, long] = [wordsOf(a), wordsOf(b)].sort((x, y) => x.length - y.length);
    if (short.length < MIN_SIMILAR_WORDS) {
        return false;
    }
    const words = new Set(long);
    return short.filter(word => words.has(word)).length >= SIMILAR * short.length;
}

/**
 * Most letters of the line are of the other script than the language of the summary: Cyrillic in a German summary
 *
 * @param line one line
 * @param expected the letters of the language
 */
function otherScript(line: string, expected: 'latin' | 'cyrillic'): boolean {
    let latin = 0;
    let cyrillic = 0;
    for (const letter of line) {
        const script = scriptOf(letter);
        if (script === 'latin') {
            latin++;
        } else if (script === 'cyrillic') {
            cyrillic++;
        }
    }
    const letters = latin + cyrillic;
    return letters >= 10 && (expected === 'latin' ? cyrillic : latin) > letters / 2;
}

/** The letters of a language, if its summary must be in them */
function scriptOfLanguage(lang: string): 'latin' | 'cyrillic' | '' {
    if (lang === 'ru' || lang === 'uk') {
        return 'cyrillic';
    }
    return lang.startsWith('zh') ? '' : 'latin';
}

/**
 * A line after the first one that does not belong to the answer
 *
 * @param line the line, trimmed
 * @param kept the lines before it that belong to the answer
 * @param sent the long lines of the question
 * @param check what the answer is checked against
 */
function isAddition(line: string, kept: string[], sent: Set<string>, check: AnswerCheck): boolean {
    // a piece of the question
    if (sent.has(line)) {
        return true;
    }
    // one word in small letters, without any sign: "oo", "miravreapaerayaverhem"
    if (/^[\p{Ll}\p{M}]+$/u.test(line)) {
        return true;
    }
    const same = line.toLowerCase().replace(/\s+/g, ' ');
    if (kept.some(earlier => earlier.toLowerCase().replace(/\s+/g, ' ') === same)) {
        return true;
    }
    if (!check.summaryLang) {
        // an answer to a question may have lines that differ in one word, like a list of findings
        return false;
    }
    if (kept.some(earlier => similar(earlier, line))) {
        return true;
    }
    const expected = scriptOfLanguage(check.summaryLang);
    return !!expected && otherScript(line, expected);
}

/**
 * The answer without what a model added that does not belong to it
 *
 * @param text what the model answered
 * @param check what the answer is checked against
 * @returns the answer, and how many characters were cut off (0: the answer was fine)
 */
export function cleanAnswer(text: string, check: AnswerCheck = {}): { text: string; cut: number } {
    // the markers are blanked out, so that the positions stay the same
    const plain = text.replace(MARKER, marker => ' '.repeat(marker.length));
    let cutAt = text.length;
    const inLine = [repetition(plain), mixedWord(plain)].filter(position => position >= 0);
    if (inLine.length) {
        cutAt = sentenceStart(plain, Math.min(...inLine));
    }
    const sent = new Set(
        (check.sent || '')
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length >= MIN_ECHO),
    );
    const kept: string[] = [];
    let start = 0;
    for (const line of plain.split('\n')) {
        const lineStart = start;
        start += line.length + 1;
        if (lineStart >= cutAt) {
            break;
        }
        const trimmed = line.trim();
        if (!trimmed) {
            continue;
        }
        if (kept.length && isAddition(trimmed, kept, sent, check)) {
            cutAt = lineStart;
            break;
        }
        kept.push(trimmed);
    }
    if (cutAt >= text.length) {
        return { text, cut: 0 };
    }
    return { text: text.slice(0, cutAt).trim(), cut: text.slice(cutAt).trim().length };
}
