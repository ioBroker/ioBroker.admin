/**
 * Free up disk space: what can be deleted on the disk of a host, and the commands for the shell that do the same.
 *
 * Admin looks at the disk of the host it runs on itself and deletes there, after the user chose it, what the user of
 * ioBroker may delete: old backups, old log files, temporary files, leftovers of npm and the npm cache. What needs root
 * (the cache of apt, the logs of the system, packages that nobody needs) is offered as commands for the shell, and so
 * is everything on another host: admin cannot look at its disk.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { lstat, readdir, rm, statfs } from 'node:fs/promises';
import { basename, join, posix, win32 } from 'node:path';

/** The kinds of things that can go */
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

export const CLEANUP_KEYS: CleanupKey[] = [
    'backups',
    'dbBackups',
    'logs',
    'tmp',
    'systemTmp',
    'npmLeftovers',
    'npmCache',
    'aptCache',
    'systemLogs',
    'autoremove',
];

/** One file or folder that can go */
export interface CleanupItem {
    /** The absolute path: what the page sends back to delete it */
    id: string;
    /** The name to show, relative to the folder of its kind */
    name: string;
    /** Bytes */
    size: number;
    /** Last change, ms */
    mtime: number;
    /** Not proposed, e.g. the newest backups of a kind: the user may still choose it */
    keep?: boolean;
}

/** One kind of things that can go */
export interface CleanupCategory {
    key: CleanupKey;
    /** The folders */
    paths: string[];
    /** Bytes that go with the proposed items; null if admin cannot tell, e.g. on another host */
    size: number | null;
    /** The size could not be counted to the end: there is at least that much */
    partial?: boolean;
    /** The files or folders, the newest first: at most MAX_ITEMS */
    items?: CleanupItem[];
    /** How many items are not listed */
    more?: number;
    /** Admin deletes it itself */
    canDelete: boolean;
    /**
     * Not proposed and not counted in what could go: files of other programs may be among the items, e.g. in the
     * temporary folder of Windows, where the owner of a file cannot be told. The user chooses them himself.
     */
    optIn?: boolean;
    /** Only root may delete it: the commands are for the shell */
    root?: boolean;
    /** On another drive than the data of ioBroker, e.g. a share of a NAS: deleting there frees nothing here */
    otherDisk?: boolean;
    /** Packages that `apt-get autoremove` would remove */
    packages?: string[];
    /** The commands for the shell that do the same, lines with `#` are comments */
    commands: string[];
}

/** What can go on one host */
export interface DiskReport {
    host: string;
    /** Admin looked at the disk itself; without, only the commands for the shell */
    scanned: boolean;
    platform: string;
    docker: boolean;
    /** The drive of the data of ioBroker, in bytes */
    disk: { size: number; free: number } | null;
    categories: CleanupCategory[];
    /** Commands to look first where the space went */
    look: string[];
    checkedAt: number;
}

/** What the page asks to delete: the IDs of the items by kind */
export type CleanupSelection = Partial<Record<CleanupKey, string[]>>;

export interface CleanupResult {
    /** Bytes */
    freed: number;
    deleted: number;
    errors: string[];
}

/** Where things are on a host */
export interface DiskContext {
    host: string;
    platform: string;
    docker: boolean;
    /** e.g. /opt/iobroker */
    rootDir: string;
    /** e.g. /opt/iobroker/iobroker-data */
    dataDir: string;
    /** e.g. /opt/iobroker/node_modules/iobroker.js-controller */
    controllerDir: string;
    /** The log files of ioBroker: folder and the name before the date */
    log: { directory: string; prefix: string };
    /** Home of the user of ioBroker, e.g. /home/iobroker */
    homeDir: string;
    /** The user of ioBroker, e.g. iobroker */
    user: string;
    /** e.g. /tmp */
    tmpDir: string;
    /** The npm cache, if not in the home folder */
    npmCache?: string;
    /**
     * The user ID of this process: only its own entries in the temporary folder of the system are listed. Without it
     * (Windows) all old entries there are listed, but none is proposed.
     */
    uid?: number;
    /** Folders of the system, other in tests */
    system?: { aptArchives?: string; journal?: string; varLog?: string; aptGet?: string };
    /** Now, other in tests */
    now?: number;
    /** Ask apt which packages nobody needs: the names, null if apt cannot tell */
    autoremovable?: () => Promise<string[] | null>;
}

/** The newest backups of each kind stay */
export const KEEP_BACKUPS = 3;
/** Files and folders in temporary folders younger than this stay: something may still work with them */
const TMP_AGE = 60 * 60_000;
/** Entries in the temporary folder of the system younger than this stay */
const SYSTEM_TMP_AGE = 24 * 60 * 60_000;
/** Log files changed within this time stay: one of them is written now */
const LOG_AGE = 24 * 60 * 60_000;
/** The journal of systemd is shrunk to this size */
const JOURNAL_KEEP = 100 * 1024 * 1024;
/** What only root can delete is offered from this size on: below, a command in the shell is not worth it */
const MIN_ROOT_SIZE = 1024 * 1024;
/** How many items of a kind are listed */
export const MAX_ITEMS = 300;
/** Above this many files the commands delete by age and count, not file by file */
const MAX_LISTED_COMMAND = 100;
/** How many files and folders are counted at most for the size of everything, and for how long */
const COUNT_ENTRIES = 300_000;
const COUNT_TIME = 30_000;

/** Folders that npm leaves behind when an installation is interrupted, e.g. `.iobroker.admin-AbCd1234` */
const NPM_LEFTOVER = /^\.[^/\\]+-[A-Za-z0-9]{8}$/;
const NPM_LEFTOVER_GLOB = `.*-${'[A-Za-z0-9]'.repeat(8)}`;

/** Rotated logs of the system: `syslog.1`, `syslog.2.gz`, `dpkg.log.old` */
const ROTATED_LOG = /\.(?:gz|xz|old|\d+)$/;

interface Budget {
    entries: number;
    until: number;
    /** Something was not counted */
    partial: boolean;
}

function newBudget(now = Date.now()): Budget {
    return { entries: COUNT_ENTRIES, until: now + COUNT_TIME, partial: false };
}

/** Bytes of a file or a folder with everything in it; symbolic links are not followed */
async function sizeOf(path: string, budget: Budget): Promise<number> {
    let size = 0;
    const stack = [path];
    while (stack.length) {
        if (budget.entries-- <= 0 || Date.now() > budget.until) {
            budget.partial = true;
            break;
        }
        const current = stack.pop()!;
        try {
            const stats = await lstat(current);
            if (stats.isDirectory()) {
                for (const name of await readdir(current)) {
                    stack.push(join(current, name));
                }
            } else if (!stats.isSymbolicLink()) {
                size += stats.size;
            }
        } catch {
            budget.partial = true;
        }
    }
    return size;
}

interface Entry {
    path: string;
    name: string;
    mtime: number;
    isDirectory: boolean;
    size: number;
    uid: number;
}

/** The files and folders directly in a folder, with their sizes; empty if it cannot be read */
async function entriesOf(
    directory: string,
    budget: Budget,
    filter: (name: string) => boolean = () => true,
): Promise<Entry[]> {
    let names: string[];
    try {
        names = await readdir(directory);
    } catch {
        return [];
    }
    const entries: Entry[] = [];
    for (const name of names.filter(filter)) {
        const path = join(directory, name);
        try {
            const stats = await lstat(path);
            if (stats.isSymbolicLink()) {
                continue;
            }
            entries.push({
                path,
                name,
                mtime: stats.mtimeMs,
                isDirectory: stats.isDirectory(),
                size: stats.isDirectory() ? await sizeOf(path, budget) : stats.size,
                uid: stats.uid,
            });
        } catch {
            budget.partial = true;
        }
    }
    return entries;
}

async function deviceOf(path: string): Promise<number | null> {
    try {
        return (await lstat(path)).dev;
    } catch {
        return null;
    }
}

/** Quotes a path for the shell */
export function shellQuote(text: string): string {
    return `'${text.replace(/'/g, `'\\''`)}'`;
}

/** The date in the name of a backup: `2026_12_19-03_10_05` of BackItUp, `2026-12-19_03-10` of the databases */
const BACKUP_DATE = /\d{4}[-_]\d\d[-_]\d\d[-_]\d\d[-_]\d\d([-_]\d\d)?/;
/** The same for awk in {@link oldBackupsCommand}: not every awk knows `\d` and `{4}` */
const BACKUP_DATE_AWK = BACKUP_DATE.source.replace(/\\d\{4\}/g, '[0-9]'.repeat(4)).replace(/\\d/g, '[0-9]');

/**
 * The kind of a backup: its name without the date, e.g. `zigbee.0_#_backupiobroker.tar.gz`. Other numbers stay, so
 * each instance and each host keeps its own backups
 */
export function backupKind(name: string): string {
    return name.replace(BACKUP_DATE, '#');
}

/** Marks all but the newest backups of each kind as proposed */
function proposeOldBackups(files: Entry[], keep = KEEP_BACKUPS): CleanupItem[] {
    const byKind = new Map<string, Entry[]>();
    for (const file of files) {
        const kind = backupKind(file.name);
        byKind.set(kind, [...(byKind.get(kind) || []), file]);
    }
    const items: CleanupItem[] = [];
    for (const list of byKind.values()) {
        list.sort((a, b) => b.mtime - a.mtime);
        list.forEach((file, index) =>
            items.push({
                id: file.path,
                name: file.name,
                size: file.size,
                mtime: file.mtime,
                ...(index < keep ? { keep: true } : {}),
            }),
        );
    }
    return items.sort((a, b) => b.mtime - a.mtime);
}

function toItems(entries: Entry[], base?: string): CleanupItem[] {
    return entries
        .map(entry => ({
            id: entry.path,
            name: base ? entry.path.slice(base.length + 1) : entry.name,
            size: entry.size,
            mtime: entry.mtime,
        }))
        .sort((a, b) => b.mtime - a.mtime);
}

/** How the shell runs a command as the user of ioBroker, and as root */
function runners(context: DiskContext): { asUser: (cmd: string) => string; asRoot: (cmd: string) => string } {
    // in a container the shell is that of the container, mostly as root, and there is no sudo
    if (context.docker) {
        return { asUser: cmd => cmd, asRoot: cmd => cmd };
    }
    return {
        asUser: cmd => (context.user === 'root' ? cmd : `sudo -H -u ${context.user} ${cmd}`),
        asRoot: cmd => `sudo ${cmd}`,
    };
}

/**
 * Deletes all but the newest backups of each kind (see {@link backupKind}): when there are too many to list them one
 * by one, or on another host, where the names are not known. Only files directly in the folder count, with their
 * absolute path. The slash after the folder is for a folder that is a link itself
 */
function oldBackupsCommand(directory: string, pattern: string, asUser: (cmd: string) => string): string {
    const files = `find ${shellQuote(`${directory}/`)} -maxdepth 1 -type f -name ${shellQuote(pattern)} -printf '%T@ %p\\n'`;
    const old = `{ sub(/^[^ ]+ /, ""); kind = $0; sub(/.*\\//, "", kind); sub(/${BACKUP_DATE_AWK}/, "#", kind) } ++count[kind] > ${KEEP_BACKUPS}`;
    return `${files} 2>/dev/null | sort -rn | awk '${old}' | ${asUser(`xargs -r -d '\\n' rm --`)}`;
}

/** Deletes the listed files, ten in a line */
function listedCommands(items: CleanupItem[], asUser: (cmd: string) => string): string[] {
    const lines: string[] = [];
    for (let i = 0; i < items.length; i += 10) {
        lines.push(
            asUser(
                `rm -- ${items
                    .slice(i, i + 10)
                    .map(item => shellQuote(item.id))
                    .join(' ')}`,
            ),
        );
    }
    return lines;
}

const sum = (items: CleanupItem[]): number => items.reduce((total, item) => total + item.size, 0);

function withItems(category: Omit<CleanupCategory, 'items' | 'more'>, items: CleanupItem[]): CleanupCategory {
    return {
        ...category,
        items: items.slice(0, MAX_ITEMS),
        ...(items.length > MAX_ITEMS ? { more: items.length - MAX_ITEMS } : {}),
    };
}

/** Old backups of ioBroker and BackItUp in `backups` and of the databases in `iobroker-data/backup-objects` */
async function scanBackups(
    context: DiskContext,
    key: 'backups' | 'dbBackups',
    budget: Budget,
    dataDevice: number | null,
): Promise<CleanupCategory | null> {
    const { asUser } = runners(context);
    const directory = key === 'backups' ? join(context.rootDir, 'backups') : join(context.dataDir, 'backup-objects');
    if (!existsSync(directory)) {
        return null;
    }
    const files = (await entriesOf(directory, budget)).filter(entry => !entry.isDirectory);
    if (!files.length) {
        return null;
    }
    const items = proposeOldBackups(files);
    const proposed = items.filter(item => !item.keep);
    const device = await deviceOf(directory);
    if (dataDevice !== null && device !== null && device !== dataDevice) {
        // e.g. a share of a NAS mounted there: deleting would free nothing on this drive
        return withItems({ key, paths: [directory], size: 0, canDelete: false, otherDisk: true, commands: [] }, items);
    }
    const pattern = key === 'backups' ? '*' : '*.gz';
    return withItems(
        {
            key,
            paths: [directory],
            size: sum(proposed),
            canDelete: true,
            commands: proposed.length
                ? proposed.length > MAX_LISTED_COMMAND
                    ? [oldBackupsCommand(directory, pattern, asUser)]
                    : listedCommands(proposed, asUser)
                : [],
        },
        items,
    );
}

/** Log files of ioBroker that were not written for a day */
async function scanLogs(context: DiskContext, budget: Budget, now: number): Promise<CleanupCategory | null> {
    const { asUser } = runners(context);
    const { directory, prefix } = context.log;
    const files = (await entriesOf(directory, budget, name => name.startsWith(`${prefix}.`))).filter(
        entry => !entry.isDirectory && !entry.name.endsWith('-audit.json') && now - entry.mtime > LOG_AGE,
    );
    if (!files.length) {
        return null;
    }
    const items = toItems(files);
    return withItems(
        {
            key: 'logs',
            paths: [directory],
            size: sum(items),
            canDelete: true,
            commands: [logsCommand(directory, prefix, asUser)],
        },
        items,
    );
}

function logsCommand(directory: string, prefix: string, asUser: (cmd: string) => string): string {
    return asUser(
        `find ${shellQuote(directory)} -maxdepth 1 -type f -name ${shellQuote(`${prefix}.*`)} -mtime +0 -delete`,
    );
}

/** Temporary files of ioBroker in its own folders */
async function scanTmp(context: DiskContext, budget: Budget, now: number): Promise<CleanupCategory | null> {
    const { asUser } = runners(context);
    const own = [...new Set([join(context.controllerDir, 'tmp'), join(context.rootDir, 'tmp')])];
    const paths: string[] = [];
    const items: CleanupItem[] = [];
    const commands: string[] = [];
    for (const directory of own) {
        if (!existsSync(directory)) {
            continue;
        }
        paths.push(directory);
        const entries = (await entriesOf(directory, budget)).filter(entry => now - entry.mtime > TMP_AGE);
        items.push(
            ...toItems(entries, directory).map(item => ({ ...item, name: join(basename(directory), item.name) })),
        );
        commands.push(tmpCommand(directory, asUser));
    }
    if (!items.length) {
        return null;
    }
    items.sort((a, b) => b.mtime - a.mtime);
    return withItems({ key: 'tmp', paths, size: sum(items), canDelete: true, commands }, items);
}

/**
 * Old entries in the temporary folder of the system, a kind of its own: other programs keep their files there, too.
 * Where the owner of a file is known, only those of the user of ioBroker are listed and proposed. On Windows it is
 * not known (no `process.getuid`), so everything old is listed, but nothing is proposed.
 */
async function scanSystemTmp(
    context: DiskContext,
    budget: Budget,
    now: number,
    dataDevice: number | null,
): Promise<CleanupCategory | null> {
    const systemTmp = context.tmpDir;
    if (!systemTmp || !existsSync(systemTmp)) {
        return null;
    }
    // a temporary folder in memory (tmpfs) or on another drive frees nothing here
    const systemDevice = await deviceOf(systemTmp);
    if (dataDevice !== null && systemDevice !== dataDevice) {
        return null;
    }
    const ownerKnown = context.uid !== undefined;
    const entries = (await entriesOf(systemTmp, budget)).filter(
        entry => now - entry.mtime > SYSTEM_TMP_AGE && (!ownerKnown || entry.uid === context.uid),
    );
    if (!entries.length) {
        return null;
    }
    const items = toItems(entries)
        .map(item => ({ ...item, name: join(systemTmp, item.name) }))
        .sort((a, b) => b.mtime - a.mtime);
    const { asUser } = runners(context);
    return withItems(
        {
            key: 'systemTmp',
            paths: [systemTmp],
            size: sum(items),
            canDelete: true,
            ...(ownerKnown ? {} : { optIn: true }),
            commands: [systemTmpCommand(systemTmp, context, asUser)],
        },
        items,
    );
}

/** Runs a command only if the folder exists: on another host admin does not know */
function ifDirectory(directory: string, command: string): string {
    return `[ -d ${shellQuote(directory)} ] && ${command}`;
}

function tmpCommand(directory: string, asUser: (cmd: string) => string): string {
    return asUser(`find ${shellQuote(directory)} -mindepth 1 -maxdepth 1 -mmin +60 -exec rm -rf -- {} +`);
}

function systemTmpCommand(directory: string, context: DiskContext, asUser: (cmd: string) => string): string {
    return asUser(
        `find ${shellQuote(directory)} -mindepth 1 -maxdepth 1 -user ${context.user} -mtime +0 -exec rm -rf -- {} +`,
    );
}

/** Folders that npm left behind in `node_modules` when an installation was interrupted */
async function scanNpmLeftovers(context: DiskContext, budget: Budget, now: number): Promise<CleanupCategory | null> {
    const { asUser } = runners(context);
    const modules = join(context.rootDir, 'node_modules');
    const isLeftover = (name: string): boolean => NPM_LEFTOVER.test(name);
    const entries = (await entriesOf(modules, budget, isLeftover)).filter(entry => entry.isDirectory);
    let scopes: string[] = [];
    try {
        scopes = (await readdir(modules)).filter(name => name.startsWith('@'));
    } catch {
        return null;
    }
    for (const scope of scopes) {
        entries.push(...(await entriesOf(join(modules, scope), budget, isLeftover)).filter(entry => entry.isDirectory));
    }
    const old = entries.filter(entry => now - entry.mtime > TMP_AGE);
    if (!old.length) {
        return null;
    }
    const items = toItems(old, modules);
    return withItems(
        {
            key: 'npmLeftovers',
            paths: [modules],
            size: sum(items),
            canDelete: true,
            commands: npmLeftoverCommands(modules, asUser),
        },
        items,
    );
}

function npmLeftoverCommands(modules: string, asUser: (cmd: string) => string): string[] {
    const glob = shellQuote(NPM_LEFTOVER_GLOB);
    return [
        asUser(
            `find ${shellQuote(modules)} -mindepth 1 -maxdepth 1 -type d -name ${glob} -mmin +60 -exec rm -rf -- {} +`,
        ),
        asUser(
            `find ${shellQuote(modules)} -mindepth 2 -maxdepth 2 -type d -path ${shellQuote(`${modules}/@*/${NPM_LEFTOVER_GLOB}`)} -mmin +60 -exec rm -rf -- {} +`,
        ),
    ];
}

/** `join` of the paths of a host: that of Linux, also when admin runs on Windows and writes the commands for a Linux */
function joinFor(context: Pick<DiskContext, 'platform'>): (...parts: string[]) => string {
    return context.platform === 'win32' ? win32.join : posix.join;
}

function npmCacheDir(context: DiskContext): string {
    const join = joinFor(context);
    return join(context.npmCache || join(context.homeDir, '.npm'), '_cacache');
}

/** The cache of npm of the user of ioBroker: npm loads again what it needs */
async function scanNpmCache(context: DiskContext, budget: Budget): Promise<CleanupCategory | null> {
    const directory = npmCacheDir(context);
    if (!existsSync(directory)) {
        return null;
    }
    let mtime = 0;
    try {
        mtime = (await lstat(directory)).mtimeMs;
    } catch {
        return null;
    }
    const size = await sizeOf(directory, budget);
    if (!size) {
        return null;
    }
    return {
        key: 'npmCache',
        paths: [directory],
        size,
        canDelete: true,
        items: [{ id: directory, name: basename(directory), size, mtime }],
        commands: npmCacheCommands(context),
    };
}

function npmCacheCommands(context: DiskContext): string[] {
    const { asUser, asRoot } = runners(context);
    const commands = [asUser('npm cache clean --force')];
    if (!context.docker && context.platform === 'linux' && context.user !== 'root') {
        // npm run once with sudo fills the cache of root, which admin cannot see
        commands.push(asRoot('-H npm cache clean --force'));
    }
    return commands;
}

/** Whether the commands of apt and systemd fit this host */
function isDebianLike(context: DiskContext): boolean {
    return context.platform === 'linux' && !context.docker;
}

/** The packages that apt downloaded for installations and keeps */
async function scanApt(context: DiskContext, budget: Budget): Promise<CleanupCategory | null> {
    const archives = context.system?.aptArchives || '/var/cache/apt/archives';
    if (!isDebianLike(context) || !existsSync(archives)) {
        return null;
    }
    const files = (await entriesOf(archives, budget, name => name.endsWith('.deb'))).filter(
        entry => !entry.isDirectory,
    );
    const size = files.reduce((total, file) => total + file.size, 0);
    if (size < MIN_ROOT_SIZE) {
        return null;
    }
    return {
        key: 'aptCache',
        paths: [archives],
        size,
        canDelete: false,
        root: true,
        commands: [runners(context).asRoot('apt-get clean')],
    };
}

/** The journal of systemd and the rotated logs in /var/log */
async function scanSystemLogs(context: DiskContext, budget: Budget): Promise<CleanupCategory | null> {
    const varLog = context.system?.varLog || '/var/log';
    const journal = context.system?.journal || join(varLog, 'journal');
    if (!isDebianLike(context) || !existsSync(varLog)) {
        return null;
    }
    const { asRoot } = runners(context);
    let size = 0;
    let partial = false;
    const commands: string[] = [];
    const paths: string[] = [];
    if (existsSync(journal)) {
        const journalBudget = { ...budget, partial: false };
        const journalSize = await sizeOf(journal, journalBudget);
        partial ||= journalBudget.partial;
        size += Math.max(0, journalSize - JOURNAL_KEEP);
        paths.push(journal);
        commands.push(asRoot(`journalctl --vacuum-size=${JOURNAL_KEEP / 1024 / 1024}M`));
    }
    // the rotated logs: the folders that the user of ioBroker may not read are left out
    const stack: { directory: string; depth: number }[] = [{ directory: varLog, depth: 0 }];
    let rotated = 0;
    while (stack.length) {
        const { directory, depth } = stack.pop()!;
        if (directory === journal) {
            continue;
        }
        for (const entry of await entriesOfShallow(directory)) {
            if (entry.isDirectory) {
                if (depth < 3) {
                    stack.push({ directory: entry.path, depth: depth + 1 });
                }
            } else if (ROTATED_LOG.test(entry.name)) {
                rotated += entry.size;
            }
        }
    }
    if (rotated) {
        size += rotated;
        paths.push(varLog);
        commands.push(
            asRoot(
                `find ${shellQuote(varLog)} -type f \\( -name '*.gz' -o -name '*.xz' -o -name '*.[0-9]' -o -name '*.old' \\) -delete`,
            ),
        );
    }
    if (size < MIN_ROOT_SIZE && !partial) {
        return null;
    }
    return { key: 'systemLogs', paths, size, ...(partial ? { partial } : {}), canDelete: false, root: true, commands };
}

/** The entries of a folder without the sizes of the folders in it */
async function entriesOfShallow(directory: string): Promise<Entry[]> {
    let names: string[];
    try {
        names = await readdir(directory);
    } catch {
        return [];
    }
    const entries: Entry[] = [];
    for (const name of names) {
        const path = join(directory, name);
        try {
            const stats = await lstat(path);
            if (!stats.isSymbolicLink()) {
                entries.push({
                    path,
                    name,
                    mtime: stats.mtimeMs,
                    isDirectory: stats.isDirectory(),
                    size: stats.size,
                    uid: stats.uid,
                });
            }
        } catch {
            // not allowed to look at it
        }
    }
    return entries;
}

/** Packages that were installed as dependencies and that nothing needs any more, e.g. old kernels */
async function scanAutoremove(context: DiskContext): Promise<CleanupCategory | null> {
    if (!isDebianLike(context) || !context.autoremovable) {
        return null;
    }
    const packages = await context.autoremovable();
    if (!packages?.length) {
        return null;
    }
    return {
        key: 'autoremove',
        paths: [],
        size: null,
        canDelete: false,
        root: true,
        packages,
        commands: [runners(context).asRoot('apt-get autoremove --purge')],
    };
}

/** Asks apt, without root, which packages `apt-get autoremove` would remove */
export function askApt(aptGet = '/usr/bin/apt-get'): () => Promise<string[] | null> {
    return () =>
        new Promise(resolve => {
            if (!existsSync(aptGet)) {
                resolve(null);
                return;
            }
            // the output is parsed: `env` adds the language to the environment of the process
            execFile(
                '/usr/bin/env',
                ['LANG=C', 'LC_ALL=C', aptGet, '-s', 'autoremove'],
                { timeout: 15_000, windowsHide: true },
                (error, stdout) => {
                    if (error) {
                        resolve(null);
                        return;
                    }
                    resolve(
                        String(stdout)
                            .split('\n')
                            .map(line => /^Remv (\S+)/.exec(line)?.[1])
                            .filter((name): name is string => !!name),
                    );
                },
            );
        });
}

/** Commands to look first where the space went */
function lookCommands(context: DiskContext): string[] {
    const { asRoot } = runners(context);
    const join = joinFor(context);
    const folders = [
        join(context.rootDir, 'backups'),
        join(context.dataDir, 'backup-objects'),
        context.log.directory,
        join(context.npmCache || join(context.homeDir, '.npm')),
        context.dataDir,
        join(context.rootDir, 'node_modules'),
    ];
    if (isDebianLike(context)) {
        folders.push('/var/cache/apt/archives', '/var/log');
    }
    const commands = [
        `df -h ${shellQuote(context.rootDir)}`,
        asRoot(`du -sh ${folders.map(shellQuote).join(' ')} 2>/dev/null`),
        asRoot(`du -xh -d 1 ${shellQuote(context.dataDir)} 2>/dev/null | sort -h | tail -n 15`),
    ];
    if (isDebianLike(context)) {
        commands.push(asRoot('journalctl --disk-usage'));
    }
    return commands;
}

/** Whether the shell commands fit the host: not on Windows */
function hasShell(context: DiskContext): boolean {
    return context.platform !== 'win32';
}

/**
 * Looks at the disk of the host this process runs on: what can go
 *
 * @param context where things are on the host
 */
export async function scanDisk(context: DiskContext): Promise<DiskReport> {
    const now = context.now ?? Date.now();
    const budget = newBudget();
    const dataDevice = await deviceOf(context.dataDir);
    const found = [
        await scanBackups(context, 'backups', budget, dataDevice),
        await scanBackups(context, 'dbBackups', budget, dataDevice),
        await scanLogs(context, budget, now),
        await scanTmp(context, budget, now),
        await scanSystemTmp(context, budget, now, dataDevice),
        await scanNpmLeftovers(context, budget, now),
        await scanNpmCache(context, budget),
        await scanApt(context, budget),
        await scanSystemLogs(context, budget),
        await scanAutoremove(context),
    ].filter((category): category is CleanupCategory => !!category);

    let disk: DiskReport['disk'] = null;
    try {
        const info = await statfs(context.dataDir);
        disk = { size: info.blocks * info.bsize, free: info.bavail * info.bsize };
    } catch {
        // an old Node.js or a drive that does not tell
    }
    const shell = hasShell(context);
    return {
        host: context.host,
        scanned: true,
        platform: context.platform,
        docker: context.docker,
        disk,
        categories: found.map(category => ({
            ...category,
            ...(budget.partial && category.size ? { partial: true } : {}),
            commands: shell ? category.commands : [],
        })),
        look: shell ? lookCommands(context) : [],
        checkedAt: now,
    };
}

/**
 * The commands for a host whose disk admin cannot look at: the same as for this host, with the folders that its
 * object tells
 *
 * @param context where things are on that host
 * @param disk the drive of ioBroker, as js-controller reports it in `diskSize` and `diskFree`
 */
export function remoteDiskReport(context: DiskContext, disk: DiskReport['disk']): DiskReport {
    const shell = hasShell(context);
    const { asUser, asRoot } = runners(context);
    const join = joinFor(context);
    const categories: CleanupCategory[] = [];
    if (shell) {
        const backups = join(context.rootDir, 'backups');
        const dbBackups = join(context.dataDir, 'backup-objects');
        const tmp = [join(context.controllerDir, 'tmp'), join(context.rootDir, 'tmp')];
        const modules = join(context.rootDir, 'node_modules');
        categories.push(
            {
                key: 'backups',
                paths: [backups],
                size: null,
                canDelete: false,
                commands: [oldBackupsCommand(backups, '*', asUser)],
            },
            {
                key: 'dbBackups',
                paths: [dbBackups],
                size: null,
                canDelete: false,
                commands: [oldBackupsCommand(dbBackups, '*.gz', asUser)],
            },
            {
                key: 'logs',
                paths: [context.log.directory],
                size: null,
                canDelete: false,
                commands: [logsCommand(context.log.directory, context.log.prefix, asUser)],
            },
            {
                key: 'tmp',
                paths: tmp,
                size: null,
                canDelete: false,
                commands: tmp.map(directory => ifDirectory(directory, tmpCommand(directory, asUser))),
            },
            {
                key: 'systemTmp',
                paths: [context.tmpDir],
                size: null,
                canDelete: false,
                commands: [systemTmpCommand(context.tmpDir, context, asUser)],
            },
            {
                key: 'npmLeftovers',
                paths: [modules],
                size: null,
                canDelete: false,
                commands: npmLeftoverCommands(modules, asUser),
            },
            {
                key: 'npmCache',
                paths: [npmCacheDir(context)],
                size: null,
                canDelete: false,
                commands: npmCacheCommands(context),
            },
        );
        if (isDebianLike(context)) {
            categories.push(
                {
                    key: 'aptCache',
                    paths: ['/var/cache/apt/archives'],
                    size: null,
                    canDelete: false,
                    root: true,
                    commands: [asRoot('apt-get clean')],
                },
                {
                    key: 'systemLogs',
                    paths: ['/var/log/journal', '/var/log'],
                    size: null,
                    canDelete: false,
                    root: true,
                    commands: [
                        asRoot(`journalctl --vacuum-size=${JOURNAL_KEEP / 1024 / 1024}M`),
                        asRoot(
                            `find /var/log -type f \\( -name '*.gz' -o -name '*.xz' -o -name '*.[0-9]' -o -name '*.old' \\) -delete`,
                        ),
                    ],
                },
                {
                    key: 'autoremove',
                    paths: [],
                    size: null,
                    canDelete: false,
                    root: true,
                    commands: [asRoot('apt-get autoremove --purge')],
                },
            );
        }
    }
    return {
        host: context.host,
        scanned: false,
        platform: context.platform,
        docker: context.docker,
        disk,
        categories,
        look: shell ? lookCommands(context) : [],
        checkedAt: context.now ?? Date.now(),
    };
}

/**
 * Where things are on another host, from its object: js-controller writes the command it was started with, the
 * environment and the operating system there
 *
 * @param host the name of the host
 * @param obj the object `system.host.<name>`
 */
export function remoteContext(host: string, obj: ioBroker.HostObject | null | undefined): DiskContext {
    const native = (obj?.native || {}) as {
        process?: { env?: Record<string, string> };
        os?: { platform?: string; tmpdir?: string };
    };
    const platform = native.os?.platform || 'linux';
    const cmd = String((obj?.common as { cmd?: string } | undefined)?.cmd || '');
    const windows = platform === 'win32';
    const match = /(\S+?)[/\\]node_modules[/\\]iobroker\.js-controller[/\\]/.exec(cmd);
    const rootDir = match?.[1] || (windows ? 'C:\\iobroker' : '/opt/iobroker');
    const join2 = joinFor({ platform });
    const env = native.process?.env || {};
    const user = env.USER || env.LOGNAME || 'iobroker';
    return {
        host,
        platform,
        docker: false,
        rootDir,
        dataDir: join2(rootDir, 'iobroker-data'),
        controllerDir: join2(rootDir, 'node_modules', 'iobroker.js-controller'),
        log: { directory: join2(rootDir, 'log'), prefix: 'iobroker' },
        homeDir: env.HOME || (user === 'root' ? '/root' : `/home/${user}`),
        user,
        tmpDir: native.os?.tmpdir || '/tmp',
    };
}

/**
 * Deletes what the user chose on the disk of this host. Admin looks again first: only what it would propose now, or
 * offer to choose, goes; nothing that the page names on its own
 *
 * @param context where things are on this host
 * @param selection the IDs of the items to delete, by kind
 */
export async function cleanDisk(context: DiskContext, selection: CleanupSelection): Promise<CleanupResult> {
    const report = await scanDisk({ ...context, autoremovable: undefined });
    const result: CleanupResult = { freed: 0, deleted: 0, errors: [] };
    for (const category of report.categories) {
        const wanted = selection[category.key];
        if (!wanted?.length || !category.canDelete) {
            continue;
        }
        const items = new Map((category.items || []).map(item => [item.id, item]));
        for (const id of new Set(wanted)) {
            const item = items.get(id);
            if (!item) {
                continue;
            }
            try {
                await rm(item.id, { recursive: true, force: true });
                result.freed += item.size;
                result.deleted++;
            } catch (error) {
                result.errors.push(`${item.name}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
    }
    return result;
}
