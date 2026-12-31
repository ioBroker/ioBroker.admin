/**
 * What the admin adapter tells about the health of the system. The checks run there (`src/lib/health`): these are the
 * same types, the GUI only shows and repairs.
 */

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
     * `legacy`, it is the old value of js-controller on the instance itself (`hue.0`): it is deleted only if it still
     * looks like that
     */
    | { type: 'deleteStates'; instance: string; ids: string[]; before?: number; legacy?: boolean }
    /** Uninstall an adapter from a host (`iobroker del <adapter>` there), e.g. `{ host: 'raspi', adapter: 'hue' }` */
    | { type: 'uninstall'; host: string; adapter: string }
    /** Remove the menu entry (`common.adminTab`) of an instance that its adapter does not define any more */
    | { type: 'removeTab'; id: string };

/** An exact reported use of an affected ID, including its adapter-provided navigation target. */
export interface UsageLocation {
    id: string;
    where: string[];
    link?: string;
    expectedTypes?: ioBroker.ObjectType[];
    actualType?: ioBroker.ObjectType;
}

/** One finding of the deep check */
export interface Finding {
    /** Stable, for "don't report again" */
    id: string;
    check: string;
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
    /** The instance that reported the finding, for the findings that adapters report about themselves */
    instance?: string;
    /** The heading of the findings of this kind and the message, from the adapter */
    title?: ioBroker.StringOrTranslated;
    message?: ioBroker.StringOrTranslated;
    /** The icon of the adapter, a path below admin */
    icon?: string;
    /** About the objects and states that an adapter maintains: shown apart as "Adapter diagnostics", not counted in the score */
    diagnostic?: boolean;
    /** When each of the IDs was written last (`ts`), for the states without an object */
    written?: Record<string, number>;
    /** Why some of the IDs are not offered for deletion although they are old: where they are named */
    usedBy?: Record<string, UsageReason>;
}

/** Why a state counts as used: the same as `UsageReason` in `src/lib/health/audit.ts` */
export interface UsageReason {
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

/** An instance that reports its own findings (`common.supportedMessages.health`), and what it answered */
export interface AdapterHealthSource {
    instance: string;
    adapter: string;
    icon?: string;
    count: number;
    /** The findings of the adapter are switched off, so it was not asked */
    skipped?: boolean;
    notRunning?: boolean;
    timeout?: boolean;
    error?: string;
}

interface RuntimeIssue {
    id: string;
    /** The host, e.g. `system.host.home` */
    host: string;
    subject: string;
    kind: 'offline' | 'stopped' | 'controller' | 'device';
    severity: 'error' | 'warning';
    tab: 'tab-hosts' | 'tab-instances';
}

interface ModeIssue {
    id: string;
    host: string;
    subject: string;
    kind: 'mode';
    severity: 'error';
    tab: 'tab-instances';
    actual: ioBroker.InstanceMode;
    expected: ioBroker.InstanceMode;
}

/** A system notification of js-controller on the host, e.g. low disk space or an instance in a restart loop */
interface NotificationIssue {
    id: string;
    host: string;
    /** The English name of the notification category */
    subject: string;
    /** The name of the notification category in all languages */
    title?: ioBroker.StringOrTranslated;
    kind: 'notification';
    /** alert = error; notify only informs, e.g. about OS updates, and never pops up */
    severity: 'error' | 'info';
    tab: 'tab-hosts';
}

/** What the hosts and instances tell right now */
export type Issue = RuntimeIssue | ModeIssue | NotificationIssue;

/** The result of a deep check */
export interface Audit {
    findings: Finding[];
    /** When the check finished */
    checkedAt: number;
    /** Why the scripts and views could not be asked, if so */
    usagesError?: string;
    /** The names of the subjects that are objects, e.g. of the devices and enums */
    names: Record<string, ioBroker.StringOrTranslated>;
    /** The icons of the devices and categories that are reported, a path below admin or a data URL. Missing before admin 8.4.0 */
    icons?: Record<string, string>;
    /** The checks that were switched off, so their data was not read: switched on again, they need a new check */
    skipped: string[];
    /** Taken from the report before a restart of admin: without the IDs, the repairs and what was not reported */
    restored?: boolean;
    /** The instances that report their own findings. Missing before admin 8.4.0 */
    adapters?: AdapterHealthSource[];
    /** The batteries with their forecasts, not set if they are switched off. Missing before admin 8.6.0 */
    batteries?: BatteryState[];
}

/** The level of a battery and when it will be almost empty: the same as in `src/lib/health/battery.ts` */
export interface BatteryState {
    /** The state with the level in percent */
    id: string;
    /** The ID of its device */
    device: string;
    level: number;
    /** When the device reported it */
    ts: number;
    forecast: {
        result: 'date' | 'low' | 'old' | 'collecting' | 'steady' | 'unsteady' | 'rechargeable';
        /** The period in which it will be almost empty, for `date` */
        from?: number;
        to?: number;
        /** The number of days with a level that count, and the first of them */
        days: number;
        since?: number;
        /** The battery was probably changed on this day */
        changedAt?: number;
    };
}

/** When a battery is reported */
export interface BatteryLimits {
    /** Below this level it is almost empty, in percent */
    level: number;
    /** So many days before, it is reported that it will be almost empty soon */
    days: number;
}

export const DEFAULT_BATTERY: BatteryLimits = { level: 15, days: 30 };

/** The settings of the system health, for the whole system */
export interface HealthSettings {
    /** Minutes between two deep checks, 0 for only on request */
    every: number;
    /** The checks that are switched off */
    checksOff: string[];
    /** The IDs of the issues and findings that are not to be reported again */
    ignored: string[];
    /** The findings about devices that are not reported until the device is reachable again. Missing before admin 8.4.3 */
    untilBack?: string[];
    /**
     * Objects that are not reported: an ID with everything below it, or a pattern with `*` and `?`; an instance hides
     * also what is reported about it or by it. Missing before admin 8.4.0
     */
    exceptions?: string[];
    /** Send a notification when a new error is found */
    notify: boolean;
    /** How the user talks with Mio. Missing before admin 8.4.0 */
    voice?: VoiceSettings;
    /** When a battery is reported. Missing before admin 8.6.0 */
    battery?: BatteryLimits;
}

/** How the user talks with Mio */
export interface VoiceSettings {
    /** Who answers: `admin` (the AI of the system settings), or an instance of `assistant` or `pi-agent` */
    brain: string;
    /** Who makes text of the speech: `browser`, `ai` (the AI of the system settings) or an instance of `assistant` */
    stt: string;
    /** The model of the speech recognition for `ai`, empty for `whisper-1` */
    sttModel: string;
    /** The port of the HTTPS page for the microphone, when admin runs over HTTP */
    port: number;
    /** After a check, the AI sums up what the page shows. Missing before it came */
    summary?: boolean;
}

export const DEFAULT_VOICE: VoiceSettings = {
    brain: 'admin',
    stt: 'browser',
    sttModel: '',
    port: 8444,
    summary: true,
};

/** The choices for the minutes between two deep checks */
export const AUDIT_EVERY = [0, 15, 30, 60, 180, 360, 1440];

/** A change of the settings: `ignore` and `report` add to and remove from the ignored IDs */
export interface SettingsChange {
    every?: number;
    notify?: boolean;
    checksOff?: string[];
    ignore?: string[];
    report?: string[];
    /** Not reported until the device is reachable again: added to `ignored` too */
    untilBack?: string[];
    /** All exceptions, as they are to be */
    exceptions?: string[];
    voice?: Partial<VoiceSettings>;
    battery?: Partial<BatteryLimits>;
}

/** What counts now: the content of the state `admin.X.health.report` */
export interface HealthReport {
    /** When the deep check finished the last time, 0 if it did not run yet */
    checkedAt: number;
    /** 0 - 100 */
    score: number;
    /** 0 - 100 per area */
    lenses: Record<Lens, number>;
    /** How many points the score gains when all findings of one kind are repaired, by kind. Missing before admin 8.3.31 */
    gains?: Record<string, number>;
    /** The number of errors and warnings */
    problems: number;
    errors: number;
    warnings: number;
    /** Until when a host is starting, 0 if none is */
    startingUntil: number;
    /** All states were read and no problem waits for a second look */
    settled: boolean;
    issues: Issue[];
    findings: Pick<
        Finding,
        'id' | 'check' | 'lens' | 'severity' | 'subject' | 'value' | 'instance' | 'title' | 'message' | 'icon' | 'link'
    >[];
}

/** The answer of `admin:health` */
export interface HealthDetails {
    settings: HealthSettings;
    /** May the user change the settings */
    canChange: boolean;
    /** All issues of the hosts and instances, the ignored ones too, without the instances that are exceptions */
    issues: Issue[];
    /** The last deep check with all its findings, the ignored ones too */
    audit: Audit | null;
    /** A deep check is running */
    running: boolean;
    /** What counts */
    report: HealthReport;
}
