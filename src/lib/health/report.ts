/**
 * What the system health reports: the settings that an administrator made, which findings count, the score, and the
 * texts of the notification. Pure functions, so they can be tested without a database.
 */
import { ADAPTER_CHECK_PREFIX } from './adapters';
import { DEFAULT_BATTERY, score, type Audit, type BatteryLimits, type Finding, type Lens } from './audit';
import type { Issue } from './checks';

/** The settings of the system health, for the whole system. In `native` of the object `admin.X.health` */
export interface HealthSettings {
    /** Minutes between two deep checks, 0 for only on request */
    every: number;
    /** The checks that are switched off */
    checksOff: string[];
    /** The IDs of the issues and findings that are not to be reported again */
    ignored: string[];
    /**
     * The IDs of the findings about devices that are not reported until the device is reachable again, and of the
     * issues about instances that are not reported until the instance is online again. They are in `ignored` too.
     * Missing before admin 8.4.3
     */
    untilBack: string[];
    /**
     * Objects that are not reported: an ID with everything below it, or a pattern with `*` and `?`, e.g.
     * `0_userdata.0.config.*`. An instance (`shelly.0`) hides also what is reported about it or by it
     */
    exceptions: string[];
    /** Send a notification when a new error is found */
    notify: boolean;
    /** How the user talks with Mio. Missing before admin 8.4.0 */
    voice: VoiceSettings;
    /** When a battery is reported. Missing before admin 8.6.0 */
    battery: BatteryLimits;
}

/** How the user talks with Mio */
export interface VoiceSettings {
    /** Who answers: `admin` (the AI of the system settings), or an instance of `assistant` or `pi-agent` */
    brain: string;
    /**
     * Who makes text of the speech: `browser` (the speech recognition of the browser), `ai` (the endpoint of the AI of
     * the system settings, OpenAI compatible) or an instance of `assistant`
     */
    stt: string;
    /** The model of the speech recognition for `ai`, empty for `whisper-1` */
    sttModel: string;
    /** The port of the HTTPS page for the microphone, when admin itself runs over HTTP */
    port: number;
    /** After a check, the AI sums up what the page shows (only when there are findings) */
    summary: boolean;
}

/** The choices for the minutes between two deep checks */
export const AUDIT_EVERY = [0, 15, 30, 60, 180, 360, 1440];

export const DEFAULT_VOICE: VoiceSettings = {
    brain: 'admin',
    stt: 'browser',
    sttModel: '',
    port: 8444,
    summary: true,
};

export const DEFAULT_SETTINGS: HealthSettings = {
    every: 60,
    checksOff: [],
    ignored: [],
    untilBack: [],
    exceptions: [],
    notify: true,
    voice: DEFAULT_VOICE,
    battery: DEFAULT_BATTERY,
};

const BRAIN = /^(admin|assistant\.\d+|pi-agent\.\d+)$/;
const STT = /^(browser|ai|assistant\.\d+)$/;

/** The settings of the voice from `native`, with the defaults for what is missing or wrong */
function readVoice(saved: unknown): VoiceSettings {
    const voice = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof VoiceSettings, unknown>>;
    const port = Number(voice.port);
    return {
        brain: typeof voice.brain === 'string' && BRAIN.test(voice.brain) ? voice.brain : DEFAULT_VOICE.brain,
        stt: typeof voice.stt === 'string' && STT.test(voice.stt) ? voice.stt : DEFAULT_VOICE.stt,
        sttModel: typeof voice.sttModel === 'string' ? voice.sttModel.trim().slice(0, 100) : '',
        port: Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_VOICE.port,
        summary: voice.summary !== false,
    };
}

/** The limits of the batteries from `native`, with the defaults for what is missing or wrong */
function readBattery(saved: unknown): BatteryLimits {
    const battery = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof BatteryLimits, unknown>>;
    const read = (value: unknown, min: number, max: number, def: number): number =>
        typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : def;
    return {
        level: read(battery.level, 1, 50, DEFAULT_BATTERY.level),
        days: read(battery.days, 1, 365, DEFAULT_BATTERY.days),
    };
}

/** At most this many findings are kept as "don't report again": the oldest go first */
const MAX_IGNORED = 5000;

/** At most this many exceptions */
const MAX_EXCEPTIONS = 500;

function strings(value: unknown): string[] {
    return Array.isArray(value)
        ? [...new Set(value.filter((item): item is string => typeof item === 'string' && !!item))]
        : [];
}

/** The settings from `native` of the object, with the defaults for what is missing or wrong */
export function readSettings(native: unknown): HealthSettings {
    const saved = (native && typeof native === 'object' ? native : {}) as Partial<
        Record<keyof HealthSettings, unknown>
    >;
    return {
        every:
            typeof saved.every === 'number' && AUDIT_EVERY.includes(saved.every) ? saved.every : DEFAULT_SETTINGS.every,
        checksOff: strings(saved.checksOff),
        ignored: strings(saved.ignored).slice(-MAX_IGNORED),
        untilBack: strings(saved.untilBack).slice(-MAX_IGNORED),
        exceptions: strings(
            Array.isArray(saved.exceptions)
                ? saved.exceptions.map(item => (typeof item === 'string' ? item.trim() : item))
                : [],
        ).slice(0, MAX_EXCEPTIONS),
        notify: saved.notify !== false,
        voice: readVoice(saved.voice),
        battery: readBattery(saved.battery),
    };
}

/** A change of the settings. `ignore` and `report` add to and remove from the ignored IDs, so two pages do not undo each other */
export interface SettingsChange {
    every?: number;
    notify?: boolean;
    checksOff?: string[];
    ignore?: string[];
    report?: string[];
    /** Not reported until the device is reachable again: added to `ignored` too */
    untilBack?: string[];
    /** The devices are reachable again: removed from `untilBack` and from `ignored` */
    back?: string[];
    /** All exceptions, as they are to be */
    exceptions?: string[];
    voice?: Partial<VoiceSettings>;
    battery?: Partial<BatteryLimits>;
}

export function changeSettings(settings: HealthSettings, change: SettingsChange): HealthSettings {
    const report = strings(change.report);
    const ignore = strings(change.ignore);
    const untilBack = strings(change.untilBack);
    // only what waits for its device: a finding that is not reported for good stays so
    const back = strings(change.back).filter(id => settings.untilBack.includes(id));
    const changed = [...report, ...ignore, ...untilBack, ...back];
    return readSettings({
        every: change.every ?? settings.every,
        notify: change.notify ?? settings.notify,
        checksOff: change.checksOff ?? settings.checksOff,
        ignored: [...settings.ignored.filter(id => !changed.includes(id)), ...ignore, ...untilBack],
        untilBack: [...settings.untilBack.filter(id => !changed.includes(id)), ...untilBack],
        exceptions: change.exceptions ?? settings.exceptions,
        voice: { ...settings.voice, ...(change.voice && typeof change.voice === 'object' ? change.voice : {}) },
        battery: {
            ...settings.battery,
            ...(change.battery && typeof change.battery === 'object' ? change.battery : {}),
        },
    });
}

/** The checks whose findings can wait until the device is reachable again */
export const UNTIL_BACK_CHECKS: string[] = ['unreachable', 'silent'];

/**
 * The findings that waited until their device is reachable again and are not in the deep check any more: they are
 * reported again from now on. A finding is released only if `canJudge` tells that its absence means something, e.g.
 * that the instance of the device runs.
 *
 * @param settings the settings
 * @param findings all findings of the deep check that just finished
 * @param canJudge whether the absence of the finding with this ID tells that the device is back
 * @returns the new settings, or null if nothing changed
 */
export function releaseRecovered(
    settings: HealthSettings,
    findings: Pick<Finding, 'id'>[],
    canJudge: (id: string) => boolean,
): HealthSettings | null {
    const found = new Set(findings.map(finding => finding.id));
    const back = settings.untilBack.filter(id => !found.has(id) && canJudge(id));
    return back.length ? changeSettings(settings, { back }) : null;
}

/** The instance of the device of a finding that can wait until the device is back, e.g. `zigbee.0`, or null */
export function untilBackInstance(id: string): string | null {
    const slash = id.indexOf('/');
    if (slash < 0 || !UNTIL_BACK_CHECKS.includes(id.slice(0, slash))) {
        return null;
    }
    return /^[^.]+\.\d+(?=\.)/.exec(id.slice(slash + 1))?.[0] || null;
}

/**
 * Whether the absence of a finding tells that its device is back, for {@link releaseRecovered}: the instance of the
 * device runs and is connected, no host is starting, the check ran and the device is not an exception
 *
 * @param settings the settings
 * @param skipped the checks that the deep check skipped
 * @param startingUntil until when a host is starting, 0 if none is
 * @param running the instances that are enabled, alive and not disconnected from their devices
 */
export function recoveryJudge(
    settings: HealthSettings,
    skipped: string[],
    startingUntil: number,
    running: Set<string>,
): (id: string) => boolean {
    const excepted = exceptionTest(settings.exceptions);
    return id => {
        const instance = untilBackInstance(id);
        const check = id.slice(0, id.indexOf('/'));
        const device = id.slice(id.indexOf('/') + 1);
        return (
            !startingUntil &&
            !!instance &&
            running.has(instance) &&
            !skipped.includes(check) &&
            !settings.checksOff.includes(check) &&
            !excepted(device) &&
            !excepted(instance)
        );
    };
}

/** What the states of the instances, the hosts and their notifications tell right now, for all hosts */
export interface Live {
    issues: Issue[];
    /** Not all states could be read */
    incomplete: boolean;
    /** A problem is waiting for a second look, e.g. a short disconnect during a restart */
    pending: boolean;
    /** Until when a host is starting, 0 if none is: its instances are judged from then on */
    startingUntil: number;
}

/** A finding as the state `health.report` lists it: without the IDs and the repair, with the texts of an adapter */
export type FindingSummary = Pick<
    Finding,
    | 'id'
    | 'check'
    | 'lens'
    | 'severity'
    | 'subject'
    | 'value'
    | 'instance'
    | 'title'
    | 'message'
    | 'icon'
    | 'link'
    | 'diagnostic'
>;

/** What counts now: the content of the state `health.report`, for the GUI, scripts and visualizations */
export interface HealthReport {
    /** When the deep check finished the last time, 0 if it did not run yet */
    checkedAt: number;
    /** 0 - 100 */
    score: number;
    /** 0 - 100 per area */
    lenses: Record<Lens, number>;
    /** How many points the score gains when all findings of one kind are repaired, by kind; only kinds that gain */
    gains: Record<string, number>;
    /** The number of errors and warnings */
    problems: number;
    errors: number;
    warnings: number;
    /** Until when a host is starting, 0 if none is */
    startingUntil: number;
    /** All states were read and no problem waits for a second look */
    settled: boolean;
    /** The problems of the hosts and instances right now */
    issues: Issue[];
    /** What the last deep check found */
    findings: FindingSummary[];
}

/** The issues that count: a host that is offline cannot be switched off, without it nothing else can be checked */
export function activeIssues(issues: Issue[], settings: HealthSettings): Issue[] {
    return issuesWithoutExceptions(issues, settings.exceptions).filter(
        issue =>
            (issue.kind === 'offline' || !settings.checksOff.includes(issue.kind)) &&
            !settings.ignored.includes(issue.id),
    );
}

/** Whether an ID is one of the exceptions: the ID itself with everything below it, or a pattern with `*` and `?` */
export function exceptionTest(exceptions: string[]): (id: string) => boolean {
    const tests = exceptions.map((exception): ((id: string) => boolean) => {
        if (/[*?]/.test(exception)) {
            const regex = new RegExp(
                `^${exception
                    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
                    .replace(/\*/g, '.*')
                    .replace(/\?/g, '.')}$`,
            );
            return id => regex.test(id);
        }
        return id => id === exception || id.startsWith(`${exception}.`);
    });
    return id => tests.some(test => test(id));
}

/** The kinds of the live issues that are about an instance: their subject is its ID, e.g. `shelly.0` */
const INSTANCE_ISSUES: string[] = ['stopped', 'controller', 'device', 'mode'];

/** The live issues without those about an instance that is an exception, e.g. `shelly.0` or `shelly.*` */
export function issuesWithoutExceptions<T extends Issue>(issues: T[], exceptions: string[]): T[] {
    if (!exceptions.length) {
        return issues;
    }
    const excepted = exceptionTest(exceptions);
    return issues.filter(issue => !INSTANCE_ISSUES.includes(issue.kind) || !excepted(issue.subject));
}

/** The repair of a finding without the exceptions: nothing that is excepted is deleted, also not with its parent */
function fixWithout(
    fix: Finding['fix'],
    ids: string[],
    excepted: (id: string) => boolean,
    removed: string[],
): Finding['fix'] {
    const keeps = (id: string): boolean => !excepted(id) && !removed.some(other => other.startsWith(`${id}.`));
    switch (fix?.type) {
        case 'delete': {
            const remaining = fix.ids.every(keeps) ? fix.ids : ids.filter(keeps);
            return remaining.length ? { type: 'delete', ids: remaining } : undefined;
        }
        case 'enumMembers':
        case 'sceneMembers': {
            const remove = fix.remove.filter(id => !excepted(id));
            return remove.length ? { ...fix, remove } : undefined;
        }
        case 'customs':
        case 'deleteStates': {
            const remaining = fix.ids.filter(id => !excepted(id));
            return remaining.length ? { ...fix, ids: remaining } : undefined;
        }
        default:
            return fix;
    }
}

/**
 * The findings without the exceptions: a finding about one of them is left out, and so are the excepted IDs of a
 * finding, also from its count and its repair. An instance that is an exception hides also the findings that it
 * reported itself and the objects that its scripts or views use, but that do not exist
 */
export function applyExceptions<T extends Finding>(findings: T[], exceptions: string[]): T[] {
    if (!exceptions.length) {
        return findings;
    }
    const excepted = exceptionTest(exceptions);
    const result: T[] = [];
    for (const finding of findings) {
        if (
            excepted(finding.subject) ||
            (finding.instance && excepted(finding.instance)) ||
            // the instance that runs the script or shows the view
            ((finding.check === 'missingUsage' || finding.check === 'wrongUsageType') &&
                finding.value &&
                excepted(finding.value))
        ) {
            continue;
        }
        const ids = finding.ids?.filter(id => !excepted(id));
        if (!ids || !finding.ids || ids.length === finding.ids.length) {
            result.push(finding);
            continue;
        }
        if (!ids.length) {
            continue;
        }
        const count = String(finding.ids.length);
        const value =
            finding.value === count || finding.value?.startsWith(`${count}|`)
                ? `${ids.length}${finding.value.slice(count.length)}`
                : finding.value;
        const removed = finding.ids.filter(excepted);
        const usageLocations = finding.usageLocations?.filter(location => !excepted(location.id));
        // The parent link remains the existing shortcut unless it points specifically at an excepted usage.
        const link =
            finding.link &&
            finding.usageLocations?.some(location => location.link === finding.link && excepted(location.id)) &&
            !usageLocations?.some(location => location.link === finding.link)
                ? usageLocations?.find(location => location.link)?.link
                : finding.link;
        result.push({
            ...finding,
            ids,
            value,
            ...(finding.usageLocations ? { usageLocations, link } : {}),
            fix: fixWithout(finding.fix, ids, excepted, removed),
        });
    }
    return result;
}

/** The findings that count: while a host starts, its devices may not be reachable yet */
export function activeFindings(findings: Finding[], settings: HealthSettings, starting: boolean): Finding[] {
    return applyExceptions(findings, settings.exceptions).filter(
        finding =>
            !settings.checksOff.includes(finding.check) &&
            // an adapter switched off after the deep check
            !(
                finding.instance &&
                settings.checksOff.includes(`${ADAPTER_CHECK_PREFIX}${finding.instance.replace(/\.\d+$/, '')}`)
            ) &&
            !settings.ignored.includes(finding.id) &&
            !(starting && finding.check === 'unreachable'),
    );
}

/**
 * The score and the numbers of what counts. An offline host keeps the score below 20 if instances should run on it:
 * a host object that was left behind is an error, but no reason for that.
 */
export function buildReport(
    live: Live,
    audit: Audit | null,
    settings: HealthSettings,
    daemons: Set<string>,
): HealthReport {
    const issues = activeIssues(live.issues, settings);
    const findings = activeFindings(audit?.findings || [], settings, !!live.startingUntil);
    // what an adapter has to repair in its own objects is listed, but does not count
    const counted = findings.filter(finding => !finding.diagnostic);
    const all = [
        ...issues.map((issue): Pick<Finding, 'lens' | 'severity'> & { check: string } => ({
            check: issue.kind,
            lens: 'running',
            severity: issue.severity,
        })),
        ...counted,
    ];
    const offline = issues.some(issue => issue.kind === 'offline' && daemons.has(issue.host));
    const health = score(all, offline);
    const gains: Record<string, number> = {};
    for (const check of new Set(all.map(item => item.check))) {
        const rest = all.filter(item => item.check !== check);
        const gain = score(rest, check !== 'offline' && offline).total - health.total;
        if (gain > 0) {
            gains[check] = gain;
        }
    }
    const errors = all.filter(item => item.severity === 'error').length;
    const warnings = all.filter(item => item.severity === 'warning').length;
    return {
        checkedAt: audit?.checkedAt || 0,
        score: health.total,
        lenses: health.lenses,
        gains,
        problems: errors + warnings,
        errors,
        warnings,
        startingUntil: live.startingUntil,
        settled: !live.incomplete && !live.pending,
        issues,
        findings: findings.map(
            ({ id, check, lens, severity, subject, value, instance, title, message, icon, link, diagnostic }) =>
                // only an adapter knows the texts of its findings: without them, they could not be shown after a restart
                instance
                    ? { id, check, lens, severity, subject, value, instance, title, message, icon, link }
                    : { id, check, lens, severity, subject, value, ...(diagnostic ? { diagnostic } : {}) },
        ),
    };
}

/** The title of every kind of finding, in English: the key of its translation */
export const CHECK_TITLES: Record<string, string> = {
    offline: 'Hosts that are offline',
    stopped: 'Enabled instances that are not running',
    controller: 'Instances without a connection to the controller',
    device: 'Instances without a connection to their device or service',
    mode: 'Instances with an unsupported mode',
    debugLog: 'Instances that log at level debug',
    notification: 'System notifications of the host',
    aliasNoTarget: 'Aliases without a target',
    aliasMissingTarget: 'Aliases that point to objects that do not exist',
    missingUsage: 'Scripts and views that use objects that do not exist',
    wrongUsageType: 'References to objects of the wrong type',
    sceneMissingMember: 'Scenes with objects that do not exist',
    instanceNoAdapter: 'Instances whose adapter is not installed',
    instanceUnknownHost: 'Instances on a host that does not exist',
    scriptUnknownEngine: 'Scripts in a javascript instance that does not exist',
    defaultHistoryMissing: 'Default history is an instance that does not exist',
    portConflict: 'Servers on the same port',
    invalidIds: 'IDs with characters that are not allowed',
    stateWithChildren: 'Data points with objects below them',
    unreachable: 'Devices that cannot be reached',
    lowBattery: 'Almost empty batteries',
    batterySoon: 'Batteries that will be almost empty soon',
    silent: 'Sensors that have not reported for more than a day',
    unconfirmed: 'Commands that the device has not confirmed',
    weakSignal: 'Devices with a weak radio signal',
    unusedState: 'Own data points that nothing uses',
    bigValue: 'Data points with very big values',
    plainSecret: 'Passwords and keys in plain text in data points',
    noAuth: 'Access in the network without a password',
    nodeOld: 'Node.js without security updates',
    certificateExpiring: 'Certificates that end soon',
    certificateExpired: 'Certificates that have ended',
    noHttps: 'Logins without HTTPS',
    databaseOpen: 'Databases open in the network',
    defaultPassword: 'The default password of the user admin',
    noBackup: 'No backup',
    oldBackup: 'Old backup',
    failedBackup: 'Failed backup',
    enumMissingMember: 'Enums with objects that do not exist',
    enumEmpty: 'Empty rooms and functions',
    orphanObjects: 'Objects of deleted instances',
    customMissingInstance: 'Settings of deleted instances in objects',
    namespaceNoAdapter: 'Objects of adapters that are not installed',
    obsoleteTab: 'Menu entries that the adapter no longer has',
    adapterNoInstance: 'Adapters without an instance',
    missingParents: 'Missing folders and channels above objects',
    stateNoObject: 'States without an object',
    legacyInstanceState: 'Old values of js-controller on instances',
};

/** One error for the notification */
export interface NewError {
    id: string;
    check: string;
    subject: string;
    /** The heading of the findings of an adapter */
    title?: ioBroker.StringOrTranslated;
}

/**
 * The text of the notification about new errors: one line per error, with the kind and what it is about. The names
 * of the objects are in the language of the system.
 *
 * @param errors the new errors
 * @param names the names of the subjects that are objects
 * @param lang the language of the system
 * @param translate translates a title of `CHECK_TITLES` into the language of the system
 */
export function notificationText(
    errors: NewError[],
    names: Record<string, ioBroker.StringOrTranslated>,
    lang: ioBroker.Languages,
    translate: (text: string) => string,
): string {
    return errors
        .map(error => {
            const name = names[error.subject];
            const label = (typeof name === 'object' ? name[lang] || name.en : name) || error.subject;
            const title =
                typeof error.title === 'object'
                    ? error.title[lang] || error.title.en || Object.values(error.title)[0]
                    : error.title || translate(CHECK_TITLES[error.check] || error.check);
            return `${title}: ${label}`;
        })
        .join('\n');
}
