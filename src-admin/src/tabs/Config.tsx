import React, { Component, type JSX } from 'react';

import { green, grey, orange, red } from '@mui/material/colors';
import type { Theme } from '@mui/material/styles';

import {
    AppBar,
    Tooltip,
    Paper,
    Fab,
    Toolbar,
    Typography,
    Checkbox,
    FormControl,
    FormControlLabel,
    FormHelperText,
    IconButton,
    InputLabel,
    MenuItem,
    Select,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Button,
    Box,
    Menu,
} from '@mui/material';

import {
    Help as HelpIcon,
    Refresh as RefreshIcon,
    Edit as EditIcon,
    ArrowBack,
    MoreVert,
    Article as LogIcon,
} from '@mui/icons-material';

import {
    Icon,
    DialogConfirm,
    type IobTheme,
    type AdminConnection,
    type ThemeName,
    type ThemeType,
    type Translate,
    IconPlayPause,
} from '@iobroker/gui-components';

import { JsonConfig } from '@iobroker/json-config';
import DeviceManagerWithPin from '@/components/DeviceManagerWithPin';
import VersionNews from '@/components/Adapters/VersionNews';
import InstanceLogDialog from '@/components/Instances/InstanceLogDialog';
import type { InstanceLogLevel } from '@/components/Instances/InstanceGeneric';
import { controllerKnowsLogLevelOff } from '@/helpers/logLevelOff';

import AdminUtils from '../helpers/AdminUtils';
import { adminHref } from '../helpers/utils';
import AceEditor from '../components/AceEditor';
import OsmMap from '../components/LazyOsmMap';
import HostSettingsBar from '../components/Redundancy/HostSettingsBar';
import type { RepositoryWorker } from '../Workers/RepositoryWorker';

const arrayLogLevel: ioBroker.LogLevel[] = ['silly', 'debug', 'info', 'warn', 'error'];

declare global {
    interface Window {
        // @deprecated
        attachEvent: any;
        // @deprecated
        detachEvent: any;
    }
}

const styles: Record<string, any> = {
    root: {
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
    },
    scroll: {
        height: '100%',
        overflowY: 'auto',
    },
    instanceIcon: {
        width: 42,
        height: 42,
        marginRight: 16,
        verticalAlign: 'middle',
    },
    button: {
        width: 36,
        height: 36,
    },
    version: {
        fontSize: 12,
        opacity: 0.8,
        marginLeft: 20,
        marginRight: 10,
    },
    versionAliveConnected: (theme: IobTheme) => ({
        color: theme.palette.mode === 'dark' ? '#23a623' : '#60ff60',
    }),
    versionAliveNotConnected: {
        color: '#a67223',
    },
    buttonControl: {
        padding: '5px',
        transition: 'opacity 0.2s',
        height: 34,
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
    hide: {
        visibility: 'hidden',
    },
    formControl: {
        width: '100%',
        marginBottom: 5,
    },
    logLevel: {
        fontSize: 12,
        marginLeft: 10,
    },
    green: {
        color: green[700],
    },
    red: {
        color: red[700],
    },
    grey: {
        color: grey[700],
    },
    blue: {
        color: '#0055a9',
    },
    orange: {
        color: orange[400],
    },
    orangeDevice: {
        color: orange[300],
    },
    tooltip: {
        pointerEvents: 'none',
    },
};

interface ConfigProps {
    adapter: string;
    instance: number;
    materialize: boolean;
    tab?: boolean;
    expertMode: boolean;
    jsonConfig: boolean;
    socket: AdminConnection;
    themeName: ThemeName;
    themeType: ThemeType;
    t: Translate;
    isFloatComma: boolean;
    dateFormat: string;
    style: Record<string, React.CSSProperties>;
    icon: string;
    lang: ioBroker.Languages;
    easyMode?: boolean;
    adminInstance: string;
    onRegisterIframeRef: (ref: HTMLIFrameElement) => void;
    onUnregisterIframeRef: (ref: HTMLIFrameElement) => void;
    configStored: (allStored: boolean) => void;
    theme: IobTheme;
    width: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
    version?: string;
    /** Reads the news of the version for its tooltip */
    repositoryWorker?: RepositoryWorker;
    handleNavigation: (tab: string, subTab?: string, param?: string) => void;
}

interface ConfigState {
    checkedExist: boolean | string;
    showStopAdminDialog: boolean;
    running: boolean;
    canStart: boolean;
    alive: boolean;
    connected: boolean | null;
    connectedToHost: boolean;
    logOnTheFlyValue: boolean;
    logLevel: InstanceLogLevel;
    logLevelValue: InstanceLogLevel;
    tempLogLevel?: InstanceLogLevel;
    /** The js-controller of the host knows the log level `off` */
    logLevelOff: boolean;
    common?: Record<string, any>;
    native?: Record<string, any>;
    adapterDocLangs?: ioBroker.Languages[];
    extension?: boolean | null;
    showLogLevelDialog: boolean;
    /** The log of this instance is shown in a dialog, so the settings stay open */
    showLogDialog: boolean;
    showMore: HTMLButtonElement | null;
}

export default class Config extends Component<ConfigProps, ConfigState> {
    private refIframe: HTMLIFrameElement | null;

    private registered: boolean;

    constructor(props: ConfigProps) {
        super(props);

        this.state = {
            checkedExist: false,
            showStopAdminDialog: false,
            running: false,
            canStart: false,
            alive: false,
            connected: false,
            connectedToHost: false,
            logOnTheFlyValue: false,
            logLevel: 'info',
            logLevelValue: 'info',
            tempLogLevel: 'info',
            logLevelOff: false,
            showLogLevelDialog: false,
            showLogDialog: false,
            showMore: null,
        };

        this.refIframe = null;
        this.registered = false;
    }

    componentDidUpdate(/* prevProps, prevState, snapshot */): void {
        if (!this.registered && this.refIframe?.contentWindow) {
            this.registered = true;
            this.props.onRegisterIframeRef(this.refIframe);
        }
    }

    componentDidMount(): void {
        // receive messages from IFRAME
        if (this.props.tab) {
            void this.props.socket.fileExists(`${this.props.adapter}.admin`, 'tab.html').then(exist => {
                if (exist) {
                    this.setState({ checkedExist: 'tab.html' });
                } else {
                    return this.props.socket
                        .fileExists(`${this.props.adapter}.admin`, 'tab_m.html')
                        .then(exists =>
                            exists
                                ? this.setState({ checkedExist: 'tab_m.html' })
                                : window.alert('Cannot find tab(_m).html'),
                        );
                }
            });
        } else {
            // this.props.socket.getState('system.adapter.' + this.props.adapter + '.' + this.props.instance + '.')
            const instanceId = `system.adapter.${this.props.adapter}.${this.props.instance}`;
            void this.props.socket.subscribeObject(instanceId, this.onObjectChange);
            this.props.socket
                .getObject(instanceId)
                .then(async obj => {
                    const tempLogLevel = await this.props.socket.getState(`${instanceId}.logLevel`);
                    await this.props.socket.subscribeState(`${instanceId}.logLevel`, this.onStateChange);

                    const alive = await this.props.socket.getState(`${instanceId}.alive`);
                    await this.props.socket.subscribeState(`${instanceId}.alive`, this.onStateChange);

                    const connectedToHost = await this.props.socket.getState(`${instanceId}.connected`);
                    await this.props.socket.subscribeState(`${instanceId}.connected`, this.onStateChange);

                    let connected;
                    try {
                        connected = await this.props.socket.getState(
                            `${this.props.adapter}.${this.props.instance}.info.connection`,
                        );
                        void this.props.socket.subscribeState(
                            `${this.props.adapter}.${this.props.instance}.info.connection`,
                            this.onStateChange,
                        );
                    } catch {
                        // ignore
                        connected = null;
                    }

                    let extension;
                    try {
                        extension = await this.props.socket.getState(
                            `${this.props.adapter}.${this.props.instance}.info.extension`,
                        );
                        void this.props.socket.subscribeState(
                            `${this.props.adapter}.${this.props.instance}.info.extension`,
                            this.onStateChange,
                        );
                    } catch {
                        // ignore
                        extension = null;
                    }

                    let logLevelOff = false;
                    if (obj?.common?.host) {
                        try {
                            const hostObj = await this.props.socket.getObject(`system.host.${obj.common.host}`);
                            logLevelOff = controllerKnowsLogLevelOff(hostObj?.common?.installedVersion);
                        } catch {
                            // no access to the host: `off` is offered only if the instance has it already
                        }
                    }

                    this.setState({
                        logLevelOff,
                        checkedExist: true,
                        running: !!(obj?.common?.onlyWWW || obj?.common?.enabled),
                        canStart: !obj?.common?.onlyWWW,
                        alive: !!alive?.val,
                        extension: extension ? !!extension?.val : null,
                        connectedToHost: !!connectedToHost?.val,
                        connected: connected ? !!connected.val : null,
                        logLevel: obj?.common?.loglevel || 'info',
                        logLevelValue: obj?.common?.loglevel || 'info',
                        tempLogLevel: tempLogLevel?.val || obj?.common?.loglevel || 'info',
                        common: obj?.common || {},
                        native: obj?.native || {},
                        adapterDocLangs: obj?.common?.docs
                            ? (Object.keys(obj.common.docs) as ioBroker.Languages[])
                            : ['en'],
                    });
                })
                .catch(error => {
                    console.error(error);
                    this.setState({ checkedExist: true, running: false });
                });
        }

        if (!this.registered && this.refIframe?.contentWindow) {
            this.registered = true;
            this.props.onRegisterIframeRef(this.refIframe);
        }

        window.addEventListener('message', this.closeConfig as unknown as EventListener, false);
    }

    onObjectChange = (id: string, _obj: ioBroker.Object | null | undefined): void => {
        const obj = _obj as ioBroker.InstanceObject | null | undefined;
        if (id === `system.adapter.${this.props.adapter}.${this.props.instance}`) {
            this.setState({
                running: !!(obj?.common?.onlyWWW || obj?.common?.enabled),
                canStart: !obj?.common?.onlyWWW,
                logLevel: obj?.common?.loglevel || 'info',
            });
        }
    };

    // returns:
    // grey   - daemon / disabled
    // green  - daemon / run,connected,alive
    // blue   - schedule
    // orangeDevice - daemon / run, connected to controller, not connected to device
    // orange - daemon / run,not connected
    // red    - daemon / not run, not connected
    getInstanceStatus(): string {
        const mode = this.state.common?.mode || '';
        let status = mode === 'daemon' ? 'green' : 'blue';

        if (
            this.state.common?.enabled &&
            (!this.state.common.webExtension || !this.state.native?.webInstance || mode === 'daemon')
        ) {
            // The adapter runs as a web-extension inside a web instance => it has no own process, treat it as running
            if (this.state.common.webExtension && this.state.native?.webInstance) {
                return 'green';
            }

            if (!this.state.connectedToHost || !this.state.alive) {
                status = mode === 'daemon' ? 'red' : 'orangeDevice';
            }
            if (this.state.connected !== null && !this.state.connected && status !== 'red') {
                status = 'orange';
            }
        } else {
            status = mode === 'daemon' ? 'grey' : 'blue';
        }

        return status;
    }

    onStateChange = (id: string, state?: ioBroker.State | null): void => {
        const instanceId = `system.adapter.${this.props.adapter}.${this.props.instance}`;
        if (id === `${instanceId}.alive`) {
            if (!!state?.val !== this.state.alive) {
                this.setState({ alive: !!state?.val });
            }
        } else if (id === `${instanceId}.connected`) {
            if (!!state?.val !== this.state.connectedToHost) {
                this.setState({ connectedToHost: !!state?.val });
            }
        } else if (id === `${this.props.adapter}.${this.props.instance}.info.connection`) {
            if ((state ? !!state.val : null) !== this.state.connected) {
                this.setState({ connected: state ? !!state.val : null });
            }
        } else if (id === `${this.props.adapter}.${this.props.instance}.info.extension`) {
            if ((state ? !!state.val : null) !== this.state.extension) {
                this.setState({ extension: state ? !!state.val : null });
            }
        } else if (id === `${instanceId}.logLevel`) {
            this.setState({ tempLogLevel: state ? (state.val as InstanceLogLevel) : undefined });
        }
    };

    componentWillUnmount(): void {
        void this.props.socket.unsubscribeObject(
            `system.adapter.${this.props.adapter}.${this.props.instance}`,
            this.onObjectChange,
        );

        window.removeEventListener('message', this.closeConfig as unknown as EventListener, false);

        if (this.registered && this.refIframe) {
            this.props.onUnregisterIframeRef(this.refIframe);
        }
        this.refIframe = null;
    }

    closeConfig = (event: MessageEvent & { message: string }): void => {
        if (event.origin !== window.location.origin) {
            return;
        }

        if (event.data === 'close' || event.message === 'close') {
            if (this.props.easyMode) {
                this.props.handleNavigation('easy');
            } else {
                this.props.handleNavigation('tab-instances');
            }
        } else if (event.data === 'change' || event.message === 'change') {
            this.props.configStored(false);
        } else if (event.data === 'nochange' || event.message === 'nochange') {
            this.props.configStored(true);
        } else if (
            (typeof event.data === 'string' && event.data.startsWith('goto:')) ||
            (typeof event.message === 'string' && event.message.startsWith('goto:'))
        ) {
            const [, url] = (event.data || event.message).split(':');
            const [tab, subTab, parameter] = url.split('/');
            this.props.handleNavigation(tab, subTab, parameter);
        }
    };

    renderHelpButton(): JSX.Element | null {
        if (this.props.jsonConfig) {
            return (
                <Tooltip
                    title={this.props.t('Show help for this adapter')}
                    slotProps={{ popper: { sx: styles.tooltip } }}
                >
                    <Fab
                        sx={{ '&.MuiFab-root': styles.button }}
                        onClick={() => {
                            const lang = this.state.adapterDocLangs?.includes(this.props.lang) ? this.props.lang : 'en';
                            window.open(
                                AdminUtils.getDocsLinkForAdapter({ lang, adapterName: this.props.adapter }),
                                'help',
                            );
                        }}
                    >
                        <HelpIcon />
                    </Fab>
                </Tooltip>
            );
        }
        return null;
    }

    getConfigurator(): JSX.Element | null {
        if (this.props.jsonConfig) {
            return (
                <JsonConfig
                    expertMode={this.props.expertMode}
                    theme={this.props.theme}
                    width={this.props.width}
                    adapterName={this.props.adapter}
                    instance={this.props.instance}
                    socket={this.props.socket}
                    themeName={this.props.themeName}
                    themeType={this.props.themeType}
                    dateFormat={this.props.dateFormat}
                    isFloatComma={this.props.isFloatComma}
                    configStored={this.props.configStored}
                    t={this.props.t}
                    DeviceManager={DeviceManagerWithPin}
                    AceEditor={AceEditor}
                    OsmMap={OsmMap}
                />
            );
        }
        const src =
            `adapter/${this.props.adapter}/` +
            `${this.props.tab ? this.state.checkedExist : this.props.materialize ? 'index_m.html' : 'index.html'}?` +
            `${this.props.instance || 0}&newReact=true&${this.props.instance || 0}&react=${this.props.themeName}`;

        if (this.state.checkedExist) {
            return (
                <iframe
                    ref={el => {
                        this.refIframe = el;
                    }}
                    title="config"
                    style={this.props.style}
                    src={adminHref(src)}
                ></iframe>
            );
        }
        return null;
    }

    returnStopAdminDialog(): JSX.Element | null {
        return this.state.showStopAdminDialog ? (
            <DialogConfirm
                title={this.props.t('Please confirm')}
                text={this.props.t('stop_admin', this.props.instance)}
                ok={this.props.t('Stop admin')}
                onClose={result => {
                    if (result) {
                        this.props.socket
                            .extendObject(`system.adapter.${this.props.adapter}.${this.props.instance}`, {
                                common: { enabled: false },
                            })
                            .catch(error => window.alert(error));
                    }
                    this.setState({ showStopAdminDialog: false });
                }}
            />
        ) : null;
    }

    /**
     * Log levels offered for this instance: `off` only if the js-controller of the host knows it or the
     * instance has it already, so that the select is not empty
     */
    getLogLevels(): InstanceLogLevel[] {
        if (this.state.logLevelOff || this.state.logLevel === 'off' || this.state.tempLogLevel === 'off') {
            return [...arrayLogLevel, 'off'];
        }
        return arrayLogLevel;
    }

    renderLogLevelDialog(): JSX.Element | null {
        if (!this.state.showLogLevelDialog) {
            return null;
        }
        return (
            <Dialog
                open={!0}
                onClose={() => this.setState({ showLogLevelDialog: false })}
            >
                <DialogTitle>
                    {this.props.t('Edit log level rule for %s', `${this.props.adapter}.${this.props.instance}`)}
                </DialogTitle>
                <DialogContent>
                    <FormControl
                        style={{ ...styles.formControl, marginTop: 10 }}
                        variant="outlined"
                    >
                        <InputLabel>{this.props.t('log level')}</InputLabel>
                        <Select
                            variant="standard"
                            value={this.state.logLevelValue}
                            fullWidth
                            onChange={el => this.setState({ logLevelValue: el.target.value })}
                        >
                            {this.getLogLevels().map(el => (
                                <MenuItem
                                    key={el}
                                    value={el}
                                >
                                    {this.props.t(el === 'off' ? 'loglevel_off' : el)}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <FormControl
                        style={styles.formControl}
                        variant="outlined"
                    >
                        <FormControlLabel
                            control={
                                <Checkbox
                                    checked={this.state.logOnTheFlyValue}
                                    onChange={e => this.setState({ logOnTheFlyValue: e.target.checked })}
                                />
                            }
                            label={this.props.t('Without restart')}
                        />
                        <FormHelperText>
                            {this.state.logOnTheFlyValue
                                ? this.props.t('Will be reset to the saved log level after restart of adapter')
                                : this.props.t('Log level will be saved permanently')}
                        </FormHelperText>
                    </FormControl>
                </DialogContent>
                <DialogActions>
                    <Button
                        color="primary"
                        variant="contained"
                        onClick={() => {
                            if (this.state.logOnTheFlyValue) {
                                void this.props.socket.setState(
                                    `system.adapter.${this.props.adapter}.${this.props.instance}.logLevel`,
                                    this.state.logLevelValue,
                                );
                            } else {
                                this.props.socket
                                    .extendObject(`system.adapter.${this.props.adapter}.${this.props.instance}`, {
                                        // `off` is not in the types of js-controller yet, but the controllers that get it offered know it
                                        common: { loglevel: this.state.logLevelValue as ioBroker.LogLevel },
                                    })
                                    .catch(error =>
                                        window.alert(this.props.t('Cannot set log level: %s', error.toString())),
                                    );
                            }
                            this.setState({ showLogLevelDialog: false });
                        }}
                    >
                        {this.props.t('Ok')}
                    </Button>
                    <Button
                        color="grey"
                        variant="contained"
                        onClick={() => this.setState({ showLogLevelDialog: false })}
                    >
                        {this.props.t('Cancel')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }

    render(): JSX.Element {
        const buttons = [
            this.props.version ? (
                <span
                    key="version"
                    style={{
                        ...styles.version,
                        ...styles[this.getInstanceStatus()],
                    }}
                >
                    {this.state.common?.host ? (
                        // The tooltip shows the changes of the installed version, a click all of them
                        <VersionNews
                            adapter={this.props.adapter}
                            version={this.props.version}
                            repositoryWorker={this.props.repositoryWorker}
                            host={this.state.common.host}
                            lang={this.props.lang}
                            t={this.props.t}
                            label={this.props.t('Installed')}
                        >
                            v{this.props.version}
                        </VersionNews>
                    ) : (
                        `v${this.props.version}`
                    )}
                </span>
            ) : null,
            <Tooltip
                key="start"
                title={this.props.t('Start/stop')}
                slotProps={{ popper: { sx: styles.tooltip } }}
            >
                <span>
                    <IconButton
                        size="small"
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            if (
                                this.state.running &&
                                `${this.props.adapter}.${this.props.instance}` === this.props.adminInstance
                            ) {
                                this.setState({ showStopAdminDialog: true, showMore: null });
                            } else {
                                this.setState({ showMore: null });
                                this.props.socket
                                    .extendObject(`system.adapter.${this.props.adapter}.${this.props.instance}`, {
                                        common: { enabled: !this.state.running },
                                    })
                                    .catch(error =>
                                        window.alert(
                                            this.props.t('Cannot start or stop the instance: %s', error.toString()),
                                        ),
                                    );
                            }
                        }}
                        onFocus={event => event.stopPropagation()}
                        sx={{
                            ...styles.buttonControl,
                            ...(this.state.canStart
                                ? this.state.running
                                    ? styles.enabled
                                    : styles.disabled
                                : styles.hide),
                        }}
                    >
                        <IconPlayPause running={this.state.running} />
                    </IconButton>
                </span>
            </Tooltip>,
            <Tooltip
                key="restart"
                title={this.props.t('Restart')}
                slotProps={{ popper: { sx: styles.tooltip } }}
            >
                <span>
                    <IconButton
                        size="small"
                        onClick={event => {
                            this.setState({ showMore: null });
                            event.stopPropagation();
                            this.props.socket
                                .extendObject(`system.adapter.${this.props.adapter}.${this.props.instance}`, {})
                                .catch(error =>
                                    window.alert(this.props.t('Cannot restart the instance: %s', error.toString())),
                                );
                        }}
                        onFocus={event => event.stopPropagation()}
                        style={{
                            ...styles.buttonControl,
                            ...(!this.state.canStart ? styles.hide : undefined),
                        }}
                        disabled={!this.state.running}
                    >
                        <RefreshIcon />
                    </IconButton>
                </span>
            </Tooltip>,
            this.state.tempLogLevel !== this.state.logLevel ? (
                <Tooltip
                    key="log"
                    title={this.props.t('temporary log level')}
                    slotProps={{ popper: { sx: styles.tooltip } }}
                >
                    <span style={styles.logLevel}>{this.state.tempLogLevel}</span>
                </Tooltip>
            ) : null,
            <Tooltip
                title={this.props.t('log level')}
                slotProps={{ popper: { sx: styles.tooltip } }}
                key="logLevel"
            >
                <span style={styles.logLevel}>
                    {this.state.tempLogLevel !== this.state.logLevel ? `/ ${this.state.logLevel}` : this.state.logLevel}
                </span>
            </Tooltip>,
            <Tooltip
                title={this.props.t('Edit log level rule for %s', `${this.props.adapter}.${this.props.instance}`)}
                key="editLog"
            >
                <IconButton
                    size="small"
                    onClick={event => {
                        event.stopPropagation();
                        this.setState({ showLogLevelDialog: true, showMore: null });
                    }}
                    onFocus={event => event.stopPropagation()}
                    style={{
                        ...styles.buttonControl,
                        ...(!this.state.canStart ? styles.hide : undefined),
                        width: 34,
                        height: 34,
                    }}
                >
                    <EditIcon style={{ width: 20, height: 20 }} />
                </IconButton>
            </Tooltip>,
            this.state.common?.host ? (
                <Tooltip
                    title={this.props.t('Show the log of this instance')}
                    key="showLog"
                    slotProps={{ popper: { sx: styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        onClick={event => {
                            event.stopPropagation();
                            this.setState({ showLogDialog: true, showMore: null });
                        }}
                        onFocus={event => event.stopPropagation()}
                        style={{ ...styles.buttonControl, width: 34, height: 34 }}
                    >
                        <LogIcon style={{ width: 20, height: 20 }} />
                    </IconButton>
                </Tooltip>
            ) : null,
        ];

        return (
            <Paper style={styles.root}>
                <AppBar
                    color="default"
                    position="static"
                >
                    <Toolbar
                        variant="dense"
                        style={{ marginLeft: 8, paddingRight: 6 }}
                    >
                        <Typography
                            variant="h6"
                            color="inherit"
                            style={{ display: 'flex', alignItems: 'center' }}
                        >
                            <IconButton
                                size="small"
                                onClick={() => {
                                    if (this.props.easyMode) {
                                        this.props.handleNavigation('easy');
                                    } else {
                                        this.props.handleNavigation('tab-instances');
                                    }
                                }}
                                onFocus={event => event.stopPropagation()}
                                style={{
                                    marginRight: 10,
                                }}
                            >
                                <ArrowBack />
                            </IconButton>
                            {this.props.jsonConfig ? (
                                <Icon
                                    src={this.props.icon}
                                    style={styles.instanceIcon}
                                />
                            ) : null}
                            <Box
                                component="span"
                                sx={(theme: Theme): any => ({
                                    [theme.breakpoints.down('md')]: {
                                        display: 'none',
                                    },
                                    marginRight: '8px',
                                })}
                            >
                                {`${this.props.t('Instance settings')}:`}
                            </Box>
                            {`${this.props.adapter}.${this.props.instance}`}
                            <Box
                                component="div"
                                sx={(theme: Theme): any => ({
                                    [theme.breakpoints.down('sm')]: {
                                        display: 'none',
                                    },
                                })}
                            >
                                {buttons}
                            </Box>
                            <Box
                                component="span"
                                sx={(theme: Theme): any => ({
                                    [theme.breakpoints.up('sm')]: {
                                        display: 'none',
                                    },
                                })}
                            >
                                <IconButton
                                    style={{ marginLeft: 8 }}
                                    onClick={e => this.setState({ showMore: e.currentTarget })}
                                >
                                    <MoreVert />
                                </IconButton>
                                {this.state.showMore ? (
                                    <Menu
                                        open={!0}
                                        anchorEl={this.state.showMore}
                                        onClose={() => this.setState({ showMore: null })}
                                    >
                                        {buttons}
                                    </Menu>
                                ) : null}
                            </Box>
                            {/* <IsVisible config={item} name="allowInstanceLink">
                            <Tooltip title={this.props.t('Instance link %s', this.props.instanceItem?.id)}>
                                <span>
                                    <IconButton
                                        size="small"
                                        className={Utils.clsx(classes.buttonControl, (!this.props.instanceItem?.links || !this.props.instanceItem?.links[0]) && classes.hide)}
                                        disabled={!this.state.running}
                                        onClick={event => {
                                            event.stopPropagation();
                                            if (this.props.instanceItem?.links.length === 1) {
                                                // replace IPv6 Address with [ipv6]:port
                                                let url = this.props.instanceItem?.links[0].link;
                                                url = url.replace(/\/\/([0-9a-f]*:[0-9a-f]*:[0-9a-f]*:[0-9a-f]*:[0-9a-f]*:[0-9a-f]*)(:\d+)?\//i, '//[$1]$2/');
                                                window.open(url, this.props.instanceItem?.id);
                                            } else {
                                                setShowLinks(true);
                                            }
                                        }}
                                        onFocus={event => event.stopPropagation()}
                                    >
                                        <InputIcon />
                                    </IconButton>
                                </div>
                            </Tooltip>
                        </IsVisible> */}
                        </Typography>
                        <div style={{ flexGrow: 1 }} />
                        {this.renderHelpButton()}
                    </Toolbar>
                </AppBar>
                {this.props.tab ? null : (
                    <HostSettingsBar
                        socket={this.props.socket}
                        instanceId={`system.adapter.${this.props.adapter}.${this.props.instance}`}
                        t={this.props.t}
                    />
                )}
                {this.getConfigurator()}
                {this.returnStopAdminDialog()}
                {this.renderLogLevelDialog()}
                {this.state.showLogDialog && this.state.common?.host ? (
                    <InstanceLogDialog
                        socket={this.props.socket}
                        t={this.props.t}
                        themeType={this.props.themeType}
                        instanceId={`${this.props.adapter}.${this.props.instance}`}
                        host={this.state.common.host}
                        adminInstance={this.props.adminInstance}
                        running={this.state.running}
                        canStart={this.state.canStart}
                        onClose={() => this.setState({ showLogDialog: false })}
                    />
                ) : null}
            </Paper>
        );
    }
}
