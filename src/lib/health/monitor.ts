/**
 * The system health in the admin adapter: Mio watches all hosts and instances, runs the deep check now and then, and
 * tells the GUI, the states `admin.X.health.*` and - for new errors - the notifications what it found.
 *
 * Nothing is subscribed: the subscriptions of the adapter are the same as those of its web clients, and when the last
 * client unsubscribes a pattern, it would be gone for the monitor too. So the few states of the hosts and instances are
 * read every few seconds instead.
 */
import type { AdapterHealth } from './adapters';
import { runAudit, WEAK_AFTER, type Audit, type BaseSettings, type Objects, type UsageSources } from './audit';
import { BatteryDiary } from './batteryDiary';
import { buildHouse, type House } from './house';
import {
    checkHealth,
    inspectInstances,
    isOnlineAgain,
    notificationIssues,
    stateIds,
    withNotifications,
    type Inspection,
    type Issue,
    type NotificationIssue,
    type SystemNotifications,
    type Values,
} from './checks';
import {
    applyExceptions,
    buildReport,
    changeSettings,
    exceptionTest,
    issuesWithoutExceptions,
    notificationText,
    readSettings,
    recoveryJudge,
    releaseRecovered,
    untilBackInstance,
    type HealthReport,
    type HealthSettings,
    type Live,
    type NewError,
    type SettingsChange,
    type VoiceSettings,
} from './report';

/** What the GUI gets */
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

/** The timing of the monitor, in ms */
export const TIMING = {
    /** How often the states of the hosts and instances are read */
    tick: 10_000,
    /** How often the objects of the instances and hosts, and the notifications of the hosts, are read again */
    objects: 60_000,
    /** The first deep check waits this long after the start of admin: the system is busy then */
    firstAudit: 2 * 60_000,
    /** After a deep check failed, it is tried again after this time */
    retry: 5 * 60_000,
    /** An error of a host or an instance is notified only when it lasted this long: an update stops an instance for a while */
    notifyAfter: 5 * 60_000,
    /**
     * How long `alive` of a host must be missing until the host is offline. js-controller renews it every 15 seconds by
     * default, but a restart of the database or a jump of its clock leaves a short gap
     */
    expired: 60_000,
    /** How long a host may take to tell its notifications */
    hostTimeout: 5_000,
    /** How long a host may take to list its adapters: it reads the io-package.json of each and asks the other hosts */
    installedTimeout: 20_000,
};

export interface MonitorOptions {
    /** The language of the system, for the notification */
    language: () => ioBroker.Languages;
    /** Translates a text of admin into the language of the system */
    translate: (text: string) => string;
    /** What the scripts, views, ... use */
    getUsages: () => Promise<UsageSources>;
    /** What the adapters report about themselves, not asked if not set */
    getAdapterHealth?: (off: string[]) => Promise<AdapterHealth>;
    /** Other timing, for the tests */
    timing?: Partial<typeof TIMING>;
}

/** The objects that the monitor writes, below the namespace of the instance */
export const HEALTH_CHANNEL = 'health';
const REPORT = `${HEALTH_CHANNEL}.report`;
const CHECK = `${HEALTH_CHANNEL}.check`;
const RUNNING = `${HEALTH_CHANNEL}.running`;
/** The levels of the batteries, one per day. No result: it is kept when the health is switched off for a while */
const BATTERIES = `${HEALTH_CHANNEL}.batteries`;

/** The states with what the monitor found */
const RESULTS = [
    REPORT,
    RUNNING,
    ...['problems', 'errors', 'warnings', 'score', 'lastCheck'].map(name => `${HEALTH_CHANNEL}.${name}`),
];

/**
 * Admin does not watch the system health any more (`native.disableHealth`): what was found before is not true for
 * long, so the states are emptied. The settings of the health in the channel stay for the day it is switched on again.
 *
 * @param adapter the admin adapter
 */
export async function clearHealth(adapter: ioBroker.Adapter): Promise<void> {
    await Promise.all(
        RESULTS.map(async id => {
            const state = await adapter.getStateAsync(id);
            if (state && state.val !== null) {
                await adapter.setStateAsync(id, null, true);
            }
        }),
    );
}

/** The live issues that can wait for a notification: the notifications of the hosts are notifications already */
const NOT_NOTIFIED = ['notification'];

/** Reads states in parts: a large system has thousands of sensor states. A part that fails is left out. */
async function readStates(
    adapter: ioBroker.Adapter,
    ids: string[],
): Promise<Record<string, ioBroker.State | null | undefined>> {
    const parts: string[][] = [];
    for (let i = 0; i < ids.length; i += 1000) {
        parts.push(ids.slice(i, i + 1000));
    }
    const results = await Promise.all(
        parts.map(part => adapter.getForeignStatesAsync(part).catch((): Record<string, ioBroker.State> => ({}))),
    );
    return Object.assign({}, ...results) as Record<string, ioBroker.State | null | undefined>;
}

/** The first characters of the IDs of states, for {@link readStateIds} */
const STATE_ID_STARTS = [...'0123456789_abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'];

/**
 * For a pattern, js-controller takes the IDs from the state objects, so a state without an object is never returned.
 * Only its maintenance mode (for the admin user) reads the IDs from the states database. The types of the adapter do
 * not know `maintenance`, hence no literal argument.
 */
const ALL_STATES = { user: 'system.user.admin', maintenance: true } as const;

/**
 * The IDs of all states, also of those without an object (see {@link ALL_STATES}). An adapter can read states only
 * with their values: they are read by the first character of their ID, one after the other, so that a large system
 * does not send all values at once, and only the IDs are kept. A part that fails is left out.
 */
async function readStateIds(adapter: ioBroker.Adapter): Promise<string[]> {
    const ids = new Set<string>();
    for (const start of STATE_ID_STARTS) {
        const states = await adapter
            .getForeignStatesAsync(`${start}*`, ALL_STATES)
            .catch((): Record<string, ioBroker.State> => ({}));
        Object.keys(states).forEach(id => ids.add(id));
    }
    return [...ids];
}

function rowsOf<T extends ioBroker.Object>(view: { rows?: { id: string; value: T }[] } | undefined): Record<string, T> {
    return Object.fromEntries((view?.rows || []).filter(row => row.value).map(row => [row.id, row.value]));
}

export class HealthMonitor {
    private readonly timing: typeof TIMING;
    private settings: HealthSettings = readSettings(null);
    private audit: Audit | null = null;
    private auditing: Promise<Audit> | null = null;
    private failedAt = 0;
    /** When the last deep check finished, also before a restart of admin */
    private lastCheck = 0;
    private readonly startedAt = Date.now();
    private hosts: string[] = [];
    private readonly inspections = new Map<string, Inspection>();
    private readonly notes = new Map<string, NotificationIssue[]>();
    /** The hosts on which instances should run: an offline one costs more */
    private daemonHosts = new Set<string>();
    private live: Live = { issues: [], incomplete: true, pending: false, startingUntil: 0 };
    private objectsAt = 0;
    private timer: ioBroker.Interval | undefined;
    private ticking = false;
    private stopped = false;
    private written = '';
    private report: HealthReport | null = null;
    /** The enabled admin instances that watch the health, the first one first, see {@link notifies} */
    private admins: { number: number; namespace: string; host: string }[] = [];
    /** When the `alive` states of the hosts were there last: they expire */
    private readonly aliveSeen = new Map<string, number>();
    /** The errors of the hosts and instances that were notified and are still there */
    private readonly notifiedIssues = new Set<string>();
    /** The errors of the deep check that were notified and are still there */
    private readonly notifiedFindings = new Set<string>();
    /** When the errors of the hosts and instances were seen first */
    private readonly firstSeen = new Map<string, number>();
    private readonly diary: BatteryDiary;

    constructor(
        private readonly adapter: ioBroker.Adapter,
        private readonly options: MonitorOptions,
    ) {
        this.timing = { ...TIMING, ...options.timing };
        this.diary = new BatteryDiary(adapter, BATTERIES);
    }

    /** Read the settings and the last report, then watch */
    async start(): Promise<void> {
        const obj = await this.adapter.getObjectAsync(HEALTH_CHANNEL);
        this.settings = readSettings(obj?.native);
        try {
            const state = await this.adapter.getStateAsync(REPORT);
            const last = JSON.parse(typeof state?.val === 'string' ? state.val : 'null') as HealthReport | null;
            this.lastCheck = last?.checkedAt || 0;
            // what counted before the restart counts until the next deep check
            if (last?.checkedAt && Array.isArray(last.findings)) {
                this.audit = {
                    findings: last.findings,
                    checkedAt: last.checkedAt,
                    names: {},
                    skipped: [],
                    restored: true,
                    // a weak signal that was reported stays reported if it is still weak at the next check
                    weakSignals: Object.fromEntries(
                        last.findings
                            .filter(finding => finding.check === 'weakSignal')
                            .map(finding => [finding.subject, last.checkedAt - WEAK_AFTER]),
                    ),
                };
            }
            // what was reported before the restart was notified already
            (last?.issues || [])
                .filter(item => item.severity === 'error')
                .forEach(item => this.notifiedIssues.add(item.id));
            (last?.findings || [])
                .filter(item => item.severity === 'error')
                .forEach(item => this.notifiedFindings.add(item.id));
            // ... and a host that was offline does not have to be missing for that long again
            (last?.issues || [])
                .filter(item => item.kind === 'offline')
                .forEach(item => this.aliveSeen.set(item.host, 0));
        } catch {
            // no report yet
        }
        await this.adapter.setStateAsync(RUNNING, false, true);
        this.timer = this.adapter.setInterval(() => void this.tick(), this.timing.tick);
        await this.tick();
    }

    stop(): void {
        this.stopped = true;
        this.diary.stop();
        if (this.timer) {
            this.adapter.clearInterval(this.timer);
            this.timer = undefined;
        }
    }

    /** What the GUI shows */
    /** How the user talks with Mio */
    get voice(): VoiceSettings {
        return this.settings.voice;
    }

    details(canChange: boolean): HealthDetails {
        const excepted = exceptionTest(this.settings.exceptions);
        return {
            settings: this.settings,
            canChange,
            // what is excepted is not shown either
            issues: issuesWithoutExceptions(this.live.issues, this.settings.exceptions),
            audit: this.audit && {
                ...this.audit,
                findings: applyExceptions(this.audit.findings, this.settings.exceptions),
                batteries: this.audit.batteries?.filter(({ id, device }) => !excepted(id) && !excepted(device)),
            },
            running: !!this.auditing,
            report: this.report || buildReport(this.live, this.audit, this.settings, this.daemonHosts),
        };
    }

    /** All objects */
    private async readAllObjects(): Promise<Objects> {
        const list = await this.adapter.getObjectListAsync({ include_docs: true });
        const objects: Objects = {};
        for (const row of list?.rows || []) {
            if (row.doc) {
                objects[row.doc._id] = row.doc;
            }
        }
        return objects;
    }

    /**
     * The house for the page: the rooms with the devices that have a radio, and those with a finding of the last deep
     * check that is not hidden
     */
    async house(): Promise<House> {
        const objects = await this.readAllObjects();
        const findings = applyExceptions(this.audit?.findings || [], this.settings.exceptions).filter(
            finding => !this.settings.ignored.includes(finding.id),
        );
        return buildHouse(objects, findings);
    }

    /** Run the deep check now, or wait for the one that runs */
    check(): Promise<Audit> {
        if (!this.auditing) {
            void this.adapter.setStateAsync(RUNNING, true, true).catch(() => {});
            this.auditing = runAudit(
                {
                    getObjects: () => this.readAllObjects(),
                    getStates: ids => readStates(this.adapter, ids),
                    getStateIds: () => readStateIds(this.adapter),
                    getUsages: this.options.getUsages,
                    getAdapterHealth: this.options.getAdapterHealth,
                    getBaseSettings: host => this.readBaseSettings(host),
                    getInstalled: host => this.readInstalled(host),
                    fileExists: (storage, file) => this.adapter.fileExistsAsync(storage, file),
                    // js-controller compares the password, the hash is not read here
                    checkPassword: async (user, password) => {
                        const answer: unknown = await this.adapter.checkPasswordAsync(user, password);
                        return Array.isArray(answer) ? answer[0] === true : answer === true;
                    },
                    getForecasts: (batteries, now) =>
                        this.diary.update(batteries, now, this.settings.battery.level).catch((error: unknown) => {
                            this.adapter.log.debug(`Cannot keep the battery levels: ${String(error)}`);
                            throw error;
                        }),
                },
                this.settings.checksOff,
                Date.now,
                this.audit?.weakSignals,
                this.settings.battery,
            )
                .then(
                    async audit => {
                        this.audit = audit;
                        this.lastCheck = audit.checkedAt;
                        this.failedAt = 0;
                        try {
                            await this.releaseRecovered(audit);
                        } catch (error) {
                            this.adapter.log.debug(`Cannot report the devices that are back again: ${String(error)}`);
                        }
                        return audit;
                    },
                    (error: unknown) => {
                        this.failedAt = Date.now();
                        this.adapter.log.warn(
                            `Cannot check the system health: ${error instanceof Error ? error.message : String(error)}`,
                        );
                        throw error;
                    },
                )
                .finally(() => {
                    this.auditing = null;
                    void this.adapter.setStateAsync(RUNNING, false, true).catch(() => {});
                    void this.publish();
                });
        }
        return this.auditing;
    }

    /**
     * A request of the GUI: `get` (the default) answers at once, `check` when the deep check is done and the hosts
     * and instances were read again, e.g. after a repair; `settings` changes the settings, if `canChange`; `house`
     * gives the rooms with their devices.
     *
     * @param request the message
     * @param request.cmd what to do
     * @param request.change the change of the settings
     * @param canChange may the user change the settings
     */
    async handle(
        request: { cmd?: string; change?: SettingsChange },
        canChange: boolean,
    ): Promise<HealthDetails | { house: House } | { error: string }> {
        try {
            switch (request.cmd || 'get') {
                case 'get':
                    break;
                case 'house':
                    return { house: await this.house() };
                case 'check':
                    await this.check();
                    this.objectsAt = 0;
                    await this.tick();
                    break;
                case 'settings':
                    if (!canChange) {
                        return { error: 'No permission: only administrators may change what Mio checks' };
                    }
                    await this.change(request.change || {});
                    break;
                default:
                    return { error: `Unknown command "${request.cmd}"` };
            }
            return this.details(canChange);
        } catch (error) {
            return { error: error instanceof Error ? error.message : String(error) };
        }
    }

    /** Change the settings and store them */
    async change(change: SettingsChange): Promise<void> {
        const obj = await this.adapter.getObjectAsync(HEALTH_CHANNEL);
        // another admin instance or page may have changed them in the meantime
        this.settings = changeSettings(readSettings(obj?.native), change);
        // the whole object: extendObject would merge the lists instead of replacing them
        await this.adapter.setObjectAsync(HEALTH_CHANNEL, {
            type: 'channel',
            common: { name: 'System health', ...(obj?.common as ioBroker.ChannelCommon | undefined) },
            native: { ...this.settings },
        });
        await this.publish();
    }

    /**
     * After a deep check: the findings that waited until their device is reachable again and are gone are reported
     * again. That a finding is gone tells something only if the instance of the device runs and is connected, and no
     * host is starting: otherwise the entry stays.
     */
    private async releaseRecovered(audit: Audit): Promise<void> {
        if (!this.settings.untilBack.length || this.live.startingUntil) {
            return;
        }
        const instances = new Set(this.settings.untilBack.map(untilBackInstance).filter(Boolean) as string[]);
        const running = new Set<string>();
        await Promise.all(
            [...instances].map(async instance => {
                const [obj, states] = await Promise.all([
                    this.adapter.getForeignObjectAsync(`system.adapter.${instance}`),
                    readStates(this.adapter, [`system.adapter.${instance}.alive`, `${instance}.info.connection`]),
                ]);
                if (
                    (obj?.common as ioBroker.InstanceCommon | undefined)?.enabled &&
                    states[`system.adapter.${instance}.alive`]?.val === true &&
                    states[`${instance}.info.connection`]?.val !== false
                ) {
                    running.add(instance);
                }
            }),
        );
        const released = releaseRecovered(
            this.settings,
            audit.findings,
            recoveryJudge(this.settings, audit.skipped, this.live.startingUntil, running),
        );
        if (released) {
            // through `change`: another page may have changed the settings in the meantime
            await this.change({ back: this.settings.untilBack.filter(id => !released.untilBack.includes(id)) });
        }
    }

    /** The issues that waited until their instance is online again are reported again when it is */
    private async releaseOnline(states: Values, now: number): Promise<void> {
        if (this.live.startingUntil) {
            return;
        }
        const back = this.settings.untilBack.filter(id => isOnlineAgain(id, states, now));
        if (back.length) {
            try {
                await this.change({ back });
            } catch (error) {
                this.adapter.log.debug(`Cannot report the instances that are online again: ${String(error)}`);
            }
        }
    }

    /** One look at the hosts and instances, and the deep check when it is due */
    async tick(): Promise<void> {
        if (this.ticking || this.stopped) {
            return;
        }
        this.ticking = true;
        try {
            const now = Date.now();
            if (now - this.objectsAt >= this.timing.objects) {
                this.objectsAt = now;
                await this.readObjects();
                await this.readNotifications();
            }
            await this.releaseOnline(await this.readLive(now), now);
            await this.publish();
            this.startAudit(now);
        } catch (error) {
            this.adapter.log.debug(`Cannot watch the system health: ${String(error)}`);
        } finally {
            this.ticking = false;
        }
    }

    private async readObjects(): Promise<void> {
        const range = (prefix: string): { startkey: string; endkey: string } => ({
            startkey: prefix,
            endkey: `${prefix}香`,
        });
        const [instances, adapters, hosts] = await Promise.all([
            this.adapter.getObjectViewAsync('system', 'instance', range('system.adapter.')),
            this.adapter.getObjectViewAsync('system', 'adapter', range('system.adapter.')),
            this.adapter.getObjectViewAsync('system', 'host', range('system.host.')),
        ]);
        const instanceObjects = rowsOf(instances);
        const adapterObjects = rowsOf(adapters);
        this.hosts = Object.keys(rowsOf(hosts)).sort();
        this.inspections.clear();
        for (const host of this.hosts) {
            this.inspections.set(host, inspectInstances(host, instanceObjects, adapterObjects));
        }
        this.daemonHosts = new Set(this.hosts.filter(host => this.inspections.get(host)?.daemons.length));
        for (const host of [...this.notes.keys()]) {
            if (!this.hosts.includes(host)) {
                this.notes.delete(host);
            }
        }
        this.admins = Object.entries(instanceObjects)
            .filter(
                ([id, obj]) =>
                    /^system\.adapter\.admin\.\d+$/.test(id) && obj.common?.enabled && !obj.native?.disableHealth,
            )
            .map(([id, obj]) => ({
                number: Number(id.split('.').pop()),
                namespace: id.replace(/^system\.adapter\./, ''),
                host: `system.host.${obj.common.host}`,
            }))
            .sort((a, b) => a.number - b.number);
    }

    /**
     * Only one admin instance notifies an error: the first enabled one that watches the health. It cannot tell that its
     * own host is offline: the next one on another host tells the hosts that are offline then. The other errors wait
     * until the first one is back, it knows which of them it told already.
     */
    private notifies(error: NewError): boolean {
        if (this.admins[0]?.namespace === this.adapter.namespace) {
            return true;
        }
        const offline = this.live.issues.filter(issue => issue.kind === 'offline').map(issue => issue.host);
        const substitute = this.admins.find(admin => !offline.includes(admin.host));
        return error.check === 'offline' && substitute?.namespace === this.adapter.namespace;
    }

    /** The system notifications of the hosts that are alive */
    private async readNotifications(): Promise<void> {
        const alive = await readStates(
            this.adapter,
            this.hosts.map(host => `${host}.alive`),
        );
        await Promise.all(
            this.hosts.map(async host => {
                if (!alive[`${host}.alive`]?.val) {
                    this.notes.delete(host);
                    return;
                }
                const answer = await new Promise<SystemNotifications | null>(resolve => {
                    const timer = setTimeout(() => resolve(null), this.timing.hostTimeout);
                    this.adapter.sendToHost(host, 'getNotifications', {}, result => {
                        clearTimeout(timer);
                        resolve(
                            ((result as { result?: SystemNotifications } | undefined)?.result as SystemNotifications) ||
                                null,
                        );
                    });
                });
                if (answer) {
                    this.notes.set(host, notificationIssues(host, answer));
                }
            }),
        );
    }

    /**
     * The settings of the databases of a host (`iobroker.json`), only for the deep check: passwords in it are not kept
     *
     * @param host name of the host without `system.host.`
     */
    private readBaseSettings(host: string): Promise<BaseSettings | null> {
        return new Promise(resolve => {
            const timer = setTimeout(() => resolve(null), this.timing.hostTimeout);
            this.adapter.sendToHost(`system.host.${host}`, 'readBaseSettings', null, result => {
                clearTimeout(timer);
                const config = (result as { config?: BaseSettings } | undefined)?.config;
                // of the password only whether there is one
                const db = (settings: BaseSettings['objects']): BaseSettings['objects'] =>
                    settings && {
                        type: settings.type,
                        host: settings.host,
                        port: settings.port,
                        options: { auth_pass: !!settings.options?.auth_pass },
                    };
                resolve(
                    config
                        ? {
                              objects: db(config.objects),
                              states: db(config.states),
                              multihostService: { enabled: !!config.multihostService?.enabled },
                          }
                        : null,
                );
            });
        });
    }

    /**
     * The names of the adapters installed on a host, without js-controller
     *
     * @param host name of the host without `system.host.`
     */
    private readInstalled(host: string): Promise<string[] | null> {
        return new Promise(resolve => {
            const timer = setTimeout(() => resolve(null), this.timing.installedTimeout);
            this.adapter.sendToHost(`system.host.${host}`, 'getInstalled', null, result => {
                clearTimeout(timer);
                if (!result || typeof result !== 'object' || 'error' in result) {
                    resolve(null);
                    return;
                }
                // the answer also has `hosts`, the versions of all hosts
                const adapters = Object.entries(result as Record<string, unknown>)
                    .filter(([name, info]) => {
                        const adapter = info as { version?: unknown; controller?: boolean } | null;
                        return name !== 'hosts' && typeof adapter?.version === 'string' && !adapter.controller;
                    })
                    .map(([name]) => name);
                resolve(adapters.sort());
            });
        });
    }

    /** The states of the hosts and instances, and the button `health.check` */
    private async readLive(now: number): Promise<Values> {
        const button = `${this.adapter.namespace}.${CHECK}`;
        const ids = this.hosts.flatMap(host => stateIds(host, this.inspections.get(host)?.daemons || []));
        const states = await readStates(this.adapter, [...ids, button]);
        const pressed = states[button];
        if (pressed?.val && !pressed.ack) {
            await this.adapter.setStateAsync(CHECK, false, true);
            this.check().catch(() => {
                // reported in the log
            });
        }
        const values: Values = new Map();
        for (const [id, state] of Object.entries(states)) {
            if (state) {
                values.set(id, state);
            }
        }
        const live: Live = { issues: [], incomplete: false, pending: false, startingUntil: 0 };
        for (const host of this.hosts) {
            const inspection = this.inspections.get(host)!;
            const aliveSeen = values.has(`${host}.alive`) ? now : (this.aliveSeen.get(host) ?? now);
            this.aliveSeen.set(host, aliveSeen);
            const report = withNotifications(
                checkHealth(
                    host,
                    inspection.daemons,
                    values,
                    now,
                    inspection.modeIssues,
                    now - aliveSeen >= this.timing.expired,
                ),
                this.notes.get(host) || [],
            )!;
            live.issues.push(...report.issues);
            live.incomplete ||= report.incomplete;
            live.pending ||= !!report.retryAt && !report.startingUntil;
            live.startingUntil = Math.max(live.startingUntil, report.startingUntil || 0);
        }
        this.live = live;
        return values;
    }

    /** The deep check when it is due: not while a host starts, its devices may not be reachable yet */
    private startAudit(now: number): void {
        if (!this.settings.every || this.auditing || this.live.startingUntil) {
            return;
        }
        const due = Math.max(
            this.startedAt + this.timing.firstAudit,
            this.lastCheck + this.settings.every * 60_000,
            this.failedAt ? this.failedAt + this.timing.retry : 0,
        );
        if (now >= due) {
            this.check().catch(() => {
                // reported in the log, tried again later
            });
        }
    }

    /** Write the states when something changed, and notify new errors */
    private async publish(): Promise<void> {
        if (this.stopped) {
            return;
        }
        const report = buildReport(this.live, this.audit, this.settings, this.daemonHosts);
        this.report = report;
        const text = JSON.stringify(report);
        if (text !== this.written) {
            this.written = text;
            await Promise.all([
                this.adapter.setStateAsync(REPORT, text, true),
                this.adapter.setStateChangedAsync(`${HEALTH_CHANNEL}.problems`, report.problems, true),
                this.adapter.setStateChangedAsync(`${HEALTH_CHANNEL}.errors`, report.errors, true),
                this.adapter.setStateChangedAsync(`${HEALTH_CHANNEL}.warnings`, report.warnings, true),
                this.adapter.setStateChangedAsync(`${HEALTH_CHANNEL}.score`, report.score, true),
                this.adapter.setStateChangedAsync(`${HEALTH_CHANNEL}.lastCheck`, report.checkedAt || null, true),
            ]);
        }
        await this.notify(report);
    }

    /**
     * A notification for the errors that are new: those of the deep check at once, those of the hosts and instances
     * when they lasted `notifyAfter`. An error that went away is notified again when it comes back.
     */
    private async notify(report: HealthReport): Promise<void> {
        const now = Date.now();
        const found: NewError[] = [];
        const issues = new Set<string>();
        for (const issue of report.issues) {
            if (issue.severity !== 'error' || NOT_NOTIFIED.includes(issue.kind)) {
                continue;
            }
            issues.add(issue.id);
            const since = this.firstSeen.get(issue.id) ?? now;
            this.firstSeen.set(issue.id, since);
            if (now - since >= this.timing.notifyAfter && !this.notifiedIssues.has(issue.id)) {
                found.push({ id: issue.id, check: issue.kind, subject: issue.subject });
                this.notifiedIssues.add(issue.id);
            }
        }
        forget(this.firstSeen, issues);
        forget(this.notifiedIssues, issues);
        // without a deep check since the start of admin, its errors are not known yet
        if (this.audit) {
            const findings = new Set<string>();
            for (const finding of report.findings) {
                if (finding.severity === 'error') {
                    findings.add(finding.id);
                    if (!this.notifiedFindings.has(finding.id)) {
                        found.push({
                            id: finding.id,
                            check: finding.check,
                            subject: finding.subject,
                            title: finding.title,
                        });
                        this.notifiedFindings.add(finding.id);
                    }
                }
            }
            forget(this.notifiedFindings, findings);
        }
        const fresh = found.filter(error => this.notifies(error));
        if (!fresh.length || !this.settings.notify) {
            return;
        }
        const text = notificationText(fresh, this.audit?.names || {}, this.options.language(), this.options.translate);
        try {
            await this.adapter.registerNotification('admin', 'systemHealth', text);
        } catch (error) {
            this.adapter.log.warn(`Cannot notify the system health: ${String(error)}`);
        }
    }
}

/** Remove what is not in `keep` */
function forget(list: Set<string> | Map<string, unknown>, keep: Set<string>): void {
    for (const id of [...list.keys()]) {
        if (!keep.has(id)) {
            list.delete(id);
        }
    }
}
