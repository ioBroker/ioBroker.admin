/**
 * The house of the system health: the floors with their rooms, and in them the devices with a radio or with a problem,
 * each with the hub that it talks through. The page draws it as a house, the lines from the devices to their hubs show
 * the strength of their signals. Everything here is a pure function of the objects and the findings of the last deep
 * check, so it can be tested without a database.
 */
import {
    aliasTargets,
    DEVICE_CHECKS,
    deviceAbove,
    deviceInstance,
    instanceOfId,
    objectIcon,
    signalStates,
    type Finding,
    type Objects,
} from './audit';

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

/** A floor: a room on the first level of `enum.rooms` that has rooms below it or is named like a floor */
export interface HouseFloor {
    /** Empty for the rooms that are on no floor */
    id: string;
    name: ioBroker.StringOrTranslated;
    icon?: string;
}

/** A room, or a floor itself for the devices that are directly in it */
export interface HouseRoom {
    id: string;
    name: ioBroker.StringOrTranslated;
    icon?: string;
    floor: string;
}

/** What talks to the devices of one kind: an instance, or the WLAN for all devices in it */
export interface HouseHub {
    /** The instance, e.g. `zigbee.0`, or `wlan` */
    id: string;
    protocol: Protocol;
    /** The adapter, e.g. `zigbee`; empty for the WLAN */
    adapter: string;
    /** The icon of the adapter, below admin */
    icon?: string;
    /** The room of the hub, if the instance is in one */
    room?: string;
    /** The version of the adapter: the zigbee adapter keeps its map of the mesh since 3.0 */
    version?: string;
}

/** A device with a radio or with a problem */
export interface HouseDevice {
    id: string;
    name: ioBroker.StringOrTranslated;
    /** The icon of the object, as the object browser shows it */
    icon?: string;
    /** What the device is, guessed from the roles of its states, for an icon if it has none, e.g. `light` */
    kind?: string;
    instance: string;
    protocol: Protocol;
    /** The ID of the hub in `hubs` */
    hub: string;
    /** The state with the strength of its radio signal */
    signal?: string;
    /** What tells the scale of the signal */
    signalCommon?: { role?: string; unit?: string; max?: number };
    /** The room, or nothing if it is in none */
    room?: string;
    /**
     * The alias in a room that points to a state of the device, if the device itself is in no room: its room is only
     * guessed from it
     */
    roomFrom?: string;
}

export interface House {
    /** From the top to the bottom; the rooms on no floor last, with an empty ID */
    floors: HouseFloor[];
    rooms: HouseRoom[];
    hubs: HouseHub[];
    devices: HouseDevice[];
}

/** The adapters by the way they talk to their devices; an adapter that is not here gets `radio` with a signal state */
const PROTOCOLS: Record<string, Protocol> = {
    zigbee: 'zigbee',
    zigbee2mqtt: 'zigbee',
    deconz: 'zigbee',
    hue: 'zigbee',
    'hue-extended': 'zigbee',
    tradfri: 'zigbee',
    zwave2: 'zwave',
    zwave: 'zwave',
    'hm-rpc': 'homematic',
    hmip: 'homematic',
    'hm-rega': 'homematic',
    shelly: 'wlan',
    sonoff: 'wlan',
    esphome: 'wlan',
    wled: 'wlan',
    tuya: 'wlan',
    'mihome-vacuum': 'wlan',
    'fully-tablet-control': 'wlan',
    fullybrowser: 'wlan',
    tasmota: 'wlan',
    'unifi-network': 'wlan',
    unifi: 'wlan',
    ble: 'bluetooth',
    'ble-gateway': 'bluetooth',
    'shelly-blegw': 'bluetooth',
    mopeka: 'bluetooth',
    'victron-ble': 'bluetooth',
    wattcycle: 'bluetooth',
    fritzdect: 'dect',
    enocean: 'enocean',
    lorawan: 'lora',
    ttn: 'lora',
    matter: 'matter',
};

/** Devices that talk otherwise than the other devices of their adapter, e.g. Shelly BLU through a Shelly gateway */
const DEVICE_PROTOCOLS: [RegExp, Protocol][] = [[/^shelly\.\d+\.ble\./, 'bluetooth']];

/** Adapters for devices on Bluetooth Low Energy are often named so, e.g. `victron-ble` or `ble-gateway` */
const BLE_ADAPTER = /(^|-)ble(-|$)/;

/** Roles of states that tell whether a device is reachable */
const REACH_ROLES = ['indicator.reachable', 'indicator.unreach', 'indicator.maintenance.unreach'];

/** Last parts of IDs of states that tell whether a device is reachable */
const REACH_NAMES = /^(reachable|available|online|unreach(able)?)$/i;

/** All devices of these kinds are in one WLAN: it has one hub, not one per instance */
const SHARED_HUBS: Protocol[] = ['wlan'];

/** The rank of a floor, from the top to the bottom, by the ID or the name: the templates of admin and the usual names */
const FLOOR_RANKS: [RegExp, number][] = [
    [/^(attic|roof|dach.*|dg|spitzboden)$/, 10],
    [/^(second_?floor|2_?og|og_?2|zweites.*)$/, 20],
    [/^(upstairs|upper_?floor|first_?floor|ober_?geschoss|og|1_?og|og_?1)$/, 30],
    [/^(ground_?floor|erd_?geschoss|eg|parterre)$/, 50],
    [/^(basement|cellar|keller|kg|ug|unter_?geschoss|souterrain)$/, 70],
    [/^(outdoors?|outside|garden|garten|au(ss|ß)en(bereich)?)$/, 90],
];

/** A floor with rooms below it that is not named like one */
const UNKNOWN_FLOOR = 40;
/** The rooms on no floor */
const NO_FLOOR = 80;

function text(name: unknown): string {
    if (typeof name === 'string') {
        return name;
    }
    if (name && typeof name === 'object') {
        const names = name as Record<string, string>;
        return names.en || names.de || Object.values(names)[0] || '';
    }
    return '';
}

/** The rank of a floor by its ID and its names, `UNKNOWN_FLOOR` if it is not named like a floor */
export function floorRank(id: string, name: unknown): number {
    const candidates = [id.slice(id.lastIndexOf('.') + 1)];
    if (typeof name === 'string') {
        candidates.push(name);
    } else if (name && typeof name === 'object') {
        candidates.push(...Object.values(name as Record<string, string>));
    }
    for (const candidate of candidates) {
        const normalized = String(candidate || '')
            .trim()
            .toLowerCase()
            .replace(/[\s.-]+/g, '_');
        const found = FLOOR_RANKS.find(([pattern]) => pattern.test(normalized));
        if (found) {
            return found[1];
        }
    }
    return UNKNOWN_FLOOR;
}

/** The radio of an adapter, if it is known */
function knownProtocol(adapter: string): Protocol | undefined {
    return PROTOCOLS[adapter] || (BLE_ADAPTER.test(adapter) ? 'bluetooth' : undefined);
}

/** The way an adapter talks to its devices */
export function protocolOf(adapter: string, hasSignal: boolean): Protocol {
    return knownProtocol(adapter) || (hasSignal ? 'radio' : 'other');
}

/** What a device is, by the roles of its states, for an icon if it has none of its own */
const KINDS: [RegExp, string][] = [
    [/^level\.(color|dimmer)|^switch\.light/, 'light'],
    [/^level\.blind|^level\.curtain|^value\.blind/, 'blind'],
    [/^level\.temperature/, 'thermostat'],
    [/^switch\.lock/, 'lock'],
    [/^sensor\.(window|door)/, 'window'],
    [/^sensor\.motion/, 'motion'],
    [/^sensor\.alarm\.(fire|smoke)/, 'fireAlarm'],
    [/^sensor\.alarm\.flood/, 'floodAlarm'],
    [/^button/, 'button'],
    [/^switch\.power|^switch$/, 'socket'],
    [/^value\.temperature|^value\.humidity/, 'temperature'],
];

function deviceKind(objects: Objects, device: string, statesOf: Map<string, string[]>): string | undefined {
    const roles = (statesOf.get(device) || []).map(
        id => (objects[id]?.common as Partial<ioBroker.StateCommon> | undefined)?.role || '',
    );
    return KINDS.find(([pattern]) => roles.some(role => pattern.test(role)))?.[1];
}

/** The best signal state of a device: the RSSI in dBm before a link quality, before anything else */
function preferredSignal(objects: Objects, ids: string[]): string | undefined {
    const score = (id: string): number => {
        const common = objects[id]?.common as Partial<ioBroker.StateCommon> | undefined;
        const role = common?.role || '';
        const name = id.slice(id.lastIndexOf('.') + 1).toLowerCase();
        if (/^value\.rssi/.test(role) || /^rssi/.test(name)) {
            return 0;
        }
        if (/^value\.lqi/.test(role) || /^(link_?quality|lqi)$/.test(name)) {
            return 1;
        }
        return 2;
    };
    return [...ids].sort((a, b) => score(a) - score(b) || a.localeCompare(b))[0];
}

interface Room {
    id: string;
    floor: string;
    depth: number;
}

/**
 * The floors and rooms: a room on the first level of `enum.rooms` is a floor if it has rooms below it or is named
 * like one (`floorRank`), else a room on no floor. A room deeper than the second level counts as its room on the
 * second level.
 */
function readRooms(objects: Objects): {
    floors: HouseFloor[];
    rooms: Map<string, HouseRoom>;
    byMember: Map<string, Room>;
} {
    const enums = Object.keys(objects)
        .filter(id => id.startsWith('enum.rooms.') && objects[id]?.type === 'enum')
        .sort();
    const top = enums.filter(id => id.split('.').length === 3);
    const isFloor = new Set(
        top.filter(
            id =>
                enums.some(other => other.startsWith(`${id}.`)) ||
                floorRank(id, objects[id]?.common?.name) !== UNKNOWN_FLOOR,
        ),
    );
    const rooms = new Map<string, HouseRoom>();
    const byMember = new Map<string, Room>();
    for (const id of enums) {
        const parts = id.split('.');
        const floor = isFloor.has(parts.slice(0, 3).join('.')) ? parts.slice(0, 3).join('.') : '';
        // the room on the second level, or the room on the first if it is on no floor
        const roomId = floor ? parts.slice(0, Math.min(parts.length, 4)).join('.') : parts.slice(0, 3).join('.');
        const room = objects[roomId];
        if (!rooms.has(roomId)) {
            rooms.set(roomId, {
                id: roomId,
                name: (room?.common?.name as ioBroker.StringOrTranslated) || roomId.split('.').pop()!,
                ...(typeof room?.common?.icon === 'string' && room.common.icon ? { icon: room.common.icon } : {}),
                floor,
            });
        }
        const members = (objects[id]?.common as ioBroker.EnumCommon | undefined)?.members || [];
        for (const member of members) {
            const known = byMember.get(member);
            // the deepest enum wins: a room before its floor
            if (typeof member === 'string' && (!known || known.depth < parts.length)) {
                byMember.set(member, { id: roomId, floor, depth: parts.length });
            }
        }
    }
    const floors: (HouseFloor & { rank: number })[] = [...isFloor].map(id => ({
        id,
        name: (objects[id]?.common?.name as ioBroker.StringOrTranslated) || id.split('.').pop()!,
        ...(typeof objects[id]?.common?.icon === 'string' && objects[id].common.icon
            ? { icon: objects[id].common.icon }
            : {}),
        rank: floorRank(id, objects[id]?.common?.name),
    }));
    if ([...rooms.values()].some(room => !room.floor)) {
        floors.push({ id: '', name: '', rank: NO_FLOOR });
    }
    floors.sort((a, b) => a.rank - b.rank || text(a.name).localeCompare(text(b.name)));
    return { floors: floors.map(({ rank: _rank, ...floor }) => floor), rooms, byMember };
}

/** The room of an object or of an object above it, the deepest one, with the member that is in it */
function roomAbove(id: string, byMember: Map<string, Room>): { room: Room; member: string } | undefined {
    let found: { room: Room; member: string } | undefined;
    const parts = id.split('.');
    for (let i = parts.length; i >= 2; i--) {
        const member = parts.slice(0, i).join('.');
        const room = byMember.get(member);
        if (room && (!found || room.depth > found.room.depth)) {
            found = { room, member };
        }
    }
    return found;
}

/**
 * The room of a device: the room that has the device, an object above it or a state below it as a member. If a room
 * has the device and a floor has a state below it, the room wins.
 */
function roomOf(device: string, byMember: Map<string, Room>, members: string[]): Room | undefined {
    let found = roomAbove(device, byMember)?.room;
    const prefix = `${device}.`;
    for (const member of members) {
        if (member.startsWith(prefix)) {
            const room = byMember.get(member)!;
            if (!found || room.depth > found.depth) {
                found = room;
            }
        }
    }
    return found;
}

/**
 * The rooms of devices from the aliases in rooms that point to their states, e.g. `alias.0.Kitchen.Light` in the
 * kitchen for `shelly.0.plug1.Relay0.Switch`. A device with aliases in several rooms gets the room with the most of
 * them, then the deeper room.
 */
function roomsByAlias(
    objects: Objects,
    devices: Set<string>,
    byMember: Map<string, Room>,
): Map<string, { room: Room; alias: string }> {
    // for each device and room the members in the room (aliases or objects above them) that point to the device
    const votes = new Map<string, Map<string, { room: Room; aliases: Set<string> }>>();
    for (const [id, obj] of Object.entries(objects)) {
        if (!id.startsWith('alias.') || obj?.type !== 'state') {
            continue;
        }
        let found: { room: Room; member: string } | undefined | null = null;
        for (const target of aliasTargets(obj)) {
            const device = deviceAbove(objects, target);
            if (!device || !devices.has(device)) {
                continue;
            }
            if (found === null) {
                found = roomAbove(id, byMember);
            }
            if (!found) {
                break;
            }
            const byRoom = votes.get(device) || new Map<string, { room: Room; aliases: Set<string> }>();
            const vote = byRoom.get(found.room.id) || { room: found.room, aliases: new Set<string>() };
            vote.aliases.add(found.member);
            byRoom.set(found.room.id, vote);
            votes.set(device, byRoom);
        }
    }
    const result = new Map<string, { room: Room; alias: string }>();
    for (const [device, byRoom] of votes) {
        const best = [...byRoom.values()].sort(
            (a, b) =>
                b.aliases.size - a.aliases.size || b.room.depth - a.room.depth || a.room.id.localeCompare(b.room.id),
        )[0];
        result.set(device, { room: best.room, alias: [...best.aliases].sort()[0] });
    }
    return result;
}

/** The kinds of findings that are about one device. A battery that lasts some more weeks is no problem of it now */
const DEVICE_FINDINGS: string[] = DEVICE_CHECKS.filter(check => check !== 'batterySoon');

/**
 * The house: the devices with a signal state (of enabled daemons that talk to devices), those of adapters with a known
 * radio that tell whether they are reachable, and those with a finding of the device checks, in their rooms, each with
 * its hub.
 *
 * @param objects all objects
 * @param findings the findings of the last deep check, for the devices that have a problem but no radio
 */
export function buildHouse(objects: Objects, findings: Pick<Finding, 'check' | 'subject'>[] = []): House {
    const { floors, rooms, byMember } = readRooms(objects);
    const members = [...byMember.keys()];

    const signals = new Map<string, string[]>();
    for (const [id, device] of signalStates(objects)) {
        signals.set(device, [...(signals.get(device) || []), id]);
    }
    const devices = new Set(signals.keys());
    for (const finding of findings) {
        const subject = finding.subject;
        // a finding about an instance, e.g. an adapter whose commands are not confirmed, is no device
        if (DEVICE_FINDINGS.includes(finding.check) && instanceOfId(subject) && instanceOfId(subject) !== subject) {
            devices.add(subject);
        }
    }
    // the devices of an adapter with a known radio that tell only whether they are reachable, e.g. batteries on
    // Bluetooth or lamps behind a bridge: they have a radio too, but no signal to show
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'state') {
            continue;
        }
        const role = (obj.common as Partial<ioBroker.StateCommon> | undefined)?.role || '';
        if (!REACH_ROLES.includes(role) && !REACH_NAMES.test(id.slice(id.lastIndexOf('.') + 1))) {
            continue;
        }
        const instance = deviceInstance(objects, id);
        if (!instance || !knownProtocol(instance.split('.')[0])) {
            continue;
        }
        const device = deviceAbove(objects, id);
        if (device) {
            devices.add(device);
        }
    }

    // the states below each device, for its kind
    const statesOf = new Map<string, string[]>();
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'state') {
            continue;
        }
        const device = deviceAbove(objects, id);
        if (device && devices.has(device)) {
            statesOf.set(device, [...(statesOf.get(device) || []), id]);
        }
    }

    const guessedRooms = roomsByAlias(objects, devices, byMember);
    const hubs = new Map<string, HouseHub>();
    const result: HouseDevice[] = [];
    const usedRooms = new Set<string>();
    for (const device of [...devices].sort()) {
        const instance = instanceOfId(device);
        if (!instance) {
            continue;
        }
        const adapter = instance.split('.')[0];
        const signalIds = signals.get(device) || [];
        const protocol =
            DEVICE_PROTOCOLS.find(([pattern]) => pattern.test(device))?.[1] || protocolOf(adapter, !!signalIds.length);
        const hubId = SHARED_HUBS.includes(protocol) ? protocol : instance;
        if (!hubs.has(hubId)) {
            const hubRoom = SHARED_HUBS.includes(protocol)
                ? undefined
                : (byMember.get(`system.adapter.${instance}`) || byMember.get(instance))?.id;
            const instanceCommon = objects[`system.adapter.${instance}`]?.common as ioBroker.InstanceCommon | undefined;
            const adapterIcon = instanceCommon?.icon;
            hubs.set(hubId, {
                id: hubId,
                protocol,
                adapter: SHARED_HUBS.includes(protocol) ? '' : adapter,
                ...(adapterIcon && !SHARED_HUBS.includes(protocol)
                    ? { icon: `adapter/${adapter}/${adapterIcon.replace(/^\/+/, '')}` }
                    : {}),
                ...(hubRoom ? { room: hubRoom } : {}),
                ...(instanceCommon?.version && !SHARED_HUBS.includes(protocol)
                    ? { version: instanceCommon.version }
                    : {}),
            });
            if (hubRoom) {
                usedRooms.add(hubRoom);
            }
        }
        // a room of the device itself wins over one guessed from its aliases
        const direct = roomOf(device, byMember, members);
        const guessed = direct ? undefined : guessedRooms.get(device);
        const room = direct || guessed?.room;
        const roomFrom = guessed?.alias;
        if (room) {
            usedRooms.add(room.id);
        }
        const signal = preferredSignal(objects, signalIds);
        const signalCommon = signal
            ? (objects[signal]?.common as Partial<ioBroker.StateCommon> | undefined)
            : undefined;
        const icon = objectIcon(objects, device);
        const kind = deviceKind(objects, device, statesOf);
        result.push({
            id: device,
            name: (objects[device]?.common?.name as ioBroker.StringOrTranslated) || device.split('.').pop()!,
            ...(icon ? { icon } : {}),
            ...(kind ? { kind } : {}),
            instance,
            protocol,
            hub: hubId,
            ...(signal ? { signal } : {}),
            ...(signalCommon
                ? {
                      signalCommon: {
                          ...(signalCommon.role ? { role: signalCommon.role } : {}),
                          ...(signalCommon.unit ? { unit: signalCommon.unit } : {}),
                          ...(typeof signalCommon.max === 'number' ? { max: signalCommon.max } : {}),
                      },
                  }
                : {}),
            ...(room ? { room: room.id } : {}),
            ...(roomFrom ? { roomFrom } : {}),
        });
    }

    const shownRooms = [...rooms.values()].filter(room => usedRooms.has(room.id));
    const shownFloors = new Set(shownRooms.map(room => room.floor));
    return {
        floors: floors.filter(floor => shownFloors.has(floor.id)),
        rooms: shownRooms,
        hubs: [...hubs.values()],
        devices: result,
    };
}
