/**
 * The documentation of an installation as Markdown (#3886): hosts and instances, rooms, devices, what depends on each
 * device, what every script, view or scene uses, and what is not known.
 *
 * The usages come from `collectStateUsages`. A usage of an alias counts for the device that the alias points to, so
 * "What depends on the window contact?" is answered even if all scripts use the alias.
 *
 * Only names, IDs and relations are written, taken field by field: no values, no `native`, no source code. The order
 * is stable, and the time of creation stands in one line of its own, so two exports can be compared.
 */
import { buildDiagram, MAX_PLACES_OF_DIAGRAM, MIN_PLACES_OF_DIAGRAM } from './documentationDiagram';
import { aliasTargets, deviceAbove, instanceOfId, type Objects } from './health/audit';
import {
    SYSTEM_SOURCE,
    type CollectedStateUsages,
    type StateUsage,
    type StateUsageAccess,
    type StateUsagesSource,
} from './stateUsages';

export interface DocumentationOptions {
    lang: ioBroker.Languages;
    /** Translates a text of admin into the language */
    translate: (text: string) => string;
    created: Date;
    /** Draw what uses a device, if it is used in a few places */
    diagrams?: boolean;
}

/** A pattern that matches more devices is listed only among the patterns, not at every device */
const MAX_DEVICES_OF_PATTERN = 20;

const ACCESS_TEXTS: Record<StateUsageAccess, string> = {
    trigger: 'reacts to',
    read: 'reads',
    write: 'writes',
};
const ACCESS_ORDER: StateUsageAccess[] = ['trigger', 'read', 'write'];

/** A device, or a data point that belongs to no device */
interface Entry {
    id: string;
    name: string;
    isDevice: boolean;
    /** IDs of the enums */
    rooms: Set<string>;
    functions: Set<string>;
    /** The aliases that point to it */
    aliases: Set<string>;
    relations: Map<string, Relation>;
    /** The relations by whole places, for the diagram */
    placeUses: Map<string, PlaceUse>;
}

/** One place that uses an entry in one way */
interface Relation {
    source: string;
    where: string[];
    access: StateUsageAccess[];
    active: boolean;
    runtime: boolean;
    pattern: boolean;
    /** The used IDs or the patterns */
    ids: Set<string>;
}

/** How one place uses an entry, directly or over one alias */
interface PlaceUse {
    source: string;
    place: Place;
    alias?: string;
    access: Set<StateUsageAccess>;
    /** All uses are only seen at runtime, or by a pattern */
    runtime: boolean;
    pattern: boolean;
}

/** A script, view, scene, ... with all it uses */
interface Place {
    key: string;
    where: string[];
    active: boolean;
    entries: Set<string>;
    patterns: Set<string>;
}

/** A text for Markdown: nothing in it is taken as formatting, link or HTML */
export function escapeText(text: string): string {
    return text
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[\\`*_{}[\]<>|~#&$@]/g, '\\$&')
        .replace(/:\/\//g, '\\://')
        .replace(/\bwww\./gi, match => `${match.slice(0, -1)}\\.`)
        .replace(/^([-+=])/, '\\$1')
        .replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');
}

/**
 * An ID or a pattern as code in a cell of a table. A pipe ends the cell even in code, and a backslash before it is no
 * help if the text has one there already (`a\|b` in a regular expression), so such a text is written as HTML.
 */
export function codeCell(text: string): string {
    const line = text.replace(/\s+/g, ' ');
    if (line.includes('|')) {
        // every special character as its code: it is neither HTML nor formatting then
        return `<code>${line.replace(/[!-,:-@[-`{-~]/g, char => `&#${char.charCodeAt(0)};`)}</code>`;
    }
    const longest = Math.max(0, ...(line.match(/`+/g) || []).map(ticks => ticks.length));
    const fence = '`'.repeat(longest + 1);
    return longest ? `${fence} ${line} ${fence}` : `${fence}${line}${fence}`;
}

/** The anchor of an ID: the same in every export, and different for different IDs */
function anchorOf(id: string): string {
    return `id-${id.replace(/[^A-Za-z0-9]/g, char => (char === '.' ? '-' : `_${char.charCodeAt(0).toString(16)}_`))}`;
}

/** A pattern of a usage (`*` as wildcard or `/.../flags`) as a regular expression, `null` if it is wrong */
function patternToRegExp(pattern: string): RegExp | null {
    const regExp = /^\/(.+)\/([a-z]*)$/.exec(pattern);
    try {
        // with `g` or `y` the expression would remember where it stopped and miss the next ID
        return regExp
            ? new RegExp(regExp[1], regExp[2].replace(/[gy]/g, ''))
            : new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    } catch {
        return null;
    }
}

/** The ID and all IDs above it, the nearest first, but not the instance (`hue.0`) */
function selfAndAbove(id: string): string[] {
    const parts = id.split('.');
    const result: string[] = [];
    for (let i = parts.length; i > 2; i--) {
        result.push(parts.slice(0, i).join('.'));
    }
    return result.length ? result : [id];
}

/** The devices and the data points without a device, and which ID belongs to which of them */
class Inventory {
    readonly entries = new Map<string, Entry>();
    /** Objects in a room or function that are in no device: they count as devices */
    private readonly containers = new Set<string>();
    /** What an alias, or an object above aliases, stands for */
    private readonly aliasOwners = new Map<string, Set<string>>();

    constructor(
        private readonly objects: Objects,
        private readonly nameOf: (id: string) => string,
    ) {
        for (const [id, obj] of Object.entries(objects)) {
            if (obj?.type === 'device' && !id.startsWith('alias.') && this.isData(id)) {
                this.add(id, true);
            }
        }
        const deviceIds = [...this.entries.keys()].sort();
        const groups = this.readEnums();
        for (const { members } of groups) {
            for (const id of members) {
                if (!id.startsWith('alias.') && objects[id] && this.isData(id) && !this.nearest(id)) {
                    // a folder with devices below it puts them into the room, but it is no device
                    if (id.split('.').length > 2 && !this.below(deviceIds, id).length) {
                        const container = objects[id]?.type === 'state' ? deviceAbove(objects, id) || id : id;
                        this.containers.add(container);
                        this.add(container, true);
                    }
                }
            }
        }
        this.readAliases();
        for (const { enumId, isRoom, members } of groups) {
            for (const id of members) {
                if (!this.isData(id)) {
                    continue;
                }
                const owners = id.startsWith('alias.')
                    ? [...(this.aliasOwners.get(id) || [])]
                    : [this.nearest(id)].filter((owner): owner is string => !!owner);
                for (const owner of owners.length ? owners : this.below(deviceIds, id)) {
                    const entry = this.entries.get(owner);
                    (isRoom ? entry?.rooms : entry?.functions)?.add(enumId);
                }
            }
        }
    }

    /** Whether the ID belongs to an adapter, the user or the aliases, and not to the system */
    private isData(id: string): boolean {
        return !!instanceOfId(id) || id.startsWith('0_userdata.') || id.startsWith('alias.');
    }

    private readEnums(): { enumId: string; isRoom: boolean; members: string[] }[] {
        return Object.keys(this.objects)
            .filter(id => /^enum\.(rooms|functions)\../.test(id) && this.objects[id]?.type === 'enum')
            .sort()
            .map(enumId => {
                const members: unknown = (this.objects[enumId]?.common as ioBroker.EnumCommon | undefined)?.members;
                return {
                    enumId,
                    isRoom: enumId.startsWith('enum.rooms.'),
                    members: Array.isArray(members)
                        ? members.filter((id): id is string => typeof id === 'string').sort()
                        : [],
                };
            });
    }

    /** What the aliases stand for: the devices of their targets, else the alias device or the targets themselves */
    private readAliases(): void {
        const groups = new Map<string, { id: string; targets: string[] }[]>();
        for (const id of Object.keys(this.objects).sort()) {
            const obj = this.objects[id];
            if (!id.startsWith('alias.') || obj?.type !== 'state') {
                continue;
            }
            const targets = aliasTargets(obj);
            const group = deviceAbove(this.objects, id);
            groups.set(group || id, [...(groups.get(group || id) || []), { id, targets }]);
        }
        for (const [group, aliases] of groups) {
            const hasDevice = aliases.some(({ targets }) => targets.some(target => this.nearest(target)));
            const isGroup = this.objects[group]?.type !== 'state';
            for (const { id, targets } of aliases) {
                let owners: string[];
                if (!hasDevice && isGroup) {
                    owners = [group];
                    this.add(group, true);
                } else {
                    owners = targets.map(target => this.nearest(target) || target);
                    if (!owners.length) {
                        owners = [id];
                    }
                }
                for (const owner of owners) {
                    const entry = this.add(owner);
                    if (owner !== id && owner !== group) {
                        entry.aliases.add(id);
                    }
                    for (const above of selfAndAbove(id)) {
                        const known = this.aliasOwners.get(above) || new Set<string>();
                        known.add(owner);
                        this.aliasOwners.set(above, known);
                    }
                }
            }
        }
    }

    private add(id: string, isDevice = false): Entry {
        let entry = this.entries.get(id);
        if (!entry) {
            entry = {
                id,
                name: this.nameOf(id),
                isDevice,
                rooms: new Set(),
                functions: new Set(),
                aliases: new Set(),
                relations: new Map(),
                placeUses: new Map(),
            };
            this.entries.set(id, entry);
        }
        entry.isDevice ||= isDevice;
        return entry;
    }

    /** The device of an ID: the nearest object of the type device, else what stands for a device in a room */
    private nearest(id: string): string | undefined {
        const ids = selfAndAbove(id);
        return (
            ids.find(above => this.objects[above]?.type === 'device' && this.entries.has(above)) ||
            ids.find(above => this.containers.has(above))
        );
    }

    /** The devices below an ID */
    private below(sorted: string[], id: string): string[] {
        return sorted.filter(device => device.startsWith(`${id}.`));
    }

    /** The IDs of the entries that an ID stands for, without creating them */
    ownersOf(id: string): string[] {
        if (id.startsWith('alias.')) {
            return [...(this.aliasOwners.get(id) || [id])];
        }
        return [this.nearest(id) || id];
    }

    /** The entries that an ID stands for */
    resolve(id: string): Entry[] {
        return this.ownersOf(id).map(owner => this.add(owner));
    }
}

/**
 * Build the documentation
 *
 * @param objects all objects
 * @param collected the usages of all states (`collectStateUsages` without `ids`)
 * @param options language, translation and time
 */
export async function buildDocumentation(
    objects: Objects,
    collected: CollectedStateUsages,
    options: DocumentationOptions,
): Promise<string> {
    const { lang, created } = options;
    const t = (text: string, ...args: (string | number)[]): string => {
        const parts = [...args];
        return options.translate(text).replace(/%s/g, () => String(parts.shift() ?? ''));
    };
    const collator = new Intl.Collator(lang, { numeric: true });
    /** By the language, and what is equal there by the characters: the order never depends on the database */
    const compare = (a: string, b: string): number => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
    const textOf = (name: unknown): string => {
        if (typeof name === 'string') {
            return name.trim();
        }
        const texts = (name && typeof name === 'object' ? name : {}) as Record<string, unknown>;
        return (
            [texts[lang], texts.en, ...Object.values(texts)].find(
                (text): text is string => typeof text === 'string' && !!text.trim(),
            ) || ''
        ).trim();
    };
    const nameOf = (id: string): string => textOf(objects[id]?.common?.name) || id.split('.').pop() || id;

    /** `Upper floor › Bathroom` */
    const enumName = (id: string): string => {
        const parts = id.split('.');
        return parts
            .slice(2)
            .map((_part, i) => nameOf(parts.slice(0, i + 3).join('.')))
            .join(' › ');
    };

    const inventory = new Inventory(objects, nameOf);
    const places = new Map<string, Map<string, Place>>();
    const patterns = new Map<string, { source: string; pattern: string; where: Set<string>; count: number }>();

    const placeOf = (source: string, usage: StateUsage): Place => {
        const ofSource = places.get(source) || new Map<string, Place>();
        places.set(source, ofSource);
        // The whole script or view, not its lines or widgets: up to the name of the object that holds the usage,
        // else the first two levels, e.g. project and view
        const holder = usage.objectId && objects[usage.objectId] ? usage.where.indexOf(nameOf(usage.objectId)) : -1;
        const where = usage.where.slice(0, holder === -1 ? 2 : holder + 1);
        const key = JSON.stringify([usage.objectId, where, usage.active !== false]);
        const place = ofSource.get(key) || {
            key,
            where,
            active: usage.active !== false,
            entries: new Set<string>(),
            patterns: new Set<string>(),
        };
        ofSource.set(key, place);
        return place;
    };
    const relate = (entry: Entry, source: string, usage: StateUsage, place: Place): void => {
        const access = ACCESS_ORDER.filter(item => usage.access?.includes(item));
        const active = usage.active !== false;
        const key = JSON.stringify([source, usage.where, access, active, !!usage.runtime, !!usage.pattern]);
        const relation = entry.relations.get(key) || {
            source,
            where: usage.where,
            access,
            active,
            runtime: !!usage.runtime,
            pattern: !!usage.pattern,
            ids: new Set<string>(),
        };
        relation.ids.add(usage.id);
        entry.relations.set(key, relation);

        const alias = entry.aliases.has(usage.id) ? usage.id : undefined;
        const placeKey = JSON.stringify([source, place.key, alias]);
        const placeUse = entry.placeUses.get(placeKey) || {
            source,
            place,
            alias,
            access: new Set<StateUsageAccess>(),
            runtime: true,
            pattern: true,
        };
        access.forEach(item => placeUse.access.add(item));
        placeUse.runtime &&= !!usage.runtime;
        placeUse.pattern &&= !!usage.pattern;
        entry.placeUses.set(placeKey, placeUse);
    };

    const stateIds = Object.keys(objects).filter(id => objects[id]?.type === 'state');
    const matches = new Map<string, string[]>();
    for (const [source, data] of Object.entries(collected.sources)) {
        if (source === SYSTEM_SOURCE) {
            // aliases, rooms and functions are read from the objects
            continue;
        }
        for (const usage of data.usages) {
            const place = placeOf(source, usage);
            if (!usage.pattern) {
                for (const entry of inventory.resolve(usage.id)) {
                    relate(entry, source, usage, place);
                    place.entries.add(entry.id);
                }
                continue;
            }
            place.patterns.add(usage.id);
            let owners = matches.get(usage.id);
            if (!owners) {
                const regExp = patternToRegExp(usage.id);
                const found = new Set<string>();
                for (const id of regExp ? stateIds : []) {
                    if (regExp!.test(id)) {
                        inventory.ownersOf(id).forEach(owner => found.add(owner));
                    }
                }
                owners = [...found];
                matches.set(usage.id, owners);
                // many patterns on many states: the adapter answers others in between
                await new Promise<void>(resolve => setImmediate(resolve));
            }
            const key = JSON.stringify([source, usage.id]);
            const pattern = patterns.get(key) || {
                source,
                pattern: usage.id,
                where: new Set<string>(),
                count: owners.length,
            };
            pattern.where.add(usage.where.join(' › '));
            patterns.set(key, pattern);
            if (owners.length <= MAX_DEVICES_OF_PATTERN) {
                owners.forEach(owner => inventory.resolve(owner).forEach(entry => relate(entry, source, usage, place)));
            }
        }
    }

    // the devices before the data points
    const entries = [...inventory.entries.values()].sort(
        (a, b) => Number(b.isDevice) - Number(a.isDevice) || compare(a.name, b.name) || compare(a.id, b.id),
    );
    const devices = entries.filter(entry => entry.isDevice);
    const isShown = (entry: Entry): boolean => !!entry.relations.size || !!entry.aliases.size;
    const usedDevices = devices.filter(isShown);
    const points = entries.filter(entry => !entry.isDevice && entry.relations.size);

    const lines: string[] = [];
    const heading = (level: number, text: string, anchor: string): void => {
        lines.push(`<a id="${anchor}"></a>`, '', `${'#'.repeat(level)} ${escapeText(text)}`, '');
    };
    const table = (titles: string[], rows: string[][]): void => {
        lines.push(`| ${titles.map(title => escapeText(t(title))).join(' | ')} |`);
        lines.push(`|${titles.map(() => '---').join('|')}|`);
        rows.forEach(cells => lines.push(`| ${cells.join(' | ')} |`));
        lines.push('');
    };
    const paragraph = (text: string): void => {
        lines.push(text, '');
    };
    const link = (entry: Entry): string =>
        entry.isDevice && isShown(entry)
            ? `[${escapeText(entry.name)}](#${anchorOf(entry.id)})`
            : entry.isDevice
              ? escapeText(entry.name)
              : codeCell(entry.id);
    const enumList = (ids: Iterable<string>): string => [...ids].map(enumName).sort(compare).map(escapeText).join(', ');
    const codes = (ids: Iterable<string>): string => [...ids].sort(compare).map(codeCell).join(', ');
    const placeText = (where: string[]): string => escapeText(where.join(' › '));

    // the instances
    const instanceIds = Object.keys(objects)
        .filter(id => id.startsWith('system.adapter.') && objects[id]?.type === 'instance')
        .map(id => id.substring('system.adapter.'.length))
        .sort(compare);
    const hostIds = Object.keys(objects)
        .filter(id => id.startsWith('system.host.') && objects[id]?.type === 'host')
        .sort(compare);
    const rooms = Object.keys(objects)
        .filter(id => id.startsWith('enum.rooms.') && objects[id]?.type === 'enum')
        .map(id => ({ id, name: enumName(id) }))
        .sort((a, b) => compare(a.name, b.name) || compare(a.id, b.id));

    lines.push(`# ${escapeText(t('Documentation of the ioBroker installation'))}`, '');
    const pad = (value: number): string => String(value).padStart(2, '0');
    paragraph(
        escapeText(
            t(
                'Created: %s',
                `${created.getFullYear()}-${pad(created.getMonth() + 1)}-${pad(created.getDate())} ${pad(created.getHours())}:${pad(created.getMinutes())}`,
            ),
        ),
    );
    paragraph(
        escapeText(
            t(
                'This document contains names, IDs and relations from the configuration. It contains no values, no settings of the instances and no source code.',
            ),
        ),
    );

    const sections: [title: string, anchor: string, count: number][] = [
        ['Hosts and instances', 'instances', instanceIds.length],
        ['Rooms', 'rooms', rooms.length],
        ['Devices', 'devices', devices.length],
        ['What depends on a device', 'dependencies', usedDevices.length],
        ['Other used data points', 'points', points.length],
        ['What scripts, views and scenes use', 'places', [...places.values()].reduce((sum, p) => sum + p.size, 0)],
        ['Patterns', 'patterns', patterns.size],
        ['Gaps', 'gaps', 0],
    ];
    heading(2, t('Contents'), 'contents');
    sections.forEach(([title, anchor, count]) =>
        lines.push(`- [${escapeText(t(title))}](#${anchor})${count ? ` (${count})` : ''}`),
    );
    lines.push('');
    const section = (index: number): void => heading(2, t(sections[index][0]), sections[index][1]);

    section(0);
    table(
        ['Host', 'js-controller', 'Platform'],
        hostIds.map(id => {
            const common = (objects[id]?.common || {}) as Partial<ioBroker.HostCommon>;
            return [
                escapeText(id.substring('system.host.'.length)),
                escapeText(common.installedVersion || ''),
                escapeText(common.platform || ''),
            ];
        }),
    );
    table(
        ['Instance', 'Adapter', 'Version', 'Host', 'State'],
        instanceIds.map(id => {
            const common = (objects[`system.adapter.${id}`]?.common || {}) as Partial<ioBroker.InstanceCommon>;
            return [
                codeCell(id),
                escapeText(textOf(common.titleLang) || textOf(common.title) || common.name || ''),
                escapeText(common.version || ''),
                escapeText(common.host || ''),
                escapeText(t(common.enabled ? 'enabled' : 'disabled')),
            ];
        }),
    );

    section(1);
    if (!rooms.length) {
        paragraph(escapeText(t('There are no rooms.')));
    }
    for (const room of rooms) {
        heading(3, room.name, anchorOf(room.id));
        const inRoom = entries.filter(entry => entry.rooms.has(room.id));
        if (inRoom.length) {
            table(
                ['Device', 'Functions', 'ID'],
                inRoom.map(entry => [link(entry), enumList(entry.functions), codeCell(entry.id)]),
            );
        } else {
            paragraph(escapeText(t('No devices.')));
        }
    }

    section(2);
    if (devices.length) {
        table(
            ['Device', 'ID', 'Rooms', 'Functions', 'Number of uses'],
            devices.map(entry => [
                link(entry),
                codeCell(entry.id),
                enumList(entry.rooms),
                enumList(entry.functions),
                String(new Set([...entry.relations.values()].map(r => JSON.stringify([r.source, r.where]))).size),
            ]),
        );
    } else {
        paragraph(escapeText(t('No devices.')));
    }

    const useText = (use: Pick<Relation, 'access' | 'pattern' | 'runtime' | 'active'>): string =>
        [
            ...use.access.map(access => t(ACCESS_TEXTS[access])),
            ...(use.access.length ? [] : [t('mentions')]),
            ...(use.pattern ? [t('by a pattern')] : []),
            ...(use.runtime ? [t('only seen at runtime')] : []),
            ...(use.active ? [] : [t('disabled')]),
        ].join(', ');
    const relationRows = (entry: Entry): string[][] =>
        [...entry.relations.values()]
            .sort(
                (a, b) =>
                    compare(a.source, b.source) ||
                    compare(a.where.join(' › '), b.where.join(' › ')) ||
                    compare(a.access.join(), b.access.join()) ||
                    Number(a.runtime) - Number(b.runtime) ||
                    Number(a.pattern) - Number(b.pattern) ||
                    Number(b.active) - Number(a.active),
            )
            .map(relation => [
                codeCell(relation.source),
                placeText(relation.where),
                escapeText(useText(relation)),
                codes(relation.ids),
            ]);
    const diagramOf = (entry: Entry): string[] | null =>
        buildDiagram(
            entry.name,
            [...entry.placeUses.values()].map(({ source, place, alias, access, runtime, pattern }) => ({
                source,
                key: place.key,
                place: place.where.join(' › '),
                alias,
                label: useText({
                    access: ACCESS_ORDER.filter(item => access.has(item)),
                    runtime,
                    pattern,
                    active: place.active,
                }),
                dashed: runtime || pattern || !place.active,
            })),
            compare,
        );
    const relationTitles = ['Instance', 'Place', 'Use', 'Data points'];

    section(3);
    paragraph(
        escapeText(
            t(
                'A use tells that the configuration names a data point. It does not prove that something was switched. A use of an alias is listed at the device that the alias points to.',
            ),
        ),
    );
    if (options.diagrams) {
        paragraph(
            escapeText(
                t(
                    'A device that is used in %s to %s places has a diagram. An arrow points from the place to the device or to its alias. It is dashed if the use is disabled, comes from a pattern or was only seen at runtime.',
                    MIN_PLACES_OF_DIAGRAM,
                    MAX_PLACES_OF_DIAGRAM,
                ),
            ),
        );
    }
    for (const entry of usedDevices) {
        heading(3, entry.name, anchorOf(entry.id));
        lines.push(`- ${escapeText(t('ID'))}: ${codeCell(entry.id)}`);
        if (entry.rooms.size) {
            lines.push(`- ${escapeText(t('Rooms'))}: ${enumList(entry.rooms)}`);
        }
        if (entry.aliases.size) {
            lines.push(`- ${escapeText(t('Aliases'))}: ${codes(entry.aliases)}`);
        }
        lines.push('');
        const diagram = options.diagrams ? diagramOf(entry) : null;
        if (diagram) {
            lines.push(...diagram, '');
        }
        if (entry.relations.size) {
            table(relationTitles, relationRows(entry));
        }
    }

    section(4);
    if (points.length) {
        table(
            ['Data point', 'Name', ...relationTitles.slice(0, 3)],
            points.flatMap(entry =>
                relationRows(entry).map((row, i) => [
                    i ? '' : codeCell(entry.id),
                    i ? '' : objects[entry.id] ? escapeText(entry.name) : escapeText(t('does not exist')),
                    ...row.slice(0, 3),
                ]),
            ),
        );
    } else {
        paragraph(escapeText(t('None.')));
    }

    section(5);
    if (!places.size) {
        paragraph(escapeText(t('None.')));
    }
    for (const source of [...places.keys()].sort(compare)) {
        heading(3, source, `places-${anchorOf(source)}`);
        table(
            ['Place', 'State', 'Uses'],
            [...places.get(source)!.entries()]
                .sort(
                    ([keyA, a], [keyB, b]) =>
                        compare(a.where.join(' › '), b.where.join(' › ')) ||
                        Number(b.active) - Number(a.active) ||
                        compare(keyA, keyB),
                )
                .map(([, place]) => [
                    placeText(place.where),
                    escapeText(t(place.active ? 'enabled' : 'disabled')),
                    [
                        ...entries.filter(entry => place.entries.has(entry.id)).map(link),
                        ...[...place.patterns].sort(compare).map(codeCell),
                    ].join(', '),
                ]),
        );
    }

    section(6);
    if (patterns.size) {
        paragraph(
            escapeText(
                t(
                    'A pattern stands for many data points. At a device it is only listed if it matches at most %s devices.',
                    MAX_DEVICES_OF_PATTERN,
                ),
            ),
        );
        table(
            ['Pattern', 'Instance', 'Place', 'Matching devices'],
            [...patterns.values()]
                .sort((a, b) => compare(a.pattern, b.pattern) || compare(a.source, b.source))
                .map(({ pattern, source, where, count }) => [
                    codeCell(pattern),
                    codeCell(source),
                    [...where].sort(compare).map(escapeText).join('; '),
                    String(count),
                ]),
        );
    } else {
        paragraph(escapeText(t('None.')));
    }

    section(7);
    const gaps: [string, string, string][] = [];
    const reasonOf = (source: StateUsagesSource): string =>
        source.notRunning
            ? t('The instance does not run, so its uses are missing.')
            : source.timeout
              ? t('The instance did not answer in time, so its uses are missing.')
              : source.error
                ? t('The instance could not tell all its uses: %s', source.error)
                : '';
    for (const [source, data] of Object.entries(collected.sources)) {
        const reason = reasonOf(data);
        if (reason) {
            gaps.push([source, codeCell(source), escapeText(reason)]);
        }
    }
    for (const [id, obj] of Object.entries(objects)) {
        if (id.startsWith('alias.') && obj?.type === 'state') {
            const missing = aliasTargets(obj).filter(target => !objects[target]);
            if (missing.length) {
                const text = escapeText(t('The alias points to a data point that does not exist:'));
                gaps.push([id, codeCell(id), `${text} ${codes(missing)}`]);
            }
        }
    }
    if (gaps.length) {
        table(
            ['Where', 'What is missing'],
            gaps.sort((a, b) => compare(a[0], b[0])).map(([, where, what]) => [where, what]),
        );
    }
    const roomless = devices.filter(entry => !entry.rooms.size).length;
    if (roomless) {
        paragraph(escapeText(t('Devices without a room: %s', roomless)));
    }
    const silent = instanceIds.filter(id => !collected.asked.includes(id));
    if (silent.length) {
        paragraph(
            `${escapeText(t('These instances cannot tell which data points they use. If they use data points of other adapters, this is missing here:'))} ${silent.map(codeCell).join(', ')}`,
        );
    }
    return `${lines.join('\n').trimEnd()}\n`;
}
