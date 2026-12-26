import React, { createRef, Component, type JSX } from 'react';

import { Grid, FormControlLabel, Checkbox, TextField, Paper } from '@mui/material';

import { type AdminConnection, type Translate } from '@iobroker/gui-components';

const styles: Record<string, React.CSSProperties> = {
    paper: {
        height: '100%',
        maxHeight: '100%',
        maxWidth: '100%',
        overflow: 'auto',
        padding: 8,
    },
    controlItem: {
        width: 'calc(100% - 16px)',
        marginBottom: 16,
        marginRight: 8,
        marginLeft: 8,
    },
    RAM: {
        width: 400,
        marginRight: 8,
    },
};

export interface MultihostSettings {
    enabled?: boolean;
    secure?: boolean;
    password?: string;
}

interface BaseSettingsMultihostProps {
    t: Translate;
    onChange: (settings: MultihostSettings) => void;
    settings: MultihostSettings;
    socket: AdminConnection;
}

interface BaseSettingsMultihostState {
    enabled: boolean;
    secure: boolean;
    password?: string;
}

export default class BaseSettingsMultihost extends Component<BaseSettingsMultihostProps, BaseSettingsMultihostState> {
    private focusRef: React.RefObject<HTMLInputElement | null>;

    constructor(props: BaseSettingsMultihostProps) {
        super(props);

        const settings: MultihostSettings = this.props.settings || {};

        this.state = {
            enabled: settings.enabled || false,
            secure: settings.secure ?? true,
            password: '',
        };

        if (settings.password) {
            void this.props.socket
                .decrypt(settings.password)
                .then((plainPass: string) => this.setState({ password: plainPass }));
        }

        this.focusRef = createRef();
    }

    componentDidMount(): void {
        this.focusRef.current?.focus();
    }

    onChange(): void {
        const newState: MultihostSettings = {
            // keep what this form does not know, e.g. `persist` and `pairing`
            ...this.props.settings,
            enabled: this.state.enabled,
            secure: this.state.secure,
        };
        delete newState.password;

        if (this.state.password) {
            void this.props.socket.encrypt(this.state.password).then((encodedPass: string) => {
                newState.password = encodedPass;
                this.props.onChange(newState);
            });
        } else {
            this.props.onChange(newState);
        }
    }

    render(): JSX.Element {
        return (
            <Paper style={styles.paper}>
                <form
                    style={styles.form}
                    noValidate
                    autoComplete="off"
                    // see ObjectBrowserValue: without it, ENTER reloads the whole GUI
                    onSubmit={e => e.preventDefault()}
                >
                    <Grid style={styles.gridSettings}>
                        <Grid
                            container
                            sx={{ flexDirection: 'column' }}
                        >
                            <Grid style={styles.controlItem}>
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={this.state.enabled}
                                            onChange={e =>
                                                this.setState({ enabled: e.target.checked }, () => this.onChange())
                                            }
                                        />
                                    }
                                    label={this.props.t('Allow slave connections')}
                                />
                                <div>
                                    {this.props.t(
                                        'When activated this host can be discovered by other iobroker installations in your network to become the master of a multihost system.',
                                    )}
                                </div>
                            </Grid>
                            <Grid style={styles.controlItem}>
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={this.state.secure}
                                            onChange={e =>
                                                this.setState({ secure: e.target.checked }, () => this.onChange())
                                            }
                                        />
                                    }
                                    label={this.props.t('With password')}
                                />
                                <div>{this.props.t('Ask password by connection establishment')}</div>
                            </Grid>
                            {this.state.secure ? (
                                <Grid>
                                    <TextField
                                        variant="standard"
                                        label={this.props.t('Multi-host password')}
                                        style={styles.controlItem}
                                        value={this.state.password}
                                        type="password"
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
                                            this.setState({ password: e.target.value }, () => this.onChange())
                                        }
                                    />
                                </Grid>
                            ) : null}
                        </Grid>
                    </Grid>
                </form>
            </Paper>
        );
    }
}
