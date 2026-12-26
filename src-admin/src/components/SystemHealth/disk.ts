/**
 * Free up disk space: the answers of the admin adapter (`admin:disk`, see `src/lib/health/disk.ts`) and what the page
 * makes of them. Without React, so that the tests can read it.
 */
import type { AdminConnection } from '@iobroker/gui-components';
import { sendPushRequest } from '@/helpers/pushRequest';
import type { Translate } from './messages';

export type CleanupKey =
    | 'backups'
    | 'dbBackups'
    | 'logs'
    | 'tmp'
    | 'systemTmp'
    | 'npmLeftovers'
    | 'npmCache'
    | 'aptCache'
    | 'systemLogs'
    | 'autoremove';

export interface CleanupItem {
    /** The absolute path */
    id: string;
    name: string;
    size: number;
    mtime: number;
    /** Not proposed, e.g. the newest backups of a kind */
    keep?: boolean;
}

export interface CleanupCategory {
    key: CleanupKey;
    paths: string[];
    /** Bytes that go with the proposed items; null if admin cannot tell */
    size: number | null;
    /** There is at least that much */
    partial?: boolean;
    items?: CleanupItem[];
    /** How many items are not listed */
    more?: number;
    /** Admin deletes it itself */
    canDelete: boolean;
    /** Not proposed and not counted: files of other programs may be among them, the user chooses them himself */
    optIn?: boolean;
    /** Only root may delete it */
    root?: boolean;
    /** On another drive than the data of ioBroker */
    otherDisk?: boolean;
    packages?: string[];
    /** Commands for the shell, lines with `#` are comments */
    commands: string[];
}

export interface DiskReport {
    host: string;
    /** Admin looked at the disk itself; without, only the commands for the shell */
    scanned: boolean;
    platform: string;
    docker: boolean;
    disk: { size: number; free: number } | null;
    categories: CleanupCategory[];
    look: string[];
    checkedAt: number;
}

export interface CleanupResult {
    freed: number;
    deleted: number;
    errors: string[];
    report: DiskReport;
}

export type Selection = Partial<Record<CleanupKey, string[]>>;

/** The newest backups of each kind stay: the same number as in the admin adapter */
export const KEEP_BACKUPS = 3;

/** Looking at a large npm cache takes a while, deleting it too */
const SCAN_TIMEOUT = 2 * 60_000;
const CLEAN_TIMEOUT = 5 * 60_000;

/** The title of each kind */
export const CATEGORY_TITLES: Record<CleanupKey, string> = {
    backups: 'Old backups',
    dbBackups: 'Old backups of the databases',
    logs: 'Old log files',
    tmp: 'Temporary files',
    systemTmp: 'Temporary folder of the system',
    npmLeftovers: 'Leftovers of npm',
    npmCache: 'npm cache',
    aptCache: 'apt cache',
    systemLogs: 'Logs of the system',
    autoremove: 'Packages nobody needs',
};

/** What each kind is, in a sentence */
export function categoryText(category: Pick<CleanupCategory, 'key' | 'optIn'>, t: Translate): string {
    switch (category.key) {
        case 'backups':
            return t('Backups of ioBroker and BackItUp. The newest %s of each kind stay.', String(KEEP_BACKUPS));
        case 'dbBackups':
            return t(
                'js-controller saves the objects and states every few hours. The newest %s of each kind stay.',
                String(KEEP_BACKUPS),
            );
        case 'logs':
            return t('Log files of ioBroker that were not written for a day.');
        case 'tmp':
            return t('Left over from installations and backups, older than an hour.');
        case 'systemTmp':
            return category.optIn
                ? t(
                      'Files of all programs, older than a day. Nothing is chosen: other programs may still need them, choose only what you know.',
                  )
                : t('Files of the user of ioBroker, older than a day.');
        case 'npmLeftovers':
            return t('Folders that an interrupted installation left in node_modules.');
        case 'npmCache':
            return t('Downloaded packages. npm loads them again when it needs them.');
        case 'aptCache':
            return t('Packages of the operating system that apt downloaded for installations.');
        case 'systemLogs':
            return t('The journal of systemd, shrunk to 100 MB, and old rotated logs in /var/log.');
        case 'autoremove':
            return t('Packages that were installed as dependencies and that nothing needs any more, e.g. old kernels.');
    }
}

/** Ask the admin adapter */
async function requestDisk<T>(socket: AdminConnection, message: Record<string, unknown>, timeout: number): Promise<T> {
    const instance = await socket.getCurrentInstance();
    const answer = await sendPushRequest<(T & { error?: string }) | null>(
        socket,
        instance,
        'admin:disk',
        message,
        timeout,
    );
    if (!answer || answer.error) {
        throw new Error(answer?.error || 'No answer from admin');
    }
    return answer;
}

/** What can go on a host; without host, on that of the admin adapter */
export function scanDisk(socket: AdminConnection, host?: string): Promise<DiskReport> {
    return requestDisk<DiskReport>(socket, { cmd: 'scan', ...(host ? { host } : {}) }, SCAN_TIMEOUT);
}

/** Delete the chosen files and folders on the host of the admin adapter */
export function cleanDisk(socket: AdminConnection, host: string, selection: Selection): Promise<CleanupResult> {
    return requestDisk<CleanupResult>(socket, { cmd: 'clean', host, selection }, CLEAN_TIMEOUT);
}

/** What admin proposes: all items of the kinds that it deletes itself, but the newest backups and the opt-in kinds */
export function proposedSelection(report: DiskReport): Selection {
    const selection: Selection = {};
    for (const category of report.categories) {
        if (category.canDelete && !category.optIn && category.items?.length) {
            const ids = category.items.filter(item => !item.keep).map(item => item.id);
            if (ids.length) {
                selection[category.key] = ids;
            }
        }
    }
    return selection;
}

/** Bytes of the chosen items */
export function selectedSize(report: DiskReport, selection: Selection): number {
    let size = 0;
    for (const category of report.categories) {
        const ids = new Set(selection[category.key] || []);
        for (const item of category.items || []) {
            if (ids.has(item.id)) {
                size += item.size;
            }
        }
    }
    return size;
}

/** Bytes that could go: what admin deletes itself and what root deletes in the shell, without the opt-in kinds */
export function possibleSize(report: DiskReport): number {
    return report.categories.reduce(
        (total, category) => total + (category.otherDisk || category.optIn ? 0 : category.size || 0),
        0,
    );
}

/** The commands for the shell, each kind under its title as a comment */
export function shellScript(categories: CleanupCategory[], t: Translate): string {
    return categories
        .filter(category => category.commands.length)
        .map(category => [`# ${t(CATEGORY_TITLES[category.key])}`, ...category.commands].join('\n'))
        .join('\n\n');
}
