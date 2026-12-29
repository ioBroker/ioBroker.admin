import React, { Component, type JSX } from 'react';

import {
    Button,
    Checkbox,
    CircularProgress,
    FormControlLabel,
    LinearProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
} from '@mui/material';

import { Close as CloseIcon, Refresh as ReloadIcon } from '@mui/icons-material';

import { I18n, type AdminConnection, type ThemeType } from '@iobroker/gui-components';

/** With this key the browser remembers that the page should be reloaded after the update */
const AUTO_RELOAD_KEY = 'App.reloadAfterUpdate';
/** Time to read the result or to switch the option off before the page is reloaded */
const AUTO_RELOAD_SECONDS = 5;

interface WebserverParameters {
    useHttps: boolean;
    port: number;
    certPrivateName?: string;
    certPublicName?: string;
}

interface ServerResponse {
    running: boolean;
    stderr: string[];
    stdout: string[];
    success?: boolean;
}

interface AdminUpdaterProps {
    socket: AdminConnection;
    host: string;
    onClose: () => void;
    version: string;
    /** The .tgz file on the host to install instead of the version of the repository */
    url?: string;
    adminInstance: string;
    onUpdating: (updating: boolean) => void;
    themeType: ThemeType;
    currentAdminVersion: string;
}

interface AdminUpdaterState {
    response: ServerResponse | null;
    error: string | null;
    starting: boolean;
    upAgain: boolean;
    /** Reload the page by itself after a successful update */
    autoReload: boolean;
    /** Seconds until the page is reloaded, null if no countdown is running */
    reloadIn: number | null;
}

class AdminUpdater extends Component<AdminUpdaterProps, AdminUpdaterState> {
    private updating: boolean;

    private interval: ReturnType<typeof setInterval> | null = null;

    private startTimeout: ReturnType<typeof setTimeout> | null = null;

    private reloadInterval: ReturnType<typeof setInterval> | null = null;

    private readonly textareaRef: React.RefObject<HTMLTextAreaElement | null>;

    private readonly link: string;

    private oldVersion?: string;

    constructor(props: AdminUpdaterProps) {
        super(props);

        this.state = {
            response: null,
            error: null,
            /** if upgrade is just starting, we ignore errors in the beginning */
            starting: true,
            /** if admin is up again after upgrade */
            upAgain: false,
            autoReload: (window._localStorage || window.localStorage).getItem(AUTO_RELOAD_KEY) === 'true',
            reloadIn: null,
        };

        this.updating = false;

        this.textareaRef = React.createRef();

        this.link = `${window.location.protocol}//${window.location.host}/`;
    }

    setUpdating(updating: boolean): void {
        if (this.updating !== updating) {
            this.updating = updating;
            this.props.onUpdating(updating);
        }
    }

    /**
     * Get the webserver configuration of the current admin instance
     */
    async getWebserverParams(): Promise<WebserverParameters> {
        const obj = await this.props.socket.getObject(`system.adapter.${this.props.adminInstance}`);

        return {
            useHttps: obj?.native.secure,
            port: obj?.native.port,
            certPrivateName: obj?.native.certPrivate,
            certPublicName: obj?.native.certPublic,
        };
    }

    async componentDidMount(): Promise<void> {
        const { certPrivateName, certPublicName, port, useHttps } = await this.getWebserverParams();

        // remember the current version
        this.oldVersion = this.props.currentAdminVersion;

        const options: Parameters<AdminConnection['upgradeAdapterWithWebserver']>[1] & { url?: string } = {
            version: this.props.version,
            adapterName: 'admin',
            port,
            useHttps,
            certPublicName,
            certPrivateName,
        };
        if (this.props.url) {
            // needs the feature CONTROLLER_UPGRADE_FROM_FILE of the host
            options.url = this.props.url;
        }
        const result: { result?: boolean; error?: string } = await this.props.socket.upgradeAdapterWithWebserver(
            this.props.host,
            options,
        );
        if (result?.error) {
            // the host refused, e.g. the file: admin keeps running
            this.setState({ error: result.error, starting: false });
            return;
        }

        this.setUpdating(true);
        this.interval = setInterval(() => this.checkStatus(), 1_000); // poll every second

        this.startTimeout = setTimeout(() => {
            this.startTimeout = null;
            this.setState({ starting: false });
        }, 10_000); // give 10 seconds to controller to start update
    }

    componentDidUpdate(): void {
        const reload = this.state.autoReload && this.state.upAgain && !!this.state.response?.success;
        if (reload && !this.reloadInterval) {
            this.startCountdown();
        } else if (!reload && this.reloadInterval) {
            this.stopCountdown();
            this.setState({ reloadIn: null });
        }
    }

    componentWillUnmount(): void {
        this.stopCountdown();

        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }

        if (this.startTimeout) {
            clearTimeout(this.startTimeout);
            this.startTimeout = null;
        }
    }

    startCountdown(): void {
        // by the clock, because browsers slow down the timers of hidden tabs
        const end = Date.now() + AUTO_RELOAD_SECONDS * 1_000;
        this.setState({ reloadIn: AUTO_RELOAD_SECONDS });
        this.reloadInterval = setInterval(() => {
            const reloadIn = Math.max(0, Math.round((end - Date.now()) / 1_000));
            this.setState({ reloadIn });
            if (!reloadIn) {
                this.stopCountdown();
                window.location.reload();
            }
        }, 1_000);
    }

    stopCountdown(): void {
        if (this.reloadInterval) {
            clearInterval(this.reloadInterval);
            this.reloadInterval = null;
        }
    }

    async checkVersion(): Promise<boolean> {
        // Maybe the update already happened. Check the version of the admin
        try {
            const res = await fetch('./version');
            const version = await res.text();
            // if it looks like version "x.xx.xxx-beta1" and not equal to the old version
            if (version && version.length < 20 && version !== this.oldVersion) {
                // admin updated
                if (this.interval) {
                    clearInterval(this.interval);
                    this.interval = null;
                }
                this.setState(
                    {
                        response: {
                            running: false,
                            success: true,
                            stderr: [],
                            stdout: [I18n.t('Version updated to %s', version)],
                        },
                        upAgain: true,
                        error: null,
                    },
                    () => this.setUpdating(false),
                );
                return true;
            }

            // if web server is up, and it sends us the old version number => no error
            return version === this.oldVersion;
        } catch {
            return false;
        }
    }

    async checkStatus(): Promise<void> {
        console.log(`Request update status from: ${this.link}`);
        try {
            const res = await fetch(this.link);

            // Just for logging purposes
            const plainBody = await res.text();
            console.log(`Received status: ${plainBody}`);

            if (plainBody.startsWith('{') && plainBody.endsWith('}')) {
                try {
                    const response: ServerResponse = JSON.parse(plainBody) as ServerResponse;
                    // sometimes stderr has only one empty string in it
                    if (response?.stderr) {
                        response.stderr = response.stderr.filter(line => line.trim());
                    }
                    if (response && !response.running && response.success && response.stdout) {
                        response.stdout.push('');
                        response.stdout.push('---------------------------------------------------');
                        response.stdout.push(I18n.t('%s was successfully updated to %s', 'admin', this.props.version));
                    } else if (response?.stdout) {
                        response.stdout.unshift('');
                        response.stdout.unshift('---------------------------------------------------');
                        response.stdout.unshift(I18n.t('updating %s to %s...', 'admin', this.props.version));
                    }
                    this.setState({ response, error: null }, (): void => {
                        if (response && !response.running) {
                            if (this.interval) {
                                clearInterval(this.interval);
                                this.interval = null;
                            }
                            this.waitForAdapterStart();
                        } else if (response?.running) {
                            this.setUpdating(true);
                        }

                        // scroll down
                        if (this.textareaRef.current) {
                            setTimeout(
                                () =>
                                    this.textareaRef.current &&
                                    (this.textareaRef.current.scrollTop = this.textareaRef.current.scrollHeight),
                                100,
                            );
                        }
                    });
                } catch (e) {
                    console.error(`Cannot parse response: ${e}`);
                    this.setState({ error: plainBody }, () => this.setUpdating(false));
                }
            } else if (!(await this.checkVersion())) {
                // Maybe the update already happened. Check the version of the admin
                console.error(`Response is not JSON: ${plainBody}`);
            }
        } catch (e) {
            if (!this.state.starting) {
                // after 10 seconds, show error
                this.setState({ error: (e as Error).toString() }, () => this.setUpdating(false));
            }
        }
    }

    /**
     * Wait until admin is up again
     */
    waitForAdapterStart(): void {
        this.interval = setInterval(async () => {
            try {
                const res = await fetch(this.link);
                const body = await res.text();
                if (res.status >= 500 || (body.startsWith('{') && body.endsWith('}'))) {
                    // a proxy without admin behind it, or still the web server that shows the progress of the update
                    return;
                }
                if (this.interval) {
                    clearInterval(this.interval);
                }
                this.interval = null;
                this.setState({ upAgain: true });
            } catch {
                // ignore, it will throw until admin is reachable
            }
        }, 1_000);
    }

    render(): JSX.Element {
        return (
            <Dialog
                onClose={(e, reason) => {
                    if (reason !== 'escapeKeyDown' && reason !== 'backdropClick') {
                        this.props.onClose();
                    }
                }}
                open={!0}
                maxWidth="lg"
                fullWidth
            >
                <DialogTitle>{I18n.t('Updating %s...', 'admin')}</DialogTitle>
                <DialogContent style={{ height: 400, padding: '0 20px', overflow: 'hidden' }}>
                    {(!this.state.response || this.state.response.running) && !this.state.error ? (
                        <LinearProgress />
                    ) : null}
                    {this.state.response || this.state.error ? (
                        <textarea
                            ref={this.textareaRef}
                            style={{
                                width: '100%',
                                height: '100%',
                                resize: 'none',
                                background: this.props.themeType === 'dark' ? '#000' : '#fff',
                                color: this.props.themeType === 'dark' ? '#EEE' : '#111',
                                boxSizing: 'border-box',
                                fontFamily:
                                    'Consolas,Monaco,Lucida Console,Liberation Mono,DejaVu Sans Mono,Bitstream Vera Sans Mono,Courier New, monospace',
                                border: this.state.response?.success
                                    ? '2px solid green'
                                    : this.state.error ||
                                        (this.state.response &&
                                            !this.state.response.running &&
                                            !this.state.response.success)
                                      ? '2px solid red'
                                      : undefined,
                            }}
                            value={
                                this.state.error
                                    ? this.state.error
                                    : this.state.response?.stderr?.length
                                      ? this.state.response.stderr.join('\n')
                                      : this.state.response?.stdout?.join('\n')
                            }
                            readOnly
                        />
                    ) : null}
                </DialogContent>
                <DialogActions>
                    <FormControlLabel
                        style={{ marginLeft: 0, marginRight: 'auto' }}
                        control={
                            <Checkbox
                                checked={this.state.autoReload}
                                onChange={(_e, autoReload) => {
                                    (window._localStorage || window.localStorage).setItem(
                                        AUTO_RELOAD_KEY,
                                        autoReload ? 'true' : 'false',
                                    );
                                    this.setState({ autoReload });
                                }}
                            />
                        }
                        label={I18n.t('Reload after update')}
                    />
                    <Button
                        // loading={this.state.response?.success && !this.state.upAgain}
                        variant="contained"
                        disabled={this.state.starting || (!this.state.error && !this.state.upAgain)}
                        onClick={() => {
                            if (this.state.response?.success) {
                                window.location.reload();
                            }
                            this.props.onClose();
                        }}
                        color={this.state.response?.success ? 'primary' : 'grey'}
                        startIcon={this.state.response?.success ? <ReloadIcon /> : <CloseIcon />}
                    >
                        {this.state.response?.success && !this.state.upAgain ? (
                            <CircularProgress />
                        ) : this.state.response?.success ? (
                            `${I18n.t('Reload')}${this.state.reloadIn === null ? '' : ` (${this.state.reloadIn})`}`
                        ) : (
                            I18n.t('Close')
                        )}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }
}

export default AdminUpdater;
