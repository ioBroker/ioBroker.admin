/**
 * A redundant pair: two hosts with the same system, and one of them (the slave) takes over if the other one fails
 *
 * js-controller shows its state in `system.host.<host>.redundancy.*` while the host belongs to a pair. What an instance
 * does on the slave is stored in `common.redundancy` of the instance.
 */

/** What an instance does while its host is the slave */
export type RedundancyMode = 'cold' | 'warm' | 'hot' | 'none';

/** All modes in the order to show them */
export const REDUNDANCY_MODES: RedundancyMode[] = ['cold', 'warm', 'hot', 'none'];

/** The only problem that is not about one of the hosts: their clocks differ. The others have the name of what does not work */
export const CLOCK_PROBLEM = 'clock';

/** `common.redundancy` of an instance */
export interface InstanceRedundancy {
    /** What the adapter can do besides `cold` and `none`, set by its developer */
    supportedModes?: RedundancyMode[];
    /** Settings that can be different on both hosts, set by the developer of the adapter */
    hostSpecific?: string[];
    /** What the user has chosen, `cold` if absent */
    mode?: RedundancyMode;
    /** With the mode `none`: address of the host the instance runs on. It runs on the master if absent */
    host?: string;
    /** Settings that replace the ones in `native`, per address of the host */
    hosts?: Record<string, Record<string, unknown>>;
}

/** The part of an instance the functions here need */
export interface RedundantInstance {
    common: { mode?: string; platform?: string };
    native?: Record<string, unknown>;
    /** Attributes of `native` that are stored encrypted, e.g. a password */
    encryptedNative?: string[];
}

/** State of the pair */
export interface PairState {
    /** Address of the master */
    master: string;
    /** Address of the slave */
    slave: string;
    /** Address the devices use, it is always on the master */
    sharedAddress: string;
    /** The slave can take over */
    synchronized: boolean;
    /** The slave answers */
    partner: boolean;
    /** The slave answers in the main network */
    mainNetwork: boolean;
    /** The slave answers on the direct line, null if there is none */
    directLine: boolean | null;
    /** The master sees the router */
    router: boolean;
    /** The slave sees the router. Older versions of js-controller do not say it */
    partnerRouter: boolean;
    /** Number of changes the slave does not have yet, null if it needs a whole copy or is not connected */
    behind: number | null;
    /** What the slave is copying: `objects`, `states`, `files`, `folders`, `adapters` or empty */
    copying: string;
    /** How much of it is copied in percent, null if it is not known */
    progress: number | null;
    /** Serial ports and sticks per address of the host */
    devices: Record<string, string[]>;
    /** What does not work on the slave or because of it, per ID of the instance or name of the adapter */
    problems: Record<string, string>;
}

/** Values of the states below `system.host.<host>.redundancy` */
export type PairValues = Record<string, ioBroker.StateValue | undefined>;

/** How urgent it is to repair the pair */
export type PairSeverity = 'success' | 'info' | 'warning' | 'error';

/** Value of a setting that can be changed here */
type SettingValue = string | number | undefined;

/** An object from the JSON of a state */
function parseObject<T>(val: unknown): Record<string, T> {
    try {
        const parsed: unknown = JSON.parse(String(val));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, T>) : {};
    } catch {
        return {};
    }
}

/**
 * Read the state of the pair
 *
 * @param values values of the states below `system.host.<host>.redundancy`
 * @returns null if the host does not belong to a pair
 */
export function parsePair(values: PairValues): PairState | null {
    const { master, slave, sharedAddress } = values;
    if (!master || typeof master !== 'string' || !slave || typeof slave !== 'string') {
        return null;
    }
    return {
        master,
        slave,
        sharedAddress: typeof sharedAddress === 'string' ? sharedAddress : '',
        synchronized: values.synchronized === true,
        partner: values.partner === true,
        mainNetwork: values.mainNetwork === true,
        directLine: typeof values.directLine === 'boolean' ? values.directLine : null,
        router: values.router === true,
        partnerRouter: values.partnerRouter !== false,
        behind: typeof values.behind === 'number' ? values.behind : null,
        copying: typeof values.copying === 'string' ? values.copying : '',
        progress: typeof values.progress === 'number' ? values.progress : null,
        devices: parseObject<string[]>(values.devices),
        problems: parseObject<string>(values.problems),
    };
}

/** The part of the connection `watchPair` needs */
export interface PairSocket {
    subscribeState(id: string, cb: ioBroker.StateChangeHandler): Promise<void>;
    unsubscribeState(id: string, cb: ioBroker.StateChangeHandler): void;
    getForeignStates(pattern: string): Promise<Record<string, ioBroker.State | null | undefined>>;
    registerConnectionHandler(handler: (connected: boolean) => void): void;
    unregisterConnectionHandler(handler: (connected: boolean) => void): void;
}

/**
 * Get the states of the pair and all their changes
 *
 * @param socket the connection
 * @param hostId ID of the host
 * @param onChange called with all values after every change, and once without any if there are none
 * @returns ends it
 */
export function watchPair(socket: PairSocket, hostId: string, onChange: (values: PairValues) => void): () => void {
    const prefix = `${hostId}.redundancy.`;
    let values: PairValues = {};
    const onState = (id: string, state: ioBroker.State | null | undefined): void => {
        values = { ...values, [id.substring(prefix.length)]: state?.val };
        onChange(values);
    };
    const read = (): Promise<void> =>
        socket.getForeignStates(`${prefix}*`).then(states => {
            // what is not there anymore belongs to a pair that has ended. Without any values the host works alone
            const entries = Object.entries(states).map(([id, state]) => [id.substring(prefix.length), state?.val]);
            values = Object.fromEntries(entries);
            onChange(values);
        });
    // If the role moves, the new master writes them before the browser is connected again
    const onConnection = (connected: boolean): void => {
        if (connected) {
            read().catch((e: unknown) => console.warn(`Cannot read the state of the pair: ${String(e)}`));
        }
    };
    socket
        .subscribeState(`${prefix}*`, onState)
        // it gives the states that exist, so nothing comes if there are none
        .then(() => (Object.keys(values).length ? undefined : read()))
        .catch((e: unknown) => console.warn(`Cannot read the state of the pair: ${String(e)}`));
    socket.registerConnectionHandler(onConnection);
    return () => {
        socket.unsubscribeState(`${prefix}*`, onState);
        socket.unregisterConnectionHandler(onConnection);
    };
}

/**
 * Whether the slave has not got a program it needs to take over
 *
 * @param pair the state of the pair
 */
function isProgramMissing(pair: PairState): boolean {
    return Object.keys(pair.problems).some(name => /^(iproute2|iputils-\w+)$/.test(name));
}

/**
 * Whether the slave can become the master if this one gives its role away. Both hosts hear each other then, so it needs
 * neither the router nor the program that looks for the shared address
 *
 * @param pair the state of the pair
 */
export function canMove(pair: PairState): boolean {
    return pair.synchronized || (pair.partner && (!pair.router || !pair.partnerRouter || isProgramMissing(pair)));
}

/**
 * Get the instances that only work on one host of the pair
 *
 * @param instances the instances of the pair
 * @param address address of the host
 * @returns their names, e.g. `zigbee.0`
 */
export function getBoundInstances(instances: ioBroker.InstanceObject[], address: string): string[] {
    return instances
        .filter(instance => instance.common.enabled && getRedundancy(instance).host === address)
        .map(({ _id }) => _id.replace(/^system\.adapter\./, ''));
}

/**
 * Say in one sentence how the pair is
 *
 * @param pair the state of the pair
 * @returns the text to translate, `%s` is the address of the slave
 */
export function getPairSummary(pair: PairState): { severity: PairSeverity; text: string } {
    if (!pair.partner) {
        return { severity: 'error', text: 'The other host %s does not answer. If this one fails, nobody takes over.' };
    }
    if (!pair.synchronized && !pair.router) {
        return {
            severity: 'error',
            text: 'The router does not answer. Without it the other host %s cannot take over.',
        };
    }
    if (!pair.synchronized && !pair.partnerRouter) {
        return { severity: 'error', text: 'The other host %s cannot take over, it does not see the router.' };
    }
    if (!pair.synchronized && isProgramMissing(pair)) {
        return { severity: 'error', text: 'The other host %s cannot take over, a program is missing there.' };
    }
    if (!pair.synchronized) {
        return { severity: 'error', text: 'The other host %s cannot take over yet, it does not have all data.' };
    }
    if ([pair.master, pair.slave, pair.sharedAddress].some(address => address in pair.problems)) {
        // this is most likely the reason for everything else
        return { severity: 'warning', text: 'An address is used twice, so the hosts do not find each other reliably.' };
    }
    if (!pair.mainNetwork) {
        return { severity: 'warning', text: 'The other host %s only answers on the direct line.' };
    }
    if (pair.directLine === false) {
        return { severity: 'warning', text: 'The direct line to the other host %s does not work.' };
    }
    if (Object.keys(pair.problems).some(id => id !== CLOCK_PROBLEM)) {
        return { severity: 'warning', text: 'The other host %s can take over, but not everything works there.' };
    }
    if (CLOCK_PROBLEM in pair.problems) {
        return {
            severity: 'warning',
            text: 'The clocks of both hosts show a different time. If the role moves, the time of all new values jumps.',
        };
    }
    if (pair.copying) {
        return { severity: 'info', text: 'The other host %s can take over, but does not have everything yet.' };
    }
    return { severity: 'success', text: 'The other host %s can take over at any time.' };
}

/**
 * Get the settings for the redundancy of an instance
 *
 * @param instance the instance
 */
export function getRedundancy(instance: RedundantInstance): InstanceRedundancy {
    return (instance.common as { redundancy?: InstanceRedundancy }).redundancy ?? {};
}

/**
 * Get the modes the user can choose. js-controller only gives the role of the host to instances that run all the time
 *
 * @param instance the instance
 */
export function getSelectableModes(instance: RedundantInstance): RedundancyMode[] {
    const { supportedModes = [] } = getRedundancy(instance);
    const isPrepared = instance.common.mode === 'daemon' && instance.common.platform !== 'Python';
    return REDUNDANCY_MODES.filter(
        mode => mode === 'cold' || mode === 'none' || (isPrepared && supportedModes.includes(mode)),
    );
}

/**
 * Get what the instance does on the slave
 *
 * @param instance the instance
 */
export function getMode(instance: RedundantInstance): RedundancyMode {
    const { mode = 'cold' } = getRedundancy(instance);
    return getSelectableModes(instance).includes(mode) ? mode : 'cold';
}

/**
 * Get a setting of an instance. A dot in the name leads into an object: `params.comName`
 *
 * @param instance the instance
 * @param name name of the setting
 */
export function getSetting(instance: RedundantInstance, name: string): unknown {
    const native = instance.native ?? {};
    return name in native
        ? native[name]
        : name
              .split('.')
              .reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], native);
}

/**
 * Get the names of the settings that can be different on both hosts: what the developer says, and every device
 *
 * @param instance the instance
 */
export function getHostSettings(instance: RedundantInstance): string[] {
    const { hostSpecific = [], hosts = {} } = getRedundancy(instance);
    const native = instance.native ?? {};
    const isText = (name: string): boolean => ['string', 'number'].includes(typeof (getSetting(instance, name) ?? ''));
    const names = Object.entries(native).flatMap(([name, value]) =>
        value && typeof value === 'object' && !Array.isArray(value)
            ? Object.keys(value).map(key => `${name}.${key}`)
            : [name],
    );
    const devices = names.filter(name => /^\/dev\/\S+$/.test(String(getSetting(instance, name))));
    const changed = Object.values(hosts).flatMap(settings => Object.keys(settings));
    return [...new Set([...hostSpecific, ...devices, ...changed])].filter(isText);
}

/**
 * Get a setting on one of the hosts
 *
 * @param instance the instance
 * @param address address of the host
 * @param name name of the setting
 */
export function getHostSetting(instance: RedundantInstance, address: string, name: string): string {
    const own = getRedundancy(instance).hosts?.[address];
    return String(((own && name in own ? own[name] : getSetting(instance, name)) as SettingValue) ?? '');
}

/**
 * Whether a setting is stored encrypted, e.g. a password. js-controller decrypts the values of the hosts too
 *
 * @param instance the instance
 * @param name name of the setting
 */
export function isEncrypted(instance: RedundantInstance, name: string): boolean {
    return !!instance.encryptedNative?.includes(name);
}

/**
 * Whether a host has an own value for a setting
 *
 * @param instance the instance
 * @param address address of the host
 * @param name name of the setting
 */
export function hasHostSetting(instance: RedundantInstance, address: string, name: string): boolean {
    return name in (getRedundancy(instance).hosts?.[address] ?? {});
}

/**
 * Change a setting on one of the hosts. The type stays the same, and nothing is stored if it is the same as in the
 * normal settings
 *
 * @param instance the instance
 * @param address address of the host
 * @param name name of the setting
 * @param value the new value, null: the normal one
 * @returns the new `common.redundancy`
 */
export function changeHostSetting(
    instance: RedundantInstance,
    address: string,
    name: string,
    value: string | null,
): InstanceRedundancy {
    const { hosts = {}, ...others } = getRedundancy(instance);
    const normal = getSetting(instance, name) as SettingValue;
    const settings = { ...hosts[address] };
    if (value === null || value === String(normal ?? '')) {
        delete settings[name];
    } else {
        settings[name] = typeof normal === 'number' && value.trim() && !isNaN(Number(value)) ? Number(value) : value;
    }
    const newHosts = { ...hosts, [address]: settings };
    if (!Object.keys(settings).length) {
        delete newHosts[address];
    }
    return Object.keys(newHosts).length ? { ...others, hosts: newHosts } : others;
}

/**
 * Store what an instance does in the pair. js-controller restarts the instance
 *
 * @param socket the connection
 * @param socket.getObject reads an object
 * @param socket.setObject writes an object
 * @param id ID of the instance
 * @param redundancy the new `common.redundancy`
 * @returns the new object, null if the instance does not exist anymore
 */
export async function saveRedundancy(
    socket: {
        getObject: (id: string) => Promise<ioBroker.Object | null | undefined>;
        setObject: (id: string, obj: ioBroker.SettableObject) => Promise<unknown>;
    },
    id: string,
    redundancy: InstanceRedundancy,
): Promise<ioBroker.InstanceObject | null> {
    const obj = (await socket.getObject(id)) as ioBroker.InstanceObject | null | undefined;
    if (!obj) {
        return null;
    }
    const newObj = { ...obj, common: { ...obj.common, redundancy } } as ioBroker.InstanceObject;
    await socket.setObject(id, newObj);
    return newObj;
}

/**
 * Get the names of the settings that are different on both hosts right now
 *
 * @param instance the instance
 * @param addresses addresses of the hosts
 */
export function getDifferentSettings(instance: RedundantInstance, addresses: string[]): string[] {
    return getHostSettings(instance).filter(name => {
        const [first, ...others] = addresses.map(address => getHostSetting(instance, address, name));
        return others.some(value => value !== first);
    });
}

/**
 * Change what an instance does on the slave
 *
 * @param instance the instance
 * @param mode the new mode
 * @param host with the mode `none`: address of the host the instance runs on, empty for the master
 * @returns the new `common.redundancy`
 */
export function changeMode(instance: RedundantInstance, mode: RedundancyMode, host?: string): InstanceRedundancy {
    const { host: _host, ...others } = getRedundancy(instance);
    return { ...others, mode, ...(mode === 'none' && host && { host }) };
}
