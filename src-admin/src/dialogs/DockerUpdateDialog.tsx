import React, { Component, type JSX } from 'react';
import {
    Alert,
    Box,
    Button,
    Checkbox,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    Link,
    Step,
    StepLabel,
    Stepper,
    Table,
    TableBody,
    TableCell,
    TableRow,
    Typography,
} from '@mui/material';
import {
    Close as CloseIcon,
    Refresh as RefreshIcon,
    Subject as SubjectIcon,
    ViewInAr as ContainerIcon,
} from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import {
    type DockerAgentInfo,
    type DockerUpdateAnswer,
    type DockerUpdateState,
    type DockerUpdateStatus,
    DOCKER_UPDATE_FINAL_STATES,
    imageVersionText,
    isDockerUpdateRunning,
    parseDockerAgent,
    parseDockerUpdateStatus,
} from '@/helpers/dockerUpdate';
import { sendToHostAsync } from '@/helpers/osUpdates';
import { HostIcon } from '@/components/EntityIcon';

/** How long admin waits for the answer of the host commands: the controller answers at once */
const ANSWER_TIMEOUT_MS = 20_000;

/** How long admin waits for the result of a check */
const CHECK_TIMEOUT_MS = 90_000;

/** Where iob-docker-agent is described */
export const DOCKER_AGENT_URL = 'https://github.com/ioBroker/iob-docker-agent';

interface DockerUpdateDialogProps {
    socket: AdminConnection;
    /** ID of the host, e.g. `system.host.iobroker` */
    hostId: string;
    /** Its name to show */
    hostName: string;
    t: Translate;
    onClose: () => void;
}

interface DockerUpdateDialogState {
    /** The value of `dockerAgent`, parsed when shown: the agent may go meanwhile */
    agentVal: unknown;
    /** The last or the running update or check, from `dockerUpdateStatus` */
    status: DockerUpdateStatus | null;
    /** Make a backup with `iobroker backup` first */
    backup: boolean;
    /** A command is sent and not answered yet */
    sending: boolean;
    /** Why the host refused */
    error: string;
    /** The request of the check sent from here, until the agent answered it */
    checkRequestId: string;
    showLog: boolean;
}

/**
 * A time of the host as date and time of the browser
 *
 * @param ms time in ms
 */
function formatTime(ms: number | undefined): string {
    return ms ? new Date(ms).toLocaleString() : '';
}

/**
 * The Docker container of a host: what runs, whether a newer image of its tag is there, and its update through
 * iob-docker-agent (host command `updateDockerImage` of js-controller 8.1) with its progress
 */
export default class DockerUpdateDialog extends Component<DockerUpdateDialogProps, DockerUpdateDialogState> {
    private mounted = false;

    private checkTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(props: DockerUpdateDialogProps) {
        super(props);
        this.state = {
            agentVal: null,
            status: null,
            backup: true,
            sending: false,
            error: '',
            checkRequestId: '',
            showLog: false,
        };
    }

    componentDidMount(): void {
        this.mounted = true;
        const { hostId, socket } = this.props;
        void socket.subscribeState(`${hostId}.dockerAgent`, this.onAgent);
        void socket.subscribeState(`${hostId}.dockerUpdateStatus`, this.onStatus);
    }

    componentWillUnmount(): void {
        this.mounted = false;
        if (this.checkTimer) {
            clearTimeout(this.checkTimer);
        }
        const { hostId, socket } = this.props;
        socket.unsubscribeState(`${hostId}.dockerAgent`, this.onAgent);
        socket.unsubscribeState(`${hostId}.dockerUpdateStatus`, this.onStatus);
    }

    onAgent = (_id: string, state: ioBroker.State | null | undefined): void => {
        this.setState({ agentVal: state?.val });
    };

    onStatus = (_id: string, state: ioBroker.State | null | undefined): void => {
        const status = parseDockerUpdateStatus(state?.val);
        // the check that was asked for is done
        this.setState(prev => ({
            status,
            checkRequestId:
                !!status &&
                status.requestId === prev.checkRequestId &&
                DOCKER_UPDATE_FINAL_STATES.includes(status.state)
                    ? ''
                    : prev.checkRequestId,
        }));
    };

    async send(command: 'updateDockerImage' | 'checkDockerImage'): Promise<string> {
        this.setState({ sending: true, error: '', showLog: false });
        let error = '';
        let requestId = '';
        try {
            const answer = await sendToHostAsync<DockerUpdateAnswer | null>(
                this.props.socket,
                this.props.hostId,
                command,
                command === 'updateDockerImage' ? { backup: this.state.backup } : null,
                ANSWER_TIMEOUT_MS,
            );
            if (answer?.success) {
                requestId = answer.requestId || '';
            } else {
                error = answer?.error || this.props.t('The host did not answer');
            }
        } catch (e) {
            error =
                (e as Error).message === 'timeout'
                    ? this.props.t('The host did not answer')
                    : (e as Error).message || String(e);
        }
        if (this.mounted) {
            this.setState({ sending: false, error });
        }
        return requestId;
    }

    async check(): Promise<void> {
        const requestId = await this.send('checkDockerImage');
        if (!requestId || !this.mounted) {
            return;
        }
        this.setState({ checkRequestId: requestId });
        this.checkTimer = setTimeout(() => {
            this.checkTimer = null;
            if (this.mounted) {
                this.setState(prev =>
                    prev.checkRequestId === requestId
                        ? { checkRequestId: '', error: this.props.t('The Docker agent did not answer') }
                        : null,
                );
            }
        }, CHECK_TIMEOUT_MS);
    }

    renderAgent(agent: DockerAgentInfo): JSX.Element {
        const { t } = this.props;
        const update = agent.update;
        let result: JSX.Element | null = null;
        if (this.state.checkRequestId) {
            result = (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, my: 1 }}>
                    <CircularProgress size={20} />
                    <Typography>{t('The Docker agent looks for a newer image')}</Typography>
                </Box>
            );
        } else if (update?.error) {
            result = (
                <Alert
                    severity="warning"
                    sx={{ my: 1 }}
                >
                    {t('The last check failed: %s', update.error)}
                </Alert>
            );
        } else if (update?.available) {
            result = (
                <Alert
                    severity="info"
                    sx={{ my: 1 }}
                >
                    {t('A newer image of %s is available.', agent.container.image.ref)}
                </Alert>
            );
        } else if (update) {
            result = (
                <Alert
                    severity="success"
                    sx={{ my: 1 }}
                >
                    {t('The image is up to date.')}
                </Alert>
            );
        }
        return (
            <>
                <Table
                    size="small"
                    sx={{ mb: 1, '& td': { borderBottom: 'none', py: 0.25 } }}
                >
                    <TableBody>
                        <TableRow>
                            <TableCell sx={{ width: '30%' }}>{t('Container')}</TableCell>
                            <TableCell>{agent.container.name}</TableCell>
                        </TableRow>
                        <TableRow>
                            <TableCell>{t('Image')}</TableCell>
                            <TableCell sx={{ wordBreak: 'break-all' }}>
                                {agent.container.image.ref} ({imageVersionText(agent.container.image)})
                            </TableCell>
                        </TableRow>
                        {update ? (
                            <TableRow>
                                <TableCell>{t('Last check')}</TableCell>
                                <TableCell>{formatTime(update.checked)}</TableCell>
                            </TableRow>
                        ) : null}
                        <TableRow>
                            <TableCell>{t('Docker agent')}</TableCell>
                            <TableCell>{agent.version}</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
                {result}
            </>
        );
    }

    renderNoAgent(): JSX.Element {
        const { t } = this.props;
        return (
            <Alert severity="info">
                {t('No Docker agent serves this container.')}{' '}
                {t('Install iob-docker-agent on the Docker host to update the container from here:')}{' '}
                <Link
                    href={DOCKER_AGENT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {DOCKER_AGENT_URL}
                </Link>
            </Alert>
        );
    }

    renderProgress(status: DockerUpdateStatus): JSX.Element {
        const { t } = this.props;
        const steps: { state: DockerUpdateState; label: string }[] = [
            { state: 'backup', label: t('Backup') },
            { state: 'requested', label: t('Waiting for the Docker agent') },
            { state: 'pulling', label: t('Downloading the image') },
            { state: 'recreating', label: t('Replacing the container') },
            { state: 'starting', label: t('Starting ioBroker') },
        ];
        // a request without backup has none: the update starts at the request
        const shown = status.state === 'backup' || this.state.backup ? steps : steps.slice(1);
        const active = Math.max(
            0,
            shown.findIndex(step => step.state === status.state),
        );
        return (
            <Box sx={{ my: 2 }}>
                <Stepper
                    activeStep={active}
                    alternativeLabel
                >
                    {shown.map(step => (
                        <Step key={step.state}>
                            <StepLabel>{step.label}</StepLabel>
                        </Step>
                    ))}
                </Stepper>
                <Typography
                    variant="body2"
                    color="textSecondary"
                    sx={{ mt: 2 }}
                >
                    {t(
                        'The update goes on on the Docker host, also if this dialog is closed. ioBroker restarts with the container: this page is back when ioBroker is.',
                    )}
                </Typography>
            </Box>
        );
    }

    renderResult(status: DockerUpdateStatus): JSX.Element | null {
        const { t } = this.props;
        if (status.command !== 'update' || !DOCKER_UPDATE_FINAL_STATES.includes(status.state)) {
            return null;
        }
        const when = formatTime(status.end || status.start);
        let alert: JSX.Element;
        if (status.state === 'done') {
            alert = (
                <Alert severity="success">
                    {t('The container was updated to %s on %s.', imageVersionText(status.to), when)}
                </Alert>
            );
        } else if (status.state === 'upToDate') {
            alert = <Alert severity="success">{t('The image was the newest already on %s.', when)}</Alert>;
        } else if (status.state === 'rolledBack') {
            alert = (
                <Alert severity="error">
                    {t('The update of %s failed, the old container runs again: %s', when, status.message || '')}
                </Alert>
            );
        } else {
            alert = <Alert severity="error">{t('The update of %s failed: %s', when, status.message || '')}</Alert>;
        }
        return (
            <Box sx={{ my: 2 }}>
                {alert}
                {status.log.length ? (
                    <>
                        <Button
                            size="small"
                            startIcon={<SubjectIcon />}
                            sx={{ mt: 1 }}
                            onClick={() => this.setState(prev => ({ showLog: !prev.showLog }))}
                        >
                            {this.state.showLog ? t('Hide log') : t('Show log')}
                        </Button>
                        {this.state.showLog ? (
                            <Box
                                component="pre"
                                sx={{
                                    maxHeight: 240,
                                    overflow: 'auto',
                                    fontSize: 12,
                                    p: 1,
                                    m: 0,
                                    backgroundColor: 'rgba(128, 128, 128, 0.15)',
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-all',
                                }}
                            >
                                {status.log.join('\n')}
                            </Box>
                        ) : null}
                    </>
                ) : null}
            </Box>
        );
    }

    renderOptions(agent: DockerAgentInfo): JSX.Element {
        const { t } = this.props;
        return (
            <>
                <Typography sx={{ my: 1 }}>
                    {t(
                        'iob-docker-agent downloads the newest image of %s, replaces the container with all its settings and starts it. ioBroker cannot be reached for a few minutes, also not the admin if it runs on this host. If ioBroker does not start in the new container, the old one is started again.',
                        agent.container.image.ref,
                    )}
                </Typography>
                <FormControlLabel
                    control={
                        <Checkbox
                            checked={this.state.backup}
                            disabled={this.state.sending}
                            onChange={e => this.setState({ backup: e.target.checked })}
                        />
                    }
                    label={
                        <span>
                            {t('Make a backup first')}
                            <Typography
                                component="span"
                                variant="body2"
                                color="textSecondary"
                                sx={{ display: 'block' }}
                            >
                                {t('With "iobroker backup" into the folder of the backups. Recommended.')}
                            </Typography>
                        </span>
                    }
                />
            </>
        );
    }

    render(): JSX.Element {
        const { t } = this.props;
        const agent = parseDockerAgent(this.state.agentVal);
        const status = this.state.status;
        const running = isDockerUpdateRunning(status);
        const busy = running || this.state.sending;
        return (
            <Dialog
                open={!0}
                maxWidth="md"
                fullWidth
                onClose={() => this.props.onClose()}
            >
                <DialogTitle>
                    <HostIcon
                        socket={this.props.socket}
                        host={this.props.hostId}
                        size={28}
                    />
                    {t('Docker container of %s', this.props.hostName)}
                </DialogTitle>
                <DialogContent>
                    {agent ? this.renderAgent(agent) : this.renderNoAgent()}
                    {running && status ? this.renderProgress(status) : null}
                    {!running && status ? this.renderResult(status) : null}
                    {agent && !running ? this.renderOptions(agent) : null}
                    {this.state.error ? (
                        <Alert
                            severity="error"
                            sx={{ my: 2 }}
                        >
                            {this.state.error}
                        </Alert>
                    ) : null}
                </DialogContent>
                <DialogActions>
                    {agent ? (
                        <Button
                            variant="outlined"
                            disabled={busy || !!this.state.checkRequestId}
                            startIcon={<RefreshIcon />}
                            onClick={() => void this.check()}
                        >
                            {t('Check now')}
                        </Button>
                    ) : null}
                    {agent ? (
                        <Button
                            variant="contained"
                            color="primary"
                            disabled={busy}
                            startIcon={<ContainerIcon />}
                            onClick={() => void this.send('updateDockerImage')}
                        >
                            {t('Update container')}
                        </Button>
                    ) : null}
                    <Button
                        variant="contained"
                        color="grey"
                        startIcon={<CloseIcon />}
                        onClick={() => this.props.onClose()}
                    >
                        {t('Close')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }
}
