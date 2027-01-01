import React, { createRef, Component, type JSX } from 'react';

import {
    Grid,
    FormControlLabel,
    Checkbox,
    TextField,
    Paper,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    Tooltip,
    FormHelperText,
    FormGroup,
    Switch,
    LinearProgress,
    Box,
} from '@mui/material';

import { DialogConfirm, type IobTheme, type Translate } from '@iobroker/gui-components';

import { type AdminConnection } from '@iobroker/socket-client';

import { listToText, textToHost, textToPort } from './databaseSettings';

const styles: Record<string, any> = {
    paper: {
        height: '100%',
        maxHeight: '100%',
        maxWidth: '100%',
        overflow: 'auto',
        padding: 8,
    },
    controlItem: {
        width: 400,
        marginBottom: 16,
        marginRight: 8,
        marginLeft: 8,
    },
    dangerZone: {
        backgroundColor: 'rgba(255, 165, 0, 0.05)',
        border: '2px solid rgba(255, 165, 0)',
        marginBottom: 8,
    },
    dangerZoneHeader: {
        background: 'rgba(255, 165, 0)',
        color: '#FFF',
        paddingLeft: 16,
        paddingTop: 4,
        paddingBottom: 4,
        marginTop: -1,
        marginLeft: -1,
    },
    warning: (theme: IobTheme) => ({
        p: 1,
        fontSize: 14,
        color: theme.palette.mode === 'dark' ? '#ffa500' : '#b17200',
    }),
};

const DEFAULT_PORT = 9001;

const DEFAULT_JSONL_OPTIONS = {
    autoCompress: {
        sizeFactor: 2,
        sizeFactorMinimumSize: 25000,
    },
    throttleFS: {
        intervalMs: 60000,
        maxBufferedCommands: 1000,
    },
};

export interface SettingsObjects {
    type?: 'file' | 'jsonl' | 'redis';
    host?: string | string[];
    port?: number | number[];
    pass?: string;
    connectTimeout?: number;
    writeFileInterval?: number;
    dataDir?: string;
    options?: {
        auth_pass: string | null;
        retry_max_delay: number;
        retry_max_count: number;
        db: number;
        family: number;
    };
    backup?: {
        disabled: boolean;
        files: number;
        hours: number;
        period: number;
        path: string;
    };
    jsonlOptions?: {
        autoCompress: {
            sizeFactor: number;
            sizeFactorMinimumSize: number;
        };
        throttleFS: {
            intervalMs: number;
            maxBufferedCommands: number;
        };
    };
    noFileCache?: boolean;
}

interface BaseSettingsObjectsProps {
    t: Translate;
    onChange: (settings: SettingsObjects) => void;
    settings: SettingsObjects;
    /** The settings as they were read, also those that this form does not know */
    original: SettingsObjects;
    currentHost: string;
    socket: AdminConnection;
}

interface BaseSettingsObjectsState {
    type: 'file' | 'jsonl' | 'redis';
    host: string;
    port: number | string;
    connectTimeout: number | string;
    writeFileInterval: number | string;
    dataDir: string;
    options_auth_pass: string;
    options_retry_max_delay: number | string;
    options_retry_max_count: number | string;
    options_db: number | string;
    options_family: number | string;
    backup_disabled: boolean;
    backup_files: number | string;
    backup_hours: number | string;
    backup_period: number | string;
    backup_path: string;
    jsonlOptions_autoCompress_sizeFactor: number | string;
    jsonlOptions_autoCompress_sizeFactorMinimumSize: number | string;
    jsonlOptions_throttleFS_intervalMs: number | string;
    jsonlOptions_throttleFS_maxBufferedCommands: number | string;
    textIP: boolean;
    IPs: string[];
    loading: boolean;
    showWarningDialog: boolean;
    toConfirmType: '' | 'file' | 'jsonl' | 'redis';
    originalDBType: 'file' | 'jsonl' | 'redis';
    noFileCache: boolean;
}

export default class BaseSettingsObjects extends Component<BaseSettingsObjectsProps, BaseSettingsObjectsState> {
    private focusRef: React.RefObject<HTMLInputElement | null>;

    constructor(props: BaseSettingsObjectsProps) {
        super(props);

        const settings: SettingsObjects = this.props.settings || {};
        settings.options ||= {
            auth_pass: '',
            retry_max_delay: 2000,
            retry_max_count: 19,
            db: 0,
            family: 0,
        };
        settings.backup ||= {
            disabled: false,
            files: 24,
            hours: 48,
            period: 120,
            path: '',
        };
        settings.jsonlOptions ||= DEFAULT_JSONL_OPTIONS;
        settings.jsonlOptions.autoCompress ||= DEFAULT_JSONL_OPTIONS.autoCompress;
        settings.jsonlOptions.throttleFS ||= DEFAULT_JSONL_OPTIONS.throttleFS;

        this.state = {
            type: settings.type || 'file',
            host: listToText(settings.host || '127.0.0.1'),
            // 0 means that the host is the path of a unix socket
            port: listToText(settings.port ?? DEFAULT_PORT),
            connectTimeout: settings.connectTimeout || 2000,
            writeFileInterval: settings.writeFileInterval || 5000,
            dataDir: settings.dataDir || '',
            options_auth_pass: settings.options.auth_pass || settings.pass || '',
            options_retry_max_delay: settings.options.retry_max_delay || 2000,
            options_retry_max_count: settings.options.retry_max_count || 19,
            options_db: settings.options.db || 0,
            options_family: settings.options.family || 0,
            backup_disabled: settings.backup.disabled || false,
            backup_files: settings.backup.files || 24,
            backup_hours: settings.backup.hours || 48,
            backup_period: settings.backup.period || 120,
            backup_path: settings.backup.path || '',
            jsonlOptions_autoCompress_sizeFactor: settings.jsonlOptions.autoCompress.sizeFactor || 2,
            jsonlOptions_autoCompress_sizeFactorMinimumSize:
                settings.jsonlOptions.autoCompress.sizeFactorMinimumSize || 25000,
            jsonlOptions_throttleFS_intervalMs: settings.jsonlOptions.throttleFS.intervalMs || 60000,
            jsonlOptions_throttleFS_maxBufferedCommands: settings.jsonlOptions.throttleFS.maxBufferedCommands || 100,
            textIP: BaseSettingsObjects.calculateTextIP(listToText(settings.host || '127.0.0.1')),

            IPs: ['0.0.0.0', '127.0.0.1'],
            loading: true,
            showWarningDialog: false,
            toConfirmType: '',
            originalDBType: this.props.original.type || 'file',
            noFileCache: settings.noFileCache || false,
        };

        this.focusRef = createRef();
    }

    private static calculateTextIP(host: string, IPs?: string[]): boolean {
        // Check if host contains non-IP characters (domain names) or multiple IPs
        const hasNonIPChars = !!host.match(/[^.\d]/) || host.includes(',');

        // If it looks like a domain or multiple IPs, enable text input
        if (hasNonIPChars) {
            return true;
        }

        // If we have the IPs array and it's a single IP address but not in the available IPs list, enable text input
        if (IPs) {
            return !IPs.includes(host);
        }

        // Initial state: for simple IP addresses, default to false (will be recalculated in componentDidMount)
        return false;
    }

    componentDidMount(): void {
        void this.props.socket.getIpAddresses(this.props.currentHost).then(_IPs => {
            const IPs = [..._IPs];
            if (!IPs.includes('0.0.0.0')) {
                IPs.push('0.0.0.0');
            }
            if (!IPs.includes('127.0.0.1')) {
                IPs.push('127.0.0.1');
            }
            const textIP = BaseSettingsObjects.calculateTextIP(this.state.host, IPs);
            this.setState(
                { IPs, loading: false, textIP },
                () => this.focusRef.current && this.focusRef.current.focus(),
            );
        });
    }

    componentDidUpdate(prevProps: BaseSettingsObjectsProps): void {
        // Recalculate textIP if the settings change
        if (prevProps.settings !== this.props.settings) {
            const settings: SettingsObjects = this.props.settings || {};
            const newHost = listToText(settings.host || '127.0.0.1');

            // not while a list is typed: "a," and "a, b" are the hosts "a" and "a,b"
            if (newHost !== listToText(this.getHost())) {
                const textIP = BaseSettingsObjects.calculateTextIP(newHost, this.state.IPs);
                this.setState({ host: newHost, textIP });
            }
        }
    }

    private getHost(): string | string[] {
        return textToHost(this.state.host, this.state.type);
    }

    onChange(): void {
        // Keep what this form does not know, e.g. `sentinelName` or `options.sentinelPassword`
        const known: SettingsObjects = { ...this.props.original };
        // the form shows it as `options.auth_pass` and stores it there
        delete known.pass;
        if (this.state.type !== this.state.originalDBType) {
            // they tell how to connect to the other type, e.g. with TLS to a Redis
            delete known.options;
        }

        const settings = {
            ...known,
            type: this.state.type,
            host: this.getHost(),
            port: textToPort(String(this.state.port)),
            noFileCache: this.state.noFileCache,
            connectTimeout: parseInt(this.state.connectTimeout as string, 10),
            writeFileInterval: parseInt(this.state.writeFileInterval as string, 10),
            dataDir: this.state.dataDir,
            options: {
                ...known.options,
                auth_pass: this.state.options_auth_pass || null,
                retry_max_delay: parseInt(this.state.options_retry_max_delay as string, 10),
                retry_max_count: parseInt(this.state.options_retry_max_count as string, 10),
                db: parseInt(this.state.options_db as string, 10),
                family: parseInt(this.state.options_family as string, 10),
            },
            backup: {
                ...known.backup,
                disabled: this.state.backup_disabled,
                files: parseInt(this.state.backup_files as string, 10),
                hours: parseInt(this.state.backup_hours as string, 10),
                period: parseInt(this.state.backup_period as string, 10),
                path: this.state.backup_path,
            },
            jsonlOptions: {
                ...known.jsonlOptions,
                autoCompress: {
                    ...known.jsonlOptions?.autoCompress,
                    sizeFactor: parseInt(this.state.jsonlOptions_autoCompress_sizeFactor as string, 10),
                    sizeFactorMinimumSize: parseInt(
                        this.state.jsonlOptions_autoCompress_sizeFactorMinimumSize as string,
                        10,
                    ),
                },
                throttleFS: {
                    ...known.jsonlOptions?.throttleFS,
                    intervalMs: parseInt(this.state.jsonlOptions_throttleFS_intervalMs as string, 10),
                    maxBufferedCommands: parseInt(this.state.jsonlOptions_throttleFS_maxBufferedCommands as string, 10),
                },
            },
        };

        if (settings.jsonlOptions.autoCompress.sizeFactor < 2) {
            settings.jsonlOptions.autoCompress.sizeFactor = 2;
        }

        if (settings.jsonlOptions.autoCompress.sizeFactorMinimumSize < 0) {
            settings.jsonlOptions.autoCompress.sizeFactorMinimumSize = 0;
        }

        if (settings.jsonlOptions.throttleFS.intervalMs < 0) {
            settings.jsonlOptions.throttleFS.intervalMs = 0;
        }

        if (settings.jsonlOptions.throttleFS.maxBufferedCommands < 0) {
            settings.jsonlOptions.throttleFS.maxBufferedCommands = 0;
        }

        this.props.onChange(settings);
    }

    renderWarning(): JSX.Element | null {
        if (this.state.showWarningDialog) {
            return (
                <DialogConfirm
                    title={this.props.t('Please confirm')}
                    text={this.props.t('switch_db_note')}
                    onClose={(result: boolean) => {
                        if (result) {
                            let port;

                            if (this.state.toConfirmType === 'redis') {
                                port = 6379;
                            } else {
                                port = DEFAULT_PORT;
                            }
                            this.setState(
                                { type: this.state.toConfirmType || 'file', showWarningDialog: false, port },
                                () => this.onChange(),
                            );
                        } else {
                            this.setState({ showWarningDialog: false });
                        }
                    }}
                />
            );
        }
        return null;
    }

    render(): JSX.Element {
        return (
            <Paper style={styles.paper}>
                {this.state.loading ? <LinearProgress /> : null}
                {this.renderWarning()}
                <Grid style={{ ...styles.gridSettings, ...styles.dangerZone }}>
                    <h3
                        style={styles.dangerZoneHeader}
                        title={this.props.t('Invalid settings in these fields could lead to dead host')}
                    >
                        {this.props.t('Danger zone')}
                    </h3>
                    <Box
                        component="p"
                        sx={styles.warning}
                    >
                        {this.props.t('base_settings_hint')}
                    </Box>
                    <Grid
                        container
                        sx={{ flexDirection: 'column' }}
                    >
                        <Grid>
                            <Tooltip
                                title={this.props.t('switch_db_tooltip')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <FormControl
                                    style={styles.controlItem}
                                    variant="standard"
                                >
                                    <InputLabel>{this.props.t('Type')}</InputLabel>
                                    <Select
                                        variant="standard"
                                        value={this.state.type}
                                        onChange={e => {
                                            if (e.target.value !== this.state.originalDBType) {
                                                this.setState({
                                                    toConfirmType: e.target.value as '' | 'file' | 'jsonl' | 'redis',
                                                    showWarningDialog: true,
                                                });
                                            } else {
                                                // back to the database that is used
                                                const port = listToText(this.props.original.port ?? DEFAULT_PORT);
                                                this.setState({ type: e.target.value, port }, () => this.onChange());
                                            }
                                        }}
                                    >
                                        <MenuItem value="jsonl">JSON Lines</MenuItem>
                                        <MenuItem value="file">{this.props.t('File')}</MenuItem>
                                        <MenuItem value="redis">Redis</MenuItem>
                                    </Select>
                                </FormControl>
                            </Tooltip>
                        </Grid>

                        <Grid style={{ paddingLeft: 8 }}>
                            <FormControlLabel
                                control={
                                    <Switch
                                        checked={this.state.textIP}
                                        onChange={e =>
                                            this.setState({ textIP: e.target.checked }, () => this.onChange())
                                        }
                                    />
                                }
                                label={this.props.t('IP is domain or more than one address')}
                            />
                        </Grid>

                        <Grid>
                            {this.state.textIP ? (
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.host}
                                    type="text"
                                    onChange={e => this.setState({ host: e.target.value }, () => this.onChange())}
                                    label={this.props.t('Bind IP address')}
                                    helperText={this.props.t('You can enter more than one address divided by comma')}
                                />
                            ) : (
                                <FormControl
                                    style={styles.controlItem}
                                    variant="standard"
                                >
                                    <InputLabel>{this.props.t('Bind IP address')}</InputLabel>
                                    <Select
                                        variant="standard"
                                        value={this.state.host}
                                        onChange={e => this.setState({ host: e.target.value }, () => this.onChange())}
                                    >
                                        {this.state.IPs.map(ip => (
                                            <MenuItem
                                                key={ip}
                                                value={ip}
                                            >
                                                {ip === '0.0.0.0' ? `0.0.0.0 [${this.props.t('All addresses')}]` : ip}
                                            </MenuItem>
                                        ))}
                                    </Select>
                                </FormControl>
                            )}
                        </Grid>

                        <Grid>
                            <TextField
                                variant="standard"
                                style={styles.controlItem}
                                value={this.state.port}
                                // the Sentinels may have different ports
                                type={`${this.state.host}${this.state.port}`.includes(',') ? 'text' : 'number'}
                                slotProps={{ htmlInput: { min: 1, max: 65535 } }}
                                onChange={e => this.setState({ port: e.target.value }, () => this.onChange())}
                                label={this.props.t('Port')}
                            />
                        </Grid>

                        {this.state.type === 'file' || this.state.type === 'jsonl' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.dataDir}
                                    helperText={this.props.t('Optional. Always relative to iobroker.js-controller/')}
                                    onChange={e => this.setState({ dataDir: e.target.value }, () => this.onChange())}
                                    label={this.props.t('Directory path')}
                                />
                            </Grid>
                        ) : null}

                        <Grid>
                            <TextField
                                variant="standard"
                                style={styles.controlItem}
                                value={this.state.options_auth_pass}
                                type="password"
                                helperText={this.props.t('Optional')}
                                slotProps={{
                                    input: {
                                        autoComplete: 'new-password',
                                    },
                                    htmlInput: {
                                        autoComplete: 'off',
                                    },
                                }}
                                autoComplete="off"
                                onChange={e =>
                                    this.setState({ options_auth_pass: e.target.value }, () => this.onChange())
                                }
                                label={
                                    this.state.type === 'redis'
                                        ? this.props.t('Redis password')
                                        : this.props.t('Connection password')
                                }
                            />
                        </Grid>
                    </Grid>
                </Grid>
                <Grid style={styles.gridSettings}>
                    <Grid
                        container
                        sx={{ flexDirection: 'column' }}
                    >
                        {this.state.type === 'file' || this.state.type === 'jsonl' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.connectTimeout}
                                    helperText={this.props.t('ms')}
                                    type="number"
                                    slotProps={{ htmlInput: { min: 200 } }}
                                    onChange={e =>
                                        this.setState({ connectTimeout: e.target.value }, () => this.onChange())
                                    }
                                    label={this.props.t('Connect timeout')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'file' || this.state.type === 'jsonl' ? (
                            <Grid>
                                <FormControl
                                    component="fieldset"
                                    variant="standard"
                                    style={styles.controlItem}
                                >
                                    <FormGroup>
                                        <FormControlLabel
                                            control={
                                                <Checkbox
                                                    checked={this.state.noFileCache}
                                                    onChange={e =>
                                                        this.setState({ noFileCache: e.target.checked }, () =>
                                                            this.onChange(),
                                                        )
                                                    }
                                                />
                                            }
                                            label={this.props.t('No file cache')}
                                        />
                                    </FormGroup>
                                    <FormHelperText>
                                        {this.props.t(
                                            'Always read files from disk and do not cache them in RAM. Used for debugging.',
                                        )}
                                    </FormHelperText>
                                </FormControl>
                            </Grid>
                        ) : null}

                        {this.state.type === 'file' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.writeFileInterval}
                                    helperText={this.props.t('How often the data from RAM will be saved on disk in ms')}
                                    type="number"
                                    slotProps={{ htmlInput: { min: 200 } }}
                                    onChange={e =>
                                        this.setState({ writeFileInterval: e.target.value }, () => this.onChange())
                                    }
                                    label={this.props.t('Store file interval')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'redis' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.options_retry_max_delay}
                                    type="number"
                                    helperText={this.props.t('Maximum delay between connection attempts')}
                                    onChange={e =>
                                        this.setState({ options_retry_max_delay: e.target.value }, () =>
                                            this.onChange(),
                                        )
                                    }
                                    label={this.props.t('Retry maximum delay')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'redis' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.options_retry_max_count}
                                    type="number"
                                    helperText={this.props.t('Maximum number of connection retries')}
                                    onChange={e =>
                                        this.setState({ options_retry_max_count: e.target.value }, () =>
                                            this.onChange(),
                                        )
                                    }
                                    label={this.props.t('Retry maximum count')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'redis' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.options_db}
                                    type="number"
                                    helperText={this.props.t('Used for sentinels')}
                                    onChange={e => this.setState({ options_db: e.target.value }, () => this.onChange())}
                                    label={this.props.t('DB number')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'redis' ? (
                            <Grid>
                                <FormControl
                                    style={styles.controlItem}
                                    variant="standard"
                                >
                                    <InputLabel>{this.props.t('Family number')}</InputLabel>
                                    <Select
                                        variant="standard"
                                        value={this.state.options_family}
                                        onChange={e =>
                                            this.setState({ options_family: e.target.value }, () => this.onChange())
                                        }
                                    >
                                        <MenuItem value={0}>auto</MenuItem>
                                        <MenuItem value={4}>IPv4</MenuItem>
                                        <MenuItem value={6}>IPv6</MenuItem>
                                    </Select>
                                    <FormHelperText>{this.props.t('Used for sentinels')}</FormHelperText>
                                </FormControl>
                            </Grid>
                        ) : null}

                        {this.state.type === 'jsonl' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.jsonlOptions_autoCompress_sizeFactor}
                                    type="number"
                                    slotProps={{ htmlInput: { min: 2 } }}
                                    helperText={this.props.t(
                                        'The JSONL DB is append-only and will contain unnecessary entries after a while.',
                                    )}
                                    onChange={e =>
                                        this.setState({ jsonlOptions_autoCompress_sizeFactor: e.target.value }, () =>
                                            this.onChange(),
                                        )
                                    }
                                    label={this.props.t('Auto-compress size factor')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'jsonl' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.jsonlOptions_autoCompress_sizeFactorMinimumSize}
                                    type="number"
                                    slotProps={{ htmlInput: { min: 0 } }}
                                    helperText={this.props.t(
                                        'It will be compressed when the uncompressed size is >= size * sizeFactor AND >= sizeFactorMinimumSize',
                                    )}
                                    onChange={e =>
                                        this.setState(
                                            { jsonlOptions_autoCompress_sizeFactorMinimumSize: e.target.value },
                                            () => this.onChange(),
                                        )
                                    }
                                    label={this.props.t('Auto-compress size factor minimum size')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'jsonl' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.jsonlOptions_throttleFS_intervalMs}
                                    type="number"
                                    slotProps={{ htmlInput: { min: 0 } }}
                                    helperText={this.props.t(
                                        'Write to the database file no more than every X milliseconds',
                                    )}
                                    onChange={e =>
                                        this.setState({ jsonlOptions_throttleFS_intervalMs: e.target.value }, () =>
                                            this.onChange(),
                                        )
                                    }
                                    label={this.props.t('Minimal write interval')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'jsonl' ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.jsonlOptions_throttleFS_maxBufferedCommands}
                                    type="number"
                                    slotProps={{ htmlInput: { min: 0 } }}
                                    helperText={this.props.t(
                                        'Force writing after this many changes have been buffered. This reduces memory consumption and data loss in case of a crash',
                                    )}
                                    onChange={e =>
                                        this.setState(
                                            { jsonlOptions_throttleFS_maxBufferedCommands: e.target.value },
                                            () => this.onChange(),
                                        )
                                    }
                                    label={this.props.t('Maximum changes before write')}
                                />
                            </Grid>
                        ) : null}

                        {this.state.type === 'file' || this.state.type === 'jsonl' ? (
                            <Grid>
                                <FormControl
                                    component="fieldset"
                                    style={styles.controlItem}
                                    variant="standard"
                                >
                                    <FormGroup>
                                        <FormControlLabel
                                            control={
                                                <Checkbox
                                                    checked={this.state.backup_disabled}
                                                    onChange={e =>
                                                        this.setState({ backup_disabled: e.target.checked }, () =>
                                                            this.onChange(),
                                                        )
                                                    }
                                                />
                                            }
                                            label={this.props.t('No on-the-fly backup')}
                                        />
                                    </FormGroup>
                                    <FormHelperText>
                                        {this.props.t('A backup of the database file will be created on every write.')}
                                    </FormHelperText>
                                </FormControl>
                            </Grid>
                        ) : null}

                        {(this.state.type === 'file' || this.state.type === 'jsonl') && !this.state.backup_disabled ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.backup_files}
                                    type="number"
                                    helperText={this.props.t(
                                        'Minimal number of backup files, after the deletion will be executed according to the backup time settings',
                                    )}
                                    onChange={e =>
                                        this.setState({ backup_files: e.target.value }, () => this.onChange())
                                    }
                                    label={this.props.t('Number of files')}
                                />
                            </Grid>
                        ) : null}

                        {(this.state.type === 'file' || this.state.type === 'jsonl') && !this.state.backup_disabled ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.backup_hours}
                                    type="number"
                                    helperText={this.props.t(
                                        'All backups older than these hours will be deleted, but only if the number of files is greater than of the files number',
                                    )}
                                    onChange={e =>
                                        this.setState({ backup_hours: e.target.value }, () => this.onChange())
                                    }
                                    label={this.props.t('Backup hours')}
                                />
                            </Grid>
                        ) : null}

                        {(this.state.type === 'file' || this.state.type === 'jsonl') && !this.state.backup_disabled ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.backup_period}
                                    type="number"
                                    helperText={this.props.t(
                                        'By default the backup is every 2 hours. Time is in minutes. To disable backup set the value to 0',
                                    )}
                                    onChange={e =>
                                        this.setState({ backup_period: e.target.value }, () => this.onChange())
                                    }
                                    label={this.props.t('How often')}
                                />
                            </Grid>
                        ) : null}

                        {(this.state.type === 'file' || this.state.type === 'jsonl') && !this.state.backup_disabled ? (
                            <Grid>
                                <TextField
                                    variant="standard"
                                    style={styles.controlItem}
                                    value={this.state.backup_path}
                                    helperText={this.props.t(
                                        'Absolute path to backup directory or empty to backup in data directory. Leave it empty for default storage place.',
                                    )}
                                    onChange={e =>
                                        this.setState({ backup_path: e.target.value }, () => this.onChange())
                                    }
                                    label={this.props.t('Path')}
                                />
                            </Grid>
                        ) : null}
                    </Grid>
                </Grid>
            </Paper>
        );
    }
}
