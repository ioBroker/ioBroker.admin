import React, { Component, type JSX } from 'react';
import {
    Alert,
    Box,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Typography,
} from '@mui/material';
import { Close as CloseIcon, RestartAlt as RestartAltIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import { type OsUpdatesSocket, sendToHostAsync } from '@/helpers/osUpdates';
import { HostIcon } from '@/components/EntityIcon';

/** How long admin waits for the answer of `rebootSystem`: the controller checks sudo first */
const REBOOT_ANSWER_TIMEOUT_MS = 20_000;

interface SystemRebootDialogProps {
    /** Connection to the backend */
    socket: OsUpdatesSocket & Pick<AdminConnection, 'getCompactHosts'>;
    /** ID of the host, e.g. `system.host.raspi` */
    hostId: string;
    /** Its name to show */
    hostName: string;
    /** What needs the restart, to show */
    packages?: string[];
    t: Translate;
    onClose: () => void;
}

interface SystemRebootDialogState {
    /** The command is sent and not answered yet */
    sending: boolean;
    /** The host restarts */
    done: boolean;
    error: string;
}

/**
 * Asks before the system of a host is restarted, then asks js-controller to restart it (host command `rebootSystem`)
 */
export default class SystemRebootDialog extends Component<SystemRebootDialogProps, SystemRebootDialogState> {
    private mounted = false;

    constructor(props: SystemRebootDialogProps) {
        super(props);
        this.state = { sending: false, done: false, error: '' };
    }

    componentDidMount(): void {
        this.mounted = true;
    }

    componentWillUnmount(): void {
        this.mounted = false;
    }

    async reboot(): Promise<void> {
        this.setState({ sending: true, error: '' });
        let error = '';
        try {
            const answer = await sendToHostAsync<{ success: boolean; error?: string } | null>(
                this.props.socket,
                this.props.hostId,
                'rebootSystem',
                null,
                REBOOT_ANSWER_TIMEOUT_MS,
            );
            if (!answer?.success) {
                error = answer?.error || this.props.t('The host did not answer');
            }
        } catch (e) {
            error =
                (e as Error).message === 'timeout'
                    ? this.props.t('The host did not answer')
                    : (e as Error).message || String(e);
        }
        if (this.mounted) {
            this.setState({ sending: false, done: !error, error });
        }
    }

    render(): JSX.Element {
        const { t } = this.props;
        return (
            <Dialog
                open={!0}
                maxWidth="sm"
                fullWidth
                onClose={() => !this.state.sending && this.props.onClose()}
            >
                <DialogTitle>
                    <HostIcon
                        socket={this.props.socket}
                        host={this.props.hostId}
                        size={28}
                    />
                    {t('Restart the system of %s', this.props.hostName)}
                </DialogTitle>
                <DialogContent>
                    {this.state.done ? (
                        <Alert severity="success">{t('The system restarts. ioBroker is back in a few minutes.')}</Alert>
                    ) : (
                        <>
                            <Typography sx={{ mb: 1 }}>
                                {t(
                                    'ioBroker and all adapters on this host stop and start again with the system. Meanwhile it cannot be reached, also not the admin if it runs on this host.',
                                )}
                            </Typography>
                            {this.props.packages?.length ? (
                                <Typography
                                    variant="body2"
                                    color="textSecondary"
                                    sx={{ mb: 1, wordBreak: 'break-word' }}
                                >
                                    {t('Needed by: %s', this.props.packages.join(', '))}
                                </Typography>
                            ) : null}
                            {this.state.sending ? (
                                <Box sx={{ display: 'flex', justifyContent: 'center', my: 1 }}>
                                    <CircularProgress size={28} />
                                </Box>
                            ) : null}
                            {this.state.error ? <Alert severity="error">{this.state.error}</Alert> : null}
                        </>
                    )}
                </DialogContent>
                <DialogActions>
                    {!this.state.done ? (
                        <Button
                            variant="contained"
                            color="error"
                            disabled={this.state.sending}
                            startIcon={<RestartAltIcon />}
                            onClick={() => void this.reboot()}
                        >
                            {t('Restart system')}
                        </Button>
                    ) : null}
                    <Button
                        variant="contained"
                        color="grey"
                        disabled={this.state.sending}
                        startIcon={<CloseIcon />}
                        onClick={() => this.props.onClose()}
                    >
                        {this.state.done ? t('Close') : t('Cancel')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }
}
