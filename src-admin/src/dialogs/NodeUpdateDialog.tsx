import React, { type JSX } from 'react';
import semver from 'semver';
import {
    Box,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Link,
    Typography,
} from '@mui/material';
import { Close as CloseIcon, Refresh as RefreshIcon } from '@mui/icons-material';

import { type AdminConnection, I18n } from '@iobroker/gui-components';
import { HostIcon } from '@/components/EntityIcon';

/** Describes the upgrade to a new major version, which this dialog does not do */
const NODE_UPDATE_DOCS_URL = 'https://www.iobroker.com/docs/install/updatenode.md';

interface NodeUpdateDialogProps {
    /** Called when user closes dialog */
    onClose: () => void;
    /** The socket connection */
    socket: AdminConnection;
    /** The host id of the host to upgrade node.js on */
    hostId: string;
    /** The node.js version installed on the host */
    installedVersion: string;
    /** The node.js version to upgrade to */
    // version: string;
}

interface NodeUpdateDialogState {
    /** If update is in progress */
    inProgress: boolean;
    /** Result from controller */
    success: boolean;
    /** Error from controller */
    error: string;
    /** If execution finished */
    finished: boolean;
}

export default class NodeUpdateDialog extends React.Component<NodeUpdateDialogProps, NodeUpdateDialogState> {
    constructor(props: NodeUpdateDialogProps) {
        super(props);

        this.state = {
            inProgress: false,
            success: false,
            error: '',
            finished: false,
        };
    }

    /**
     * Render the element
     */
    render(): JSX.Element {
        return (
            <Dialog
                open={!0}
                maxWidth="lg"
                fullWidth
            >
                <DialogTitle>
                    <HostIcon
                        socket={this.props.socket}
                        host={this.props.hostId}
                        size={28}
                    />
                    {I18n.t('Node.js upgrade')}
                </DialogTitle>
                <DialogContent style={{ minHeight: 100, padding: '0 24px' }}>
                    {!this.state.finished ? (
                        <>
                            <Typography>
                                {I18n.t(
                                    'Performing this update will restart the js-controller afterwards! Node.js will be updated to the newest available version within the installed major version %s, not to a new major version.',
                                    semver.major(this.props.installedVersion),
                                )}
                            </Typography>
                            <Typography sx={{ mt: 1 }}>
                                {I18n.t('An upgrade to a new major version is described here:')}{' '}
                                <Link
                                    href={NODE_UPDATE_DOCS_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    sx={{ overflowWrap: 'anywhere' }}
                                >
                                    {NODE_UPDATE_DOCS_URL}
                                </Link>
                            </Typography>
                        </>
                    ) : null}
                    {this.state.inProgress ? (
                        // hidden: the corners of the turning progress would show a scrollbar
                        <Box sx={{ display: 'flex', justifyContent: 'center', overflow: 'hidden', mt: 1 }}>
                            <CircularProgress />
                        </Box>
                    ) : null}
                    {this.state.success ? (
                        <Typography>{I18n.t('Node.js update successful, restarting controller now!')}</Typography>
                    ) : null}
                    {this.state.error ? (
                        <Typography sx={{ color: 'red' }}>
                            {I18n.t('Node.js update failed: %s', this.state.error)}
                        </Typography>
                    ) : null}
                </DialogContent>
                <DialogActions>
                    <Button
                        disabled={this.state.inProgress || this.state.finished}
                        color="primary"
                        variant="contained"
                        startIcon={<RefreshIcon />}
                        onClick={() => this.updateNodeJsVersion()}
                    >
                        {I18n.t('Upgrade')}
                    </Button>
                    <Button
                        disabled={this.state.inProgress}
                        variant="contained"
                        onClick={() => {
                            this.props.onClose();
                        }}
                        color="primary"
                        startIcon={<CloseIcon />}
                    >
                        {I18n.t('Close')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }

    /**
     * Update Node.js to given version and restart the controller afterward
     */
    async updateNodeJsVersion(): Promise<void> {
        this.setState({ inProgress: true });
        const res = await this.props.socket.upgradeOsPackages(
            this.props.hostId,
            [
                {
                    name: 'nodejs',
                    // For apt updates we need to be precise about the version, e.g. `18.20.2-1nodesource1`, thus we simply upgrade to the newest version instead
                    // version: this.props.version,
                },
            ],
            // restart the controller after the Node.js update
            true,
        );

        this.setState({
            inProgress: false,
            success: res.success,
            error: res.error || '',
            finished: true,
        });
    }
}
