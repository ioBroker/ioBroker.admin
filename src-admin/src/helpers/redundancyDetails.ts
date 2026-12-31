/**
 * Everything js-controller knows about the copy of a redundant pair, see the host message `redundancyDetails`, and what
 * the user sees of it
 */
import { CLOCK_PROBLEM } from './redundancy';

/** How much of something the slave has already */
export interface CopyProgress {
    done: number;
    /** Everything that is needed, null if it is not known yet */
    total: number | null;
    unit: 'entries' | 'files' | 'bytes';
    /** What is copied right now */
    current?: string;
}

/** The databases of a pair */
export type DatabaseName = 'objects' | 'states' | 'files';

/** A part of the databases */
export interface DatabaseDetails {
    /** Type of the database, e.g. `jsonl` */
    type: string;
    state: 'same' | 'behind' | 'copying' | 'disconnected';
    /** Number of entries, null if it is not known */
    count: number | null;
    /** Number of changes the slave does not have yet */
    behind: number | null;
    copy?: CopyProgress;
    /** When the last change was sent */
    sentAt: number | null;
}

/** The directory of an instance */
export interface FolderDetails {
    files: number;
    size: number;
    missingFiles: number;
    missingSize: number;
}

/** An adapter on the slave */
export interface AdapterDetails {
    /** Version of the master */
    version: string | null;
    /** Version of the slave, null if it is not installed there */
    installed: string | null;
    state: 'same' | 'copying' | 'ready' | 'installing' | 'different' | 'failed';
    reason?: string;
}

/** The adapters with all their packages */
export interface PackagesDetails {
    state: 'unknown' | 'same' | 'copying' | 'ready' | 'npm' | 'failed';
    reason?: string;
    /** Number of packages of the master */
    total: number;
    /** Number of packages that are different on the slave */
    different: number;
    copy?: CopyProgress;
    adapters: Record<string, AdapterDetails>;
}

/** A host of the pair */
export interface HostDetails {
    /** Version of js-controller */
    version: string;
    /** Version of Node.js */
    node: string;
    /** Operating system and processor */
    system: string;
    /** Seconds */
    uptime: number;
    /** 1 is the load of all processors */
    load: number;
    memory: { free: number; total: number };
    disk: { free: number; total: number } | null;
}

/** The values an instance records into a database of its own host, see js-controller */
export interface RecordsProgress {
    /** `waiting`: it is missing something, but cannot get it right now */
    state: 'same' | 'copying' | 'waiting';
    /** Start of the oldest time without all values, 0 if everything is missing */
    from?: number;
    /** End of the youngest time without all values */
    to?: number;
    /** Number of states that are done */
    done?: number;
    /** Number of all states */
    total?: number;
    /** The state whose values are copied right now */
    current?: string;
    /** Number of values from the other host since the start of the instance */
    values: number;
    /** Changes by hand the other host does not know yet */
    changes?: number;
    /** Why it has to wait */
    reason?: string;
}

/** What an instance has recorded on one of the hosts */
export interface HostRecords extends RecordsProgress {
    /** ID of the instance without `system.adapter.` */
    instance: string;
    /** Address of the host */
    host: string;
}

/** Answer to the host message `redundancyDetails` */
export interface PairDetails {
    /** Clock of the master */
    time: number;
    master: string;
    slave: string;
    /** Bytes sent to the slave so far */
    bytesSent: number;
    /** Per address. The slave is missing as long as it is not connected */
    hosts: Record<string, HostDetails>;
    /** The files are missing if they are in Redis together with the objects */
    databases: Partial<Record<DatabaseName, DatabaseDetails>>;
    folders: {
        /** When the slave had everything the last time */
        copiedAt: number | null;
        progress: Record<string, FolderDetails> | null;
        /** The file that is copied right now */
        current?: string;
        notCopied: string[];
    };
    /** Missing if js-controller does not copy the backups */
    backups?: {
        dir: string;
        /** Then there is nothing to copy */
        isOnNetworkDrive: boolean;
        progress: FolderDetails | null;
        /** The backup that is copied right now */
        current?: string;
    };
    packages: PackagesDetails | null;
    /** IDs of the instances that already run on the slave */
    running: string[];
    /** Per ID of the instance and address of the host. An older js-controller does not have it */
    records?: Record<string, Record<string, RecordsProgress>>;
}

/** Something that has happened to the pair, see the state `redundancy.events` */
export interface PairEvent {
    ts: number;
    type:
        | 'master'
        | 'partner'
        | 'synchronized'
        | 'mainNetwork'
        | 'directLine'
        | 'router'
        | 'copied'
        | 'adapter'
        | 'problem';
    ok: boolean;
    host?: string;
    name?: string;
    text?: string;
    time?: number;
}

/** What the user sees of a part of the copy */
export type AreaState = 'same' | 'behind' | 'copying' | 'waiting' | 'disconnected' | 'problem';

/** Everything that is copied between the hosts */
export type AreaName = DatabaseName | 'folders' | 'adapters' | 'backups' | 'records';

/** A part of the copy */
export interface SyncArea {
    name: AreaName;
    state: AreaState;
    /** 0 to 100, null if it is not known */
    percent: number | null;
    /** What is still missing, in bytes, null if it is not known */
    missingSize: number | null;
    /** What is copied right now */
    current?: string;
    /** How many files are here already */
    files?: { done: number; total: number | null };
}

/** Text to translate with its arguments */
export type Text = [text: string, ...args: (string | number)[]];

/**
 * Get the share in percent. It is only 100 if nothing is missing
 *
 * @param done what is here
 * @param total everything
 */
export function getPercent(done: number, total: number | null): number | null {
    if (!total) {
        return total === 0 ? 100 : null;
    }
    return done >= total ? 100 : Math.max(0, Math.floor((done / total) * 100));
}

/**
 * Get the sum of all directories of the instances
 *
 * @param folders the directories
 */
export function sumFolders(folders: Record<string, FolderDetails>): FolderDetails {
    const sum: FolderDetails = { files: 0, size: 0, missingFiles: 0, missingSize: 0 };
    for (const folder of Object.values(folders)) {
        sum.files += folder.files;
        sum.size += folder.size;
        sum.missingFiles += folder.missingFiles;
        sum.missingSize += folder.missingSize;
    }
    return sum;
}

/** On a busy system some changes are always on the way. Only more than these are worth to be told */
const MAX_NORMAL_BEHIND = 20;

function getDatabaseArea(name: DatabaseName, { state, copy, behind }: DatabaseDetails): SyncArea {
    const isBytes = copy?.unit === 'bytes' && copy.total !== null;
    const isSame = state === 'same' || (state === 'behind' && (behind ?? 0) <= MAX_NORMAL_BEHIND);
    return {
        name,
        state: isSame ? 'same' : state,
        percent: copy ? getPercent(copy.done, copy.total) : isSame ? 100 : null,
        missingSize: isBytes ? copy.total! - copy.done : null,
        current: copy?.current,
        files: copy?.unit === 'files' ? { done: copy.done, total: copy.total } : undefined,
    };
}

function getFoldersArea({ progress, current }: PairDetails['folders'], isConnected: boolean): SyncArea {
    if (!isConnected || !progress) {
        return {
            name: 'folders',
            state: isConnected ? 'waiting' : 'disconnected',
            percent: null,
            missingSize: null,
        };
    }
    const { size, missingFiles, missingSize } = sumFolders(progress);
    return {
        name: 'folders',
        state: missingFiles ? 'copying' : 'same',
        percent: missingFiles ? Math.min(99, getPercent(size - missingSize, size) ?? 0) : 100,
        missingSize,
        current,
    };
}

/**
 * The backups are only shown if there is something to say about them. The slave can take over without them
 *
 * @param backups what js-controller says about them
 * @param isConnected whether the slave is connected
 */
function getBackupsArea(backups: PairDetails['backups'], isConnected: boolean): SyncArea[] {
    if (backups?.isOnNetworkDrive) {
        return [{ name: 'backups', state: 'same', percent: 100, missingSize: 0 }];
    }
    if (!isConnected || !backups?.progress) {
        return [];
    }
    const { size, missingFiles, missingSize } = backups.progress;
    const isSame = !missingFiles;
    return [
        {
            name: 'backups',
            // without a file it is not copied right now, e.g. as the disk of the slave is full
            state: isSame ? 'same' : backups.current ? 'copying' : 'problem',
            percent: isSame ? 100 : Math.min(99, getPercent(size - missingSize, size) ?? 0),
            missingSize,
            current: backups.current,
        },
    ];
}

/**
 * Get what the instances have recorded on both hosts
 *
 * @param records what js-controller says about it
 */
export function getHostRecords(records: PairDetails['records']): HostRecords[] {
    return Object.entries(records ?? {})
        .flatMap(([id, hosts]) =>
            Object.entries(hosts).map(([host, progress]) => ({
                ...progress,
                instance: id.replace(/^system\.adapter\./, ''),
                host,
            })),
        )
        .sort((a, b) => a.instance.localeCompare(b.instance) || a.host.localeCompare(b.host));
}

/**
 * The recorded values are only shown if there are databases on both hosts. The slave can take over without all of them
 *
 * @param records what js-controller says about them
 */
function getRecordsArea(records: PairDetails['records']): SyncArea[] {
    const all = getHostRecords(records);
    const copying = all.filter(({ state }) => state === 'copying');
    const [first] = copying;
    const sum = (name: 'done' | 'total'): number => copying.reduce((result, item) => result + (item[name] ?? 0), 0);
    const isWaiting = all.some(({ state }) => state === 'waiting');
    return all.length
        ? [
              {
                  name: 'records',
                  state: first ? 'copying' : isWaiting ? 'waiting' : 'same',
                  percent: first
                      ? Math.min(99, getPercent(sum('done'), sum('total') || null) ?? 0)
                      : isWaiting
                        ? null
                        : 100,
                  missingSize: null,
                  current: first && [first.instance, first.current].filter(Boolean).join(': '),
              },
          ]
        : [];
}

function getAdaptersArea(packages: PackagesDetails | null, isConnected: boolean): SyncArea {
    const area: SyncArea = { name: 'adapters', state: 'waiting', percent: null, missingSize: null };
    if (!isConnected || !packages || packages.state === 'unknown') {
        return { ...area, state: isConnected ? 'waiting' : 'disconnected' };
    }
    const { state, copy, adapters } = packages;
    const states = Object.values(adapters).map(adapter => adapter.state);
    if (state === 'failed' || states.includes('failed')) {
        return { ...area, state: 'problem' };
    }
    if (state === 'copying' || states.includes('installing')) {
        const isKnown = !!copy && copy.total !== null;
        return {
            ...area,
            state: 'copying',
            percent: copy ? getPercent(copy.done, copy.total) : null,
            missingSize: isKnown ? copy.total! - copy.done : null,
            current: copy?.current,
        };
    }
    return state === 'ready' ? area : { ...area, state: 'same', percent: 100 };
}

/**
 * Get everything that is copied, and how far it is
 *
 * @param details what js-controller says
 */
export function getSyncAreas(details: PairDetails): SyncArea[] {
    const { databases, folders, packages, backups, records, hosts, slave } = details;
    const isConnected = slave in hosts;
    return [
        ...(['objects', 'states', 'files'] as const).flatMap(name => {
            const database = databases[name];
            return database ? [getDatabaseArea(name, database)] : [];
        }),
        getFoldersArea(folders, isConnected),
        getAdaptersArea(packages, isConnected),
        ...getBackupsArea(backups, isConnected),
        ...getRecordsArea(records),
    ];
}

/** The order in which a state is worth to be told */
const IMPORTANCE: AreaState[] = ['disconnected', 'problem', 'copying', 'waiting', 'behind', 'same'];

/**
 * Get the area that says how the whole copy is
 *
 * @param areas all areas
 */
export function getMainArea(areas: SyncArea[]): SyncArea {
    return [...areas].sort((a, b) => IMPORTANCE.indexOf(a.state) - IMPORTANCE.indexOf(b.state))[0];
}

/** Names of the areas to translate */
export const AREA_NAMES: Record<AreaName, string> = {
    objects: 'Objects',
    states: 'States',
    files: 'Files',
    folders: 'Directories of the instances',
    adapters: 'Adapters',
    backups: 'Backups',
    records: 'Recorded values',
};

/** What js-controller says. The parts in brackets are the arguments of the text to translate */
const REASONS: [pattern: RegExp, text: string][] = [
    [/^The user moves the role$/, 'The user moves the role'],
    [/^The other host gives its role away$/, 'The other host gives its role away'],
    [/^The master does not answer$/, 'The master does not answer'],
    [/^This host has the best data$/, 'This host has the best data'],
    [/^No other host found$/, 'No other host found'],
    [/^No other host found, it may have newer data$/, 'No other host found, it may have newer data'],
    [/^the device (.+) is not connected$/, 'The device %s is not connected'],
    [/^(?:the adapter .+ |it )?is not installed$/, 'It is not installed'],
    [
        /^version (.+) of the adapter is installed, but the master has (.+)$/,
        'Version %s is installed, but the master has %s',
    ],
    [/^the slave has version (.+), the master (.+)$/, 'The slave has version %s, the master %s'],
    [/^version (.+) is being installed$/, 'Version %s is being installed'],
    [/^cannot install version (.+?): (.+)$/s, 'Version %s cannot be installed: %s'],
    [/^the file is too large to be copied \((.+)\)$/, 'The file is too large to be copied (%s)'],
    [/^there is not enough space for the backup \((.+)\)$/, 'There is not enough space for the backup (%s)'],
    [
        /^it is on a network drive on this host, but not on the master$/,
        'It is on a network drive on the slave, but not on the master',
    ],
    [
        /^only works on (.+), so it does not run while that is the slave$/,
        'Only works on %s, so it does not run while that is the slave',
    ],
    [
        /^needs packages of the operating system that are not installed: (.+)$/,
        'Needs packages of the operating system that are not installed: %s',
    ],
    [/^The packages cannot be copied: (.+)$/s, 'The packages cannot be copied: %s'],
    [
        /^another device with the hardware address (.+) uses this address too$/,
        'Another device with the hardware address %s uses this address too. Give that device another address.',
    ],
    [
        /^the clock of the slave is (.+) behind the one of the master$/,
        'The clock of the slave is %s behind the one of the master. Check the time synchronization (NTP) of both hosts.',
    ],
    [
        /^the clock of the slave is (.+) ahead of the one of the master$/,
        'The clock of the slave is %s ahead of the one of the master. Check the time synchronization (NTP) of both hosts.',
    ],
    [
        /^not the same processor: (.+) here, (.+) on the master$/,
        'Not the same processor: %s on the slave, %s on the master',
    ],
    [
        /^not the same version of Node\.js: (.+) here, (.+) on the master$/,
        'Not the same version of Node.js: %s on the slave, %s on the master',
    ],
    [
        /^not the same version of the C library: (.+) here, (.+) on the master$/,
        'Not the same version of the C library: %s on the slave, %s on the master',
    ],
    [
        /^not the same js-controller: (.+) here, (.+) on the master$/,
        'Not the same js-controller: %s on the slave, %s on the master',
    ],
    [/^it has ended with (.+)$/s, 'It has ended with %s'],
    [/^(.+), it is not in the data directory$/, '%s is not in the data directory'],
    [/^(.+), it is a link$/, '%s is a link'],
    [/^The instance (?:does not run there|has ended)$/, 'The instance does not run on the other host'],
    [/^The other host is not connected$/, 'The other host is not connected'],
    [/^The connection to the other host was interrupted$/, 'The connection to the other host was interrupted'],
    [/^The database is not connected$/, 'The database of this host is not connected'],
    [/^It does not answer$/, 'The instance does not answer on the other host'],
];

/**
 * Get the text to translate for something js-controller says
 *
 * @param reason what it says, in English
 * @returns the text with its arguments. If it is not known, the text itself
 */
export function describeReason(reason: string): Text {
    for (const [pattern, text] of REASONS) {
        const match = pattern.exec(reason);
        if (match) {
            return [text, ...match.slice(1)];
        }
    }
    return [reason];
}

const EVENT_TEXTS: Record<
    Exclude<PairEvent['type'], 'copied' | 'adapter' | 'problem'>,
    [ok: string, failed: string]
> = {
    master: ['%s is the master now', '%s is not the master anymore'],
    partner: ['%s answers', '%s does not answer anymore'],
    synchronized: ['%s can take over', '%s cannot take over right now'],
    mainNetwork: ['%s answers in the main network again', '%s does not answer in the main network'],
    directLine: ['%s answers on the direct line again', '%s does not answer on the direct line'],
    router: ['%s sees the router again', '%s does not see the router'],
};

/**
 * Say what has happened
 *
 * @param event the event
 * @returns the texts, one sentence after another. A text without a translation is shown as it is
 */
export function describeEvent(event: PairEvent): Text[] {
    const { type, ok, host = '', name = '', text = '', time = 0 } = event;
    switch (type) {
        case 'copied':
            return [
                [
                    '%s has got a whole copy: %s, %s',
                    host,
                    AREA_NAMES[name as AreaName] ?? name,
                    time < 1_000 ? `${time} ms` : `${(time / 1_000).toFixed(1)} s`,
                ],
            ];
        case 'adapter':
            return [['%s has the adapter %s in version %s', host, name, text]];
        case 'problem':
            if (name === CLOCK_PROBLEM) {
                return ok
                    ? [['The clocks of both hosts show the same time again']]
                    : [['The clocks of both hosts show a different time'], describeReason(text)];
            }
            return [[ok ? 'Works again on %s: %s' : 'Problem on %s: %s', host, name], describeReason(text)];
        default: {
            const reason = type === 'master' && text ? [describeReason(text)] : [];
            return [[EVENT_TEXTS[type][ok ? 0 : 1], host], ...reason];
        }
    }
}

/**
 * Read the events
 *
 * @param val value of the state
 */
export function parseEvents(val: unknown): PairEvent[] {
    try {
        const events: unknown = JSON.parse(String(val));
        return Array.isArray(events) ? (events as PairEvent[]) : [];
    } catch {
        return [];
    }
}

/** A look at the number of sent bytes */
export interface SpeedSample {
    time: number;
    bytesSent: number;
}

/** The speed is the average of the last seconds, in ms */
const SPEED_TIME = 4_000;

/**
 * Remember how much was sent, but only as long as it is needed
 *
 * @param samples the former looks, the oldest one first
 * @param sample the new one
 */
export function addSample(samples: SpeedSample[], sample: SpeedSample): SpeedSample[] {
    const last = samples[samples.length - 1];
    if (last && (sample.time < last.time || sample.bytesSent < last.bytesSent)) {
        // another host is the master now
        return [sample];
    }
    return [...samples.filter(({ time }) => sample.time - time <= SPEED_TIME), sample];
}

/**
 * Get how fast the master sends
 *
 * @param samples the last looks at the number of sent bytes
 * @returns bytes per second, null if it is not known yet
 */
export function getSpeed(samples: SpeedSample[]): number | null {
    const [first, last] = [samples[0], samples[samples.length - 1]];
    return first && last && last.time > first.time
        ? ((last.bytesSent - first.bytesSent) * 1_000) / (last.time - first.time)
        : null;
}
