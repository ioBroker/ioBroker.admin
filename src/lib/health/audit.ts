/**
 * The deep check of the system health: what the objects, the usages and a few states tell about the system.
 * Everything here is a pure function of what was read, so it can be tested without a database; `runAudit` reads it
 * through an `AuditSource`. The repairs that the user allows are done by the GUI, with the rights of the user.
 */
import { X509Certificate } from 'node:crypto';
import type { AdapterHealth, AdapterHealthSource } from './adapters';
import { isLevel, type BatteryForecast } from './battery';

/** The areas of the score */
export type Lens = 'running' | 'config' | 'devices' | 'tidy' | 'security' | 'recovery';

export const LENSES: Lens[] = ['running', 'config', 'devices', 'security', 'recovery', 'tidy'];

export type Severity = 'error' | 'warning' | 'info';

/** A repair that Mio may do after the user allowed it */
export type Fix =
    /** Merge into an object, e.g. the mode or the host of an instance */
    | { type: 'extend'; id: string; patch: ioBroker.PartialObject }
    /** Remove members of an enum */
    | { type: 'enumMembers'; id: string; remove: string[] }
    /** Remove members of a scene */
    | { type: 'sceneMembers'; id: string; remove: string[] }
    /** Remove the custom settings of an instance from these objects */
    | { type: 'customs'; instance: string; ids: string[] }
    /** Delete objects (with their states), each with its children */
    | { type: 'delete'; ids: string[] }
    /**
     * Delete states that have no object, of the deleted instance `instance`, e.g. `hue.1`. With `before`, `instance` is
     * an existing instance or another namespace, and only the states that nobody wrote since then are deleted. With
     * `legacy`, it is the old value of js-controller on the instance itself (`hue.0`), see
     * {@link isLegacyInstanceState}: it is deleted only if it still looks like that
     */
    | { type: 'deleteStates'; instance: string; ids: string[]; before?: number; legacy?: boolean }
    /** Uninstall an adapter from a host (`iobroker del <adapter>` there), e.g. `{ host: 'raspi', adapter: 'hue' }` */
    | { type: 'uninstall'; host: string; adapter: string }
    /** Remove the menu entry (`common.adminTab`) of an instance that its adapter does not define any more */
    | { type: 'removeTab'; id: string };

export type CheckId =
    | 'aliasNoTarget'
    | 'aliasMissingTarget'
    | 'missingUsage'
    | 'wrongUsageType'
    | 'sceneMissingMember'
    | 'enumMissingMember'
    | 'enumEmpty'
    | 'orphanObjects'
    | 'customMissingInstance'
    | 'instanceNoAdapter'
    | 'instanceUnknownHost'
    | 'scriptUnknownEngine'
    | 'defaultHistoryMissing'
    | 'debugLog'
    | 'portConflict'
    | 'noAuth'
    | 'nodeOld'
    | 'certificateExpiring'
    | 'certificateExpired'
    | 'noHttps'
    | 'databaseOpen'
    | 'defaultPassword'
    | 'invalidIds'
    | 'stateWithChildren'
    | 'missingParents'
    | 'stateNoObject'
    | 'legacyInstanceState'
    | 'namespaceNoAdapter'
    | 'obsoleteTab'
    | 'adapterNoInstance'
    | 'lowBattery'
    | 'batterySoon'
    | 'unreachable'
    | 'silent'
    | 'unconfirmed'
    | 'weakSignal'
    | 'unusedState'
    | 'bigValue'
    | 'plainSecret'
    | 'noBackup'
    | 'oldBackup'
    | 'failedBackup'
    /** A finding that an adapter reports about itself: `<adapter>:<kind>`, e.g. `iot:licenseExpires` */
    | `${string}:${string}`;

/** An exact reported use of an affected ID, including its adapter-provided navigation target. */
export interface UsageLocation {
    id: string;
    where: string[];
    link?: string;
    /** Object types accepted by the usage and the type actually present at the ID. */
    expectedTypes?: ioBroker.ObjectType[];
    actualType?: ioBroker.ObjectType;
}

/** One finding of the deep check */
export interface Finding {
    /** Stable, for "don't report again" */
    id: string;
    check: CheckId;
    lens: Lens;
    severity: Severity;
    /** What it is about: an object or instance ID, or a name */
    subject: string;
    /** A second value for the message, e.g. the missing host or the number of objects */
    value?: string;
    /** The affected IDs, e.g. the missing ones */
    ids?: string[];
    /** Exact locations of missing references, grouped by the affected ID in the UI */
    usageLocations?: UsageLocation[];
    /** Route inside admin (`#...`), or a URL for the findings of adapters */
    link?: string;
    fix?: Fix;
    /** The instance that reported the finding, for the findings of adapters (see `adapters.ts`) */
    instance?: string;
    /** The heading of the findings of this kind and the message, from the adapter: admin does not know them */
    title?: ioBroker.StringOrTranslated;
    message?: ioBroker.StringOrTranslated;
    /** The icon of the adapter, a path below admin */
    icon?: string;
    /**
     * A finding about the structure of the objects that an adapter maintains, e.g. missing parents, or about states that
     * it writes without an object (#3911): the user cannot repair it, the adapter has to. Shown apart as "Adapter
     * diagnostics" and not counted in the score (#3854).
     */
    diagnostic?: boolean;
    /** When each of the IDs was written last (`ts`), for the states without an object */
    written?: Record<string, number>;
    /** Why some of the IDs are not offered for deletion although they are old: where they are named */
    usedBy?: Record<string, UsageReason>;
}

/** Why a state counts as used, see {@link usageReason} */
export interface UsageReason {
    /**
     * - `usage`: an instance or an object tells that it uses the ID or a folder above it (`getStateUsages`)
     * - `mention`: the ID or its folder stands in a script, in the settings of an instance or in a chart
     * - `smartName`, `custom`: its object has a smart name or custom settings
     * - `creator`: the adapter that created its object is still installed
     */
    kind: 'usage' | 'mention' | 'smartName' | 'custom' | 'creator';
    /** The ID that was found: the state itself, a folder above it or a pattern */
    id?: string;
    /** For a usage: who tells it, an instance or `system` (aliases and enums) */
    source?: string;
    /** For a usage: the place, e.g. `['Rooms', 'Kitchen']` */
    where?: string[];
    /** The object of the place: a script, an enum, an alias, a chart, or the instance whose settings name it */
    objectId?: string;
    /** Where the place is opened: a route inside admin (`#...`), or a URL from the instance of `source` */
    link?: string;
}

/** The answer of `admin:getStateUsages`, as far as it is read here */
export interface UsageSources {
    sources: Record<
        string,
        {
            usages: {
                id: string;
                pattern?: boolean;
                expectedTypes?: ioBroker.ObjectType[];
                where: string[];
                objectId?: string;
                link?: string;
                active?: boolean;
                runtime?: boolean;
            }[];
            /** The instance does not run, did not answer in time or could not tell all its usages */
            notRunning?: boolean;
            timeout?: boolean;
            error?: string;
        }
    >;
    /** The instances whose installed version is too old to tell its usages */
    outdated?: { instance: string }[];
}

export type Objects = Record<string, ioBroker.Object | undefined>;

/** The source of the aliases and enums in the usages: they are checked here directly */
const SYSTEM_SOURCE = 'system';

/** Characters that js-controller does not accept in IDs */
const FORBIDDEN_CHARS = /[^._\-/ :!#$%&()+=@^{}|~\p{Ll}\p{Lu}\p{Nd}]/u;

/** Namespaces `<name>.<number>` that belong to no instance */
const NOT_INSTANCES = ['alias', '0_userdata', 'system', 'enum', 'script', '_design'];

/** The first part of an ID that may be the name of an adapter */
const ADAPTER_NAME = /^[a-z0-9][a-z0-9_-]*$/;

/**
 * Adapters whose data points may have data points below them: they mirror MQTT topics, and `a/b` and `a/b/c` may
 * both carry a value
 */
const STATE_CHILDREN_ALLOWED = ['mqtt', 'mqtt-client'];

/**
 * Namespaces `<name>.<number>` that are no instance of their own, with the adapter whose objects they keep: the adapter
 * scenes keeps the scenes in `scene.0`, whatever instance runs them
 */
const OWNED_NAMESPACES: Record<string, string> = { scene: 'scenes' };

/** Shows the object in the tree of the object browser, where the user sees it with its states (not as JSON) */
const objectLink = (id: string): string => `#tab-objects/select/${encodeURIComponent(id)}`;

/** The route to a room, a function or another enum in the categories */
const enumLink = (id: string): string => `#tab-enums/select/${encodeURIComponent(id)}`;
const instanceLink = (id: string): string => `#tab-instances/instance/${id}`;

/** The route to the object that names a state: a script in its editor, an instance with its settings, an enum */
function placeLink(objectId: string): string {
    if (objectId.startsWith('script.js.')) {
        return `#tab-javascript/script/${encodeURIComponent(objectId)}`;
    }
    if (/^system\.adapter\.[^.]+\.\d+$/.test(objectId)) {
        return `#tab-instances/config/${objectId}`;
    }
    return objectId.startsWith('enum.') ? enumLink(objectId) : objectLink(objectId);
}

/** The states an alias points to: its ID, or its IDs to read and to write */
export function aliasTargets(obj: ioBroker.Object): string[] {
    const alias = (obj.common as ioBroker.StateCommon | undefined)?.alias;
    const id = alias?.id;
    if (!id) {
        return [];
    }
    if (typeof id === 'string') {
        return [id];
    }
    return [id.read, id.write].filter((target, i, list): target is string => !!target && list.indexOf(target) === i);
}

export function instanceOfId(id: string): string | null {
    const match = id.match(/^([^.]+)\.(\d+)(\.|$)/);
    return match && !NOT_INSTANCES.includes(match[1]) ? `${match[1]}.${match[2]}` : null;
}

/** The IDs of the objects in the configuration: aliases, enums, scenes and what refers to missing objects */
export function checkReferences(objects: Objects): Finding[] {
    const findings: Finding[] = [];
    for (const [id, obj] of Object.entries(objects)) {
        if (!obj) {
            continue;
        }
        if (id.startsWith('alias.') && obj.type === 'state') {
            const targets = aliasTargets(obj);
            if (!targets.length) {
                findings.push({
                    id: `aliasNoTarget/${id}`,
                    check: 'aliasNoTarget',
                    lens: 'config',
                    severity: 'warning',
                    subject: id,
                    link: objectLink(id),
                });
            } else {
                const missing = targets.filter(target => !objects[target]);
                if (missing.length) {
                    findings.push({
                        id: `aliasMissingTarget/${id}`,
                        check: 'aliasMissingTarget',
                        lens: 'config',
                        severity: 'error',
                        subject: id,
                        ids: missing,
                        link: objectLink(id),
                    });
                }
            }
        } else if (obj.type === 'enum') {
            const members = (obj.common as ioBroker.EnumCommon | undefined)?.members || [];
            const missing = members.filter(member => !objects[member]);
            if (missing.length) {
                findings.push({
                    id: `enumMissingMember/${id}`,
                    check: 'enumMissingMember',
                    lens: 'tidy',
                    severity: 'warning',
                    subject: id,
                    ids: missing,
                    link: enumLink(id),
                    fix: { type: 'enumMembers', id, remove: missing },
                });
            }
        } else if (
            obj.type === 'state' &&
            typeof obj.common?.engine === 'string' &&
            obj.common.engine.startsWith('system.adapter.scenes.')
        ) {
            const native = obj.native as
                | {
                      members?: { id?: string }[];
                      onTrue?: { trigger?: { id?: string } };
                      onFalse?: { trigger?: { id?: string } };
                  }
                | undefined;
            const missing = (native?.members || [])
                .map(member => member?.id)
                .filter((member): member is string => !!member && !objects[member]);
            const triggers = [native?.onTrue?.trigger?.id, native?.onFalse?.trigger?.id].filter(
                (trigger): trigger is string => !!trigger && !objects[trigger],
            );
            if (missing.length || triggers.length) {
                findings.push({
                    id: `sceneMissingMember/${id}`,
                    check: 'sceneMissingMember',
                    lens: 'config',
                    severity: 'warning',
                    subject: id,
                    ids: [...new Set([...missing, ...triggers])],
                    link: objectLink(id),
                    // a missing trigger is not removed: the scene would not know when to run
                    fix: missing.length && !triggers.length ? { type: 'sceneMembers', id, remove: missing } : undefined,
                });
            }
        }
    }
    return findings;
}

/** Empty rooms and functions: nothing refers to them */
export function checkEmptyEnums(objects: Objects): Finding[] {
    const ids = Object.keys(objects).filter(id => objects[id]?.type === 'enum');
    return ids
        .filter(id => {
            const parts = id.split('.');
            // only the rooms and functions themselves, not enum.rooms or the categories of other adapters
            if (parts.length !== 3 || (parts[1] !== 'rooms' && parts[1] !== 'functions')) {
                return false;
            }
            const members = (objects[id]?.common as ioBroker.EnumCommon | undefined)?.members;
            return !members?.length && !ids.some(other => other.startsWith(`${id}.`));
        })
        .map(id => ({
            id: `enumEmpty/${id}`,
            check: 'enumEmpty',
            lens: 'tidy',
            severity: 'info',
            subject: id,
            link: enumLink(id),
            fix: { type: 'delete', ids: [id] },
        }));
}

/** IDs that the scripts, views, ... use, but that do not exist */
export function checkUsages(objects: Objects, usages: UsageSources | null): Finding[] {
    const byPlace = new Map<string, Finding>();
    const locationsByPlace = new Map<string, Set<string>>();
    for (const [source, data] of Object.entries(usages?.sources || {})) {
        for (const usage of data.usages) {
            // a disabled script may create its states when it runs; a pattern stands for many IDs
            if (usage.pattern || usage.active === false || usage.runtime) {
                continue;
            }
            const object = objects[usage.id];
            const expectedTypes = usage.expectedTypes;
            // Do not infer the expected type from access flags. An existing object is only wrong if the
            // producer explicitly tells us which object types it accepts.
            const wrong = !!object && !!expectedTypes?.length && !expectedTypes.includes(object.type);
            if ((object && !wrong) || (!object && source === SYSTEM_SOURCE)) {
                continue;
            }
            const check = wrong ? 'wrongUsageType' : 'missingUsage';
            // one finding per script or view: the place of a usage ends with its lines
            const place = usage.objectId || usage.where.slice(0, 2).join(' › ');
            const key = `${check}/${source}/${place}`;
            let finding = byPlace.get(key);
            if (!finding) {
                finding = {
                    id: key,
                    check,
                    lens: 'config',
                    severity: 'warning',
                    subject: usage.objectId?.startsWith('script.js.') ? usage.objectId.slice(10) : place,
                    value: source,
                    ids: [],
                    link: usage.link || (usage.objectId ? objectLink(usage.objectId) : undefined),
                };
                byPlace.set(key, finding);
            }
            if (!finding.ids!.includes(usage.id)) {
                finding.ids!.push(usage.id);
            }
            // Keep the full adapter-provided path, not just the project and view used for grouping.
            // A repeated read/write of one ID in one place is one location, but separate widgets are not.
            if (usage.where.length || usage.link || wrong) {
                const location: UsageLocation = {
                    id: usage.id,
                    where: [...usage.where],
                    link: usage.link,
                    ...(wrong ? { expectedTypes, actualType: object.type } : {}),
                };
                const locationKey = JSON.stringify([
                    location.id,
                    location.where,
                    location.link,
                    location.expectedTypes,
                ]);
                let seen = locationsByPlace.get(key);
                if (!seen) {
                    seen = new Set();
                    locationsByPlace.set(key, seen);
                }
                if (!seen.has(locationKey)) {
                    seen.add(locationKey);
                    (finding.usageLocations ||= []).push(location);
                }
            }
        }
    }
    return [...byPlace.values()];
}

/** The kinds of ports in the registry of a host (js-controller 8, `system.host.<name>.usedResources.<type>`) */
const PORT_TYPES = ['tcpPort', 'udpPort'] as const;

/** Addresses a socket binds to when it wants every address of the host */
const WILDCARD_BIND_ADDRESSES = new Set(['0.0.0.0', '::', '*', '']);

/** One port in the registry of a host */
interface PortEntry {
    instance: string;
    data: { port?: number | string; bind?: string; family?: number | string };
}

/**
 * The ports of the registry of every host that has one, by host and type. js-controller 7 keeps no registry: its
 * hosts are missing. Entries without the shape js-controller writes are left out.
 *
 * @param objects all objects, for the hosts
 * @param states the registry states, see {@link usedResourceStateIds}
 */
function readPortRegistry(
    objects: Objects,
    states: Record<string, ioBroker.State | null | undefined>,
): Map<string, Record<string, PortEntry[]>> {
    const registry = new Map<string, Record<string, PortEntry[]>>();
    for (const host of Object.keys(objects).filter(id => objects[id]?.type === 'host')) {
        for (const type of PORT_TYPES) {
            const val = states[`${host}.usedResources.${type}`]?.val;
            if (typeof val !== 'string') {
                continue;
            }
            let list: unknown;
            try {
                list = JSON.parse(val || '[]');
            } catch {
                continue;
            }
            const entries = (Array.isArray(list) ? list : []).filter(
                (entry: unknown): entry is PortEntry =>
                    typeof (entry as PortEntry | null)?.instance === 'string' &&
                    typeof (entry as PortEntry).data === 'object' &&
                    (entry as PortEntry).data !== null,
            );
            registry.set(host, { ...registry.get(host), [type]: entries });
        }
    }
    return registry;
}

/** Whether two ports are one socket: by port, bind address and family, as js-controller (`usedResourcesOverlap`) */
function portsOverlap(a: PortEntry['data'], b: PortEntry['data']): boolean {
    if (a.port !== b.port) {
        return false;
    }
    if (a.family !== undefined && b.family !== undefined && a.family !== b.family) {
        return false;
    }
    if (a.bind === undefined || b.bind === undefined) {
        return true;
    }
    const bindA = String(a.bind).trim();
    const bindB = String(b.bind).trim();
    return WILDCARD_BIND_ADDRESSES.has(bindA) || WILDCARD_BIND_ADDRESSES.has(bindB) || bindA === bindB;
}

/**
 * The IDs of the states with the registry of the ports of all hosts. Read by ID: their objects may be missing, as
 * js-controller deletes every object below its host that is none of its own when it starts.
 *
 * @param objects all objects, for the hosts
 */
export function usedResourceStateIds(objects: Objects): string[] {
    return Object.keys(objects)
        .filter(id => objects[id]?.type === 'host')
        .flatMap(host => PORT_TYPES.map(type => `${host}.usedResources.${type}`));
}

/**
 * Instances, hosts and scripts that refer to each other: adapters and hosts that do not exist, logs at debug, servers
 * on one port, admin or web without a password and scripts without an engine.
 *
 * Servers on one port come from the registry of the host when it has one (js-controller 8). Then the ports of the
 * instances that are enabled count, also when the instance does not run at the moment: it will try to. Without the
 * registry, servers are the instances with `native.bind` and `native.port`, but not those whose adapter tells
 * itself what it uses (`common.declareUsedResources`): their `native.port` may be the port of a device.
 *
 * @param objects all objects
 * @param states the registry states of the hosts, see {@link usedResourceStateIds}
 */
export function checkInstances(
    objects: Objects,
    states: Record<string, ioBroker.State | null | undefined> = {},
): Finding[] {
    const findings: Finding[] = [];
    const hosts = Object.keys(objects).filter(id => objects[id]?.type === 'host');
    const instances = new Set<string>();
    /** The instances that keep a history (`common.getHistory`): history, sql, influxdb ... */
    const histories: string[] = [];
    /** The instances that want one port, by `<host>:<port>` and `<host>:<port>/udp` */
    const ports = new Map<string, string[]>();
    const registry = readPortRegistry(objects, states);

    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'instance') {
            continue;
        }
        const common = obj.common as ioBroker.InstanceCommon;
        const instance = id.replace(/^system\.adapter\./, '');
        instances.add(instance);
        if ((common as { getHistory?: boolean }).getHistory) {
            histories.push(instance);
        }
        if (!objects[id.replace(/\.\d+$/, '')]) {
            findings.push({
                id: `instanceNoAdapter/${instance}`,
                check: 'instanceNoAdapter',
                lens: 'config',
                severity: common.enabled ? 'error' : 'warning',
                subject: instance,
                link: instanceLink(instance),
            });
        }
        if (common.host && !objects[`system.host.${common.host}`]) {
            findings.push({
                id: `instanceUnknownHost/${instance}/${common.host}`,
                check: 'instanceUnknownHost',
                lens: 'config',
                severity: common.enabled ? 'error' : 'warning',
                subject: instance,
                value: common.host,
                link: instanceLink(instance),
                // with one host there is only one place where the instance can run
                fix:
                    hosts.length === 1
                        ? {
                              type: 'extend',
                              id,
                              patch: { common: { host: hosts[0].replace(/^system\.host\./, '') } },
                          }
                        : undefined,
            });
        }
        if (!common.enabled) {
            continue;
        }
        if (common.loglevel === 'debug' || common.loglevel === 'silly') {
            findings.push({
                id: `debugLog/${instance}`,
                check: 'debugLog',
                lens: 'running',
                severity: 'info',
                subject: instance,
                value: common.loglevel,
                link: instanceLink(instance),
                fix: { type: 'extend', id, patch: { common: { loglevel: 'info' } } },
            });
        }
        const native = obj.native as { port?: unknown; bind?: unknown; auth?: unknown } | undefined;
        // only servers have `bind`: other adapters keep the port of their device in `port`
        const extension = !!common.webExtension && !!(obj.native as { webInstance?: unknown }).webInstance;
        if (typeof native?.bind === 'string' && Number(native.port) > 0 && !extension) {
            const declared = typeof (common as { declareUsedResources?: unknown }).declareUsedResources === 'boolean';
            if (!registry.has(`system.host.${common.host}`) && !declared) {
                const key = `${common.host}:${Number(native.port)}`;
                ports.set(key, [...(ports.get(key) || []), instance]);
            }
            const local = isLoopback(native.bind);
            if ((common.name === 'admin' || common.name === 'web') && native.auth === false && !local) {
                findings.push({
                    id: `noAuth/${instance}`,
                    check: 'noAuth',
                    lens: 'security',
                    severity: common.name === 'admin' ? 'warning' : 'info',
                    subject: instance,
                    value: String(native.port),
                    link: `#tab-instances/config/system.adapter.${instance}`,
                });
            }
            const server = obj.native as { auth?: unknown; secure?: unknown; publicUrl?: unknown };
            // only a server that can do HTTPS (`secure`), so that it can be switched on in its settings
            if (server.auth === true && 'secure' in server && !server.secure && !local) {
                findings.push({
                    id: `noHttps/${instance}`,
                    check: 'noHttps',
                    lens: 'security',
                    // reachable from the internet, the password is in danger, not only in the own network
                    severity: publicUrl(objects, instance, server.publicUrl) ? 'warning' : 'info',
                    subject: instance,
                    value: String(native.port),
                    link: `#tab-instances/config/system.adapter.${instance}`,
                });
            }
        }
    }

    // the registry: ports of two enabled instances that are one socket. One instance may register a port twice, e.g.
    // on `0.0.0.0` and on `::`
    const enabled = (instance: string): boolean =>
        !!(objects[`system.adapter.${instance}`]?.common as ioBroker.InstanceCommon | undefined)?.enabled;
    for (const [host, types] of registry) {
        const name = host.replace(/^system\.host\./, '');
        for (const [type, list] of Object.entries(types)) {
            const entries = list.filter(entry => enabled(entry.instance));
            for (const entry of entries) {
                if (entries.some(other => other.instance !== entry.instance && portsOverlap(entry.data, other.data))) {
                    const key = `${name}:${String(entry.data.port)}${type === 'udpPort' ? '/udp' : ''}`;
                    const known = ports.get(key) || [];
                    if (!known.includes(entry.instance)) {
                        ports.set(key, [...known, entry.instance].sort());
                    }
                }
            }
        }
    }

    for (const [key, list] of ports) {
        if (list.length > 1) {
            findings.push({
                id: `portConflict/${key}/${list.join(',')}`,
                check: 'portConflict',
                lens: 'config',
                severity: 'error',
                subject: list.join(', '),
                value: key
                    .split(':')
                    .pop()!
                    .replace(/\/udp$/, ' (UDP)'),
                link: instanceLink(list[0]),
            });
        }
    }

    const engines = [...instances].filter(instance => instance.startsWith('javascript.'));
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'script' || !obj.common?.enabled) {
            continue;
        }
        const engine = String((obj.common as ioBroker.ScriptCommon).engine || '').replace(/^system\.adapter\./, '');
        if (engine && !instances.has(engine)) {
            findings.push({
                id: `scriptUnknownEngine/${id}/${engine}`,
                check: 'scriptUnknownEngine',
                lens: 'config',
                severity: 'error',
                subject: id.replace(/^script\.js\./, ''),
                value: engine,
                link: `#tab-javascript/script/${encodeURIComponent(id)}`,
                fix:
                    engines.length === 1
                        ? { type: 'extend', id, patch: { common: { engine: `system.adapter.${engines[0]}` } } }
                        : undefined,
            });
        }
    }

    // charts and adapters ask the default history when a data point names none: a deleted instance never answers
    const defaultHistory = (objects['system.config']?.common as { defaultHistory?: unknown } | undefined)
        ?.defaultHistory;
    if (typeof defaultHistory === 'string' && defaultHistory && !instances.has(defaultHistory)) {
        findings.push({
            id: `defaultHistoryMissing/${defaultHistory}`,
            check: 'defaultHistoryMissing',
            lens: 'config',
            severity: 'warning',
            subject: defaultHistory,
            link: '#tab-health/system',
            // with one history instance there is only one that can be meant
            fix:
                histories.length === 1
                    ? { type: 'extend', id: 'system.config', patch: { common: { defaultHistory: histories[0] } } }
                    : undefined,
        });
    }
    return findings;
}

/**
 * The namespaces `<name>.<number>` without an instance of their own that existing instances use: of an adapter in
 * {@link OWNED_NAMESPACES} that has an instance, and those with an object that an existing instance runs
 * (`common.engine`, as a scene)
 */
function usedNamespaces(objects: Objects): Set<string> {
    const adapters = new Set<string>();
    for (const obj of Object.values(objects)) {
        if (obj?.type === 'instance' && obj.common?.name) {
            adapters.add(obj.common.name);
        }
    }
    const used = new Set<string>();
    for (const [id, obj] of Object.entries(objects)) {
        const instance = instanceOfId(id);
        if (!instance || used.has(instance) || objects[`system.adapter.${instance}`]) {
            continue;
        }
        const owner = OWNED_NAMESPACES[instance.split('.')[0]];
        const engine = (obj?.common as { engine?: unknown } | undefined)?.engine;
        if (
            (owner && adapters.has(owner)) ||
            (typeof engine === 'string' && engine.startsWith('system.adapter.') && objects[engine]?.type === 'instance')
        ) {
            used.add(instance);
        }
    }
    return used;
}

/**
 * Whether it is the object `connected` that old versions of the web servers of ioBroker created outside of their
 * instance (#3924). They write `<instance>.info.connected` now; only vis-web-admin still brings the old one.
 */
function isLegacyConnected(objects: Objects, id: string): boolean {
    const name: unknown = objects[id]?.common?.name;
    const text = typeof name === 'object' && name ? (name as Record<string, string | undefined>).en : name;
    return (
        id === 'connected' && text === 'Info about connected socket clients' && !objects['system.adapter.vis-web-admin']
    );
}

/** Objects and settings that were left behind by deleted instances */
export function checkLeftovers(objects: Objects): Finding[] {
    const findings: Finding[] = [];
    const orphans = new Map<string, string[]>();
    const customs = new Map<string, string[]>();
    /** Objects outside of an instance, e.g. `hue.admin`, of adapters that are not installed */
    const strays = new Map<string, string[]>();
    const invalid: string[] = [];
    // e.g. the scenes in `scene.0`: their instance is `scenes.0`
    const used = usedNamespaces(objects);

    for (const [id, obj] of Object.entries(objects)) {
        if (!obj) {
            continue;
        }
        const instance = instanceOfId(id);
        if (instance) {
            if (!objects[`system.adapter.${instance}`] && !used.has(instance)) {
                orphans.set(instance, [...(orphans.get(instance) || []), id]);
            }
        } else {
            const namespace = id.split('.')[0];
            if (
                ADAPTER_NAME.test(namespace) &&
                !NOT_INSTANCES.includes(namespace) &&
                !objects[`system.adapter.${namespace}`]
            ) {
                strays.set(namespace, [...(strays.get(namespace) || []), id]);
            }
        }
        const custom = obj.common?.custom as Record<string, unknown> | undefined;
        if (custom && typeof custom === 'object') {
            for (const key of Object.keys(custom)) {
                if (custom[key] && /^[^.]+\.\d+$/.test(key) && !objects[`system.adapter.${key}`]) {
                    customs.set(key, [...(customs.get(key) || []), id]);
                }
            }
        }
        if (FORBIDDEN_CHARS.test(id)) {
            invalid.push(id);
        }
    }

    for (const [instance, ids] of orphans) {
        // the topmost objects: their children are deleted with them
        const roots = ids.filter(id => {
            const parts = id.split('.');
            return !parts.slice(2, -1).some((_, i) => objects[parts.slice(0, i + 3).join('.')]);
        });
        findings.push({
            id: `orphanObjects/${instance}`,
            check: 'orphanObjects',
            lens: 'tidy',
            severity: 'warning',
            subject: instance,
            value: String(ids.length),
            ids: ids.sort(),
            link: objectLink(instance),
            fix: { type: 'delete', ids: objects[instance] ? [instance] : roots },
        });
    }
    for (const [instance, ids] of customs) {
        findings.push({
            id: `customMissingInstance/${instance}`,
            check: 'customMissingInstance',
            lens: 'tidy',
            severity: 'warning',
            subject: instance,
            value: String(ids.length),
            ids: ids.sort(),
            fix: { type: 'customs', instance, ids },
        });
    }
    // no repair: they may be the folders of files (`meta`), which would stay behind without their object
    for (const [namespace, ids] of strays) {
        const legacy = ids.length === 1 && isLegacyConnected(objects, ids[0]);
        findings.push({
            id: `namespaceNoAdapter/${namespace}`,
            check: 'namespaceNoAdapter',
            lens: 'tidy',
            severity: 'info',
            subject: namespace,
            value: legacy ? 'legacy' : String(ids.length),
            ids: ids.sort(),
            link: objectLink(objects[namespace] ? namespace : ids[0]),
            ...(legacy ? { fix: { type: 'delete' as const, ids } } : {}),
        });
    }
    if (invalid.length) {
        findings.push({
            id: 'invalidIds',
            check: 'invalidIds',
            lens: 'config',
            severity: 'info',
            subject: String(invalid.length),
            ids: invalid.sort(),
        });
    }
    return findings;
}

/** The adapters that a host answers in `getInstalled`, by host ID: null if the host did not answer */
export type InstalledAdapters = Record<string, string[] | null>;

/** A Python adapter cannot be loaded into the Node.js process of a web server, so it is never a web extension there */
const isPythonAdapter = (common: { platform?: unknown }): boolean =>
    typeof common.platform === 'string' && common.platform.toLowerCase() === 'python';

/**
 * The adapters that a web server of the host loads as web extension of an instance on another host: the host needs
 * their package without an instance of its own. The same conditions under which js-controller (from 8.0 on) puts the
 * package there and the web adapter loads the extension.
 *
 * @param instances the instance objects
 * @param host the name of the host, without `system.host.`
 */
function webExtensionsOfHost(instances: ioBroker.InstanceObject[], host: string): Set<string> {
    const needed = new Set<string>();
    const webServers = instances.filter(
        web => web.common.webExtendable && web.common.enabled && web.common.host === host,
    );
    if (!webServers.length) {
        return needed;
    }
    for (const instance of instances) {
        const { common } = instance;
        const native = instance.native as { webInstance?: string } | undefined;
        if (!common.webExtension || !common.host || common.host === host || isPythonAdapter(common)) {
            continue;
        }
        const loaded = webServers.some(
            web =>
                (common.enabled || (web.native as { startDisabledExtensions?: boolean })?.startDisabledExtensions) &&
                (native?.webInstance === '*' || `system.adapter.${native?.webInstance}` === web._id),
        );
        if (loaded) {
            needed.add(instance._id.replace(/^system\.adapter\./, '').replace(/\.\d+$/, ''));
        }
    }
    return needed;
}

/**
 * The adapters that are installed on a host, but have no instance there: they take disk space and are updated for
 * nothing. Mio uninstalls them on that host only (`iobroker del <adapter>` deletes on its own host). Left out:
 * - the hosts that did not answer: nothing is known about them,
 * - an adapter with an instance that belongs to no host yet: the first host that sees it takes it,
 * - an adapter that a web server of the host loads as web extension of an instance on another host,
 * - js-controller and the adapters that `iobroker del` does not uninstall (`common.nondeletable`),
 * - the adapters that only bring files (`common.onlyWWW`), e.g. icon sets and widget sets (#3837): vis uses the
 *   widgets of every installed package, and the views link the pictures of an icon set without an instance.
 *
 * @param objects all objects
 * @param installed the adapters installed on each running host
 */
export function checkInstalledAdapters(objects: Objects, installed: InstalledAdapters): Finding[] {
    const findings: Finding[] = [];
    const instances = Object.values(objects).filter((obj): obj is ioBroker.InstanceObject => obj?.type === 'instance');
    const adapterOf = (instance: ioBroker.InstanceObject): string =>
        instance._id.replace(/^system\.adapter\./, '').replace(/\.\d+$/, '');
    const unassigned = new Set(instances.filter(instance => !instance.common.host).map(adapterOf));

    for (const [hostId, adapters] of Object.entries(installed)) {
        if (!adapters) {
            continue;
        }
        const host = hostId.replace(/^system\.host\./, '');
        const here = new Set(instances.filter(instance => instance.common.host === host).map(adapterOf));
        const extensions = webExtensionsOfHost(instances, host);
        for (const adapter of adapters) {
            const common = objects[`system.adapter.${adapter}`]?.common as ioBroker.AdapterCommon | undefined;
            if (
                adapter === 'js-controller' ||
                common?.nondeletable ||
                common?.onlyWWW ||
                here.has(adapter) ||
                unassigned.has(adapter) ||
                extensions.has(adapter)
            ) {
                continue;
            }
            findings.push({
                id: `adapterNoInstance/${host}/${adapter}`,
                check: 'adapterNoInstance',
                lens: 'tidy',
                severity: 'info',
                subject: adapter,
                value: host,
                link: '#tab-adapters',
                fix: { type: 'uninstall', host, adapter },
            });
        }
    }
    return findings;
}

/** A menu entry of an instance that its installed adapter does not define any more */
export interface UndefinedTab {
    /** e.g. `tractive-gps.0` */
    instance: string;
    /** The storage of its page, e.g. `tractive-gps.admin` */
    storage: string;
    /** The files that may be its page, `null` if its link does not lead to a file of the adapter */
    pages: string[] | null;
}

/**
 * The menu entries (`common.adminTab`) of instances that the installed adapter does not define (#3895): js-controller
 * merges the new `common` into the instance at an update, so an entry that the adapter gave up stays. An instance of
 * another version than the adapter object is left out: its host may still have the version with the tab.
 */
export function undefinedTabs(objects: Objects): UndefinedTab[] {
    const tabs: UndefinedTab[] = [];
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'instance' || !obj.common?.adminTab) {
            continue;
        }
        const instance = id.replace(/^system\.adapter\./, '');
        const name = instance.replace(/\.\d+$/, '');
        const adapter = objects[`system.adapter.${name}`]?.common as ioBroker.AdapterCommon | undefined;
        if (!adapter || adapter.adminTab || adapter.version !== obj.common.version) {
            continue;
        }
        const link: unknown = (obj.common.adminTab as { link?: unknown }).link;
        let pages: string[] | null = null;
        if (!link) {
            pages = ['tab.html', 'tab_m.html'];
        } else if (typeof link === 'string' && !/%|^\/\/|^[a-z][a-z\d+.-]*:/i.test(link)) {
            // as admin opens it: relative to its own address, the files of an adapter are below `adapter/<name>/`
            const file = link.split(/[?#]/)[0].replace(/^(\.?\/)+/, '');
            const root = `adapter/${name}/`;
            if (file.startsWith(root) && file.length > root.length) {
                pages = [file.substring(root.length)];
            } else if (/\.json5?$/.test(file) && !file.includes('..')) {
                // a JSON tab: its link is relative to the files of the adapter
                pages = [file];
            }
        }
        tabs.push({ instance, storage: `${name}.admin`, pages });
    }
    return tabs;
}

/**
 * Report the menu entries of {@link undefinedTabs}. An entry whose page is gone opens an error page, so Mio offers to
 * remove it. One that leads elsewhere is only a note: the adapter may have set it itself. One whose page is still
 * there works and is not reported.
 *
 * @param objects all objects
 * @param fileExists whether a file of an adapter exists
 */
export async function checkObsoleteTabs(
    objects: Objects,
    fileExists: (storage: string, file: string) => Promise<boolean>,
): Promise<Finding[]> {
    const findings: Finding[] = [];
    for (const { instance, storage, pages } of undefinedTabs(objects)) {
        if (pages) {
            try {
                const found = await Promise.all(pages.map(page => fileExists(storage, page)));
                if (found.includes(true)) {
                    continue;
                }
            } catch {
                // unknown whether the page is there: nothing to report
                continue;
            }
        }
        findings.push({
            id: `obsoleteTab/${instance}`,
            check: 'obsoleteTab',
            lens: 'tidy',
            severity: pages ? 'warning' : 'info',
            subject: instance,
            ...(pages ? {} : { value: 'link' }),
            link: instanceLink(instance),
            ...(pages ? { fix: { type: 'removeTab' as const, id: `system.adapter.${instance}` } } : {}),
        });
    }
    return findings;
}

/**
 * The structure of the objects (#3821): a data point with objects below it, which js-controller does not expect, and
 * the folders, channels or devices that are missing above the objects of an instance or of `0_userdata.0`. Both are
 * faults of the adapter or user that made the objects, so they are only notes. The alias tree is not checked: its
 * objects only point to others, and folders above them are often left out.
 */
export function checkStructure(objects: Objects): Finding[] {
    /** The data points with objects below them, by namespace (instance, `0_userdata.0`, ...) */
    const withChildren = new Map<string, Set<string>>();
    /** The missing objects above the objects of an instance or of `0_userdata.0`, by namespace */
    const missing = new Map<string, Set<string>>();
    const add = (map: Map<string, Set<string>>, key: string, id: string): void => {
        let ids = map.get(key);
        if (!ids) {
            ids = new Set();
            map.set(key, ids);
        }
        ids.add(id);
    };

    for (const [id, obj] of Object.entries(objects)) {
        // the alias tree is special: its objects only point to others
        if (!obj || id.startsWith('_design/') || id.startsWith('alias.')) {
            continue;
        }
        const instance = instanceOfId(id);
        // the objects of a deleted instance are reported as such
        if (instance && !objects[`system.adapter.${instance}`]) {
            continue;
        }
        // the users own objects are checked like those of an instance; system, enum and script belong to js-controller
        const owner = instance || (id.startsWith('0_userdata.0.') ? '0_userdata.0' : null);
        // up to the next object that exists: what is above it is checked with that one
        for (let end = id.lastIndexOf('.'); end > 0; end = id.lastIndexOf('.', end - 1)) {
            const parentId = id.slice(0, end);
            const parent = objects[parentId];
            if (parent) {
                if (parent.type === 'state') {
                    const namespace = instance || parentId.split('.').slice(0, 2).join('.');
                    if (!STATE_CHILDREN_ALLOWED.includes(namespace.split('.')[0])) {
                        add(withChildren, namespace, parentId);
                    }
                }
                break;
            }
            // the namespaces `hue.0` and `0_userdata.0` themselves need no object
            if (owner && parentId.length > owner.length) {
                add(missing, owner, parentId);
            }
        }
    }

    const findings: Finding[] = [];
    for (const [namespace, states] of withChildren) {
        const ids = [...states].sort();
        findings.push({
            id: `stateWithChildren/${namespace}`,
            check: 'stateWithChildren',
            lens: 'config',
            severity: 'info',
            subject: namespace,
            value: String(ids.length),
            ids,
            link: objectLink(ids[0]),
            ...(isAdapterNamespace(namespace) ? { diagnostic: true } : {}),
        });
    }
    const addMissing = (id: string, namespace: string, ids: string[], diagnostic: boolean): void => {
        if (ids.length) {
            findings.push({
                id,
                check: 'missingParents',
                lens: 'tidy',
                severity: 'info',
                subject: namespace,
                value: String(ids.length),
                ids,
                link: objectLink(namespace),
                ...(diagnostic ? { diagnostic: true } : {}),
            });
        }
    };
    for (const [namespace, parents] of missing) {
        const ids = [...parents].sort();
        const id = `missingParents/${namespace}`;
        // in `javascript.X` the adapter makes only some of the objects: they get a finding of their own (#3910)
        const own = ids.filter(parentId => !isScriptStatusId(parentId));
        const maintained = ids.filter(isScriptStatusId);
        addMissing(id, namespace, own, isAdapterNamespace(namespace));
        addMissing(`${id}/adapter`, namespace, maintained, true);
    }
    return findings;
}

/** `javascript.X.scriptEnabled` and `javascript.X.scriptProblem` with everything below them */
const SCRIPT_STATUS = /^javascript\.\d+\.(scriptEnabled|scriptProblem)(\.|$)/;

/** Whether the JavaScript adapter itself makes the object, not a script of the user */
function isScriptStatusId(id: string): boolean {
    return SCRIPT_STATUS.test(id);
}

/** Namespaces `<name>.<number>` whose objects the user or scripts make, not an adapter */
const USER_NAMESPACES = ['0_userdata', 'alias', 'system', 'enum', 'script', 'javascript'];

/** Whether a namespace is the one of an adapter instance, e.g. `hue.0`: the adapter makes its objects there */
export function isAdapterNamespace(namespace: string): boolean {
    const match = /^([^.]+)\.\d+$/.exec(namespace);
    return !!match && !USER_NAMESPACES.includes(match[1]);
}

/** `system.adapter.<adapter>.upload` has no object on purpose: js-controller shows there how far an upload is */
const UPLOAD_STATE = /^system\.adapter\.[^.]+\.upload$/;

/**
 * What `iobroker update` of an older js-controller wrote below `system.adapter.admin.<n>` instead of `admin.<n>`
 * (js-controller#3566): nothing reads it. The only states below `system.` that are deleted for an existing instance
 */
const UPDATE_STATE = /^system\.adapter\.admin\.\d+\.info\.(updatesNumber|updatesList)$/;

/** A state without an object is reported only when it was not written for this long: an adapter may write it first */
export const STATE_NO_OBJECT_AFTER = 60 * 60_000;

/** A state without an object of an existing instance is deleted only when nobody wrote it for this long */
export const STATE_NO_OBJECT_OLD = 30 * 86_400_000;

/** The states without an object, whose `ts` and `from` are read for {@link checkStatesWithoutObject} */
export function stateWithoutObjectIds(objects: Objects, stateIds: string[]): string[] {
    return stateIds.filter(id => !objects[id] && !UPLOAD_STATE.test(id));
}

/**
 * Where a state without an object belongs: `<adapter>.<n>`, also for `system.adapter.<adapter>.<n>.*`, with the
 * instance if it is one; else `system.host.<name>` or the first part of the ID
 */
function stateNamespace(id: string): { namespace: string; instance: string | null } {
    const own = id.match(/^system\.adapter\.([^.]+\.\d+)(\.|$)/);
    if (own) {
        return { namespace: own[1], instance: own[1] };
    }
    const numbered = id.match(/^([^.]+\.\d+)(\.|$)/);
    if (numbered) {
        return { namespace: numbered[1], instance: instanceOfId(id) };
    }
    const parts = id.split('.');
    return { namespace: parts.slice(0, id.startsWith('system.host.') ? 3 : 1).join('.'), instance: null };
}

/**
 * The old value that js-controller before 7.2.3 wrote on the instance itself (`hue.0`) instead of on
 * `hue.0.info.connection` when the instance stopped (js-controller#3472): `false`, confirmed, from the host. Nothing
 * reads it, and a newer js-controller does not write it again (#3860)
 *
 * @param objects all objects
 * @param id the ID of a state without an object
 * @param state its value
 */
export function isLegacyInstanceState(
    objects: Objects,
    id: string,
    state: { val?: unknown; ack?: boolean; ts?: number; from?: string } | null | undefined,
): boolean {
    return (
        /^[^.]+\.\d+$/.test(id) &&
        instanceOfId(id) === id &&
        !!objects[`system.adapter.${id}`] &&
        !objects[id] &&
        !!state?.ts &&
        state.val === false &&
        state.ack === true &&
        typeof state.from === 'string' &&
        state.from.startsWith('system.host.')
    );
}

/**
 * Whether a state without an object is a matter of the adapter (#3911): its existing instance wrote it itself in the
 * last {@link STATE_NO_OBJECT_OLD}, or it is a value of `iobroker update` that is still written ({@link UPDATE_STATE})
 *
 * @param objects all objects
 * @param id the ID of a state without an object
 * @param state its time and writer
 * @param before written since then counts as lately
 */
function isWrittenByAdapter(
    objects: Objects,
    id: string,
    state: { ts?: number; from?: string },
    before: number,
): boolean {
    const { namespace, instance } = stateNamespace(id);
    if (!instance || !objects[`system.adapter.${instance}`] || !state.ts || state.ts < before) {
        return false;
    }
    return (
        UPDATE_STATE.test(id) ||
        (isAdapterNamespace(namespace) && id.startsWith(`${instance}.`) && state.from === `system.adapter.${instance}`)
    );
}

/**
 * States without an object (#3824): the object browser does not show them, so nobody notices them. One note per
 * namespace, with the instance that wrote the newest of them. Left out are the states written in the last hour (an
 * adapter may write a state before it creates the object) and `system.adapter.<adapter>.upload`. All states of a
 * deleted instance are deleted. Of the others only those that nobody wrote for {@link STATE_NO_OBJECT_OLD}: a newer one
 * would come back while a script or view still writes it. Those of the system (`system.*`, except
 * {@link UPDATE_STATE}) and those that a script or the settings of an instance name are never deleted then.
 *
 * What the instance itself wrote lately ({@link isWrittenByAdapter}) is a note of its own, `stateNoObject/hue.0/adapter`:
 * only the adapter can create the objects, so it belongs to the adapter diagnostics and is not deleted (#3911).
 *
 * The value is `count|deleted|from`; for an existing instance also why some are not deleted: `count||from|reasons`,
 * the reasons with commas: `recent`, `root` (the instance itself), `system`, `used`.
 *
 * An old value of js-controller on an instance itself ({@link isLegacyInstanceState}) is a note of its own per
 * instance, `legacyInstanceState`, with its `from` as value: it is deleted when nobody wrote it since the check.
 *
 * @param objects all objects
 * @param stateIds the states without an object, see {@link stateWithoutObjectIds}
 * @param states these states, for `ts` and `from`
 * @param now the clock
 * @param usages what the instances tell that they use, if it was read
 */
export function checkStatesWithoutObject(
    objects: Objects,
    stateIds: string[],
    states: Record<
        string,
        (Pick<ioBroker.State, 'ts'> & { from?: string; val?: unknown; ack?: boolean }) | null | undefined
    >,
    now: number,
    usages: UsageSources | null = null,
): Finding[] {
    const used = usedNamespaces(objects);
    const before = now - STATE_NO_OBJECT_OLD;
    let reasonOf: ((id: string) => UsageReason | null) | undefined;
    const groups = new Map<
        string,
        { namespace: string; instance: string | null; diagnostic: boolean; ids: string[]; ts: number; from: string }
    >();
    const legacy: { id: string; ts: number; from?: string }[] = [];
    for (const id of stateWithoutObjectIds(objects, stateIds)) {
        const state = states[id];
        // deleted meanwhile, or written just before its object
        if (!state || (state.ts && now - state.ts < STATE_NO_OBJECT_AFTER)) {
            continue;
        }
        if (isLegacyInstanceState(objects, id, state)) {
            legacy.push({ id, ts: state.ts, from: state.from });
            continue;
        }
        const { namespace, instance } = stateNamespace(id);
        const diagnostic = isWrittenByAdapter(objects, id, state, before);
        const key = diagnostic ? `${namespace}/adapter` : namespace;
        let group = groups.get(key);
        if (!group) {
            group = { namespace, instance, diagnostic, ids: [], ts: -1, from: '' };
            groups.set(key, group);
        }
        group.ids.push(id);
        if ((state.ts || 0) > group.ts) {
            group.ts = state.ts || 0;
            group.from = (state.from || '').replace(/^system\.(adapter|user)\./, '');
        }
    }
    const findings = [...groups].map(([key, group]): Finding => {
        const { namespace, instance } = group;
        const deleted = !!instance && !objects[`system.adapter.${instance}`] && !used.has(instance);
        const ids = group.ids.sort();
        const written: Record<string, number> = {};
        for (const id of ids) {
            if (states[id]?.ts) {
                written[id] = states[id].ts;
            }
        }
        const finding: Finding = {
            id: `stateNoObject/${key}`,
            check: 'stateNoObject',
            lens: 'tidy',
            severity: 'info',
            subject: namespace,
            value: `${ids.length}|deleted|${group.from}`,
            ids,
            written,
            ...(group.diagnostic ? { diagnostic: true } : {}),
        };
        if (deleted) {
            finding.fix = { type: 'deleteStates', instance, ids };
            return finding;
        }
        const kept = new Set<'recent' | 'root' | 'system' | 'used'>();
        const usedBy: Record<string, UsageReason> = {};
        const old = ids.filter(id => {
            const ts = states[id]?.ts;
            // without a time it cannot be told how old it is
            if (!ts || ts >= before) {
                kept.add('recent');
                return false;
            }
            if (id.startsWith('system.') && !UPDATE_STATE.test(id)) {
                kept.add('system');
                return false;
            }
            // a value on the instance itself is deleted only as the old one of js-controller: else its cause is unknown
            if (id === instance) {
                kept.add('root');
                return false;
            }
            reasonOf ||= usageReason(objects, exactUsages(usages), { withoutObject: true });
            const reason = reasonOf(id);
            if (reason) {
                kept.add('used');
                usedBy[id] = reason;
                return false;
            }
            return true;
        });
        finding.value = `${ids.length}||${group.from}|${[...kept].sort().join(',')}`;
        if (Object.keys(usedBy).length) {
            finding.usedBy = usedBy;
        }
        if (old.length) {
            finding.fix = { type: 'deleteStates', instance: namespace, ids: old, before };
        }
        return finding;
    });
    // one per instance: an exception or "don't report again" for one of them does not hide the others
    for (const { id, ts, from } of legacy.sort((a, b) => a.id.localeCompare(b.id))) {
        findings.push({
            id: `legacyInstanceState/${id}`,
            check: 'legacyInstanceState',
            lens: 'tidy',
            severity: 'info',
            subject: id,
            value: from,
            ids: [id],
            // a value written since the check is no old one any more
            fix: { type: 'deleteStates', instance: id, ids: [id], before: ts + 1, legacy: true },
        });
    }
    return findings;
}

/**
 * The node.js version of the hosts: an even major version gets security updates until the end of April three years
 * after its release (20 until 2026), an odd one until the end of June of the next year (23 until 2025).
 */
export function checkHosts(objects: Objects, now: number): Finding[] {
    const findings: Finding[] = [];
    for (const [host, obj] of Object.entries(objects)) {
        if (obj?.type !== 'host') {
            continue;
        }
        const versions = (obj.native as { process?: { versions?: { node?: string } } } | undefined)?.process?.versions;
        const major = parseInt(String(versions?.node || '').replace(/^v/, ''), 10);
        if (!major) {
            continue;
        }
        const endOfLife = major % 2 ? Date.UTC(2013 + (major + 1) / 2, 6, 1) : Date.UTC(2016 + major / 2, 4, 1);
        if (endOfLife <= now) {
            findings.push({
                id: `nodeOld/${host}/${major}`,
                check: 'nodeOld',
                lens: 'security',
                severity: 'warning',
                subject: host.replace(/^system\.host\./, ''),
                value: versions!.node!,
                link: '#tab-hosts',
            });
        }
    }
    return findings;
}

const DAY = 86_400_000;

/** A battery below this level is almost empty, in percent */
export const LOW_BATTERY = 15;

/** When a battery is reported */
export interface BatteryLimits {
    /** Below this level it is almost empty, in percent */
    level: number;
    /** So many days before, it is reported that it will be almost empty soon */
    days: number;
}

export const DEFAULT_BATTERY: BatteryLimits = { level: LOW_BATTERY, days: 30 };

/** Roles of the states read for the device checks */
export const DEVICE_ROLES = [
    'indicator.lowbat',
    'indicator.maintenance.lowbat',
    'value.battery',
    'indicator.unreach',
    'indicator.maintenance.unreach',
    'indicator.reachable',
];

/** The reachability that the adapter keeps itself: it tells nothing of whether the device answers */
const REACH_ROLES = ['indicator.reachable', 'indicator.unreach', 'indicator.maintenance.unreach'];

/** Names of battery levels and of low battery flags, for adapters that give such states only the role `value` */
const BATTERY_NAMES = /^(batter(y|ie)(_?(level|percent(age)?|pct))?|batt?)$/i;
const LOW_BATTERY_NAMES = /^(low_?bat(tery)?|battery_?low)$/i;

const lastPart = (id: string): string => id.slice(id.lastIndexOf('.') + 1);

/**
 * A reachability that stays set until it is acknowledged, e.g. `STICKY_UNREACH` of hm-rpc: it tells only that the
 * device was not reachable at some time. Whether it is reachable now is in `UNREACH`, which has the same role
 */
const STICKY_REACH_NAMES = /^sticky_?unreach$/i;

/** `<adapter>.<n>.info.connection` is always the connection of the instance itself, whatever its role */
const CONNECTION_STATE = /^[^.]+\.\d+\.info\.connection$/;

/** The states of an instance about itself, e.g. the clients of an MQTT broker */
const INFO_STATE = /^[^.]+\.\d+\.info\./;

/**
 * The role of a state for the device checks. Flags count by their role, or by their name if they are booleans. A
 * battery level counts only by its name, whatever its role: `value.battery` is also used for the state of charge of
 * house batteries and for their settings, e.g. a target of 0 %. Without the role it must be in percent (or go up to
 * 100), so that a voltage is not taken for an empty battery. The connection of an instance is no device: the runtime
 * check reports it as the instance without a connection.
 */
export function deviceRole(id: string, common: Partial<ioBroker.StateCommon> | undefined): string {
    const name = lastPart(id);
    if (CONNECTION_STATE.test(id) || STICKY_REACH_NAMES.test(name)) {
        return '';
    }
    const role = common?.role || '';
    if (BATTERY_NAMES.test(name) && common?.type !== 'boolean') {
        const unit = common?.unit;
        const percent =
            role === 'value.battery' ? !unit || unit === '%' : unit === '%' || (!unit && common?.max === 100);
        return percent ? 'value.battery' : '';
    }
    if (role !== 'value.battery' && DEVICE_ROLES.includes(role)) {
        return role;
    }
    if (LOW_BATTERY_NAMES.test(name) && (!common?.type || common.type === 'boolean')) {
        return 'indicator.lowbat';
    }
    return '';
}

const HOUR = 3_600_000;

/** A sensor that has not reported for this long is reported: a day, and an hour more for those that report daily */
export const SILENT_AFTER = 25 * HOUR;

/** Adapters that compute their states: a value there that stays the same is no silent device */
const COMPUTING_ADAPTERS = [
    'javascript',
    'scenes',
    'statistics',
    'sourceanalytix',
    'linkeddevices',
    'node-red',
    'alias-manager',
];

const isSensorRole = (role: string | undefined): boolean => !!role && /^(value|sensor)(\.|$)/.test(role);

/**
 * The presence of a person or of a phone, e.g. a client in the WLAN: it may stay the same for days, and it is no
 * reachability of a device either (#3833)
 */
const PRESENCE_ROLE = 'sensor.presence';

/** Last parts of IDs that tell of a battery or a radio, for adapters that give such states only the role `value` */
const RADIO_NAMES =
    /^(batter(y|ie)(_?(level|low|percent(age)?))?|batt?|low_?bat(tery)?|rssi(_\w+)?|link_?quality|lqi|signal_?strength|available|reachable|unreach)$/i;

/** A battery or radio state: what a device has that reports by itself, and not a folder of data or settings */
const isRadio = (id: string, common: Partial<ioBroker.StateCommon> | undefined): boolean =>
    !!deviceRole(id, common) || /^value\.(rssi|signal)/.test(common?.role || '') || RADIO_NAMES.test(lastPart(id));

/** The nearest device above a state, else the nearest channel, else nothing: never the channel `info` of an instance */
export function deviceAbove(objects: Objects, id: string): string {
    const parts = id.split('.');
    let channel = '';
    for (let i = parts.length - 1; i > 2; i--) {
        const parent = parts.slice(0, i).join('.');
        if (i === 3 && parts[2] === 'info') {
            break;
        }
        if (objects[parent]?.type === 'device') {
            return parent;
        }
        if (!channel && objects[parent]?.type === 'channel') {
            channel = parent;
        }
    }
    return channel;
}

/** A client of an instance, e.g. `sonoff.0.info.clients.Apfel`, with the instance and the name */
const CLIENT_STATE = /^([^.]+\.\d+)\.info\.clients\.([^.]+)$/;

/** The first level of an instance, e.g. `sonoff.0.Apfel`, but not `sonoff.0.info` */
const TOP_OBJECT = /^[^.]+\.\d+\.(?!info(\.|$))[^.]+/;

/**
 * The objects on the first level of instances that tell their reachability themselves: a state of a reachability
 * role below it, or a `statusStates.onlineId` that points into it. A folder alone does not count: `mqtt.0` mirrors
 * the topics, and a Shelly Gen2 publishes below its client ID (`mqtt.0.shellyplus1pm-a8032ab12345`), so its client
 * in `mqtt.0.info.clients` is the only state that tells whether it is connected.
 */
function ownDevices(objects: Objects): Set<string> {
    const devices = new Set<string>();
    for (const [id, obj] of Object.entries(objects)) {
        const top = TOP_OBJECT.exec(id)?.[0];
        if (!top) {
            continue;
        }
        const role = (obj?.common as ioBroker.StateCommon | undefined)?.role;
        if (obj?.type === 'state' && id !== top && role && REACH_ROLES.includes(role)) {
            devices.add(top);
        }
        const status = (obj?.common as { statusStates?: { onlineId?: string } } | undefined)?.statusStates;
        const onlineTop = status?.onlineId && TOP_OBJECT.exec(status.onlineId)?.[0];
        if (onlineTop) {
            devices.add(onlineTop);
        }
    }
    return devices;
}

/**
 * The device of a state: the nearest device or channel above it, else its parent. A state about the instance itself,
 * e.g. a client of an MQTT broker in `mqtt.0.info.clients`, stands for itself. A client that the instance has as its
 * own device too, e.g. `sonoff.0.info.clients.Apfel` with `sonoff.0.Apfel`, is no device: it gives an empty string.
 */
function deviceOf(objects: Objects, id: string, devices: () => Set<string>): string {
    if (INFO_STATE.test(id)) {
        const client = CLIENT_STATE.exec(id);
        return client && devices().has(`${client[1]}.${client[2]}`) ? '' : id;
    }
    return deviceAbove(objects, id) || id.split('.').slice(0, -1).join('.');
}

/**
 * Whether the states directly in an object have the same reachability role more than once: then it is a collection of
 * targets that are reached each by itself, e.g. the hosts of a Ping instance, and no device. A device with
 * `indicator.unreach` and `indicator.maintenance.unreach` has each role once.
 */
function isCollection(objects: Objects, parent: string): boolean {
    const prefix = `${parent}.`;
    const roles = new Set<string>();
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'state' || !id.startsWith(prefix) || id.includes('.', prefix.length)) {
            continue;
        }
        const role = deviceRole(id, obj.common);
        if (REACH_ROLES.includes(role)) {
            if (roles.has(role)) {
                return true;
            }
            roles.add(role);
        }
    }
    return false;
}

/**
 * The states that tell when a sensor last reported, with their device: the read-only states of every device that has
 * a sensor (a state with a role `value.*` or `sensor.*`) and a battery or a radio. Without the latter, many adapters
 * would count: their channels of events, playlists or settings keep their values for days. The battery and the radio
 * are no sensor themselves, and neither is a presence: a button, a remote control or a doorbell sends only when it is
 * pressed, and a phone may be away for days (#3834). Only instances of enabled daemons are asked: an adapter that runs
 * on a schedule writes only now and then, and one that computes its values reports nothing of a device.
 */
function reportStates(objects: Objects): Map<string, string> {
    const sensors = new Set<string>();
    const radios = new Set<string>();
    const candidates = new Map<string, string>();
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'state' || !deviceInstance(objects, id)) {
            continue;
        }
        const device = deviceAbove(objects, id);
        if (!device) {
            continue;
        }
        const role = obj.common?.role;
        const radio = isRadio(id, obj.common);
        // A generic value can be technical status, e.g. AES_KEY on a Homematic push-button (#3858).
        if (isSensorRole(role) && role !== 'value' && !radio && role !== PRESENCE_ROLE) {
            sensors.add(device);
        }
        if (radio) {
            radios.add(device);
        }
        if (obj.common?.write === false || isSensorRole(role) || radio) {
            candidates.set(id, device);
        }
    }
    for (const [id, device] of candidates) {
        if (!sensors.has(device) || !radios.has(device)) {
            candidates.delete(id);
        }
    }
    return candidates;
}

/** An instance of an enabled daemon that talks to devices: the others do not confirm or report what devices do */
export function deviceInstance(objects: Objects, id: string): string | null {
    const instance = instanceOfId(id);
    const common = objects[`system.adapter.${instance}`]?.common as ioBroker.InstanceCommon | undefined;
    if (
        !instance ||
        !common?.enabled ||
        common.mode !== 'daemon' ||
        COMPUTING_ADAPTERS.includes(common.name) ||
        id.startsWith(`${instance}.info.`)
    ) {
        return null;
    }
    return instance;
}

/**
 * The commands of the devices, with their device: the states that are written to make a device do something, and that
 * the adapter confirms with `ack` when the device did it. Not the buttons, which have no value to confirm, and not
 * the states that cannot be read.
 */
function commandStates(objects: Objects): Map<string, string> {
    const commands = new Map<string, string>();
    for (const [id, obj] of Object.entries(objects)) {
        const common = obj?.common as Partial<ioBroker.StateCommon> | undefined;
        if (
            obj?.type !== 'state' ||
            common?.write !== true ||
            common.read === false ||
            /^button(\.|$)/.test(common.role || '') ||
            !deviceInstance(objects, id)
        ) {
            continue;
        }
        const device = deviceAbove(objects, id);
        if (device) {
            commands.set(id, device);
        }
    }
    return commands;
}

/** Whether the instance runs and is connected: a stopped or disconnected one is reported on its own */
const runStateIds = (instance: string): string[] => [`system.adapter.${instance}.alive`, `${instance}.info.connection`];

/** A signal this weak or weaker is reported: in dBm, as link quality (0 - 255) and in percent */
export const WEAK_SIGNAL = { dBm: -85, lqi: 30, percent: 20 };

/** A weak signal is reported when it was weak at two checks in a row, the first at least this long ago */
export const WEAK_AFTER = HOUR;

/** Last parts of IDs of the strength of a radio signal, for adapters that give such states only the role `value` */
const SIGNAL_NAMES = /^(rssi(_\w+)?|link_?quality|lqi|signal_?strength)$/i;
const LQI_NAMES = /^(link_?quality|lqi)$/i;

/** The states with the strength of the radio signal of the devices, with their device */
export function signalStates(objects: Objects): Map<string, string> {
    const signals = new Map<string, string>();
    for (const [id, obj] of Object.entries(objects)) {
        const role = (obj?.common as Partial<ioBroker.StateCommon> | undefined)?.role || '';
        if (
            obj?.type !== 'state' ||
            !(/^value\.(rssi|signal|lqi)/.test(role) || SIGNAL_NAMES.test(lastPart(id))) ||
            !deviceInstance(objects, id)
        ) {
            continue;
        }
        const device = deviceAbove(objects, id);
        if (device) {
            signals.set(id, device);
        }
    }
    return signals;
}

/**
 * How weak a signal is, for the message, e.g. "-88 dBm"; empty if it is not weak or its scale is unknown. A negative
 * value is in dBm; a positive one in percent (unit `%` or a maximum of 100), or a link quality of 0 - 255 by its
 * name or role. 0 is left out: many devices report it when they know no value.
 */
export function weakSignal(id: string, common: Partial<ioBroker.StateCommon> | undefined, val: unknown): string {
    if (typeof val !== 'number' || !Number.isFinite(val) || !val) {
        return '';
    }
    if (val < 0) {
        // a receiver hears no less than about -110 dBm: below, it is a code for "no value", e.g. -128
        return val > -120 && val <= WEAK_SIGNAL.dBm ? `${Math.round(val)} dBm` : '';
    }
    if (common?.unit === '%' || common?.max === 100) {
        return val <= WEAK_SIGNAL.percent ? `${Math.round(val)} %` : '';
    }
    if (LQI_NAMES.test(lastPart(id)) || /^value\.lqi/.test(common?.role || '')) {
        return val <= WEAK_SIGNAL.lqi ? `LQI ${Math.round(val)}` : '';
    }
    return '';
}

/**
 * The devices whose radio signal is weak now, with the weakest of their signal states: only fresh values of
 * running and connected instances. An old value says nothing about now, e.g. of a device that is offline.
 */
export function weakSignals(
    objects: Objects,
    states: Record<string, Pick<ioBroker.State, 'val' | 'ts' | 'ack'> | null | undefined>,
    now: number,
): Map<string, { id: string; text: string; val: number }> {
    const weak = new Map<string, { id: string; text: string; val: number }>();
    const running = new Map<string, boolean>();
    for (const [id, device] of signalStates(objects)) {
        const state = states[id];
        if (!state?.ack || !state.ts || now - state.ts > SILENT_AFTER) {
            continue;
        }
        const text = weakSignal(id, objects[id]?.common as Partial<ioBroker.StateCommon>, state.val);
        if (!text) {
            continue;
        }
        const instance = instanceOfId(id)!;
        if (!running.has(instance)) {
            const [alive, connection] = runStateIds(instance).map(stateId => states[stateId]?.val);
            running.set(instance, alive === true && connection !== false);
        }
        const val = state.val as number;
        const known = weak.get(device);
        if (running.get(instance) && (!known || val < known.val)) {
            weak.set(device, { id, text, val });
        }
    }
    return weak;
}

/**
 * The states of the device checks: of enabled instances only, the others keep their last values, and whether these
 * instances run. Without `silent`, only the batteries and the reachability: the last reports of all sensors are many
 * states. With `commands`, also the commands of the devices, for those that were not confirmed; with `signals`, the
 * strength of their radio signals.
 */
export function deviceStateIds(objects: Objects, silent = true, commands = false, signals = false): string[] {
    const ids = new Set(
        Object.entries(objects)
            .filter(([id, obj]) => {
                if (obj?.type !== 'state' || !deviceRole(id, obj.common)) {
                    return false;
                }
                const instance = instanceOfId(id);
                return !!instance && !!objects[`system.adapter.${instance}`]?.common?.enabled;
            })
            .map(([id]) => id),
    );
    const instances = new Set([...ids].map(id => instanceOfId(id)!));
    for (const [id, device] of silent ? reportStates(objects) : []) {
        ids.add(id);
        instances.add(instanceOfId(device)!);
    }
    for (const [id, device] of commands ? commandStates(objects) : []) {
        ids.add(id);
        instances.add(instanceOfId(device)!);
    }
    for (const [id, device] of signals ? signalStates(objects) : []) {
        ids.add(id);
        instances.add(instanceOfId(device)!);
    }
    for (const instance of instances) {
        runStateIds(instance).forEach(id => ids.add(id));
    }
    return [...ids];
}

/**
 * A daemon that is stopped or has no connection: the runtime check reports the instance, and what it tells of its
 * devices is old. An instance that runs on a schedule is not running most of the time.
 */
function instanceDown(
    objects: Objects,
    states: Record<string, Pick<ioBroker.State, 'val'> | null | undefined>,
    instance: string,
): boolean {
    if ((objects[`system.adapter.${instance}`]?.common as ioBroker.InstanceCommon | undefined)?.mode !== 'daemon') {
        return false;
    }
    const [alive, connection] = runStateIds(instance).map(id => states[id]?.val);
    return alive === false || connection === false;
}

/** The sensors that have not reported for longer than `SILENT_AFTER`, with the hours since their last report */
function silentDevices(
    objects: Objects,
    states: Record<string, Pick<ioBroker.State, 'val' | 'ts' | 'ack'> | null | undefined>,
    now: number,
): Map<string, number> {
    const last = new Map<string, number>();
    for (const [id, device] of reportStates(objects)) {
        const state = states[id];
        // a command of the user is no report of the device
        if (state?.ack && state.ts) {
            last.set(device, Math.max(last.get(device) || 0, state.ts));
        } else if (!last.has(device)) {
            last.set(device, 0);
        }
    }
    const silent = new Map<string, number>();
    for (const [device, ts] of last) {
        const [alive, connection] = runStateIds(instanceOfId(device)!).map(id => states[id]?.val);
        // a device that never reported is not silent but new, or not used
        if (ts && now - ts > SILENT_AFTER && alive === true && connection !== false) {
            silent.set(device, Math.floor((now - ts) / HOUR));
        }
    }
    return silent;
}

/** A command that is not confirmed after this time is reported: a device answers within seconds, a sleeping one in minutes */
export const UNCONFIRMED_AFTER = 10 * 60_000;

/** The names of the reachability states that the adapter keeps itself, see `REACH_ROLES` */
const REACH_NAMES = /^(online|available|reachable|unreach|alive|connected)$/i;

/** An instance whose commands to so many devices are not confirmed is reported itself, instead of each device */
const UNCONFIRMED_DEVICES_OF_ADAPTER = 3;

type DeviceStates = Record<string, (Pick<ioBroker.State, 'val' | 'ts' | 'ack'> & { from?: string }) | null | undefined>;

/** A command that was not confirmed */
interface Unconfirmed {
    id: string;
    device: string;
    instance: string;
    ts: number;
    /** Switch on or off, or set a value */
    action: 'on' | 'off' | 'set';
    /** Who sent it, e.g. `javascript.0` */
    from: string;
}

/**
 * The commands that their device has not confirmed for longer than `UNCONFIRMED_AFTER`, oldest first: of running
 * and connected instances only, the others are reported themselves. A value that was never set is no command.
 */
function unconfirmedCommands(objects: Objects, states: DeviceStates, now: number): Unconfirmed[] {
    const down = new Map<string, boolean>();
    const list: Unconfirmed[] = [];
    for (const [id, device] of commandStates(objects)) {
        const state = states[id];
        if (!state || state.ack || !state.ts || now - state.ts < UNCONFIRMED_AFTER || state.val == null) {
            continue;
        }
        const instance = instanceOfId(id)!;
        if (!down.has(instance)) {
            const [alive, connection] = runStateIds(instance).map(stateId => states[stateId]?.val);
            down.set(instance, alive !== true || connection === false);
        }
        if (down.get(instance)) {
            continue;
        }
        const role = (objects[id]?.common as ioBroker.StateCommon | undefined)?.role || '';
        list.push({
            id,
            device,
            instance,
            ts: state.ts,
            action: typeof state.val === 'boolean' && /^switch(\.|$)/.test(role) ? (state.val ? 'on' : 'off') : 'set',
            from: (state.from || '').replace(/^system\.(adapter|user)\./, ''),
        });
    }
    return list.sort((a, b) => a.ts - b.ts);
}

/**
 * The findings of the commands that were not confirmed, see `unconfirmedCommands`. A device that cannot be reached
 * gets them in its finding of `unreachable` (in `waiting`). Did the device report something else after the command,
 * it is there, but this part of it does not answer, e.g. in another mode or profile (`part`); else it does not answer
 * at all (`device`), though its adapter does not report it as unreachable. An instance whose commands to several
 * devices are not confirmed, and that confirmed no other command since, is reported itself (`adapter`): it does not
 * set `ack`, or does not reach its devices.
 */
function checkUnconfirmed(
    objects: Objects,
    states: DeviceStates,
    now: number,
    unreachable: Set<string>,
    waiting: Map<string, Unconfirmed[]>,
): Finding[] {
    const commands = unconfirmedCommands(objects, states, now);
    if (!commands.length) {
        return [];
    }
    const known = commandStates(objects);
    // the last report of each device, and the last confirmed command of each instance
    const answered = new Map<string, number>();
    const confirmed = new Map<string, number>();
    for (const [id, state] of Object.entries(states)) {
        const role = (objects[id]?.common as ioBroker.StateCommon | undefined)?.role || '';
        if (!state?.ack || !state.ts || REACH_ROLES.includes(role) || REACH_NAMES.test(lastPart(id))) {
            continue;
        }
        const device = deviceAbove(objects, id);
        if (device) {
            answered.set(device, Math.max(answered.get(device) || 0, state.ts));
        }
        if (known.has(id)) {
            const instance = instanceOfId(id)!;
            confirmed.set(instance, Math.max(confirmed.get(instance) || 0, state.ts));
        }
    }
    const byDevice = new Map<string, Unconfirmed[]>();
    for (const command of commands) {
        if (unreachable.has(command.device)) {
            waiting.set(command.device, [...(waiting.get(command.device) || []), command]);
        } else {
            byDevice.set(command.device, [...(byDevice.get(command.device) || []), command]);
        }
    }
    const minutes = (ts: number): number => Math.floor((now - ts) / 60_000);
    const findings: Finding[] = [];
    const byInstance = new Map<string, Unconfirmed[][]>();
    for (const list of byDevice.values()) {
        byInstance.set(list[0].instance, [...(byInstance.get(list[0].instance) || []), list]);
    }
    for (const [instance, devices] of byInstance) {
        const oldest = Math.min(...devices.map(list => list[0].ts));
        if (devices.length >= UNCONFIRMED_DEVICES_OF_ADAPTER && (confirmed.get(instance) || 0) < oldest) {
            findings.push({
                id: `unconfirmed/${instance}`,
                check: 'unconfirmed',
                lens: 'devices',
                severity: 'warning',
                subject: instance,
                value: `${minutes(oldest)}|adapter|${devices.length}`,
                ids: devices.flat().map(command => command.id),
                link: instanceLink(instance),
            });
            continue;
        }
        for (const list of devices) {
            const [first] = list;
            const kind = (answered.get(first.device) || 0) > first.ts ? 'part' : 'device';
            findings.push({
                id: `unconfirmed/${first.device}`,
                check: 'unconfirmed',
                lens: 'devices',
                severity: 'warning',
                subject: first.device,
                value: `${minutes(first.ts)}|${kind}|${first.action}|${first.from}`,
                ids: list.map(command => command.id),
                link: objectLink(first.id),
            });
        }
    }
    return findings;
}

/**
 * Empty batteries, devices that cannot be reached, sensors that are silent, commands that were not confirmed and weak
 * radio signals: the subject is the ID of the device
 *
 * @param objects all objects
 * @param states the states of `deviceStateIds`
 * @param now the clock
 * @param weakSince since when the signal of each device is weak, by the checks before (see `runAudit`)
 * @param batteryLevel a battery below this level is almost empty, in percent
 */
export function checkDevices(
    objects: Objects,
    states: DeviceStates,
    now: number,
    weakSince: Record<string, number> = {},
    batteryLevel = LOW_BATTERY,
): Finding[] {
    const battery = new Map<string, string>();
    const unreachable = new Set<string>();
    // A device with an `unreach` state is judged by it alone, not by its `reachable` state: an adapter that keeps both,
    // e.g. shelly with `unreachable` and `online`, judges there whether the device missed its time, and a device on
    // battery that sleeps is not online but not unreachable either.
    const flagged: string[] = [];
    const unreachSet = new Set<string>();
    const withUnreach = new Set<string>();
    const notReachable = new Set<string>();
    const down = new Map<string, boolean>();
    const collections = new Map<string, boolean>();
    // a target of a collection is unreachable by itself, and not the collection
    const unreachableOf = (id: string, device: string): string => {
        if (device === id) {
            return id;
        }
        if (!collections.has(device)) {
            collections.set(device, isCollection(objects, device));
        }
        return collections.get(device) ? id : device;
    };
    // computed once, and only if an instance has clients
    let devices: Set<string> | undefined;
    const getDevices = (): Set<string> => (devices ||= ownDevices(objects));
    for (const [id, state] of Object.entries(states)) {
        const common = objects[id]?.common as ioBroker.StateCommon | undefined;
        const role = deviceRole(id, common);
        const instance = instanceOfId(id);
        if (!state || !common || !role || !instance) {
            continue;
        }
        if (!down.has(instance)) {
            down.set(instance, instanceDown(objects, states, instance));
        }
        if (down.get(instance)) {
            continue;
        }
        const device = deviceOf(objects, id, getDevices);
        if (!device) {
            continue;
        }
        switch (role) {
            case 'indicator.lowbat':
            case 'indicator.maintenance.lowbat':
                if (state.val === true || state.val === 1 || state.val === 'true') {
                    battery.set(device, battery.get(device) || '');
                }
                break;
            case 'value.battery':
                // only percentages: a voltage cannot be judged without knowing the battery
                if (
                    (common.unit === '%' || !common.unit) &&
                    typeof state.val === 'number' &&
                    state.val < batteryLevel
                ) {
                    battery.set(device, `${Math.round(state.val)} %`);
                }
                break;
            case 'indicator.unreach':
            case 'indicator.maintenance.unreach':
                if (state.val !== null && state.val !== undefined) {
                    const key = unreachableOf(id, device);
                    withUnreach.add(key);
                    if (state.val === true || state.val === 1 || state.val === 'true') {
                        unreachSet.add(key);
                        flagged.push(key);
                    }
                }
                break;
            case 'indicator.reachable':
                if (state.val === false || state.val === 0 || state.val === 'false') {
                    const key = unreachableOf(id, device);
                    notReachable.add(key);
                    flagged.push(key);
                }
                break;
        }
    }
    for (const key of flagged) {
        if (unreachSet.has(key) || (notReachable.has(key) && !withUnreach.has(key))) {
            unreachable.add(key);
        }
    }
    const silent = [...silentDevices(objects, states, now)]
        // an unreachable device is reported as such
        .filter(([device]) => !unreachable.has(device))
        .map(([device, hours]): Finding => ({
            id: `silent/${device}`,
            check: 'silent',
            lens: 'devices',
            severity: 'warning',
            subject: device,
            value: String(hours),
            link: objectLink(device),
        }));
    const waiting = new Map<string, Unconfirmed[]>();
    const unconfirmed = checkUnconfirmed(objects, states, now, unreachable, waiting);
    const weak = [...weakSignals(objects, states, now)]
        // an unreachable device is reported as such
        .filter(([device]) => !unreachable.has(device) && now - (weakSince[device] ?? now) >= WEAK_AFTER)
        .map(([device, signal]): Finding => ({
            id: `weakSignal/${device}`,
            check: 'weakSignal',
            lens: 'devices',
            severity: 'warning',
            subject: device,
            value: signal.text,
            link: objectLink(signal.id),
        }));
    return [
        ...[...unreachable].map((device): Finding => {
            const commands = waiting.get(device);
            return {
                id: `unreachable/${device}`,
                check: 'unreachable',
                lens: 'devices',
                severity: 'warning',
                subject: device,
                // the oldest command that waits for the device, e.g. `360|off`
                ...(commands
                    ? {
                          value: `${Math.floor((now - commands[0].ts) / 60_000)}|${commands[0].action}`,
                          ids: commands.map(command => command.id),
                      }
                    : {}),
                link: objectLink(device),
            };
        }),
        ...[...battery]
            // an unreachable device reports old values
            .filter(([device]) => !unreachable.has(device))
            .map(([device, level]): Finding => ({
                id: `lowBattery/${device}`,
                check: 'lowBattery',
                lens: 'devices',
                severity: 'warning',
                subject: device,
                value: level,
                link: objectLink(device),
            })),
        ...silent,
        ...unconfirmed,
        ...weak,
    ];
}

/** The level of a battery at the last deep check */
export interface BatteryNow {
    /** The state with the level in percent */
    id: string;
    /** The ID of its device */
    device: string;
    level: number;
    /** When the device reported it */
    ts: number;
    /** The history instance that records it */
    history?: { instance: string; changesOnly: boolean };
}

/** The levels of all batteries of enabled instances that the devices reported in percent */
export function batteryLevels(objects: Objects, states: DeviceStates): BatteryNow[] {
    let devices: Set<string> | undefined;
    const getDevices = (): Set<string> => (devices ||= ownDevices(objects));
    const batteries: BatteryNow[] = [];
    for (const [id, state] of Object.entries(states)) {
        const common = objects[id]?.common as ioBroker.StateCommon | undefined;
        const instance = instanceOfId(id);
        if (
            !common ||
            !instance ||
            !objects[`system.adapter.${instance}`]?.common?.enabled ||
            deviceRole(id, common) !== 'value.battery' ||
            !isLevel(state?.val) ||
            !state.ack ||
            !state.ts
        ) {
            continue;
        }
        const device = deviceOf(objects, id, getDevices);
        if (!device) {
            continue;
        }
        const history = Object.entries((common.custom || {}) as Record<string, Record<string, unknown> | null>).find(
            ([name, custom]) => {
                const recorder = objects[`system.adapter.${name}`]?.common as ioBroker.InstanceCommon | undefined;
                return custom?.enabled && recorder?.enabled && recorder.getHistory;
            },
        );
        batteries.push({
            id,
            device,
            level: state.val,
            ts: state.ts,
            ...(history ? { history: { instance: history[0], changesOnly: !!history[1]?.changesOnly } } : {}),
        });
    }
    return batteries;
}

/** The batteries that will be almost empty soon: one finding per device, for the battery that is the first one */
export function checkBatteryForecasts(
    batteries: BatteryNow[],
    forecasts: Record<string, BatteryForecast>,
    now: number,
    limits: BatteryLimits,
): Finding[] {
    const first = new Map<string, { battery: BatteryNow; from: number; to: number }>();
    for (const battery of batteries) {
        const { result, from, to } = forecasts[battery.id] || {};
        if (result !== 'date' || !from || !to || from > now + limits.days * DAY) {
            continue;
        }
        const known = first.get(battery.device);
        if (!known || from < known.from) {
            first.set(battery.device, { battery, from, to });
        }
    }
    return [...first].map(([device, { battery, from, to }]): Finding => ({
        id: `batterySoon/${device}`,
        check: 'batterySoon',
        lens: 'devices',
        severity: 'info',
        subject: device,
        // the level now and the period
        value: `${Math.round(battery.level)}|${from}|${to}`,
        link: objectLink(battery.id),
    }));
}

/** The states of backitup that tell about the last backup */
export function backupStateIds(objects: Objects): string[] {
    return Object.keys(objects)
        .filter(id => /^system\.adapter\.backitup\.\d+$/.test(id) && objects[id]?.common?.enabled)
        .flatMap(id => {
            const instance = id.replace(/^system\.adapter\./, '');
            return [`${instance}.history.iobrokerLastTime`, `${instance}.history.iobrokerSuccess`];
        });
}

/** Is there a recent backup? Only backitup is known: other ways of a backup cannot be seen from here */
export function checkBackup(
    objects: Objects,
    states: Record<string, Pick<ioBroker.State, 'val' | 'lc'> | null | undefined>,
    now: number,
): Finding[] {
    const instances = Object.keys(objects)
        .filter(id => /^system\.adapter\.backitup\.\d+$/.test(id))
        .map(id => id.replace(/^system\.adapter\./, ''));
    const enabled = instances.filter(instance => objects[`system.adapter.${instance}`]?.common?.enabled);
    if (!enabled.length) {
        return [
            {
                id: 'noBackup',
                check: 'noBackup',
                lens: 'recovery',
                severity: 'warning',
                subject: instances[0] || 'backitup',
                link: instances.length ? instanceLink(instances[0]) : '#tab-adapters',
            },
        ];
    }
    const last = enabled
        .map(instance => ({ instance, time: states[`${instance}.history.iobrokerLastTime`] }))
        .filter(({ time }) => time && typeof time.val === 'string' && time.lc && !/^No backups/i.test(time.val))
        .sort((a, b) => (b.time!.lc || 0) - (a.time!.lc || 0))[0];
    if (!last) {
        return [
            {
                id: `noBackup/${enabled[0]}`,
                check: 'noBackup',
                lens: 'recovery',
                severity: 'warning',
                subject: enabled[0],
                link: instanceLink(enabled[0]),
            },
        ];
    }
    const findings: Finding[] = [];
    const days = Math.floor((now - (last.time!.lc || 0)) / DAY);
    if (days >= 8) {
        findings.push({
            id: `oldBackup/${last.instance}`,
            check: 'oldBackup',
            lens: 'recovery',
            severity: days >= 30 ? 'error' : 'warning',
            subject: last.instance,
            value: String(days),
            link: instanceLink(last.instance),
        });
    }
    if (states[`${last.instance}.history.iobrokerSuccess`]?.val === false) {
        findings.push({
            id: `failedBackup/${last.instance}`,
            check: 'failedBackup',
            lens: 'recovery',
            severity: 'error',
            subject: last.instance,
            link: instanceLink(last.instance),
        });
    }
    return findings;
}

/** A state of the user that nobody wrote for this long, and that nothing uses, is reported */
export const UNUSED_AFTER = 365 * DAY;

/** A value of this many characters is big, ten times as many is a warning */
export const BIG_VALUE = 100_000;

/**
 * The adapters a user creates states with: such a state belongs to the user, not to the adapter. What node-red
 * creates counts as its own: its flows are files, which do not tell what they use
 */
const USER_TOOLS = ['admin', 'javascript', 'mcp', 'simple-api', 'rest-api', 'web'];

/**
 * Adapters that keep the IDs they use in files, not in objects: if they do not tell their usages themselves
 * (`getStateUsages`), it cannot be seen here whether they use a state
 */
const FILE_USERS = ['vis', 'vis-2', 'node-red', 'lovelace', 'jarvis'];

/** Adapters whose scripts and charts are searched here for IDs, so they need not tell their usages */
const SEARCHED_USERS = ['javascript', 'echarts'];

/** The states of the user: in `0_userdata.0` and those that scripts make in `javascript.X` */
const USER_STATE = /^(0_userdata\.0|javascript\.\d+)\./;

/** Last parts of IDs of states that hold a password or a token */
const SECRET_NAMES = /^(password|passwort|passwd|pwd|secret|client_?secret|api_?key|access_?token|token)$/i;

/** A private key in PEM, not encrypted */
const PRIVATE_KEY = /-----BEGIN (?:(?:RSA|EC|DSA|OPENSSH) )?PRIVATE KEY-----/;

/** The states that the checks of the data of the user read */
export function userStateIds(objects: Objects): string[] {
    return Object.keys(objects).filter(id => objects[id]?.type === 'state' && USER_STATE.test(id));
}

/** A pattern of a usage (`*` as wildcard or `/.../flags`) as a regular expression; one that is wrong matches all */
function usagePattern(pattern: string): RegExp {
    const regex = /^\/(.+)\/([a-z]*)$/.exec(pattern);
    try {
        return regex
            ? new RegExp(regex[1], regex[2])
            : new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    } catch {
        return /.*/;
    }
}

/** So many characters after the start of an ID in a text are looked at, see {@link mentionTest} */
const MENTION_LENGTH = 250;

/**
 * Whether an ID stands in a text as a whole: `hm-rpc.0.ABC.1` does not stand in `hm-rpc.0.ABC.10`. A dot may follow,
 * then something below it is named.
 */
function mentions(text: string, id: string): boolean {
    for (let pos = text.indexOf(id); pos !== -1; pos = text.indexOf(id, pos + 1)) {
        if (!/[\w-]/.test(text.charAt(pos + id.length))) {
            return true;
        }
    }
    return false;
}

/**
 * Whether an ID stands in a text, for many IDs: all scripts together may have several MB. The places where
 * `<adapter>.<n>.` stands are collected once, and the IDs are searched only there.
 */
function mentionTest(text: string): (id: string) => boolean {
    const places = new Map<string, string>();
    const known = new Map<string, boolean>();
    const placesOf = (start: string): string => {
        let result = places.get(start);
        if (result === undefined) {
            const found = new Set<string>();
            for (let pos = text.indexOf(start); pos !== -1; pos = text.indexOf(start, pos + 1)) {
                found.add(text.slice(pos, pos + MENTION_LENGTH).split('\n', 1)[0]);
            }
            result = [...found].join('\n');
            places.set(start, result);
        }
        return result;
    };
    return id => {
        let result = known.get(id);
        if (result === undefined) {
            const start = /^[^.]+\.[^.]+\./.exec(id)?.[0];
            result = mentions(start && id.length <= MENTION_LENGTH && !id.includes('\n') ? placesOf(start) : text, id);
            known.set(id, result);
        }
        return result;
    };
}

/** A usage as {@link usageReason} reports it */
type UsagePlace = Pick<UsageReason, 'source' | 'where' | 'objectId' | 'link'>;

/** A room or a function that holds the ID: says nothing about the states below a folder that have no object */
function isEnumPlace(place: UsagePlace): boolean {
    return place.source === SYSTEM_SOURCE && !!place.objectId?.startsWith('enum.');
}

/**
 * Whether something may use a state, and why: what the instances and the objects tell (`getStateUsages`), an ID of
 * it or of its parent in the settings of an instance, in a script or in a chart (to find also IDs that a script puts
 * together), or the adapter that created it is still there. When in doubt, it is used.
 *
 * With `withoutObject`, for states that have no object: a room or a function that holds a folder above such a state
 * does not count, only one that names the state itself. A selector or a view of a room finds only states with an
 * object.
 */
function usageReason(
    objects: Objects,
    usages: UsageSources,
    options: { withoutObject?: boolean } = {},
): (id: string) => UsageReason | null {
    const exact = new Map<string, UsagePlace[]>();
    const patterns: { pattern: RegExp; id: string; place: UsagePlace }[] = [];
    for (const [source, data] of Object.entries(usages.sources)) {
        for (const usage of data.usages) {
            const place: UsagePlace = { source, where: usage.where, objectId: usage.objectId };
            const link = usage.link || (usage.objectId ? placeLink(usage.objectId) : '');
            if (link) {
                place.link = link;
            }
            if (usage.pattern) {
                patterns.push({ pattern: usagePattern(usage.id), id: usage.id, place });
            } else {
                exact.set(usage.id, [...(exact.get(usage.id) || []), place]);
            }
        }
    }
    const texts: { objectId: string; text: string }[] = [];
    for (const [objectId, obj] of Object.entries(objects)) {
        if (obj?.type === 'instance' || obj?.type === 'chart') {
            texts.push({ objectId, text: JSON.stringify(obj.native || {}) });
        } else if (obj?.type === 'script' && typeof obj.common?.source === 'string') {
            texts.push({ objectId, text: obj.common.source });
        }
    }
    const isMentioned = mentionTest(texts.map(entry => entry.text).join('\n'));
    // where a mention stands: looked up only for the states that are kept, and once for all states of a folder
    const mentionedIn = new Map<string, string>();
    const placeOfMention = (id: string): string => {
        let objectId = mentionedIn.get(id);
        if (objectId === undefined) {
            objectId = texts.find(entry => mentions(entry.text, id))?.objectId || '';
            mentionedIn.set(id, objectId);
        }
        return objectId;
    };
    return id => {
        const parts = id.split('.');
        // the state itself first, then its folders
        for (let i = parts.length - 1; i > 1; i--) {
            const named = parts.slice(0, i + 1).join('.');
            const place = exact
                .get(named)
                ?.find(candidate => !options.withoutObject || named === id || !isEnumPlace(candidate));
            if (place) {
                return { kind: 'usage', id: named, ...place };
            }
        }
        const pattern = patterns.find(candidate => candidate.pattern.test(id));
        if (pattern) {
            return { kind: 'usage', id: pattern.id, ...pattern.place };
        }
        // a text with the ID has its parent, too
        const parent = parts.slice(0, -1).join('.');
        const mentioned = isMentioned(id) ? id : parts.length > 3 && isMentioned(parent) ? parent : '';
        if (mentioned) {
            const objectId = placeOfMention(mentioned);
            return { kind: 'mention', id: mentioned, objectId, ...(objectId ? { link: placeLink(objectId) } : {}) };
        }
        const common = objects[id]?.common as Partial<ioBroker.StateCommon> | undefined;
        if (common?.smartName) {
            return { kind: 'smartName' };
        }
        if (Object.values(common?.custom || {}).some(Boolean)) {
            return { kind: 'custom' };
        }
        // an adapter keeps its data here, e.g. keys that survive a new installation
        const creator = instanceOfId((objects[id]?.from || '').replace(/^system\.adapter\./, ''));
        if (creator && !USER_TOOLS.includes(creator.replace(/\.\d+$/, '')) && objects[`system.adapter.${creator}`]) {
            return { kind: 'creator', objectId: `system.adapter.${creator}` };
        }
        return null;
    };
}

/** Whether something may use a state, see {@link usageReason} */
function usageTest(objects: Objects, usages: UsageSources): (id: string) => boolean {
    const reasonOf = usageReason(objects, usages);
    return id => !!reasonOf(id);
}

/** The usages without the patterns: a pattern finds only states with an object, or waits for one that is written */
function exactUsages(usages: UsageSources | null): UsageSources {
    return {
        sources: Object.fromEntries(
            Object.entries(usages?.sources || {}).map(([source, data]) => [
                source,
                { ...data, usages: data.usages.filter(usage => !usage.pattern) },
            ]),
        ),
    };
}

/**
 * States of the user that nobody wrote for a year (or never, and the object is a year old) and that nothing uses,
 * by folder. Only in `0_userdata.0`: the states of the scripts are written by them. Not when an instance could not
 * tell its usages: then nothing is sure.
 */
function checkUnused(
    objects: Objects,
    states: Record<string, Pick<ioBroker.State, 'ts'> | null | undefined>,
    usages: UsageSources,
    now: number,
): Finding[] {
    if (Object.values(usages.sources).some(data => data.notRunning || data.timeout || data.error)) {
        return [];
    }
    const used = usageTest(objects, usages);
    const unused = new Map<string, string[]>();
    const all = new Map<string, number>();
    for (const id of userStateIds(objects)) {
        if (!id.startsWith('0_userdata.0.')) {
            continue;
        }
        const parent = id.slice(0, id.lastIndexOf('.'));
        all.set(parent, (all.get(parent) || 0) + 1);
        const written = states[id]?.ts || 0;
        const old = written ? now - written > UNUSED_AFTER : now - (objects[id]?.ts || now) > UNUSED_AFTER;
        if (old && !used(id)) {
            unused.set(parent, [...(unused.get(parent) || []), id]);
        }
    }
    // the adapters that may use them without telling, also those that are too old to tell it (e.g. scenes)
    const outdated = new Set(usages.outdated?.map(({ instance }) => instance));
    const blind = Object.keys(objects)
        .filter(id => {
            const obj = objects[id];
            if (obj?.type !== 'instance' || !obj.common?.enabled) {
                return false;
            }
            const instance = id.replace(/^system\.adapter\./, '');
            const name = String(obj.common.name);
            return (
                (FILE_USERS.includes(name) && !usages.sources[instance]) ||
                (outdated.has(instance) && !SEARCHED_USERS.includes(name))
            );
        })
        .map(id => id.replace(/^system\.adapter\./, ''));
    return [...unused].map(([parent, ids]): Finding => {
        // a folder that holds only these states goes with them
        const whole =
            parent !== '0_userdata.0' &&
            all.get(parent) === ids.length &&
            !Object.keys(objects).some(
                id => id.startsWith(`${parent}.`) && objects[id]?.type !== 'state' && id !== parent,
            );
        return {
            id: `unusedState/${parent}`,
            check: 'unusedState',
            lens: 'tidy',
            severity: 'info',
            subject: parent,
            value: blind.length ? `${ids.length}|${blind.join(', ')}` : String(ids.length),
            ids: ids.sort(),
            link: objectLink(parent),
            fix: { type: 'delete', ids: whole ? [parent] : ids },
        };
    });
}

/** The length of a value as text, as it is stored */
function valueSize(val: unknown): number {
    if (typeof val === 'string') {
        return val.length;
    }
    try {
        return JSON.stringify(val)?.length || 0;
    } catch {
        return 0;
    }
}

/**
 * The data of the user: states that nothing uses (with the usages, null if they could not be asked), very big
 * values and passwords or keys in plain text. The values themselves are never part of a finding.
 *
 * @param objects all objects
 * @param states the states of `userStateIds`
 * @param usages what the instances and objects tell about the usages, null if not asked
 * @param now the clock
 */
export function checkUserStates(
    objects: Objects,
    states: Record<string, Pick<ioBroker.State, 'val' | 'ts'> | null | undefined>,
    usages: UsageSources | null,
    now: number,
): Finding[] {
    const findings: Finding[] = usages ? checkUnused(objects, states, usages, now) : [];
    for (const id of userStateIds(objects)) {
        const val = states[id]?.val;
        if (val === null || val === undefined) {
            continue;
        }
        const size = valueSize(val);
        if (size >= BIG_VALUE) {
            findings.push({
                id: `bigValue/${id}`,
                check: 'bigValue',
                lens: 'tidy',
                severity: size >= BIG_VALUE * 10 ? 'warning' : 'info',
                subject: id,
                value: String(size),
                link: objectLink(id),
            });
        }
        const key = typeof val === 'string' && PRIVATE_KEY.test(val);
        const password = !key && typeof val === 'string' && val.trim().length >= 6 && SECRET_NAMES.test(lastPart(id));
        if (key || password) {
            const creator = (objects[id]?.from || '').replace(/^system\.adapter\./, '');
            const madeBy = !USER_TOOLS.includes(creator.replace(/\.\d+$/, '')) && instanceOfId(creator) ? creator : '';
            findings.push({
                id: `plainSecret/${id}`,
                check: 'plainSecret',
                lens: 'security',
                severity: key ? 'warning' : 'info',
                subject: id,
                value: `${key ? 'key' : 'password'}${madeBy ? `|${madeBy}` : ''}`,
                link: objectLink(id),
            });
        }
    }
    return findings;
}

/** A certificate is reported this long before it ends: acme renews 30 days before, so one that is left is not renewed */
export const CERTIFICATE_WARN_DAYS = 14;

/** A collection of certificates in `system.certificates`, as acme writes it */
interface CertificateCollection {
    /** The instance that made it, e.g. `acme.0` */
    from?: string;
    cert?: string;
    domains?: string[];
    /** When the certificate ends, in ms */
    tsExpires?: number;
}

/** When a certificate in PEM ends, in ms: `null` for a file (it may be on another host) or a text that is no certificate */
export function certificateEnd(pem: unknown): number | null {
    if (typeof pem !== 'string' || !pem.includes('-----BEGIN CERTIFICATE-----')) {
        return null;
    }
    try {
        const end = Date.parse(new X509Certificate(pem).validTo);
        return Number.isFinite(end) ? end : null;
    } catch {
        return null;
    }
}

/**
 * Certificates of the servers that end soon or have ended: the ones in the system settings (the default certificate is
 * made for one year and renewed only by an upgrade of the js-controller after it ended) and the collections of acme.
 * Only the certificates that an enabled instance with `secure` uses are checked.
 */
export function checkCertificates(objects: Objects, now: number): Finding[] {
    const native = objects['system.certificates']?.native as
        | { certificates?: Record<string, unknown>; collections?: Record<string, CertificateCollection | null> }
        | undefined;
    if (!native) {
        return [];
    }
    const certificates = native.certificates || {};
    const collections = native.collections || {};
    /** The instances that use a certificate, by `certificate/<name>` and `collection/<id>` */
    const users = new Map<string, string[]>();
    const use = (key: string, instance: string): void => {
        users.set(key, [...(users.get(key) || []), instance]);
    };
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'instance' || !(obj.common as ioBroker.InstanceCommon).enabled) {
            continue;
        }
        const settings = obj.native as { secure?: unknown; certPublic?: unknown; leCollection?: unknown } | undefined;
        if (!settings || settings.secure !== true) {
            continue;
        }
        const instance = id.replace(/^system\.adapter\./, '');
        // only servers have `certPublic`, other adapters use `secure` for the connection to their device. The web
        // server of ioBroker falls back to the default certificate
        if ('certPublic' in settings) {
            const name =
                typeof settings.certPublic === 'string' && settings.certPublic ? settings.certPublic : 'defaultPublic';
            use(`certificate/${name}`, instance);
        }
        if (typeof settings.leCollection === 'string' && settings.leCollection) {
            use(`collection/${settings.leCollection}`, instance);
        } else if (settings.leCollection === true) {
            Object.keys(collections).forEach(collection => use(`collection/${collection}`, instance));
        }
    }

    const findings: Finding[] = [];
    for (const [key, instances] of users) {
        const slash = key.indexOf('/');
        const kind = key.substring(0, slash);
        const name = key.substring(slash + 1);
        const collection = kind === 'collection' ? collections[name] : null;
        const end =
            kind === 'collection'
                ? collection?.tsExpires || certificateEnd(collection?.cert)
                : certificateEnd(certificates[name]);
        if (!end || end - now > CERTIFICATE_WARN_DAYS * DAY) {
            continue;
        }
        const check = end <= now ? 'certificateExpired' : 'certificateExpiring';
        findings.push({
            id: `${check}/${key}`,
            check,
            lens: 'security',
            severity: check === 'certificateExpired' ? 'error' : 'warning',
            subject: collection?.domains?.length ? collection.domains.join(', ') : name,
            value: new Date(end).toISOString().substring(0, 10),
            ids: [...new Set(instances)].sort(),
            // acme renews its collections, the other certificates are in the system settings
            link:
                typeof collection?.from === 'string' && collection.from
                    ? `#tab-instances/config/system.adapter.${collection.from}`
                    : '#tab-health/system/tabCertificates',
        });
    }
    return findings;
}

/** Whether only the host itself can reach this address */
function isLoopback(address: string): boolean {
    return /^(127\.|::ffff:127\.)/.test(address) || address === '::1' || address === 'localhost';
}

/** Whether a bind address means all interfaces */
function isAnyAddress(address: string): boolean {
    return !address || address === '0.0.0.0' || address === '::';
}

/**
 * The public address of an instance, for OAuth: its own, or that of an extension that runs in it
 *
 * @param objects all objects
 * @param instance e.g. `web.0`
 * @param own the `publicUrl` in the settings of the instance
 */
function publicUrl(objects: Objects, instance: string, own: unknown): boolean {
    if (typeof own === 'string' && own) {
        return true;
    }
    return Object.values(objects).some(obj => {
        if (obj?.type !== 'instance' || !(obj.common as ioBroker.InstanceCommon).enabled) {
            return false;
        }
        const native = obj.native as { publicUrl?: unknown; webInstance?: unknown } | undefined;
        return !!native?.publicUrl && (native.webInstance === instance || native.webInstance === '*');
    });
}

/** The settings of the databases in `iobroker.json` of a host, as far as they are read here */
export interface BaseSettings {
    objects?: DatabaseSettings;
    states?: DatabaseSettings;
    multihostService?: { enabled?: boolean };
}

interface DatabaseSettings {
    type?: string;
    host?: string | string[];
    port?: number | number[];
    options?: { auth_pass?: unknown };
}

/**
 * The databases of objects and states that are open in the network without a password, from the settings of each
 * running host (`iobroker.json`, host command `readBaseSettings`). The database server of js-controller (jsonl, file)
 * knows no password: listening on the network, it lets everybody there read and change everything. Multihost needs
 * that, then only the other hosts should reach the port. A Redis that is not on the host itself should have a
 * password; only whether one is set is looked at. The value is `<objects|states>|<type>|<port>`.
 *
 * @param objects all objects
 * @param settings the settings of the hosts by their ID (`system.host.<name>`), missing for a host that did not answer
 */
export function checkDatabases(objects: Objects, settings: Record<string, BaseSettings | null | undefined>): Finding[] {
    const findings: Finding[] = [];
    for (const [hostId, config] of Object.entries(settings)) {
        const host = objects[hostId];
        if (!config || host?.type !== 'host') {
            continue;
        }
        // the addresses of the host tell its own database server from the one of another host it connects to
        const own = new Set<string>();
        const interfaces = ((host.native as { hardware?: { networkInterfaces?: unknown } } | undefined)?.hardware
            ?.networkInterfaces || {}) as Record<string, { address?: string }[] | undefined>;
        for (const list of Object.values(interfaces)) {
            for (const one of list || []) {
                if (one?.address) {
                    own.add(one.address);
                }
            }
        }
        const multihost = !!config.multihostService?.enabled;
        for (const kind of ['objects', 'states'] as const) {
            const db = config[kind];
            if (!db) {
                continue;
            }
            const addresses = (Array.isArray(db.host) ? db.host : [db.host ?? '']).map(String);
            const port = Array.isArray(db.port) ? db.port.join(', ') : String(db.port ?? '');
            let severity: Severity | null = null;
            if (db.type === 'jsonl' || db.type === 'file') {
                const address = addresses[0];
                if (!isLoopback(address) && (isAnyAddress(address) || own.has(address))) {
                    severity = multihost ? 'warning' : 'error';
                }
            } else if (db.type === 'redis' && !db.options?.auth_pass && addresses.some(one => !isLoopback(one))) {
                severity = 'warning';
            }
            if (severity) {
                findings.push({
                    id: `databaseOpen/${hostId}/${kind}`,
                    check: 'databaseOpen',
                    lens: 'security',
                    severity,
                    subject: hostId,
                    value: `${kind}|${db.type}|${port}`,
                    link: '#tab-hosts',
                });
            }
        }
    }
    return findings;
}

/** The password that every installation of ioBroker starts with */
const DEFAULT_PASSWORD = 'iobroker';

/**
 * The user admin still has the default password of the installation
 *
 * @param objects all objects
 * @param isDefault whether js-controller accepted the default password for `admin`
 */
export function checkDefaultPassword(objects: Objects, isDefault: boolean): Finding[] {
    const admin = objects['system.user.admin'];
    if (!isDefault || admin?.type !== 'user' || admin.common?.enabled === false) {
        return [];
    }
    return [
        {
            id: 'defaultPassword/system.user.admin',
            check: 'defaultPassword',
            lens: 'security',
            severity: 'error',
            subject: 'system.user.admin',
            link: '#tab-users',
        },
    ];
}

/** Everything that only needs the objects and the usages */
export function auditObjects(
    objects: Objects,
    usages: UsageSources | null,
    now: number,
    states: Record<string, ioBroker.State | null | undefined> = {},
): Finding[] {
    return [
        ...checkInstances(objects, states),
        ...checkReferences(objects),
        ...checkUsages(objects, usages),
        ...checkLeftovers(objects),
        ...checkStructure(objects),
        ...checkEmptyEnums(objects),
        ...checkHosts(objects, now),
        ...checkCertificates(objects, now),
    ];
}

/** The result of a deep check */
export interface Audit {
    findings: Finding[];
    /** When the check finished */
    checkedAt: number;
    /** Why the scripts and views could not be asked, if so */
    usagesError?: string;
    /** The names of the subjects that are objects, e.g. of the devices and enums, for the messages */
    names: Record<string, ioBroker.StringOrTranslated>;
    /** The icons of the devices that are reported, as the object browser shows them (see `objectIcon`) */
    icons?: Record<string, string>;
    /**
     * The checks that were switched off, so their data was not read: switched on again, they need a new check. Also
     * the adapters whose findings are switched off, `adapter:<name>`
     */
    skipped: string[];
    /** Taken from the report before a restart of admin: without the IDs, the repairs and what was not reported */
    restored?: boolean;
    /** The instances that report their own findings, and what they answered */
    adapters?: AdapterHealthSource[];
    /** Since when the radio signal of each device is weak: the next check reports those that stay weak */
    weakSignals?: Record<string, number>;
    /** The levels of the batteries with their forecasts, not set if they are switched off */
    batteries?: BatteryState[];
}

/** A battery with its forecast */
export interface BatteryState extends BatteryNow {
    forecast: BatteryForecast;
}

/** Where the deep check reads the system from */
export interface AuditSource {
    /** All objects */
    getObjects(): Promise<Objects>;
    /** The states with these IDs, missing ones may be left out */
    getStates(ids: string[]): Promise<Record<string, ioBroker.State | null | undefined>>;
    /** The IDs of all states, without their values, not asked if not set */
    getStateIds?(): Promise<string[]>;
    /** What the scripts, views, ... use (see `collectStateUsages`) */
    getUsages(): Promise<UsageSources>;
    /** What the adapters report about themselves (see `collectAdapterHealth`), not asked if not set */
    getAdapterHealth?(off: string[]): Promise<AdapterHealth>;
    /** The settings of the databases of a running host (`readBaseSettings`), null if it does not answer */
    getBaseSettings?(host: string): Promise<BaseSettings | null>;
    /** The names of the adapters installed on a running host (`getInstalled`), null if it does not answer */
    getInstalled?(host: string): Promise<string[] | null>;
    /** Whether a file of an adapter exists, e.g. `tab.html` in `hue.admin`; the menu entries are not checked if not set */
    fileExists?(storage: string, file: string): Promise<boolean>;
    /** Whether the user admin can log in with this password */
    checkPassword?(user: string, password: string): Promise<boolean>;
    /** Keeps the levels and tells when the batteries will be almost empty, by `BatteryNow.id`; no forecast if not set */
    getForecasts?(batteries: BatteryNow[], now: number): Promise<Record<string, BatteryForecast>>;
}

/** The findings about devices: they show the icon of the device */
export const DEVICE_CHECKS: CheckId[] = [
    'lowBattery',
    'batterySoon',
    'unreachable',
    'silent',
    'unconfirmed',
    'weakSignal',
];

/** A bigger icon (a data URL) is not sent to the browser */
const MAX_ICON_LENGTH = 32_768;

/**
 * The icon of an object, as the object browser shows it: a data URL or a URL as it is, a file of the adapter as
 * `adapter/<name>/<file>` (below admin). Without an icon of its own, the icon of the channel or device above it.
 *
 * @param objects all objects
 * @param id the ID of the object, e.g. `shelly.0.ble.38:39:8f:73:8c:8b`
 */
export function objectIcon(objects: Objects, id: string): string | null {
    const parts = id.split('.');
    // not the instance itself (`shelly.0`)
    for (let i = parts.length; i > 2; i--) {
        const icon: unknown = objects[parts.slice(0, i).join('.')]?.common?.icon;
        // one or two characters are an emoji, not a picture
        if (typeof icon !== 'string' || icon.length <= 2 || icon.length > MAX_ICON_LENGTH) {
            continue;
        }
        if (/^(data:image\/|https?:\/\/)/.test(icon)) {
            return icon;
        }
        return `adapter/${parts[0]}/${icon.replace(/^\/+/, '')}`;
    }
    return null;
}

/** The own icon of a category, e.g. a room. The icon of a file would belong to no adapter, so only a picture or a URL */
function enumIcon(objects: Objects, id: string): string | null {
    const icon: unknown = objects[id]?.common?.icon;
    return typeof icon === 'string' && icon.length <= MAX_ICON_LENGTH && /^(data:image\/|https?:\/\/)/.test(icon)
        ? icon
        : null;
}

/** Checks that need data of their own: switched off, it is not read */
export const COSTLY_CHECKS = [
    'missingUsage',
    'wrongUsageType',
    'lowBattery',
    'batterySoon',
    'unreachable',
    'silent',
    'unconfirmed',
    'weakSignal',
    'unusedState',
    'bigValue',
    'plainSecret',
    'databaseOpen',
    'defaultPassword',
    'adapterNoInstance',
    'stateNoObject',
];

/**
 * The deep check: all objects, the usages that the instances report and the states of batteries and backups. What
 * the checks in `off` would need is not read; their other findings are left to the caller.
 *
 * @param source where the system is read from
 * @param off the checks that are switched off
 * @param now the clock, for the age of the reports and backups
 * @param weakSince since when the radio signal of each device is weak, from the check before (`Audit.weakSignals`)
 * @param limits when a battery is reported
 */
export async function runAudit(
    source: AuditSource,
    off: string[],
    now: () => number = Date.now,
    weakSince: Record<string, number> = {},
    limits: BatteryLimits = DEFAULT_BATTERY,
): Promise<Audit> {
    const withoutObject = !!source.getStateIds && !off.includes('stateNoObject');
    // IDs that cannot be read skip only this check, also when `getStateIds` throws at once
    const readStateIds = async (): Promise<string[]> => {
        try {
            return withoutObject ? await source.getStateIds!() : [];
        } catch {
            return [];
        }
    };
    const [objects, allStateIds] = await Promise.all([source.getObjects(), readStateIds()]);
    // only for these the values are read, for `ts` and `from`
    const orphanStateIds = stateWithoutObjectIds(objects, allStateIds);
    const devices = DEVICE_CHECKS.some(check => !off.includes(check));
    const hosts = Object.keys(objects).filter(id => objects[id]?.type === 'host');
    const databases = !!source.getBaseSettings && !off.includes('databaseOpen');
    const adapterPackages = !!source.getInstalled && !off.includes('adapterNoInstance');
    const userStates = ['unusedState', 'bigValue', 'plainSecret'].some(check => !off.includes(check));
    const stateIds = [
        ...(devices
            ? deviceStateIds(
                  objects,
                  !off.includes('silent'),
                  !off.includes('unconfirmed'),
                  !off.includes('weakSignal'),
              )
            : []),
        ...backupStateIds(objects),
        ...usedResourceStateIds(objects),
        ...(databases || adapterPackages ? hosts.map(id => `${id}.alive`) : []),
        ...(userStates ? userStateIds(objects) : []),
        ...orphanStateIds,
    ];
    let usagesError: string | undefined;
    const [usages, states, adapters, isDefaultPassword] = await Promise.all([
        off.includes('missingUsage') && off.includes('wrongUsageType') && off.includes('unusedState')
            ? null
            : source.getUsages().catch((error: unknown): null => {
                  usagesError = error instanceof Error ? error.message : String(error);
                  return null;
              }),
        source.getStates(stateIds),
        source.getAdapterHealth
            ? source.getAdapterHealth(off).catch((): AdapterHealth => ({ findings: [], sources: [] }))
            : null,
        source.checkPassword && !off.includes('defaultPassword')
            ? source.checkPassword('admin', DEFAULT_PASSWORD).catch(() => false)
            : false,
    ]);
    // a host that does not run is reported by the live check; only the running ones are asked
    const aliveHosts = hosts.filter(id => states[`${id}.alive`]?.val);
    const baseSettings: Record<string, BaseSettings | null> = {};
    const installed: InstalledAdapters = {};
    await Promise.all([
        ...(databases ? aliveHosts : []).map(async id => {
            baseSettings[id] = await source.getBaseSettings!(id.replace(/^system\.host\./, '')).catch(() => null);
        }),
        ...(adapterPackages ? aliveHosts : []).map(async id => {
            installed[id] = await source.getInstalled!(id.replace(/^system\.host\./, '')).catch(() => null);
        }),
    ]);
    const checkedAt = now();
    // a signal that is weak now counts from the check where it was weak first; one that is fine again starts over
    const weakNow: Record<string, number> = {};
    if (!off.includes('weakSignal')) {
        for (const device of weakSignals(objects, states, checkedAt).keys()) {
            weakNow[device] = weakSince[device] ?? checkedAt;
        }
    }
    let batteries: BatteryState[] | undefined;
    if (source.getForecasts && !off.includes('batterySoon')) {
        const levels = batteryLevels(objects, states);
        // without the diary there are no forecasts, the other checks do not need it
        const forecasts = await source.getForecasts(levels, checkedAt).catch(() => null);
        batteries = levels.map(battery => ({
            ...battery,
            forecast: forecasts?.[battery.id] || { result: 'collecting', days: 0 },
        }));
    }
    const deviceFindings = checkDevices(objects, states, checkedAt, weakNow, limits.level);
    const lowBatteries = new Set(
        deviceFindings.filter(finding => finding.check === 'lowBattery').map(finding => finding.subject),
    );
    const findings = [
        ...auditObjects(
            objects,
            off.includes('missingUsage') && off.includes('wrongUsageType') ? null : usages,
            checkedAt,
            states,
        ).filter(
            finding =>
                !(
                    (finding.check === 'missingUsage' || finding.check === 'wrongUsageType') &&
                    off.includes(finding.check)
                ),
        ),
        ...deviceFindings,
        // a battery that is almost empty is reported as such
        ...checkBatteryForecasts(
            (batteries || []).filter(battery => !lowBatteries.has(battery.device)),
            Object.fromEntries((batteries || []).map(battery => [battery.id, battery.forecast])),
            checkedAt,
            limits,
        ),
        ...checkBackup(objects, states, checkedAt),
        ...checkDatabases(objects, baseSettings),
        ...checkInstalledAdapters(objects, installed),
        ...(source.fileExists && !off.includes('obsoleteTab')
            ? await checkObsoleteTabs(objects, (storage, file) => source.fileExists!(storage, file))
            : []),
        ...checkStatesWithoutObject(objects, orphanStateIds, states, checkedAt, usages),
        ...checkDefaultPassword(objects, isDefaultPassword),
        ...(userStates ? checkUserStates(objects, states, off.includes('unusedState') ? null : usages, checkedAt) : []),
        ...(adapters?.findings || []),
    ];
    const names: Record<string, ioBroker.StringOrTranslated> = {};
    const icons: Record<string, string> = {};
    for (const finding of findings) {
        const name = objects[finding.subject]?.common?.name;
        if (name) {
            names[finding.subject] = name;
        }
        const icon = DEVICE_CHECKS.includes(finding.check)
            ? objectIcon(objects, finding.subject)
            : finding.subject.startsWith('enum.')
              ? enumIcon(objects, finding.subject)
              : null;
        if (icon) {
            icons[finding.subject] = icon;
        }
    }
    for (const { device } of batteries || []) {
        const name = objects[device]?.common?.name;
        if (name) {
            names[device] = name;
        }
        const icon = objectIcon(objects, device);
        if (icon) {
            icons[device] = icon;
        }
    }
    return {
        // the caller leaves out the findings of the checks that are switched off
        findings,
        checkedAt,
        usagesError,
        names,
        icons,
        skipped: [
            ...COSTLY_CHECKS.filter(check => off.includes(check)),
            // switched on again, the adapter has to be asked
            ...new Set((adapters?.sources || []).filter(item => item.skipped).map(item => `adapter:${item.adapter}`)),
        ],
        adapters: adapters?.sources,
        weakSignals: weakNow,
        batteries,
    };
}

/** What a finding costs, by severity: many findings of one kind cost at most three times as much as one */
const WEIGHT: Record<Severity, number> = { error: 8, warning: 3, info: 1 };

export interface Score {
    /** 0 - 100 */
    total: number;
    /** 0 - 100 per area */
    lenses: Record<Lens, number>;
}

/** Errors keep the score below 80, warnings below 95, an offline host below 20 */
export function score(findings: { check: string; lens: Lens; severity: Severity }[], offline = false): Score {
    const groups = new Map<string, { lens: Lens; weight: number; count: number }>();
    for (const finding of findings) {
        const key = `${finding.lens}/${finding.check}`;
        const group = groups.get(key);
        const weight = WEIGHT[finding.severity];
        if (group) {
            group.count++;
            group.weight = Math.max(group.weight, weight);
        } else {
            groups.set(key, { lens: finding.lens, weight, count: 1 });
        }
    }
    const cost = (lens?: Lens): number =>
        [...groups.values()]
            .filter(group => !lens || group.lens === lens)
            .reduce((sum, group) => sum + group.weight * Math.min(3, 1 + Math.log2(group.count)), 0);
    const cap = (value: number, list: typeof findings): number => {
        let result = Math.max(0, Math.round(100 - value));
        if (list.some(finding => finding.severity === 'error')) {
            result = Math.min(result, 79);
        } else if (list.some(finding => finding.severity === 'warning')) {
            result = Math.min(result, 94);
        } else if (list.length) {
            result = Math.min(result, 99);
        }
        return result;
    };
    const lenses = Object.fromEntries(
        LENSES.map(lens => [
            lens,
            cap(
                cost(lens) * 2,
                findings.filter(finding => finding.lens === lens),
            ),
        ]),
    ) as Record<Lens, number>;
    let total = cap(cost(), findings);
    if (offline) {
        total = Math.min(total, 20);
        lenses.running = Math.min(lenses.running, 20);
    }
    return { total, lenses };
}
