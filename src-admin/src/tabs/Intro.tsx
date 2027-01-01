import React, { type JSX } from 'react';

import semver from 'semver';

import {
    Box,
    Fab,
    Grid,
    IconButton,
    InputAdornment,
    Snackbar,
    TextField,
    Tooltip,
    LinearProgress,
    Skeleton,
} from '@mui/material';

import {
    Add as AddIcon,
    Apps as AppsIcon,
    Cancel as DeadIcon,
    Check as CheckIcon,
    CheckCircle as AliveIcon,
    Close as CloseIcon,
    Computer as ComputerIcon,
    Create as CreateIcon,
    DeveloperBoard as ArchitectureIcon,
    Extension as ExtensionIcon,
    FolderOpen as FolderIcon,
    Memory as RamIcon,
    PowerSettingsNew as BootIcon,
    Public as TimeZoneIcon,
    Refresh as RefreshIcon,
    Schedule as ClockIcon,
    Search as SearchIcon,
    Speed as SpeedIcon,
    Storage as DiskIcon,
    Timer as UptimeIcon,
} from '@mui/icons-material';

import { FaApple, FaFreebsd, FaLinux, FaMicrochip, FaNodeJs, FaNpm, FaWindows } from 'react-icons/fa';

import {
    type AdminConnection,
    Utils as UtilsCommon,
    type IobTheme,
    type Translate,
    TabContainer,
} from '@iobroker/gui-components';

import type { HostInfo } from '@iobroker/socket-client';

import type { InstancesWorker, InstanceEvent } from '@/Workers/InstancesWorker';
import type { HostsWorker, HostAliveEvent, HostEvent } from '@/Workers/HostsWorker';
import AdminUtils from '@/helpers/AdminUtils';
import {
    replaceLink,
    applyReverseProxyToLink,
    applyRemoteAccessToLink,
    detectRemoteAccess,
    replacesExistingLink,
    type RemoteAccessInfo,
    type ReverseProxyItem,
} from '@/helpers/utils';
import IntroCard from '@/components/Intro/IntroCard';
import EditIntroLinkDialog from '@/components/Intro/EditIntroLinkDialog';
import VisuAppDialog from '@/components/Intro/VisuAppDialog';
import { hasVisuAppData, VISU_APP_CARD_ID } from '@/helpers/visuApp';

import NodeUpdateDialog from '@/dialogs/NodeUpdateDialog';
import IntroCardCamera from '@/components/Intro/IntroCardCamera';

type OldLinkStructure = {
    link: string;
    color?: string;
    order?: number | string;
    icon?: string;
    img?: string;
    description?: ioBroker.StringOrTranslated;
    pro?: string | boolean;
    cloud?: string;
    intro?: boolean;
    name?: ioBroker.StringOrTranslated;
    localLinks?: string;
};

export type CompactHost = {
    _id: `system.host.${string}`;
    common: {
        name: string;
        icon?: string;
        color?: string;
        installedVersion?: string;
    };
    native: {
        hardware: {
            networkInterfaces?: ioBroker.HostNative['hardware']['networkInterfaces'];
        };
    };
};

const styles: Record<string, any> = {
    button: {
        position: 'absolute',
        bottom: 16,
        right: 16,
    },
    saveButton: (theme: IobTheme) => ({
        backgroundColor: theme.palette.success.main,
        right: 80,
        '&:hover': {
            backgroundColor: theme.palette.success.dark,
        },
    }),
    addButton: (theme: IobTheme) => ({
        backgroundColor: theme.palette.secondary.main,
        right: 144,
        '&:hover': {
            backgroundColor: theme.palette.secondary.dark,
        },
    }),
    closeButton: (theme: IobTheme) => ({
        backgroundColor: theme.palette.error.main,
        '&:hover': {
            backgroundColor: theme.palette.error.dark,
        },
    }),
    hostOffline: (theme: IobTheme) => ({
        color: theme.palette.error.main,
        fontWeight: 500,
    }),
    updateExists: {
        color: '#c28700',
        marginRight: 4,
    },
    updateNo: {
        color: '#00b204',
        marginRight: 4,
    },
    nodeUpdate: {
        opacity: 0.6,
    },
    instanceNumber: {
        opacity: 0.6,
        fontWeight: 500,
    },
    hostStats: {
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        columnGap: '10px',
        rowGap: '3px',
        alignItems: 'baseline',
    },
    hostStatLabel: (theme: IobTheme) => ({
        color: theme.palette.text.disabled,
        whiteSpace: 'nowrap',
    }),
    hostStatValue: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    /** The info dialog has an icon in front of every name, so it has one column more than the card */
    hostInfoStats: {
        display: 'grid',
        gridTemplateColumns: 'auto auto minmax(0, 1fr)',
        columnGap: '12px',
        // the card needs tight rows, the dialog has room to breathe
        rowGap: '6px',
        alignItems: 'center',
    },
    hostInfoIcon: (theme: IobTheme) => ({
        display: 'flex',
        alignItems: 'center',
        color: theme.palette.text.disabled,
        fontSize: 18,
        '& svg': {
            fontSize: 18,
        },
    }),
    /** In the info dialog nothing is cut off, even a long path or JSON value wraps */
    hostInfoValue: {
        overflowWrap: 'anywhere',
    },
    diskValue: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
    },
    diskBar: {
        flex: '1 1 auto',
        minWidth: 60,
        maxWidth: 160,
        height: 8,
        borderRadius: 4,
    },
    diskText: {
        whiteSpace: 'nowrap',
    },
    updateIcon: {
        cursor: 'pointer',
        fontSize: 16,
    },
    tooltip: {
        pointerEvents: 'none',
    },
    /** The quick filter sits above the cards, in line with their left edge, and does not scroll with them */
    filterBar: {
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
        px: '8px',
        pt: '8px',
    },
    /** Only the cards scroll, so the filter stays visible */
    scrollArea: {
        flex: '1 1 auto',
        minHeight: 0,
        overflowY: 'auto',
    },
    filterField: {
        width: 250,
        maxWidth: '100%',
    },
    noMatch: (theme: IobTheme) => ({
        color: theme.palette.text.secondary,
        px: '8px',
        pt: '24px',
    }),
    cards: {
        alignContent: 'flex-start',
        width: '100%',
        // the cards must not touch the frame around them. The panel adds another 8px left and right.
        pt: '12px',
        px: '8px',
        // the floating buttons sit in the lower right corner and must not cover the last row
        pb: '64px',
    },
};

/** One line of the host info dialog */
interface HostInfoRow {
    /** Name of the value, as the host reports it */
    name: string;
    /** The value as plain text, used for the clipboard */
    text: string;
    /** Rendered value, if it is more than its text, like the disk bar */
    value?: JSX.Element;
}

type HostInfoEx = HostInfo & {
    alive?: boolean;
    _nodeNewest: string;
    _nodeNewestNext: string;
    _npmNewest: string;
    _npmNewestNext: string;
};

interface LinkItem {
    id: string;
    link: string;
    name: string;
    description: string;
    order: number;

    color?: string;
    icon: string;
    cloud?: string;
    pro?: string;
    intro?: boolean;
    /** Is this link should be first */
    default?: boolean;
}

interface IntroInstanceItem {
    id: string;
    name?: string;
    color?: string;
    description?: string;
    image?: string;
    link?: string;
    linkName?: string;
    order?: number;
    info: string;
    /** The admin was opened through the remote access, and this page is not published there */
    unreachable?: boolean;
    port?: number;
}

const formatInfo: Record<string, (seconds: number, t?: Translate) => string> = {
    Uptime: AdminUtils.formatSeconds,
    'System uptime': AdminUtils.formatSeconds,
    RAM: AdminUtils.formatRam,
    Speed: AdminUtils.formatSpeed,
    'Disk size': AdminUtils.formatBytes,
    'Disk free': AdminUtils.formatBytes,
    // the host reports `Date.getTimezoneOffset()`: minutes, and negative east of Greenwich
    timeOffset: (minutes: number): string => {
        const abs = Math.abs(minutes);
        const hours = Math.floor(abs / 60);
        const rest = abs % 60;
        return `UTC${minutes > 0 ? '-' : '+'}${hours}${rest ? `:${rest.toString().padStart(2, '0')}` : ''}`;
    },
};

/**
 * The host sends its `time` as a timestamp and its `timeOffset` as `Date.getTimezoneOffset()`, so the wall clock of the
 * host is the timestamp shifted by that offset and then read as UTC. Showing it in the local time zone of the browser
 * or in UTC would be the time of somebody else.
 *
 * @param time timestamp of the host
 * @param timeOffset `Date.getTimezoneOffset()` of the host: minutes, negative east of Greenwich
 * @param lang language of the GUI
 */
function formatHostTime(time: number, timeOffset: number | undefined, lang: ioBroker.Languages): string {
    const offset = typeof timeOffset === 'number' ? timeOffset : new Date().getTimezoneOffset();
    const shifted = new Date(time - offset * 60_000);
    try {
        return shifted.toLocaleString(lang === 'zh-cn' ? 'zh-CN' : lang, { timeZone: 'UTC' });
    } catch {
        // some browsers do not know every language tag
        return shifted.toUTCString().replace(' GMT', '');
    }
}

/** The names are headings of the info dialog, so they all start with a capital letter */
function capitalize(name: string): string {
    return name ? name[0].toUpperCase() + name.substring(1) : name;
}

/** The icon in front of the platform tells at a glance which system the host runs on */
function platformIcon(platform: string): JSX.Element {
    const name = platform.toLowerCase();
    // "darwin" has to be asked before "win", it contains it
    if (name.includes('darwin') || name.includes('osx') || name.includes('mac')) {
        return <FaApple />;
    }
    if (name.includes('win')) {
        return <FaWindows />;
    }
    if (name.includes('bsd')) {
        return <FaFreebsd />;
    }
    // docker runs on linux, so the penguin fits it as well
    if (name.includes('linux') || name.includes('docker') || name.includes('android')) {
        return <FaLinux />;
    }
    return <ComputerIcon />;
}

/**
 * The icon for one line of the host info dialog
 *
 * @param name name of the value, as the host reports it
 * @param hostData all values of the host, needed for the platform and for the alive state
 */
function hostInfoIcon(name: string, hostData: Record<string, any>): JSX.Element | null {
    switch (name) {
        case 'Platform':
        case 'os':
            return platformIcon(`${hostData.Platform || ''} ${hostData.os || ''}`);
        case 'Architecture':
            return <ArchitectureIcon />;
        case 'CPUs':
        case 'Model':
            return <FaMicrochip />;
        case 'Speed':
            return <SpeedIcon />;
        case 'RAM':
            return <RamIcon />;
        case 'System uptime':
            return <BootIcon />;
        case 'Uptime':
            return <UptimeIcon />;
        case 'Node.js':
            return <FaNodeJs />;
        case 'NPM':
            return <FaNpm />;
        case 'time':
            return <ClockIcon />;
        case 'timeOffset':
            return <TimeZoneIcon />;
        case 'adapters count':
            return <ExtensionIcon />;
        case 'Disk size':
        case 'Disk free':
            return <DiskIcon />;
        case 'Active instances':
            return <AppsIcon />;
        case 'location':
            return <FolderIcon />;
        case 'alive':
        case 'active':
            return hostData[name] ? <AliveIcon color="success" /> : <DeadIcon color="error" />;
        default:
            return null;
    }
}

interface IntroProps {
    showAlert: (message: string, type?: 'error' | 'warning' | 'info' | 'success') => void;
    socket: AdminConnection;
    t: Translate;
    lang: ioBroker.Languages;
    instancesWorker: InstancesWorker;
    hostsWorker: HostsWorker;
    hostname: string;
    adminInstance: string;
    theme: IobTheme;
}

interface NodeUpdateDialogInfo {
    /** The host id of the host to upgrade node.js on */
    hostId: string;
    /** The node.js version installed on the host */
    installedVersion: string;
}

type ItemCamera = {
    camera: 'custom';
    enabled: boolean;
    link: string;
    name: string;
    /** Title of the link */
    linkName: string;
    /** Camera URL */
    desc: string;
    /** Add timestamp on the image */
    addTs: boolean;
    /** Polling interval in milliseconds */
    interval: number;
    color: string;
    /** base64 image */
    image: string;
};

type ItemLink = {
    camera: 'text';
    enabled: boolean;
    link: string;
    name: string;
    /** Title of the link */
    linkName: string;
    /** Camera URL */
    desc: string;
    color: string;
    /** base64 image */
    image: string;
};

type ItemElement = ItemCamera | ItemLink;

interface IntroState {
    /** Difference between client and host time in ms */
    hostTimeDiffMap: Map<string, number>;
    /** Timestamp when each host's data was last updated */
    hostDataTimestampMap: Map<string, number>;
    hostsData: Record<string, HostInfoEx>;
    alive: Record<string, boolean>;
    reverseProxy: null | ReverseProxyItem[];
    hasUnsavedChanges: boolean;
    openSnackBar: boolean;
    editLinkIndex: number;
    editLink: boolean;
    link: null | ItemElement;
    introLinks: ItemElement[] | null;
    edit: boolean;
    deactivated: string[] | null;
    instances: null | IntroInstanceItem[];
    hosts: CompactHost[] | null;
    /** If controller supports upgrade of nodejs */
    nodeUpdateSupported: boolean;
    /** If node update dialog should be shown */
    nodeUpdateDialog: null | NodeUpdateDialogInfo;
    /** The dialog with the QR code for the app is open */
    visuAppDialog: boolean;
    /** Quick filter: only the cards that contain every word of it are shown */
    filter: string;
}

/** The filter lives as long as the browser tab, so it survives a switch to another admin tab, but a new visit starts with all cards */
const FILTER_STORAGE_KEY = 'Intro.filter';

class Intro extends React.Component<IntroProps, IntroState> {
    /** If server time differs more than MS from client time, show a warning */
    #THRESHOLD_TIME_DIFF_MS = 30 * 60 * 1_000;

    /** Only show time warning if host data is newer than this threshold (5 minutes) */
    #HOST_DATA_FRESHNESS_THRESHOLD_MS = 5 * 60 * 1_000;

    #ONE_MINUTE_MS = 60 * 1_000;

    private introLinksOriginal?: string;

    private deactivatedOriginal?: string[];

    /** Set if this admin was opened through the remote access of ioBroker Cloud/Pro */
    private remoteAccess: RemoteAccessInfo | null = null;

    /** There is an address or an account that the app "ioBroker Visu" can use */
    private visuApp = false;

    private readonly t: Translate;

    private getDataTimeout?: ReturnType<typeof setTimeout>;

    constructor(props: IntroProps) {
        super(props);

        this.state = {
            instances: null,
            deactivated: [],
            edit: false,
            link: null,
            introLinks: [],
            editLink: false,
            editLinkIndex: -1,
            openSnackBar: false,
            hasUnsavedChanges: false,
            reverseProxy: null,
            alive: {},
            hostsData: {},
            hosts: null,
            /** Difference between client and host time in ms */
            hostTimeDiffMap: new Map(),
            /** Timestamp when each host's data was last updated */
            hostDataTimestampMap: new Map(),
            nodeUpdateSupported: false,
            nodeUpdateDialog: null,
            visuAppDialog: false,
            filter: window.sessionStorage.getItem(FILTER_STORAGE_KEY) || '',
        };

        this.t = props.t;
    }

    setFilter(filter: string): void {
        if (filter) {
            window.sessionStorage.setItem(FILTER_STORAGE_KEY, filter);
        } else {
            window.sessionStorage.removeItem(FILTER_STORAGE_KEY);
        }
        this.setState({ filter });
    }

    /**
     * Whether a card passes the quick filter: every word of the filter must appear in one of its texts
     *
     * @param texts everything the card shows or points to
     */
    matchesFilter(texts: (string | undefined)[]): boolean {
        const words = this.state.filter.toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.length) {
            return true;
        }
        const haystack = texts.filter(Boolean).join('\n').toLowerCase();
        return words.every(word => haystack.includes(word));
    }

    /**
     * Compares the backend time with the frontend time
     */
    checkBackendTime(): void {
        const timeDiffMap = this.state.hostTimeDiffMap;
        const timestampMap = this.state.hostDataTimestampMap;
        const currentTime = Date.now();

        for (const [hostId, hostData] of Object.entries(this.state.hostsData)) {
            const diff = Math.abs(hostData.time - currentTime);
            timeDiffMap.set(hostId, diff);

            // Update timestamp when we check the time
            timestampMap.set(hostId, currentTime);
        }

        this.setState({ hostTimeDiffMap: timeDiffMap, hostDataTimestampMap: timestampMap });
    }

    /**
     * React lifecycle hook called when component did mount
     */
    async componentDidMount(): Promise<void> {
        // Fetch reverse proxy config & feature support first
        const [obj, nodeUpdateSupported] = await Promise.all([
            this.props.socket.getObject(`system.adapter.${this.props.adminInstance}`),
            this.props.socket.checkFeatureSupported('CONTROLLER_OS_PACKAGE_UPGRADE'),
        ]);
        const reverseProxy = obj?.native?.reverseProxy || [];
        // Ensure state updated before generating links so addLinks sees reverseProxy
        await new Promise<void>(resolve => this.setState({ reverseProxy, nodeUpdateSupported }, () => resolve()));

        await this.getData();
        this.props.instancesWorker.registerHandler(this.getDataDelayed);
        this.props.hostsWorker.registerHandler(this.updateHosts);
        this.props.hostsWorker.registerAliveHandler(this.updateHostsAlive);
        this.checkBackendTime();
    }

    componentWillUnmount(): void {
        if (this.getDataTimeout) {
            clearTimeout(this.getDataTimeout);
            this.getDataTimeout = undefined;
        }

        this.props.instancesWorker.unregisterHandler(this.getDataDelayed);
        this.props.hostsWorker.unregisterHandler(this.updateHosts);
        this.props.hostsWorker.unregisterAliveHandler(this.updateHostsAlive);
    }

    updateHostsAlive = async (events: HostAliveEvent[]): Promise<void> => {
        const alive: Record<string, boolean> = JSON.parse(JSON.stringify(this.state.alive));
        const hostsId: string[] = [];

        // if some host deleted
        if (events.find(event => event.type === 'deleted')) {
            // get all information anew
            this.getDataDelayed();
            return;
        }
        // update alive status
        events.forEach(event => {
            if (!!alive[event.id] !== !!event.alive) {
                alive[event.id] = event.alive;
                hostsId.push(event.id);
            }
        });

        if (hostsId.length) {
            const hostsData: Record<string, HostInfoEx> = JSON.parse(JSON.stringify(this.state.hostsData));
            const timestampMap = new Map(this.state.hostDataTimestampMap);
            const currentTime = Date.now();

            const results = await Promise.all(hostsId.map(id => this.getHostData(id, alive[id])));
            results.forEach(res => {
                hostsData[res.id] = Intro.preprocessHostData(res.data);
                timestampMap.set(res.id, currentTime);
            });
            this.setState({ alive, hostsData, hostDataTimestampMap: timestampMap }, () => this.checkBackendTime());
        }
    };

    updateHosts = (events: HostEvent[]): void => {
        let hostsId = [];

        // if host deleted
        if (events.find(event => !event.obj)) {
            this.getDataDelayed();
            return;
        }
        hostsId = events.map(event => event.id);

        if (hostsId.length) {
            const hostsData: Record<string, HostInfoEx> = JSON.parse(JSON.stringify(this.state.hostsData));
            const timestampMap = new Map(this.state.hostDataTimestampMap);
            const currentTime = Date.now();

            void Promise.all(hostsId.map(id => this.getHostData(id))).then(results => {
                results.forEach(res => {
                    hostsData[res.id] = Intro.preprocessHostData(res.data);
                    timestampMap.set(res.id, currentTime);
                });
                this.setState({ hostsData, hostDataTimestampMap: timestampMap });
            });
        }
    };

    async activateEditMode(): Promise<void> {
        const systemConfig: ioBroker.SystemConfigObject = await this.props.socket.getSystemConfig(true);
        const data: { instances: IntroInstanceItem[]; deactivated: string[] } = await this.getInstances(
            true,
            null,
            systemConfig,
        );
        const introLinks = systemConfig?.native?.introLinks ? (systemConfig.native.introLinks as ItemElement[]) : [];

        this.introLinksOriginal = JSON.stringify(introLinks);
        this.deactivatedOriginal = JSON.parse(JSON.stringify(data.deactivated));

        this.setState({
            instances: data.instances,
            deactivated: data.deactivated,
            edit: true,
            introLinks,
            hasUnsavedChanges: false,
        });
    }

    deactivateEditMode(): void {
        if (!this.state.hasUnsavedChanges) {
            // todo: implement confirmation dialog
        }

        // restore old state
        this.setState(
            {
                deactivated: this.deactivatedOriginal || null,
                introLinks: JSON.parse(this.introLinksOriginal || '[]'),
                hasUnsavedChanges: false,
                edit: false,
            },
            () => {
                this.deactivatedOriginal = undefined;
                this.introLinksOriginal = undefined;
            },
        );
    }

    toggleCard(id: string, linkName: string): void {
        if (!this.state.instances) {
            return;
        }

        const deactivated = JSON.parse(JSON.stringify(this.state.deactivated));

        const pos = deactivated.indexOf(`${id}_${linkName}`);

        if (pos !== -1) {
            deactivated.splice(pos, 1);
        } else {
            deactivated.push(`${id}_${linkName}`);
            deactivated.sort();
        }

        const hasUnsavedChanges =
            JSON.stringify(deactivated) !== JSON.stringify(this.deactivatedOriginal) ||
            JSON.stringify(this.state.introLinks) !== this.introLinksOriginal;

        this.setState({ deactivated, hasUnsavedChanges });
    }

    getInstancesCards(): (JSX.Element | null)[] {
        return (this.state.instances || []).map(instance => {
            const enabled = !this.state.deactivated?.includes(`${instance.id}_${instance.linkName}`);
            if (enabled || this.state.edit) {
                // the user wants to see where a card jumps to. A relative link stays on the admin itself.
                let linkText = '';
                if (instance.link) {
                    try {
                        linkText = new URL(instance.link, window.location.href).host;
                    } catch {
                        linkText = instance.link.replace(/^https?:\/\//, '').split('/')[0];
                    }
                }

                // ignore own admin instance
                if (instance.id === this.props.adminInstance) {
                    return null;
                }

                if (
                    !this.matchesFilter([instance.name, instance.id, instance.linkName, instance.description, linkText])
                ) {
                    return null;
                }

                let isShowInstance = window.isFinite(instance.id.split('.').pop() as any);
                if (isShowInstance) {
                    // try to find second instance of a same type
                    isShowInstance = !!this.state.instances?.find(
                        inst =>
                            inst.id !== instance.id &&
                            instance.name === inst.name &&
                            instance.id.split('.')[0] === inst.id.split('.')[0],
                    );
                }

                const hostData: HostInfoEx | null = this.state.hostsData ? this.state.hostsData[instance.id] : null;
                // only the host cards carry a lamp, and only they have `info`
                let status: 'online' | 'offline' | 'unknown' | undefined;
                if (instance.info) {
                    if (hostData && typeof hostData === 'object') {
                        status = hostData.alive === false ? 'offline' : 'online';
                    } else {
                        status = 'unknown';
                    }
                }
                const timeDiff = this.state.hostTimeDiffMap.get(instance.id) ?? 0;
                const dataTimestamp = this.state.hostDataTimestampMap.get(instance.id) ?? 0;
                const currentTime = Date.now();
                const isDataFresh = currentTime - dataTimestamp < this.#HOST_DATA_FRESHNESS_THRESHOLD_MS;

                return (
                    <IntroCard
                        key={`${instance.id}_${instance.link}`}
                        image={instance.image || ''}
                        title={
                            <>
                                {instance.name}
                                {isShowInstance ? (
                                    <span style={styles.instanceNumber}>.{instance.id.split('.').pop()}</span>
                                ) : null}
                            </>
                        }
                        action={{ link: instance.link || '', text: linkText }}
                        t={this.props.t}
                        lang={this.props.lang}
                        color={instance.color || ''}
                        showInfo={!!instance.info}
                        status={status}
                        edit={this.state.edit}
                        offline={!!hostData && hostData.alive === false}
                        warning={
                            timeDiff > this.#THRESHOLD_TIME_DIFF_MS && isDataFresh
                                ? this.t(
                                      'Backend time differs by %s minutes',
                                      Math.round(timeDiff / this.#ONE_MINUTE_MS).toString(),
                                  )
                                : undefined
                        }
                        enabled={enabled}
                        unreachable={!!instance.unreachable}
                        disabled={!hostData || typeof hostData !== 'object'}
                        getHostDescriptionAll={() => this.getHostDescriptionAll(instance.id)}
                        toggleActivation={() => this.toggleCard(instance.id, instance.linkName || '')}
                        openSnackBarFunc={() => this.setState({ openSnackBar: true })}
                        theme={this.props.theme}
                    >
                        {instance.description || this.getHostDescription(instance.id)}
                    </IntroCard>
                );
            }
            return null;
        });
    }

    /** The card that shows the QR code with the connection for the app "ioBroker Visu" */
    getVisuAppCard(): JSX.Element | null {
        const enabled = !this.state.deactivated?.includes(`${VISU_APP_CARD_ID}_`);
        const title = 'ioBroker Visu';
        const description = this.t('visu_app_card');
        if (!this.visuApp || (!enabled && !this.state.edit) || !this.matchesFilter([title, description, 'App', 'QR'])) {
            return null;
        }

        return (
            <IntroCard
                key={VISU_APP_CARD_ID}
                image="img/visu-app.png"
                title={title}
                action={{ link: '', text: 'iOS, Android' }}
                t={this.props.t}
                lang={this.props.lang}
                color="#ffffff"
                edit={this.state.edit}
                enabled={enabled}
                onOpen={() => this.setState({ visuAppDialog: true })}
                toggleActivation={() => this.toggleCard(VISU_APP_CARD_ID, '')}
                theme={this.props.theme}
            >
                {description}
            </IntroCard>
        );
    }

    toggleLinkCard(i: number): void {
        const introLinks = JSON.parse(JSON.stringify(this.state.introLinks));

        introLinks[i].enabled = !introLinks[i].enabled;

        const hasUnsavedChanges =
            JSON.stringify(this.state.deactivated) !== JSON.stringify(this.deactivatedOriginal) ||
            JSON.stringify(introLinks) !== this.introLinksOriginal;

        this.setState({ introLinks, hasUnsavedChanges });
    }

    getLinkCards(): (JSX.Element | null)[] {
        return (this.state.introLinks || []).map((item, i) => {
            if (!item.enabled && !this.state.edit) {
                return null;
            }

            if (!this.matchesFilter([item.name, item.linkName, item.link, item.desc])) {
                return null;
            }

            if (item.camera === 'custom') {
                return (
                    <IntroCardCamera
                        key={`link${i}`}
                        image={item.image}
                        title={item.name}
                        action={{ link: item.link, text: item.linkName }}
                        t={this.props.t}
                        socket={this.props.socket}
                        color={item.color}
                        edit={this.state.edit}
                        interval={item.interval}
                        camera={item.camera}
                        addTs={item.addTs}
                        onEdit={() =>
                            this.setState({
                                editLink: true,
                                editLinkIndex: i,
                                link: JSON.parse(JSON.stringify(this.state.introLinks?.[i])),
                            })
                        }
                        onRemove={() => {
                            const introLinks = JSON.parse(JSON.stringify(this.state.introLinks));
                            introLinks.splice(i, 1);
                            const hasUnsavedChanges =
                                JSON.stringify(this.state.deactivated) !== JSON.stringify(this.deactivatedOriginal) ||
                                JSON.stringify(introLinks) !== this.introLinksOriginal;
                            this.setState({ introLinks, hasUnsavedChanges });
                        }}
                        enabled={item.enabled}
                        lang={this.props.lang}
                        toggleActivation={() => this.toggleLinkCard(i)}
                        cameraUrl={item.desc}
                        theme={this.props.theme}
                    />
                );
            }

            return (
                <IntroCard
                    key={`link${i}`}
                    image={item.image}
                    title={item.name}
                    action={{ link: item.link, text: item.linkName }}
                    t={this.props.t}
                    color={item.color}
                    edit={this.state.edit}
                    onEdit={() =>
                        this.setState({
                            editLink: true,
                            editLinkIndex: i,
                            link: JSON.parse(JSON.stringify(this.state.introLinks?.[i])),
                        })
                    }
                    onRemove={() => {
                        const introLinks = JSON.parse(JSON.stringify(this.state.introLinks));
                        introLinks.splice(i, 1);
                        const hasUnsavedChanges =
                            JSON.stringify(this.state.deactivated) !== JSON.stringify(this.deactivatedOriginal) ||
                            JSON.stringify(introLinks) !== this.introLinksOriginal;
                        this.setState({ introLinks, hasUnsavedChanges });
                    }}
                    enabled={item.enabled}
                    lang={this.props.lang}
                    toggleActivation={() => this.toggleLinkCard(i)}
                    theme={this.props.theme}
                >
                    {item.desc || ''}
                </IntroCard>
            );
        });
    }

    editLinkCard(): JSX.Element | null {
        if (this.state.editLink) {
            return (
                <EditIntroLinkDialog
                    link={this.state.link as ItemElement}
                    socket={this.props.socket}
                    isNew={this.state.editLinkIndex === -1}
                    t={this.props.t}
                    lang={this.props.lang}
                    theme={this.props.theme}
                    onClose={link => {
                        if (link) {
                            const introLinks = JSON.parse(JSON.stringify(this.state.introLinks));
                            if (this.state.editLinkIndex === -1) {
                                link.enabled = true;
                                introLinks.push(link);
                            } else {
                                link.enabled = introLinks[this.state.editLinkIndex].enabled;
                                introLinks[this.state.editLinkIndex] = link;
                            }
                            const hasUnsavedChanges =
                                JSON.stringify(this.state.deactivated) !== JSON.stringify(this.deactivatedOriginal) ||
                                JSON.stringify(introLinks) !== this.introLinksOriginal;

                            this.setState({
                                introLinks,
                                editLink: false,
                                hasUnsavedChanges,
                                link: null,
                            });
                        } else {
                            this.setState({ editLink: false });
                        }
                    }}
                />
            );
        }

        return null;
    }

    getButtons(): JSX.Element[] {
        const buttons = [];

        if (this.state.edit) {
            buttons.push(
                <Fab
                    key="add"
                    color="primary"
                    size="small"
                    sx={UtilsCommon.getStyle(this.props.theme, styles.button, styles.addButton)}
                    onClick={() =>
                        this.setState({
                            editLink: true,
                            editLinkIndex: -1,
                            link: {} as ItemCamera | ItemLink,
                        })
                    }
                >
                    <AddIcon />
                </Fab>,
            );

            buttons.push(
                <Fab
                    key="save"
                    size="small"
                    color="primary"
                    disabled={!this.state.hasUnsavedChanges}
                    sx={UtilsCommon.getStyle(this.props.theme, styles.button, styles.saveButton)}
                    onClick={() => this.saveCards()}
                >
                    <CheckIcon />
                </Fab>,
            );

            buttons.push(
                <Fab
                    key="close"
                    size="small"
                    color="primary"
                    sx={UtilsCommon.getStyle(this.props.theme, styles.button, styles.closeButton)}
                    onClick={() => this.deactivateEditMode()}
                >
                    <CloseIcon />
                </Fab>,
            );
        } else {
            buttons.push(
                <Fab
                    color="primary"
                    size="small"
                    key="edit"
                    style={styles.button}
                    onClick={() => this.activateEditMode()}
                >
                    <CreateIcon />
                </Fab>,
            );
        }

        return buttons;
    }

    async saveCards(): Promise<void> {
        const systemConfig = await this.props.socket.getSystemConfig(true);
        let changed = false;
        if (JSON.stringify(systemConfig.common.intro) !== JSON.stringify(this.state.deactivated)) {
            systemConfig.common.intro = this.state.deactivated || undefined;
            changed = true;
        }
        if (JSON.stringify(systemConfig.native.introLinks) !== JSON.stringify(this.state.introLinks)) {
            changed = true;
            systemConfig.native.introLinks = this.state.introLinks;
        }
        if (changed) {
            void this.props.socket
                .setSystemConfig(systemConfig)
                .then(() => this.props.showAlert(this.t('Updated'), 'success'))
                .catch((error: any) => {
                    console.log(error);
                    this.props.showAlert(error, 'error');
                })
                .then(() => this.setState({ edit: false }));
        } else {
            this.setState({ edit: false });
        }
    }

    async getHostData(hostId: string, isAlive?: boolean): Promise<{ id: string; data: HostInfoEx }> {
        let alive;
        if (isAlive !== undefined) {
            alive = { val: isAlive };
        } else {
            try {
                alive = await this.props.socket.getState(`${hostId}.alive`);
            } catch (e) {
                console.error(`Cannot get state ${hostId}.alive: ${e}`);
                alive = { val: false };
            }
        }

        let data: HostInfoEx = { alive: false } as HostInfoEx;
        if (alive?.val) {
            try {
                data = (await this.props.socket.getHostInfo(hostId, false, 10000)) as HostInfoEx;
                if (data && typeof data === 'object' && data.alive !== false) {
                    data.alive = true;
                }
            } catch (e) {
                console.error(`Cannot get host info for ${hostId}: ${e}`);
                data = { alive: false } as HostInfoEx;
            }
        } else {
            data = { alive: false } as HostInfoEx;
        }

        const states = await this.props.socket.getForeignStates(`${hostId}.versions.*`);

        Object.keys(states).forEach(id => ((data as any)[`_${id.split('.').pop()}`] = states[id].val));

        return { id: hostId, data };
    }

    async getHostsData(
        hosts: CompactHost[],
    ): Promise<{ hostsData: Record<string, HostInfo>; alive: Record<string, boolean> }> {
        const promises = hosts.map(obj => this.getHostData(obj._id));

        const results = await Promise.all(promises);
        const hostsData: Record<string, HostInfoEx> = {};
        const alive: Record<string, boolean> = {};
        const timestampMap = new Map(this.state.hostDataTimestampMap);
        const currentTime = Date.now();

        results.forEach(res => {
            hostsData[res.id] = Intro.preprocessHostData(res.data);
            alive[res.id] = !!res.data.alive;
            timestampMap.set(res.id, currentTime);
        });

        // Update timestamp map in state
        this.setState({ hostDataTimestampMap: timestampMap });

        return { hostsData, alive };
    }

    addLinks(
        linkItem: LinkItem,
        common: ioBroker.InstanceCommon,
        instanceId: number,
        instances: Record<string, ioBroker.InstanceObject>,
        hosts: Record<string, ioBroker.HostObject>,
        introInstances: IntroInstanceItem[],
    ): void {
        const instance: IntroInstanceItem = {
            id: linkItem.id,
            name: linkItem.name,
            description: linkItem.description,
            color: linkItem.color,
            image: linkItem.icon,
            info: '',
        };

        const _urls: {
            url: string;
            port?: number;
            instance?: string;
        }[] = replaceLink(linkItem.link, common.name, instanceId, {
            instances,
            hostname: this.props.hostname,
            adminInstance: this.props.adminInstance,
            hosts,
        });

        const reverseProxy = this.state.reverseProxy;
        let webReverseProxyPath: ReverseProxyItem | null = null;
        if (reverseProxy?.length) {
            const currentPath = window.location.pathname;
            webReverseProxyPath =
                reverseProxy.find(p => {
                    if (!p.globalPath) {
                        return false;
                    }
                    const gp = p.globalPath.endsWith('/') ? p.globalPath : `${p.globalPath}/`;
                    return currentPath === gp || currentPath.startsWith(gp);
                }) || null;
        }
        // The same page can be served by more than one instance of another adapter: e.g., every web instance
        // serves the pages of all onlyWWW adapters and of all web extensions. That is one and the same page,
        // so the quick access shows only the URL of the first (lowest) of these instances. All other URLs are
        // still listed on the "Instances" tab. See https://github.com/ioBroker/ioBroker.admin/issues/3602
        if (_urls.length > 1) {
            _urls.sort((a, b) => (a.instance || '').localeCompare(b.instance || '', undefined, { numeric: true }));
            _urls.splice(1);
        }

        if (_urls.length) {
            instance.link = _urls[0].url;
            instance.port = _urls[0].port;

            if (this.remoteAccess) {
                // The admin was opened through the remote access, so an address inside the local
                // network leads nowhere. The reverse proxy settings describe a different way into
                // the installation and do not apply here.
                const remoteLink = applyRemoteAccessToLink(instance.link, instance.port, this.remoteAccess);
                if (remoteLink === null) {
                    // keep the local link, the card shows it but does not offer it as a target
                    instance.unreachable = true;
                } else {
                    instance.link = remoteLink;
                }
            } else {
                instance.link =
                    applyReverseProxyToLink(instance.link, instance.id, instances, webReverseProxyPath) ||
                    instance.link;
            }

            // if a link already exists => ignore
            const lll = introInstances.find(item => item.link === instance.link);
            if (!lll) {
                introInstances.push(instance);
            } else if (replacesExistingLink(instance.link, common.name, lll.id.split('.')[0])) {
                // The card belongs to the adapter that serves the page. Without this, the card of
                // e.g. the vis-2 runtime would get the name, the icon and the color of whichever
                // vis-2 widget adapter links to the same page and was processed first.
                introInstances[introInstances.indexOf(lll)] = instance;
            } else {
                console.log(`Double links: "${instance.id}" and "${lll.id}"`);
            }
        }
    }

    static getText(text: ioBroker.StringOrTranslated | undefined, lang: ioBroker.Languages): string {
        if (!text) {
            return '';
        }
        if (typeof text === 'object') {
            return text[lang] || text.en || '';
        }
        return text || '';
    }

    static normalizeLinks(
        instance: ioBroker.InstanceObject,
        language: ioBroker.Languages,
        filterDuplicates?: boolean,
    ): LinkItem[] | null {
        if (
            !instance.common.localLinks &&
            !instance.common.localLink &&
            !instance.common.welcomeScreen &&
            !instance.common.welcomeScreenPro
        ) {
            return null;
        }
        const defaultLink: LinkItem = {
            id: instance._id.replace('system.adapter.', ''),
            link: '',
            name: Intro.getText(instance.common.titleLang || instance.common.title || instance.common.name, language),
            // @ts-expect-error order in common is deprecated, but could happen
            order: instance.common.order || 1000,
            intro: true,
            description: Intro.getText(instance.common.desc, language),
            icon: instance.common.icon ? `adapter/${instance.common.name}/${instance.common.icon}` : 'img/no-image.svg',
        };
        let result: LinkItem[] = [];
        if (instance.common.localLink) {
            if (typeof instance.common.localLink === 'string') {
                result.push({
                    ...defaultLink,
                    link: instance.common.localLink,
                });
            } else {
                // localLink is an object
                /*
                    {
                        link: string;
                        color: string;
                        order: number;
                        icon: string;
                    }
                 */
                const compatibilityStructure: OldLinkStructure = instance.common.localLink;
                if (compatibilityStructure.link) {
                    const item: LinkItem = {
                        ...defaultLink,
                        link: compatibilityStructure.link,
                    };
                    if (compatibilityStructure.color) {
                        item.color = compatibilityStructure.color;
                    }
                    if (
                        compatibilityStructure.order !== undefined &&
                        typeof compatibilityStructure.order === 'number'
                    ) {
                        item.order = compatibilityStructure.order;
                    }
                    if (compatibilityStructure.icon && compatibilityStructure.img) {
                        item.icon = compatibilityStructure.icon || compatibilityStructure.img;
                    }

                    result.push(item);
                } else {
                    console.warn(`Unknown localLink structure: ${JSON.stringify(instance.common.localLink)}`);
                }
            }
        }

        const localLinks = instance.common.localLinks;
        if (localLinks && typeof localLinks === 'object') {
            Object.keys(localLinks).forEach((linkName: string) => {
                const linkItem: unknown = localLinks[linkName];
                if (typeof linkItem === 'string') {
                    result.push({
                        ...defaultLink,
                        link: linkItem,
                    });
                } else {
                    const compatibilityStructure: OldLinkStructure = linkItem as OldLinkStructure;

                    if (compatibilityStructure.link) {
                        const item: LinkItem = {
                            ...defaultLink,
                            id:
                                instance._id.replace('system.adapter.', '') +
                                (linkName === '_default' ? '' : ` ${linkName}`),
                            link: compatibilityStructure.link,
                            name: defaultLink.name + (linkName === '_default' ? '' : ` ${linkName}`),
                        };
                        if (compatibilityStructure.color) {
                            item.color = compatibilityStructure.color;
                        }
                        if (compatibilityStructure.order !== undefined) {
                            item.order = parseInt(compatibilityStructure.order as string, 10) || 1000;
                        }
                        if (compatibilityStructure.icon && compatibilityStructure.img) {
                            item.icon = compatibilityStructure.icon || compatibilityStructure.img;
                        }
                        if (compatibilityStructure.description) {
                            item.description = Intro.getText(compatibilityStructure.description, language);
                        }
                        if (compatibilityStructure.pro !== undefined) {
                            if (typeof compatibilityStructure.pro === 'string') {
                                item.pro = compatibilityStructure.pro;
                            } else {
                                item.pro = `${instance.common.name}/index.html`;
                            }
                        }
                        if (compatibilityStructure.cloud !== undefined) {
                            item.cloud = compatibilityStructure.cloud;
                        }
                        if (compatibilityStructure.intro !== undefined) {
                            item.intro = compatibilityStructure.intro === true;
                        }

                        if (compatibilityStructure.name) {
                            item.name = Intro.getText(compatibilityStructure.name, language);
                        }
                        if (linkName === '_default') {
                            item.default = true;
                        }

                        result.push(item);
                    } else {
                        console.warn(`Unknown localLinks structure: ${JSON.stringify(linkItem)}`);
                    }
                }
            });
        }

        if (instance.common.welcomeScreen && typeof instance.common.welcomeScreen === 'object') {
            const compatibilityStructureArr: OldLinkStructure[] = Array.isArray(instance.common.welcomeScreen)
                ? (instance.common.welcomeScreen as OldLinkStructure[])
                : [instance.common.welcomeScreen];

            compatibilityStructureArr.forEach(compatibilityStructure => {
                if (compatibilityStructure.link) {
                    const item: LinkItem = {
                        ...defaultLink,
                        id: `${instance._id.replace('system.adapter.', '')} cloud`,
                        link: `%web_protocol%://%web_bind%:%web_port%/${compatibilityStructure.link}`,
                        cloud: compatibilityStructure.link,
                    };
                    if (compatibilityStructure.color) {
                        item.color = compatibilityStructure.color;
                    }
                    if (
                        compatibilityStructure.order !== undefined &&
                        typeof compatibilityStructure.order === 'number'
                    ) {
                        item.order = compatibilityStructure.order;
                    }
                    if (compatibilityStructure.icon && compatibilityStructure.img) {
                        item.icon = compatibilityStructure.icon || compatibilityStructure.img;
                    }

                    if (compatibilityStructure.localLinks) {
                        const link: unknown = instance.common.localLinks?.[compatibilityStructure.localLinks];
                        if (link && typeof link === 'string') {
                            item.link = link;
                        } else if (link && typeof link === 'object' && (link as any).link) {
                            item.link = (link as any).link;
                        }
                    }

                    if (compatibilityStructure.name) {
                        item.name = Intro.getText(compatibilityStructure.name, language);
                    }

                    result.push(item);
                }
            });

            if (instance.common.welcomeScreenPro && typeof instance.common.welcomeScreenPro === 'object') {
                const _compatibilityStructureArr: OldLinkStructure[] = Array.isArray(instance.common.welcomeScreenPro)
                    ? (instance.common.welcomeScreenPro as OldLinkStructure[])
                    : [instance.common.welcomeScreenPro];

                _compatibilityStructureArr.forEach(compatibilityStructure => {
                    if (compatibilityStructure.link) {
                        const item: LinkItem = {
                            ...defaultLink,
                            id: `${instance._id.replace('system.adapter.', '')} pro`,
                            link: `%web_protocol%://%web_bind%:%web_port%/${compatibilityStructure.link}`,
                            pro: compatibilityStructure.link,
                        };
                        if (compatibilityStructure.color) {
                            item.color = compatibilityStructure.color;
                        }
                        if (
                            compatibilityStructure.order !== undefined &&
                            typeof compatibilityStructure.order === 'number'
                        ) {
                            item.order = compatibilityStructure.order;
                        }
                        if (compatibilityStructure.icon && compatibilityStructure.img) {
                            item.icon = compatibilityStructure.icon || compatibilityStructure.img;
                        }

                        if (compatibilityStructure.localLinks) {
                            const link: unknown = instance.common.localLinks?.[compatibilityStructure.localLinks];
                            if (link && typeof link === 'string') {
                                item.link = link;
                            } else if (link && typeof link === 'object' && (link as any).link) {
                                item.link = (link as any).link;
                            }
                        }

                        if (compatibilityStructure.name) {
                            item.name = Intro.getText(compatibilityStructure.name, language);
                        }

                        result.push(item);
                    }
                });
            }
        }

        result.forEach(item => {
            if (
                !item.icon.startsWith('adapter/') &&
                !item.icon.startsWith('data:image/') &&
                !item.icon.startsWith('http://') &&
                !item.icon.startsWith('https://') &&
                item.icon !== 'img/no-image.svg'
            ) {
                // normalize icon
                item.icon = `adapter/${instance.common.name}/${item.icon}`;
            }
        });

        if (filterDuplicates) {
            // filter all links with the same "link"
            const links: Record<string, LinkItem> = {};
            result.forEach(item => {
                if (!links[item.link]) {
                    links[item.link] = item;
                } else {
                    // merge
                    if (item.color) {
                        links[item.link].color = item.color;
                    }
                    if (item.icon) {
                        links[item.link].icon = item.icon;
                    }
                    if (item.cloud) {
                        links[item.link].cloud = item.cloud;
                    }
                    if (item.pro) {
                        links[item.link].pro = item.pro;
                    }
                    if (item.intro !== undefined) {
                        links[item.link].intro = item.intro;
                    }
                    if (item.name && typeof item.name === 'object') {
                        links[item.link].name = item.name;
                    }
                    if (item.order !== undefined) {
                        links[item.link].order = item.order;
                    }
                    if (item.default) {
                        links[item.link].default = item.default;
                    }
                }
            });
            result = Object.values(links);
        }

        result.sort((a: LinkItem, b: LinkItem) => {
            if (a.default === undefined && b.default === undefined) {
                if (a.order === undefined && b.order === undefined) {
                    return 0;
                }
                if (a.order === undefined) {
                    return -1;
                }
                if (b.order === undefined) {
                    return 1;
                }
                return a.order - b.order;
            }
            if (a.default === undefined) {
                return -1;
            }
            if (b.default === undefined) {
                return 1;
            }

            if (a.order === undefined && b.order === undefined) {
                return 0;
            }
            if (a.order === undefined) {
                return -1;
            }
            if (b.order === undefined) {
                return 1;
            }
            return a.order - b.order;
        });

        return result;
    }

    async getInstances(
        update: boolean | undefined,
        hosts: CompactHost[] | null,
        systemConfig: ioBroker.SystemConfigObject,
    ): Promise<{ instances: IntroInstanceItem[]; deactivated: string[] }> {
        hosts = hosts || this.state.hosts || [];

        const oHosts: Record<string, ioBroker.HostObject> = {};
        hosts.forEach(obj => (oHosts[obj._id] = obj as ioBroker.HostObject));

        try {
            const objects = await this.props.socket.getAdapterInstances('', update);
            let deactivated: string[] = systemConfig.common.intro || [];
            if (!Array.isArray(deactivated)) {
                deactivated = Object.keys(deactivated);
                deactivated.sort();
            }
            const introInstances: IntroInstanceItem[] = [];
            const instances: Record<string, ioBroker.InstanceObject> = {};
            // Array to the mapped object
            objects.forEach(obj => (instances[obj._id] = obj));

            this.remoteAccess = detectRemoteAccess(instances, window.location);
            this.visuApp = hasVisuAppData(objects);

            objects.forEach(obj => {
                if (!obj) {
                    return;
                }
                const common = obj.common || null;
                const objId = obj._id.split('.');
                const instanceId: number = parseInt(objId.pop() || '', 10);
                let name: string;
                if (common?.name && typeof common.name === 'object') {
                    const commonName: ioBroker.Translated = common?.name;
                    name = commonName[this.props.lang] || commonName.en;
                } else {
                    name = common?.name || '';
                }

                if (name === 'admin' && common.localLink === (this.props.hostname || '')) {
                    return;
                }
                if (name === 'web') {
                    return;
                }

                if (name && name !== 'vis-web-admin' && name.match(/^vis-/) && name !== 'vis-2') {
                    return;
                }
                if (name?.match(/^icons-/)) {
                    return;
                }
                if (common && (common.enabled || common.onlyWWW)) {
                    const links = Intro.normalizeLinks(obj, this.props.lang, true);

                    if (links) {
                        links.forEach(link =>
                            this.addLinks(link, common, instanceId, instances, oHosts, introInstances),
                        );
                    }
                }
            });

            introInstances.forEach(instance => {
                if (instance.link) {
                    instance.linkName = instance.link
                        .replace('https://', '')
                        .replace('http://', '')
                        .replace(/^[^_]+:/, '');
                }
            });

            introInstances.sort((a, b) => {
                if (a.order !== undefined || b.order !== undefined) {
                    a.order = a.order === undefined ? 1000 : a.order;
                    b.order = b.order === undefined ? 1000 : b.order;
                    if (a.order < b.order) {
                        return -1;
                    }
                    if (a.order > b.order) {
                        return 1;
                    }
                }

                if (a.id > b.id) {
                    return 1;
                }
                if (a.id < b.id) {
                    return -1;
                }
                return 0;
            });

            hosts?.forEach(obj => {
                const common = obj?.common;
                let name: ioBroker.StringOrTranslated = common?.name;
                if (typeof name === 'object') {
                    if (name) {
                        name = (name as ioBroker.Translated)[this.props.lang] || (name as ioBroker.Translated).en;
                    }
                }

                if (common) {
                    const instance: IntroInstanceItem = {
                        id: obj._id,
                        name: name || '',
                        color: '',
                        image: common.icon || 'img/no-image.svg',
                        info: this.t('Info'),
                        linkName: '',
                    };

                    introInstances.push(instance);
                }
            });

            const _deactivated: string[] = [];
            deactivated.forEach(id => {
                if (
                    id === `${VISU_APP_CARD_ID}_` ||
                    introInstances.find(instance => id === `${instance.id}_${instance.linkName}`)
                ) {
                    _deactivated.push(id);
                }
            });
            deactivated = _deactivated;

            return {
                instances: introInstances,
                deactivated,
            };
        } catch (error) {
            console.log(error);
            return { instances: [], deactivated: [] };
        }
    }

    getHostDescription(id: string): JSX.Element {
        const hostData = this.state.hostsData ? this.state.hostsData[id] : null;

        if (hostData && hostData.alive === false) {
            return <Box sx={styles.hostOffline}>{this.props.t('Offline')}</Box>;
        }

        const nodeVersions: string[] = [];
        let nodeUpdate: string | JSX.Element = '';
        let npmUpdate: string | JSX.Element = '';
        if (hostData) {
            try {
                if (
                    hostData._nodeNewest &&
                    hostData['Node.js'] &&
                    semver.gt(hostData._nodeNewest, hostData['Node.js'].replace(/^v/, ''))
                ) {
                    nodeVersions.push(hostData._nodeNewest);
                }
            } catch {
                // ignore
            }
            try {
                if (
                    hostData._nodeNewest !== hostData._nodeNewestNext &&
                    hostData._nodeNewestNext &&
                    hostData['Node.js'] &&
                    hostData._nodeNewest &&
                    semver.gt(hostData._nodeNewestNext, hostData['Node.js'].replace(/^v/, '')) &&
                    semver.gt(hostData._nodeNewestNext, hostData._nodeNewest)
                ) {
                    nodeVersions.push(hostData._nodeNewestNext);
                }
            } catch {
                // ignore
            }

            if (nodeVersions.length) {
                // a new major version needs "iobroker nodejs-update" (#3152)
                const updateSupported =
                    this.state.nodeUpdateSupported &&
                    hostData.Platform === 'linux' &&
                    nodeVersions.some(version => semver.major(version) === semver.major(hostData['Node.js']));

                nodeUpdate = (
                    <Tooltip
                        title={this.props.t('Some updates available')}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <span style={{ ...styles.nodeUpdate, display: 'inline-flex', alignItems: 'center' }}>
                            ({nodeVersions.join(' / ')})
                            {updateSupported ? (
                                <RefreshIcon
                                    style={styles.updateIcon}
                                    onClick={() =>
                                        this.setState({
                                            nodeUpdateDialog: { hostId: id, installedVersion: hostData['Node.js'] },
                                        })
                                    }
                                />
                            ) : null}
                        </span>
                    </Tooltip>
                );
            }

            try {
                if (hostData._npmNewest && hostData.NPM && semver.gt(hostData._npmNewest, hostData.NPM)) {
                    npmUpdate = hostData._npmNewest;
                }
            } catch {
                // ignore
            }
            try {
                if (
                    hostData._npmNewest !== hostData._npmNewestNext &&
                    hostData._npmNewestNext &&
                    hostData.NPM &&
                    hostData._npmNewest &&
                    semver.gt(hostData._npmNewestNext, hostData.NPM) &&
                    semver.gt(hostData._npmNewestNext, hostData._npmNewest)
                ) {
                    npmUpdate += (npmUpdate ? ' / ' : '') + hostData._npmNewestNext;
                }
            } catch {
                // ignore
            }
            if (npmUpdate) {
                npmUpdate = (
                    <Tooltip
                        title={this.props.t('Some updates available')}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <span style={styles.nodeUpdate}>({npmUpdate})</span>
                    </Tooltip>
                );
            }
        }

        return hostData && typeof hostData === 'object' ? (
            <Box sx={styles.hostStats}>
                <Box sx={styles.hostStatLabel}>{this.t('Platform')}</Box>
                <Box
                    sx={styles.hostStatValue}
                    title={hostData.Platform || ''}
                >
                    {hostData.Platform || '--'}
                </Box>
                <Box sx={styles.hostStatLabel}>{this.t('RAM')}</Box>
                <Box sx={styles.hostStatValue}>{formatInfo.RAM(hostData.RAM)}</Box>
                <Box sx={styles.hostStatLabel}>{this.t('Node.js')}</Box>
                <Box sx={styles.hostStatValue}>
                    <span style={nodeUpdate ? styles.updateExists : styles.updateNo}>
                        {hostData['Node.js'] || '--'}
                    </span>
                    {nodeUpdate}
                </Box>
                <Box sx={styles.hostStatLabel}>{this.t('NPM')}</Box>
                <Box sx={styles.hostStatValue}>
                    <span style={npmUpdate ? styles.updateExists : styles.updateNo}>{hostData.NPM || '--'}</span>
                    {npmUpdate}
                </Box>
            </Box>
        ) : (
            <Box sx={styles.hostStats}>
                <Skeleton width={60} />
                <Skeleton />
                <Skeleton width={60} />
                <Skeleton />
                <Skeleton width={60} />
                <Skeleton />
                <Skeleton width={60} />
                <Skeleton />
            </Box>
        );
    }

    /** The disk is not two numbers but one bar: how much of the disk is still free */
    renderDiskRow(hostData: Record<string, any>): HostInfoRow {
        const size: number = hostData['Disk size'];
        const free: number = hostData['Disk free'];
        const percent = size > 0 ? Math.max(0, Math.min(100, (free / size) * 100)) : 0;
        const text = `${AdminUtils.formatBytes(free)} / ${AdminUtils.formatBytes(size)}`;
        // the bar shows the free space, so an almost empty bar is the alarming one
        const color = percent < 10 ? 'error' : percent < 25 ? 'warning' : 'success';

        return {
            name: 'Disk free',
            text,
            value: (
                <Box sx={styles.diskValue}>
                    <Tooltip
                        title={`${Math.round(percent)}% ${this.t('Free')}`}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <LinearProgress
                            variant="determinate"
                            value={percent}
                            color={color}
                            sx={styles.diskBar}
                        />
                    </Tooltip>
                    <Box
                        component="span"
                        sx={styles.diskText}
                    >
                        {text}
                    </Box>
                </Box>
            ),
        };
    }

    /** One line of the host info dialog: the value as it is shown and as it is copied to the clipboard */
    renderHostInfoRow(name: string, hostData: Record<string, any>): HostInfoRow {
        const value = hostData[name];

        if (name === 'time') {
            return { name, text: formatHostTime(value as number, hostData.timeOffset, this.props.lang) };
        }
        // "true"/"false" means nothing to a user
        if (typeof value === 'boolean') {
            return { name, text: value ? this.t('Yes') : this.t('No') };
        }
        if (formatInfo[name]) {
            return { name, text: formatInfo[name](value as number, this.t) || '--' };
        }
        if (typeof value === 'object') {
            return { name, text: JSON.stringify(value) };
        }
        return { name, text: value.toString() || '--' };
    }

    getHostDescriptionAll(id: string): { el: JSX.Element; text: string } {
        const hostData: Record<string, any> | null =
            this.state.hostsData && typeof this.state.hostsData[id] === 'object' ? this.state.hostsData[id] : null;
        const rows: HostInfoRow[] = [];

        if (hostData) {
            for (const name of Object.keys(hostData)) {
                // the entries starting with "_" are the newest node.js and npm versions, they are shown on the card
                if (name.startsWith('_') || hostData[name] === null || hostData[name] === undefined) {
                    continue;
                }
                if (name === 'Disk size' && typeof hostData['Disk free'] === 'number') {
                    rows.push(this.renderDiskRow(hostData));
                } else if (name === 'Disk free' && typeof hostData['Disk size'] === 'number') {
                    // already shown as a bar together with the disk size
                    continue;
                } else {
                    rows.push(this.renderHostInfoRow(name, hostData));
                }
            }
        }

        return {
            el: (
                <Box sx={styles.hostInfoStats}>
                    {rows.map(row => (
                        <React.Fragment key={row.name}>
                            <Box sx={styles.hostInfoIcon}>{hostInfoIcon(row.name, hostData || {})}</Box>
                            <Box sx={styles.hostStatLabel}>{capitalize(this.t(row.name))}</Box>
                            <Box sx={styles.hostInfoValue}>{row.value ?? row.text}</Box>
                        </React.Fragment>
                    ))}
                </Box>
            ),
            text: rows.map(row => `${capitalize(this.t(row.name))}: ${row.text}`).join('\n'),
        };
    }

    getDataDelayed = (_events?: InstanceEvent[]): void => {
        if (this.getDataTimeout) {
            clearTimeout(this.getDataTimeout);
        }
        this.getDataTimeout = setTimeout(() => {
            this.getDataTimeout = undefined;
            void this.getData(true).catch(e => console.error(`Cannot get data: ${e}`));
        }, 300);
    };

    async getData(update?: boolean): Promise<void> {
        try {
            const systemConfig: ioBroker.SystemConfigObject = await this.props.socket.getSystemConfig(update);
            const hosts: CompactHost[] = await this.props.socket.getCompactHosts(update);
            const data: { instances: IntroInstanceItem[]; deactivated: string[] } = await this.getInstances(
                update,
                hosts,
                systemConfig,
            );
            this.setState({
                instances: data.instances,
                hosts,
                deactivated: data.deactivated,
                introLinks:
                    systemConfig && systemConfig.native && systemConfig.native.introLinks
                        ? systemConfig.native.introLinks
                        : [],
            });
            // hosts data could last a long time, so show some results to user now and then get the info about hosts
            const newState: { hostsData: Record<string, HostInfo>; alive: Record<string, boolean> } =
                await this.getHostsData(hosts);
            await new Promise<void>(resolve => {
                this.setState(newState as IntroState, () => resolve());
            });
        } catch (error: any) {
            window.alert(`Cannot get data: ${error}`);
        }
    }

    /**
     * Render toast if content has been copied
     */
    renderCopiedToast(): JSX.Element {
        return (
            <Snackbar
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'left',
                }}
                open={this.state.openSnackBar}
                autoHideDuration={3_000}
                onClose={() => this.setState({ openSnackBar: false })}
                message={this.t('copied')}
            />
        );
    }

    renderFilter(): JSX.Element {
        return (
            <Box sx={styles.filterBar}>
                <TextField
                    variant="standard"
                    size="small"
                    label={this.t('Filter')}
                    value={this.state.filter}
                    sx={styles.filterField}
                    onChange={event => this.setFilter(event.target.value)}
                    onKeyDown={event => {
                        if (event.key === 'Escape' && this.state.filter) {
                            event.stopPropagation();
                            this.setFilter('');
                        }
                    }}
                    slotProps={{
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon fontSize="small" />
                                </InputAdornment>
                            ),
                            endAdornment: this.state.filter ? (
                                <InputAdornment position="end">
                                    <IconButton
                                        tabIndex={-1}
                                        size="small"
                                        onClick={() => this.setFilter('')}
                                    >
                                        <CloseIcon fontSize="small" />
                                    </IconButton>
                                </InputAdornment>
                            ) : null,
                        },
                    }}
                />
            </Box>
        );
    }

    render(): JSX.Element {
        if (!this.state.instances) {
            return <LinearProgress />;
        }

        const instanceCards = this.getInstancesCards();
        const visuAppCard = this.getVisuAppCard();
        const linkCards = this.getLinkCards();
        const nothingFound =
            !!this.state.filter.trim() && !visuAppCard && !instanceCards.some(Boolean) && !linkCards.some(Boolean);

        return (
            <TabContainer elevation={0}>
                {this.renderCopiedToast()}
                {this.state.nodeUpdateDialog ? (
                    <NodeUpdateDialog
                        onClose={() => this.setState({ nodeUpdateDialog: null })}
                        socket={this.props.socket}
                        {...this.state.nodeUpdateDialog}
                    />
                ) : null}
                {this.state.visuAppDialog ? (
                    <VisuAppDialog
                        socket={this.props.socket}
                        t={this.props.t}
                        adminInstance={this.props.adminInstance}
                        onClose={() => this.setState({ visuAppDialog: false })}
                    />
                ) : null}
                {this.renderFilter()}
                <Box sx={styles.scrollArea}>
                    {nothingFound ? <Box sx={styles.noMatch}>{this.t('No entries found')}</Box> : null}
                    {/* The cards are Grid items with a `size` prop, which MUI only resolves inside a
                        Grid container - without it they fall back to content width. */}
                    <Grid
                        container
                        spacing={2}
                        sx={styles.cards}
                    >
                        {instanceCards}
                        {visuAppCard}
                        {linkCards}
                    </Grid>
                </Box>
                {this.getButtons()}
                {this.editLinkCard()}
            </TabContainer>
        );
    }

    /**
     * Preprocess host data to harmonize information
     *
     * @param hostData Host data from controller
     */
    static preprocessHostData(hostData: HostInfoEx): HostInfoEx {
        if (hostData.dockerInformation?.isDocker) {
            let dockerString = hostData.dockerInformation.isOfficial ? 'official image' : 'unofficial image';

            if (hostData.dockerInformation.isOfficial) {
                dockerString += ` - ${hostData.dockerInformation.officialVersion}`;
            }

            hostData.Platform = `${hostData.Platform} (${dockerString})` as HostInfo['Platform'];
        }

        delete hostData.dockerInformation;
        return hostData;
    }
}

export default Intro;
