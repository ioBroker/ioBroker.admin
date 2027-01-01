/**
 * Where states and objects are used: in scripts, views, scenes, ... ("used in" of the objects tab).
 *
 * Every running instance with `common.supportedMessages.stateUsages` is asked with the message `getStateUsages`:
 * only the adapter knows how it stores its configuration. An instance with `common.stateUsagesCollector` is asked
 * through the js-controller of its host instead, when it does not run (or has no process at all, like flow): the
 * host starts that file of the adapter, which reads the configuration. What the objects themselves tell - aliases,
 * enums and the custom settings of history, sql, ... - admin adds here.
 */
import * as semver from 'semver';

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
    /** The object types explicitly accepted by the source at this usage, if known. */
    expectedTypes?: ioBroker.ObjectType[];
    /** The place, from coarse to fine, in the requested language */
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

/** The answer of `admin:getStateUsages`: by source - an instance like `javascript.0`, or {@link SYSTEM_SOURCE} */
export interface CollectedStateUsages {
    sources: Record<string, StateUsagesSource>;
    /** The instances that support `getStateUsages`, running or not */
    asked: string[];
    /** The instances whose installed version cannot tell its usages yet, but a newer one can */
    outdated: OutdatedInstance[];
}

/** An instance that must be updated to tell its usages */
export interface OutdatedInstance {
    /** E.g. `scenes.0` */
    instance: string;
    /** The first version that tells them */
    version: string;
}

/**
 * The first version of each adapter that tells its usages. The repository knows this only for the version that it
 * offers, and the stable one may still be too old. Whether an instance is too old is told by its missing flag, not by
 * its version: a later release of an older branch (javascript 10.4.11) has none.
 */
const FIRST_VERSIONS: Record<string, string | undefined> = {
    alarm: '5.3.0',
    aura: '1.22.1',
    echarts: '6.6.2',
    flow: '0.3.4',
    'grohe-smarthome': '0.10.0',
    iot: '7.1.12',
    javascript: '10.7.4',
    lovelace: '7.6.0',
    'luxtronik2-controller': '2.10.0',
    matter: '1.4.1',
    nmea: '3.4.0',
    'node-red': '7.1.2',
    'nspanel-lovelace-ui': '2.10.1',
    scenes: '5.6.1',
    scheduler: '2.3.1',
    'schlueter-thermostat': '0.12.0',
    smartcontrol: '2.2.4',
    'solectrus-influxdb': '2.4.0',
    text2command: '5.0.4',
    'vis-2': '2.20.18',
};

/** The source of the aliases and enums, which belong to no instance */
export const SYSTEM_SOURCE = 'system';

/** How long an instance has to answer */
export const STATE_USAGES_TIMEOUT_MS = 10_000;

/** How long a host has to answer for an instance: it starts the collector of the adapter first, at most two at a time */
export const STATE_USAGES_HOST_TIMEOUT_MS = 25_000;

/** How long a host has to answer whether it supports a feature */
const FEATURE_CHECK_TIMEOUT_MS = 5_000;

/** The feature of the js-controller that runs `common.stateUsagesCollector` (host command `getStateUsages`) */
export const STATE_USAGES_FEATURE = 'CONTROLLER_STATE_USAGES';

const ACCESS: StateUsageAccess[] = ['read', 'write', 'trigger'];
const OBJECT_TYPES: ioBroker.ObjectType[] = [
    'state',
    'channel',
    'device',
    'folder',
    'enum',
    'adapter',
    'config',
    'group',
    'host',
    'instance',
    'meta',
    'script',
    'user',
    'chart',
    'schedule',
    'design',
];

/** The objects admin reads the usages of the system from */
export interface SystemObjects {
    /** States below `alias.` */
    aliases: ioBroker.StateObject[];
    /** All enums, the categories (`enum.rooms`) included */
    enums: ioBroker.EnumObject[];
    /** `common.custom` of every state that has it, by ID */
    customs: Record<string, Record<string, any>>;
}

/**
 * The text of a name in the language, `en` or the first one as fallback
 *
 * @param name name of an object
 * @param lang wanted language
 */
function getText(name: ioBroker.StringOrTranslated | undefined, lang: ioBroker.Languages): string {
    if (!name) {
        return '';
    }
    if (typeof name === 'string') {
        return name;
    }
    return name[lang] || name.en || Object.values(name).find(text => typeof text === 'string') || '';
}

/**
 * The usages that the objects tell: aliases (`system`), enums (`system`) and custom settings (the instance of the
 * setting, e.g. `history.0`).
 *
 * @param objects aliases, enums and custom settings
 * @param ids only the usages of these IDs, all if not set
 * @param lang language of the texts
 * @param translate translates a text of admin into the language
 */
export function getSystemUsages(
    objects: SystemObjects,
    ids: string[] | undefined,
    lang: ioBroker.Languages,
    translate: (text: string) => string,
): Record<string, StateUsage[]> {
    const wanted = ids ? new Set(ids) : null;
    const isWanted = (id: string): boolean => !!id && (!wanted || wanted.has(id));
    const result: Record<string, StateUsage[]> = {};
    const add = (source: string, usage: StateUsage): void => {
        result[source] ||= [];
        result[source].push(usage);
    };

    for (const alias of objects.aliases) {
        const target = alias.common?.alias?.id;
        if (!target) {
            continue;
        }
        const name = getText(alias.common.name, lang);
        const where = [translate('Alias'), name && name !== alias._id ? `${name} (${alias._id})` : alias._id];
        const targets: { id: string; access: StateUsageAccess[] }[] =
            typeof target === 'string'
                ? [{ id: target, access: ['read', 'write'] }]
                : target.read === target.write
                  ? [{ id: target.read, access: ['read', 'write'] }]
                  : [
                        { id: target.read, access: ['read'] },
                        { id: target.write, access: ['write'] },
                    ];
        for (const { id, access } of targets) {
            if (typeof id === 'string' && isWanted(id)) {
                add(SYSTEM_SOURCE, { id, access, expectedTypes: ['state'], where, objectId: alias._id });
            }
        }
    }

    const enumNames: Record<string, string> = {};
    for (const enumObj of objects.enums) {
        enumNames[enumObj._id] = getText(enumObj.common?.name, lang) || enumObj._id.split('.').pop() || enumObj._id;
    }
    for (const enumObj of objects.enums) {
        const members = enumObj.common?.members;
        if (!Array.isArray(members)) {
            continue;
        }
        // enum.rooms.kitchen belongs to the category enum.rooms
        const category = enumObj._id.split('.').slice(0, 2).join('.');
        const where = [enumNames[category] || category, enumNames[enumObj._id]];
        for (const id of members) {
            if (typeof id === 'string' && isWanted(id)) {
                add(SYSTEM_SOURCE, { id, where, objectId: enumObj._id });
            }
        }
    }

    for (const [id, custom] of Object.entries(objects.customs)) {
        if (!isWanted(id) || !custom || typeof custom !== 'object') {
            continue;
        }
        for (const [instance, settings] of Object.entries(custom)) {
            if (!settings || typeof settings !== 'object') {
                continue;
            }
            add(instance, {
                id,
                access: ['read'],
                where: [translate('Custom settings')],
                objectId: id,
                link: `#tab-objects/customs/${encodeURIComponent(id)}`,
                active: settings.enabled !== false,
            });
        }
    }

    return result;
}

/**
 * Check the answer of an instance and keep only what has the documented form
 *
 * @param answer the answer of `getStateUsages`
 */
export function normalizeStateUsagesAnswer(answer: unknown): StateUsagesSource {
    if (!answer || typeof answer !== 'object') {
        return { usages: [], error: 'No valid answer' };
    }
    const { usages, error } = answer as { usages?: unknown; error?: unknown };
    const result: StateUsagesSource = { usages: [] };
    if (error) {
        result.error = typeof error === 'string' ? error : JSON.stringify(error);
    }
    if (!Array.isArray(usages)) {
        result.error ||= 'No valid answer';
        return result;
    }
    for (const item of usages) {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) {
            continue;
        }
        const usage: StateUsage = {
            id: item.id,
            where: Array.isArray(item.where) ? item.where.filter((text: unknown) => typeof text === 'string') : [],
        };
        if (item.pattern === true) {
            usage.pattern = true;
        }
        if (Array.isArray(item.access)) {
            const access = item.access.filter((a: unknown): a is StateUsageAccess =>
                ACCESS.includes(a as StateUsageAccess),
            );
            if (access.length) {
                usage.access = access;
            }
        }
        // An unknown/invalid alternative means the complete contract is unknown: do not narrow it.
        if (
            Array.isArray(item.expectedTypes) &&
            item.expectedTypes.length &&
            item.expectedTypes.every((type: unknown) => OBJECT_TYPES.includes(type as ioBroker.ObjectType))
        ) {
            usage.expectedTypes = [...new Set<ioBroker.ObjectType>(item.expectedTypes)];
        }
        if (typeof item.objectId === 'string' && item.objectId) {
            usage.objectId = item.objectId;
        }
        if (typeof item.link === 'string' && item.link) {
            usage.link = item.link;
        }
        if (item.active === false) {
            usage.active = false;
        }
        if (item.runtime === true) {
            usage.runtime = true;
        }
        result.usages.push(usage);
    }
    return result;
}

/**
 * Ask one instance for its usages
 *
 * @param adapter this admin instance
 * @param instance e.g. `javascript.0`
 * @param request IDs and language
 * @param request.ids only the usages of these IDs, all if not set
 * @param request.lang language of the texts
 * @param user the user on whose behalf it is asked
 */
function askInstance(
    adapter: ioBroker.Adapter,
    instance: string,
    request: { ids?: string[]; lang: ioBroker.Languages },
    user: string | undefined,
): Promise<StateUsagesSource> {
    return new Promise(resolve => {
        const timer = setTimeout(() => resolve({ usages: [], timeout: true }), STATE_USAGES_TIMEOUT_MS);
        try {
            adapter.sendTo(
                instance,
                'getStateUsages',
                request,
                (answer: unknown) => {
                    clearTimeout(timer);
                    resolve(normalizeStateUsagesAnswer(answer));
                },
                user ? { user: user as ioBroker.ObjectIDs.User } : undefined,
            );
        } catch (error) {
            clearTimeout(timer);
            resolve({ usages: [], error: (error as Error).message });
        }
    });
}

/**
 * Send a command to a host and wait for its answer, `null` after the timeout: a host that does not know a command
 * never answers
 *
 * @param adapter this admin instance
 * @param host name of the host without `system.host.`
 * @param command the host command
 * @param message its message
 * @param timeout how long to wait
 */
function requestHost(
    adapter: ioBroker.Adapter,
    host: string,
    command: string,
    message: unknown,
    timeout: number,
): Promise<unknown> {
    return new Promise(resolve => {
        const timer = setTimeout(() => resolve(null), timeout);
        try {
            adapter.sendToHost(`system.host.${host}`, command, message, (answer: unknown) => {
                clearTimeout(timer);
                resolve(answer);
            });
        } catch {
            clearTimeout(timer);
            resolve(null);
        }
    });
}

/**
 * True if the host runs and its js-controller can run the collectors (`getStateUsages`)
 *
 * @param adapter this admin instance
 * @param host name of the host without `system.host.`
 */
async function hostRunsCollectors(adapter: ioBroker.Adapter, host: string): Promise<boolean> {
    const [obj, alive] = await Promise.all([
        adapter.getForeignObjectAsync(`system.host.${host}`),
        adapter.getForeignStateAsync(`system.host.${host}.alive`),
    ]);
    if (obj?.type !== 'host' || !alive?.val) {
        return false;
    }
    // only a js-controller from 7.2.0 on answers `checkFeatureSupported`
    const version = semver.coerce((obj.common as { installedVersion?: string }).installedVersion);
    if (!version || semver.lt(version, '7.2.0')) {
        return false;
    }
    const answer = (await requestHost(
        adapter,
        host,
        'checkFeatureSupported',
        STATE_USAGES_FEATURE,
        FEATURE_CHECK_TIMEOUT_MS,
    )) as { result?: boolean } | null;
    return answer?.result === true;
}

/**
 * Ask the js-controller of a host for the usages of an instance: it runs the collector of the adapter
 *
 * @param adapter this admin instance
 * @param host name of the host of the instance
 * @param instance e.g. `flow.0`
 * @param request IDs and language
 * @param request.ids only the usages of these IDs, all if not set
 * @param request.lang language of the texts
 */
async function askHost(
    adapter: ioBroker.Adapter,
    host: string,
    instance: string,
    request: { ids?: string[]; lang: ioBroker.Languages },
): Promise<StateUsagesSource> {
    const answer = await requestHost(
        adapter,
        host,
        'getStateUsages',
        { ...request, instance },
        STATE_USAGES_HOST_TIMEOUT_MS,
    );
    return answer === null ? { usages: [], timeout: true } : normalizeStateUsagesAnswer(answer);
}

/**
 * Read the aliases, enums and custom settings
 *
 * @param adapter this admin instance
 */
async function readSystemObjects(adapter: ioBroker.Adapter): Promise<SystemObjects> {
    const [aliases, enums, customs] = await Promise.all([
        adapter.getObjectViewAsync('system', 'state', { startkey: 'alias.', endkey: 'alias.\u9999' }),
        adapter.getObjectViewAsync('system', 'enum', { startkey: 'enum.', endkey: 'enum.\u9999' }),
        adapter.getObjectViewAsync('system', 'custom', {}),
    ]);
    const result: SystemObjects = { aliases: [], enums: [], customs: {} };
    aliases?.rows.forEach(row => row.value && result.aliases.push(row.value));
    enums?.rows.forEach(row => row.value && result.enums.push(row.value));
    customs?.rows.forEach(row => {
        if (row.value) {
            result.customs[row.id] = row.value;
        }
    });
    return result;
}

/**
 * Collect the usages from all instances that support `getStateUsages` (themselves, or through the collector that
 * their host runs) and from the objects
 *
 * @param adapter this admin instance
 * @param request what to collect
 * @param request.ids only the usages of these IDs, all if not set
 * @param request.lang language of the texts
 * @param request.user the user on whose behalf the instances are asked
 * @param translate translates a text of admin into the language
 */
export async function collectStateUsages(
    adapter: ioBroker.Adapter,
    request: { ids?: string[]; lang: ioBroker.Languages; user?: string },
    translate: (text: string) => string,
): Promise<CollectedStateUsages> {
    const instances = await adapter.getObjectViewAsync('system', 'instance', {
        startkey: 'system.adapter.',
        endkey: 'system.adapter.\u9999',
    });
    const supporting: { instance: string; answers: boolean; host?: string }[] = [];
    const outdated: OutdatedInstance[] = [];
    for (const row of instances?.rows || []) {
        // `stateUsages` and `stateUsagesCollector` are in the types of newer js-controllers only
        const common = row.value?.common as
            | { supportedMessages?: { stateUsages?: boolean }; stateUsagesCollector?: unknown; host?: string }
            | undefined;
        const answers = common?.supportedMessages?.stateUsages === true;
        const collector = typeof common?.stateUsagesCollector === 'string' && !!common.stateUsagesCollector;
        const instance = row.id.replace(/^system\.adapter\./, '');
        const version = FIRST_VERSIONS[instance.replace(/\.\d+$/, '')];
        if (answers || collector) {
            supporting.push({
                instance,
                answers,
                host: collector && typeof common?.host === 'string' ? common.host : undefined,
            });
        } else if (version) {
            outdated.push({ instance, version });
        }
    }

    // every host is asked only once whether it can run the collectors
    const hostChecks = new Map<string, Promise<boolean>>();
    const canRunCollector = (host: string): Promise<boolean> => {
        let check = hostChecks.get(host);
        if (!check) {
            check = hostRunsCollectors(adapter, host).catch(() => false);
            hostChecks.set(host, check);
        }
        return check;
    };

    const message = request.ids ? { ids: request.ids, lang: request.lang } : { lang: request.lang };
    const [answers, systemObjects] = await Promise.all([
        Promise.all(
            supporting.map(async ({ instance, answers, host }): Promise<[string, StateUsagesSource]> => {
                if (answers) {
                    const alive = await adapter.getForeignStateAsync(`system.adapter.${instance}.alive`);
                    if (alive?.val) {
                        return [instance, await askInstance(adapter, instance, message, request.user)];
                    }
                }
                if (host && (await canRunCollector(host))) {
                    return [instance, await askHost(adapter, host, instance, message)];
                }
                return [instance, { usages: [], notRunning: true }];
            }),
        ),
        readSystemObjects(adapter),
    ]);

    const sources: Record<string, StateUsagesSource> = Object.fromEntries(answers);
    const systemUsages = getSystemUsages(systemObjects, request.ids, request.lang, translate);
    for (const [source, usages] of Object.entries(systemUsages)) {
        if (sources[source]) {
            sources[source].usages.push(...usages);
        } else {
            sources[source] = { usages };
        }
    }
    return { sources, asked: supporting.map(item => item.instance), outdated };
}

/**
 * True if the user is a member of the administrators
 *
 * @param adapter this admin instance
 * @param user ID of the user, `system.user.admin`
 */
export async function isAdministrator(adapter: ioBroker.Adapter, user: string): Promise<boolean> {
    const group = await adapter.getForeignObjectAsync('system.group.administrator');
    return !!group?.common?.members?.includes(user as ioBroker.ObjectIDs.User);
}
