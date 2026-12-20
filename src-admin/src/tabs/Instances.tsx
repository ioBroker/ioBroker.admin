import React, { Component, createRef, type JSX } from 'react';

import {
    Button,
    IconButton,
    LinearProgress,
    Tooltip,
    Paper,
    InputAdornment,
    TextField,
    Box,
    alpha,
} from '@mui/material';

import {
    PlayArrow as PlayArrowIcon,
    BugReport as BugReportIcon,
    Info as InfoIcon,
    Warning as WarningIcon,
    Error as ErrorIcon,
    Devices as DevicesIcon,
    ViewList as ViewListIcon,
    ViewModule as ViewModuleIcon,
    Close as CloseIcon,
    ViewCompact as ViewCompactIcon,
    Folder as FolderIcon,
    FolderOpen as FolderOpenIcon,
    List as ListIcon,
    Storage as StorageIcon,
    Memory as MemoryIcon,
    DoNotDisturb as LogOffIcon,
} from '@mui/icons-material';
import { FaFilter as FilterListIcon } from 'react-icons/fa';

import {
    type AdminConnection,
    Router,
    withWidth,
    TabContent,
    TabContainer,
    type IobTheme,
    type ThemeName,
    type ThemeType,
    TabHeader,
    type Translate,
    IconRefresh,
} from '@iobroker/gui-components';

import type { HostInfo } from '@iobroker/socket-client';

import AdminUtils from '@/helpers/AdminUtils';
import { EXECUTE, hasPermission, lockedText, OBJECT_WRITE, SEND_TO_HOST } from '@/helpers/permissions';
import { deleteAdapterWhereNotNeeded, type ExecuteCommand } from '@/helpers/adapterCleanup';
import {
    replaceLink,
    applyReverseProxyToLink,
    applyRemoteAccessToLink,
    detectRemoteAccess,
    getInstalledAdaptersPerHost,
    isAdapterMissing,
    type InstalledAdaptersPerHost,
    type ReverseProxyItem,
} from '@/helpers/utils';
import type { InstancesWorker } from '@/Workers/InstancesWorker';
import type { RepositoryWorker } from '@/Workers/RepositoryWorker';
import type { InstanceLink } from '@/components/Instances/LinksDialog';
import Config from './Config';
import InstanceGeneric, {
    type InstanceEntry,
    type InstanceItem,
    type InstanceLogLevel,
    type InstanceStatusType,
} from '../components/Instances/InstanceGeneric';
import InstanceCard from '../components/Instances/InstanceCard';
import InstanceRow from '../components/Instances/InstanceRow';
import { clampInstanceTitleWidth, readInstanceTitleWidth, saveInstanceTitleWidth } from '../helpers/instanceTitleWidth';
import CustomSelectButton from '../components/CustomSelectButton';
import InstanceFilterDialog from '../components/Instances/InstanceFilterDialog';
import InstanceCategory from '../components/Instances/InstanceCategory';
import {
    collectUsedResources,
    getDeclareUsedResources,
    hostOfUsedResourcesId,
    readUsedResourceStates,
    USED_RESOURCES_PATTERN,
    type HostUsedResource,
} from '../helpers/usedResources';

const styles: Record<string, any> = {
    paper: {
        height: '100%',
    },
    iframe: {
        height: '100%',
        width: '100%',
        // backgroundColor: '#FFF',
        color: '#000',
        borderRadius: 4,
        boxShadow:
            '0px 2px 1px -1px rgb(0 0 0 / 20%), 0px 1px 1px 0px rgb(0 0 0 / 14%), 0px 1px 3px 0px rgb(0 0 0 / 12%)',
        border: '0px solid #888',
    },
    cards: {
        display: 'flex',
        flexFlow: 'wrap',
        justifyContent: 'center',
    },
    filterActive: (theme: IobTheme) => ({
        color: theme.palette.primary.main,
    }),
    tooltip: {
        pointerEvents: 'none',
    },
    grow: {
        flexGrow: 1,
    },
    hostInfo: {
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        whiteSpace: 'nowrap',
    },
    usage: {
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
    },
    usageIcon: {
        fontSize: 20,
        opacity: 0.8,
    },
    usageBar: (theme: IobTheme) => ({
        position: 'relative',
        width: 80,
        height: 18,
        borderRadius: '4px',
        overflow: 'hidden',
        backgroundColor: theme.palette.action.hover,
        border: `1px solid ${theme.palette.divider}`,
    }),
    usageBarFill: {
        position: 'absolute',
        top: 0,
        left: 0,
        bottom: 0,
        transition: 'width 0.5s',
    },
    usageBarText: {
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 12,
        fontWeight: 'bold',
        lineHeight: 1,
    },
};

interface InstancesProps {
    t: Translate;
    lang: ioBroker.Languages;
    themeType: ThemeType;
    themeName: ThemeName;
    theme: IobTheme;
    socket: AdminConnection;
    instancesWorker: InstancesWorker;
    /** Reads the news of the installed versions */
    repositoryWorker: RepositoryWorker;
    executeCommand: ExecuteCommand;
    hosts: ioBroker.HostObject[];
    currentHost: string;
    currentHostName: string;
    hostname: string;
    adminInstance: string;
    expertMode: boolean;
    repository: Record<string, any>;
    width: 'xs' | 'sm' | 'md' | 'lg' | 'xl';

    isFloatComma: boolean;
    dateFormat: string;

    onRegisterIframeRef: (el: HTMLIFrameElement) => void;
    onUnregisterIframeRef: (el: HTMLIFrameElement) => void;

    configStored: (allStored: boolean) => void;
    handleNavigation: (tab: string, subTab?: string, param?: string) => void;
    /** Host selector, built by the app - sits at the right end of the header on every host tab */
    hostSelector?: JSX.Element;
    /** Keep the upper left corner of the toolbar free for the floating menu button */
    menuButtonSpace?: boolean;
}

type SortColumn = 'name' | 'status' | 'memory' | 'id' | 'host' | 'loglevel' | 'port';
type SortDirection = 'asc' | 'desc';

interface InstancesState {
    /** The reload button turns until the states are read */
    reloading?: boolean;
    expertMode: boolean;
    dialog: string | null;
    instances: Record<string, InstanceEntry> | null;
    dialogProp: string | null;
    playArrow: 0 | 1 | 2; // 0 - running or stopped instances, 1 - only running instances, 2 - only stopped instances
    onlyCurrentHost: boolean;
    viewMode: boolean;
    titleWidth: number;
    viewCategory: boolean;
    hostInfo: HostInfo | null;
    processes: number | null;
    mem: number | null;
    percent: number | null;
    memFree: number | null;
    filterText: string;
    compact: boolean;
    maxCompactGroupNumber: number;
    filterCompactGroup: string | number;
    // sentry: boolean;
    deleting: string | null;
    deleteCustomSupported: boolean;
    currentHost: string;
    expandedFolder: string[];
    filterMode: 'none' | 'daemon' | 'schedule' | 'once' | null;
    filterStatus: 'none' | 'disabled' | 'not_alive' | 'alive_not_connected' | 'alive_no_device' | 'ok' | null;
    showFilterDialog: boolean;
    sortColumn: SortColumn | null;
    sortDirection: SortDirection;
    reverseProxy?: ReverseProxyItem[] | null;
    /** The resources each instance registered on its host, by instance (`mqtt.0`) */
    usedResources: Record<string, HostUsedResource[]>;
    /** The hosts that keep the registry (js-controller 8), e.g. `system.host.MSI` */
    usedResourcesHosts: string[];
}

// every tab should get their data itself from server
class Instances extends Component<InstancesProps, InstancesState> {
    static lastScrollPosition = 0;

    private readonly localStorage: Storage;

    private statePromise: Promise<Record<string, ioBroker.State>> | null = null;

    private states: Record<string, ioBroker.State>;

    /** Which adapters are really installed, per host - see `InstanceItem.adapterMissing` */
    private installedPerHost: InstalledAdaptersPerHost = {};

    private statesUpdateTimer: ReturnType<typeof setTimeout> | null = null;

    private typingTimer: ReturnType<typeof setTimeout> | null = null;

    private hostsTimer: ReturnType<typeof setTimeout> | null = null;

    private readonly wordCache: Record<string, string>;

    private readonly t: Translate;

    private readonly inputRef: React.RefObject<HTMLInputElement | null>;

    private readonly refTabContent: React.RefObject<HTMLDivElement | null>;

    private subscribed: boolean = false;

    private unmounted: boolean = false;

    private _cacheList: InstanceItem[] | null = null;

    private shouldUpdateAfterDialogClosed: boolean = false;

    private expanded = '';

    private closeCommands: Record<string, (() => void) | null> = {};

    constructor(props: InstancesProps) {
        super(props);

        this.localStorage = ((window as any)._localStorage as Storage) || window.localStorage;

        let expandedFolder = [];
        if (this.localStorage.getItem('Instances.expandedFolder')) {
            try {
                expandedFolder = JSON.parse(this.localStorage.getItem('Instances.expandedFolder') || '[]');
            } catch {
                // ignore
            }
        }

        const filterModeStr = this.localStorage.getItem('Instances.filterMode');
        const filterStatusStr = this.localStorage.getItem('Instances.filterStatus');

        this.state = {
            expertMode: this.props.expertMode,
            dialog: null,
            instances: null,
            dialogProp: null,
            playArrow: 0,
            onlyCurrentHost: false,
            viewMode: false,
            titleWidth: readInstanceTitleWidth(this.localStorage),
            viewCategory: false,
            hostInfo: null,
            processes: null,
            mem: null,
            percent: null,
            memFree: null,
            filterText: this.localStorage.getItem('instances.filter') || '',
            compact: false,
            maxCompactGroupNumber: 1,
            filterCompactGroup: 'All',
            // sentry: false,
            deleting: null,
            deleteCustomSupported: false,
            currentHost: this.props.currentHost,
            showFilterDialog: false,

            expandedFolder,

            // filter
            filterMode: filterModeStr
                ? filterModeStr === 'null'
                    ? null
                    : (filterModeStr as 'none' | 'daemon' | 'schedule' | 'once' | null)
                : null,
            filterStatus: filterStatusStr
                ? filterStatusStr === 'null'
                    ? null
                    : (filterStatusStr as
                          'none' | 'disabled' | 'not_alive' | 'alive_not_connected' | 'alive_no_device' | 'ok' | null)
                : null,
            sortColumn: (this.localStorage.getItem('Instances.sortColumn') as SortColumn) || null,
            sortDirection: (this.localStorage.getItem('Instances.sortDirection') as SortDirection) || 'asc',
            usedResources: {},
            usedResourcesHosts: [],
        };

        // this.columns = {
        //     instance: { onlyExpert: false },
        //     actions: { onlyExpert: false },
        //     title: { onlyExpert: false },
        //     schedule: { onlyExpert: false },
        //     restart: { onlyExpert: true },
        //     log: { onlyExpert: true },
        //     ramLimit: { onlyExpert: true },
        //     events: { onlyExpert: true },
        //     ram: { onlyExpert: false },
        // };

        this.states = {};
        this.statesUpdateTimer = null;
        this.wordCache = {};

        this.t = this.translate;
        this.inputRef = createRef();
        this.refTabContent = createRef();
    }

    translate = (word: string, ...args: (string | boolean | number | undefined)[]): string => {
        const used = args.filter((arg): arg is string | boolean | number => arg !== undefined);
        if (used.length) {
            return this.props.t(word, ...used);
        }

        if (!this.wordCache[word]) {
            this.wordCache[word] = this.props.t(word);
        }

        return this.wordCache[word];
    };

    async componentDidMount(): Promise<void> {
        this.props.instancesWorker.registerHandler(this.getInstances);
        await this.updateData();
        void this.subscribeUsedResources();
        const deleteCustomSupported = await this.props.socket.checkFeatureSupported('DEL_INSTANCE_CUSTOM');
        if (deleteCustomSupported) {
            this.setState({ deleteCustomSupported });
        }
    }

    /** Reads the reverse proxy configuration of this admin: the links of the instances are mapped with it */
    async readReverseProxy(): Promise<void> {
        try {
            const adminObj = await this.props.socket.getObject(`system.adapter.${this.props.adminInstance}`);
            const reverseProxy = adminObj?.native?.reverseProxy || [];
            await new Promise<void>(resolve => this.setState({ reverseProxy }, () => resolve()));
        } catch (e) {
            console.warn('Cannot read reverseProxy config for Instances page:', e);
        }
    }

    /**
     * Reads everything the list needs and shows it.
     *
     * Only the states and the reverse proxy configuration are waited for. The compact mode of the host
     * and the host information come later on their own: each of them is a message to the host, and the
     * list stood empty for seconds while they were read one after another.
     */
    async updateData(): Promise<void> {
        this.getParamsLocalAndPanel();
        void this.readCompactMode();
        void this.getHostsData();
        await Promise.all([this.getData(), this.readReverseProxy()]);
        await this.getInstances();
    }

    componentWillUnmount(): void {
        this.unmounted = true;
        this.subscribeStates(true);
        this.props.socket.unsubscribeState(USED_RESOURCES_PATTERN, this.onUsedResourcesChange);
        this.props.instancesWorker.unregisterHandler(this.getInstances);
    }

    /** The `usedResources` states of all hosts, as far as read or reported */
    private usedResourcesStates: Record<string, ioBroker.State | null | undefined> = {};

    /** Read the registered resources of all hosts */
    async readUsedResources(): Promise<void> {
        try {
            const states = await readUsedResourceStates(
                this.props.socket,
                this.props.hosts.map(host => host._id),
            );
            // what already arrived through the subscription is newer than the read
            this.usedResourcesStates = { ...states, ...this.usedResourcesStates };
            this.updateUsedResources();
        } catch (e) {
            console.warn(`Cannot read the used resources: ${e}`);
        }
    }

    /** Read the registered resources and follow their changes */
    async subscribeUsedResources(): Promise<void> {
        await this.readUsedResources();
        if (!this.unmounted) {
            await this.props.socket.subscribeState(USED_RESOURCES_PATTERN, this.onUsedResourcesChange);
        }
    }

    componentDidUpdate(prevProps: InstancesProps): void {
        // a host that only appears now brings its own registry states, and reading them by id
        // requires its name - the subscription alone would wait for the next change
        if (prevProps.hosts.map(host => host._id).join(',') !== this.props.hosts.map(host => host._id).join(',')) {
            void this.readUsedResources();
        }
    }

    onUsedResourcesChange = (id: string, state: ioBroker.State | null | undefined): void => {
        this.usedResourcesStates = { ...this.usedResourcesStates, [id]: state };
        this.updateUsedResources();
    };

    updateUsedResources(): void {
        if (this.unmounted) {
            return;
        }
        const usedResources: Record<string, HostUsedResource[]> = {};
        for (const resource of collectUsedResources(this.usedResourcesStates)) {
            usedResources[resource.instance] ||= [];
            usedResources[resource.instance].push(resource);
        }
        // a host keeps the registry as soon as one of its states exists, even an empty list
        const usedResourcesHosts = [
            ...new Set(
                Object.keys(this.usedResourcesStates)
                    .filter(id => this.usedResourcesStates[id])
                    .map(id => hostOfUsedResourcesId(id))
                    .filter((hostId): hostId is string => !!hostId),
            ),
        ];
        this._cacheList = null;
        this.setState({ usedResources, usedResourcesHosts });
    }

    getStates(update?: boolean): Promise<Record<string, ioBroker.State>> {
        if (update) {
            this.statePromise = null;
        }
        if (!(this.statePromise instanceof Promise)) {
            this.statePromise = this.props.socket.getForeignStates('system.adapter.*');
        }

        return this.statePromise;
    }

    static getDerivedStateFromProps(props: InstancesProps, state: InstancesState): Partial<InstancesState> | null {
        const location = Router.getLocation();

        const newState: Partial<InstancesState> = {
            dialog: location.dialog,
            dialogProp: location.id,
        };

        if (props.expertMode !== state.expertMode) {
            newState.expertMode = props.expertMode;
        }

        return newState;
    }

    getInstances = async (): Promise<void> => {
        const start = Date.now();
        let instances: ioBroker.InstanceObject[] = [];
        const instancesFromWorker = await this.props.instancesWorker.getObjects();

        if (!instancesFromWorker) {
            window.alert('Cannot read instances!');
            return;
        }

        instances = Object.values(instancesFromWorker);

        const hosts: Record<string, ioBroker.HostObject> = {};
        this.props.hosts.forEach(_host => (hosts[_host._id] = _host));

        const formatted: Record<string, InstanceEntry> = {};

        instances.sort((a, b) => {
            const pA = a._id.split('.');
            const pB = b._id.split('.');
            const numA = parseInt(pA[pA.length - 1], 10);
            const numB = parseInt(pB[pB.length - 1], 10);
            const nameA = pA[pA.length - 2];
            const nameB = pB[pB.length - 2];

            if (nameA === nameB) {
                return numA > numB ? 1 : numA < numB ? -1 : 0;
            }
            return nameA > nameB ? 1 : nameA < nameB ? -1 : 0;
        });

        let maxCompactGroupNumber = 1;
        const newState: Partial<InstancesState> = {};

        // Do not make here Object.keys, as we have got an invalid order in this case
        for (let i = 0; i < instances.length; i++) {
            const obj = instances[i];
            const common = obj.common || null;
            const instanceId = parseInt(obj._id.split('.').pop() || '', 10);

            if (
                common.compactGroup &&
                typeof common.compactGroup === 'number' &&
                maxCompactGroupNumber < common.compactGroup
            ) {
                maxCompactGroupNumber = common.compactGroup;
            }

            const instance: InstanceEntry = {
                id: obj._id.replace('system.adapter.', ''),
                obj,
                compact: !!common.compact,
                host: common.host,
                name: this.getName(obj),
                image: common.icon ? `adapter/${common.name}/${common.icon}` : 'img/no-image.svg',
                enabled: common.enabled,
                canStart: !common.onlyWWW,
                config: common.adminUI?.config !== 'none',
                jsonConfig: common.adminUI?.config === 'json',
                materialize: common.adminUI?.config === 'materialize',
                compactMode: common.runAsCompactMode || false,
                mode: common.mode || null,
                schedule: common.schedule === undefined || common.schedule === null ? null : common.schedule,
                loglevel: common.loglevel || 'info',
                adapter: common.name || '',
                version: common.version || '',
                // The adapter runs as a web-extension (inside a web instance) and therefore has no own process.
                // Only enabled instances count as "running as web-extension"; disabled ones stay grey.
                // A daemon that reports `info.extension = false` runs its own process besides the extension.
                stoppedWhenWebExtension: this.isOnlyWebExtension(obj) ? true : undefined,
                links: [],
            };

            const rawLinks: Record<string, string | ioBroker.LocalLink> | string =
                common.localLinks || common.localLink || '';
            let links: Record<string, string | InstanceLink> | null = null;
            if (rawLinks && typeof rawLinks === 'string') {
                links = { _default: rawLinks };
            } else if (rawLinks && typeof rawLinks === 'object') {
                links = rawLinks;
            }

            const names = links ? Object.keys(links) : [];

            names.forEach(linkName => {
                instance.links ||= [];
                let link: InstanceLink;
                const linkObject = links?.[linkName];
                if (typeof linkObject === 'string') {
                    link = { link: linkObject };
                } else {
                    link = linkObject as InstanceLink;
                }

                const urls =
                    replaceLink(link.link, common.name, instanceId, {
                        instances: instancesFromWorker,
                        hostname: this.props.hostname,
                        hosts,
                        adminInstance: this.props.adminInstance,
                    }) || [];

                let name: ioBroker.StringOrTranslated = link.name || linkName;
                if (name === '_default') {
                    name = names.length === 1 ? '' : this.t('default');
                } else if (typeof name === 'object') {
                    name = AdminUtils.getText(name, this.props.lang);
                } else {
                    name = this.t(name);
                }

                if (urls.length === 1) {
                    instance.links.push({
                        name,
                        link: urls[0].url,
                        port: urls[0].port,
                        color: link.color,
                    });
                } else if (urls.length > 1) {
                    urls.forEach(item => {
                        instance.links.push({
                            name,
                            link: item.url,
                            port: item.port,
                            color: link.color,
                        });
                    });
                }
            });

            // The admin was opened through the remote access of ioBroker Cloud/Pro: an address inside
            // the local network leads nowhere there. The reverse proxy settings describe a different
            // way into the installation and do not apply in that case.
            const remoteAccess = detectRemoteAccess(instancesFromWorker, window.location);
            if (instance.links?.length && remoteAccess) {
                instance.links.forEach(l => {
                    const remoteLink = applyRemoteAccessToLink(l.link, l.port, remoteAccess);
                    if (remoteLink === null) {
                        // keep the local address, it is shown but no longer offered as a target
                        l.unreachable = true;
                    } else {
                        l.link = remoteLink;
                    }
                });
            } else if (instance.links?.length && this.state.reverseProxy?.length) {
                const currentPath = window.location.pathname;
                const proxyConfig =
                    this.state.reverseProxy.find(p => {
                        if (!p.globalPath) {
                            return false;
                        }
                        const gp = p.globalPath.endsWith('/') ? p.globalPath : `${p.globalPath}/`;
                        return currentPath === gp || currentPath.startsWith(gp);
                    }) || null;
                if (proxyConfig) {
                    instance.links.forEach(l => {
                        l.link =
                            applyReverseProxyToLink(l.link, instance.id, instancesFromWorker, proxyConfig) || l.link;
                    });
                }
                // De-duplicate links after mapping (reverse proxy may collapse multiple original URLs)
                if (instance.links.length > 1) {
                    const seen = new Set<string>();
                    instance.links = instance.links.filter(l => {
                        if (!l.link) {
                            return false;
                        }
                        if (seen.has(l.link)) {
                            return false;
                        }
                        seen.add(l.link);
                        return true;
                    });
                }
            }

            formatted[obj._id] = instance;
        }

        console.log(`getInstances: ${Date.now() - start}`);

        if (this.state.deleting && !formatted[`system.adapter.${this.state.deleting}`]) {
            newState.deleting = null;
        }

        newState.maxCompactGroupNumber = maxCompactGroupNumber;
        newState.instances = formatted;

        this._cacheList = null;
        this.setState(newState as InstancesState);

        // only for the header: the list does not wait for it
        void this.readMemoryUsage(instances, maxCompactGroupNumber);
    };

    /**
     * Sums up the memory of the host and of all processes of the instances on the current host.
     *
     * The states that the read at the start did not bring (the host and the compact groups are not
     * `system.adapter.*`) are read in one go.
     */
    async readMemoryUsage(instances: ioBroker.InstanceObject[], maxCompactGroupNumber: number): Promise<void> {
        const processIds = [
            `${this.state.currentHost}.memRss`,
            ...instances
                .filter(
                    inst =>
                        inst?.common?.host === this.props.currentHostName &&
                        inst.common.enabled &&
                        inst.common.mode === 'daemon' &&
                        !InstanceGeneric.isCompact(inst),
                )
                .map(inst => `${inst._id}.memRss`),
        ];
        const compactGroupIds: string[] = [];
        for (let c = 1; c <= maxCompactGroupNumber; c++) {
            compactGroupIds.push(`${this.state.currentHost}.compactgroup${c}.memRss`);
        }

        const missing = [...processIds, ...compactGroupIds].filter(id => !this.states[id]);
        if (missing.length) {
            try {
                const states = await this.props.socket.getForeignStates(missing);
                for (const id of missing) {
                    if (states[id]) {
                        this.states[id] = states[id];
                    }
                }
            } catch (e) {
                console.warn(`Cannot read the memory usage: ${e as Error}`);
            }
            if (this.unmounted) {
                return;
            }
        }

        const memOf = (id: string): number => parseFloat(this.states[id]?.val as string) || 0;
        let mem = processIds.reduce((sum, id) => sum + memOf(id), 0);
        let processes = processIds.length;
        // a compact group counts only if it runs
        compactGroupIds
            .filter(id => this.states[id])
            .forEach(id => {
                mem += memOf(id);
                processes++;
            });

        this.setState({ processes, mem: Math.round(mem) });
    }

    /** Reads from the host whether it runs the adapters in compact mode */
    async readCompactMode(): Promise<void> {
        // the base settings come from the host: without `sendTo` the instances are shown without compact groups
        if (!hasPermission(this.props.socket, SEND_TO_HOST)) {
            return;
        }
        let compact = false;
        try {
            const baseSettings = await this.props.socket.readBaseSettings(this.state.currentHost);
            compact = !!baseSettings.config?.system?.compact;
        } catch (error) {
            window.alert(`Cannot read compact mode by host "${this.state.currentHost}": ${error}`);
        }
        if (!this.unmounted && compact !== this.state.compact) {
            this._cacheList = null;
            this.setState({ compact });
        }
    }

    getParamsLocalAndPanel(): void {
        let playArrow: 0 | 1 | 2 = 0;
        let filterCompactGroup: string | number = 'All';
        try {
            playArrow = JSON.parse(this.localStorage.getItem('Instances.playArrow') || '0') as 0 | 1 | 2;
            // back compatibility
            if (playArrow.toString() === 'true') {
                playArrow = 1;
            } else if (playArrow.toString() === 'false') {
                playArrow = 0;
            }
            filterCompactGroup = JSON.parse(this.localStorage.getItem('Instances.filterCompactGroup') || '"All"');
        } catch {
            // ignore
        }

        const onlyCurrentHost = this.localStorage.getItem('Instances.onlyCurrentHost') === 'true';
        const viewMode = this.localStorage.getItem('Instances.viewMode') === 'true';
        const viewCategory = this.localStorage.getItem('Instances.viewCategory') === 'true';

        if (!filterCompactGroup && filterCompactGroup !== 0) {
            filterCompactGroup = 'All';
        }

        this._cacheList = null;
        this.setState({
            filterCompactGroup,
            onlyCurrentHost,
            playArrow,
            viewMode,
            viewCategory,
        });
    }

    async getData(update?: boolean): Promise<void> {
        try {
            this.states = (await this.getStates()) || {};
        } catch (error) {
            console.log(error);
        }

        // Deliberately not awaited: a host reads its `node_modules` to answer this and can take seconds
        // for it, and nobody should look at an empty instance list meanwhile. The marks appear as soon
        // as the answers are there
        void this.readInstalledPerHost(update);

        if (!this.states) {
            return;
        }

        if (!this.subscribed) {
            this.subscribed = true;
            this.subscribeStates();
        }
    }

    /**
     * Reads which adapters are really installed on which host and shows the instances anew.
     *
     * It renders in any case, also because the reload button of the toolbar has nothing else behind
     * it: at the start `getInstances` follows, but a reload only read into the fields of the class
     * and the list kept showing what was read before.
     */
    async readInstalledPerHost(update?: boolean): Promise<void> {
        let installedPerHost: InstalledAdaptersPerHost = {};
        try {
            installedPerHost = await getInstalledAdaptersPerHost(this.props.socket, this.props.hosts, { update });
        } catch (e) {
            console.warn(`Cannot read the installed adapters: ${e as Error}`);
        }

        if (this.unmounted) {
            return;
        }

        this.installedPerHost = installedPerHost;
        this._cacheList = null;
        this.forceUpdate();
    }

    onStateChange = (id: string, state: ioBroker.State | null | undefined): void => {
        const oldState = this.states[id];
        this.states[id] = state as ioBroker.State;
        if (
            (!oldState && state) ||
            (oldState && !state) ||
            (oldState && state && oldState.val !== state.val) ||
            // every update of `alive` lets the status indicator pulse, also if the value stays `true`
            (oldState && state && oldState.ts !== state.ts && id.endsWith('.alive'))
        ) {
            if (this.state.dialog === 'config' && this.state.dialogProp) {
                if (this.statesUpdateTimer) {
                    clearTimeout(this.statesUpdateTimer);
                    this.statesUpdateTimer = null;
                }
                this.shouldUpdateAfterDialogClosed = true;
            } else if (!this.statesUpdateTimer) {
                this.statesUpdateTimer = setTimeout(() => {
                    this.statesUpdateTimer = null;
                    this._cacheList = null;
                    this.forceUpdate();
                }, 1000);
            }
        }
    };

    subscribeStates(isUnsubscribe?: boolean): void {
        const func = isUnsubscribe ? this.props.socket.unsubscribeState : this.props.socket.subscribeState;
        // func('system.adapter.*', this.onStateChange);
        func.call(this.props.socket, 'system.adapter.*.alive', this.onStateChange);
        func.call(this.props.socket, 'system.adapter.*.connected', this.onStateChange);
        func.call(this.props.socket, 'system.adapter.*.inputCount', this.onStateChange);
        func.call(this.props.socket, 'system.adapter.*.memRss', this.onStateChange);
        func.call(this.props.socket, 'system.adapter.*.outputCount', this.onStateChange);
        func.call(this.props.socket, 'system.adapter.*.logLevel', this.onStateChange);
        func.call(this.props.socket, 'system.adapter.*.objectsWarnLimit', this.onStateChange);
        func.call(this.props.socket, 'system.adapter.*.plugins.sentry.enabled', this.onStateChange);
        // func('system.host.*', this.onStateChange);
        func.call(this.props.socket, 'system.host.*.diskFree', this.onStateChange);
        func.call(this.props.socket, 'system.host.*.diskSize', this.onStateChange);
        func.call(this.props.socket, 'system.host.*.diskWarning', this.onStateChange);
        func.call(this.props.socket, 'system.host.*.freemem', this.onStateChange);
        func.call(this.props.socket, '*.info.connection', this.onStateChange);
        func.call(this.props.socket, '*.info.extension', this.onStateChange);
    }

    // An enabled daemon with `common.webExtension` + `native.webInstance` runs only as web-extension
    // (inside a web instance) and has no own process, unless it reports `info.extension = false`.
    isOnlyWebExtension(obj: ioBroker.InstanceObject): boolean {
        if (
            obj?.common?.mode !== 'daemon' ||
            !obj.common.enabled ||
            !obj.common.webExtension ||
            !obj.native?.webInstance
        ) {
            return false;
        }
        return this.states[`${obj._id.replace('system.adapter.', '')}.info.extension`]?.val !== false;
    }

    // returns:
    // grey   - daemon / disabled
    // green  - daemon / run, connected, alive
    // blue   - schedule
    // orangeDevice - daemon / run, connected to controller, not connected to device
    // orange - daemon / run,not connected
    // red    - daemon / not run, not connected
    getInstanceStatus = (obj: ioBroker.InstanceObject): InstanceStatusType => {
        const common = obj ? obj.common : null;
        const mode = common?.mode || '';
        let status: InstanceStatusType = mode === 'daemon' ? 'green' : 'blue';

        if (common?.enabled && (!common.webExtension || !obj.native.webInstance || mode === 'daemon')) {
            const alive = this.states[`${obj._id}.alive`];
            const connected = this.states[`${obj._id}.connected`];
            const connection = this.states[`${obj._id.replace('system.adapter.', '')}.info.connection`];
            // The adapter runs as a web-extension inside a web instance => it has no own process, treat it as running
            if (this.isOnlyWebExtension(obj)) {
                return 'green';
            }

            if (!connected?.val || !alive?.val) {
                status = mode === 'daemon' ? 'red' : 'orangeDevice';
            }
            if (connection && !connection?.val && status !== 'red') {
                status = 'orange';
            }
        } else {
            status = mode === 'daemon' ? 'grey' : 'blue';
        }

        return status;
    };

    getName(obj: ioBroker.InstanceObject): string {
        if (!obj?.common) {
            return '';
        }
        if (obj.common.titleLang) {
            return AdminUtils.getText(obj.common.titleLang, this.props.lang);
        }

        return AdminUtils.getText(obj.common.title, this.props.lang);
    }

    getMemoryUsage(id: string): number {
        const memState = this.states[`${id}.memRss`];
        return memState ? parseFloat(memState.val as string) || 0 : 0;
    }

    getInputOutput(id: string): { stateInput: number; stateOutput: number } {
        const stateInput = this.states[`${id}.inputCount`];
        const stateOutput = this.states[`${id}.outputCount`];
        return {
            stateInput: stateInput?.val ? (stateInput.val as number) : 0,
            stateOutput: stateOutput?.val ? (stateOutput.val as number) : 0,
        };
    }

    isAlive(id: string): boolean {
        const state = this.states[`${id}.alive`];
        return !!state?.val;
    }

    isConnectedToHost(id: string): boolean {
        const state = this.states[`${id}.connected`];
        return !!state?.val && this.isAlive(id);
    }

    getConnected(id: string): boolean | string | null {
        const instance = this.state.instances?.[id];
        const connState = instance && this.states[`${instance.id}.info.connection`];
        return connState ? this.isAlive(id) && (connState.val as string | boolean) : null;
    }

    static getStatusFilter(value: string): InstanceStatusType {
        switch (value) {
            case 'not_alive':
                return 'red';

            case 'alive_no_device':
                return 'orangeDevice';

            case 'alive_not_connected':
                return 'orange';

            case 'ok':
                return 'green';

            case 'disabled':
            default:
                return 'grey';
        }
    }

    static getLogLevelIcon(level: InstanceLogLevel): JSX.Element | null {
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
        if (level === 'off') {
            return <LogOffIcon />;
        }
        return null;
    }

    onDeleteInstance = (instance: InstanceEntry, deleteCustom: boolean, deleteAdapter?: boolean): void => {
        const adapter = instance.id.split('.')[0];
        const host = this.props.currentHost;

        this.setState({ deleting: instance.id }, () =>
            this.props.executeCommand(
                `del ${deleteAdapter ? adapter : instance.id}${deleteCustom ? ' --custom' : ''}${this.props.expertMode ? ' --debug' : ''}`,
                host,
                exitCode => {
                    if (!deleteAdapter || exitCode) {
                        return;
                    }
                    // then on the other hosts which hold the package but no longer need it
                    deleteAdapterWhereNotNeeded({
                        socket: this.props.socket,
                        adapter,
                        exceptHost: host,
                        executeCommand: this.props.executeCommand,
                        debug: this.props.expertMode,
                    }).catch(e => console.warn(`Cannot delete "${adapter}" on the other hosts: ${e as Error}`));
                },
            ),
        );
    };

    isSentry(instanceId: string): boolean {
        return !!this.states[`${instanceId}.plugins.sentry.enabled`]?.val;
    }

    private buildItems(focus?: string): InstanceItem[] {
        const stateInstances = this.state.instances || {};
        const ids = focus ? [`system.adapter.${focus}`].filter(id => stateInstances[id]) : Object.keys(stateInstances);
        return ids.map(id => {
            const instance = stateInstances[id];
            const running = InstanceGeneric.isRunning(instance.obj);
            const compactGroup = InstanceGeneric.isCompactGroup(instance.obj);
            const compact = InstanceGeneric.isCompact(instance.obj);
            // `common.compact` comes from the io-package of the adapter, the instance carries it like the adapter object
            const supportCompact = instance.compact || false;
            const checkCompact = supportCompact && this.state.compact;
            const alive = this.isAlive(id);
            const connectedToHost = this.isConnectedToHost(id);
            const connected: string | boolean | null = this.getConnected(id);
            const name = this.getName(instance.obj);
            const logLevel = (this.states[`${id}.logLevel`]?.val as InstanceLogLevel) || instance.loglevel;
            const logLevelObject = instance.loglevel;
            const tier = instance?.obj?.common?.tier || 3;
            const loglevelIcon = Instances.getLogLevelIcon(logLevel);
            const inputOutput = this.getInputOutput(id);
            const modeSchedule = InstanceGeneric.isModeSchedule(instance.obj);
            const memoryLimitMB = InstanceGeneric.getMemoryLimitMB(instance.obj);
            const objectsWarnLimitVal = this.states[`${id}.objectsWarnLimit`]?.val;
            const objectsWarnLimit = typeof objectsWarnLimitVal === 'number' ? objectsWarnLimitVal : null;
            // Case-insensitively, as js-controller compares it: `platform` is hand-written in every
            // io-package.json and already carries the wrong case in the wild.
            const isPython = instance.obj.common.platform?.toLowerCase() === 'python';

            const checkSentry = InstanceGeneric.getSentrySettings(instance.obj); // is it possible to enable/disable sentry for this adapter
            const currentSentry = this.isSentry(id);

            // the port the instance registered on its host says what it really listens on; the
            // configuration only what it was told to
            const usedResources = this.state.usedResources[instance.id] || [];
            const declareUsedResources = getDeclareUsedResources(instance.obj);
            const registeredPort = usedResources.find(r => r.type === 'tcpPort' || r.type === 'udpPort')?.data.port;
            // An adapter that declares to occupy nothing has a native.port that it does not listen on. One that
            // reports its resources itself listens on nothing it did not register, as long as its host keeps the
            // registry: e.g. sonoff with an external broker keeps the port of its own broker in native.port.
            const configuredPortCounts =
                declareUsedResources === undefined ||
                (declareUsedResources === true &&
                    !this.state.usedResourcesHosts.includes(`system.host.${instance.host}`));
            const rawPort = registeredPort ?? (configuredPortCounts ? instance.obj.native?.port : undefined);
            const port: number | null =
                rawPort === undefined || rawPort === null || rawPort === ''
                    ? null
                    : parseInt(String(rawPort), 10) || null;

            const item: InstanceItem = {
                id,
                running,
                host: instance.host,
                adapterMissing: isAdapterMissing(instance.obj, this.installedPerHost),
                nameId: instance.id,
                compactGroup,
                checkCompact,
                mode: instance.mode,
                sentry: currentSentry,
                category: instance.obj.common.type || 'other',
                status: this.getInstanceStatus(instance.obj),
                alive,
                aliveTs: this.states[`${id}.alive`]?.ts || 0,
                compact,
                supportCompact,
                connectedToHost,
                connected,
                name,
                logLevel,
                logLevelObject,
                tier,
                loglevelIcon,
                inputOutput,
                memRss: (this.states[`${id}.memRss`]?.val as number) || 0,
                modeSchedule,
                checkSentry,
                memoryLimitMB,
                objectsWarnLimit,
                isPython,
                port,
                usedResources,
                declareUsedResources,
                // `info.extension` can change at any time, so evaluate it with the current states
                stoppedWhenWebExtension: this.isOnlyWebExtension(instance.obj) ? true : undefined,
                allowInstanceSettings: this.props.repository[instance.adapter]
                    ? this.props.repository[instance.adapter].allowInstanceSettings
                    : true,
                allowInstanceDelete: this.props.repository[instance.adapter]
                    ? this.props.repository[instance.adapter].allowInstanceDelete
                    : true,
                allowInstanceLink: this.props.repository[instance.adapter]
                    ? this.props.repository[instance.adapter].allowInstanceLink
                    : true,
            };

            return item;
        });
    }

    cacheInstances(): InstanceItem[] {
        const currentHostNoPrefix = this.state.currentHost.replace(/^system.host./, '');
        this._cacheList = this.buildItems();

        if (this.state.playArrow) {
            this._cacheList = (this._cacheList || []).filter(({ running }) =>
                this.state.playArrow === 1 ? running : !running,
            );
        }

        if (this.state.onlyCurrentHost) {
            this._cacheList = (this._cacheList || []).filter(({ host }) => host === currentHostNoPrefix);
        }

        if (this.state.filterText) {
            const filterText = this.state.filterText.toLowerCase();
            this._cacheList = (this._cacheList || []).filter(
                ({ name, nameId }) =>
                    name.toLowerCase().includes(filterText) || nameId.toLowerCase().includes(filterText),
            );
        }

        if (
            this.props.expertMode &&
            (this.state.filterCompactGroup || this.state.filterCompactGroup === 0) &&
            this.state.compact
        ) {
            this._cacheList = (this._cacheList || []).filter(
                ({ compactGroup }) =>
                    compactGroup === this.state.filterCompactGroup ||
                    this.state.filterCompactGroup === 'All' ||
                    (this.state.filterCompactGroup === 'default' && (compactGroup === null || compactGroup === 1)) ||
                    (this.state.filterCompactGroup === 'controller' && compactGroup === '0'),
            );
        }
        if (this.state.filterMode) {
            this._cacheList = (this._cacheList || []).filter(item => item.mode === this.state.filterMode);
        }
        if (this.state.filterStatus) {
            const status = Instances.getStatusFilter(this.state.filterStatus);
            this._cacheList = (this._cacheList || []).filter(item => status === item.status);
        }

        // Apply sorting
        if (this.state.sortColumn) {
            this._cacheList = (this._cacheList || []).sort((a, b) => {
                let comparison = 0;

                switch (this.state.sortColumn) {
                    case 'name': {
                        comparison = a.name.localeCompare(b.name);
                        break;
                    }
                    case 'id': {
                        comparison = a.nameId.localeCompare(b.nameId);
                        break;
                    }
                    case 'status': {
                        // Define status order: green > orange > red > grey
                        const statusOrder = { green: 4, orange: 3, orangeDevice: 2, red: 1, grey: 0, blue: 0 };
                        comparison = (statusOrder[a.status] || 0) - (statusOrder[b.status] || 0);
                        break;
                    }
                    case 'memory': {
                        if (!a.running || !b.running) {
                            comparison = a.running === b.running ? 0 : a.running ? 1 : -1;
                        } else {
                            const memA = this.getMemoryUsage(a.id);
                            const memB = this.getMemoryUsage(b.id);
                            comparison = memA - memB;
                        }
                        break;
                    }
                    case 'host': {
                        comparison = a.host.localeCompare(b.host);
                        break;
                    }
                    case 'loglevel': {
                        const logOrder = { off: 5, error: 4, warn: 3, info: 2, debug: 1, silly: 0 };
                        comparison = (logOrder[a.logLevel] || 0) - (logOrder[b.logLevel] || 0);
                        break;
                    }
                    case 'port': {
                        // Instances without a port go to the end (ascending)
                        if (a.port === null || b.port === null) {
                            comparison = a.port === b.port ? 0 : a.port === null ? 1 : -1;
                        } else {
                            comparison = a.port - b.port;
                        }
                        break;
                    }
                    default: {
                        comparison = 0;
                    }
                }

                return this.state.sortDirection === 'desc' ? -comparison : comparison;
            });
        }

        return this._cacheList || [];
    }

    clearAllFilters(): void {
        const state: Partial<InstancesState> = {
            playArrow: 0,
            onlyCurrentHost: false,
            filterCompactGroup: 'All',
            filterMode: null,
            filterStatus: null,
            filterText: '',
            sortColumn: null,
            sortDirection: 'asc',
        };

        this.localStorage.removeItem('instances.filter');
        this.localStorage.removeItem('Instances.playArrow');
        this.localStorage.removeItem('Instances.onlyCurrentHost');
        this.localStorage.removeItem('Instances.filterCompactGroup');
        this.localStorage.removeItem('Instances.filterMode');
        this.localStorage.removeItem('Instances.filterStatus');
        this.localStorage.removeItem('Instances.sortColumn');
        this.localStorage.removeItem('Instances.sortDirection');

        this._cacheList = null;
        this.setState(state as InstancesState, () => {
            if (this.inputRef.current) {
                this.inputRef.current.value = '';
            }
            this.cacheInstances();
        });
    }

    onMaxCompactGroupNumber = (maxCompactGroupNumber: number): void => this.setState({ maxCompactGroupNumber });

    onRegisterClose = (panel: string, closeCommand: (() => void) | null): void => {
        this.closeCommands[panel] = closeCommand;
    };

    saveScrollPosition = (): void => {
        Instances.lastScrollPosition = (this.refTabContent.current?.parentNode as HTMLDivElement)?.scrollTop;
    };

    getPanels(focus?: string): JSX.Element[] | JSX.Element {
        // A direct link must work even when the instance is hidden by the user's saved filters.
        const items = focus ? this.buildItems(focus) : this._cacheList || this.cacheInstances();

        // If at least one shown instance has a port or registered a resource, the resources column is
        // displayed and all rows (even the empty ones) must reserve a placeholder to keep the columns aligned
        const hasAnyResource = items.some(item => item.port !== null || !!item.usedResources.length);

        const context = {
            adminInstance: this.props.adminInstance,
            onDeleteInstance: this.onDeleteInstance,
            expertMode: this.props.expertMode,
            hosts: this.props.hosts,
            socket: this.props.socket,
            repositoryWorker: this.props.repositoryWorker,
            t: this.t,
            lang: this.props.lang,
            themeType: this.props.themeType,
            setMaxCompactGroupNumber: this.onMaxCompactGroupNumber,
            maxCompactGroupNumber: this.state.maxCompactGroupNumber,
            deleteCustomSupported: this.state.deleteCustomSupported,
            states: this.states,
            onToggleExpanded: this.onToggleExpanded,
            getInstanceStatus: this.getInstanceStatus,
            theme: this.props.theme,
            onRegisterClose: this.onRegisterClose,
            hasAnyResource,
            // start, stop, settings and every edit write the instance object; deleting runs `iobroker del` on the host
            lockedChange: lockedText(this.props.socket, [OBJECT_WRITE], this.t),
            lockedDelete: lockedText(this.props.socket, [EXECUTE], this.t),
        };

        // Only one visible handle enters the tab order, including when categories are collapsed.
        const titleResizeIndex = items.findIndex(
            item => !!focus || !this.state.viewCategory || this.state.expandedFolder.includes(item.category),
        );
        const list = items.map((item, idx) => {
            const id = item.id;
            const instance = (this.state.instances || {})[id];

            if (this.state.viewMode) {
                return {
                    category: item.category,
                    render: (
                        <InstanceCard
                            saveScrollPosition={this.saveScrollPosition}
                            deleting={this.state.deleting === instance.id}
                            id={id}
                            idx={idx}
                            instance={instance}
                            key={instance.id}
                            item={item}
                            context={context}
                        />
                    ),
                };
            }
            return {
                category: item.category,
                render: (
                    <InstanceRow
                        titleWidth={this.state.titleWidth}
                        titleResizeTabIndex={idx === titleResizeIndex ? 0 : -1}
                        onTitleWidthChange={this.onTitleWidthChange}
                        saveScrollPosition={this.saveScrollPosition}
                        deleting={this.state.deleting === instance.id}
                        id={id}
                        idx={idx}
                        instance={instance}
                        key={instance.id}
                        item={item}
                        context={context}
                    />
                ),
            };
        });

        if (focus) {
            return list[0]?.render || <Box sx={{ p: 2 }}>{this.t('No data')}</Box>;
        }

        if (!list.length) {
            return (
                <div
                    title={this.t('Click to clear all filters')}
                    onClick={() => this.clearAllFilters()}
                    style={{
                        margin: 20,
                        fontSize: 26,
                        textAlign: 'center',
                        cursor: 'pointer',
                    }}
                >
                    {this.t('all items are filtered out')}
                </div>
            );
        }

        if (!this.state.viewMode && this.state.viewCategory) {
            const categoryArray: string[] = [];

            list.forEach(({ category }) => !categoryArray.includes(category) && categoryArray.push(category));

            categoryArray.sort((a, b) => {
                if (a === 'general' && b !== 'general') {
                    return -1;
                }
                if (a !== 'general' && b === 'general') {
                    return 1;
                }
                if (a > b) {
                    return 1;
                }
                if (a < b) {
                    return -1;
                }
                return 0;
            });

            return categoryArray.map(name => (
                <InstanceCategory
                    key={name}
                    name={name}
                    expanded={this.state.expandedFolder.includes(name)}
                    onExpand={expanded => {
                        const expandedFolder = [...this.state.expandedFolder];
                        const pos = expandedFolder.indexOf(name);
                        if (expanded) {
                            if (pos === -1) {
                                expandedFolder.push(name);
                                expandedFolder.sort();
                            }
                        } else if (pos !== -1) {
                            expandedFolder.splice(pos, 1);
                        }
                        this.localStorage.setItem('Instances.expandedFolder', JSON.stringify(expandedFolder));
                        this.setState({ expandedFolder });
                    }}
                >
                    {list.filter(({ category }) => category === name).map(({ render }) => render)}
                </InstanceCategory>
            ));
        }

        return list.map(({ render }) => render);
    }

    onToggleExpanded = (panel: string, expanded: boolean): void => {
        const closeCommand = this.closeCommands[this.expanded];
        if (this.expanded !== panel && expanded && closeCommand) {
            closeCommand();
        }
        this.expanded = expanded ? panel : '';
    };

    async getHostsData(): Promise<void> {
        void this.props.socket
            .getHostInfo(this.state.currentHost, false, 10000)
            .catch(error => {
                if (!error.toString().includes('May not read')) {
                    window.alert(`Cannot read host information: ${error}`);
                }
                return {} as HostInfo;
            })
            .then(hostInfo => {
                this._cacheList = null;
                this.setState({ hostInfo });
            });

        let memState;
        let memAvailable: ioBroker.State | null | undefined;
        let freemem: ioBroker.State | null | undefined;
        let object: ioBroker.Object | null | undefined;
        try {
            [memAvailable, freemem, object] = await Promise.all([
                this.props.socket.getState(`${this.state.currentHost}.memAvailable`),
                this.props.socket.getState(`${this.state.currentHost}.freemem`),
                this.props.socket.getObject(`${this.state.currentHost}`),
            ]);
        } catch (e) {
            console.warn(`Cannot read the memory of "${this.state.currentHost}": ${e as Error}`);
            return;
        }
        if (this.unmounted) {
            return;
        }

        if (memAvailable) {
            memState = memAvailable;
        } else if (freemem) {
            memState = freemem;
        }

        if (memState) {
            const totalmem = (object?.native.hardware.totalmem || 0) / (1024 * 1024);
            const percent = Math.round(((memState.val as number) / totalmem) * 100);
            this._cacheList = null;
            this.setState({
                percent,
                memFree: memState.val as number,
            });
        }
    }

    /** Render a small bar with the used percent written on it and the exact numbers in the tooltip */
    static renderUsageBar(icon: JSX.Element, usedPercent: number, tooltip: JSX.Element): JSX.Element {
        const used = Math.min(100, Math.max(0, usedPercent));
        const color = used >= 90 ? 'error' : used >= 75 ? 'warning' : 'success';

        return (
            <Tooltip
                title={tooltip}
                slotProps={{ popper: { sx: styles.tooltip } }}
            >
                <Box sx={styles.usage}>
                    {icon}
                    <Box sx={styles.usageBar}>
                        <Box
                            sx={theme => ({
                                ...styles.usageBarFill,
                                width: `${used}%`,
                                backgroundColor: alpha(theme.palette[color].main, 0.6),
                            })}
                        />
                        <Box
                            component="span"
                            sx={styles.usageBarText}
                        >
                            {used}%
                        </Box>
                    </Box>
                </Box>
            </Tooltip>
        );
    }

    changeStartedStopped = (): void => {
        this._cacheList = null;
        this.setState(state => {
            const playArrow = !state.playArrow ? 1 : state.playArrow === 1 ? 2 : 0;
            this.localStorage.setItem('Instances.playArrow', JSON.stringify(playArrow));
            return { playArrow };
        });
    };

    changeCompactGroup(filterCompactGroup: string | number): void {
        this._cacheList = null;
        this.localStorage.setItem('Instances.filterCompactGroup', JSON.stringify(filterCompactGroup));
        this.setState({ filterCompactGroup });
    }

    handleFilterChange(event: React.ChangeEvent<HTMLInputElement>): void {
        if (this.typingTimer) {
            clearTimeout(this.typingTimer);
        }

        this.typingTimer = setTimeout(
            value => {
                this.typingTimer = null;
                this._cacheList = null;
                this.setState({ filterText: value });
                this.localStorage.setItem('instances.filter', value);
            },
            300,
            event.target.value,
        );
    }

    renderFilterDialog(): JSX.Element | null {
        if (!this.state.showFilterDialog) {
            return null;
        }

        return (
            <InstanceFilterDialog
                filterMode={this.state.filterMode}
                filterStatus={this.state.filterStatus}
                sortColumn={this.state.sortColumn}
                sortDirection={this.state.sortDirection}
                expertMode={this.props.expertMode}
                onClose={newState => {
                    if (newState) {
                        this._cacheList = null;
                        this.localStorage.setItem('Instances.filterMode', newState.filterMode || '');
                        this.localStorage.setItem('Instances.filterStatus', newState.filterStatus || '');

                        // Handle sorting state
                        if (newState.sortColumn) {
                            this.localStorage.setItem('Instances.sortColumn', newState.sortColumn);
                            this.localStorage.setItem('Instances.sortDirection', newState.sortDirection);
                        } else {
                            this.localStorage.removeItem('Instances.sortColumn');
                            this.localStorage.removeItem('Instances.sortDirection');
                        }

                        this.setState({
                            filterMode: newState.filterMode,
                            filterStatus: newState.filterStatus,
                            sortColumn: newState.sortColumn,
                            sortDirection: newState.sortDirection,
                        });
                    }
                    this.setState({ showFilterDialog: false });
                }}
            />
        );
    }

    private onTitleWidthChange = (width: number): void => {
        const titleWidth = clampInstanceTitleWidth(width);
        this.setState({ titleWidth });
        saveInstanceTitleWidth(this.localStorage, titleWidth);
    };

    render(): JSX.Element {
        if (!this.state.instances) {
            return <LinearProgress />;
        }

        if (this.props.currentHost !== this.state.currentHost) {
            this.hostsTimer =
                this.hostsTimer ||
                setTimeout(() => {
                    this.hostsTimer = null;
                    this.setState(
                        {
                            currentHost: this.props.currentHost,
                        },
                        () => this.updateData(),
                    );
                }, 200);
        }

        if (this.state.dialog === 'config' && this.state.dialogProp) {
            const instance = this.state.instances[this.state.dialogProp] || null;
            if (instance) {
                return (
                    <Paper style={styles.paper}>
                        {this.renderFilterDialog()}
                        <Config
                            expertMode={this.props.expertMode}
                            adapter={instance.id.split('.')[0]}
                            adminInstance={this.props.adminInstance}
                            style={styles.iframe}
                            configStored={this.props.configStored}
                            dateFormat={this.props.dateFormat}
                            icon={instance.image}
                            instance={parseInt(instance.id.split('.')[1])}
                            isFloatComma={this.props.isFloatComma}
                            jsonConfig={instance.jsonConfig}
                            lang={this.props.lang}
                            materialize={instance.materialize}
                            socket={this.props.socket}
                            t={this.t}
                            theme={this.props.theme}
                            themeName={this.props.themeName}
                            themeType={this.props.themeType}
                            width={this.props.width}
                            version={instance.version}
                            repositoryWorker={this.props.repositoryWorker}
                            onRegisterIframeRef={(ref: HTMLIFrameElement) => this.props.onRegisterIframeRef(ref)}
                            onUnregisterIframeRef={(ref: HTMLIFrameElement) => this.props.onUnregisterIframeRef(ref)}
                            handleNavigation={this.props.handleNavigation}
                        />
                    </Paper>
                );
            }
        } else if (Instances.lastScrollPosition) {
            setTimeout(
                (scrollPos: number): void => {
                    if (this.refTabContent.current?.parentNode) {
                        (this.refTabContent.current?.parentNode as HTMLDivElement).scrollTop = scrollPos;
                    }
                },
                200,
                Instances.lastScrollPosition,
            );
            Instances.lastScrollPosition = 0;
        }

        if (this.shouldUpdateAfterDialogClosed) {
            this.shouldUpdateAfterDialogClosed = false;
            if (!this.statesUpdateTimer) {
                if (!this.statesUpdateTimer) {
                    this.statesUpdateTimer = setTimeout(() => {
                        this.statesUpdateTimer = null;
                        this.forceUpdate();
                    }, 300);
                }
            }
        }

        if (this.state.dialog === 'instance' && this.state.dialogProp) {
            return (
                <TabContainer>
                    <TabHeader>
                        {this.props.menuButtonSpace ? <Box sx={{ width: 40, flexShrink: 0 }} /> : null}
                        <Button onClick={() => this.props.handleNavigation('tab-instances')}>
                            {this.t('Back')} · {this.t('Instances')}
                        </Button>
                    </TabHeader>
                    <TabContent overflow="auto">
                        <div style={this.state.viewMode ? styles.cards : undefined}>
                            {this.getPanels(this.state.dialogProp)}
                        </div>
                    </TabContent>
                </TabContainer>
            );
        }

        let hostInfo: JSX.Element | null = null;
        if (this.state.hostInfo) {
            const diskFree = this.state.hostInfo['Disk free'];
            const diskSize = this.state.hostInfo['Disk size'];
            const diskFreePercent = diskFree && diskSize ? Math.round(diskFree / (diskSize / 100)) : null;
            const memTotal =
                this.state.percent && this.state.memFree !== null
                    ? Math.round((this.state.memFree * 100) / this.state.percent)
                    : null;

            hostInfo = (
                <Box sx={styles.hostInfo}>
                    {diskFreePercent !== null
                        ? Instances.renderUsageBar(
                              <StorageIcon sx={styles.usageIcon} />,
                              100 - diskFreePercent,
                              <>
                                  <div>
                                      {this.t('Disk free')}: {diskFreePercent}% = {AdminUtils.formatBytes(diskFree)}
                                  </div>
                                  <div>
                                      {this.t('Disk size')}: {AdminUtils.formatBytes(diskSize)}
                                  </div>
                              </>,
                          )
                        : null}
                    {this.state.percent !== null
                        ? Instances.renderUsageBar(
                              <MemoryIcon sx={styles.usageIcon} />,
                              100 - this.state.percent,
                              <>
                                  <div>
                                      {this.t('Total RAM usage')}: {this.state.mem} Mb
                                  </div>
                                  <div>
                                      {this.t('Free')}: {this.state.percent}% = {this.state.memFree} Mb
                                  </div>
                                  {memTotal ? (
                                      <div>
                                          {this.t('RAM')}: {memTotal} Mb
                                      </div>
                                  ) : null}
                              </>,
                          )
                        : null}
                    <span>
                        [{this.t('Host')}: {this.props.currentHostName} - {this.state.processes}{' '}
                        {this.state.processes === 1 ? this.t('process') : this.t('processes')}]
                    </span>
                </Box>
            );
        }

        return (
            <TabContainer>
                {this.renderFilterDialog()}
                <TabHeader>
                    {this.props.menuButtonSpace ? <Box sx={{ width: 40, flexShrink: 0 }} /> : null}
                    <Tooltip
                        title={this.t('Show / hide List')}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <IconButton
                            size="large"
                            onClick={() => {
                                this.setState({ viewMode: !this.state.viewMode });
                                this.localStorage.setItem('Instances.viewMode', this.state.viewMode ? 'false' : 'true');
                            }}
                        >
                            {this.state.viewMode ? <ViewModuleIcon /> : <ViewListIcon />}
                        </IconButton>
                    </Tooltip>

                    {!this.state.viewMode && (
                        <Tooltip
                            title={this.t('Category')}
                            slotProps={{ popper: { sx: styles.tooltip } }}
                        >
                            <IconButton
                                size="large"
                                onClick={() => {
                                    this.setState({ viewCategory: !this.state.viewCategory });
                                    this.localStorage.setItem(
                                        'Instances.viewCategory',
                                        this.state.viewCategory ? 'false' : 'true',
                                    );
                                }}
                            >
                                <ListIcon color={this.state.viewCategory ? 'primary' : 'inherit'} />
                            </IconButton>
                        </Tooltip>
                    )}

                    {!this.state.viewMode && this.state.viewCategory && (
                        <>
                            <Tooltip
                                title={this.t('expand all')}
                                slotProps={{ popper: { sx: styles.tooltip } }}
                            >
                                <IconButton
                                    size="large"
                                    onClick={() => {
                                        // all folders
                                        const expandedFolder: string[] = [];
                                        (this._cacheList || []).forEach(
                                            ({ category }) =>
                                                !expandedFolder.includes(category) && expandedFolder.push(category),
                                        );
                                        expandedFolder.sort();
                                        this.localStorage.setItem(
                                            'Instances.expandedFolder',
                                            JSON.stringify(expandedFolder),
                                        );
                                        this.setState({ expandedFolder });
                                    }}
                                >
                                    <FolderOpenIcon />
                                </IconButton>
                            </Tooltip>
                            <Tooltip
                                title={this.t('collapse all')}
                                slotProps={{ popper: { sx: styles.tooltip } }}
                            >
                                <IconButton
                                    size="large"
                                    onClick={() => {
                                        this.localStorage.removeItem('Instances.expandedFolder');
                                        this.setState({ expandedFolder: [] });
                                    }}
                                >
                                    <FolderIcon />
                                </IconButton>
                            </Tooltip>
                        </>
                    )}
                    <Tooltip
                        title={this.t('Reload')}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <IconButton
                            size="large"
                            onClick={() => {
                                this.setState({ reloading: true });
                                void this.getData(true).finally(() => this.setState({ reloading: false }));
                            }}
                        >
                            <IconRefresh loading={!!this.state.reloading} />
                        </IconButton>
                    </Tooltip>
                    {this.props.hosts.length > 1 ? (
                        <Tooltip
                            title={this.t('Show instances only for current host')}
                            slotProps={{ popper: { sx: styles.tooltip } }}
                        >
                            <IconButton
                                size="large"
                                onClick={() => {
                                    this.setState({ onlyCurrentHost: !this.state.onlyCurrentHost });
                                    this.localStorage.setItem(
                                        'Instances.onlyCurrentHost',
                                        this.state.onlyCurrentHost ? 'false' : 'true',
                                    );
                                }}
                            >
                                <DevicesIcon color={this.state.onlyCurrentHost ? 'primary' : 'inherit'} />
                            </IconButton>
                        </Tooltip>
                    ) : null}
                    <Tooltip
                        title={this.t(
                            !this.state.playArrow
                                ? 'Show running or stopped instances'
                                : this.state.playArrow === 1
                                  ? 'Showed only running instances'
                                  : 'Showed only stopped instances',
                        )}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <IconButton
                            size="large"
                            onClick={() => this.changeStartedStopped()}
                        >
                            <PlayArrowIcon
                                style={this.state.playArrow === 2 ? { color: 'red' } : undefined}
                                color={this.state.playArrow === 1 ? 'primary' : 'inherit'}
                            />
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={this.t('Filter instances')}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <IconButton
                            size="large"
                            onClick={() => this.setState({ showFilterDialog: true })}
                            sx={
                                this.state.filterMode || this.state.filterStatus || this.state.sortColumn
                                    ? styles.filterActive
                                    : undefined
                            }
                        >
                            <FilterListIcon style={{ width: 16, height: 16 }} />
                        </IconButton>
                    </Tooltip>
                    {/* this.props.expertMode && <Tooltip title="sentry" slotProps={{ popper: { sx: styles.tooltip } }}>
                    <IconButton
                        size="small"
                        style={styles.button}
                        onClick={() => {
                            this.setState({ sentry: !this.state.sentry });
                            this.localStorage.setItem(`Instances.sentry`, this.state.sentry ? 'false' : 'true');
                        }}
                    >
                        <CardMedia
                            className={UtilsCommon.clsx(classes.sentry, !this.state.sentry && classes.contrast0)}
                            component="img"
                            image={sentry}
                        />
                    </IconButton>
                </Tooltip> */}
                    {this.props.expertMode && this.state.compact ? (
                        <CustomSelectButton
                            title={this.t('Filter specific compact group')}
                            t={this.t}
                            arrayItem={[
                                { name: 'All' },
                                { name: 'controller' },
                                { name: 'default' },
                                ...Array(this.state.maxCompactGroupNumber - 1)
                                    .fill(0)
                                    .map((_, idx) => ({ name: idx + 2 })),
                            ]}
                            buttonIcon={
                                <ViewCompactIcon
                                    style={{ marginRight: 4 }}
                                    color="primary"
                                />
                            }
                            onClick={value => this.changeCompactGroup(value)}
                            value={this.state.filterCompactGroup}
                        />
                    ) : null}
                    <div style={styles.grow} />
                    <TextField
                        variant="standard"
                        inputRef={this.inputRef}
                        label={this.t('Filter')}
                        sx={{ margin: { xs: '0 0 2px 16px', md: '5px 0 5px 0' } }}
                        defaultValue={this.state.filterText}
                        onChange={(event: React.ChangeEvent<HTMLInputElement>) => this.handleFilterChange(event)}
                        slotProps={{
                            input: {
                                endAdornment: this.state.filterText ? (
                                    <InputAdornment position="end">
                                        <IconButton
                                            tabIndex={-1}
                                            size="small"
                                            onClick={() => {
                                                if (this.inputRef.current) {
                                                    this.inputRef.current.value = '';
                                                }
                                                this._cacheList = null;
                                                this.setState({ filterText: '' });
                                                this.localStorage.setItem('instances.filter', '');
                                            }}
                                        >
                                            <CloseIcon />
                                        </IconButton>
                                    </InputAdornment>
                                ) : null,
                            },
                        }}
                    />
                    <div style={styles.grow} />
                    <Box
                        component="span"
                        sx={{ display: { xs: 'none', sm: 'inline-block' } }}
                    >
                        {hostInfo}
                    </Box>
                    <Box sx={{ ml: 'auto', pl: 1 }}>{this.props.hostSelector}</Box>
                </TabHeader>
                <TabContent overflow="auto">
                    <div
                        ref={this.refTabContent}
                        style={this.state.viewMode ? styles.cards : undefined}
                    >
                        {this.getPanels()}
                    </div>
                </TabContent>
            </TabContainer>
        );
    }
}

export default withWidth()(Instances);
