/**
 * Updates of the operating system of a host and its restart
 *
 * js-controller (from 8.1) lists the packages with updates in `system.host.<host>.osPackageUpdates`, installs them
 * with the host command `upgradeOs` (progress in `osUpgradeStatus`), says in `rebootRequired` and
 * `rebootRequiredPackages` whether the system has to be restarted, and restarts it with `rebootSystem`.
 */

/** Category of the system notification of js-controller about OS packages with updates */
export const OS_PACKAGE_UPDATES_CATEGORY = 'packageUpdates';

/** Category of the system notification of js-controller that the system has to be restarted */
export const SYSTEM_REBOOT_REQUIRED_CATEGORY = 'systemRebootRequired';

/** Feature of js-controller: host command `upgradeOs` and state `osUpgradeStatus` */
export const FEATURE_OS_UPGRADE = 'CONTROLLER_OS_UPGRADE';

/** Feature of js-controller: host command `rebootSystem` and states `rebootRequired`/`rebootRequiredPackages` */
export const FEATURE_OS_REBOOT = 'CONTROLLER_OS_REBOOT';

/** How long admin waits for the answer whether a host has a feature */
export const FEATURE_CHECK_TIMEOUT_MS = 4_000;

/** One package with an update, from a line of `apt list --upgradeable` (or `yum check-update`) */
export interface OsPackageUpdate {
    /** Name of the package */
    name: string;
    /** Version it is upgraded to, empty if the line does not say */
    version: string;
    /** Version installed now, empty if the line does not say */
    from: string;
}

/** What `system.host.<host>.osUpgradeStatus` holds. Same as `OsUpgradeStatus` of js-controller */
export interface OsUpgradeStatus {
    /** `running` while the packet manager works, then `done` or `error` */
    status: 'running' | 'done' | 'error';
    /** `apt-get full-upgrade` instead of the upgrade of the listed packages */
    full: boolean;
    /** When it started, in ms */
    start: number;
    /** When it ended, in ms */
    end?: number;
    /** The packages it upgraded */
    packages?: string[];
    /** Why it failed */
    error?: string;
    /** The last lines of the output of the packet manager */
    output?: string;
}

/** What the host command `upgradeOs` answers */
export interface OsUpgradeAnswer {
    success: boolean;
    error?: string;
    packages?: string[];
    output?: string;
    rebootRequired?: boolean;
    rebootRequiredPackages?: string[];
}

/** The part of the connection the functions here need */
export interface OsUpdatesSocket {
    getRawSocket(): { emit: (...args: any[]) => void };
    checkFeatureSupportedByHost(host: string, feature: string, update?: boolean): Promise<any>;
}

/** Architectures that yum appends to the name of a package: `kernel.x86_64` */
const YUM_ARCHITECTURES = /\.(?:x86_64|noarch|i686|i386|aarch64|armv7hl|ppc64le|s390x)$/;

/**
 * Parse one line of `apt list --upgradeable`, e.g.
 * `libc6/stable-security 2.36-9+deb12u10 amd64 [upgradable from: 2.36-9+deb12u9]`; apt translates the text in
 * the brackets (`[aktualisierbar von: ...]`), so only its form counts. A line of `yum check-update` is
 * `kernel.x86_64  4.18.0-513.el8  baseos`.
 *
 * @param line the line
 * @returns null if it names no package
 */
export function parseOsPackageLine(line: string): OsPackageUpdate | null {
    const text = line.trim();
    if (!text) {
        return null;
    }
    const apt = text.match(/^([^/\s]+)\/\S+\s+(\S+)(?:\s+\S+)?(?:\s+\[[^\]:]*:\s*([^\]\s]+)\s*\])?/);
    if (apt) {
        return { name: apt[1], version: apt[2], from: apt[3] || '' };
    }
    const [name, version] = text.split(/\s+/);
    if (!name || /[[\]:]/.test(name)) {
        return null;
    }
    return { name: name.replace(YUM_ARCHITECTURES, ''), version: version || '', from: '' };
}

/**
 * The packages with updates from the value of `system.host.<host>.osPackageUpdates`: a JSON list of lines
 *
 * @param val value of the state
 * @returns an empty list if it holds none or no valid JSON
 */
export function parseOsPackageUpdates(val: unknown): OsPackageUpdate[] {
    const lines = parseStringList(val);
    const result: OsPackageUpdate[] = [];
    for (const line of lines) {
        const update = parseOsPackageLine(line);
        if (update) {
            result.push(update);
        }
    }
    return result;
}

/**
 * The text that stands for updates the user does not want to see: `<package>=<version> <package>=<version>`. Neither a
 * name nor a version of a package holds a space.
 *
 * @param packages the updates to ignore. An update without a version is left out: a newer one could not be told from it
 */
export function ignoreOsUpdates(packages: OsPackageUpdate[]): string {
    return packages
        .filter(({ version }) => version)
        .map(({ name, version }) => `${name}=${version}`)
        .join(' ');
}

/**
 * The updates that are not ignored. A newer version of an ignored package is shown again.
 *
 * @param packages all updates
 * @param ignored text of `ignoreOsUpdates`
 */
export function notIgnoredOsUpdates(packages: OsPackageUpdate[], ignored: string | undefined): OsPackageUpdate[] {
    const list = new Set((ignored || '').split(' '));
    return packages.filter(({ name, version }) => !version || !list.has(`${name}=${version}`));
}

/**
 * A list of texts from the value of a state of type `array`, which ioBroker keeps as JSON
 *
 * @param val value of the state
 * @returns an empty list if it holds none or no valid JSON
 */
export function parseStringList(val: unknown): string[] {
    let list: unknown = val;
    if (typeof val === 'string') {
        try {
            list = JSON.parse(val);
        } catch {
            return [];
        }
    }
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string' && !!item) : [];
}

/**
 * The status of the last upgrade of the operating system from `system.host.<host>.osUpgradeStatus`
 *
 * @param val value of the state
 * @returns null if it holds none
 */
export function parseOsUpgradeStatus(val: unknown): OsUpgradeStatus | null {
    if (typeof val !== 'string' || !val) {
        return null;
    }
    let status: Partial<OsUpgradeStatus>;
    try {
        status = JSON.parse(val);
    } catch {
        return null;
    }
    if (
        !status ||
        typeof status !== 'object' ||
        (status.status !== 'running' && status.status !== 'done' && status.status !== 'error')
    ) {
        return null;
    }
    return {
        status: status.status,
        full: status.full === true,
        start: typeof status.start === 'number' ? status.start : 0,
        end: typeof status.end === 'number' ? status.end : undefined,
        packages: Array.isArray(status.packages) ? status.packages.filter(p => typeof p === 'string') : undefined,
        error: typeof status.error === 'string' ? status.error : undefined,
        output: typeof status.output === 'string' ? status.output : undefined,
    };
}

/**
 * Send a command to the controller of a host
 *
 * `socket.getRawSocket()` on purpose: `AdminConnection` has typed wrappers for a few fixed host commands only.
 *
 * @param socket connection to the backend
 * @param host id of the host, e.g. `system.host.raspi`
 * @param command name of the host command
 * @param message its message
 * @param timeoutMs reject after this time; without it, wait for the answer however long it takes
 */
export function sendToHostAsync<T>(
    socket: Pick<OsUpdatesSocket, 'getRawSocket'>,
    host: string,
    command: string,
    message: unknown,
    timeoutMs?: number,
): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = timeoutMs ? setTimeout(() => reject(new Error('timeout')), timeoutMs) : undefined;
        try {
            socket.getRawSocket().emit('sendToHost', host, command, message, (answer: T) => {
                if (timer) {
                    clearTimeout(timer);
                }
                resolve(answer);
            });
        } catch (e) {
            if (timer) {
                clearTimeout(timer);
            }
            reject(e instanceof Error ? e : new Error(String(e)));
        }
    });
}

/**
 * Whether the controller of a host has a feature; a host that does not answer in time has none
 *
 * @param socket connection to the backend
 * @param host id of the host
 * @param feature name of the feature, e.g. `CONTROLLER_OS_UPGRADE`
 * @param timeoutMs how long to wait for the answer
 */
export async function hostSupportsFeature(
    socket: Pick<OsUpdatesSocket, 'checkFeatureSupportedByHost'>,
    host: string,
    feature: string,
    timeoutMs = FEATURE_CHECK_TIMEOUT_MS,
): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const result = await Promise.race([
            socket.checkFeatureSupportedByHost(host, feature, true),
            new Promise<false>(resolve => {
                timer = setTimeout(() => resolve(false), timeoutMs);
            }),
        ]);
        return result === true;
    } catch {
        return false;
    } finally {
        if (timer) {
            clearTimeout(timer);
        }
    }
}
