/**
 * What js-controller and the instances tell right now: hosts that are offline, instances that do not run or have no
 * connection, and the system notifications of the hosts. Pure functions of what was read, so they can be tested without
 * a database; `monitor.ts` reads the states.
 */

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
export interface NotificationIssue {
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

export type Issue = RuntimeIssue | ModeIssue | NotificationIssue;

/** The part of the notification answer of a host that is read here (scope "system" only) */
export interface SystemNotifications {
    system?: {
        categories?: Record<
            string,
            {
                name?: ioBroker.StringOrTranslated;
                severity?: string;
                instances?: Record<string, { messages?: unknown[] } | undefined>;
            }
        >;
    };
}

export interface Inspection {
    daemons: string[];
    modeIssues: ModeIssue[];
}

export interface Report {
    issues: Issue[];
    incomplete: boolean;
    retryAt?: number;
    /** The host has just started: its instances are judged from then on */
    startingUntil?: number;
}

export type Values = Map<string, Pick<ioBroker.State, 'val' | 'lc'>>;

/** Compare the installed adapter's supported modes before checking whether a process should be alive. */
export function inspectInstances(
    host: string,
    objects: Record<string, ioBroker.InstanceObject>,
    adapters: Record<string, ioBroker.AdapterObject>,
): Inspection {
    const daemons: string[] = [];
    const modeIssues: ModeIssue[] = [];
    for (const { _id, common, native } of Object.values(objects)) {
        if (!common?.enabled || `system.host.${common.host}` !== host || (common.webExtension && native?.webInstance)) {
            continue;
        }
        const id = _id.replace(/^system\.adapter\./, '');
        const adapter = adapters[_id.replace(/\.\d+$/, '')]?.common;
        // The global adapter object may describe a different version on another host.
        if (
            adapter?.mode &&
            common.mode &&
            (!adapter.version || !common.version || adapter.version === common.version) &&
            common.mode !== adapter.mode &&
            !adapter.availableModes?.includes(common.mode)
        ) {
            modeIssues.push({
                id: `${host}/mode/${id}/${common.mode}/${adapter.mode}`,
                host,
                subject: id,
                kind: 'mode',
                severity: 'error',
                tab: 'tab-instances',
                actual: common.mode,
                expected: adapter.mode,
            });
        } else if (common.mode === 'daemon' && !common.onlyWWW) {
            daemons.push(id);
        }
    }
    return { daemons: daemons.sort(), modeIssues };
}

/**
 * The system notifications of js-controller for the host, e.g. low disk space: js-controller checks the disk
 * itself and shows the same problem in the hosts tab, so it is not checked a second time here.
 * The other scopes are counted by the bell of the app bar.
 */
export function notificationIssues(host: string, result: SystemNotifications | null | undefined): NotificationIssue[] {
    return Object.entries(result?.system?.categories || {})
        .filter(([, category]) => Object.values(category.instances || {}).some(instance => instance?.messages?.length))
        .map(([name, category]) => ({
            id: `${host}/notification/${name}`,
            host,
            subject: (typeof category.name === 'object' ? category.name.en : category.name) || name,
            title: category.name,
            kind: 'notification',
            severity: category.severity === 'alert' ? 'error' : 'info',
            tab: 'tab-hosts',
        }));
}

const ORDER: Record<Issue['severity'], number> = { error: 0, warning: 1, info: 2 };

/** Adds the notifications to the report of the states. An offline host explains everything, its notifications cannot be read. */
export function withNotifications(report: Report | null, notifications: NotificationIssue[]): Report | null {
    if (!report || !notifications.length || report.issues.some(issue => issue.kind === 'offline')) {
        return report;
    }
    return {
        ...report,
        issues: [...report.issues, ...notifications].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]),
    };
}

export function stateIds(host: string, instances: string[]): string[] {
    return [
        `${host}.alive`,
        `${host}.uptime`,
        ...instances.flatMap(id => [
            `system.adapter.${id}.alive`,
            `system.adapter.${id}.connected`,
            `${id}.info.connection`,
        ]),
    ];
}

/** The issues of an instance that can wait until the instance is online again */
const ONLINE_ISSUE = /^system\.host\.[^/]+\/(stopped|controller|device)\/([^/]+\.\d+)$/;

/** An instance is online again when it is so for this long: a short connection during a start does not count */
export const ONLINE_AFTER = 60_000;

/**
 * Whether the instance of an issue is online again: it runs, and it is connected to what the issue missed. An instance
 * that is disabled or whose states are not known is not.
 *
 * @param issueId the ID of the issue, e.g. `system.host.home/device/tuya.0`
 * @param states the states of the hosts and instances
 * @param now the time
 */
export function isOnlineAgain(issueId: string, states: Values, now: number): boolean {
    const [, kind, instance] = ONLINE_ISSUE.exec(issueId) || [];
    if (!instance) {
        return false;
    }
    const needed = [`system.adapter.${instance}.alive`];
    if (kind !== 'stopped') {
        needed.push(`system.adapter.${instance}.connected`);
    }
    if (kind === 'device') {
        needed.push(`${instance}.info.connection`);
    }
    return needed.every(id => {
        const state = states.get(id);
        return !!state?.val && now - (state.lc || 0) >= ONLINE_AFTER;
    });
}

/** After a start of the host, its instances start one after another: at least this long nothing is judged */
export const START_MIN = 2 * 60_000;
/** ... and until no instance started for this long ... */
export const START_QUIET = 60_000;
/** ... but at most this long after the start of the host */
export const START_MAX = 10 * 60_000;

/**
 * When the start of the host is over, or 0 if it is: otherwise a restart of js-controller would report every
 * instance that has not started yet. The start is when the host became alive, or what its uptime tells, whichever is
 * later: a host that restarts quickly may stay alive.
 */
export function startingUntil(host: string, instances: string[], states: Values, now: number): number {
    const alive = states.get(`${host}.alive`);
    const uptime = states.get(`${host}.uptime`);
    const startedAt = Math.min(
        now,
        Math.max(
            alive?.val === true ? alive.lc || 0 : 0,
            typeof uptime?.val === 'number' && uptime.lc ? uptime.lc - uptime.val * 1000 : 0,
        ),
    );
    if (startedAt <= 0 || now - startedAt >= START_MAX) {
        return 0;
    }
    let lastStart = 0;
    for (const id of instances) {
        const state = states.get(`system.adapter.${id}.alive`);
        if (state?.val === true && (state.lc || 0) >= startedAt) {
            lastStart = Math.max(lastStart, Math.min(state.lc || 0, now));
        }
    }
    const until = Math.min(startedAt + START_MAX, Math.max(startedAt + START_MIN, lastStart + START_QUIET));
    return until > now ? until : 0;
}

/**
 * A missing optional connection indicator is normal. Only an explicit false signals a failure.
 *
 * A host is offline when js-controller stopped (`alive` is false), but also when it crashed or lost its power or
 * network: nobody writes false then, `alive` just expires and is missing for longer (`expired`). That the host ran
 * before is told by its `uptime`, which does not expire: without it, the states of the host are not known, e.g. because
 * the database lost them.
 */
export function checkHealth(
    host: string,
    instances: string[],
    states: Values,
    now: number,
    modeIssues: ModeIssue[] = [],
    expired = false,
): Report {
    const issues: Issue[] = [];
    const report: Report = { issues, incomplete: false };
    const hostName = host.replace(/^system\.host\./, '');
    const hostAlive = states.get(`${host}.alive`)?.val;

    function add(kind: RuntimeIssue['kind'], subject: string, severity: RuntimeIssue['severity']): void {
        const tab = kind === 'offline' ? 'tab-hosts' : 'tab-instances';
        issues.push({ id: `${host}/${kind}/${subject}`, host, subject, kind, severity, tab });
    }

    // One offline host explains its instances. Their last values may already be stale.
    if (hostAlive === false || (expired && hostAlive === undefined && states.has(`${host}.uptime`))) {
        add('offline', hostName, 'error');
        return report;
    }
    issues.push(...modeIssues);
    report.incomplete = hostAlive !== true;

    const starting = startingUntil(host, instances, states, now);
    if (starting) {
        // the configuration is reported at once, the processes when they had their time to start
        report.startingUntil = starting;
        report.retryAt = starting;
        return report;
    }

    for (const id of instances) {
        const alive = states.get(`system.adapter.${id}.alive`);
        const connected = states.get(`system.adapter.${id}.connected`);
        const device = states.get(`${id}.info.connection`);
        if (typeof alive?.val !== 'boolean' || (alive.val && typeof connected?.val !== 'boolean')) {
            report.incomplete = true;
            continue;
        }
        // Ignore the short disconnect during a normal restart. Recheck even without a new event.
        const failed = !alive.val
            ? alive
            : connected?.val === false
              ? connected
              : device?.val === false
                ? device
                : null;
        if (!failed) {
            continue;
        }
        const retryAt = Math.min(failed.lc || 0, now) + 30_000;
        if (retryAt > now) {
            report.retryAt = Math.min(report.retryAt ?? retryAt, retryAt);
        } else if (failed === alive) {
            add('stopped', id, 'error');
        } else {
            add(failed === connected ? 'controller' : 'device', id, 'warning');
        }
    }

    issues.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
    return report;
}
