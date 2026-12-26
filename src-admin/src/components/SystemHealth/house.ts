/**
 * The house of the system health (`admin:health` with `cmd: 'house'`, see `src/lib/health/house.ts`): the floors and
 * rooms with the devices that have a radio or a problem, the strength of their signals and the ways through the Zigbee
 * mesh. Pure functions, so the tests can use them.
 */

/** How a device talks to ioBroker */
export type Protocol =
    | 'zigbee'
    | 'zwave'
    | 'homematic'
    | 'wlan'
    | 'bluetooth'
    | 'dect'
    | 'enocean'
    | 'lora'
    | 'matter'
    | 'radio'
    | 'other';

export interface HouseFloor {
    /** Empty for the rooms that are on no floor */
    id: string;
    name: ioBroker.StringOrTranslated;
    icon?: string;
}

export interface HouseRoom {
    id: string;
    name: ioBroker.StringOrTranslated;
    icon?: string;
    floor: string;
}

export interface HouseHub {
    /** The instance, e.g. `zigbee.0`, or `wlan` */
    id: string;
    protocol: Protocol;
    adapter: string;
    icon?: string;
    room?: string;
    /** The version of the adapter: the zigbee adapter keeps its map of the mesh since 3.0 */
    version?: string;
}

export interface HouseDevice {
    id: string;
    name: ioBroker.StringOrTranslated;
    icon?: string;
    /** What the device is, e.g. `light`, for an icon if it has none */
    kind?: string;
    instance: string;
    protocol: Protocol;
    hub: string;
    /** The state with the strength of its radio signal */
    signal?: string;
    /** What tells the scale of the signal */
    signalCommon?: { role?: string; unit?: string; max?: number };
    room?: string;
    /** The alias in a room that the room is guessed from, if the device itself is in no room */
    roomFrom?: string;
}

export interface House {
    floors: HouseFloor[];
    rooms: HouseRoom[];
    hubs: HouseHub[];
    devices: HouseDevice[];
}

/** The protocols in the order of the legend, with their colors: the same in the light and the dark theme */
export const PROTOCOLS: { protocol: Protocol; name: string; color: string }[] = [
    { protocol: 'zigbee', name: 'Zigbee', color: '#f2b705' },
    { protocol: 'zwave', name: 'Z-Wave', color: '#3d8ef0' },
    { protocol: 'homematic', name: 'Homematic', color: '#13a8a8' },
    { protocol: 'wlan', name: 'WLAN', color: '#3dbb63' },
    { protocol: 'bluetooth', name: 'Bluetooth', color: '#9a6cf0' },
    { protocol: 'dect', name: 'DECT', color: '#f07a3d' },
    { protocol: 'enocean', name: 'EnOcean', color: '#8fbf3f' },
    { protocol: 'lora', name: 'LoRa', color: '#b0866a' },
    { protocol: 'matter', name: 'Matter', color: '#e8508a' },
    { protocol: 'radio', name: 'Radio', color: '#8a9bb0' },
    { protocol: 'other', name: 'Other', color: '#8a9bb0' },
];

export function protocolColor(protocol: Protocol): string {
    return PROTOCOLS.find(item => item.protocol === protocol)?.color || '#8a9bb0';
}

/** How good a radio link is */
export type Level = 'strong' | 'okay' | 'weak' | 'bad' | 'unknown';

/** The limits of the levels: `bad` is what the deep check reports as a weak signal (`WEAK_SIGNAL` there) */
export const LEVELS = {
    dBm: { strong: -65, okay: -75, bad: -85 },
    lqi: { strong: 120, okay: 70, bad: 30 },
    percent: { strong: 70, okay: 45, bad: 20 },
};

const LQI_NAMES = /^(link_?quality|lqi)$/i;

/**
 * The level of a signal, with the same scales as the deep check: a negative value is in dBm, a positive one in percent
 * (unit `%` or a maximum of 100) or a link quality of 0 - 255 by its name or role. 0 and other scales are unknown.
 */
export function signalLevel(id: string, common: Partial<ioBroker.StateCommon> | undefined, val: unknown): Level {
    if (typeof val !== 'number' || !Number.isFinite(val) || !val) {
        return 'unknown';
    }
    const pick = (limits: { strong: number; okay: number; bad: number }, value: number): Level =>
        value >= limits.strong ? 'strong' : value >= limits.okay ? 'okay' : value > limits.bad ? 'weak' : 'bad';
    if (val < 0) {
        // a receiver hears no less than about -110 dBm: below, it is a code for "no value"
        return val > -120 ? pick(LEVELS.dBm, val) : 'unknown';
    }
    if (common?.unit === '%' || common?.max === 100) {
        return pick(LEVELS.percent, val);
    }
    if (LQI_NAMES.test(id.slice(id.lastIndexOf('.') + 1)) || /^value\.lqi/.test(common?.role || '')) {
        return pick(LEVELS.lqi, val);
    }
    return 'unknown';
}

/** The level of a link quality of the Zigbee mesh (0 - 255) */
export function lqiLevel(lqi: unknown): Level {
    return typeof lqi === 'number' && lqi > 0 ? signalLevel('lqi', { role: 'value.lqi' }, lqi) : 'unknown';
}

/** A signal as text, e.g. "-71 dBm", "LQI 80" or "35 %" */
export function signalText(id: string, common: Partial<ioBroker.StateCommon> | undefined, val: unknown): string {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
        return '';
    }
    if (val < 0) {
        return `${Math.round(val)} ${common?.unit || 'dBm'}`;
    }
    if (common?.unit === '%' || common?.max === 100) {
        return `${Math.round(val)} %`;
    }
    if (LQI_NAMES.test(id.slice(id.lastIndexOf('.') + 1)) || /^value\.lqi/.test(common?.role || '')) {
        return `LQI ${Math.round(val)}`;
    }
    return `${val}${common?.unit ? ` ${common.unit}` : ''}`;
}

/** One entry of the neighbor table of a Zigbee router, as the zigbee adapter gives it in `getMap` */
export interface MeshEntry {
    /** The router whose table it is */
    parent: string;
    /** The neighbor */
    ieeeAddr: string;
    lqi: number | string;
    /** 0: the neighbor is the parent of `parent`, 1: its child, 2: a sibling, 3: none, 4: a former child */
    relationship: number;
    depth: number;
    status?: string;
}

/** The answer of `getMap` of the zigbee adapter: `hasMap` and `timestamp` since 3.x, older versions give the map */
export interface MeshAnswer {
    hasMap?: boolean;
    timestamp?: number;
    lqis?: MeshEntry[];
}

/** The way of a device into the mesh: to its parent, or for a router the neighbor that is nearest to the coordinator */
export interface Uplink {
    /** The device ID of the parent, or the ID of the hub for the coordinator */
    to: string;
    lqi: number;
}

/** The ID of the object of a Zigbee device in the zigbee adapter, e.g. `zigbee.0.00158d0001a2b3c4` */
export function zigbeeDeviceId(instance: string, ieeeAddr: string): string {
    return `${instance}.${ieeeAddr.replace(/^0x/i, '').toLowerCase()}`;
}

/**
 * The uplinks of the devices of one zigbee instance, from the neighbor tables of the routers. A device that a router
 * lists as its child has this router as its parent. A router has no parent: it gets the neighbor with the smallest
 * depth, the coordinator before all others, and of those the one with the best link quality. A device that is not
 * known in the house stands for the coordinator if it has the depth 0, else it is left out.
 *
 * @param instance the zigbee instance, which is the hub
 * @param entries the neighbor tables
 * @param known the IDs of the devices in the house
 */
export function meshUplinks(instance: string, entries: MeshEntry[], known: Set<string>): Map<string, Uplink> {
    const depth = new Map<string, number>();
    for (const entry of entries) {
        if (typeof entry.depth === 'number' && entry.ieeeAddr) {
            depth.set(entry.ieeeAddr, Math.min(depth.get(entry.ieeeAddr) ?? 99, entry.depth));
        }
    }
    const routers = new Set(entries.map(entry => entry.parent).filter(Boolean));
    const coordinators = new Set(
        [...depth].filter(([ieee, d]) => d === 0 && !known.has(zigbeeDeviceId(instance, ieee))).map(([ieee]) => ieee),
    );
    const idOf = (ieee: string): string | null => {
        if (coordinators.has(ieee)) {
            return instance;
        }
        const id = zigbeeDeviceId(instance, ieee);
        return known.has(id) ? id : null;
    };

    const parents = new Map<string, Uplink>();
    const candidates = new Map<string, { to: string; lqi: number; depth: number }[]>();
    for (const entry of entries) {
        const lqi = typeof entry.lqi === 'number' ? entry.lqi : 0;
        if (!entry.parent || entry.parent === 'undefined' || !entry.ieeeAddr || lqi <= 0) {
            continue;
        }
        if (entry.relationship === 1 && !routers.has(entry.ieeeAddr)) {
            // an end device and its parent
            const child = idOf(entry.ieeeAddr);
            const parent = idOf(entry.parent);
            if (child && parent && child !== instance) {
                const known = parents.get(child);
                if (!known || known.lqi < lqi) {
                    parents.set(child, { to: parent, lqi });
                }
            }
            continue;
        }
        if (entry.relationship > 2 || !routers.has(entry.ieeeAddr)) {
            continue;
        }
        // a link between two routers: each may lead the other nearer to the coordinator
        const from = idOf(entry.ieeeAddr);
        const to = idOf(entry.parent);
        if (from && to && from !== instance) {
            candidates.set(from, [
                ...(candidates.get(from) || []),
                { to, lqi, depth: to === instance ? -1 : (depth.get(entry.parent) ?? 99) },
            ]);
        }
        if (from && to && to !== instance) {
            candidates.set(to, [
                ...(candidates.get(to) || []),
                { to: from, lqi, depth: from === instance ? -1 : (depth.get(entry.ieeeAddr) ?? 99) },
            ]);
        }
    }
    const uplinks = new Map<string, Uplink>(parents);
    for (const [router, list] of candidates) {
        if (uplinks.has(router)) {
            continue;
        }
        const ownDepth = depth.get([...routers].find(ieee => zigbeeDeviceId(instance, ieee) === router) || '');
        const nearer = list.filter(item => ownDepth === undefined || item.depth < ownDepth);
        const best = (nearer.length ? nearer : list).sort((a, b) => a.depth - b.depth || b.lqi - a.lqi)[0];
        if (best) {
            uplinks.set(router, { to: best.to, lqi: best.lqi });
        }
    }
    // a loop of routers that lead to each other never reaches the coordinator: such links are kept, they are real
    return uplinks;
}

/** The devices that other devices have as their uplink: the routers that are used */
export function usedRouters(uplinks: Map<string, Uplink>, hubs: Set<string>): Set<string> {
    return new Set([...uplinks.values()].map(link => link.to).filter(to => !hubs.has(to)));
}

/** The way of a device to its hub through the uplinks, without loops: the IDs after the device */
export function pathToHub(device: string, uplinks: Map<string, Uplink>, hub: string): string[] {
    const path: string[] = [];
    let current = device;
    for (let i = 0; i < 20; i++) {
        const next = uplinks.get(current)?.to;
        if (!next || path.includes(next) || next === device) {
            break;
        }
        path.push(next);
        if (next === hub) {
            break;
        }
        current = next;
    }
    return path;
}

/** The kinds of findings that are about a device and that the house shows at the device */
export const HOUSE_CHECKS = ['unreachable', 'lowBattery', 'silent', 'unconfirmed', 'weakSignal'];

/** The findings of each device, by its ID: a finding about a state below a device, e.g. a target of a Ping, too */
export function findingsByDevice<T extends { check: string; subject: string }>(
    items: T[],
    devices: string[],
): Map<string, T[]> {
    const byDevice = new Map<string, T[]>();
    const ids = new Set(devices);
    for (const item of items) {
        if (!HOUSE_CHECKS.includes(item.check)) {
            continue;
        }
        let device: string | undefined = ids.has(item.subject) ? item.subject : undefined;
        if (!device) {
            device = devices.find(id => item.subject.startsWith(`${id}.`));
        }
        if (device) {
            byDevice.set(device, [...(byDevice.get(device) || []), item]);
        }
    }
    return byDevice;
}

/** A name in the language of the user */
export function nameOf(name: ioBroker.StringOrTranslated | undefined, lang: string, fallback = ''): string {
    if (!name) {
        return fallback;
    }
    if (typeof name === 'string') {
        return name;
    }
    return (name as Record<string, string>)[lang] || name.en || Object.values(name)[0] || fallback;
}

/**
 * The numbers above the house: the devices, those with a weak signal and, of them, those with a signal that is too
 * weak (only these are what the list of findings reports), and those that are not reached
 *
 * @param all how many devices the house shows
 * @param links the line of each device
 */
export function linkCounts(
    all: number,
    links: { level: Level; unreachable: boolean }[],
): { all: number; weak: number; tooWeak: number; unreachable: number } {
    const counts = { all, weak: 0, tooWeak: 0, unreachable: 0 };
    for (const link of links) {
        if (link.unreachable) {
            counts.unreachable++;
        } else if (link.level === 'weak' || link.level === 'bad') {
            counts.weak++;
            if (link.level === 'bad') {
                counts.tooWeak++;
            }
        }
    }
    return counts;
}
