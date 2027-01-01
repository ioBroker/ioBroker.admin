import React, { Component, type JSX } from 'react';
import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    LinearProgress,
    Radio,
    RadioGroup,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Typography,
} from '@mui/material';
import {
    Check as CheckIcon,
    Close as CloseIcon,
    RestartAlt as RestartAltIcon,
    SystemUpdateAlt as SystemUpdateAltIcon,
    Subject as SubjectIcon,
} from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import {
    ignoreOsUpdates,
    notIgnoredOsUpdates,
    OS_PACKAGE_UPDATES_CATEGORY,
    type OsPackageUpdate,
    type OsUpgradeAnswer,
    type OsUpgradeStatus,
    parseOsPackageUpdates,
    parseOsUpgradeStatus,
    parseStringList,
    sendToHostAsync,
} from '@/helpers/osUpdates';
import {
    adminSettingsNow,
    adminSettingsWritable,
    changeIgnoredOsUpdates,
    subscribeAdminSettings,
} from '@/helpers/adminSettings';
import SystemRebootDialog from './SystemRebootDialog';
import { HostIcon } from '@/components/EntityIcon';

interface OsUpdateDialogProps {
    socket: AdminConnection;
    /** ID of the host, e.g. `system.host.raspi` */
    hostId: string;
    /** Its name to show */
    hostName: string;
    /** If the controller of the host can restart the system (feature `CONTROLLER_OS_REBOOT`) */
    rebootSupported: boolean;
    t: Translate;
    onClose: () => void;
}

interface OsUpdateDialogState {
    /** The packages with updates, from `osPackageUpdates` */
    packages: OsPackageUpdate[];
    /** The last or the running upgrade, from `osUpgradeStatus` */
    status: OsUpgradeStatus | null;
    /** The ignored updates of this host, see `ignoreOsUpdates` */
    ignored: string;
    /** Upgrade the listed packages, `apt-get full-upgrade`, or do not show these updates any more */
    mode: 'listed' | 'full' | 'ignore';
    /** Sent from this dialog, not answered yet */
    sending: boolean;
    /** Why the host refused or the upgrade failed, from its answer */
    error: string;
    /** `start` of the status before the upgrade was sent from here: a status with another start is of this upgrade */
    startBefore: number | null;
    rebootRequired: boolean;
    rebootRequiredPackages: string[];
    showOutput: boolean;
    rebootDialog: boolean;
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
 * The updates of the operating system of a host: lists the packages, upgrades them or the whole system (host command
 * `upgradeOs` of js-controller 8.1), shows how the last upgrade ended and whether the system has to be restarted
 */
export default class OsUpdateDialog extends Component<OsUpdateDialogProps, OsUpdateDialogState> {
    private mounted = false;

    private unsubscribeSettings: (() => void) | undefined;

    constructor(props: OsUpdateDialogProps) {
        super(props);
        this.state = {
            packages: [],
            status: null,
            ignored: this.getIgnored(),
            mode: 'listed',
            sending: false,
            error: '',
            startBefore: null,
            rebootRequired: false,
            rebootRequiredPackages: [],
            showOutput: false,
            rebootDialog: false,
        };
    }

    /** Name of the host as the settings know it */
    getHost(): string {
        return this.props.hostId.replace(/^system\.host\./, '');
    }

    getIgnored(): string {
        return adminSettingsNow().ignoredOsUpdates?.[this.getHost()] || '';
    }

    /** Whether the user ignores all listed updates */
    isAllIgnored(): boolean {
        return !!this.state.packages.length && !notIgnoredOsUpdates(this.state.packages, this.state.ignored).length;
    }

    componentDidMount(): void {
        this.mounted = true;
        this.unsubscribeSettings = subscribeAdminSettings(() => this.setState({ ignored: this.getIgnored() }));
        const { hostId, socket } = this.props;
        void socket.subscribeState(`${hostId}.osPackageUpdates`, this.onPackages);
        void socket.subscribeState(`${hostId}.osUpgradeStatus`, this.onStatus);
        void socket.subscribeState(`${hostId}.rebootRequired`, this.onRebootRequired);
        void socket.subscribeState(`${hostId}.rebootRequiredPackages`, this.onRebootRequiredPackages);
    }

    componentWillUnmount(): void {
        this.mounted = false;
        this.unsubscribeSettings?.();
        const { hostId, socket } = this.props;
        socket.unsubscribeState(`${hostId}.osPackageUpdates`, this.onPackages);
        socket.unsubscribeState(`${hostId}.osUpgradeStatus`, this.onStatus);
        socket.unsubscribeState(`${hostId}.rebootRequired`, this.onRebootRequired);
        socket.unsubscribeState(`${hostId}.rebootRequiredPackages`, this.onRebootRequiredPackages);
    }

    onPackages = (_id: string, state: ioBroker.State | null | undefined): void => {
        this.setState({ packages: parseOsPackageUpdates(state?.val) });
    };

    onStatus = (_id: string, state: ioBroker.State | null | undefined): void => {
        this.setState({ status: parseOsUpgradeStatus(state?.val) });
    };

    onRebootRequired = (_id: string, state: ioBroker.State | null | undefined): void => {
        this.setState({ rebootRequired: state?.val === true });
    };

    onRebootRequiredPackages = (_id: string, state: ioBroker.State | null | undefined): void => {
        this.setState({ rebootRequiredPackages: parseStringList(state?.val) });
    };

    /** Do not show the listed updates any more until there are newer ones, or show them again */
    async ignore(): Promise<void> {
        const show = this.isAllIgnored();
        this.setState({ error: '' });
        try {
            await changeIgnoredOsUpdates(this.getHost(), show ? '' : ignoreOsUpdates(this.state.packages));
        } catch (e) {
            if (this.mounted) {
                this.setState({ error: (e as Error).message || String(e) });
            }
            return;
        }
        if (show) {
            if (this.mounted) {
                this.setState({ mode: 'listed' });
            }
            return;
        }
        try {
            // js-controller reports them again only with a new package or a new version
            await this.props.socket.clearNotifications(this.props.hostId, OS_PACKAGE_UPDATES_CATEGORY);
        } catch (e) {
            console.warn(`Cannot clear the notification of ${this.props.hostId}: ${e as Error}`);
        }
        if (this.mounted) {
            this.props.onClose();
        }
    }

    async upgrade(): Promise<void> {
        this.setState({
            sending: true,
            error: '',
            showOutput: false,
            startBefore: this.state.status?.start ?? null,
        });
        let error = '';
        try {
            // No timeout: apt can take many minutes, the state osUpgradeStatus shows the progress meanwhile
            const answer = await sendToHostAsync<OsUpgradeAnswer | null>(
                this.props.socket,
                this.props.hostId,
                'upgradeOs',
                { full: this.state.mode === 'full' },
            );
            if (!answer?.success) {
                error = answer?.error || this.props.t('The host did not answer');
            }
        } catch (e) {
            error = (e as Error).message || String(e);
        }
        if (this.mounted) {
            this.setState({ sending: false, error });
        }
    }

    /**
     * Whether the status is of the upgrade sent from here and has the given state: then it shows the error itself
     *
     * @param status running, done or error
     */
    isStatusOfThisUpgrade(status: OsUpgradeStatus['status']): boolean {
        return this.state.status?.status === status && this.state.status.start !== this.state.startBefore;
    }

    renderPackages(): JSX.Element {
        const { t } = this.props;
        if (!this.state.packages.length) {
            return (
                <Typography sx={{ mb: 2 }}>
                    {t(
                        'No updates of the operating system are known. The host looks for them when it updates the repository.',
                    )}
                </Typography>
            );
        }
        const shown = notIgnoredOsUpdates(this.state.packages, this.state.ignored);
        return (
            <>
                <Typography sx={{ mb: 1 }}>
                    {t('%s packages of the operating system have updates:', this.state.packages.length)}
                </Typography>
                <Box sx={{ maxHeight: 260, overflowY: 'auto', mb: 2 }}>
                    <Table
                        size="small"
                        stickyHeader
                    >
                        <TableHead>
                            <TableRow>
                                <TableCell>{t('Package')}</TableCell>
                                <TableCell>{t('Installed')}</TableCell>
                                <TableCell>{t('New version')}</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {this.state.packages.map(item => (
                                <TableRow
                                    key={item.name}
                                    sx={shown.includes(item) ? undefined : { opacity: 0.6 }}
                                >
                                    <TableCell>
                                        {item.name}
                                        {shown.includes(item) ? '' : ` (${t('ignored')})`}
                                    </TableCell>
                                    <TableCell sx={{ wordBreak: 'break-all' }}>{item.from}</TableCell>
                                    <TableCell sx={{ wordBreak: 'break-all' }}>{item.version}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </Box>
            </>
        );
    }

    renderMode(disabled: boolean): JSX.Element {
        const { t } = this.props;
        const allIgnored = this.isAllIgnored();
        return (
            <RadioGroup
                value={this.state.mode}
                onChange={e => this.setState({ mode: e.target.value as OsUpdateDialogState['mode'] })}
            >
                <FormControlLabel
                    value="listed"
                    disabled={disabled}
                    control={<Radio />}
                    label={
                        <span>
                            {t('Upgrade the listed packages')}
                            <Typography
                                component="span"
                                variant="body2"
                                color="textSecondary"
                                sx={{ display: 'block' }}
                            >
                                {t('No package is removed. Recommended.')}
                            </Typography>
                        </span>
                    }
                />
                <FormControlLabel
                    value="full"
                    disabled={disabled}
                    control={<Radio />}
                    label={
                        <span>
                            {t('Full upgrade of the system')}
                            <Typography
                                component="span"
                                variant="body2"
                                color="textSecondary"
                                sx={{ display: 'block' }}
                            >
                                {t(
                                    'apt-get full-upgrade: also installs and removes packages if the new versions need it, e.g. for packages that were kept back.',
                                )}
                            </Typography>
                        </span>
                    }
                />
                {this.state.packages.length && adminSettingsWritable() ? (
                    <FormControlLabel
                        value="ignore"
                        disabled={disabled}
                        control={<Radio />}
                        label={
                            <span>
                                {allIgnored ? t('No longer ignore these updates') : t('Ignore these updates')}
                                <Typography
                                    component="span"
                                    variant="body2"
                                    color="textSecondary"
                                    sx={{ display: 'block' }}
                                >
                                    {allIgnored
                                        ? t('They are shown and counted again.')
                                        : t(
                                              'They are no longer reported until a newer version is available. A later upgrade installs them too.',
                                          )}
                                </Typography>
                            </span>
                        }
                    />
                ) : null}
            </RadioGroup>
        );
    }

    renderStatus(): JSX.Element | null {
        const { t } = this.props;
        const status = this.state.status;
        if (!status) {
            return null;
        }
        if (status.status === 'running') {
            return (
                <Box sx={{ my: 2 }}>
                    <Typography sx={{ mb: 1 }}>
                        {t(
                            status.full ? 'The full upgrade runs since %s.' : 'The upgrade runs since %s.',
                            formatTime(status.start),
                        )}{' '}
                        {t('It goes on on the host, also if this dialog is closed.')}
                    </Typography>
                    <LinearProgress />
                </Box>
            );
        }
        const output = status.output ? (
            <>
                <Button
                    size="small"
                    startIcon={<SubjectIcon />}
                    sx={{ mt: 1 }}
                    onClick={() => this.setState({ showOutput: !this.state.showOutput })}
                >
                    {this.state.showOutput ? t('Hide output') : t('Show output')}
                </Button>
                {this.state.showOutput ? (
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
                        {status.output}
                    </Box>
                ) : null}
            </>
        ) : null;
        if (status.status === 'error') {
            return (
                <Box sx={{ my: 2 }}>
                    <Alert severity="error">
                        {t('The upgrade of %s failed: %s', formatTime(status.start), status.error || '')}
                    </Alert>
                    {output}
                </Box>
            );
        }
        return (
            <Box sx={{ my: 2 }}>
                <Alert severity="success">
                    {status.packages?.length
                        ? t(
                              'The upgrade of %s is done: %s packages were upgraded.',
                              formatTime(status.end || status.start),
                              status.packages.length,
                          )
                        : t('The upgrade of %s is done.', formatTime(status.end || status.start))}
                </Alert>
                {output}
            </Box>
        );
    }

    renderReboot(): JSX.Element | null {
        const { t } = this.props;
        if (!this.state.rebootRequired) {
            return null;
        }
        return (
            <Alert
                severity="warning"
                sx={{ my: 2 }}
                action={
                    this.props.rebootSupported ? (
                        <Button
                            color="inherit"
                            size="small"
                            startIcon={<RestartAltIcon />}
                            onClick={() => this.setState({ rebootDialog: true })}
                        >
                            {t('Restart system')}
                        </Button>
                    ) : undefined
                }
            >
                {t('The system has to be restarted to finish the updates.')}
                {this.state.rebootRequiredPackages.length
                    ? ` ${t('Needed by: %s', this.state.rebootRequiredPackages.join(', '))}`
                    : ''}
            </Alert>
        );
    }

    render(): JSX.Element {
        const { t } = this.props;
        // The answer is lost if the connection broke meanwhile: then the status of the host says that it ended
        const endedByStatus = this.isStatusOfThisUpgrade('done') || this.isStatusOfThisUpgrade('error');
        const running = this.state.status?.status === 'running' || (this.state.sending && !endedByStatus);
        const nothingToDo = this.state.mode !== 'full' && !this.state.packages.length;
        const ignore = this.state.mode === 'ignore';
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
                    {t('Operating system updates on %s', this.props.hostName)}
                </DialogTitle>
                <DialogContent>
                    {running ? null : this.renderPackages()}
                    {running ? null : this.renderMode(false)}
                    {running && this.state.status?.status !== 'running' ? <LinearProgress sx={{ my: 2 }} /> : null}
                    {this.renderStatus()}
                    {this.state.error && !this.isStatusOfThisUpgrade('error') ? (
                        <Alert
                            severity="error"
                            sx={{ my: 2 }}
                        >
                            {this.state.error}
                        </Alert>
                    ) : null}
                    {running ? null : this.renderReboot()}
                </DialogContent>
                <DialogActions>
                    <Button
                        variant="contained"
                        color="primary"
                        disabled={running || nothingToDo}
                        startIcon={ignore ? <CheckIcon /> : <SystemUpdateAltIcon />}
                        onClick={() => void (ignore ? this.ignore() : this.upgrade())}
                    >
                        {ignore
                            ? t('Apply')
                            : this.state.mode === 'full'
                              ? t('Start full upgrade')
                              : t('Start upgrade')}
                    </Button>
                    <Button
                        variant="contained"
                        color="grey"
                        startIcon={<CloseIcon />}
                        onClick={() => this.props.onClose()}
                    >
                        {t('Close')}
                    </Button>
                </DialogActions>
                {this.state.rebootDialog ? (
                    <SystemRebootDialog
                        socket={this.props.socket}
                        hostId={this.props.hostId}
                        hostName={this.props.hostName}
                        packages={this.state.rebootRequiredPackages}
                        t={t}
                        onClose={() => this.setState({ rebootDialog: false })}
                    />
                ) : null}
            </Dialog>
        );
    }
}
