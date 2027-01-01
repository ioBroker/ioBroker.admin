import React, { type JSX } from 'react';

import {
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    Paper,
    AppBar,
    Box,
    Checkbox,
    CircularProgress,
    FormControlLabel,
    IconButton,
    InputAdornment,
    Tab,
    Tabs,
    TextField,
    Typography,
    Autocomplete,
    Alert,
    Chip,
} from '@mui/material';

import { FaGithub as GithubIcon } from 'react-icons/fa';
import {
    Language as UrlIcon,
    Sms as SmsIcon,
    Close as CloseIcon,
    Check as CheckIcon,
    Publish as PublishIcon,
    UploadFile as UploadFileIcon,
} from '@mui/icons-material';

import { I18n, Icon, Utils, type IobTheme, type AdminConnection, IconTrash, IconCopy } from '@iobroker/gui-components';

import {
    extractAdapterName,
    getOfficialGitHubRepo,
    parseGitHubSource,
    type RepoAdapterObject,
} from '@/components/Adapters/Utils';
import type { AdapterRatingInfo, InstalledInfo } from '@/components/Adapters/AdapterInstallDialog';
import type { CommandFile } from '@/types';
import {
    inspectAdapterArchive,
    inspectFileInstallHosts,
    preferredFileInstallHost,
    fileInstallOperation,
    inspectFileInstallHost,
    sameFileInstallStatus,
    normalizeFileHost,
    canInstallFileOnHost,
    adminArchiveFilenameHint,
    fileInstallTransferName,
    fileRequiresConfirmation,
    fileFallbackConfirmationLabel,
    filePreviewTimeout,
    type AdapterArchiveInfo,
    type FileInstallHost,
} from './fileInstallPreview';

import npmIcon from '../../assets/npm.svg';
import { adminHref } from '@/helpers/utils';
import { HostIcon } from '@/components/EntityIcon';

/** Reads a File as a base64 string (without the data-URL prefix) */
function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = reader.result as string;
            // strip "data:...;base64," prefix
            const comma = result.indexOf(',');
            resolve(comma === -1 ? result : result.substring(comma + 1));
        };
        reader.onerror = () => reject(reader.error || new Error('Cannot read file'));
        reader.readAsDataURL(file);
    });
}

function a11yProps(name: string): { id: string; 'aria-controls': string } {
    return {
        id: `github-install-dialog-tab-${name}`,
        'aria-controls': `github-install-dialog-panel-${name}`,
    };
}

const styles: Record<string, any> = {
    root: (theme: IobTheme) => ({
        backgroundColor: theme.palette.background.paper,
        width: '100%',
        height: '100%',
    }),
    paper: {
        maxWidth: 1000,
    },
    tabPaper: {
        padding: 16,
    },
    title: (theme: IobTheme) => ({
        mt: '10px',
        p: 1,
        ml: 1,
        fontSize: 18,
        color: theme.palette.primary.main,
    }),
    warningText: {
        color: '#f53939',
    },
    noteText: {
        marginTop: 16,
    },
    errorTextNoGit: {
        fontSize: 13,
        color: '#ff1616',
    },
    listIcon: {
        width: 24,
        height: 24,
    },
    listIconWithMargin: {
        width: 24,
        height: 24,
        marginRight: 8,
    },
    tabSelected: (theme: IobTheme) => ({
        color: theme.palette.mode === 'dark' ? theme.palette.secondary.contrastText : '#222 !important',
    }),
    nonNpmWarning: {
        marginBottom: 8,
    },
    examples: {
        marginTop: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
    },
    example: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
    },
    exampleChip: {
        fontFamily: 'monospace',
    },
    dropZone: {
        outline: '2px dashed transparent',
        outlineOffset: -4,
    },
    dropZoneActive: (theme: IobTheme) => ({
        outline: `2px dashed ${theme.palette.primary.main}`,
        outlineOffset: -4,
    }),
    cliBox: (theme: IobTheme) => ({
        mt: 2,
        p: 1,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        fontFamily: 'monospace',
        borderRadius: 1,
        backgroundColor: theme.palette.mode === 'dark' ? '#1e1e1e' : '#f0f0f0',
    }),
    npmCheck: {
        marginTop: 16,
    },
};

/** Examples for the custom tab: the value to insert and the i18n key of its explanation */
const CUSTOM_EXAMPLES: { value: string; description: string }[] = [
    { value: 'iobroker.<adapter>', description: 'install_example_latest' },
    { value: 'iobroker.<adapter>@1.2.3', description: 'install_example_version' },
    { value: 'iobroker.<adapter>@next', description: 'install_example_tag' },
    { value: 'https://github.com/<user>/ioBroker.<adapter>', description: 'install_example_github' },
    { value: 'https://github.com/<user>/ioBroker.<adapter>/tree/<branch>', description: 'install_example_branch' },
    { value: '/path/on/host/iobroker.<adapter>-1.2.3.tgz', description: 'install_example_path' },
];

// some older browsers do not have `flat`
function arrayFlat(arr: (string[] | string)[]): string[] {
    const result: string[] = [];
    for (let i = 0; i < arr.length; i++) {
        if (typeof arr[i] === 'object') {
            (arr[i] as string[]).forEach((item: string) => result.push(item));
        } else {
            result.push(arr[i] as string);
        }
    }
    return result;
}

interface GitHubInstallDialogProps {
    categories: {
        name: string;
        translation: string;
        count: number;
        installed: number;
        adapters: string[];
    }[];
    repository: Record<string, RepoAdapterObject & { rating?: AdapterRatingInfo }>;
    installed: InstalledInfo;
    onClose: () => void;
    t: typeof I18n.t;
    socket: AdminConnection;
    /** Current host, e.g. `system.host.raspberrypi` */
    currentHost: string;
    /** True while an install command is running (disables the install button) */
    commandRunning: boolean;
    /** Method to install adapter */
    installFromUrl: (
        adapter: string,
        debug: boolean,
        customUrl: boolean,
        options?: { host?: string; files?: CommandFile[] },
    ) => Promise<boolean>;
    /** Upload the adapter */
    upload: (adapter: string) => Promise<void>;
    /** Create the first instance of the adapter, but only if it does not have any instance yet */
    createInstance: (adapter: string, host?: string) => Promise<void>;
    /** Host of this admin, e.g. `system.host.raspberrypi` */
    adminHost?: string;
    /**
     * Updates this admin from the uploaded file with the progress page of its host, as an update from the repository.
     * Admin cannot install itself with a command: it stops during the installation, and with it the answer.
     */
    upgradeAdminFromFile?: (filePath: string, version: string) => void;
}

interface AutoCompleteValue {
    value: string;
    nogit: boolean;
    name: string;
    icon?: string;
    title: string;
}

interface GitHubInstallDialogState {
    autoCompleteValue: AutoCompleteValue | null;
    /** If debug output is desired */
    debug: boolean;
    /** If an instance should be created after the installation, when the adapter has no instance yet */
    createInstance: boolean;
    /** The selected url */
    url: string;
    /** Name of the current tab */
    currentTab: string;
    /** History of custom commands */
    customHistory: string[];
    /** The selected .tgz file for upload */
    selectedFile: File | null;
    /** Verified archive metadata and per-host installation status */
    filePreview: AdapterArchiveInfo | null;
    fileHosts: FileInstallHost[];
    filePreviewState: 'idle' | 'reading' | 'ready' | 'hostsError';
    fileFeaturesReady: boolean;
    fileHostChanged: boolean;
    fileFallbackConfirmed: boolean;
    /** Whether to restart adapter instances after file installation */
    restartAfterInstall: boolean;
    /** Whether a file upload is in progress */
    uploading: boolean;
    /** Selected target host for the file installation (e.g. `system.host.raspberrypi`) */
    selectedHost: string;
    /** Whether the host of admin can update admin from a file with its progress page (feature CONTROLLER_UPGRADE_FROM_FILE) */
    upgradeFromFileSupported: boolean;
    /** Whether a file is dragged over the file tab */
    dragOver: boolean;
    /** The text in the adapter field of the npm tab: a listed adapter or the name of an adapter on npm */
    npmInput: string;
    /** Result of the check on npm for an adapter that is not in the repository */
    npmCheck: NpmCheck | null;
    /** The user confirmed to install a listed adapter from another GitHub repository than the official one */
    foreignSourceConfirmed: boolean;
}

/** A listed adapter should be installed from another GitHub repository than the one in the repository (fork) */
interface ForeignSourceInfo {
    adapter: string;
    /** `owner/repo` of the repository */
    official: string;
    /** `owner/repo` of the installation source */
    requested: string;
}

/** Result of the check, if `iobroker.<name>` exists on npm */
interface NpmCheck {
    /** Adapter name without `iobroker.` */
    name: string;
    status: 'checking' | 'found' | 'notFound' | 'error';
    /** The latest version on npm */
    version?: string;
    error?: string;
}

const MAX_HISTORY_LENGTH = 10;
/** Wait so long after the last key press before npm is asked */
const NPM_CHECK_DELAY_MS = 500;
/** Characters of an adapter name */
const ADAPTER_NAME_REGEX = /^[a-z0-9][a-z0-9_-]*$/;

/** Reads the adapter last selected in the npm or GitHub tab. Older versions stored "[object Object]" there */
function readStoredAutoCompleteValue(): AutoCompleteValue | null {
    const stored = ((window as any)._localstorage || window.localStorage).getItem('App.autocomplete');
    if (!stored) {
        return null;
    }
    try {
        const value = JSON.parse(stored);
        return value && typeof value === 'object' && typeof value.value === 'string' ? value : null;
    } catch {
        return null;
    }
}

/** Stores the selected adapter of the npm or GitHub tab */
function storeAutoCompleteValue(value: AutoCompleteValue | null): void {
    const storage = (window as any)._localstorage || window.localStorage;
    if (value) {
        storage.setItem('App.autocomplete', JSON.stringify(value));
    } else {
        storage.removeItem('App.autocomplete');
    }
}

class GitHubInstallDialog extends React.Component<GitHubInstallDialogProps, GitHubInstallDialogState> {
    private npmCheckTimer: ReturnType<typeof setTimeout> | null = null;

    private npmCheckAbort: AbortController | null = null;

    private filePreviewAbort: AbortController | null = null;

    private fileHostManuallySelected = false;

    private unmounted = false;

    constructor(props: GitHubInstallDialogProps) {
        super(props);

        let customHistory = [];
        const customHistoryStr = ((window as any)._localstorage || window.localStorage).getItem('App.npmHistory');
        if (customHistoryStr) {
            try {
                customHistory = JSON.parse(customHistoryStr);
            } catch {
                // ignore
            }
        }
        const autoCompleteValue = readStoredAutoCompleteValue();
        this.state = {
            autoCompleteValue,
            npmInput: autoCompleteValue?.name || '',
            npmCheck: null,
            foreignSourceConfirmed: false,
            debug: ((window as any)._localstorage || window.localStorage).getItem('App.gitDebug') === 'true',
            // Opt-out: the instance is created by default, but the user's decision is remembered
            createInstance:
                ((window as any)._localstorage || window.localStorage).getItem('App.createInstanceAfterInstall') !==
                'false',
            url: ((window as any)._localstorage || window.localStorage).getItem('App.userUrl') || '',
            currentTab: ((window as any)._localstorage || window.localStorage).getItem('App.gitTab') || 'npm',
            customHistory,
            selectedFile: null,
            filePreview: null,
            fileHosts: [],
            filePreviewState: 'idle',
            fileFeaturesReady: false,
            fileHostChanged: false,
            fileFallbackConfirmed: false,
            restartAfterInstall:
                ((window as any)._localstorage || window.localStorage).getItem('App.restartAfterInstall') !== 'false',
            uploading: false,
            // Default target host is the currently selected host
            selectedHost: normalizeFileHost(props.currentHost),
            upgradeFromFileSupported: false,
            dragOver: false,
        };
    }

    async componentDidMount(): Promise<void> {
        // File transfer capability is inspected on each known host at file selection.
        const upgradeFromFileSupported = await this.checkUpgradeFromFile();
        if (!this.unmounted) {
            this.setState({ upgradeFromFileSupported, fileFeaturesReady: true });
        }
    }

    /**
     * Whether the host of admin can update admin from a file. Asks the running js-controller of that host and not
     * the library in the process of admin: after an update of js-controller without its restart, the files are new,
     * but the host still runs the old code, which would ignore the file and install admin from npm.
     */
    async checkUpgradeFromFile(): Promise<boolean> {
        try {
            if (this.props.adminHost) {
                return (
                    (await filePreviewTimeout(
                        this.props.socket.checkFeatureSupportedByHost(
                            this.props.adminHost,
                            'CONTROLLER_UPGRADE_FROM_FILE',
                            true,
                        ),
                        8000,
                    )) === true
                );
            }
            return (
                (await filePreviewTimeout(
                    this.props.socket.checkFeatureSupported('CONTROLLER_UPGRADE_FROM_FILE'),
                    8000,
                )) === true
            );
        } catch (e) {
            // an old host does not know the command, or it is offline
            console.error(`Cannot read feature: ${e}`);
            return false;
        }
    }

    componentWillUnmount(): void {
        this.unmounted = true;
        this.filePreviewAbort?.abort();
        this.filePreviewAbort = null;
        if (this.npmCheckTimer) {
            clearTimeout(this.npmCheckTimer);
            this.npmCheckTimer = null;
        }
        this.npmCheckAbort?.abort();
        this.npmCheckAbort = null;
    }

    /**
     * The adapter to install from the npm tab: the selected one of the list, or the typed name.
     * A typed name can be written with or without `iobroker.`. `listed` is false if the adapter is not in the repository.
     */
    getNpmAdapter(): { name: string; listed: boolean } | null {
        const selected = this.state.autoCompleteValue;
        if (selected?.value && this.state.npmInput === selected.name) {
            const fullAdapterName = selected.value.split('/')[0];
            return {
                name: fullAdapterName.includes('.') ? fullAdapterName.split('.')[1] : fullAdapterName,
                listed: true,
            };
        }
        const name = this.state.npmInput
            .trim()
            .toLowerCase()
            .replace(/^iobroker\./, '');
        if (!ADAPTER_NAME_REGEX.test(name)) {
            return null;
        }
        const adapter = this.props.repository[name];
        return { name, listed: !!adapter && !adapter.controller };
    }

    /** Checks after a short delay if `iobroker.<name>` exists on npm, if the typed adapter is not in the repository */
    scheduleNpmCheck(): void {
        if (this.npmCheckTimer) {
            clearTimeout(this.npmCheckTimer);
            this.npmCheckTimer = null;
        }
        this.npmCheckAbort?.abort();
        this.npmCheckAbort = null;

        const adapter = this.getNpmAdapter();
        if (!adapter || adapter.listed) {
            if (this.state.npmCheck) {
                this.setState({ npmCheck: null });
            }
            return;
        }
        this.setState({ npmCheck: { name: adapter.name, status: 'checking' } });
        this.npmCheckTimer = setTimeout(() => {
            this.npmCheckTimer = null;
            void this.checkNpm(adapter.name);
        }, NPM_CHECK_DELAY_MS);
    }

    /** Asks the npm registry for the package `iobroker.<name>` */
    async checkNpm(name: string): Promise<void> {
        const abort = new AbortController();
        this.npmCheckAbort = abort;
        let npmCheck: NpmCheck;
        try {
            // the abbreviated document is much smaller than the full one and has the dist-tags too
            const response = await fetch(`https://registry.npmjs.org/iobroker.${encodeURIComponent(name)}`, {
                headers: { Accept: 'application/vnd.npm.install-v1+json' },
                signal: abort.signal,
            });
            if (response.status === 404) {
                npmCheck = { name, status: 'notFound' };
            } else if (!response.ok) {
                npmCheck = { name, status: 'error', error: `HTTP ${response.status}` };
            } else {
                const data: { 'dist-tags'?: { latest?: string } } = await response.json();
                npmCheck = { name, status: 'found', version: data['dist-tags']?.latest };
            }
        } catch (e: any) {
            if (abort.signal.aborted) {
                return;
            }
            // no internet in the browser: the host could still reach npm, so the installation is allowed
            npmCheck = { name, status: 'error', error: e?.message || String(e) };
        }
        if (this.npmCheckAbort === abort) {
            this.npmCheckAbort = null;
            // only if the name was not changed meanwhile
            if (this.getNpmAdapter()?.name === name) {
                this.setState({ npmCheck });
            }
        }
    }

    /** True if the install button of the npm tab can be pressed */
    isNpmInstallPossible(): boolean {
        const adapter = this.getNpmAdapter();
        if (!adapter) {
            return false;
        }
        if (adapter.listed) {
            return true;
        }
        const check = this.state.npmCheck;
        return check?.name === adapter.name && (check.status === 'found' || check.status === 'error');
    }

    async uploadFileToServer(file = this.state.selectedFile, fileName?: string): Promise<string | null> {
        if (!file) {
            return null;
        }

        try {
            const formData = new FormData();
            formData.append('file', file, fileName || file.name);

            const response = await fetch('./upload-adapter', {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                let errorMsg: string;
                try {
                    const error = await response.json();
                    errorMsg = error.error || `Upload failed with status ${response.status}`;
                } catch {
                    errorMsg = `Upload failed with status ${response.status}`;
                }
                throw new Error(errorMsg);
            }

            const result = await response.json();
            return result.filePath;
        } catch (e: any) {
            window.alert(`${I18n.t('Upload failed')}: ${e.message}`);
            return null;
        }
    }

    /** Restarts enabled instances of the installed adapter on the installation target only. */
    async restartInstances(adapterName: string, host: string): Promise<void> {
        if (!this.state.restartAfterInstall || !adapterName) {
            return;
        }
        const instances = await this.props.socket.getAdapterInstances(adapterName);
        for (const instance of instances) {
            if (instance?.common?.enabled && instance.common.host === host.replace(/^system\.host\./, '')) {
                await this.props.socket.extendObject(instance._id, {});
            }
        }
    }

    /**
     * Creates the first instance of the freshly installed adapter, if the user did not opt out.
     * The installation from npm/GitHub/URL/file only installs the adapter and creates no instance.
     */
    async createInstanceIfDesired(adapterName: string | null, host?: string): Promise<void> {
        if (!this.state.createInstance || !adapterName) {
            return;
        }
        try {
            await this.props.createInstance(adapterName, host);
        } catch (e: any) {
            console.error(`Cannot create the instance of ${adapterName}: ${e.message}`);
        }
    }

    /** The installation target is always the selected, individually inspected host. */
    getFileTarget(): string {
        return normalizeFileHost(this.state.selectedHost);
    }

    chooseFileTarget(): void {
        if (this.state.filePreviewState === 'ready') {
            const selectedHost = preferredFileInstallHost(
                this.state.fileHosts,
                this.state.selectedHost,
                this.fileHostManuallySelected,
                this.props.adminHost,
            );
            if (selectedHost !== this.state.selectedHost) {
                this.setState({ selectedHost, fileFallbackConfirmed: false });
            }
        }
    }

    selectFile(file: File | null): void {
        this.filePreviewAbort?.abort();
        this.filePreviewAbort = null;
        this.setState({
            selectedFile: file,
            url: '',
            dragOver: false,
            filePreview: null,
            fileHosts: [],
            filePreviewState: file ? 'reading' : 'idle',
            fileHostChanged: false,
            fileFallbackConfirmed: false,
        });
        ((window as any)._localstorage || window.localStorage).setItem('App.userUrl', '');
        if (!file) {
            return;
        }
        const controller = new AbortController();
        this.filePreviewAbort = controller;
        const active = (): boolean =>
            !this.unmounted && this.filePreviewAbort === controller && !controller.signal.aborted;
        void (async () => {
            let info: AdapterArchiveInfo | null = null;
            try {
                info = await inspectAdapterArchive(file, controller.signal);
            } catch {
                // The preview is optional: some valid npm archives or browsers cannot be inspected.
                // Continue to inspect host reachability and transfer capability, but do not guess the adapter identity.
            }
            if (!active()) {
                return;
            }
            this.setState({ filePreview: info });
            try {
                const fileHosts = await inspectFileInstallHosts(
                    this.props.socket,
                    info?.name || null,
                    controller.signal,
                );
                if (active()) {
                    this.setState({ fileHosts, filePreviewState: 'ready' }, () => this.chooseFileTarget());
                }
            } catch {
                if (active()) {
                    // Even when enumeration fails, the current host and the Admin host are known to the dialog.
                    // Ask these explicitly; do not assume they are online or support command files.
                    const knownHosts = [
                        ...new Set(
                            [
                                normalizeFileHost(this.state.selectedHost),
                                normalizeFileHost(this.props.currentHost),
                                normalizeFileHost(this.props.adminHost),
                            ].filter(Boolean),
                        ),
                    ];
                    const fileHosts = await Promise.all(
                        knownHosts.map(id =>
                            inspectFileInstallHost(
                                this.props.socket,
                                { id, name: id.replace(/^system\.host\./, '') },
                                info?.name || null,
                                controller.signal,
                            ),
                        ),
                    ).catch(() => []);
                    if (active()) {
                        this.setState({ fileHosts, filePreviewState: fileHosts.length ? 'ready' : 'hostsError' }, () =>
                            this.chooseFileTarget(),
                        );
                    }
                }
            }
        })();
    }

    isFileInstallPossible(): boolean {
        if (!this.state.selectedFile || !this.state.fileFeaturesReady || this.state.filePreviewState !== 'ready') {
            return false;
        }
        const target = this.state.fileHosts.find(host => host.id === this.getFileTarget());
        return (
            !!target &&
            canInstallFileOnHost(target, this.props.adminHost) &&
            (!fileRequiresConfirmation(this.state.filePreview, target) || this.state.fileFallbackConfirmed)
        );
    }

    /** Keep the existing self-update safeguard for verified or conventionally named Admin files. */
    isOwnAdminFile(): boolean {
        const isAdmin = this.state.filePreview
            ? this.state.filePreview.name === 'admin'
            : !!(this.state.selectedFile && adminArchiveFilenameHint(this.state.selectedFile.name));
        return isAdmin && (!this.props.adminHost || this.getFileTarget() === normalizeFileHost(this.props.adminHost));
    }

    ownAdminFileVersion(): string | undefined {
        return (
            this.state.filePreview?.version ||
            (this.state.selectedFile ? adminArchiveFilenameHint(this.state.selectedFile.name)?.version : undefined)
        );
    }

    canUpdateOwnAdminFromFile(): boolean {
        return !!(this.state.upgradeFromFileSupported && this.props.upgradeAdminFromFile && this.ownAdminFileVersion());
    }

    /**
     * Installs the selected .tgz file. The target and archive identity shown in the preview are captured
     * before any upload, since an asynchronous read must not be able to change the installation target.
     */
    async installFile(): Promise<boolean> {
        const file = this.state.selectedFile;
        const info = this.state.filePreview;
        const host = this.getFileTarget();
        const previous = this.state.fileHosts.find(item => item.id === host);
        if (
            !file ||
            !previous ||
            this.state.uploading ||
            !this.isFileInstallPossible() ||
            (this.isOwnAdminFile() && !this.canUpdateOwnAdminFromFile())
        ) {
            return false;
        }
        const adapterName = info?.name || null;
        const ownAdmin = this.isOwnAdminFile();
        const version = this.ownAdminFileVersion();
        const crossHost = previous.fileTransferSupported;
        const fileName = fileInstallTransferName(file.name, info);

        this.setState({ uploading: true });
        try {
            const current = await inspectFileInstallHost(this.props.socket, previous, adapterName);
            if (this.unmounted) {
                return false;
            }
            if (!sameFileInstallStatus(previous, current) || !canInstallFileOnHost(current, this.props.adminHost)) {
                // Do not change the target after a click. A different status or version needs another review.
                this.fileHostManuallySelected = true;
                this.setState({
                    fileHosts: this.state.fileHosts.map(item => (item.id === host ? current : item)),
                    fileHostChanged: true,
                    fileFallbackConfirmed: false,
                });
                return false;
            }
            // Admin updates itself as from the repository: its host stops it, shows the progress and starts it again.
            if (ownAdmin) {
                const upgradeFromFileSupported = await this.checkUpgradeFromFile();
                if (this.unmounted) {
                    return false;
                }
                if (!upgradeFromFileSupported) {
                    this.setState({ upgradeFromFileSupported: false, fileFallbackConfirmed: false });
                    return false;
                }
                if (this.props.upgradeAdminFromFile && version) {
                    const filePath = await this.uploadFileToServer(file, fileName);
                    if (filePath) {
                        this.props.upgradeAdminFromFile(filePath, version);
                        return true;
                    }
                }
                return false;
            }
            let installed: boolean;
            if (crossHost) {
                // Send the file directly to the chosen host with cmdExec. The name is only used as a path, not identity.
                const base64 = await fileToBase64(file);
                installed = await this.props.installFromUrl(fileName, this.state.debug, true, {
                    host,
                    files: [{ name: fileName, file: base64 }],
                });
            } else {
                // Old controllers store the upload on the Admin host; the file cannot be installed on another host.
                const filePath = await this.uploadFileToServer(file, fileName);
                if (!filePath) {
                    return false;
                }
                installed = await this.props.installFromUrl(filePath, this.state.debug, true, { host });
            }
            if (installed && adapterName) {
                await this.restartInstances(adapterName, host);
                await this.createInstanceIfDesired(adapterName, host);
            }
            return true;
        } catch (e: any) {
            console.error(`Installation from file failed: ${e.message}`);
            return true;
        } finally {
            if (!this.unmounted) {
                this.setState({ uploading: false });
            }
        }
    }

    /** Starts the installation for the currently selected tab */
    async handleInstall(): Promise<void> {
        if (this.state.currentTab === 'GitHub') {
            const parts = (this.state.autoCompleteValue?.value || '').split('/');
            const _url = `${parts[1]}/ioBroker.${parts[0]}`;
            if (await this.props.installFromUrl(_url, this.state.debug, true)) {
                await this.createInstanceIfDesired(parts[0]);
            }
        } else if (this.state.currentTab === 'URL') {
            if (this.getForeignSourceInfo() && !this.state.foreignSourceConfirmed) {
                return;
            }
            const customHistory = this.state.customHistory.filter(url => url !== this.state.url);
            customHistory.unshift(this.state.url);
            if (customHistory.length > MAX_HISTORY_LENGTH) {
                customHistory.pop();
            }
            ((window as any)._localstorage || window.localStorage).setItem(
                'App.npmHistory',
                JSON.stringify(customHistory),
            );

            const url = this.getCustomUrl();
            if (await this.props.installFromUrl(url, this.state.debug, true)) {
                await this.createInstanceIfDesired(extractAdapterName(url));
            }
        } else if (this.state.currentTab === 'File') {
            await this.installFile();
        } else if (this.state.currentTab === 'npm') {
            const adapterName = this.getNpmAdapter()?.name;
            if (!adapterName) {
                return;
            }

            try {
                const installed = await this.props.installFromUrl(
                    `iobroker.${adapterName}@latest`,
                    this.state.debug,
                    true,
                );
                // on npm installations we want to perform an additional upload
                await this.props.upload(adapterName);
                if (installed) {
                    await this.createInstanceIfDesired(adapterName);
                }
            } catch (e: any) {
                console.error(`Installation from url failed: ${e.message}`);
            }
        }
    }

    /** The custom URL as it is installed: a bare adapter name gets the prefix "iobroker." */
    getCustomUrl(): string {
        return this.state.url.includes('.') ? this.state.url : `iobroker.${this.state.url}`;
    }

    /**
     * If a listed adapter should be installed in the "Custom" tab from a GitHub repository,
     * that is not the official one of the repository (e.g., a fork), returns both repositories
     */
    getForeignSourceInfo(): ForeignSourceInfo | null {
        if (this.state.currentTab !== 'URL' || !this.state.url) {
            return null;
        }
        const url = this.getCustomUrl();
        const requested = parseGitHubSource(url);
        if (!requested) {
            return null;
        }
        const adapter = extractAdapterName(url);
        const repoAdapter = adapter ? this.props.repository[adapter] : null;
        if (!adapter || !repoAdapter || repoAdapter.controller) {
            return null;
        }
        const official = getOfficialGitHubRepo(repoAdapter);
        if (!official || official === requested) {
            return null;
        }
        return { adapter, official, requested };
    }

    /** Error and confirmation, if a listed adapter should be installed from another GitHub repository (#3774) */
    renderForeignSourceWarning(): JSX.Element | null {
        const info = this.getForeignSourceInfo();
        if (!info) {
            return null;
        }
        return (
            <Alert
                severity="error"
                style={styles.npmCheck}
            >
                <div>
                    {this.props.t(
                        'foreign_fork_install_warning',
                        `https://github.com/${info.official}`,
                        `https://github.com/${info.requested}`,
                    )}
                </div>
                <FormControlLabel
                    control={
                        <Checkbox
                            checked={this.state.foreignSourceConfirmed}
                            onChange={e => this.setState({ foreignSourceConfirmed: e.target.checked })}
                        />
                    }
                    label={this.props.t('I understand the risk and want to install from this source')}
                />
            </Alert>
        );
    }

    /** Returns the CLI command equivalent to the installation in the current tab, or an empty string */
    getCliCommand(): string {
        let target = '';
        if (this.state.currentTab === 'npm') {
            // the same as handleInstall: a listed adapter or a typed name of an adapter on npm
            const adapterName = this.isNpmInstallPossible() ? this.getNpmAdapter()?.name : '';
            target = adapterName ? `iobroker.${adapterName}@latest` : '';
        } else if (this.state.currentTab === 'GitHub') {
            const parts = (this.state.autoCompleteValue?.value || '').split('/');
            target = parts[0] && parts[1] ? `${parts[1]}/ioBroker.${parts[0]}` : '';
        } else if (this.state.currentTab === 'URL') {
            target = this.state.url ? this.getCustomUrl() : '';
        } else if (this.state.currentTab === 'File') {
            target = this.state.selectedFile?.name || '';
        }
        return target ? `iob url ${target}${this.state.debug ? ' --debug' : ''}` : '';
    }

    /** Clear warning for all sources except npm */
    renderNonNpmWarning(): JSX.Element {
        return (
            <Alert
                severity="warning"
                style={styles.nonNpmWarning}
            >
                {this.props.t('non_npm_install_warning')}
            </Alert>
        );
    }

    /** Clickable examples of the supported formats below the custom URL input */
    renderCustomExamples(): JSX.Element {
        return (
            <div style={styles.examples}>
                <Typography variant="body2">{this.props.t('Examples (click to use):')}</Typography>
                {CUSTOM_EXAMPLES.map(example => (
                    <div
                        key={example.value}
                        style={styles.example}
                    >
                        <Chip
                            size="small"
                            style={styles.exampleChip}
                            label={example.value}
                            onClick={() => {
                                ((window as any)._localstorage || window.localStorage).setItem(
                                    'App.userUrl',
                                    example.value,
                                );
                                this.setState({ url: example.value, foreignSourceConfirmed: false });
                            }}
                        />
                        <Typography variant="caption">{this.props.t(example.description)}</Typography>
                    </div>
                ))}
            </div>
        );
    }

    /** The equivalent CLI command with a copy button */
    renderCliCommand(): JSX.Element | null {
        const command = this.getCliCommand();
        if (!command) {
            return null;
        }
        return (
            <>
                <Box
                    component="div"
                    sx={styles.cliBox}
                >
                    <Typography variant="caption">{this.props.t('Equivalent CLI command')}:</Typography>
                    <Typography
                        variant="body2"
                        style={{ flexGrow: 1, fontFamily: 'monospace', wordBreak: 'break-all' }}
                    >
                        {command}
                    </Typography>
                    <IconButton
                        size="small"
                        title={this.props.t('Copy to clipboard')}
                        onClick={() => Utils.copyToClipboard(command)}
                    >
                        <IconCopy />
                    </IconButton>
                </Box>
                {this.state.currentTab === 'File' ? (
                    <Typography variant="caption">{this.props.t('cli_file_note')}</Typography>
                ) : null}
            </>
        );
    }

    /** The opt-out for the automatic creation of the first instance after the installation */
    renderCreateInstance(): JSX.Element {
        return (
            <div style={{ display: 'flex', alignItems: 'center' }}>
                <FormControlLabel
                    control={
                        <Checkbox
                            checked={this.state.createInstance}
                            onChange={e => {
                                ((window as any)._localstorage || window.localStorage).setItem(
                                    'App.createInstanceAfterInstall',
                                    e.target.checked ? 'true' : 'false',
                                );
                                this.setState({ createInstance: e.target.checked });
                            }}
                        />
                    }
                    label={this.props.t('Create instance if it does not exist yet')}
                />
            </div>
        );
    }

    /** The result of the npm check for an adapter that is not in the repository */
    renderNpmCheck(): JSX.Element | null {
        const adapter = this.getNpmAdapter();
        if (!adapter) {
            return this.state.npmInput.trim() && !this.state.autoCompleteValue ? (
                <Alert
                    severity="error"
                    style={styles.npmCheck}
                >
                    {this.props.t('This is not a valid adapter name')}
                </Alert>
            ) : null;
        }
        const check = this.state.npmCheck;
        if (adapter.listed || check?.name !== adapter.name) {
            return null;
        }
        const packageName = `iobroker.${adapter.name}`;
        if (check.status === 'checking') {
            return (
                <Alert
                    severity="info"
                    icon={<CircularProgress size={20} />}
                    style={styles.npmCheck}
                >
                    {this.props.t('Checking if %s exists on npm...', packageName)}
                </Alert>
            );
        }
        if (check.status === 'notFound') {
            return (
                <Alert
                    severity="error"
                    style={styles.npmCheck}
                >
                    {this.props.t('The package %s does not exist on npm', packageName)}
                </Alert>
            );
        }
        return (
            <Alert
                severity="warning"
                style={styles.npmCheck}
            >
                <div>
                    {check.status === 'found'
                        ? this.props.t('Found on npm: %s, version %s', packageName, check.version || '?')
                        : this.props.t(
                              'Cannot reach npm from the browser (%s). You can still try to install %s',
                              check.error || '',
                              packageName,
                          )}
                </div>
                <div>{this.props.t('unlisted_adapter_warning')}</div>
            </Alert>
        );
    }

    renderNpm(): JSX.Element | null {
        return this.state.currentTab === 'npm' ? (
            <Paper
                style={styles.tabPaper}
                id="github-install-dialog-panel-npm"
            >
                <div style={{ display: 'flex', alignItems: 'center' }}>
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={this.state.debug}
                                onChange={e => {
                                    ((window as any)._localstorage || window.localStorage).setItem(
                                        'App.gitDebug',
                                        e.target.checked ? 'true' : 'false',
                                    );
                                    this.setState({ debug: e.target.checked });
                                }}
                            />
                        }
                        label={this.props.t('Debug outputs')}
                    />
                </div>
                {this.renderCreateInstance()}
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <SmsIcon style={{ marginRight: 10 }} />
                    <Autocomplete
                        fullWidth
                        // also the name of an adapter that is only on npm and not in the repository (#3739)
                        freeSolo
                        value={this.state.autoCompleteValue}
                        inputValue={this.state.npmInput}
                        onInputChange={(_, newInput) =>
                            this.setState({ npmInput: newInput || '' }, () => this.scheduleNpmCheck())
                        }
                        onChange={(_, newValue) => {
                            // a typed text comes as string, it stays in npmInput
                            const value = newValue && typeof newValue === 'object' ? newValue : null;
                            storeAutoCompleteValue(value);
                            this.setState(
                                {
                                    autoCompleteValue: value,
                                    npmInput: value ? value.name : this.state.npmInput,
                                },
                                () => this.scheduleNpmCheck(),
                            );
                        }}
                        options={this.getList()}
                        getOptionLabel={option => (typeof option === 'string' ? option : (option?.name ?? ''))}
                        isOptionEqualToValue={(option, value) =>
                            typeof value === 'object' && option?.value === value?.value
                        }
                        renderInput={params => (
                            <TextField
                                variant="standard"
                                {...params}
                                slotProps={{
                                    ...params.slotProps,
                                    input: {
                                        ...params.slotProps.input,
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <Icon
                                                    src={
                                                        this.state.autoCompleteValue &&
                                                        this.state.npmInput === this.state.autoCompleteValue.name
                                                            ? this.state.autoCompleteValue.icon || ''
                                                            : ''
                                                    }
                                                    style={styles.listIcon}
                                                />
                                            </InputAdornment>
                                        ),
                                    },
                                }}
                                label={I18n.t('Select adapter')}
                                helperText={this.props.t('or enter the name of an adapter that is only on npm')}
                            />
                        )}
                        renderOption={(props, option) => (
                            <Box
                                component="li"
                                sx={{ '& > img': { mr: 2, flexShrink: 0 } }}
                                {...props}
                            >
                                <Icon
                                    src={option?.icon || ''}
                                    style={styles.listIconWithMargin}
                                />
                                {option?.name ?? ''}
                            </Box>
                        )}
                    />
                </div>
                {this.renderNpmCheck()}
                <div
                    style={{
                        fontSize: 24,
                        fontWeight: 'bold',
                        marginTop: 40,
                    }}
                >
                    {this.props.t('Warning!')}
                </div>
                <div style={styles.warningText}>{this.props.t('npm_warning', 'NPM', 'NPM')}</div>
                <div style={styles.noteText}>{this.props.t('github_note')}</div>
            </Paper>
        ) : null;
    }

    renderGitHub(): JSX.Element | null {
        return this.state.currentTab === 'GitHub' ? (
            <Paper
                style={styles.tabPaper}
                id="github-install-dialog-panel-github"
            >
                {this.renderNonNpmWarning()}
                <div style={{ display: 'flex', alignItems: 'center' }}>
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={this.state.debug}
                                onChange={e => {
                                    ((window as any)._localstorage || window.localStorage).setItem(
                                        'App.gitDebug',
                                        e.target.checked ? 'true' : 'false',
                                    );
                                    this.setState({ debug: e.target.checked });
                                }}
                            />
                        }
                        label={this.props.t('Debug outputs')}
                    />
                </div>
                {this.renderCreateInstance()}
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <SmsIcon style={{ marginRight: 10 }} />
                    <Autocomplete
                        fullWidth
                        value={this.state.autoCompleteValue}
                        getOptionDisabled={option => !!option?.nogit}
                        renderOption={(props, option) => (
                            <Box
                                component="li"
                                sx={{ '& > img': { mr: 2, flexShrink: 0 } }}
                                {...props}
                            >
                                <Icon
                                    src={option?.icon || ''}
                                    style={styles.listIconWithMargin}
                                />
                                {option?.name ?? ''}
                                {option?.nogit && (
                                    <div style={styles.errorTextNoGit}>
                                        {I18n.t(
                                            'This adapter cannot be installed from git as must be built before installation.',
                                        )}
                                    </div>
                                )}
                            </Box>
                        )}
                        onChange={(_, newValue) => {
                            storeAutoCompleteValue(newValue);
                            this.setState({ autoCompleteValue: newValue, npmInput: newValue?.name || '' });
                        }}
                        options={this.getList()}
                        getOptionLabel={option => option?.name ?? ''}
                        renderInput={params => (
                            <TextField
                                variant="standard"
                                {...params}
                                slotProps={{
                                    ...params.slotProps,
                                    input: {
                                        ...params.slotProps.input,
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <Icon
                                                    src={this.state.autoCompleteValue?.icon || ''}
                                                    style={styles.listIconWithMargin}
                                                />
                                            </InputAdornment>
                                        ),
                                    },
                                }}
                                label={I18n.t('Select adapter')}
                            />
                        )}
                    />
                </div>
                <div
                    style={{
                        fontSize: 24,
                        fontWeight: 'bold',
                        marginTop: 40,
                    }}
                >
                    {this.props.t('Warning!')}
                </div>
                <div style={styles.warningText}>{this.props.t('github_warning', 'GitHub', 'GitHub')}</div>
                <div style={styles.noteText}>{this.props.t('github_note')}</div>
            </Paper>
        ) : null;
    }

    renderCustom(): JSX.Element | null {
        return this.state.currentTab === 'URL' ? (
            <Paper
                style={styles.tabPaper}
                id="github-install-dialog-panel-custom"
            >
                {this.renderNonNpmWarning()}
                <div style={{ display: 'flex', alignItems: 'center' }}>
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={this.state.debug}
                                onChange={e => {
                                    ((window as any)._localstorage || window.localStorage).setItem(
                                        'App.gitDebug',
                                        e.target.checked ? 'true' : 'false',
                                    );
                                    this.setState({ debug: e.target.checked });
                                }}
                            />
                        }
                        label={this.props.t('Debug outputs')}
                    />
                </div>
                {this.renderCreateInstance()}
                <div style={{ display: 'flex', alignItems: 'center' }}>
                    <Autocomplete
                        fullWidth
                        value={this.state.url || ''}
                        onInputChange={(_, newValue) => {
                            ((window as any)._localstorage || window.localStorage).setItem(
                                'App.userUrl',
                                newValue || '',
                            );
                            this.setState({ url: newValue || '', foreignSourceConfirmed: false });
                        }}
                        onChange={(_, newValue) => {
                            ((window as any)._localstorage || window.localStorage).setItem(
                                'App.userUrl',
                                newValue || '',
                            );
                            this.setState({ url: newValue || '', foreignSourceConfirmed: false });
                        }}
                        renderOption={(props, option) => (
                            <Box
                                component="li"
                                {...props}
                                style={{ display: 'flex', alignItems: 'left' }}
                            >
                                {option}
                                <div style={{ flexGrow: 1 }} />
                                <IconButton
                                    size="small"
                                    onClick={e => {
                                        e.stopPropagation();
                                        const customHistory = this.state.customHistory.filter(it => it !== option);
                                        ((window as any)._localstorage || window.localStorage).setItem(
                                            'App.npmHistory',
                                            JSON.stringify(customHistory),
                                        );
                                        this.setState({ customHistory });
                                    }}
                                >
                                    <IconTrash />
                                </IconButton>
                            </Box>
                        )}
                        freeSolo
                        options={this.state.customHistory}
                        renderInput={params => (
                            <TextField
                                variant="standard"
                                {...params}
                                onKeyUp={event => {
                                    if (
                                        event.key === 'Enter' &&
                                        this.state.url &&
                                        (!this.getForeignSourceInfo() || this.state.foreignSourceConfirmed)
                                    ) {
                                        void this.handleInstall().then(() => {
                                            this.setState({ autoCompleteValue: null, url: '' });
                                            this.props.onClose();
                                        });
                                    }
                                }}
                                helperText={this.props.t('URL or file path')}
                                label={this.props.t('URL')}
                            />
                        )}
                    />
                </div>
                {this.renderForeignSourceWarning()}
                {this.renderCustomExamples()}
                <div
                    style={{
                        fontSize: 24,
                        fontWeight: 'bold',
                        marginTop: 40,
                    }}
                >
                    {this.props.t('Warning!')}
                </div>
                <div style={styles.warningText}>{this.props.t('github_warning', 'URL', 'URL')}</div>
                <div style={styles.noteText}>{this.props.t('github_note')}</div>
            </Paper>
        ) : null;
    }

    renderFilePreview(): JSX.Element | null {
        if (!this.state.selectedFile) {
            return null;
        }
        const { t } = this.props;
        const { filePreview, filePreviewState, fileHosts, fileFeaturesReady } = this.state;
        const busy = filePreviewState === 'reading' || !fileFeaturesReady;
        const target = this.getFileTarget();
        const targetHost = fileHosts.find(host => host.id === target);
        return (
            <Box
                sx={{ mt: 2, mb: 2, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}
                aria-live="polite"
            >
                {filePreview ? (
                    <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                        {`ioBroker.${filePreview.name} · ${filePreview.version}`}
                    </Typography>
                ) : null}
                {busy ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1 }}>
                        <CircularProgress size={18} />
                        <Typography variant="body2">
                            {t('Checking the package and installed versions on hosts...')}
                        </Typography>
                    </Box>
                ) : (
                    <>
                        <Typography
                            variant="body2"
                            sx={{ mt: 0.5 }}
                        >
                            {t('Install on host')}:
                        </Typography>
                        {!filePreview ? (
                            <Alert
                                severity="warning"
                                sx={{ mt: 1 }}
                            >
                                {t(
                                    'The adapter package could not be inspected. Its name and version are unknown; verify the file yourself. Instances will not be restarted or created automatically.',
                                )}
                            </Alert>
                        ) : null}
                        {filePreviewState === 'hostsError' || !fileHosts.length ? (
                            <Alert
                                severity="warning"
                                sx={{ mt: 1 }}
                            >
                                {t('Could not determine installed versions on hosts.')}
                            </Alert>
                        ) : (
                            <Box sx={{ display: 'grid', gap: 0.75, mt: 1 }}>
                                {fileHosts.map(host => {
                                    const selected = host.id === target;
                                    const operation = fileInstallOperation(host, filePreview?.version || '');
                                    const selectable = canInstallFileOnHost(host, this.props.adminHost);
                                    const label =
                                        host.status === 'installed'
                                            ? `${t('Installed')}: ${host.version}`
                                            : host.status === 'absent'
                                              ? t('Adapter not installed')
                                              : host.status === 'offline'
                                                ? t('Offline')
                                                : t('Installed version unknown');
                                    return (
                                        <Button
                                            key={host.id}
                                            variant={selected ? 'contained' : 'outlined'}
                                            color={selected ? 'primary' : 'inherit'}
                                            disabled={!selectable || this.state.uploading}
                                            aria-pressed={selected}
                                            onClick={() => {
                                                this.fileHostManuallySelected = true;
                                                this.setState({
                                                    selectedHost: host.id,
                                                    fileHostChanged: false,
                                                    fileFallbackConfirmed: false,
                                                });
                                            }}
                                            sx={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                gap: 1,
                                                flexWrap: 'wrap',
                                                textAlign: 'left',
                                                textTransform: 'none',
                                                minHeight: 44,
                                                overflowWrap: 'anywhere',
                                                borderColor: 'divider',
                                            }}
                                        >
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                                                {selected ? <CheckIcon fontSize="small" /> : null}
                                                <Box sx={{ display: 'flex', opacity: selectable ? 1 : 0.5 }}>
                                                    <HostIcon
                                                        socket={this.props.socket}
                                                        host={host.id}
                                                        size={32}
                                                        gap={4}
                                                    />
                                                </Box>
                                                <Box>
                                                    <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                                                        {host.name}
                                                        {host.name !== host.id.replace(/^system\.host\./, '')
                                                            ? ` (${host.id.replace(/^system\.host\./, '')})`
                                                            : ''}
                                                    </Typography>
                                                    <Typography
                                                        variant="caption"
                                                        component="div"
                                                    >
                                                        {label}
                                                        {host.alive &&
                                                        !host.fileTransferSupported &&
                                                        host.id !== normalizeFileHost(this.props.adminHost)
                                                            ? ` · ${t('File transfer not supported on this host')}`
                                                            : ''}
                                                    </Typography>
                                                </Box>
                                            </Box>
                                            {operation !== 'unknown' ? (
                                                <Chip
                                                    size="small"
                                                    variant="outlined"
                                                    color={
                                                        operation === 'downgrade' && !selected ? 'warning' : 'default'
                                                    }
                                                    label={t(
                                                        operation === 'update'
                                                            ? 'Update'
                                                            : operation === 'downgrade'
                                                              ? 'Downgrade'
                                                              : operation === 'reinstall'
                                                                ? 'Reinstall'
                                                                : 'New installation',
                                                    )}
                                                    sx={
                                                        selected
                                                            ? { color: 'inherit', borderColor: 'currentColor' }
                                                            : undefined
                                                    }
                                                />
                                            ) : null}
                                        </Button>
                                    );
                                })}
                            </Box>
                        )}
                        <Button
                            size="small"
                            disabled={this.state.uploading}
                            onClick={() => this.selectFile(this.state.selectedFile)}
                            sx={{ mt: 1 }}
                        >
                            {t('Refresh')}
                        </Button>
                        {this.state.fileHostChanged ? (
                            <Alert
                                severity="warning"
                                sx={{ mt: 1 }}
                            >
                                {t('The host installation status changed. Review it before installing.')}
                            </Alert>
                        ) : null}
                        {targetHost &&
                        canInstallFileOnHost(targetHost, this.props.adminHost) &&
                        fileRequiresConfirmation(filePreview, targetHost) ? (
                            <Alert
                                severity="warning"
                                sx={{ mt: 1 }}
                            >
                                {t(
                                    'The package or installed version could not be verified. An Admin package must use the Admin self-update process.',
                                )}
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={this.state.fileFallbackConfirmed}
                                            disabled={this.state.uploading}
                                            onChange={e => this.setState({ fileFallbackConfirmed: e.target.checked })}
                                        />
                                    }
                                    label={t(
                                        fileFallbackConfirmationLabel(
                                            filePreview,
                                            this.state.selectedFile?.name || '',
                                            targetHost.id,
                                            this.props.adminHost,
                                        ),
                                    )}
                                />
                            </Alert>
                        ) : null}
                        {(!targetHost || !canInstallFileOnHost(targetHost, this.props.adminHost)) &&
                        fileHosts.length ? (
                            <Alert
                                severity="warning"
                                sx={{ mt: 1 }}
                            >
                                {t('Select a reachable host that supports file installation.')}
                            </Alert>
                        ) : null}
                    </>
                )}
            </Box>
        );
    }

    renderFile(): JSX.Element | null {
        return this.state.currentTab === 'File' ? (
            <Paper
                style={styles.tabPaper}
                id="github-install-dialog-panel-file"
                sx={this.state.dragOver ? styles.dropZoneActive : styles.dropZone}
                onDragOver={e => {
                    e.preventDefault();
                    if (!this.state.dragOver) {
                        this.setState({ dragOver: true });
                    }
                }}
                onDragLeave={e => {
                    // ignore the events from the children of the panel
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        this.setState({ dragOver: false });
                    }
                }}
                onDrop={e => {
                    e.preventDefault();
                    const file =
                        Array.from(e.dataTransfer.files).find(f => f.name.toLowerCase().endsWith('.tgz')) || null;
                    if (file && !this.state.uploading) {
                        this.selectFile(file);
                    } else {
                        this.setState({ dragOver: false });
                    }
                }}
            >
                {this.renderNonNpmWarning()}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Button
                        variant="outlined"
                        component="label"
                        startIcon={<PublishIcon />}
                        disabled={this.state.uploading}
                    >
                        {this.props.t('Select file')}
                        <input
                            type="file"
                            accept=".tgz"
                            hidden
                            onChange={e => {
                                const file = e.target.files?.[0] || null;
                                this.selectFile(file);
                                e.target.value = '';
                            }}
                        />
                    </Button>
                    {this.state.selectedFile && (
                        <>
                            <Typography
                                variant="body2"
                                style={{ flex: 1 }}
                            >
                                {this.state.selectedFile.name}
                            </Typography>
                            <IconButton
                                size="small"
                                disabled={this.state.uploading}
                                onClick={() => this.selectFile(null)}
                            >
                                <CloseIcon />
                            </IconButton>
                        </>
                    )}
                    {!this.state.selectedFile && (
                        <Typography variant="body2">{this.props.t('or drop the .tgz file here')}</Typography>
                    )}
                    {this.state.uploading && <CircularProgress size={24} />}
                </div>
                {this.renderFilePreview()}
                {this.isOwnAdminFile() ? (
                    <Alert
                        severity={this.canUpdateOwnAdminFromFile() ? 'info' : 'warning'}
                        style={{ marginTop: 8 }}
                    >
                        {this.canUpdateOwnAdminFromFile()
                            ? this.props.t(
                                  'admin stops for the update from the file. Its host shows the progress and starts admin again.',
                              )
                            : this.props.t(
                                  'The js-controller of this host cannot update admin from a file. Install the file on the host with: iobroker url %s',
                                  this.state.selectedFile?.name || '',
                              )}
                    </Alert>
                ) : null}
                {this.state.filePreview && !this.isOwnAdminFile() && (
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={this.state.restartAfterInstall}
                                onChange={e => {
                                    ((window as any)._localstorage || window.localStorage).setItem(
                                        'App.restartAfterInstall',
                                        e.target.checked ? 'true' : 'false',
                                    );
                                    this.setState({ restartAfterInstall: e.target.checked });
                                }}
                            />
                        }
                        label={this.props.t('Restart adapter after install')}
                    />
                )}
                {this.state.filePreview && !this.isOwnAdminFile() ? this.renderCreateInstance() : null}
                <div
                    style={{
                        fontSize: 24,
                        fontWeight: 'bold',
                        marginTop: 40,
                    }}
                >
                    {this.props.t('Warning!')}
                </div>
                <div style={styles.warningText}>
                    {this.props.t('github_warning', this.props.t('File'), this.props.t('File'))}
                </div>
                <div style={styles.noteText}>{this.props.t('github_note')}</div>
            </Paper>
        ) : null;
    }

    getList(): ({ value: string; name: string; icon?: string; nogit: boolean; title: string } | null)[] {
        const adaptersArrays: string[][] = this.props.categories.map(category => category.adapters);
        const adapters: string[] = arrayFlat(adaptersArrays);
        adapters.sort();

        return adapters
            .map((el, i) => {
                if (i && adapters[i - 1] === el) {
                    return null;
                }
                const adapter = this.props.repository[el];
                if (!adapter?.controller) {
                    // @ts-expect-error meta / readme
                    const parts = (adapter.extIcon || adapter.meta || adapter.readme || '').toString().split('/');

                    let name: ioBroker.StringOrTranslated | undefined = adapter?.name;
                    if (!name) {
                        name = adapter.titleLang;
                        if (name && typeof name === 'object') {
                            name = name[I18n.getLanguage()] || name.en;
                        } else {
                            name = adapter.title || el;
                        }
                    }

                    const item = {
                        value: `${el}/${parts[3]}`,
                        name: `${name} [${parts[3]}]`,
                        icon: adapter.extIcon || adapter.icon || '',
                        nogit: !!adapter.nogit,
                        title: el,
                    };

                    // If installed, take the icon from the local web server
                    if (this.props.installed[name] && name !== 'admin') {
                        item.icon = adminHref(`adapter/${el}/${(adapter.icon || '').split('/admin/').pop()}`);
                    }

                    return item;
                }
                return null;
            })
            .filter(it => it)
            .sort((a: any, b: any) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    }

    render(): JSX.Element {
        const closeInit = (): void =>
            this.setState({
                autoCompleteValue: null,
                npmInput: '',
                npmCheck: null,
                url: '',
                foreignSourceConfirmed: false,
                selectedFile: null,
                filePreview: null,
                fileHosts: [],
                filePreviewState: 'idle',
                fileFallbackConfirmed: false,
                uploading: false,
            });

        return (
            <Dialog
                onClose={() => {
                    if (!this.state.uploading) {
                        this.props.onClose();
                    }
                }}
                open={!0}
                sx={{ '& .MuiDialog-paper': styles.paper }}
            >
                <DialogContent dividers>
                    <Box
                        component="div"
                        sx={styles.root}
                    >
                        <AppBar
                            position="static"
                            color="default"
                        >
                            <Tabs
                                value={this.state.currentTab}
                                onChange={(_e, newTab) => {
                                    if (this.state.uploading) {
                                        return;
                                    }
                                    ((window as any)._localstorage || window.localStorage).setItem(
                                        'App.gitTab',
                                        newTab,
                                    );
                                    this.setState({ currentTab: newTab });
                                }}
                                variant="fullWidth"
                                indicatorColor="secondary"
                            >
                                <Tab
                                    label={
                                        <span>
                                            {this.props.t('From npm')}
                                            <Chip
                                                size="small"
                                                color="success"
                                                label={this.props.t('Recommended')}
                                                style={{ marginLeft: 6, height: 18, fontSize: 11 }}
                                            />
                                        </span>
                                    }
                                    wrapped
                                    sx={{ '&.Mui-selected': styles.tabSelected }}
                                    icon={
                                        <img
                                            src={npmIcon}
                                            alt="npm"
                                            width={24}
                                            height={24}
                                        />
                                    }
                                    {...a11yProps('npm')}
                                    value="npm"
                                />
                                <Tab
                                    label={this.props.t('From github')}
                                    wrapped
                                    sx={{ '&.Mui-selected': styles.tabSelected }}
                                    icon={
                                        <GithubIcon
                                            style={{ width: 24, height: 24 }}
                                            width={24}
                                            height={24}
                                        />
                                    }
                                    {...a11yProps('github')}
                                    value="GitHub"
                                />
                                <Tab
                                    label={this.props.t('Custom')}
                                    wrapped
                                    sx={{ '&.Mui-selected': styles.tabSelected }}
                                    icon={
                                        <UrlIcon
                                            width={24}
                                            height={24}
                                        />
                                    }
                                    {...a11yProps('custom')}
                                    value="URL"
                                />
                                <Tab
                                    label={this.props.t('From file')}
                                    wrapped
                                    sx={{ '&.Mui-selected': styles.tabSelected }}
                                    icon={<UploadFileIcon style={{ width: 24, height: 24 }} />}
                                    {...a11yProps('file')}
                                    value="File"
                                />
                            </Tabs>
                        </AppBar>
                        <Box
                            component="div"
                            sx={styles.title}
                        >
                            {this.props.t('Install or update the adapter from %s', this.state.currentTab || 'npm')}
                        </Box>
                        {this.renderNpm()}
                        {this.renderGitHub()}
                        {this.renderCustom()}
                        {this.renderFile()}
                        {this.renderCliCommand()}
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button
                        id="github-install-dialog-ok"
                        variant="contained"
                        disabled={
                            this.state.uploading ||
                            this.props.commandRunning ||
                            (this.state.currentTab === 'GitHub' && !this.state.autoCompleteValue?.value) ||
                            (this.state.currentTab === 'npm' && !this.isNpmInstallPossible()) ||
                            (this.state.currentTab === 'URL' && !this.state.url) ||
                            (!!this.getForeignSourceInfo() && !this.state.foreignSourceConfirmed) ||
                            (this.state.currentTab === 'File' && !this.isFileInstallPossible()) ||
                            // admin cannot install its own file with a command: it would stop itself in the middle
                            (this.state.currentTab === 'File' &&
                                this.isOwnAdminFile() &&
                                !this.canUpdateOwnAdminFromFile())
                        }
                        autoFocus
                        onClick={async () => {
                            if (this.state.currentTab === 'File') {
                                if (!(await this.installFile())) {
                                    return;
                                }
                            } else {
                                await this.handleInstall();
                            }
                            this.props.onClose();
                            closeInit();
                        }}
                        color="primary"
                        startIcon={this.props.commandRunning ? <CircularProgress size={20} /> : <CheckIcon />}
                    >
                        {this.props.t('Install')}
                    </Button>
                    <Button
                        id="github-install-dialog-close"
                        disabled={this.state.uploading}
                        variant="contained"
                        onClick={() => {
                            this.props.onClose();
                            closeInit();
                        }}
                        color="grey"
                        startIcon={<CloseIcon />}
                    >
                        {this.props.t('Close')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }
}

export default GitHubInstallDialog;
