import React, { Component, type JSX } from 'react';
import cronstrue from 'cronstrue';
import { CronExpressionParser } from 'cron-parser';

import 'cronstrue/locales/en';
import 'cronstrue/locales/de';
import 'cronstrue/locales/es';
import 'cronstrue/locales/fr';
import 'cronstrue/locales/it';
import 'cronstrue/locales/nl';
import 'cronstrue/locales/pl';
import 'cronstrue/locales/pt_BR';
import 'cronstrue/locales/ru';
import 'cronstrue/locales/uk';
import 'cronstrue/locales/zh_CN';

import {
    Box,
    Button,
    CardMedia,
    Checkbox,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControl,
    FormControlLabel,
    FormHelperText,
    IconButton,
    InputLabel,
    MenuItem,
    Select,
    Tooltip,
} from '@mui/material';

import {
    Close as CloseIcon,
    Warning as WarningIcon,
    Error as ErrorIcon,
    Settings as SettingsIcon,
    Schedule as ScheduleIcon,
    Memory as MemoryIcon,
    DataObject as ObjectsIcon,
    Build as BuildIcon,
    Input as InputIcon,
    Edit as EditIcon,
    ImportExport as ImportExportIcon,
    ViewCompact as ViewCompactIcon,
    LowPriority as LowPriorityIcon,
    Storage as HostIcon,
    SettingsEthernet as PortIcon,
} from '@mui/icons-material';

import {
    DialogConfirm,
    SelectWithIcon,
    DialogComplexCron,
    type AdminConnection,
    TextWithIcon,
    Router,
    type IobTheme,
    type ThemeType,
    type Translate,
    IconPlayPause,
    IconStatusLed,
    IconTrash,
    IconRefresh,
} from '@iobroker/gui-components';
import { amber, blue, green, grey, orange, red } from '@mui/material/colors';

import State from '@/components/State';
import InstanceInfo from '@/components/Instances/InstanceInfo';
import VersionNews from '@/components/Adapters/VersionNews';
import {
    GUESSED_RESOURCE_STYLE,
    usedResourceConflictText,
    usedResourceIcon,
    usedResourceTypeName,
} from '@/components/UsedResources';
import {
    describeUsedResource,
    usedResourceKey,
    GUESSED_PORT_TEXT,
    isUsedResourceGuessed,
    type HostUsedResource,
} from '@/helpers/usedResources';
import { DEFAULT_OBJECTS_WARN_LIMIT, ObjectsWarnLimitDialog } from '@/components/ObjectsWarnLimit';
import { controllerKnowsLogLevelOff } from '@/helpers/logLevelOff';
import sentry from '@/assets/sentry.svg';
import noSentry from '@/assets/sentryNo.svg';
import CustomModal from '../CustomModal';
import LinksDialog, { type InstanceLink } from './LinksDialog';
import AdminUtils from '../../helpers/AdminUtils';
import { objectLockedText } from '../../helpers/permissions';
import { compactGroupSettings } from '@/helpers/adminSettings';
import type { RepositoryWorker } from '../../Workers/RepositoryWorker';
import { HostList, TextWithIcons } from '@/components/EntityIcon';

/** Whether both objects have the same attributes with identical values */
function shallowEqual(a: object, b: object): boolean {
    const keysA = Object.keys(a);
    if (keysA.length !== Object.keys(b).length) {
        return false;
    }
    return keysA.every(
        key =>
            Object.prototype.hasOwnProperty.call(b, key) &&
            (a as Record<string, unknown>)[key] === (b as Record<string, unknown>)[key],
    );
}

const arrayLogLevel: InstanceLogLevel[] = ['silly', 'debug', 'info', 'warn', 'error'];

/** Log level of an instance: with `off` the instance logs nothing at all, not even errors */
export type InstanceLogLevel = ioBroker.LogLevel | 'off';

export const arrayTier = [
    { value: 1, desc: '1: Logic adapters' },
    { value: 2, desc: '2: Data provider adapters' },
    { value: 3, desc: '3: Other adapters' },
];

const boxShadow = '0 2px 2px 0 rgba(0, 0, 0, .14),0 3px 1px -2px rgba(0, 0, 0, .12),0 1px 5px 0 rgba(0, 0, 0, .2)';
const boxShadowHover = '0 8px 17px 0 rgba(0, 0, 0, .2),0 6px 20px 0 rgba(0, 0, 0, .19)';

export const styles: Record<string, any> = {
    root: (theme: IobTheme) => ({
        position: 'relative',
        m: '10px',
        width: 300,
        minHeight: 200,
        background: theme.palette.background.default,
        boxShadow,
        display: 'flex',
        flexDirection: 'column',
        transition: 'box-shadow 0.5s',
        '&:hover': {
            boxShadow: boxShadowHover,
        },
    }),
    imageBlock: {
        background: 'silver',
        minHeight: 60,
        display: 'flex',
        padding: '0 10px 0 10px',
        position: 'relative',
        justifyContent: 'space-between',
        transition: 'background 0.5s',
    },
    logLevel: {
        width: '100%',
        marginBottom: 5,
    },
    hostInfo: {
        width: '100%',
    },
    addCompact: {
        width: '100%',
        marginBottom: 5,
    },
    selectStyle: {
        display: 'flex',
        margin: 5,
        justifyContent: 'space-around',
    },
    hide: {
        visibility: 'hidden',
    },
    tooltip: {
        pointerEvents: 'none',
    },
    deleting: {
        position: 'relative',
        '&:before': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            zIndex: 100,
            opacity: '.3 !important',
            background: 'repeating-linear-gradient(135deg, #333, #333 10px, #888 10px, #888 20px)',
        },
    },
    enabled: {
        color: green[400],
        '&:hover': {
            backgroundColor: green[200],
        },
    },
    disabled: {
        color: red[400],
        '&:hover': {
            backgroundColor: red[200],
        },
    },
    sentry: {
        width: 24,
        height: 24,
        objectFit: 'fill',
        filter: 'invert(0%) sepia(90%) saturate(1267%) hue-rotate(-260deg) brightness(99%) contrast(97%)',
    },
    displayFlex: {
        display: 'flex',
    },
    marginLeft5: {
        marginLeft: 5,
    },
    marginRight5: {
        marginRight: 5,
    },
    instanceStateNotEnabled1: {
        backgroundColor: 'rgba(192, 192, 192, 0.2)',
    },
    instanceStateNotEnabled2: {
        backgroundColor: 'rgba(192, 192, 192, 0.15)',
    },
    instanceStateNotAlive1: {
        backgroundColor: 'rgba(255,14,14,0.2)',
    },
    instanceStateNotAlive2: {
        backgroundColor: 'rgba(255,14,14, 0.15)',
    },
    instanceStateAliveNotConnected1: {
        backgroundColor: 'rgba(255, 177, 0, 0.1)',
    },
    instanceStateAliveNotConnected2: {
        backgroundColor: 'rgba(255, 177, 0, 0.15)',
    },
    instanceStateAliveAndConnected1: {
        backgroundColor: 'rgba(0, 255, 0, 0.1)',
    },
    instanceStateAliveAndConnected2: {
        backgroundColor: 'rgba(0, 255, 0, 0.15)',
    },
    // Runs as web-extension: green, but with a slightly different opacity to distinguish it from a normal running instance
    instanceStateAliveAndConnectedWebExtension1: {
        backgroundColor: 'rgba(0, 255, 0, 0.25)',
    },
    instanceStateAliveAndConnectedWebExtension2: {
        backgroundColor: 'rgba(0, 255, 0, 0.3)',
    },
    statusIcon_green: {
        // square
        border: '2px solid grey',
        borderRadius: 2,
    },
    statusIcon_red: {
        // circle
        border: '2px solid grey',
        borderRadius: 20,
    },
    statusIcon_orange: {
        // triangle
        border: 0,
        borderRadius: 0,
    },
    statusIcon_orangeDevice: {
        // triangle
        border: 0,
        borderRadius: 0,
    },
    statusIcon_blue: {
        // watch
        border: '2px solid grey',
        borderRadius: 20,
    },
    statusIcon_grey: {
        // circle ?
        border: '2px solid grey',
        borderRadius: 20,
    },
    statusIcon_missing: {
        // the icon brings its own shape
        border: 0,
        borderRadius: 0,
    },
    orangeDevice: {
        // backgroundColor: orange[700]
        color: orange[300],
    },
    button: {
        // used in sx too and in this.styles
        padding: '5px',
        transition: 'opacity 0.2s',
        height: 34,
    },
    hiddenOpacity: {
        opacity: 0,
        cursor: 'default',
    },
    smallAvatar: {
        width: 24,
        height: 24,
    },
    statusIndicator: {
        marginLeft: 8,
    },
    green: {
        // backgroundColor: green[700]
        color: green[700],
    },
    red: {
        // backgroundColor: red[700]
        color: red[700],
    },
    grey: {
        // backgroundColor: grey[700]
        color: grey[700],
    },
    blue: {
        // backgroundColor: blue[700]
        color: '#0055a9', // blue[700]
    },
    orange: {
        // backgroundColor: orange[700]
        color: orange[400],
    },

    transparent: {
        color: 'transparent',
        backgroundColor: 'transparent',
    },
    silly: {},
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
    off: {
        backgroundColor: grey[900],
    },
    scheduleIcon: {
        color: '#dc8e00',
    },
    memoryIcon: {
        color: '#dc8e00',
    },
    contrast0: {
        filter: 'contrast(0%)',
    },
    hidden: {
        display: 'none',
    },
    okSymbol: {
        width: 20,
        height: 20,
        margin: 2,
        borderRadius: 2,
        // border: '2px solid #00000000',
    },
    okSymbolInner: {
        width: 'calc(100% - 2px)',
        height: 'calc(100% - 2px)',
        borderRadius: 2,
        margin: 1,
        backgroundColor: '#66bb6a',
    },
    editButton: {
        minHeight: 32,
        '& .admin-edit-button': AdminUtils.isTouchDevice()
            ? undefined
            : {
                  display: 'none',
                  maxHeight: 32,
              },
        '&:hover': AdminUtils.isTouchDevice()
            ? undefined
            : {
                  '& .admin-edit-button': {
                      display: 'block',
                  },
              },
    },
};

export interface InstanceEntry {
    id: string;
    obj: ioBroker.InstanceObject;
    host: string;
    version: string;
    mode: ioBroker.InstanceMode;
    image: string;
    canStart: boolean;
    adapter: string;
    config: boolean;
    links: InstanceLink[];
    jsonConfig: boolean;
    materialize: boolean;
    compactMode: boolean;
    schedule: null | string;
    loglevel: InstanceLogLevel;
    stoppedWhenWebExtension: boolean | undefined;
    compact: boolean;
    name: string;
    enabled: boolean;
}

export type InstanceStatusType = 'green' | 'red' | 'orangeDevice' | 'orange' | 'grey' | 'blue';

export interface InstanceItem {
    id: string; // system.adapter.accuweather.0
    nameId: string; // accuweather.0
    logLevel: InstanceLogLevel;
    mode: string;
    compactGroup: number | null | string;
    tier: 1 | 2 | 3;
    memoryLimitMB: number;
    /** `system.adapter.<instance>.objectsWarnLimit`: js-controller warns above this number of objects, `null` if not set */
    objectsWarnLimit: number | null;
    /**
     * The instance runs on Python rather than on Node.js (`common.platform`).
     *
     * A few of the controls below only mean something on Node: the RAM limit becomes
     * `--max-old-space-size`, and compact mode loads an adapter into the controller's own Node.js
     * process. js-controller ignores both for a Python instance -- so offering them here would let
     * a user set a memory limit against an adapter they believe is leaking and never learn that
     * nothing happened.
     */
    isPython: boolean;
    port: number | null;
    /** What the instance registered on its host: ports, serial ports, USB devices... (js-controller 8.0 on) */
    usedResources: HostUsedResource[];
    /** `common.declareUsedResources`: whether the adapter reports its resources itself, see `isUsedResourceGuessed` */
    declareUsedResources: boolean | undefined;
    name: string;
    stoppedWhenWebExtension: boolean | undefined;
    running: boolean;
    connected: boolean | string | null;
    connectedToHost: boolean;
    alive: boolean;
    /** When the alive state was written last: every update lets the status indicator pulse */
    aliveTs: number;
    inputOutput: {
        stateInput: number;
        stateOutput: number;
    };
    /** The memory used by the process of the instance in MB */
    memRss: number;
    loglevelIcon: JSX.Element | null;
    logLevelObject: InstanceLogLevel;
    modeSchedule: boolean;
    checkCompact: boolean;
    compact: boolean;
    /** The color the user gave the compact group the instance runs in, `null` without or outside of a group */
    compactGroupColor: string | null;
    /** The name the user gave that compact group, `null` without */
    compactGroupTitle: string | null;
    category: string;
    supportCompact: boolean;
    checkSentry: boolean;
    sentry: boolean;
    host: string;
    status: InstanceStatusType;
    /**
     * The adapter of this instance is not installed on the host the instance is assigned to.
     *
     * Such an instance can never start, and nothing told about it so far: it simply stayed red like
     * every stopped one. A restored backup leaves them behind - the objects of an adapter come back
     * with the backup, while the code of an adapter that has left the repository cannot be installed
     * any more. False as long as the host did not answer, see `getInstalledAdaptersPerHost`.
     */
    adapterMissing: boolean;
    allowInstanceSettings: boolean;
    allowInstanceDelete: boolean;
    allowInstanceLink: boolean;
}

export interface InstanceContext {
    adminInstance: string;
    onDeleteInstance: (instance: InstanceEntry, deleteCustom: boolean, deleteAdapter?: boolean) => void;
    deleteCustomSupported: boolean;
    hosts: ioBroker.HostObject[];
    lang: ioBroker.Languages;
    setMaxCompactGroupNumber: (maxCompactGroupNumber: number) => void;
    t: Translate;
    themeType: ThemeType;
    theme: IobTheme;
    getInstanceStatus: (obj: ioBroker.InstanceObject) => InstanceStatusType;
    socket: AdminConnection;
    /** Reads the news of the installed versions */
    repositoryWorker: RepositoryWorker;
    expertMode: boolean;
    maxCompactGroupNumber: number;
    states: Record<string, ioBroker.State>;
    onToggleExpanded: (inst: string, expanded: boolean) => void;
    onRegisterClose: (inst: string, close: (() => void) | null) => void;
    /**
     * True if at least one of the currently shown instances has a port or registered a resource on its
     * host, so the resources column is displayed
     */
    hasAnyResource: boolean;
    /** Why the user may not change instances (start, stop, settings, edits) - `null` if he may */
    lockedChange: string | null;
    /** Why the user may not delete instances - `null` if he may */
    lockedDelete: string | null;
}

export interface InstanceGenericProps {
    hidden?: boolean;
    id: string;
    instance: InstanceEntry;
    deleting: boolean;
    item: InstanceItem;
    context: InstanceContext;
    idx: number;
    saveScrollPosition: () => void;
}

export interface InstanceGenericState {
    openSelectCompactGroup: boolean;

    openDialog: boolean;
    openDialogCron: boolean;
    openDialogSchedule: boolean;
    openDialogName: boolean;
    openDialogLogLevel: boolean;
    openDialogDelete: number | boolean;
    openDialogMemoryLimit: boolean;
    openDialogObjectsWarnLimit: boolean;
    openDialogHost: boolean;
    openDialogCompact: boolean;
    openDialogTier: boolean;

    showLinks: boolean;
    showStopAdminDialog: string | false;
    logLevel: InstanceLogLevel;
    logOnTheFly: boolean;
    compactGroup: string | number;
    maxCompactGroupNumber: number;
    tier: 1 | 2 | 3;
    host: string;
    deleteCustom: boolean;
    visibleEdit: boolean;

    expanded: boolean;

    /** The user started (true) or stopped (false) the instance: a ring turns until it really runs or stopped */
    startTarget?: boolean | null;
    /** Restart of a daemon: it has to stop first ('down') and to be alive again ('up') */
    restarting?: 'down' | 'up' | null;
    /** The restart was seen to finish: the restart button shows a check mark */
    restartOk?: boolean;
}

/**
 * A button the user may not use. Not `disabled`: a disabled button gets no mouse events, and its
 * tooltip could not tell which right is missing.
 */
const LOCKED_STYLE: React.CSSProperties = { opacity: 0.4, cursor: 'not-allowed' };

/** The ring of the start/stop button gives up after this time, e.g. if the instance crashes right away */
const START_TIMEOUT = 30_000;

export default abstract class InstanceGeneric<
    TProps extends InstanceGenericProps,
    TState extends InstanceGenericState,
> extends Component<TProps, TState> {
    protected abstract styles: Record<string, any>;

    componentDidMount(): void {
        this.props.context.onRegisterClose(this.props.id, this.commandClose);
    }

    componentWillUnmount(): void {
        this.props.context.onRegisterClose(this.props.id, null);
        if (this.startTimer) {
            clearTimeout(this.startTimer);
            this.startTimer = null;
        }
        if (this.restartTimer) {
            clearTimeout(this.restartTimer);
            this.restartTimer = null;
        }
    }

    componentDidUpdate(): void {
        if (
            this.state.startTarget !== undefined &&
            this.state.startTarget !== null &&
            this.isStartReached(this.state.startTarget)
        ) {
            this.setState({ startTarget: null });
        }
        if (this.state.restarting === 'down' && !this.props.item.alive) {
            this.setState({ restarting: 'up' });
        } else if (this.state.restarting === 'up' && this.props.instance.mode === 'daemon' && this.props.item.alive) {
            if (this.restartTimer) {
                clearTimeout(this.restartTimer);
                this.restartTimer = null;
            }
            this.setState({ restarting: null, restartOk: true });
        }
    }

    private startTimer: ReturnType<typeof setTimeout> | null = null;

    private restartTimer: ReturnType<typeof setTimeout> | null = null;

    /**
     * Restarts the instance. The button turns until a daemon stopped and is alive again (at most
     * `START_TIMEOUT`), for any other instance only for a moment
     */
    restart(): void {
        const daemon = this.props.instance.mode === 'daemon';
        if (this.restartTimer) {
            clearTimeout(this.restartTimer);
        }
        this.restartTimer = setTimeout(
            () => {
                this.restartTimer = null;
                // a daemon that is not alive again in time gets no check mark
                this.setState({ restarting: null, restartOk: !daemon });
            },
            daemon ? START_TIMEOUT : 1_200,
        );
        this.setState({ restarting: daemon ? 'down' : 'up', restartOk: undefined });
        void this.props.context.socket.extendObject(`system.adapter.${this.props.instance.id}`, {});
    }

    /** A daemon has started when it is alive, any other instance as soon as it is enabled */
    isStartReached(running: boolean): boolean {
        if (this.props.item.running !== running) {
            return false;
        }
        if (this.props.instance.mode !== 'daemon') {
            return true;
        }
        return running ? this.props.item.alive : !this.props.item.alive;
    }

    startStop(running: boolean): void {
        if (this.startTimer) {
            clearTimeout(this.startTimer);
        }
        this.startTimer = setTimeout(() => {
            this.startTimer = null;
            this.setState({ startTarget: null });
        }, START_TIMEOUT);
        this.setState({ startTarget: running });
        void this.setCommonValue(`system.adapter.${this.props.instance.id}`, { enabled: running });
    }

    /**
     * A row renders only when something it shows has changed.
     *
     * The list renders anew with every changed state of any instance (memRss, inputCount...), up to once
     * a second, and rendering all rows took ~0.4 s with 120 instances. `item` and `context` are built anew
     * for every rendering of the list, so they are compared by their content.
     */
    shouldComponentUpdate(nextProps: Readonly<TProps>, nextState: Readonly<TState>): boolean {
        if (!shallowEqual(this.state, nextState)) {
            return true;
        }
        const { item, context, ...rest } = this.props;
        const { item: nextItem, context: nextContext, ...nextRest } = nextProps;
        return (
            !shallowEqual(rest, nextRest) ||
            !shallowEqual(context, nextContext) ||
            !InstanceGeneric.sameItem(item, nextItem)
        );
    }

    /** Whether two list entries of an instance show the same */
    static sameItem(a: InstanceItem, b: InstanceItem): boolean {
        const keys = Object.keys(b) as (keyof InstanceItem)[];
        if (keys.length !== Object.keys(a).length) {
            return false;
        }
        return keys.every(key => {
            if (a[key] === b[key] || key === 'loglevelIcon') {
                // the icon is a new element every time and follows from `logLevel`
                return true;
            }
            if (key === 'inputOutput') {
                return (
                    a.inputOutput.stateInput === b.inputOutput.stateInput &&
                    a.inputOutput.stateOutput === b.inputOutput.stateOutput
                );
            }
            if (key === 'usedResources') {
                return (
                    a.usedResources.length === b.usedResources.length &&
                    a.usedResources.every((resource, i) => resource === b.usedResources[i])
                );
            }
            return false;
        });
    }

    // eslint-disable-next-line react/no-unused-class-component-methods,class-methods-use-this
    getDefaultState(props: TProps): InstanceGenericState {
        return {
            openDialog: false,
            openSelectCompactGroup: false,
            openDialogCron: false,
            openDialogSchedule: false,
            openDialogName: false,
            openDialogLogLevel: false,
            openDialogDelete: false,
            openDialogMemoryLimit: false,
            openDialogObjectsWarnLimit: false,
            openDialogHost: false,
            openDialogCompact: false,
            openDialogTier: false,
            showLinks: false,
            showStopAdminDialog: false,
            logLevel: props.item.logLevel,
            logOnTheFly: false,
            compactGroup: InstanceGeneric.compactGroupNumber(props.item.compactGroup),
            maxCompactGroupNumber: props.context.maxCompactGroupNumber,
            tier: props.item.tier,
            host: props.instance.host,
            deleteCustom: false,
            visibleEdit: false,
            expanded: false,
        };
    }

    static isCompact(obj: ioBroker.InstanceObject | null): boolean {
        return obj?.common?.runAsCompactMode || false;
    }

    isSentry(): boolean {
        return !!this.props.context.states[`system.adapter.${this.props.instance.id}.plugins.sentry.enabled`]?.val;
    }

    static getSchedule(obj: ioBroker.InstanceObject | null): string {
        return obj?.common?.schedule || '';
    }

    static isRunning(obj: ioBroker.InstanceObject): boolean {
        return obj?.common?.onlyWWW || obj?.common?.enabled;
    }

    static isCompactGroup(obj: ioBroker.InstanceObject): number | null {
        // 0 is the group in the process of js-controller
        return obj?.common?.compactGroup ?? null;
    }

    /**
     * The number of a compact group: 0 runs in the process of js-controller, 1 is the default group, which
     * js-controller also takes if none is set.
     *
     * @param group the number, `controller`, `default` or a number as text
     */
    static compactGroupNumber(group: number | string | null | undefined): number {
        if (group === 'controller') {
            return 0;
        }
        if (group === null || group === undefined || group === '' || group === 'default') {
            return 1;
        }
        const num = typeof group === 'number' ? group : parseInt(group, 10);
        return Number.isNaN(num) ? 1 : num;
    }

    /**
     * The name of a compact group as the select and the filter show it: `controller`, `default` or the number
     *
     * @param group the number of the group, empty for the default group
     */
    static compactGroupName(group: number | string | null | undefined): string {
        const num = InstanceGeneric.compactGroupNumber(group);
        return num === 0 ? 'controller' : num === 1 ? 'default' : num.toString();
    }

    static getSentrySettings(obj: ioBroker.InstanceObject): boolean {
        return !!obj?.common?.plugins?.sentry;
    }

    static isModeSchedule(obj: ioBroker.InstanceObject): boolean {
        return obj?.common?.mode === 'schedule';
    }

    static getMemoryLimitMB(obj: ioBroker.InstanceObject): number {
        return obj?.common?.memoryLimitMB || 0;
    }

    static getRestartSchedule(obj: ioBroker.InstanceObject): string {
        return obj?.common?.restartSchedule ? obj.common.restartSchedule : '';
    }

    async setCommonValue(id: string, common: Partial<ioBroker.InstanceCommon>): Promise<void> {
        try {
            await this.props.context.socket.extendObject(id, { common });
        } catch (error) {
            window.alert(error);
        }
    }

    commandClose = (): void => this.setState({ expanded: false });

    toggleSentry(): void {
        const sentryEnabled = !this.isSentry();
        this.props.context.socket
            .setState(`system.adapter.${this.props.instance.id}.plugins.sentry.enabled`, sentryEnabled, true)
            .catch(e => window.alert(`Cannot set sentry: ${e}`));
    }

    setTier(instance: InstanceEntry, tier: 1 | 2 | 3): void {
        void this.setCommonValue(`system.adapter.${instance.id}`, { tier });
    }

    setName(instance: InstanceEntry, value: string): void {
        void this.setCommonValue(`system.adapter.${instance.id}`, { titleLang: value });
    }

    /**
     * Log levels the instance can get: `off` only if js-controller on its host knows it, or if the
     * instance has it already, so that the select is not empty
     */
    getLogLevels(): InstanceLogLevel[] {
        const host = this.props.context.hosts.find(item => item._id === `system.host.${this.props.instance.host}`);
        if (
            controllerKnowsLogLevelOff(host?.common?.installedVersion) ||
            this.props.item.logLevel === 'off' ||
            this.props.item.logLevelObject === 'off'
        ) {
            return [...arrayLogLevel, 'off'];
        }
        return arrayLogLevel;
    }

    setLogLevel(instance: InstanceEntry, loglevel: InstanceLogLevel, logOnTheFlyValue: boolean): void {
        if (logOnTheFlyValue) {
            void this.props.context.socket.setState(`system.adapter.${instance.id}.logLevel`, loglevel);
        } else {
            // `off` is not in the types of js-controller yet, but the controllers that get it offered know it
            void this.setCommonValue(`system.adapter.${instance.id}`, { loglevel: loglevel as ioBroker.LogLevel });
        }
    }

    setSchedule(instance: InstanceEntry, schedule: string | null): void {
        if (schedule) {
            void this.setCommonValue(`system.adapter.${instance.id}`, { schedule });
        } else {
            this.props.context.socket
                .getObject(`system.adapter.${instance.id}`)
                .then(obj => {
                    if (obj && obj.common.schedule !== '') {
                        obj.common.schedule = '';
                        this.props.context.socket
                            .setObject(obj._id, obj)
                            .catch(e => window.alert(`Cannot set schedule: ${e}`));
                    }
                })
                .catch(e => window.alert(`Cannot set schedule: ${e}`));
        }
    }

    setMemoryLimitMB(instance: InstanceEntry, memoryLimitMB: number): void {
        void this.setCommonValue(`system.adapter.${instance.id}`, { memoryLimitMB });
    }

    toggleCompactMode(): void {
        void this.setCommonValue(`system.adapter.${this.props.instance.id}`, {
            runAsCompactMode: !InstanceGeneric.isCompact(this.props.instance.obj),
        });
    }

    setRestartSchedule(instance: InstanceEntry, restartSchedule: string): void {
        if (restartSchedule) {
            void this.setCommonValue(`system.adapter.${instance.id}`, { restartSchedule });
        } else {
            void this.props.context.socket.getObject(`system.adapter.${instance.id}`).then(obj => {
                if (obj && obj.common.restartSchedule !== '') {
                    obj.common.restartSchedule = '';
                    void this.props.context.socket.setObject(obj._id, obj);
                }
            });
        }
    }

    setHost(instance: InstanceEntry, host: string): void {
        void this.setCommonValue(`system.adapter.${instance.id}`, { host });
    }

    setCompactGroup(instance: InstanceEntry, compactGroup: string | number): void {
        compactGroup =
            compactGroup === 'controller' ? 0 : compactGroup === 'default' ? 1 : parseInt(compactGroup as string, 10);

        void this.setCommonValue(`system.adapter.${instance.id}`, { compactGroup });
        if (this.props.context.maxCompactGroupNumber < compactGroup) {
            this.props.context.setMaxCompactGroupNumber(compactGroup);
        }
    }

    /**
     * The name and the color the user gave a compact group of the host of this instance, for the list of groups
     *
     * @param group the number of the group
     */
    renderCompactGroupLabel(group: number): JSX.Element | null {
        const settings = compactGroupSettings(this.props.instance.host, group);
        if (!settings) {
            return null;
        }
        return (
            <span style={{ display: 'inline-flex', alignItems: 'center', marginLeft: 8, opacity: 0.8 }}>
                {settings.color ? (
                    <span
                        style={{
                            display: 'inline-block',
                            width: 12,
                            height: 12,
                            borderRadius: '50%',
                            background: settings.color,
                            marginRight: 6,
                        }}
                    />
                ) : null}
                {settings.name}
            </span>
        );
    }

    getMemory(): number {
        return this.props.item.memRss;
    }

    renderDeleteDialog(): JSX.Element {
        return (
            <Dialog
                onClose={() => this.setState({ openDialogDelete: false, openDialog: false })}
                open={!0}
            >
                <DialogTitle>{this.props.context.t('Please confirm')}</DialogTitle>
                <DialogContent>
                    {this.state.openDialogDelete === 1
                        ? this.props.context.t(
                              'Are you sure you want to delete the instance "%s" or whole adapter "%s"?',
                              this.props.instance.id,
                              this.props.instance.id.split('.')[0],
                          )
                        : this.props.context.t(
                              'Are you sure you want to delete the instance %s?',
                              this.props.instance.id,
                          )}
                    {this.props.context.deleteCustomSupported && this.props.instance.obj.common.supportCustoms && (
                        <br />
                    )}
                    {this.props.context.deleteCustomSupported && this.props.instance.obj.common.supportCustoms && (
                        <FormControlLabel
                            control={
                                <Checkbox
                                    checked={this.state.deleteCustom}
                                    onChange={e => this.setState({ deleteCustom: e.target.checked })}
                                />
                            }
                            label={this.props.context.t('Delete all custom object settings of this adapter too')}
                        />
                    )}
                </DialogContent>
                <DialogActions>
                    {this.state.openDialogDelete === 1 ? (
                        <Button
                            startIcon={<IconTrash />}
                            onClick={() => {
                                this.props.context.onDeleteInstance(this.props.instance, this.state.deleteCustom, true);
                                this.setState({ deleteCustom: false, openDialogDelete: false, openDialog: false });
                            }}
                            variant="contained"
                            style={{ background: 'red', color: 'white' }}
                        >
                            {this.props.context.t('Delete adapter')}
                        </Button>
                    ) : null}
                    <Button
                        startIcon={<IconTrash />}
                        onClick={() => {
                            this.props.context.onDeleteInstance(this.props.instance, this.state.deleteCustom);
                            this.setState({ deleteCustom: false, openDialogDelete: false, openDialog: false });
                        }}
                        variant="contained"
                        color="primary"
                    >
                        {this.props.context.t('Delete instance')}
                    </Button>
                    <Button
                        color="grey"
                        onClick={() => this.setState({ openDialogDelete: false, openDialog: false })}
                        variant="contained"
                        startIcon={<CloseIcon />}
                    >
                        {this.props.context.t('Cancel')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }

    renderEditNameDialog(): JSX.Element {
        return (
            <CustomModal
                theme={this.props.context.theme}
                title={this.props.context.t('Enter title for %s', this.props.instance.id)}
                disableApplyIfNotChanged
                textInput
                defaultValue={AdminUtils.getText(this.props.item.name, this.props.context.lang)}
                onApply={value => {
                    this.setName(this.props.instance, value.toString());
                    this.setState({ openDialogName: false, openDialog: false });
                }}
                onClose={() => this.setState({ openDialogName: false, openDialog: false })}
            />
        );
    }

    renderEditLogLevelDialog(): JSX.Element {
        return (
            <CustomModal
                theme={this.props.context.theme}
                title={this.props.context.t('Edit log level rule for %s', this.props.instance.id)}
                onApply={() => {
                    this.setLogLevel(this.props.instance, this.state.logLevel, this.state.logOnTheFly);
                    this.setState({ openDialogLogLevel: false, openDialog: false });
                }}
                disableApply={this.state.logLevel === this.props.item.logLevel}
                onClose={() =>
                    this.setState({ openDialogLogLevel: false, logLevel: this.props.item.logLevel, openDialog: false })
                }
            >
                <FormControl
                    style={this.styles.logLevel}
                    variant="standard"
                >
                    <InputLabel>{this.props.context.t('log level')}</InputLabel>
                    <Select
                        variant="standard"
                        value={this.state.logLevel}
                        fullWidth
                        onChange={el => this.setState({ logLevel: el.target.value })}
                    >
                        {this.getLogLevels().map(el => (
                            <MenuItem
                                key={el}
                                value={el}
                            >
                                {this.props.context.t(el === 'off' ? 'loglevel_off' : el)}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
                <FormControl variant="outlined">
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={this.state.logOnTheFly}
                                onChange={e => this.setState({ logOnTheFly: e.target.checked })}
                            />
                        }
                        label={this.props.context.t('Without restart')}
                    />
                    <FormHelperText>
                        {this.state.logOnTheFly
                            ? this.props.context.t('Will be reset to the saved log level after restart of adapter')
                            : this.props.context.t('Log level will be saved permanently')}
                    </FormHelperText>
                </FormControl>
            </CustomModal>
        );
    }

    renderEditMemoryLimitDialog(): JSX.Element {
        return (
            <CustomModal
                theme={this.props.context.theme}
                title={this.props.context.t('Edit memory limit rule for %s', this.props.instance.id)}
                onApply={value => {
                    this.setMemoryLimitMB(this.props.instance, parseFloat(value.toString()) || 0);
                    this.setState({ openDialogMemoryLimit: false, openDialog: false });
                }}
                disableApplyIfNotChanged
                textInput
                defaultValue={this.props.item.memoryLimitMB}
                help={this.props.context.t(
                    'Default V8 has a memory limit of 512mb on 32-bit systems, and 1gb on 64-bit systems. The limit can be raised by setting --max-old-space-size to a maximum of ~1gb (32-bit) and ~1.7gb (64-bit)',
                )}
                onClose={() => this.setState({ openDialogMemoryLimit: false, openDialog: false })}
            />
        );
    }

    renderEditHostDialog(): JSX.Element {
        return (
            <CustomModal
                theme={this.props.context.theme}
                title={this.props.context.t('Edit host for %s', this.props.instance.id)}
                onApply={() => {
                    this.setHost(this.props.instance, this.state.host);
                    this.setState({ openDialogHost: false, openDialog: false });
                }}
                disableApply={this.state.host === this.props.instance.host}
                onClose={() =>
                    this.setState({ openDialogHost: false, host: this.props.instance.host, openDialog: false })
                }
            >
                <SelectWithIcon
                    themeType={this.props.context.themeType}
                    value={this.state.host}
                    list={this.props.context.hosts}
                    removePrefix="system.host."
                    fullWidth
                    style={this.styles.hostInfo}
                    onChange={(host: string) => this.setState({ host })}
                    lang={this.props.context.lang}
                    t={this.props.context.t}
                />
            </CustomModal>
        );
    }

    renderEditCompactGroupDialog(): JSX.Element {
        return (
            <CustomModal
                theme={this.props.context.theme}
                title={this.props.context.t('Edit compact groups for %s', this.props.instance.id)}
                onApply={() => {
                    this.setCompactGroup(this.props.instance, this.state.compactGroup);
                    this.setState({ openDialogCompact: false, openDialog: false });
                }}
                disableApply={
                    this.state.compactGroup === InstanceGeneric.compactGroupNumber(this.props.item.compactGroup)
                }
                onClose={() =>
                    this.setState({
                        openDialogCompact: false,
                        openDialog: false,
                        compactGroup: InstanceGeneric.compactGroupNumber(this.props.item.compactGroup),
                        maxCompactGroupNumber: this.props.context.maxCompactGroupNumber,
                    })
                }
            >
                <FormControl
                    style={this.styles.addCompact}
                    variant="standard"
                >
                    <InputLabel>{this.props.context.t('compact groups')}</InputLabel>
                    <Select
                        variant="standard"
                        autoWidth
                        onClose={() => this.setState({ openSelectCompactGroup: false })}
                        onOpen={() => this.setState({ openSelectCompactGroup: true })}
                        open={this.state.openSelectCompactGroup}
                        value={InstanceGeneric.compactGroupName(this.state.compactGroup)}
                        // the values are `controller`, `default` and the numbers as text: parsed, the first two were NaN and saved as 0
                        onChange={el =>
                            this.setState({ compactGroup: InstanceGeneric.compactGroupNumber(el.target.value) })
                        }
                    >
                        <div
                            onClick={e => {
                                e.preventDefault();
                                e.stopPropagation();
                            }}
                            style={this.styles.selectStyle}
                        >
                            <Button
                                color="grey"
                                onClick={() =>
                                    this.setState({
                                        openSelectCompactGroup: false,
                                        compactGroup: this.state.maxCompactGroupNumber + 1,
                                        maxCompactGroupNumber: this.state.maxCompactGroupNumber + 1,
                                    })
                                }
                                variant="outlined"
                            >
                                {this.props.context.t('Add compact group')}
                            </Button>
                        </div>
                        <MenuItem value="controller">
                            {this.props.context.t('with js-controller')}
                            {this.renderCompactGroupLabel(0)}
                        </MenuItem>
                        <MenuItem value="default">
                            {this.props.context.t('default group')}
                            {this.renderCompactGroupLabel(1)}
                        </MenuItem>
                        {Array(this.state.maxCompactGroupNumber - 1)
                            .fill(0)
                            .map((_, idx) => (
                                <MenuItem
                                    key={idx}
                                    value={(idx + 2).toString()}
                                >
                                    {idx + 2}
                                    {this.renderCompactGroupLabel(idx + 2)}
                                </MenuItem>
                            ))}
                    </Select>
                </FormControl>
            </CustomModal>
        );
    }

    renderEditTierDialog(): JSX.Element {
        return (
            <CustomModal
                theme={this.props.context.theme}
                title={this.props.context.t('Set tier for %s', this.props.instance.id)}
                onApply={() => {
                    this.setTier(this.props.instance, this.state.tier);
                    this.setState({ openDialogTier: false, openDialog: false });
                }}
                help={this.props.context.t('Tiers define the order of adapters when the system starts.')}
                disableApply={this.state.tier === this.props.item.tier}
                onClose={() => this.setState({ openDialogTier: false, tier: this.props.item.tier, openDialog: false })}
            >
                <FormControl
                    style={this.styles.logLevel}
                    variant="standard"
                >
                    <InputLabel>{this.props.context.t('Tiers')}</InputLabel>
                    <Select
                        variant="standard"
                        value={this.state.tier}
                        fullWidth
                        onChange={el => this.setState({ tier: Number(el.target.value) as 1 | 2 | 3 })}
                    >
                        {arrayTier.map(el => (
                            <MenuItem
                                key={el.value}
                                value={el.value}
                            >
                                {this.props.context.t(el.desc)}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            </CustomModal>
        );
    }

    renderStopAdminDialog(): JSX.Element | null {
        if (!this.state.showStopAdminDialog) {
            return null;
        }

        return (
            <DialogConfirm
                title={this.props.context.t('Please confirm')}
                text={this.props.context.t('stop_admin', this.props.context.adminInstance)}
                ok={this.props.context.t('Stop admin')}
                onClose={result => {
                    if (result) {
                        void this.setCommonValue(this.state.showStopAdminDialog as string, { enabled: false });
                    }
                    this.setState({ showStopAdminDialog: false, openDialog: false });
                }}
            />
        );
    }

    renderLinksDialog(): JSX.Element | null {
        if (!this.state.showLinks) {
            return null;
        }
        return (
            <LinksDialog
                image={this.props.instance.image}
                instanceId={this.props.instance.id}
                links={this.props.instance.links}
                onClose={() => this.setState({ showLinks: false, openDialog: false })}
                t={this.props.context.t}
                themeType={this.props.context.themeType}
            />
        );
    }

    renderCronDialog(): JSX.Element {
        return (
            <DialogComplexCron
                title={this.props.context.t('Edit restart rule for %s', this.props.instance.id)}
                clearButton
                cron={InstanceGeneric.getRestartSchedule(this.props.instance.obj)}
                onOk={(cron: string | false) => this.setRestartSchedule(this.props.instance, cron || '')}
                onClose={() => this.setState({ openDialogCron: false, openDialog: false })}
            />
        );
    }

    renderScheduleDialog(): JSX.Element {
        return (
            <DialogComplexCron
                title={this.props.context.t('Edit schedule rule for %s', this.props.instance.id)}
                clearButton
                cron={InstanceGeneric.getSchedule(this.props.instance.obj)}
                onOk={(cron: string | false) => this.setSchedule(this.props.instance, cron || null)}
                onClose={() => this.setState({ openDialogSchedule: false, openDialog: false })}
            />
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderDialogs(): JSX.Element | null {
        if (!this.state.openDialog) {
            return null;
        }
        if (this.state.openDialogDelete) {
            return this.renderDeleteDialog();
        }
        if (this.state.openDialogHost) {
            return this.renderEditHostDialog();
        }
        if (this.state.openDialogTier) {
            return this.renderEditTierDialog();
        }
        if (this.state.openDialogCompact) {
            return this.renderEditCompactGroupDialog();
        }
        if (this.state.openDialogLogLevel) {
            return this.renderEditLogLevelDialog();
        }
        if (this.state.openDialogName) {
            return this.renderEditNameDialog();
        }
        if (this.state.showStopAdminDialog) {
            return this.renderStopAdminDialog();
        }
        if (this.state.openDialogCron) {
            return this.renderCronDialog();
        }
        if (this.state.openDialogSchedule) {
            return this.renderScheduleDialog();
        }
        if (this.state.showLinks) {
            return this.renderLinksDialog();
        }
        if (this.state.openDialogMemoryLimit) {
            return this.renderEditMemoryLimitDialog();
        }
        if (this.state.openDialogObjectsWarnLimit) {
            return (
                <ObjectsWarnLimitDialog
                    socket={this.props.context.socket}
                    instance={this.props.instance.id}
                    t={this.props.context.t}
                    onClose={() => this.setState({ openDialogObjectsWarnLimit: false, openDialog: false })}
                />
            );
        }
        return null;
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderModeIcon(status: InstanceStatusType): JSX.Element {
        // Without its adapter the instance cannot start, whatever its mode says. The indicator shows
        // the error instead of the usual icon, because a red dot alone cannot be told apart from an
        // instance that is merely stopped - which is exactly what made this hard to recognize.
        if (this.props.item.adapterMissing) {
            return (
                <div
                    style={{
                        ...this.styles.smallAvatar,
                        ...this.styles.statusIndicator,
                        ...this.styles.red,
                    }}
                >
                    <ErrorIcon style={this.styles.statusIcon_missing} />
                </div>
            );
        }

        const hasStatus = this.props.instance.mode === 'daemon' || this.props.instance.mode === 'schedule';

        return (
            <div
                style={{
                    ...this.styles.smallAvatar,
                    ...this.styles.statusIndicator,
                    ...(hasStatus ? this.styles[status] : this.styles.transparent),
                    // Do not check this.props.item.connected === '' as it is a server mode and it is OK
                    ...(this.props.item.connectedToHost && this.props.item.alive && this.props.item.connected === false
                        ? this.styles.orangeDevice
                        : undefined),
                }}
            >
                {/* pulses with every update of the alive state, pops when the status changes, shakes when it turns red */}
                <IconStatusLed
                    color={hasStatus ? (status === 'orangeDevice' ? 'orange' : status) : 'transparent'}
                    beat={hasStatus ? this.props.item.aliveTs : null}
                    blink={this.state.startTarget !== undefined && this.state.startTarget !== null}
                    fontSize={24}
                    style={{ display: 'block' }}
                >
                    {this.getModeIcon(
                        this.props.instance.mode,
                        status,
                        this.styles[`statusIcon_${status}`],
                        this.props.item.stoppedWhenWebExtension,
                    )}
                </IconStatusLed>
            </div>
        );
    }

    getModeIcon(
        mode: ioBroker.InstanceMode,
        status: InstanceStatusType,
        style: React.CSSProperties,
        stoppedWhenWebExtension: boolean | undefined,
    ): JSX.Element | null {
        if (mode === 'daemon') {
            if (stoppedWhenWebExtension) {
                return (
                    <div style={{ ...style, ...this.styles.okSymbol }}>
                        <div style={this.styles.okSymbolInner} />
                    </div>
                );
            }
            if (status === 'orange') {
                return <WarningIcon style={style} />;
            }
            if (status === 'green') {
                return (
                    <div style={{ ...style, ...this.styles.okSymbol }}>
                        <div style={this.styles.okSymbolInner} />
                    </div>
                );
            }
            return <SettingsIcon style={style} />;
        }
        if (mode === 'schedule') {
            return <ScheduleIcon style={style} />;
        }
        return null;
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderTooltip(): (JSX.Element | string | null)[] {
        const { instance, item } = this.props;
        let next;
        let prev;
        let cronText;
        if (instance.mode === 'schedule' && instance.schedule) {
            try {
                cronText = cronstrue.toString(instance.schedule, { locale: this.props.context.lang });
            } catch {
                cronText = instance.schedule;
            }

            if (instance.enabled) {
                try {
                    const expr = CronExpressionParser.parse(instance.schedule);
                    next = expr.next().toDate();
                    prev = expr.prev().toDate();
                } catch {
                    next = null;
                    prev = null;
                }
            }
        }

        return [
            item.adapterMissing ? (
                <State
                    key={0}
                    state={false}
                >
                    <TextWithIcons
                        text={host => this.props.context.t('The adapter is not installed on host "%s"', host)}
                    >
                        <HostList
                            socket={this.props.context.socket}
                            hosts={[{ host: item.host }]}
                        />
                    </TextWithIcons>
                </State>
            ) : null,
            item.stoppedWhenWebExtension !== undefined ? (
                <State
                    key={1}
                    state
                >
                    {this.props.context.t('Runs as web-extension')}
                </State>
            ) : (
                ''
            ),
            instance.mode === 'daemon' && this.props.item.stoppedWhenWebExtension === undefined ? (
                <State
                    key={2}
                    state={item.connectedToHost}
                >
                    {this.props.context.t('Connected to host')}
                </State>
            ) : (
                ''
            ),
            instance.mode === 'daemon' && this.props.item.stoppedWhenWebExtension === undefined ? (
                <State
                    key={3}
                    state={item.alive}
                >
                    {this.props.context.t('Heartbeat')}
                </State>
            ) : (
                ''
            ),
            this.props.item.connected !== null && this.props.item.stoppedWhenWebExtension === undefined ? (
                <State
                    key={4}
                    state={!!item.connected}
                >
                    {typeof item.connected === 'string'
                        ? `${this.props.context.t('Connected:')} ${item.connected || '-'}`
                        : this.props.context.t('Connected to device or service')}
                </State>
            ) : (
                ''
            ),
            cronText ? (
                <State
                    key={5}
                    state={instance.enabled}
                >
                    CRON:
                    {cronText}
                </State>
            ) : null,
            next ? (
                <State
                    key={6}
                    state
                >
                    {this.props.context.t(
                        'Next start: %s',
                        `${next.toLocaleDateString(this.props.context.lang)} ${next.toLocaleTimeString(this.props.context.lang)}`,
                    )}
                </State>
            ) : null,
            prev ? (
                <State
                    key={7}
                    state
                >
                    {this.props.context.t(
                        'Last start: %s',
                        `${prev.toLocaleDateString(this.props.context.lang)} ${prev.toLocaleTimeString(this.props.context.lang)}`,
                    )}
                </State>
            ) : null,
        ].filter(el => el);
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderMemoryUsage(): JSX.Element | false {
        return (
            this.props.item.running && (
                <InstanceInfo
                    icon={<MemoryIcon />}
                    tooltip={this.props.context.t('RAM usage')}
                >
                    {`${this.props.instance.mode === 'daemon' && !InstanceGeneric.isCompact(this.props.instance.obj) ? this.getMemory() : '-.--'} MB`}
                </InstanceInfo>
            )
        );
    }

    renderPort(): JSX.Element | null {
        if (!this.props.item.port) {
            return null;
        }
        const { t } = this.props.context;
        const ports = this.props.item.usedResources.filter(r => r.type === 'tcpPort' || r.type === 'udpPort');
        const conflicts = ports.filter(r => r.conflicts.length);
        // without the registry of the host (js-controller before 8.0) the port is the configured one
        const guessed = ports.length
            ? ports.some(r => isUsedResourceGuessed(r.type, this.props.item.declareUsedResources))
            : true;
        return (
            <InstanceInfo
                icon={conflicts.length ? <WarningIcon color="warning" /> : <PortIcon />}
                tooltip={[
                    conflicts.length ? conflicts.map(r => usedResourceConflictText(r, t)).join('\n') : t('Port'),
                    guessed ? t(GUESSED_PORT_TEXT) : '',
                ]
                    .filter(text => text)
                    .join('\n')}
                style={guessed ? GUESSED_RESOURCE_STYLE : undefined}
            >
                {ports.length
                    ? [...new Set(ports.map(r => String(r.data.port)))].join(', ')
                    : this.props.item.port.toString()}
            </InstanceInfo>
        );
    }

    /**
     * Everything the instance occupies, short enough for the column of the list: the first resource,
     * how many others there are, and all of them in the tooltip. A conflict colors the whole entry.
     */
    // eslint-disable-next-line react/no-unused-class-component-methods
    renderResourcesColumn(): JSX.Element | null {
        const { t } = this.props.context;
        const resources = this.props.item.usedResources;

        // a controller before 8.0 keeps no registry, there the configured port is all that is known
        if (!resources.length) {
            return this.renderPort();
        }

        const conflicts = resources.filter(resource => resource.conflicts.length);
        const first = resources[0];
        const description = describeUsedResource(first);
        const declare = this.props.item.declareUsedResources;
        const anyGuessed = resources.some(resource => isUsedResourceGuessed(resource.type, declare));
        const tooltip = resources
            .map(resource => {
                let line = `${usedResourceTypeName(resource.type, t)}: ${describeUsedResource(resource)}`;
                if (isUsedResourceGuessed(resource.type, declare)) {
                    line += ` (${t('assumed')})`;
                }
                return resource.conflicts.length ? `${line} - ${usedResourceConflictText(resource, t)}` : line;
            })
            .concat(anyGuessed ? [t(GUESSED_PORT_TEXT)] : [])
            .join('\n');

        return (
            <InstanceInfo
                icon={conflicts.length ? <WarningIcon color="warning" /> : usedResourceIcon(first.type)}
                tooltip={tooltip}
                style={{
                    ...(conflicts.length ? { color: this.props.context.theme.palette.warning.main } : undefined),
                    // nothing of it is held at the moment: the instance does not run
                    ...(resources.every(resource => !resource.isBlocked) ? { opacity: 0.6 } : undefined),
                    ...(isUsedResourceGuessed(first.type, declare) ? GUESSED_RESOURCE_STYLE : undefined),
                }}
            >
                {resources.length > 1 ? `${description} +${resources.length - 1}` : description}
            </InstanceInfo>
        );
    }

    /** Everything the instance registered on its host, one line per resource */
    // eslint-disable-next-line react/no-unused-class-component-methods
    renderUsedResources(): JSX.Element | null {
        const { t } = this.props.context;
        if (!this.props.item.usedResources.length) {
            return null;
        }
        return (
            <>
                {this.props.item.usedResources.map(resource => {
                    const description = describeUsedResource(resource);
                    const guessed = isUsedResourceGuessed(resource.type, this.props.item.declareUsedResources);
                    let tooltip = resource.isBlocked
                        ? t('The instance runs and holds the resource')
                        : t('The instance does not run and would take the resource when started');
                    if (resource.conflicts.length) {
                        tooltip += `. ${usedResourceConflictText(resource, t)}`;
                    }
                    if (guessed) {
                        tooltip += `.\n${t(GUESSED_PORT_TEXT)}`;
                    }
                    return (
                        <InstanceInfo
                            key={usedResourceKey(resource)}
                            icon={
                                resource.conflicts.length ? (
                                    <WarningIcon color="warning" />
                                ) : (
                                    usedResourceIcon(resource.type)
                                )
                            }
                            tooltip={tooltip}
                            style={{
                                ...(resource.isBlocked ? undefined : { opacity: 0.6 }),
                                ...(guessed ? GUESSED_RESOURCE_STYLE : undefined),
                            }}
                        >
                            {`${usedResourceTypeName(resource.type, t)}: ${description}`}
                        </InstanceInfo>
                    );
                })}
            </>
        );
    }

    /**
     * Why the user may not change this instance (start, stop, settings, edits) - `null` if he may.
     * The rights of the group, then the rights of the instance object itself.
     */
    get lockedChange(): string | null {
        return (
            this.props.context.lockedChange ||
            objectLockedText(this.props.context.socket, this.props.instance.obj, [], this.props.context.t)
        );
    }

    /**
     * Style of a pencil next to a value. A user who may not change the instance gets none: the value
     * stays visible, the pencil would only end in a permission error. Set inline, so that the hover
     * rule of `styles.editButton` cannot show it again.
     *
     * @param style the style of the button
     */
    editButtonStyle(style: React.CSSProperties): React.CSSProperties {
        return this.lockedChange ? { ...style, display: 'none' } : style;
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderPlayPause(): JSX.Element {
        return (
            <Tooltip
                title={this.lockedChange || this.props.context.t('Start/stop')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <div>
                    <IconButton
                        size="small"
                        disabled={!!this.lockedChange}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            if (
                                this.props.item.running &&
                                this.props.instance.id === this.props.context.adminInstance
                            ) {
                                this.setState({
                                    showStopAdminDialog: `system.adapter.${this.props.instance.id}`,
                                    openDialog: true,
                                });
                            } else {
                                this.startStop(!this.props.item.running);
                            }
                        }}
                        onFocus={event => event.stopPropagation()}
                        sx={{
                            ...this.styles.button,
                            ...(this.props.instance.canStart
                                ? this.props.item.running
                                    ? this.styles.enabled
                                    : this.styles.disabled
                                : this.styles.hide),
                        }}
                    >
                        <IconPlayPause
                            running={this.props.item.running}
                            pending={this.state.startTarget !== undefined && this.state.startTarget !== null}
                        />
                    </IconButton>
                </div>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderSettingsButton(): JSX.Element {
        return (
            <Tooltip
                title={this.props.instance.config ? this.lockedChange || this.props.context.t('Settings') : ''}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <div>
                    <IconButton
                        disabled={!this.props.instance.config || !!this.lockedChange}
                        size="small"
                        style={{
                            ...this.styles.button,
                            ...(!this.props.instance.config ? this.styles.hiddenOpacity : undefined),
                        }}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.props.saveScrollPosition();
                            Router.doNavigate('tab-instances', 'config', this.props.id);
                        }}
                    >
                        <BuildIcon />
                    </IconButton>
                </div>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderRestartButton(): JSX.Element {
        return (
            <Tooltip
                title={this.lockedChange || this.props.context.t('Restart')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <div>
                    <IconButton
                        size="small"
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.restart();
                        }}
                        onFocus={event => event.stopPropagation()}
                        style={{
                            ...this.styles.button,
                            ...(!this.props.instance.canStart ? this.styles.hide : undefined),
                        }}
                        disabled={!this.props.item.running || !!this.state.restarting || !!this.lockedChange}
                    >
                        <IconRefresh
                            loading={!!this.state.restarting}
                            showDone={this.state.restartOk !== false}
                        />
                    </IconButton>
                </div>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderLink(): JSX.Element {
        // Through the remote access only a part of the instances is published. If none of the links
        // of this instance is among them, the button has nothing to offer.
        const onlyLocal = !!this.props.instance.links?.length && this.props.instance.links.every(l => l.unreachable);

        return (
            <Tooltip
                title={
                    onlyLocal
                        ? this.props.context.t('Only reachable in the local network')
                        : this.props.context.t('Instance link %s', this.props.instance.id)
                }
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <div>
                    <IconButton
                        size="small"
                        style={{
                            ...this.styles.button,
                            ...(!this.props.instance.links || !this.props.instance.links[0]
                                ? this.styles.hide
                                : undefined),
                        }}
                        disabled={!this.props.item.running || onlyLocal}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            if (this.props.instance.links.length === 1) {
                                // replace http://fe80::ed18:8dyy:f65:cexx:8087/get/ with http://[fe80::ed18:8dyy:f65:cexx]:8087/get/
                                let url = this.props.instance.links[0].link;
                                url = url.replace(
                                    /\/\/([0-9a-f]*:[0-9a-f]*:[0-9a-f]*:[0-9a-f]*:[0-9a-f]*:[0-9a-f]*)(:\d+)?\//i,
                                    '//$1$2/',
                                );
                                window.open(url, this.props.instance.id);
                            } else {
                                this.setState({ showLinks: true, openDialog: true });
                            }
                        }}
                        onFocus={event => event.stopPropagation()}
                    >
                        <InputIcon />
                    </IconButton>
                </div>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderEditNameButton(): JSX.Element {
        return (
            <Tooltip
                title={this.props.context.t('Edit')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <IconButton
                    size="small"
                    className="admin-edit-button"
                    style={this.editButtonStyle({
                        ...this.styles.button,
                        ...(!this.state.visibleEdit ? this.styles.hiddenOpacity : undefined),
                    })}
                    onClick={event => {
                        event.stopPropagation();
                        event.preventDefault();
                        this.setState({ openDialogName: true, openDialog: true });
                    }}
                >
                    <EditIcon />
                </IconButton>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderInputOutput(): JSX.Element {
        return (
            <InstanceInfo
                icon={<ImportExportIcon />}
                // tooltip={this.props.context.t('events')}
            >
                <div style={this.styles.displayFlex}>
                    <Tooltip
                        title={this.props.context.t('input events')}
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                    >
                        <div style={this.styles.marginRight5}>⇥{this.props.item.inputOutput.stateInput}</div>
                    </Tooltip>
                    /
                    <Tooltip
                        title={this.props.context.t('output events')}
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                    >
                        <div style={this.styles.marginLeft5}>↦{this.props.item.inputOutput.stateOutput}</div>
                    </Tooltip>
                </div>
            </InstanceInfo>
        );
    }

    renderHost(): JSX.Element {
        // on white as in the host selector of the toolbar: many host icons are dark and vanish in the dark theme
        return (
            <Box
                component="span"
                sx={{
                    display: 'inline-flex',
                    '& img, & svg': {
                        padding: '1px',
                        boxSizing: 'border-box',
                        borderRadius: '2px',
                        background: '#fff',
                    },
                }}
            >
                <TextWithIcon
                    value={this.props.instance.host}
                    list={this.props.context.hosts}
                    removePrefix="system.host."
                    themeType={this.props.context.themeType}
                    lang={this.props.context.lang}
                    // not every host object has `common.icon`, but the names must stay aligned in the list
                    reserveIconSpace
                />
            </Box>
        );
    }

    renderEditHostButton(): JSX.Element {
        return (
            <Tooltip
                title={this.props.context.t('Edit')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <IconButton
                    size="small"
                    style={this.editButtonStyle(this.styles.button)}
                    className="admin-edit-button"
                    onClick={event => {
                        event.stopPropagation();
                        event.preventDefault();
                        this.setState({ openDialogHost: true, openDialog: true });
                    }}
                >
                    <EditIcon />
                </IconButton>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderSentry(): JSX.Element | null {
        if (!this.props.item.checkSentry) {
            return null;
        }
        return (
            <Tooltip
                title={this.lockedChange || 'sentry'}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <IconButton
                    size="small"
                    style={{ ...this.styles.button, ...(this.lockedChange ? LOCKED_STYLE : undefined) }}
                    aria-disabled={!!this.lockedChange}
                    onClick={event => {
                        event.stopPropagation();
                        event.preventDefault();
                        if (!this.lockedChange) {
                            this.toggleSentry();
                        }
                    }}
                >
                    <CardMedia
                        style={{
                            ...this.styles.sentry,
                            ...(!this.props.item.sentry ? this.styles.contrast0 : undefined),
                        }}
                        component="img"
                        image={this.props.item.sentry ? sentry : noSentry}
                    />
                </IconButton>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderCompactGroupEnabled(): JSX.Element {
        return (
            <Tooltip
                title={this.lockedChange || this.props.context.t('compact groups')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <IconButton
                    size="small"
                    style={{
                        ...this.styles.button,
                        // A Python adapter cannot run inside the controller's Node.js process, and
                        // js-controller refuses the combination with a warning. Hidden here rather
                        // than left as a switch that silently does nothing.
                        ...(this.props.context.expertMode && this.props.item.checkCompact && !this.props.item.isPython
                            ? undefined
                            : this.styles.hide),
                        ...(this.lockedChange ? LOCKED_STYLE : undefined),
                    }}
                    aria-disabled={!!this.lockedChange}
                    onClick={event => {
                        event.stopPropagation();
                        event.preventDefault();
                        if (!this.lockedChange) {
                            this.toggleCompactMode();
                        }
                    }}
                >
                    <ViewCompactIcon
                        color={this.props.item.compact ? 'primary' : 'inherit'}
                        style={
                            this.props.item.compact && this.props.item.compactGroupColor
                                ? { color: this.props.item.compactGroupColor }
                                : undefined
                        }
                    />
                </IconButton>
            </Tooltip>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderVersion(): JSX.Element {
        // The tooltip shows the changes of the installed version, a click all of them
        return (
            <InstanceInfo>
                <VersionNews
                    adapter={this.props.instance.adapter}
                    version={this.props.instance.version}
                    repositoryWorker={this.props.context.repositoryWorker}
                    host={this.props.instance.host}
                    lang={this.props.context.lang}
                    t={this.props.context.t}
                    label={this.props.context.t('Installed')}
                >
                    v{this.props.instance.version}
                </VersionNews>
            </InstanceInfo>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderInfo(hideName?: boolean): JSX.Element {
        return (
            <>
                {!hideName ? <span style={this.styles.instanceName}>{this.props.instance.id}</span> : undefined}
                {this.props.item.adapterMissing && (
                    <State state={false}>
                        <TextWithIcons
                            text={host => this.props.context.t('The adapter is not installed on host "%s"', host)}
                        >
                            <HostList
                                socket={this.props.context.socket}
                                hosts={[{ host: this.props.item.host }]}
                            />
                        </TextWithIcons>
                    </State>
                )}
                {this.props.item.stoppedWhenWebExtension !== undefined && (
                    <State state={this.props.item.stoppedWhenWebExtension}>
                        {this.props.context.t('Runs as web-extension')}
                    </State>
                )}
                {this.props.item.running &&
                    this.props.instance.mode === 'daemon' &&
                    this.props.item.stoppedWhenWebExtension === undefined && (
                        <State state={this.props.item.connectedToHost}>
                            {this.props.context.t('Connected to host')}
                        </State>
                    )}
                {this.props.item.running &&
                    this.props.instance.mode === 'daemon' &&
                    this.props.item.stoppedWhenWebExtension === undefined && (
                        <State state={this.props.item.alive}>{this.props.context.t('Heartbeat')}</State>
                    )}
                {this.props.item.running &&
                    this.props.item.connected !== null &&
                    this.props.item.stoppedWhenWebExtension === undefined && (
                        <State state={!!this.props.item.connected}>
                            {typeof this.props.item.connected === 'string'
                                ? `${this.props.context.t('Connected:')} ${this.props.item.connected || '-'}`
                                : this.props.context.t('Connected to device or service')}
                        </State>
                    )}
            </>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderLogLevel(): JSX.Element {
        return (
            <>
                <InstanceInfo
                    icon={this.props.item.loglevelIcon || undefined}
                    tooltip={
                        this.props.item.logLevelObject === this.props.item.logLevel
                            ? `${this.props.context.t('loglevel')} ${this.props.item.logLevel}`
                            : `${this.props.context.t('saved:')} ${this.props.item.logLevelObject} / ${this.props.context.t('actual:')} ${this.props.item.logLevel}`
                    }
                    // className={this.props.classes[ this.props.item.logLevel]}
                >
                    {this.props.item.logLevelObject === this.props.item.logLevel
                        ? this.props.item.logLevel
                        : `${this.props.item.logLevelObject} / ${this.props.item.logLevel}`}
                </InstanceInfo>
                <Tooltip
                    title={this.props.context.t('Edit')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        className="admin-edit-button"
                        style={this.editButtonStyle(this.styles.button)}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.setState({ openDialogLogLevel: true, openDialog: true });
                        }}
                    >
                        <EditIcon />
                    </IconButton>
                </Tooltip>
            </>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderSchedule(): JSX.Element {
        return (
            <>
                <InstanceInfo
                    icon={<ScheduleIcon />}
                    tooltip={this.props.context.t('schedule_group')}
                >
                    {InstanceGeneric.getSchedule(this.props.instance.obj) || '-'}
                </InstanceInfo>
                <Tooltip
                    title={this.props.context.t('Edit')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        className="admin-edit-button"
                        style={this.editButtonStyle(this.styles.button)}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.setState({ openDialogSchedule: true, openDialog: true });
                        }}
                    >
                        <EditIcon />
                    </IconButton>
                </Tooltip>
            </>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderRestartSchedule(): JSX.Element {
        return (
            <>
                <InstanceInfo
                    icon={<ScheduleIcon style={this.styles.scheduleIcon} />}
                    tooltip={this.props.context.t('restart')}
                >
                    {InstanceGeneric.getRestartSchedule(this.props.instance.obj) || '-'}
                </InstanceInfo>
                <Tooltip
                    title={this.props.context.t('Edit')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        className="admin-edit-button"
                        style={this.editButtonStyle(this.styles.button)}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.setState({ openDialogCron: true, openDialog: true });
                        }}
                    >
                        <EditIcon />
                    </IconButton>
                </Tooltip>
            </>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderRamLimit(): JSX.Element | null {
        // Hidden rather than shown as unavailable: `--max-old-space-size` is a Node.js argument,
        // and there is no Python equivalent to offer in its place.
        if (this.props.item.isPython) {
            return null;
        }

        return (
            <>
                <InstanceInfo
                    icon={<MemoryIcon style={this.styles.memoryIcon} />}
                    tooltip={this.props.context.t('RAM limit')}
                >
                    {`${this.props.item.memoryLimitMB ? this.props.item.memoryLimitMB : '-.--'} MB`}
                </InstanceInfo>
                <Tooltip
                    title={this.props.context.t('Edit')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        className="admin-edit-button"
                        style={this.editButtonStyle(this.styles.button)}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.setState({ openDialogMemoryLimit: true, openDialog: true });
                        }}
                    >
                        <EditIcon />
                    </IconButton>
                </Tooltip>
            </>
        );
    }

    /** The number of objects above which js-controller warns about the instance, with a button to change it */
    // eslint-disable-next-line react/no-unused-class-component-methods
    renderObjectsWarnLimit(): JSX.Element {
        return (
            <>
                <InstanceInfo
                    icon={<ObjectsIcon style={this.styles.memoryIcon} />}
                    tooltip={this.props.context.t('Objects warning limit')}
                >
                    {(this.props.item.objectsWarnLimit ?? DEFAULT_OBJECTS_WARN_LIMIT).toString()}
                </InstanceInfo>
                <Tooltip
                    title={this.props.context.t('Edit')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        className="admin-edit-button"
                        style={this.editButtonStyle(this.styles.button)}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.setState({ openDialogObjectsWarnLimit: true, openDialog: true });
                        }}
                    >
                        <EditIcon />
                    </IconButton>
                </Tooltip>
            </>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderCompactGroup(): JSX.Element | null {
        if (this.props.item.isPython) {
            return null;
        }

        return (
            <>
                <InstanceInfo
                    icon={
                        <ViewCompactIcon
                            style={{
                                ...this.styles.marginRight5,
                                color: this.props.item.compactGroupColor || undefined,
                            }}
                            color="inherit"
                        />
                    }
                    tooltip={this.props.context.t('compact groups')}
                >
                    {InstanceGeneric.compactGroupName(this.props.item.compactGroup)}
                    {this.props.item.compactGroupTitle ? ` (${this.props.item.compactGroupTitle})` : ''}
                </InstanceInfo>
                <Tooltip
                    title={this.props.context.t('Edit')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        className="admin-edit-button"
                        style={this.editButtonStyle(this.styles.button)}
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.setState({ openDialogCompact: true, openDialog: true });
                        }}
                    >
                        <EditIcon />
                    </IconButton>
                </Tooltip>
            </>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderTier(): JSX.Element {
        return (
            <>
                <InstanceInfo
                    icon={
                        <LowPriorityIcon
                            style={this.styles.marginRight5}
                            color="inherit"
                        />
                    }
                    tooltip={this.props.context.t('Start order (tier)')}
                >
                    {this.props.instance.adapter === 'admin'
                        ? this.props.context.t('Always first')
                        : this.props.context.t(
                              arrayTier.find(el => el.value === this.props.item.tier)?.desc || arrayTier[2].desc,
                          )}
                </InstanceInfo>
                {this.props.instance.adapter !== 'admin' ? (
                    <Tooltip
                        title={this.props.context.t('Edit start order (tier)')}
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                    >
                        <IconButton
                            size="small"
                            className="admin-edit-button"
                            style={this.editButtonStyle(this.styles.button)}
                            onClick={event => {
                                event.stopPropagation();
                                event.preventDefault();
                                this.setState({ openDialogTier: true, openDialog: true });
                            }}
                        >
                            <EditIcon />
                        </IconButton>
                    </Tooltip>
                ) : null}
            </>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderHostWithButton(): JSX.Element {
        return (
            <>
                <InstanceInfo
                    icon={<HostIcon style={this.styles.marginRight5} />}
                    tooltip={this.props.context.t('Host for this instance')}
                >
                    {this.renderHost()}
                </InstanceInfo>
                {this.renderEditHostButton()}
            </>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderDeleteButton(): JSX.Element {
        return (
            <Tooltip
                title={this.props.context.lockedDelete || this.props.context.t('Delete')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <IconButton
                    size="small"
                    style={{ ...this.styles.button, ...(this.props.context.lockedDelete ? LOCKED_STYLE : undefined) }}
                    aria-disabled={!!this.props.context.lockedDelete}
                    onClick={async event => {
                        event.stopPropagation();
                        event.preventDefault();
                        if (this.props.context.lockedDelete) {
                            return;
                        }
                        // Count the number of instances
                        const instances = await this.props.context.socket.getAdapterInstances(
                            this.props.instance.id.split('.')[0],
                        );
                        this.setState({ openDialogDelete: instances.length || true, openDialog: true });
                    }}
                >
                    <IconTrash />
                </IconButton>
            </Tooltip>
        );
    }

    render(): JSX.Element {
        // this method will be overwritten by the generated class
        return <div>{this.state.expanded}</div>;
    }
}
