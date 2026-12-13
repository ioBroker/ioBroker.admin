/**
 * Where states and objects are used: in scripts, views, scenes, aliases, enums, ...
 *
 * The admin backend collects it (`admin:getStateUsages`): it asks every running instance with
 * `common.supportedMessages.stateUsages` the message `getStateUsages`, the host of an instance with
 * `common.stateUsagesCollector` that does not run, and adds the aliases, enums and custom settings.
 */
import type { AdminConnection, ObjectBrowserUsage, Translate } from '@iobroker/gui-components';

import { replaceLink } from './utils';
import { sendPushRequest } from './pushRequest';

/** How a state is used: `read` - its value is read or shown, `write` - it is written or controlled, `trigger` - its change starts something */
export type StateUsageAccess = 'read' | 'write' | 'trigger';

/** One place where a state or an object is used. Same as `ioBroker.StateUsage` of js-controller 8 */
export interface StateUsage {
    /** ID of the state or object, or a pattern if `pattern` is set */
    id: string;
    /** `id` is a pattern: `*` as wildcard or a regular expression as `/.../flags` */
    pattern?: boolean;
    /** How the ID is used here */
    access?: StateUsageAccess[];
    /** The place, from coarse to fine */
    where: string[];
    /** ID of the object that holds the usage, e.g. `script.js.Heating` */
    objectId?: string;
    /** Route inside admin (starting with `#`) or URL, may contain the placeholders of `common.localLinks` */
    link?: string;
    /** `false` if the usage is not active now, e.g. the script is disabled */
    active?: boolean;
    /** The ID was only seen at runtime, not in the configuration */
    runtime?: boolean;
}

/** What one source reported */
export interface StateUsagesSource {
    usages: StateUsage[];
    /** The instance does not run, so it was not asked */
    notRunning?: boolean;
    /** The instance did not answer in time */
    timeout?: boolean;
    /** The instance could not determine (all of) its usages */
    error?: string;
}

/** By source - an instance like `javascript.0`, or {@link SYSTEM_SOURCE} for the aliases and enums */
export interface CollectedStateUsages {
    sources: Record<string, StateUsagesSource>;
    /** The instances that support `getStateUsages`, running or not */
    asked: string[];
}

/** The source of the aliases and enums, which belong to no instance */
export const SYSTEM_SOURCE = 'system';

/** The backend asks every instance for at most 10 s, in parallel */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Ask the admin backend where the IDs are used
 *
 * @param socket the admin connection
 * @param ids the IDs, all usages if not set
 * @param lang language of the texts
 */
export async function loadStateUsages(
    socket: AdminConnection,
    ids: string[] | undefined,
    lang: ioBroker.Languages,
): Promise<CollectedStateUsages> {
    const adminInstance = await socket.getCurrentInstance();
    const result = await sendPushRequest<CollectedStateUsages | { error?: string } | null>(
        socket,
        adminInstance,
        'admin:getStateUsages',
        ids ? { ids, lang } : { lang },
        REQUEST_TIMEOUT_MS,
    );
    if (!result || !('sources' in result)) {
        throw new Error(result?.error || 'No answer');
    }
    return result;
}

/**
 * Only the usages of the ID and of the IDs below it, without the patterns: deleting the objects breaks exactly these.
 *
 * @param collected what the backend collected
 * @param id the ID that is deleted with its children
 */
export function filterUsagesOfBranch(collected: CollectedStateUsages, id: string): CollectedStateUsages {
    const sources: Record<string, StateUsagesSource> = {};
    for (const [source, data] of Object.entries(collected.sources)) {
        sources[source] = {
            ...data,
            usages: data.usages.filter(usage => !usage.pattern && (usage.id === id || usage.id.startsWith(`${id}.`))),
        };
    }
    return { ...collected, sources };
}

/**
 * Number of the usages of all sources
 *
 * @param collected what the backend collected
 */
export function countUsages(collected: CollectedStateUsages): number {
    return Object.values(collected.sources).reduce((sum, source) => sum + source.usages.length, 0);
}

/**
 * Where a click on a usage leads: its link, or the object that holds it.
 * Returns a route inside admin (`#...`), a URL or `null`.
 *
 * @param socket the admin connection
 * @param source the instance that reported the usage, e.g. `vis-2.0`
 * @param usage the usage
 */
export async function getUsageLink(socket: AdminConnection, source: string, usage: StateUsage): Promise<string | null> {
    if (!usage.link) {
        return usage.objectId ? `#tab-objects/edit/${encodeURIComponent(usage.objectId)}` : null;
    }
    if (usage.link.startsWith('#') || !usage.link.includes('%')) {
        return usage.link;
    }
    // placeholders like in common.localLinks, resolved for the instance that reported the usage
    const [adapter, instance] = [source.replace(/\.\d+$/, ''), parseInt(source.split('.').pop() || '0', 10)];
    const [instances, hosts, adminInstance] = await Promise.all([
        socket.getObjectViewSystem('instance', 'system.adapter.', 'system.adapter.\u9999'),
        socket.getObjectViewSystem('host', 'system.host.', 'system.host.\u9999'),
        socket.getCurrentInstance(),
    ]);
    const hostname = instances[`system.adapter.${source}`]?.common?.host || '';
    const urls = replaceLink(usage.link, adapter, instance, { instances, hosts, hostname, adminInstance });
    return urls[0]?.url || null;
}

/**
 * A pattern of a usage as a regular expression: `*` is a wildcard, `/.../flags` is a regular expression
 *
 * @param pattern the pattern
 * @returns `null` if it is no valid regular expression
 */
export function patternToRegExp(pattern: string): RegExp | null {
    try {
        const regExp = pattern.match(/^\/(.+)\/([a-z]*)$/);
        if (regExp) {
            // with `g` or `y` the expression would remember where it stopped and miss the next ID
            return new RegExp(regExp[1], regExp[2].replace(/[gy]/g, ''));
        }
        return new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    } catch {
        return null;
    }
}

/** How many IDs are matched against the patterns before the browser may render again */
const IDS_PER_SLICE = 2000;

/**
 * The markers of the object browser: for every used ID how often and where.
 * The patterns are matched against the IDs in slices: with many objects and patterns the page stays responsive.
 *
 * @param collected what the backend collected
 * @param stateIds the IDs to match the patterns against (a pattern stands for states, e.g. in a subscription)
 * @param t translation
 */
export async function buildUsageMarkers(
    collected: CollectedStateUsages,
    stateIds: string[],
    t: Translate,
): Promise<Record<string, ObjectBrowserUsage>> {
    const places: Record<string, { count: number; patterns: number; where: Set<string>; patternWhere: Set<string> }> =
        {};
    const placeOf = (id: string): (typeof places)[string] =>
        (places[id] ||= { count: 0, patterns: 0, where: new Set(), patternWhere: new Set() });
    const patterns: { regExp: RegExp; where: string }[] = [];

    for (const [source, data] of Object.entries(collected.sources)) {
        for (const usage of data.usages) {
            // the aliases, enums and custom settings are named by their kind (e.g. "Rooms"), the rest by the instance
            const where = source === SYSTEM_SOURCE ? usage.where[0] || source : source;
            if (usage.pattern) {
                const regExp = patternToRegExp(usage.id);
                if (regExp) {
                    patterns.push({ regExp, where });
                }
            } else {
                const place = placeOf(usage.id);
                place.count++;
                place.where.add(where);
            }
        }
    }

    if (patterns.length) {
        for (let i = 0; i < stateIds.length; i += IDS_PER_SLICE) {
            const end = Math.min(i + IDS_PER_SLICE, stateIds.length);
            for (let j = i; j < end; j++) {
                const id = stateIds[j];
                for (const pattern of patterns) {
                    if (pattern.regExp.test(id)) {
                        const place = placeOf(id);
                        place.patterns++;
                        place.patternWhere.add(pattern.where);
                    }
                }
            }
            await new Promise<void>(resolve => setTimeout(resolve, 0));
        }
    }

    const markers: Record<string, ObjectBrowserUsage> = {};
    for (const [id, place] of Object.entries(places)) {
        const parts: string[] = [];
        if (place.count) {
            parts.push(
                `${place.count > 1 ? t('Used at %s places', place.count) : t('Used at one place')}: ${[...place.where].join(', ')}`,
            );
        }
        if (place.patterns) {
            parts.push(
                `${place.patterns > 1 ? t('Matched by %s patterns', place.patterns) : t('Matched by one pattern')}: ${[...place.patternWhere].join(', ')}`,
            );
        }
        markers[id] = { count: place.count, patterns: place.patterns, title: parts.join('. ') };
    }
    return markers;
}
