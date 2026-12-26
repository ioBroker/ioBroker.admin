import React, { Component } from 'react';

import { alpha, Box, Card, Chip, IconButton, LinearProgress, Tooltip, Typography } from '@mui/material';
import {
    Description as DocumentationIcon,
    Extension as AdapterIcon,
    LockOutlined as LockIcon,
    Memory as StatusIcon,
    Settings as SettingsIcon,
    Storage as ObjectsIcon,
    StopCircle as StopIcon,
    UnfoldLess as UnfoldLessIcon,
    UnfoldMore as UnfoldMoreIcon,
    Upgrade as UpgradeIcon,
} from '@mui/icons-material';

import { IconInstance } from '@/icons/IconInstance';

import {
    CardTitle,
    Icon,
    InfoRow,
    StatCard,
    type AdminConnection,
    type IobTheme,
    type ThemeType,
    type Translate,
} from '@iobroker/gui-components';

import type { InstancesWorker } from '@/Workers/InstancesWorker';
import type { ObjectsWorker } from '@/Workers/ObjectsWorker';
import type { HostsWorker, NotificationAnswer } from '@/Workers/HostsWorker';
import type { LogsWorker, LogLineSaved } from '@/Workers/LogsWorker';
import AdminUtils from '@/helpers/AdminUtils';
import { raisedCardStyle } from '@/helpers/cardStyle';
import { hasPermission, permissionLabel, SEND_TO_HOST } from '@/helpers/permissions';

import ResourcesChart, { loadSeries, saveSeries, type ChartSeriesConfig } from '@/components/Overview/ResourcesChart';
import ResourcesChartSettings from '@/components/Overview/ResourcesChartSettings';
import DocumentationDialog from '@/components/Overview/DocumentationDialog';
import { LastBackupRow } from '@/components/BackupInfo';

/** How often the counters are refreshed */
const REFRESH_MS = 30_000;
/**
 * How long the object count waits before it reads.
 *
 * Counting is not free even where the server does it, and on a backend without `getObjectsCount` it
 * has to pull the whole object database - tens of megabytes on a grown installation. While the app
 * starts, the host is busy with the repository and the installed versions, and either read on top of
 * it delayed the requests of the start long enough to run into their timeout (#3656). The tile says
 * that it is loading until then.
 */
const OBJECTS_COUNT_DELAY_MS = 5_000;
/** Number of log lines shown in the log card */
const LOG_LINES = 6;
/** Number of log lines shown while the chart is minimized and the log has the room for them */
const LOG_LINES_LARGE = 16;
/** Where the collapsed state of the chart card is remembered */
const CHART_MINIMIZED_KEY = 'App.overviewChartMinimized';
/** Number of adapters shown in the adapters card */
const ADAPTER_LINES = 5;
/** Shown instead of a number while the value is still unknown - a "0" would be a wrong statement */
const PENDING = '--';

interface OverviewProps {
    socket: AdminConnection;
    t: Translate;
    lang: ioBroker.Languages;
    theme: IobTheme;
    themeType: ThemeType;
    /** e.g. `system.host.MSI` */
    currentHost: string;
    currentHostName: string;
    hostsWorker: HostsWorker;
    instancesWorker: InstancesWorker;
    objectsWorker: ObjectsWorker;
    logsWorker: LogsWorker;
    expertMode: boolean;
    /** Installed adapters with their versions - together with `repository` this gives the update count */
    installed: Record<string, { version: string; ignoreVersion?: string }>;
    /** Installed adapters of the other running hosts: an adapter that is older there counts as an update too */
    installedOtherHosts?: Record<string, Record<string, { version: string; ignoreVersion?: string }>>;
    /** Versions offered by the repository */
    repository: Record<string, { version: string }>;
    handleNavigation: (tab: string) => void;
    /** Host selector, built by the app - sits at the right end of the header on every host tab */
    hostSelector?: React.JSX.Element | null;
    /** Keep the upper left corner of the toolbar free for the floating menu button */
    menuButtonSpace?: boolean;
    /** Opens the dialog with the system notifications of a host, as the hosts tab does */
    showAdaptersWarning?: (notifications: Record<string, NotificationAnswer>, hostId: string) => void | Promise<void>;
}

/** One category of the system notifications of the host, e.g. `osUnsupported` */
interface SystemNotification {
    /** Translated name of the category */
    name: string;
    severity: string;
}

interface AdapterEntry {
    name: string;
    version: string;
    instances: number;
    /** e.g. `adapter/history/history.png` - empty if the instance object has no icon */
    icon: string;
}

interface OverviewState {
    /** False until the first read finished - the counters must not show 0 or "offline" before that */
    loaded: boolean;
    /** Objects are counted separately, they take considerably longer */
    objectsLoaded: boolean;
    hostAlive: boolean;
    adaptersTotal: number;
    adaptersActive: number;
    instancesTotal: number;
    instancesAlive: number;
    objectsCount: number;
    statesCount: number;
    hostInfo: Record<string, any> | null;
    /** Installed js-controller version of the host - compared with the repository for the update hint */
    controllerVersion: string;
    adapters: AdapterEntry[];
    logs: LogLineSaved[];
    /** Current CPU load of the host in percent */
    cpu: number | null;
    /** Current RAM usage of the host in percent */
    mem: number | null;
    /** False when no history instance is running - then the chart card is hidden */
    chartAvailable: boolean;
    /** Whether the default history instance records cpu and mem of this host at the moment */
    chartRecording: boolean;
    /** Data points of the chart for this host - `null` for CPU and RAM */
    chartSeries: ChartSeriesConfig[] | null;
    /** The dialog choosing the data points of the chart is open */
    chartSettingsOpen: boolean;
    /** The dialog that exports the documentation is open */
    documentationOpen: boolean;
    /** Collapsed chart card: only its heading is left and the log card gets the room */
    chartMinimized: boolean;
    /** System notifications of the host with messages, alerts first - they turn "OK" into "Attention" */
    systemNotifications: SystemNotification[];
    /** The answer they come from, handed to the notification dialog */
    notificationAnswer: NotificationAnswer;
}

/**
 * Dashboard of one host: status tiles, system information, CPU/RAM history, running adapters and
 * the tail of the system log. The host is chosen with the host selector in the app bar.
 */
export default class Overview extends Component<OverviewProps, OverviewState> {
    private refreshTimer: ReturnType<typeof setInterval> | null = null;
    /** Lets the button in the heading of the chart card switch the recording off */
    private readonly chartRef = React.createRef<ResourcesChart>();
    /** Delays the expensive object count until the start of the app is through */
    private objectsTimer: ReturnType<typeof setTimeout> | null = null;
    private mounted = false;
    /** Host the live states are currently subscribed for */
    private subscribedHost = '';

    constructor(props: OverviewProps) {
        super(props);
        this.state = {
            loaded: false,
            objectsLoaded: false,
            hostAlive: false,
            adaptersTotal: 0,
            adaptersActive: 0,
            instancesTotal: 0,
            instancesAlive: 0,
            objectsCount: 0,
            statesCount: 0,
            hostInfo: null,
            controllerVersion: '',
            adapters: [],
            logs: [],
            cpu: null,
            mem: null,
            // assumed available until the chart reports otherwise, so it does not flicker in
            chartAvailable: true,
            chartRecording: true,
            chartMinimized: (window._localStorage || window.localStorage).getItem(CHART_MINIMIZED_KEY) === 'true',
            chartSeries: loadSeries(props.currentHost),
            chartSettingsOpen: false,
            documentationOpen: false,
            systemNotifications: [],
            notificationAnswer: null,
        };
    }

    /**
     * System notifications of the shown host (scope `system`), e.g. an operating system without security
     * updates, a required reboot or a full disk (ioBroker.admin#3535). Admin shows them otherwise only on the
     * hosts tab, so the status tile must not say "OK" while one is open.
     *
     * @param notifications answer of the hosts worker - for one host when its notifications changed
     */
    onNotifications = (notifications: Record<string, NotificationAnswer | null>): void => {
        const host = this.props.currentHost;
        if (!this.mounted || !(host in notifications)) {
            return;
        }
        const answer = notifications[host] || null;
        const lang = this.props.lang;
        const systemNotifications = Object.values(answer?.result?.system?.categories || {})
            .filter(category => Object.values(category.instances || {}).some(instance => instance.messages?.length))
            .map(category => ({
                name:
                    typeof category.name === 'object'
                        ? category.name[lang] || category.name.en
                        : (category.name as string) || '',
                severity: category.severity,
            }))
            // an alert first, it decides the color
            .sort((a, b) => Number(b.severity === 'alert') - Number(a.severity === 'alert'));

        this.setState({ systemNotifications, notificationAnswer: answer });
    };

    async readNotifications(): Promise<void> {
        try {
            this.onNotifications(await this.props.hostsWorker.getNotifications(this.props.currentHost));
        } catch (e) {
            console.warn(`Cannot read the notifications of ${this.props.currentHost}: ${(e as Error).message}`);
        }
    }

    componentDidMount(): void {
        this.mounted = true;
        void this.readAll();
        this.objectsTimer = setTimeout(() => {
            this.objectsTimer = null;
            void this.readObjects();
        }, OBJECTS_COUNT_DELAY_MS);
        this.subscribeHost();
        this.refreshTimer = setInterval(() => void this.readAll(), REFRESH_MS);
        this.props.logsWorker.registerHandler(this.onLogs);
        this.props.hostsWorker.registerNotificationHandler(this.onNotifications);
        void this.readNotifications();
    }

    /**
     * Numbers behind the "Objects" tile. The server counts them and answers with two numbers.
     *
     * An admin whose backend does not know the command yet falls back to reading every object - the
     * way this worked before, and the reason the read is delayed at all.
     */
    async readObjects(): Promise<void> {
        let objectsCount: number;
        let statesCount = 0;

        try {
            const count = await this.props.socket.getObjectsCount();
            objectsCount = count.total;
            statesCount = count.byType.state || 0;
        } catch (e) {
            console.warn(`Cannot count the objects on the server, reading them all: ${(e as Error).message}`);

            // Whatever the worker already has is good enough for a count: a forced read pulled the
            // whole database again although another tab had just read it
            const objects = (await this.props.objectsWorker.getObjects()) || {};
            objectsCount = Object.keys(objects).length;
            for (const id of Object.keys(objects)) {
                if (objects[id]?.type === 'state') {
                    statesCount++;
                }
            }
        }

        if (!this.mounted) {
            return;
        }
        this.setState({ objectsCount, statesCount, objectsLoaded: true });
    }

    componentDidUpdate(prevProps: OverviewProps): void {
        if (prevProps.currentHost !== this.props.currentHost) {
            // the new host is unknown until it was read - do not keep showing the old numbers
            this.setState({
                loaded: false,
                cpu: null,
                mem: null,
                hostInfo: null,
                controllerVersion: '',
                // every host has its own data points
                chartSeries: loadSeries(this.props.currentHost),
                systemNotifications: [],
                notificationAnswer: null,
            });
            this.subscribeHost();
            void this.readAll();
            void this.readNotifications();
        }
    }

    componentWillUnmount(): void {
        this.mounted = false;
        if (this.refreshTimer) {
            clearInterval(this.refreshTimer);
            this.refreshTimer = null;
        }
        if (this.objectsTimer) {
            clearTimeout(this.objectsTimer);
            this.objectsTimer = null;
        }
        this.unsubscribeHost();
        this.props.logsWorker.unregisterHandler(this.onLogs);
        this.props.hostsWorker.unregisterNotificationHandler(this.onNotifications);
    }

    /** Live values behind the two progress bars in the system information card */
    subscribeHost(): void {
        this.unsubscribeHost();
        this.subscribedHost = this.props.currentHost;
        if (!this.subscribedHost) {
            return;
        }
        void this.props.socket.subscribeState(`${this.subscribedHost}.cpu`, this.onCpu);
        void this.props.socket.subscribeState(`${this.subscribedHost}.mem`, this.onMem);
    }

    unsubscribeHost(): void {
        if (this.subscribedHost) {
            this.props.socket.unsubscribeState(`${this.subscribedHost}.cpu`, this.onCpu);
            this.props.socket.unsubscribeState(`${this.subscribedHost}.mem`, this.onMem);
            this.subscribedHost = '';
        }
    }

    onCpu = (_id: string, state: ioBroker.State | null | undefined): void => {
        if (this.mounted) {
            this.setState({ cpu: state?.val === null || state?.val === undefined ? null : Number(state.val) });
        }
    };

    onMem = (_id: string, state: ioBroker.State | null | undefined): void => {
        if (this.mounted) {
            this.setState({ mem: state?.val === null || state?.val === undefined ? null : Number(state.val) });
        }
    };

    onLogs = (events: LogLineSaved[]): void => {
        if (this.mounted) {
            const own = this.ownLogs(events);
            if (own.length) {
                this.setState(state => ({ logs: [...state.logs, ...own].slice(-LOG_LINES_LARGE) }));
            }
        }
    };

    /**
     * The entries of the shown host. The Log tab can have the worker read all hosts; an entry whose host is
     * not known stays.
     *
     * @param logs entries of the log worker
     */
    ownLogs(logs: LogLineSaved[]): LogLineSaved[] {
        return logs.filter(line => !line.host || line.host === this.props.currentHost);
    }

    async readAll(): Promise<void> {
        const { socket, currentHost } = this.props;

        const [instances, aliveStates, hostAliveState, logs, hostObj] = await Promise.all([
            this.props.instancesWorker.getObjects(),
            socket.getForeignStates('system.adapter.*.alive').catch((): Record<string, ioBroker.State> => ({})),
            socket.getState(`${currentHost}.alive`).catch((): null => null),
            this.props.logsWorker
                .getLogs()
                .catch((): { logs: LogLineSaved[]; logSize: number } => ({ logs: [], logSize: 0 })),
            socket.getObject(currentHost).catch((): null => null),
        ]);

        if (!this.mounted) {
            return;
        }

        // instances of the selected host only
        const hostInstances = Object.values(instances || {}).filter(obj => obj?.common?.host === this.hostName());

        const adapterNames = new Set<string>();
        const activeAdapterNames = new Set<string>();
        const adapters: AdapterEntry[] = [];
        let instancesAlive = 0;

        for (const obj of hostInstances) {
            const adapterName = obj._id.replace('system.adapter.', '').split('.')[0];
            adapterNames.add(adapterName);

            if (aliveStates[`${obj._id}.alive`]?.val) {
                instancesAlive++;
                activeAdapterNames.add(adapterName);
                const known = adapters.find(a => a.name === adapterName);
                if (known) {
                    known.instances++;
                } else {
                    adapters.push({
                        name: adapterName,
                        version: obj.common?.version || '',
                        instances: 1,
                        icon: obj.common?.icon ? `adapter/${adapterName}/${obj.common.icon}` : '',
                    });
                }
            }
        }

        adapters.sort((a, b) => a.name.localeCompare(b.name));

        // `getHostInfo` talks to the host and may take a while, so it must not block the counters
        let hostInfo: Record<string, any> | null = this.state.hostInfo;
        // the host is asked via `sendTo` - without that right the card says so instead of loading forever
        if (hasPermission(this.props.socket, SEND_TO_HOST)) {
            try {
                hostInfo = await this.props.socket.getHostInfo(currentHost);
            } catch {
                // host may be offline - keep the previous information
            }
        }

        if (!this.mounted) {
            return;
        }

        this.setState({
            loaded: true,
            hostAlive: !!hostAliveState?.val,
            adaptersTotal: adapterNames.size,
            adaptersActive: activeAdapterNames.size,
            instancesTotal: hostInstances.length,
            instancesAlive,
            hostInfo,
            controllerVersion: (hostObj as ioBroker.HostObject | null | undefined)?.common?.installedVersion || '',
            adapters,
            logs: this.ownLogs(logs.logs || []).slice(-LOG_LINES_LARGE),
        });
    }

    /** The worker delivers either a plain message or a coloured one split into parts */
    static logText(line: LogLineSaved): string {
        return typeof line.message === 'string' ? line.message : line.message.original;
    }

    /** Host name as stored in `common.host` of the instance objects */
    hostName(): string {
        return this.props.currentHostName || this.props.currentHost.replace('system.host.', '');
    }

    static renderGaugeRow(name: string, percent: number | null, value: string): React.JSX.Element {
        return (
            <Box
                key={name}
                sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1 }}
            >
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ width: 80 }}
                >
                    {name}
                </Typography>
                <LinearProgress
                    variant="determinate"
                    value={Math.max(0, Math.min(100, percent ?? 0))}
                    sx={{ flex: 1, maxWidth: 160 }}
                />
                <Typography
                    variant="body2"
                    sx={{ flex: 1, textAlign: 'right' }}
                >
                    {value}
                </Typography>
            </Box>
        );
    }

    renderSystemInfo(): React.JSX.Element {
        const { t } = this.props;
        const info = this.state.hostInfo;
        const ramGb = info?.RAM ? Number(info.RAM) / 1024 / 1024 / 1024 : 0;
        const usedGb = this.state.mem !== null && ramGb ? (ramGb * this.state.mem) / 100 : null;

        return (
            <Card sx={{ flex: '1 1 340px', p: 2.5 }}>
                <CardTitle title={t('System information')} />
                {info ? (
                    <>
                        <InfoRow
                            name={t('Platform')}
                            value={String(info.Platform ?? '-')}
                        />
                        <InfoRow
                            name={t('Architecture')}
                            value={String(info.Architecture ?? '-')}
                        />
                        <InfoRow
                            name="Node.js"
                            value={String(info['Node.js'] ?? '-')}
                        />
                        <InfoRow
                            name="NPM"
                            value={String(info.NPM ?? '-')}
                        />
                        <InfoRow
                            name={t('System uptime')}
                            value={AdminUtils.formatSeconds(Number(info['System uptime'] ?? 0), t)}
                        />
                        {Overview.renderGaugeRow(
                            t('RAM'),
                            this.state.mem,
                            usedGb !== null
                                ? `${usedGb.toFixed(1)} GB / ${ramGb?.toFixed(1)} GB (${Math.round(this.state.mem ?? 0)}%)`
                                : '-',
                        )}
                        {Overview.renderGaugeRow(
                            'CPU',
                            this.state.cpu,
                            this.state.cpu !== null ? `${Math.round(this.state.cpu)}%` : '-',
                        )}
                    </>
                ) : hasPermission(this.props.socket, SEND_TO_HOST) ? (
                    <LinearProgress />
                ) : (
                    <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
                    >
                        <LockIcon
                            fontSize="small"
                            color="warning"
                        />
                        {`${t('No permission')} (${permissionLabel(SEND_TO_HOST, t)})`}
                    </Typography>
                )}
                {/* the backups are made for the whole system, not per host (#3750) */}
                <LastBackupRow
                    socket={this.props.socket}
                    t={t}
                    host={this.props.currentHost}
                />
            </Card>
        );
    }

    renderAdapters(): React.JSX.Element {
        const { t, theme } = this.props;

        return (
            <Card sx={{ flex: '1 1 340px', p: 2.5 }}>
                <CardTitle
                    title={t('Running adapters')}
                    action={{ text: t('Show all'), onClick: () => this.props.handleNavigation('tab-instances') }}
                />
                {this.state.adapters.length ? (
                    this.state.adapters.slice(0, ADAPTER_LINES).map(adapter => (
                        <Box
                            key={adapter.name}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1.5,
                                py: 1,
                                borderTop: '1px solid',
                                borderColor: 'divider',
                            }}
                        >
                            <Box
                                sx={{
                                    width: 26,
                                    height: 26,
                                    borderRadius: '50%',
                                    flexShrink: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    // the ring keeps saying "running", the icon inside only tells which adapter it is
                                    backgroundColor: alpha(theme.palette.success.main, 0.2),
                                    border: `1px solid ${alpha(theme.palette.success.main, 0.5)}`,
                                }}
                            >
                                {adapter.icon ? (
                                    <Icon
                                        src={adapter.icon}
                                        alt={adapter.name}
                                        // rounded as well: the square adapter images poked out of
                                        // the round ring at the corners
                                        style={{ width: 18, height: 18, borderRadius: '50%' }}
                                    />
                                ) : null}
                            </Box>
                            <Typography
                                variant="body2"
                                sx={{ flex: 1 }}
                            >
                                {adapter.name}
                            </Typography>
                            <Typography
                                variant="caption"
                                color="text.secondary"
                            >
                                v{adapter.version}
                            </Typography>
                            <Chip
                                size="small"
                                color="success"
                                variant="outlined"
                                label={adapter.instances > 1 ? t('%s instances', adapter.instances) : t('active')}
                            />
                        </Box>
                    ))
                ) : (
                    <Typography
                        variant="body2"
                        color="text.secondary"
                    >
                        {t('No running adapters')}
                    </Typography>
                )}
            </Card>
        );
    }

    /**
     * The one button in the heading of the chart card. It does one thing at a time, in this order:
     * a collapsed card opens again; while the history still records, it switches the recording off;
     * and once nothing is recorded any more, the card that has nothing left to show is collapsed.
     *
     * Collapsed comes first because a collapsed card is paused and therefore does not know whether
     * anything is being recorded - only opening it can find that out again.
     */
    onChartButton = (): void => {
        if (!this.state.chartMinimized && this.state.chartRecording) {
            void this.chartRef.current?.stopRecording();
            return;
        }

        const chartMinimized = !this.state.chartMinimized;
        (window._localStorage || window.localStorage).setItem(CHART_MINIMIZED_KEY, chartMinimized ? 'true' : 'false');
        this.setState({ chartMinimized });
    };

    /** Opens the dialog choosing the data points of the chart */
    renderChartSettingsButton(): React.JSX.Element {
        const { t } = this.props;

        return (
            <Tooltip title={t('Select data points')}>
                <IconButton
                    size="small"
                    onClick={() => this.setState({ chartSettingsOpen: true })}
                    aria-label={t('Select data points')}
                >
                    <SettingsIcon />
                </IconButton>
            </Tooltip>
        );
    }

    renderChartSettings(): React.JSX.Element | null {
        if (!this.state.chartSettingsOpen) {
            return null;
        }

        return (
            <ResourcesChartSettings
                socket={this.props.socket}
                currentHost={this.props.currentHost}
                series={this.state.chartSeries}
                theme={this.props.theme}
                themeType={this.props.themeType}
                lang={this.props.lang}
                t={this.props.t}
                onSave={chartSeries => {
                    saveSeries(this.props.currentHost, chartSeries);
                    this.setState({ chartSeries, chartSettingsOpen: false });
                }}
                onClose={() => this.setState({ chartSettingsOpen: false })}
            />
        );
    }

    /** The single button in the heading of the chart card - see `onChartButton` for the order */
    renderChartButton(): React.JSX.Element {
        const { t } = this.props;
        let icon: React.JSX.Element;
        let tooltip: string;

        if (this.state.chartMinimized) {
            icon = <UnfoldMoreIcon />;
            tooltip = t('Maximize');
        } else if (this.state.chartRecording) {
            icon = <StopIcon />;
            tooltip = t('Stop recording');
        } else {
            icon = <UnfoldLessIcon />;
            tooltip = t('Minimize');
        }

        return (
            <Tooltip title={tooltip}>
                <IconButton
                    size="small"
                    onClick={this.onChartButton}
                    aria-label={tooltip}
                >
                    {icon}
                </IconButton>
            </Tooltip>
        );
    }

    renderLog(): React.JSX.Element {
        const { t, theme } = this.props;
        const severityColor: Record<string, string> = {
            error: theme.palette.error.main,
            warn: theme.palette.warning.main,
        };

        return (
            <Card sx={{ flex: '2 1 460px', p: 2.5, minWidth: 0 }}>
                <CardTitle
                    title={t('System log')}
                    action={{ text: t('Show all'), onClick: () => this.props.handleNavigation('tab-logs') }}
                />
                {this.state.logs.length ? (
                    this.state.logs.slice(-(this.state.chartMinimized ? LOG_LINES_LARGE : LOG_LINES)).map((line, i) => (
                        <Box
                            // `line.key` is the timestamp and is NOT unique: several messages can
                            // arrive in the same millisecond, so the index always takes part
                            key={`${line.key ?? line.ts}_${i}`}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1.5,
                                py: 1,
                                borderTop: '1px solid',
                                borderColor: 'divider',
                                minWidth: 0,
                            }}
                        >
                            <Box
                                sx={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: '50%',
                                    flexShrink: 0,
                                    backgroundColor: severityColor[line.severity] || theme.palette.success.main,
                                }}
                            />
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ whiteSpace: 'nowrap' }}
                            >
                                {new Date(line.ts).toLocaleTimeString()}
                            </Typography>
                            <Typography
                                variant="caption"
                                sx={{
                                    color: severityColor[line.severity] || 'text.secondary',
                                    width: 34,
                                    flexShrink: 0,
                                }}
                            >
                                {line.severity}
                            </Typography>
                            <Typography
                                variant="caption"
                                sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            >
                                {Overview.logText(line)}
                            </Typography>
                        </Box>
                    ))
                ) : (
                    <Typography
                        variant="body2"
                        color="text.secondary"
                    >
                        {t('No messages')}
                    </Typography>
                )}
            </Card>
        );
    }

    render(): React.JSX.Element {
        const { t, theme } = this.props;
        const ok = this.state.hostAlive;
        const loaded = this.state.loaded;
        // the repository is loaded by the app, not by this tab - it may still be empty here
        const updates = AdminUtils.countAdapterUpdates(
            this.props.installed,
            this.props.repository,
            this.props.installedOtherHosts,
        );
        // the same comparison as on the hosts tab - nothing is shown while one of the versions is unknown
        const controllerAvailable = this.props.repository?.['js-controller']?.version;
        const controllerUpdate = AdminUtils.updateAvailable(
            this.state.controllerVersion,
            controllerAvailable,
            `js-controller on ${this.props.currentHost}`,
        );

        // an offline host has no notifications to show, "Offline" says more
        const notifications = loaded && ok ? this.state.systemNotifications : [];
        const attention = notifications.length > 0;
        let statusValue = PENDING;
        // stay neutral while loading: a red tile would claim the host is offline
        let statusColor = theme.palette.text.secondary;
        let statusHint = t('Loading...');
        if (attention) {
            statusValue = t('Attention');
            statusColor = notifications[0].severity === 'alert' ? theme.palette.error.main : theme.palette.warning.main;
            statusHint =
                notifications.length > 1
                    ? t('%s (and %s more)', notifications[0].name, notifications.length - 1)
                    : notifications[0].name;
        } else if (loaded) {
            statusValue = ok ? t('OK') : t('Offline');
            statusColor = ok ? theme.palette.success.main : theme.palette.error.main;
            statusHint = ok ? t('ioBroker is running') : t('Host does not answer');
        }
        const showNotifications =
            attention && this.props.showAdaptersWarning && this.state.notificationAnswer
                ? () =>
                      this.props.showAdaptersWarning!(
                          { [this.props.currentHost]: this.state.notificationAnswer },
                          this.props.currentHost,
                      )
                : null;

        // no padding at the top: the page starts directly below the app bar
        return (
            <Box
                sx={{
                    height: '100%',
                    overflow: 'auto',
                    p: 3,
                    pt: 0,
                    // the tiles come from gui-components and take no `sx`, so their tone - the same as
                    // on the quick access - is set from here
                    '& .MuiCard-root': raisedCardStyle(theme),
                }}
            >
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        mb: 2,
                        gap: 2,
                    }}
                >
                    {/* room for the floating menu button, see `menuButtonSpace` */}
                    {this.props.menuButtonSpace ? <Box sx={{ width: 40, flexShrink: 0 }} /> : null}
                    <Box>
                        <Typography sx={{ fontSize: '1.5rem', fontWeight: 700 }}>{t('Overview')}</Typography>
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            {t('System overview and status')}
                        </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        {loaded ? (
                            <Chip
                                size="small"
                                label={ok ? t('online') : t('offline')}
                                color={ok ? 'success' : 'error'}
                            />
                        ) : null}
                        {/* the backend gives it only to administrators */}
                        {this.props.socket.isAdministrator() ? (
                            <Tooltip title={t('Export documentation')}>
                                <IconButton
                                    size="small"
                                    aria-label={t('Export documentation')}
                                    onClick={() => this.setState({ documentationOpen: true })}
                                >
                                    <DocumentationIcon />
                                </IconButton>
                            </Tooltip>
                        ) : null}
                        {/* the host name is no longer written out - the selector already shows it */}
                        <Box sx={{ ml: 'auto', pl: 1 }}>{this.props.hostSelector}</Box>
                    </Box>
                </Box>

                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
                    <StatCard
                        title={t('System status')}
                        value={statusValue}
                        valueColor={loaded ? statusColor : undefined}
                        hint={statusHint}
                        color={statusColor}
                        // the tile leads to the hosts tab, where the js-controller is updated
                        chip={
                            controllerUpdate
                                ? {
                                      // short, so that it fits below "Attention" - the arrow says
                                      // "update" and the whole sentence is in the tooltip
                                      label: `js-controller ${controllerAvailable}`,
                                      color: 'warning',
                                      icon: <UpgradeIcon />,
                                      tooltip: t('js-controller %s available', controllerAvailable),
                                  }
                                : undefined
                        }
                        icon={<StatusIcon />}
                        // with open notifications it shows them, as the hosts tab does
                        onClick={showNotifications || (() => this.props.handleNavigation('tab-hosts'))}
                    />
                    <StatCard
                        title={t('Adapters')}
                        value={loaded ? String(this.state.adaptersTotal) : PENDING}
                        hint={
                            loaded
                                ? t(
                                      '%s active / %s inactive',
                                      this.state.adaptersActive,
                                      this.state.adaptersTotal - this.state.adaptersActive,
                                  )
                                : t('Loading...')
                        }
                        chip={
                            updates
                                ? {
                                      label: updates === 1 ? t('1 update') : t('%s updates', updates),
                                      color: 'warning',
                                  }
                                : undefined
                        }
                        color={theme.palette.primary.main}
                        icon={<AdapterIcon />}
                        onClick={() => this.props.handleNavigation('tab-adapters')}
                    />
                    <StatCard
                        title={t('Instances')}
                        value={loaded ? String(this.state.instancesTotal) : PENDING}
                        hint={
                            loaded
                                ? t(
                                      '%s active / %s inactive',
                                      this.state.instancesAlive,
                                      this.state.instancesTotal - this.state.instancesAlive,
                                  )
                                : t('Loading...')
                        }
                        color={theme.palette.secondary.main}
                        icon={<IconInstance />}
                        onClick={() => this.props.handleNavigation('tab-instances')}
                    />
                    <StatCard
                        title={t('Objects')}
                        value={
                            this.state.objectsLoaded ? this.state.objectsCount.toLocaleString(this.props.lang) : PENDING
                        }
                        hint={
                            this.state.objectsLoaded
                                ? t('%s states', this.state.statesCount.toLocaleString(this.props.lang))
                                : t('Loading...')
                        }
                        color={theme.palette.warning.main}
                        icon={<ObjectsIcon />}
                        onClick={() => this.props.handleNavigation('tab-objects')}
                    />
                </Box>

                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
                    {this.renderSystemInfo()}
                    {/*
                     * The card is hidden instead of unmounted: the chart keeps checking whether a
                     * history instance came up, and an unmounted component could never bring it back.
                     */}
                    <Card
                        sx={{
                            flex: '2 1 460px',
                            p: 2.5,
                            minWidth: 0,
                            // collapsed it must not be stretched to the height of the card beside it
                            alignSelf: this.state.chartMinimized ? 'flex-start' : undefined,
                            display: this.state.chartAvailable ? undefined : 'none',
                        }}
                    >
                        <CardTitle
                            title={t('Resource usage')}
                            actions={
                                <>
                                    {this.renderChartSettingsButton()}
                                    {this.renderChartButton()}
                                </>
                            }
                        />
                        {/*
                         * Kept mounted while minimized, only hidden: it is what notices that the
                         * history instance came back or that somebody switched the recording on
                         * elsewhere. `paused` stops it from reading anything meanwhile.
                         */}
                        <Box sx={{ display: this.state.chartMinimized ? 'none' : undefined }}>
                            <ResourcesChart
                                ref={this.chartRef}
                                socket={this.props.socket}
                                currentHost={this.props.currentHost}
                                series={this.state.chartSeries}
                                theme={this.props.theme}
                                themeType={this.props.themeType}
                                lang={this.props.lang}
                                t={t}
                                paused={this.state.chartMinimized}
                                onOpenSettings={() => this.setState({ chartSettingsOpen: true })}
                                onAvailabilityChange={available => {
                                    if (available !== this.state.chartAvailable) {
                                        this.setState({ chartAvailable: available });
                                    }
                                }}
                                onRecordingChange={recording => {
                                    if (recording !== this.state.chartRecording) {
                                        this.setState({ chartRecording: recording });
                                    }
                                }}
                            />
                        </Box>
                    </Card>
                </Box>

                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                    {this.renderAdapters()}
                    {this.renderLog()}
                </Box>
                {this.renderChartSettings()}
                {this.state.documentationOpen ? (
                    <DocumentationDialog
                        socket={this.props.socket}
                        t={t}
                        lang={this.props.lang}
                        onClose={() => this.setState({ documentationOpen: false })}
                    />
                ) : null}
            </Box>
        );
    }
}
