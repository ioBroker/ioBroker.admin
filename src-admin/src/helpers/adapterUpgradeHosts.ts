/**
 * Updating an adapter on every host of a multihost system.
 *
 * `iobroker upgrade <adapter>` updates the package on its own host only: another host that holds the adapter keeps
 * the old version and runs it. The adapter tab knows the version installed on every running host
 * (`installedGlobalHosts`), so admin runs the same update on the other hosts with an older version afterwards.
 * Hosts with the same or a newer version, e.g. one installed from GitHub, are left as they are.
 */
import semver from 'semver';

import type { InstalledHostsInfo } from '@/components/Adapters/AdapterInstallDialog';

/** A host and the version of the adapter installed there */
export interface HostVersion {
    /** Name of the host without `system.host.` */
    host: string;
    /** Installed version of the adapter */
    version: string;
}

/** Whether the user wants the other hosts updated too: the same choice for one adapter and for "Update all" */
const STORAGE_KEY = 'Adapters.updateOtherHosts';

const storage = (): Storage => ((window as any)._localStorage as Storage) || window.localStorage;

/**
 * Is the installed version older than the target?
 *
 * @param installed the installed version
 * @param target the version to update to
 */
export function isOlder(installed: string | undefined, target: string | undefined): boolean {
    try {
        return (
            !!installed &&
            !!target &&
            !!semver.valid(installed) &&
            !!semver.valid(target) &&
            semver.lt(installed, target)
        );
    } catch {
        return false;
    }
}

/**
 * The oldest of the versions on the hosts, e.g. to show the change log since then
 *
 * @param hosts the hosts with their versions
 */
export function getOldestVersion(hosts: HostVersion[]): string {
    return hosts.reduce((oldest, item) => (!oldest || isOlder(item.version, oldest) ? item.version : oldest), '');
}

/**
 * The other running hosts on which the adapter is installed in a version older than the target
 *
 * @param installedHosts installed versions of every adapter per host
 * @param adapter name of the adapter
 * @param version the version to update to
 * @param exceptHost the host that is updated anyway, e.g. `system.host.raspi`
 */
export function getOtherHostsToUpdate(
    installedHosts: InstalledHostsInfo | undefined,
    adapter: string,
    version: string,
    exceptHost: string,
): HostVersion[] {
    // not depending on `isUpdateOtherHostsEnabled()`: the dialogs offer the choice to switch it on again
    const except = exceptHost.replace(/^system\.host\./, '');
    const hosts = installedHosts?.[adapter] || {};
    return Object.keys(hosts)
        .filter(host => host !== except && isOlder(hosts[host], version))
        .sort()
        .map(host => ({ host, version: hosts[host] }));
}

/**
 * The hosts as text, e.g. "nuc (1.2.3), pi (1.2.0)"
 *
 * @param hosts the hosts with their versions
 */
export function formatHostVersions(hosts: HostVersion[]): string {
    return hosts.map(item => `${item.host} (${item.version})`).join(', ');
}

/** Whether the other hosts are updated too; on unless the user switched it off */
export function isUpdateOtherHostsEnabled(): boolean {
    return storage().getItem(STORAGE_KEY) !== 'false';
}

/**
 * Remember whether the other hosts are updated too
 *
 * @param enabled update them
 */
export function setUpdateOtherHostsEnabled(enabled: boolean): void {
    storage().setItem(STORAGE_KEY, enabled ? 'true' : 'false');
}
