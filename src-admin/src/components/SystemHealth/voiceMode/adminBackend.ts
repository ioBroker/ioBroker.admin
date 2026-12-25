import { useMemo, useRef } from 'react';
import type { AdminConnection } from '@iobroker/gui-components';
import { affectedIds } from '../FixDialog';
import { applyFix } from '../fixes';
import { fixText, type Item, type Translate } from '../messages';
import { requestMio, speechLang } from '../useMio';
import { toBase64 } from '../voice';
import type { MioBackend, Proposal } from './types';

/** How long the AI may take for an answer, the tools included */
const ASK_TIMEOUT = 3 * 60_000;

interface Options {
    socket: AdminConnection;
    lang: ioBroker.Languages;
    t: Translate;
    /** What the page shows, for the brain of Mio */
    context: () => string;
    /** The findings with these IDs that the user may repair */
    fixable: (ids: string[]) => Item[];
    /** After repairs: the page shows the result and checks again */
    onRepaired: (fixed: number, errors: string[]) => void;
    /** Without Mio: the AI does not speak as the cat */
    plain?: boolean;
    /** The AI speaks as Iobix, not as Mio */
    figure?: 'iobi';
}

/**
 * A proposed repair as the voice mode shows it
 *
 * @param item the finding
 * @param t the translation
 */
function toProposal(item: Item, t: Translate): Proposal {
    return {
        id: item.id,
        text: fixText(item, t),
        detail: item.message,
        ids: affectedIds(item),
        // uninstalling is done by a click only, like deleting
        deletes: item.fix?.type === 'delete' || item.fix?.type === 'deleteStates' || item.fix?.type === 'uninstall',
    };
}

/**
 * What the voice mode needs, from admin: the brain and the speech recognition of the admin adapter, and the repairs
 * with the rights of the user of this page
 */
export function useMioBackend(options: Options): MioBackend {
    const latest = useRef(options);
    latest.current = options;
    return useMemo<MioBackend>(
        () => ({
            async ask(text, history) {
                const { socket, context, lang, fixable, t, plain, figure } = latest.current;
                const result = await requestMio<{ answer: string; fixes?: string[] }>(
                    socket,
                    { cmd: 'ask', text, history, context: context(), lang, plain, figure },
                    ASK_TIMEOUT,
                );
                return {
                    answer: result.answer || '',
                    proposals: fixable(result.fixes || []).map(item => toProposal(item, t)),
                };
            },
            async transcribe(audio) {
                const { socket, lang } = latest.current;
                const result = await requestMio<{ text: string }>(
                    socket,
                    { cmd: 'transcribe', audio: toBase64(audio.data), mime: audio.mime, lang: speechLang(lang) },
                    ASK_TIMEOUT,
                );
                return result.text || '';
            },
            async repair(ids) {
                const { socket, fixable, t, onRepaired } = latest.current;
                const errors: string[] = [];
                let fixed = 0;
                for (const item of fixable(ids)) {
                    try {
                        await applyFix(socket, item.fix!, t);
                        fixed++;
                    } catch (error) {
                        errors.push(`${fixText(item, t)}: ${error instanceof Error ? error.message : String(error)}`);
                    }
                }
                onRepaired(fixed, errors);
                return { fixed, errors };
            },
        }),
        [],
    );
}
