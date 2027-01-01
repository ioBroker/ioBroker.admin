import React, { Component } from 'react';
import semver from 'semver';

import {
    Avatar,
    Badge,
    Box,
    CircularProgress,
    FormControl,
    FormHelperText,
    IconButton,
    InputLabel,
    MenuItem,
    Select,
    Tooltip,
} from '@mui/material';

import {
    Refresh as RefreshIcon,
    Cached as CachedIcon,
    Build as BuildIcon,
    Edit as EditIcon,
    BugReport as BugReportIcon,
    Info as InfoIcon,
    Warning as WarningIcon,
    Error as ErrorIcon,
    RestartAlt as RestartAltIcon,
    SystemUpdateAlt as SystemUpdateAltIcon,
    ViewInAr as ContainerIcon,
    SyncAlt as PairIcon,
} from '@mui/icons-material';

import { BiChevronDown, BiChevronUp } from 'react-icons/bi';

import { amber, blue, green, grey, red } from '@mui/material/colors';

import {
    Utils,
    IconCopy,
    Router,
    type AdminConnection,
    type IobTheme,
    type ThemeType,
    type Translate,
    IconTrash,
} from '@iobroker/gui-components';

import type { HostsWorker, NotificationAnswer } from '@/Workers/HostsWorker';
import AdapterUpdateDialog, { type News } from '@/components/Adapters/AdapterUpdateDialog';
import JsControllerUpdater from '@/dialogs/JsControllerUpdater';
import JsControllerDialog from '@/dialogs/JsControllerDialog';
import BaseSettingsDialog from '@/dialogs/BaseSettingsDialog';
import OsUpdateDialog from '@/dialogs/OsUpdateDialog';
import SystemRebootDialog from '@/dialogs/SystemRebootDialog';
import DockerUpdateDialog from '@/dialogs/DockerUpdateDialog';
import RedundancyDialog from '@/dialogs/RedundancyDialog';
import RedundancyEndDialog from '@/dialogs/RedundancyEndDialog';
import RedundancySetupDialog from '@/dialogs/RedundancySetupDialog';
import PairSection from '@/components/Redundancy/PairSection';
import PairSetupSection from '@/components/Redundancy/PairSetupSection';
import { isDockerUpdateRunning, parseDockerAgent, parseDockerUpdateStatus } from '@/helpers/dockerUpdate';
import {
    FEATURE_OS_REBOOT,
    FEATURE_OS_UPGRADE,
    notIgnoredOsUpdates,
    type OsPackageUpdate,
    parseOsPackageUpdates,
    parseOsUpgradeStatus,
    parseStringList,
} from '@/helpers/osUpdates';
import { type PairState, type PairValues, getPairSummary, parsePair, watchPair } from '@/helpers/redundancy';
import { AREA_NAMES, type AreaName } from '@/helpers/redundancyDetails';
import { adminSettingsNow, subscribeAdminSettings } from '@/helpers/adminSettings';
import { CONTROLLER_CHANGELOG_URL } from '@/helpers/utils';
import type { RepoAdapterObject } from '@/components/Adapters/Utils';
import type { NotificationsCount } from '@/types';
import AdminUtils from '../../helpers/AdminUtils';
import HostEdit from './HostEdit';
import CustomModal from '../CustomModal';

export const boxShadow =
    '0 2px 2px 0 rgba(0, 0, 0, .14),0 3px 1px -2px rgba(0, 0, 0, .12),0 1px 5px 0 rgba(0, 0, 0, .2)';
export const boxShadowHover = '0 8px 17px 0 rgba(0, 0, 0, .2),0 6px 20px 0 rgba(0, 0, 0, .19)';

const FEATURE_CHECK_TIMEOUT_MS = 4_000;

export const blinkClasses = `
    @keyframes newValueAnimationHostDark {
        0% {
            color: #00f900;
        }
        80% {
            color: #008000;
        }
        100% {
            color: #fff;
        }
    }
    @keyframes newValueAnimationHostLight {
        0% {
            color: #00f900;
        }
        80% {
            color: #008000;
        }
        100% {
            color: #fff;
        }
    }
    .newValueHost-dark {
        animation: newValueAnimationHostDark 2s ease-in-out;
    }
    .newValueHost-light {
        animation: newValueAnimationHostLight 2s ease-in-out;
    }
    @keyframes colors {
        0% {
            left: -51px;
        }
        100% {
            left: 101%;
        }
    }
    @keyframes warning {
        0% {
            opacity: 1;
        }
        100% {
            opacity: 0.7;
        }
    }
    @keyframes red {
        0% {
            opacity: 1;
        }
        100% {
            opacity: 0.8;
        }
    }
    @keyframes onBlink-keys-dark {
        0% {
            color: #264d72;
        }
        80% {
            color: #3679be;
        }
        100% {
            color: #fff;
        }
    }
    @keyframes onBlink-keys-light {
        0% {
            color: #3679be;
        }
        80% {
            color: #264d72;
        }
        100% {
            color: #000;
        }
    }
    .onBlick-light {
        animation: onBlink-keys-light 2s ease-in-out;
        animation-iteration-count: 2;
        font-size: 12px;
        margin-left: 4px;
    }
    .onBlick-dark {
        animation: onBlink-keys-dark 2s ease-in-out;
        animation-iteration-count: 2;
        font-size: 12px;
        margin-left: 4px;
    }
    @keyframes height {
        0% {
            height: 0;
        },
        100% {
            height: 160px;
        }
    }
`;

export const genericStyles: Record<string, any> = {
    img: {
        width: 45,
        height: 45,
        margin: 'auto 0',
        position: 'relative',
        '&:after': {
            content: '""',
            position: 'absolute',
            zIndex: 2,
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'url("img/no-image.svg") 100% 100% no-repeat',
            backgroundSize: 'cover',
            backgroundColor: '#fff',
        },
    },
    collapseOff: {
        height: 0,
    },
    footerBlock: (theme: IobTheme) => ({
        background: theme.palette.background.default,
        p: '10px',
        display: 'flex',
        justifyContent: 'space-between',
    }),
    hidden: {
        display: 'none',
    },

    emptyButton: {
        width: 48,
    },
    greenText: (theme: IobTheme) => ({
        color: theme.palette.success.dark,
    }),
    wrapperAvailable: {
        display: 'flex',
        alignItems: 'center',
    },
    buttonUpdate: {
        border: `1px solid ${green[700]}`,
        padding: '2px 7px',
        borderRadius: '5px',
        display: 'flex',
        alignItems: 'center',
        cursor: 'pointer',
        transition: 'background 0.5s',
        '&:hover': {
            background: '#00800026',
        },
    },
    buttonUpdateIcon: {
        height: 20,
        width: 20,
        marginRight: 10,
    },
    debug: {
        backgroundColor: grey[700],
    },
    info: {
        backgroundColor: blue[700],
    },
    warn: {
        backgroundColor: amber[700],
    },
    error: {
        backgroundColor: red[700],
    },
    smallAvatar: {
        width: 24,
        height: 24,
    },
    formControl: {
        display: 'flex',
    },
    baseSettingsButton: {
        transform: 'rotate(45deg)',
    },
    tooltip: {
        pointerEvents: 'none',
    },
};

const arrayLogLevel = ['silly', 'debug', 'info', 'warn', 'error'];

function toggleClassName(el: HTMLElement, name: string): void {
    const classNames = el.className.split(' ');
    const pos = classNames.indexOf(name);
    if (pos !== -1) {
        classNames.splice(pos, 1);
        el.className = classNames.join(' ');
    }
    classNames.push(name);
    // el.className = classNames.join(' ');
    setTimeout(_classNames => (el.className = _classNames), 100, classNames.join(' '));
}

function getLogLevelIcon(level: ioBroker.LogLevel | ''): React.JSX.Element | null {
    if (level === 'debug') {
        return <BugReportIcon />;
    }
    if (level === 'info') {
        return <InfoIcon />;
    }
    if (level === 'warn') {
        return <WarningIcon />;
    }
    if (level === 'error') {
        return <ErrorIcon />;
    }
    return null;
}

export interface HostGenericProps {
    adminInstance: string;
    alive: boolean;
    available: string;
    executeCommandRemove: () => void;
    expertMode: boolean;
    hostData: Record<string, any> | string;
    hostId: `system.host.${string}`;
    host: ioBroker.HostObject;
    hostsWorker: HostsWorker;
    isCurrentHost: boolean;
    jsControllerInfo: RepoAdapterObject;
    lang: ioBroker.Languages;
    noTranslation: boolean;
    onUpdating: (isUpdating: boolean) => void;
    showAdaptersWarning: (notifications: Record<string, NotificationAnswer>, hostId: string) => void;
    socket: AdminConnection;
    systemConfig: ioBroker.SystemConfigObject;
    t: Translate;
    theme: IobTheme;
    themeType: ThemeType;
    toggleTranslation: () => void;
}

export interface HostGenericState {
    logLevel: ioBroker.LogLevel | '';
    logLevelSelect: ioBroker.LogLevel | '';
    hostNotifications: { notifications: NotificationAnswer | null } & NotificationsCount;
    openDialogLogLevel: boolean;
    hostUpdateDialog: boolean;
    updateAvailable: boolean;
    instructionDialog: boolean;
    updateDialog: boolean;
    baseSettingsDialog: boolean;
    editDialog: boolean;
    changeLog: string | null;
    /** Number of OS packages with updates (`osPackageUpdates`), without the ignored ones */
    osUpdatesCount: number;
    /** There are only updates that the user ignores */
    osUpdatesIgnored: boolean;
    /** An upgrade of the OS runs (`osUpgradeStatus`) */
    osUpgradeRunning: boolean;
    /** The system has to be restarted (`rebootRequired`) */
    rebootRequired: boolean;
    /** What needs the restart (`rebootRequiredPackages`) */
    rebootRequiredPackages: string[];
    /** The controller of the host can upgrade the OS (js-controller 8.1) */
    osUpgradeSupported: boolean;
    /** The controller of the host can restart the system (js-controller 8.1) */
    rebootSupported: boolean;
    osUpdateDialog: boolean;
    rebootDialog: boolean;
    /** Value of `dockerAgent`: iob-docker-agent that serves the container of the host (js-controller 8.1) */
    dockerAgentVal: unknown;
    /** An update of the container runs (`dockerUpdateStatus`) */
    dockerUpdateRunning: boolean;
    dockerUpdateDialog: boolean;
    /** The states of the redundant pair the host belongs to */
    pairValues: PairValues;
    /** Whether these states were read, so it is known whether there is a pair */
    isPairKnown: boolean;
    redundancyDialog: boolean;
    /** The dialog that sets up a redundant pair */
    redundancySetupDialog: boolean;
    /** The pair the user wants to end */
    redundancyEndDialog: PairState | null;
}

export default abstract class HostGeneric<
    TProps extends HostGenericProps,
    TState extends HostGenericState,
> extends Component<TProps, TState> {
    static formatInfo: Record<string, (value: any, t: Translate) => string> = {
        Uptime: AdminUtils.formatSeconds,
        'System uptime': AdminUtils.formatSeconds,
        RAM: AdminUtils.formatRam,
        Speed: AdminUtils.formatSpeed,
        'Disk size': AdminUtils.formatBytes,
        'Disk free': AdminUtils.formatBytes,
        time: val => new Date(val).toLocaleString(),
    };

    protected readonly refEvents = React.createRef<HTMLDivElement>();

    protected readonly refWarning = React.createRef<HTMLDivElement>();

    protected readonly refCpu = React.createRef<HTMLDivElement>();

    protected readonly refMem = React.createRef<HTMLDivElement>();

    protected readonly refUptime = React.createRef<HTMLDivElement>();

    private outputCache = '-';

    private inputCache = '-';

    private cpuCache = '- %';

    private memCache = '- %';

    private uptimeCache = '-';

    private diskFreeCache = 1;

    private diskSizeCache = 1;

    private diskWarningCache = 1;

    /** Whether the features for the OS updates were asked from the controller already, and if it was alive then */
    private osFeaturesCheckedAlive: boolean | null = null;

    private stopWatchingPair: (() => void) | null = null;
    /** The OS packages with updates, also the ignored ones */
    private osPackages: OsPackageUpdate[] = [];

    private unsubscribeSettings: (() => void) | undefined;

    constructor(props: TProps) {
        super(props);
        this.state = {
            logLevel: '',
            logLevelSelect: '',
            hostNotifications: { notifications: null, warning: 0, other: 0 },
            openDialogLogLevel: false,
            hostUpdateDialog: false,
            updateAvailable: false,
            instructionDialog: false,
            updateDialog: false,
            baseSettingsDialog: false,
            editDialog: false,
            changeLog: null,
            osUpdatesCount: 0,
            osUpdatesIgnored: false,
            osUpgradeRunning: false,
            rebootRequired: false,
            rebootRequiredPackages: [] as string[],
            osUpgradeSupported: false,
            rebootSupported: false,
            osUpdateDialog: false,
            rebootDialog: false,
            dockerAgentVal: null,
            dockerUpdateRunning: false,
            dockerUpdateDialog: false,
            pairValues: {},
            isPairKnown: false,
            redundancyDialog: false,
            redundancySetupDialog: false,
            redundancyEndDialog: null,
        } as TState;
    }

    /**
     * Derive the settings/base-settings dialog purely from the URL hash
     * `#tab-hosts/settings|base-settings/<hostId>`. The buttons and onClose handlers only navigate
     * (Router.doNavigate); this keeps the dialogs in sync with the URL (deep links, back/forward).
     */
    static getDerivedStateFromProps(
        props: HostGenericProps,
        state: HostGenericState,
    ): Partial<HostGenericState> | null {
        const location = Router.getLocation();
        const onThisHost = location.tab === 'tab-hosts' && location.id === props.hostId;
        const editDialog = onThisHost && location.dialog === 'settings';
        const baseSettingsDialog = onThisHost && location.dialog === 'base-settings';
        if (editDialog !== state.editDialog || baseSettingsDialog !== state.baseSettingsDialog) {
            return { editDialog, baseSettingsDialog };
        }
        return null;
    }

    /**
     * Get the initial disk states to show problems with disk usage
     */
    async getInitialDiskStates(): Promise<void> {
        const diskWarningState = await this.props.socket.getState(`${this.props.hostId}.diskWarning`);
        this.diskWarningCache = (diskWarningState?.val as number) ?? this.diskWarningCache;

        const diskFreeState = await this.props.socket.getState(`${this.props.hostId}.diskFree`);
        this.diskFreeCache = (diskFreeState?.val as number) ?? this.diskFreeCache;

        const diskSizeState = await this.props.socket.getState(`${this.props.hostId}.diskSize`);
        this.diskSizeCache = (diskSizeState?.val as number) ?? this.diskSizeCache;
    }

    notificationHandler = (notifications: Record<string, NotificationAnswer>): void => {
        if (notifications?.[this.props.hostId]) {
            this.setState({
                hostNotifications: {
                    notifications: notifications[this.props.hostId],
                    ...HostGeneric.calculateWarning(notifications[this.props.hostId]),
                },
            });
        }
    };

    readChangeLog(): void {
        if (!this.state.changeLog) {
            fetch(CONTROLLER_CHANGELOG_URL.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/'))
                .then(response => response.text())
                .then(data => this.setState({ changeLog: data }))
                .catch(e => console.error(`Cannot read changelog: ${e}`));
        }
    }

    componentDidMount(): void {
        this.props.hostsWorker.registerNotificationHandler(this.notificationHandler);

        void this.props.hostsWorker
            .getNotifications(this.props.hostId)
            .then(notifications => this.notificationHandler(notifications));

        void this.props.socket.subscribeState(`${this.props.hostId}.inputCount`, this.eventsInputFunc);
        void this.props.socket.subscribeState(`${this.props.hostId}.outputCount`, this.eventsOutputFunc);

        void this.props.socket.subscribeState(`${this.props.hostId}.cpu`, this.cpuFunc);
        void this.props.socket.subscribeState(`${this.props.hostId}.mem`, this.memFunc);
        void this.props.socket.subscribeState(`${this.props.hostId}.uptime`, this.uptimeFunc);

        void this.getInitialDiskStates().finally(async () => {
            await this.props.socket.subscribeState(`${this.props.hostId}.diskFree`, this.warningFunc);
            await this.props.socket.subscribeState(`${this.props.hostId}.diskSize`, this.warningFunc);
            await this.props.socket.subscribeState(`${this.props.hostId}.diskWarning`, this.warningFunc);
        });

        void this.props.socket.subscribeState(`${this.props.hostId}.logLevel`, this.logLevelFunc);

        this.unsubscribeSettings = subscribeAdminSettings(this.countOsUpdates);
        void this.props.socket.subscribeState(`${this.props.hostId}.osPackageUpdates`, this.osStateFunc);
        void this.props.socket.subscribeState(`${this.props.hostId}.osUpgradeStatus`, this.osStateFunc);
        void this.props.socket.subscribeState(`${this.props.hostId}.rebootRequired`, this.osStateFunc);
        void this.props.socket.subscribeState(`${this.props.hostId}.rebootRequiredPackages`, this.osStateFunc);
        void this.props.socket.subscribeState(`${this.props.hostId}.dockerAgent`, this.dockerStateFunc);
        void this.props.socket.subscribeState(`${this.props.hostId}.dockerUpdateStatus`, this.dockerStateFunc);
        this.stopWatchingPair = watchPair(this.props.socket, this.props.hostId, pairValues =>
            this.setState({ pairValues, isPairKnown: true }),
        );
    }

    componentWillUnmount(): void {
        this.props.hostsWorker.unregisterNotificationHandler(this.notificationHandler);
        this.props.socket.unsubscribeState(`${this.props.hostId}.inputCount`, this.eventsInputFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.outputCount`, this.eventsOutputFunc);

        this.props.socket.unsubscribeState(`${this.props.hostId}.cpu`, this.cpuFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.mem`, this.memFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.uptime`, this.uptimeFunc);

        this.props.socket.unsubscribeState(`${this.props.hostId}.diskFree`, this.warningFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.diskSize`, this.warningFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.diskWarning`, this.warningFunc);

        this.props.socket.unsubscribeState(`${this.props.hostId}.logLevel`, this.logLevelFunc);

        this.unsubscribeSettings?.();
        this.props.socket.unsubscribeState(`${this.props.hostId}.osPackageUpdates`, this.osStateFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.osUpgradeStatus`, this.osStateFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.rebootRequired`, this.osStateFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.rebootRequiredPackages`, this.osStateFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.dockerAgent`, this.dockerStateFunc);
        this.props.socket.unsubscribeState(`${this.props.hostId}.dockerUpdateStatus`, this.dockerStateFunc);
        this.stopWatchingPair?.();
    }

    dockerStateFunc = (id: string, state: ioBroker.State | null | undefined): void => {
        if (id.endsWith('.dockerAgent')) {
            this.setState({ dockerAgentVal: state?.val });
        } else {
            this.setState({ dockerUpdateRunning: isDockerUpdateRunning(parseDockerUpdateStatus(state?.val)) });
        }
    };

    /** Counts the updates of the operating system anew: the host reported others, or the ignored ones changed */
    countOsUpdates = (): void => {
        const ignored = adminSettingsNow().ignoredOsUpdates?.[this.props.hostId.replace(/^system\.host\./, '')];
        const osUpdatesCount = notIgnoredOsUpdates(this.osPackages, ignored).length;
        const osUpdatesIgnored = !osUpdatesCount && !!this.osPackages.length;
        if (osUpdatesCount !== this.state.osUpdatesCount || osUpdatesIgnored !== this.state.osUpdatesIgnored) {
            this.setState({ osUpdatesCount, osUpdatesIgnored }, this.checkOsFeatures);
        }
    };

    osStateFunc = (id: string, state: ioBroker.State | null | undefined): void => {
        const name = id.substring(this.props.hostId.length + 1);
        if (name === 'osPackageUpdates') {
            this.osPackages = parseOsPackageUpdates(state?.val);
            this.countOsUpdates();
        } else if (name === 'osUpgradeStatus') {
            this.setState(
                { osUpgradeRunning: parseOsUpgradeStatus(state?.val)?.status === 'running' },
                this.checkOsFeatures,
            );
        } else if (name === 'rebootRequired') {
            this.setState({ rebootRequired: state?.val === true }, this.checkOsFeatures);
        } else if (name === 'rebootRequiredPackages') {
            this.setState({ rebootRequiredPackages: parseStringList(state?.val) });
        }
    };

    /**
     * Ask the controller whether it can upgrade the OS and restart the system, once there is something to show,
     * and again when it was not alive before: it may have been upgraded meanwhile
     */
    checkOsFeatures = (): void => {
        if (
            !this.state.osUpdatesCount &&
            !this.state.osUpdatesIgnored &&
            !this.state.osUpgradeRunning &&
            !this.state.rebootRequired
        ) {
            return;
        }
        if (this.osFeaturesCheckedAlive === true || this.osFeaturesCheckedAlive === this.props.alive) {
            return;
        }
        const alive = this.props.alive;
        this.osFeaturesCheckedAlive = alive;
        if (!alive) {
            return;
        }
        void Promise.all([
            this.checkHostFeatureSupported(FEATURE_OS_UPGRADE),
            this.checkHostFeatureSupported(FEATURE_OS_REBOOT),
        ]).then(([osUpgradeSupported, rebootSupported]) => this.setState({ osUpgradeSupported, rebootSupported }));
    };

    eventsInputFunc = (_id: string, input: ioBroker.State | null | undefined): void => {
        this.inputCache = input && input.val !== null ? `⇥${input.val}` : '-';
        if (this.refEvents.current) {
            this.refEvents.current.innerHTML = `${this.inputCache} / ${this.outputCache}`;
            toggleClassName(this.refEvents.current, `newValueHost-${this.props.themeType || 'light'}`);
        }
    };

    eventsOutputFunc = (_id: string, output: ioBroker.State | null | undefined): void => {
        this.outputCache = output && output.val !== null ? `↦${output.val}` : '-';
        if (this.refEvents.current) {
            this.refEvents.current.innerHTML = `${this.inputCache} / ${this.outputCache}`;
            toggleClassName(this.refEvents.current, `newValueHost-${this.props.themeType || 'light'}`);
        }
    };

    warningFunc = (name_: string, state: ioBroker.State | null | undefined): void => {
        if (name_.endsWith('diskFree')) {
            this.diskFreeCache = (state?.val as number) || 0;
        } else if (name_.endsWith('diskSize')) {
            this.diskSizeCache = (state?.val as number) || 0;
        } else if (name_.endsWith('diskWarning')) {
            this.diskWarningCache = (state?.val as number) || 0;
        }
        const warning = (this.diskFreeCache / this.diskSizeCache) * 100 <= this.diskWarningCache;
        if (this.refWarning.current) {
            if (warning) {
                this.refWarning.current.setAttribute('title', this.props.t('Warning: Free space on disk is low'));
                this.refWarning.current.classList.add('warning');
            } else {
                this.refWarning.current.removeAttribute('title');
                this.refWarning.current.classList.remove('warning');
            }
        }
    };

    cpuFunc = (_id: string, state: ioBroker.State | null | undefined): void => {
        this.cpuCache = this.formatValue(state, '%');
        if (this.refCpu.current) {
            this.refCpu.current.innerHTML = this.cpuCache;
            toggleClassName(this.refCpu.current, `newValueHost-${this.props.themeType || 'light'}`);
        }
    };

    memFunc = (_id: string, state: ioBroker.State | null | undefined): void => {
        this.memCache = this.formatValue(state, '%');
        if (this.refMem.current) {
            this.refMem.current.innerHTML = this.memCache;
            toggleClassName(this.refMem.current, `newValueHost-${this.props.themeType || 'light'}`);
        }
    };

    uptimeFunc = (_id: string, state: ioBroker.State | null | undefined): void => {
        if (state?.val) {
            const d = Math.floor((state.val as number) / (3600 * 24));
            const h = Math.floor(((state.val as number) % (3600 * 24)) / 3600);
            this.uptimeCache = d ? `${d}d${h}h` : `${h}h`; // TODO translate
        }
        if (this.refUptime.current) {
            this.refUptime.current.innerHTML = this.uptimeCache;
            toggleClassName(this.refUptime.current, `newValueHost-${this.props.themeType || 'light'}`);
        }
    };

    static calculateWarning(notifications: NotificationAnswer | null): NotificationsCount {
        const count = { warning: 0, other: 0 };

        if (!notifications) {
            return count;
        }
        const { result } = notifications;
        if (!result || !result.system) {
            return count;
        }
        if (Object.keys(result.system.categories).length) {
            const obj = result.system.categories;

            for (const category of Object.values(obj)) {
                Object.keys(category.instances).forEach(() =>
                    category.severity === 'alert' ? count.warning++ : count.other++,
                );
            }
        }
        return count;
    }

    formatValue(state: ioBroker.State | null | undefined, unit: string): string {
        if (!state || state.val === null || state.val === undefined) {
            return `-${unit ? ` ${unit}` : ''}`;
        }
        if (this.props.systemConfig.common.isFloatComma) {
            return state.val.toString().replace('.', ',') + (unit ? ` ${unit}` : '');
        }
        return state.val + (unit ? ` ${unit}` : '');
    }

    logLevelFunc = (_id: string, state: ioBroker.State | null | undefined): void => {
        if (state) {
            this.setState({ logLevel: state.val as ioBroker.LogLevel, logLevelSelect: state.val as ioBroker.LogLevel });
        }
    };

    renderDialogLogLevel(): React.JSX.Element | null {
        if (!this.state.openDialogLogLevel) {
            return null;
        }
        return (
            <CustomModal
                theme={this.props.theme}
                title={this.props.t('Edit log level rule for %s', this.props.host.common.name)}
                onApply={() => {
                    this.props.socket
                        .setState(`${this.props.hostId}.logLevel`, this.state.logLevelSelect)
                        .catch(e => window.alert(this.props.t('Cannot set log level: %s', e.toString())));
                    this.setState({ openDialogLogLevel: false });
                }}
                onClose={() => this.setState({ openDialogLogLevel: false, logLevelSelect: this.state.logLevel })}
            >
                <FormControl
                    style={{ ...genericStyles.formControl, marginTop: 8 }}
                    variant="outlined"
                >
                    <InputLabel>{this.props.t('log level')}</InputLabel>
                    <Select
                        variant="standard"
                        value={this.state.logLevelSelect}
                        fullWidth
                        onChange={el => this.setState({ logLevelSelect: el.target.value as ioBroker.LogLevel })}
                    >
                        {arrayLogLevel.map(el => (
                            <MenuItem
                                key={el}
                                value={el}
                            >
                                {this.props.t(el)}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
                <FormControl
                    style={genericStyles.formControl}
                    variant="outlined"
                >
                    <FormHelperText>
                        {this.props.t('Log level will be reset to the saved level after the restart of the controller')}
                    </FormHelperText>
                    <FormHelperText>
                        {this.props.t('You can set the log level permanently in the base host settings')}
                        <BuildIcon style={genericStyles.baseSettingsButton} />
                    </FormHelperText>
                </FormControl>
            </CustomModal>
        );
    }

    onCopy(): void {
        const text = [];
        if (this.refCpu.current) {
            text.push(`CPU: ${this.refCpu.current.innerHTML}`);
        }
        if (this.refMem.current) {
            text.push(`RAM: ${this.refMem.current.innerHTML}`);
        }
        if (this.refUptime.current) {
            text.push(`${this.props.t('Uptime')}: ${this.refUptime.current.innerHTML}`);
        }
        text.push(`${this.props.t('Available')}: ${this.props.available}`);
        text.push(`${this.props.t('Installed')}: ${this.props.host.common.installedVersion}`);
        if (this.refEvents.current) {
            text.push(`${this.props.t('Events')}: ${this.refEvents.current.innerHTML}`);
        }

        if (this.props.hostData && typeof this.props.hostData === 'object') {
            const data: Record<string, any> = this.props.hostData;
            Object.keys(data).map(value =>
                text.push(
                    `${this.props.t(value)}: ${HostGeneric.formatInfo[value] ? HostGeneric.formatInfo[value](data[value], this.props.t) : data[value] || '--'}`,
                ),
            );
        }

        Utils.copyToClipboard(text.join('\n'));
        window.alert(this.props.t('Copied'));
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderUpdateButton(upgradeAvailable: boolean, style?: React.CSSProperties): React.JSX.Element {
        return upgradeAvailable ? (
            <Tooltip
                title={this.props.t('Update')}
                slotProps={{ popper: { sx: genericStyles.tooltip } }}
            >
                <Box
                    component="div"
                    onClick={event => {
                        event.stopPropagation();
                        return this.openHostUpdateDialog();
                    }}
                    sx={genericStyles.buttonUpdate}
                >
                    <IconButton
                        style={genericStyles.buttonUpdateIcon}
                        size="small"
                    >
                        <RefreshIcon />
                    </IconButton>
                    <span style={{ color: green[700] }}>{this.props.available}</span>
                </Box>
            </Tooltip>
        ) : (
            <span style={style}>{this.props.available}</span>
        );
    }

    /**
     * The updates of the operating system, whether it has to be restarted and the Docker container that
     * iob-docker-agent can update, as small buttons; null if there is nothing to show or the controller of the host
     * cannot do it (before js-controller 8.1)
     */
    // eslint-disable-next-line react/no-unused-class-component-methods
    renderOsIndicators(): React.JSX.Element | null {
        const showUpdates =
            this.state.osUpgradeSupported &&
            (this.state.osUpdatesCount > 0 || this.state.osUpdatesIgnored || this.state.osUpgradeRunning);
        // The states exist from js-controller 8.1, which can restart the system: if it may, it says when asked
        const showReboot = this.state.rebootRequired;
        // js-controller 8.1 writes the state only while an agent serves the container, so it can update it
        const dockerAgent = parseDockerAgent(this.state.dockerAgentVal);
        const showDocker = !!dockerAgent || this.state.dockerUpdateRunning;
        const pair = parsePair(this.state.pairValues);
        if (!showUpdates && !showReboot && !showDocker && !pair) {
            return null;
        }
        let dockerTooltip = '';
        if (this.state.dockerUpdateRunning) {
            dockerTooltip = this.props.t('The container is being updated');
        } else if (dockerAgent?.update?.available) {
            dockerTooltip = this.props.t('A newer image of %s is available.', dockerAgent.container.image.ref);
        } else if (dockerAgent) {
            dockerTooltip = this.props.t('Docker container: %s', dockerAgent.container.image.ref);
        }
        return (
            <Box
                component="span"
                sx={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}
            >
                {pair ? this.renderPairIndicator(pair) : null}
                {showUpdates ? (
                    <Tooltip
                        title={
                            this.state.osUpgradeRunning
                                ? this.props.t('The operating system is being upgraded')
                                : this.state.osUpdatesIgnored
                                  ? this.props.t('The updates of the operating system are ignored')
                                  : this.props.t('%s updates of the operating system', this.state.osUpdatesCount)
                        }
                        slotProps={{ popper: { sx: genericStyles.tooltip } }}
                    >
                        <IconButton
                            size="small"
                            onClick={event => {
                                event.stopPropagation();
                                this.setState({ osUpdateDialog: true });
                            }}
                        >
                            {this.state.osUpgradeRunning ? (
                                <CircularProgress size={20} />
                            ) : (
                                <Badge
                                    badgeContent={this.state.osUpdatesCount}
                                    max={999}
                                    color="primary"
                                >
                                    {/* pale without a number: it only leads back to the ignored updates */}
                                    <SystemUpdateAltIcon
                                        sx={this.state.osUpdatesIgnored ? { opacity: 0.4 } : undefined}
                                    />
                                </Badge>
                            )}
                        </IconButton>
                    </Tooltip>
                ) : null}
                {showReboot ? (
                    <Tooltip
                        title={`${this.props.t('The system has to be restarted to finish the updates.')}${
                            this.state.rebootRequiredPackages.length
                                ? ` ${this.props.t('Needed by: %s', this.state.rebootRequiredPackages.join(', '))}`
                                : ''
                        }`}
                        slotProps={{ popper: { sx: genericStyles.tooltip } }}
                    >
                        <span>
                            <IconButton
                                size="small"
                                aria-label={this.props.t('Restart system')}
                                sx={{ color: amber[700] }}
                                disabled={!this.state.rebootSupported || !this.props.alive}
                                onClick={event => {
                                    event.stopPropagation();
                                    this.setState({ rebootDialog: true });
                                }}
                            >
                                <RestartAltIcon />
                            </IconButton>
                        </span>
                    </Tooltip>
                ) : null}
                {showDocker ? (
                    <Tooltip
                        title={dockerTooltip}
                        slotProps={{ popper: { sx: genericStyles.tooltip } }}
                    >
                        <IconButton
                            size="small"
                            color={dockerAgent?.update?.available ? 'primary' : 'default'}
                            onClick={event => {
                                event.stopPropagation();
                                this.setState({ dockerUpdateDialog: true });
                            }}
                        >
                            {this.state.dockerUpdateRunning ? (
                                <CircularProgress size={20} />
                            ) : (
                                <Badge
                                    variant="dot"
                                    color="primary"
                                    invisible={!dockerAgent?.update?.available}
                                >
                                    <ContainerIcon />
                                </Badge>
                            )}
                        </IconButton>
                    </Tooltip>
                ) : null}
            </Box>
        );
    }

    /**
     * Shows how the redundant pair is, and opens its dialog
     *
     * @param pair the state of the pair
     */
    renderPairIndicator(pair: PairState): React.JSX.Element {
        const { severity, text } = getPairSummary(pair);
        const { copying, progress, slave } = pair;
        const copyText = copying
            ? `${this.props.t('Is being copied')}: ${this.props.t(AREA_NAMES[copying as AreaName] ?? copying)}${progress === null ? '' : `, ${progress} %`}`
            : '';
        return (
            <Tooltip
                title={
                    <>
                        <div>{`${this.props.t('Redundant pair')}: ${this.props.t(text, slave)}`}</div>
                        {copyText ? <div>{copyText}</div> : null}
                    </>
                }
                slotProps={{ popper: { sx: genericStyles.tooltip } }}
            >
                <IconButton
                    size="small"
                    color={severity}
                    aria-label={this.props.t('Redundant pair')}
                    onClick={event => {
                        event.stopPropagation();
                        this.setState({ redundancyDialog: true });
                    }}
                >
                    <PairIcon />
                    {copying ? (
                        <CircularProgress
                            size={30}
                            color="info"
                            variant={progress === null ? 'indeterminate' : 'determinate'}
                            value={progress ?? undefined}
                            aria-label={copyText}
                            sx={{ position: 'absolute' }}
                        />
                    ) : null}
                </IconButton>
            </Tooltip>
        );
    }

    /** The redundant pair in the data of the host, or the offer to set up one */
    // eslint-disable-next-line react/no-unused-class-component-methods
    renderPairSection(): React.JSX.Element | null {
        const pair = parsePair(this.state.pairValues);
        return pair ? (
            <PairSection
                pair={pair}
                t={this.props.t}
                onOpen={() => this.setState({ redundancyDialog: true })}
            />
        ) : this.props.alive && this.state.isPairKnown ? (
            <PairSetupSection
                socket={this.props.socket}
                hostId={this.props.hostId}
                t={this.props.t}
                onOpen={() => this.setState({ redundancySetupDialog: true })}
            />
        ) : null;
    }

    renderRedundancyDialog(): React.JSX.Element | null {
        if (this.state.redundancySetupDialog) {
            return (
                <RedundancySetupDialog
                    socket={this.props.socket}
                    hostId={this.props.hostId}
                    hostName={this.props.host.common.name}
                    pair={parsePair(this.state.pairValues)}
                    t={this.props.t}
                    onClose={() => this.setState({ redundancySetupDialog: false })}
                />
            );
        }
        if (this.state.redundancyEndDialog) {
            return (
                <RedundancyEndDialog
                    socket={this.props.socket}
                    hostId={this.props.hostId}
                    hostName={this.props.host.common.name}
                    pair={this.state.redundancyEndDialog}
                    t={this.props.t}
                    onClose={() => this.setState({ redundancyEndDialog: null })}
                />
            );
        }
        return this.state.redundancyDialog ? (
            <RedundancyDialog
                socket={this.props.socket}
                hostId={this.props.hostId}
                hostName={this.props.host.common.name}
                t={this.props.t}
                onSetup={() => this.setState({ redundancyDialog: false, redundancySetupDialog: true })}
                onEnd={pair => this.setState({ redundancyDialog: false, redundancyEndDialog: pair })}
                onClose={() => this.setState({ redundancyDialog: false })}
            />
        ) : null;
    }

    renderOsDialogs(): React.JSX.Element | null {
        if (this.state.osUpdateDialog) {
            return (
                <OsUpdateDialog
                    socket={this.props.socket}
                    hostId={this.props.hostId}
                    hostName={this.props.host.common.name}
                    rebootSupported={this.state.rebootSupported}
                    t={this.props.t}
                    onClose={() => this.setState({ osUpdateDialog: false })}
                />
            );
        }
        if (this.state.dockerUpdateDialog) {
            return (
                <DockerUpdateDialog
                    socket={this.props.socket}
                    hostId={this.props.hostId}
                    hostName={this.props.host.common.name}
                    t={this.props.t}
                    onClose={() => this.setState({ dockerUpdateDialog: false })}
                />
            );
        }
        if (this.state.rebootDialog) {
            return (
                <SystemRebootDialog
                    socket={this.props.socket}
                    hostId={this.props.hostId}
                    hostName={this.props.host.common.name}
                    packages={this.state.rebootRequiredPackages}
                    t={this.props.t}
                    onClose={() => this.setState({ rebootDialog: false })}
                />
            );
        }
        return null;
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderHostBaseEdit(): React.JSX.Element | null {
        return this.props.expertMode ? (
            <Tooltip
                title={this.props.t('Host Base Settings')}
                slotProps={{ popper: { sx: genericStyles.tooltip } }}
            >
                <div>
                    <IconButton
                        size="large"
                        disabled={!this.props.alive}
                        onClick={e => {
                            e.stopPropagation();
                            Router.doNavigate('tab-hosts', 'base-settings', this.props.hostId);
                        }}
                    >
                        <BuildIcon style={genericStyles.baseSettingsButton} />
                    </IconButton>
                </div>
            </Tooltip>
        ) : null;
    }

    /**
     * Render a button to extend the component in general the component can be extended by clicking anywhere on it
     * However, it is used as an additional indicator that it is expandable
     */
    // eslint-disable-next-line react/no-unused-class-component-methods
    renderExtendButton(
        /** if host is expanded */
        open: boolean,
    ): React.JSX.Element {
        return (
            <Tooltip
                title={this.props.t(open ? 'collapse' : 'Expand')}
                slotProps={{ popper: { sx: genericStyles.tooltip } }}
            >
                <div>
                    <IconButton size="large">{open ? <BiChevronUp /> : <BiChevronDown />}</IconButton>
                </div>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderRestartButton(): React.JSX.Element {
        return (
            <Tooltip
                title={this.props.t('Restart host')}
                slotProps={{ popper: { sx: genericStyles.tooltip } }}
            >
                <div>
                    <IconButton
                        size="large"
                        disabled={!this.props.alive}
                        onClick={event => {
                            event.stopPropagation();
                            this.props.socket
                                .restartController(this.props.hostId)
                                .catch((err: string) => window.alert(`Cannot restart: ${err}`));
                        }}
                    >
                        <CachedIcon />
                    </IconButton>
                </div>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderEditButton(): React.JSX.Element {
        return (
            <IconButton
                size="large"
                onClick={event => {
                    event.stopPropagation();
                    Router.doNavigate('tab-hosts', 'settings', this.props.hostId);
                }}
            >
                <EditIcon />
            </IconButton>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderRemoveButton(): React.JSX.Element {
        // A disabled button has no mouse events: the span shows the tooltip and keeps the click away from the row
        return (
            <Tooltip
                title={
                    this.props.isCurrentHost
                        ? this.props.t('You cannot delete the current host')
                        : this.props.alive
                          ? this.props.t('You cannot delete host, when it is alive')
                          : this.props.t('Remove')
                }
                slotProps={{ popper: { sx: genericStyles.tooltip } }}
            >
                <span
                    style={genericStyles.emptyButton}
                    onClick={event => event.stopPropagation()}
                >
                    <IconButton
                        size="large"
                        aria-label={this.props.t('Remove')}
                        disabled={this.props.alive || this.props.isCurrentHost}
                        onClick={event => {
                            event.stopPropagation();
                            this.props.executeCommandRemove();
                        }}
                    >
                        <IconTrash />
                    </IconButton>
                </span>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderCopyButton(style?: React.CSSProperties): React.JSX.Element {
        return (
            <Tooltip
                title={this.props.t('Copy')}
                slotProps={{ popper: { sx: genericStyles.tooltip } }}
            >
                <IconButton
                    size="large"
                    onClick={() => this.onCopy()}
                    style={style}
                >
                    <IconCopy />
                </IconButton>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderLogLevel(): React.JSX.Element {
        return (
            <Tooltip
                title={`${this.props.t('loglevel')} ${this.state.logLevel}`}
                slotProps={{ popper: { sx: genericStyles.tooltip } }}
            >
                <IconButton
                    size="large"
                    onClick={event => {
                        event.stopPropagation();
                        this.setState({ openDialogLogLevel: true });
                    }}
                >
                    <Avatar style={{ ...genericStyles.smallAvatar, ...genericStyles[this.state.logLevel] }}>
                        {getLogLevelIcon(this.state.logLevel)}
                    </Avatar>
                </IconButton>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderNotificationsBadge(children?: React.ReactNode, styled?: boolean): React.JSX.Element {
        return (
            <Badge
                sx={
                    styled
                        ? {
                              right: -3,
                              top: 13,
                              padding: '0 4px',
                              cursor: 'pointer',
                          }
                        : { cursor: 'pointer' }
                }
                title={this.props.t('Hosts notifications')}
                badgeContent={this.state.hostNotifications.warning + this.state.hostNotifications.other}
                style={genericStyles.badge}
                color={this.state.hostNotifications.warning > 0 ? 'error' : 'secondary'}
                onClick={e => {
                    e.stopPropagation();
                    this.props.showAdaptersWarning(
                        { [this.props.hostId]: this.state.hostNotifications.notifications },
                        this.props.hostId,
                    );
                }}
            >
                {children}
            </Badge>
        );
    }

    private async checkHostFeatureSupported(feature: string): Promise<boolean> {
        let timer: ReturnType<typeof setTimeout> | undefined;

        try {
            const result = await Promise.race([
                this.props.socket.checkFeatureSupportedByHost(this.props.hostId, feature, true),
                new Promise<false>(resolve => {
                    timer = setTimeout(() => resolve(false), FEATURE_CHECK_TIMEOUT_MS);
                }),
            ]);

            return result === true;
        } catch {
            return false;
        } finally {
            if (timer) {
                clearTimeout(timer);
            }
        }
    }

    async openHostUpdateDialog(): Promise<void> {
        const updateAvailable = await this.checkHostFeatureSupported('CONTROLLER_UI_UPGRADE');

        this.setState({
            hostUpdateDialog: true,
            updateAvailable,
        });

        this.readChangeLog();
    }

    renderHostUpdateDialog(): React.JSX.Element | null {
        if (!this.state.hostUpdateDialog) {
            return null;
        }

        return (
            <AdapterUpdateDialog
                adapter={this.props.host.common.name}
                adapterObject={this.props.jsControllerInfo}
                t={this.props.t}
                textUpdate={
                    this.state.updateAvailable ? this.props.t('Start update') : this.props.t('Show instructions')
                }
                textInstruction={this.props.t('Show whole changelog')}
                rightDependencies
                news={this.getNews()}
                toggleTranslation={this.props.toggleTranslation}
                noTranslation={this.props.noTranslation}
                onUpdate={() => {
                    if (this.state.updateAvailable) {
                        this.setState({ hostUpdateDialog: false, updateDialog: true });
                    } else {
                        this.setState({ hostUpdateDialog: false, instructionDialog: true });
                    }
                }}
                theme={this.props.theme}
                installedVersion={this.props.host.common.installedVersion}
                onInstruction={() => {
                    window.open(CONTROLLER_CHANGELOG_URL, '_blank');
                }}
                onClose={() => this.setState({ hostUpdateDialog: false })}
                socket={this.props.socket}
                host={this.props.hostId}
            />
        );
    }

    renderUpdateDialog(): React.JSX.Element | null {
        if (this.state.updateAvailable && this.state.updateDialog) {
            return (
                <JsControllerUpdater
                    socket={this.props.socket}
                    hostId={this.props.hostId}
                    version={this.props.jsControllerInfo.version}
                    onClose={() => this.setState({ updateDialog: false })}
                    adminInstance={this.props.adminInstance}
                    onUpdating={(isUpdating: boolean) => this.props.onUpdating(isUpdating)}
                    themeType={this.props.themeType}
                />
            );
        }

        if (this.state.instructionDialog) {
            return (
                <JsControllerDialog
                    socket={this.props.socket}
                    hostId={this.props.hostId}
                    version={this.props.jsControllerInfo.version}
                    onClose={() => this.setState({ instructionDialog: false })}
                />
            );
        }

        return null;
    }

    static extractNews(changelog: string, version: string): string {
        const lines = changelog.split('\n');
        let news = '';
        let started = false;
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].startsWith('## ')) {
                if (started) {
                    break;
                }
                if (lines[i].startsWith(`## ${version}`)) {
                    started = true;
                }
            } else if (started) {
                news += `${lines[i].replace(/^\*\s*/, '').replace(/^\(\w+\)\s*/, '')}\n`;
            }
        }
        return news;
    }

    getNews(all?: boolean): News[] {
        const adapter = this.props.jsControllerInfo;
        const installed = this.props.host.common.installedVersion;
        const news: News[] = [];

        const adapterNews = adapter?.news;
        if (installed && adapterNews) {
            Object.keys(adapterNews).forEach(version => {
                try {
                    if (semver.gt(version, installed) || all) {
                        let downloaded = false;
                        let newsText: string = this.props.noTranslation
                            ? adapterNews[version].en
                            : adapterNews[version][this.props.lang] || adapterNews[version].en;

                        if (adapterNews[version].en === 'see CHANGELOG.md' && this.state.changeLog) {
                            // try to find news in CHANGELOG
                            const found = HostGeneric.extractNews(this.state.changeLog, version);
                            if (found) {
                                newsText = found;
                                downloaded = true;
                            }
                        }

                        news.push({
                            version,
                            news: newsText,
                            downloaded,
                        });
                    }
                } catch {
                    // ignore it
                    console.warn(
                        `Cannot compare "${version}" and "${installed}" of js-controller on ${this.props.host._id}`,
                    );
                }
            });
        }

        return news;
    }

    baseSettingsSettingsDialog(): React.JSX.Element | null {
        if (!this.state.baseSettingsDialog) {
            return null;
        }

        return (
            <BaseSettingsDialog
                key="base"
                currentHost={this.props.hostId}
                themeType={this.props.themeType}
                currentHostName={this.props.host.common.name}
                onClose={() => Router.doNavigate('tab-hosts')}
                socket={this.props.socket}
                t={this.props.t}
            />
        );
    }

    renderEditObjectDialog(): React.JSX.Element | null {
        if (!this.state.editDialog) {
            return null;
        }

        return (
            <HostEdit
                obj={this.props.host}
                t={this.props.t}
                onClose={obj => {
                    Router.doNavigate('tab-hosts');
                    if (obj) {
                        this.props.socket
                            .setObject(obj._id, obj)
                            .then(() => this.forceUpdate())
                            .catch(e => alert(`Cannot write object: ${e}`));
                    }
                }}
            />
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderDialogs(): React.JSX.Element {
        return (
            <>
                {this.renderDialogLogLevel()}
                {this.renderHostUpdateDialog()}
                {this.renderUpdateDialog()}
                {this.renderEditObjectDialog()}
                {this.baseSettingsSettingsDialog()}
                {this.renderOsDialogs()}
                {this.renderRedundancyDialog()}
            </>
        );
    }
}
