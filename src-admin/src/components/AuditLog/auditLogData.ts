/**
 * Reading the audit log of the js-controller (ioBroker.js-controller#3684): every host logs what happened to its
 * adapters and instances into `system.auditLog/<host>/<YYYY-MM-DD>.jsonl` (UTC day, one JSON entry per line, oldest
 * first). The files belong to the group `administrator`, other users cannot read them.
 *
 * Format: `doc/audit-log.md` of js-controller.
 */
import type { AdminConnection } from '@iobroker/gui-components';

// The types come with @iobroker/types once js-controller#3684 is released (`ioBroker.AuditLogEntry`)

/** What happened to an adapter or an instance */
export type AuditLogEvent =
    | 'adapterInstalled'
    | 'adapterUpgraded'
    | 'adapterDowngraded'
    | 'adapterSourceChanged'
    | 'adapterDeleted'
    | 'controllerUpgraded'
    | 'controllerDowngraded'
    | 'instanceCreated'
    | 'instanceAdded'
    | 'instanceDeleted'
    | 'instanceEnabled'
    | 'instanceDisabled'
    | 'instanceMoved'
    | 'instanceChanged'
    | 'instanceRestarted';

/** One changed setting of an instance */
export interface AuditLogChange {
    /** Where the setting is, e.g. `['native', 'port']` */
    path: string[];
    /** The value before, absent if the setting was added */
    old?: unknown;
    /** The value after, absent if the setting was removed */
    new?: unknown;
    /** A password or another secret: only that it changed is logged */
    secret?: true;
    /** The values were too large to be logged */
    tooLarge?: true;
}

/** One line of the audit log of a host */
export interface AuditLogEntry {
    /** When it happened (ms), or when the controller noticed it if `offline` is set */
    ts: number;
    event: AuditLogEvent;
    /** The host which logged it */
    host: string;
    /** e.g. "mqtt", "js-controller" for the controller */
    adapter?: string;
    /** e.g. "mqtt.0" */
    instance?: string;
    /** Who wrote the change, e.g. `system.adapter.admin.0` or `system.host.raspi.cli` */
    from?: string;
    /** e.g. `system.user.admin` */
    user?: string;
    /** It happened while the controller was not running and was noticed on its start */
    offline?: true;
    /**
     * The version of the adapter or the js-controller after the change. For the events of an instance the version of
     * the instance, the one its settings belong to (the last one for a deleted or moved instance)
     */
    version?: string;
    previousVersion?: string;
    installedFrom?: string;
    previousInstalledFrom?: string;
    /** `instanceMoved`: the host the instance moved to */
    toHost?: string;
    /** `instanceChanged`: what changed */
    changes?: AuditLogChange[];
    /** `instanceDeleted`: the settings the instance had, secrets as `***` */
    settings?: {
        common: Record<string, unknown>;
        native: Record<string, unknown>;
    };
}

/** An entry with a key that stays the same while the list is shown */
export interface AuditLogItem extends AuditLogEntry {
    key: string;
}

/** The meta object with the files of the log */
export const AUDIT_LOG_ID = 'system.auditLog';

/** The entries of one day */
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** How many files are read at once */
const PARALLEL_READS = 6;

/** The groups of events the list can be filtered by */
export type AuditLogGroup = 'adapter' | 'controller' | 'instance' | 'settings' | 'restart';

export const EVENT_GROUPS: Record<AuditLogEvent, AuditLogGroup> = {
    adapterInstalled: 'adapter',
    adapterUpgraded: 'adapter',
    adapterDowngraded: 'adapter',
    adapterSourceChanged: 'adapter',
    adapterDeleted: 'adapter',
    controllerUpgraded: 'controller',
    controllerDowngraded: 'controller',
    instanceCreated: 'instance',
    instanceAdded: 'instance',
    instanceDeleted: 'instance',
    instanceEnabled: 'instance',
    instanceDisabled: 'instance',
    instanceMoved: 'instance',
    instanceChanged: 'settings',
    instanceRestarted: 'restart',
};

/**
 * The UTC day of a time as the log names its files
 *
 * @param ts time in ms
 */
export function utcDay(ts: number): string {
    return new Date(ts).toISOString().slice(0, 10);
}

/**
 * Text of a file read with `readFile64`. js-controller sends JSON files URI-encoded in addition.
 *
 * @param base64 content of the file
 */
export function decodeFile(base64: string): string {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    const text = new TextDecoder().decode(bytes);
    if (/^%7B/i.test(text)) {
        try {
            return decodeURIComponent(text);
        } catch {
            // not URI-encoded after all
        }
    }
    return text;
}

/**
 * The entries of a day file. A broken line (e.g. cut off by a power failure) is skipped.
 *
 * @param text content of the file
 */
export function parseDayFile(text: string): AuditLogEntry[] {
    const entries: AuditLogEntry[] = [];
    for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) {
            continue;
        }
        try {
            const entry = JSON.parse(line) as AuditLogEntry;
            if (entry && typeof entry.ts === 'number' && typeof entry.event === 'string') {
                entries.push(entry);
            }
        } catch {
            // skip the line
        }
    }
    return entries;
}

/**
 * The hosts with a log. Throws if the user may not read it.
 *
 * @param socket connection to admin
 */
export async function readAuditLogHosts(socket: AdminConnection): Promise<string[]> {
    const items = await socket.readDir(AUDIT_LOG_ID, '');
    return items
        .filter(item => item.isDir)
        .map(item => item.file)
        .sort();
}

/**
 * The days with entries of a host, oldest first
 *
 * @param socket connection to admin
 * @param host name of the host
 */
export async function readAuditLogDays(socket: AdminConnection, host: string): Promise<string[]> {
    const items = await socket.readDir(AUDIT_LOG_ID, host);
    return items
        .filter(item => !item.isDir && DAY_FILE.test(item.file))
        .map(item => item.file.replace(DAY_FILE, '$1'))
        .sort();
}

/** The entries read so far, by file (`<host>/<day>`) */
export type AuditLogFiles = Record<string, AuditLogItem[]>;

/**
 * Host and day of a file name, e.g. `raspi/2026-11-30.jsonl`, or null for another file (`snapshot.json`)
 *
 * @param fileName name of the file in `system.auditLog`
 */
export function parseFileName(fileName: string): { host: string; day: string } | null {
    const parts = fileName.replace(/^\//, '').split('/');
    const match = parts.length === 2 ? parts[1].match(DAY_FILE) : null;
    return match ? { host: parts[0], day: match[1] } : null;
}

/**
 * The entries of a host on one day, oldest first
 *
 * @param socket connection to admin
 * @param host name of the host
 * @param day `YYYY-MM-DD`
 */
export async function readAuditLogDay(socket: AdminConnection, host: string, day: string): Promise<AuditLogItem[]> {
    const { file } = await socket.readFile(AUDIT_LOG_ID, `${host}/${day}.jsonl`, true);
    return parseDayFile(decodeFile(file || '')).map((entry, line) => ({ ...entry, key: `${host}/${day}/${line}` }));
}

/**
 * Read the entries of the given hosts since a day
 *
 * @param socket connection to admin
 * @param hosts the hosts
 * @param sinceDay first day to read (`YYYY-MM-DD`), empty for all
 * @param onError called for a file that cannot be read, the others are read anyway
 */
export async function readAuditLog(
    socket: AdminConnection,
    hosts: string[],
    sinceDay: string,
    onError: (file: string, error: unknown) => void,
): Promise<AuditLogFiles> {
    const files: { host: string; day: string }[] = [];
    for (const host of hosts) {
        try {
            const days = await readAuditLogDays(socket, host);
            days.filter(day => !sinceDay || day >= sinceDay).forEach(day => files.push({ host, day }));
        } catch (error) {
            onError(host, error);
        }
    }

    const result: AuditLogFiles = {};
    let next = 0;
    const worker = async (): Promise<void> => {
        while (next < files.length) {
            const { host, day } = files[next++];
            try {
                result[`${host}/${day}`] = await readAuditLogDay(socket, host, day);
            } catch (error) {
                onError(`${host}/${day}.jsonl`, error);
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL_READS, files.length) }, worker));
    return result;
}

/**
 * All entries, newest first. Entries of the same time keep the order of their file, e.g. an instance that was
 * disabled and changed at once.
 *
 * @param files the entries by file
 */
export function sortAuditLog(files: AuditLogFiles): AuditLogItem[] {
    const all: { item: AuditLogItem; order: number }[] = [];
    Object.keys(files)
        .sort()
        .forEach(file => files[file].forEach(item => all.push({ item, order: all.length })));
    all.sort((a, b) => b.item.ts - a.item.ts || b.order - a.order);
    return all.map(({ item }) => item);
}

/**
 * Is it a permission error of the socket?
 *
 * @param error error of a request
 */
export function isAccessError(error: unknown): boolean {
    const text = error instanceof Error ? error.message : String(error);
    return /permission|access|EACCES|not allowed/i.test(text);
}

/**
 * A value of a setting as text for the list
 *
 * @param value the value
 */
export function formatValue(value: unknown): string {
    if (value === undefined) {
        return '';
    }
    if (typeof value === 'string') {
        return value;
    }
    return JSON.stringify(value, null, 2);
}
