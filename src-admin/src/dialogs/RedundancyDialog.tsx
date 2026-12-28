import React, { Component, type JSX } from 'react';
import {
    Alert,
    Autocomplete,
    Badge,
    Box,
    Button,
    Chip,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    Link,
    ListItemText,
    MenuItem,
    Paper,
    Select,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    CheckCircle as OkIcon,
    Close as CloseIcon,
    Dns as HostIcon,
    ErrorOutlined as ErrorIcon,
    SwapHoriz as MoveIcon,
    Tune as SettingsIcon,
} from '@mui/icons-material';

import { Icon, type AdminConnection, type Translate } from '@iobroker/gui-components';

import {
    type InstanceRedundancy,
    type PairState,
    type PairValues,
    type RedundancyMode,
    canMove,
    changeHostSetting,
    changeMode,
    getHostSetting,
    getHostSettings,
    getSetting,
    getMode,
    getPairSummary,
    getRedundancy,
    getSelectableModes,
    parsePair,
    watchPair,
} from '@/helpers/redundancy';
import { sendToHostAsync } from '@/helpers/osUpdates';

/** How long admin waits for the answer of `redundancyMove` */
const MOVE_ANSWER_TIMEOUT_MS = 10_000;

/** What the modes mean for the instance on the slave */
const MODE_DESCRIPTIONS: Record<RedundancyMode, string> = {
    cold: 'Only starts when its host becomes the master',
    warm: 'Runs and has its data, but no connections',
    hot: 'Runs with its connections, but sends nothing',
    none: 'Only runs on one of the hosts',
};

const styles: Record<string, any> = {
    picture: {
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: '1fr minmax(220px, 0.8fr) 1fr' },
        alignItems: 'stretch',
        gap: 1,
        my: 2,
    },
    host: {
        p: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.5,
    },
    hostTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 1,
    },
    connections: {
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 1.5,
    },
    connection: {
        borderBottomWidth: 2,
        borderBottomStyle: 'solid',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.5,
        pb: 0.25,
    },
    broken: {
        borderBottomStyle: 'dashed',
    },
    instance: {
        display: 'flex',
        alignItems: 'center',
        gap: 1,
    },
    instanceIcon: {
        width: 24,
        height: 24,
        flexShrink: 0,
    },
    icon: {
        width: '100%',
        height: '100%',
    },
    selects: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 1,
    },
    settings: {
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
        columnGap: 2,
        rowGap: 1.5,
        py: 1,
    },
};

interface RedundancyDialogProps {
    socket: AdminConnection;
    /** ID of the host, both hosts of the pair have the same */
    hostId: ioBroker.ObjectIDs.Host;
    /** Its name to show */
    hostName: string;
    t: Translate;
    onClose: () => void;
}

interface RedundancyDialogState {
    /** Values of the states of the pair */
    values: PairValues;
    /** The instances of the host, null while they are read */
    instances: ioBroker.InstanceObject[] | null;
    /** ID of the instance whose settings per host are shown */
    openInstance: string;
    /** The user has to confirm that the role is moved */
    confirmMove: boolean;
    /** Address of the host that is to become the master */
    movingTo: string;
    error: string;
}

/** Shows how a redundant pair is, moves the role of the master and sets what the instances do on the slave */
export default class RedundancyDialog extends Component<RedundancyDialogProps, RedundancyDialogState> {
    private mounted = false;

    private stopWatching: (() => void) | null = null;

    constructor(props: RedundancyDialogProps) {
        super(props);
        this.state = { values: {}, instances: null, openInstance: '', confirmMove: false, movingTo: '', error: '' };
    }

    componentDidMount(): void {
        this.mounted = true;
        this.stopWatching = watchPair(this.props.socket, this.props.hostId, values =>
            this.setState(({ movingTo }) => ({
                values,
                movingTo: values.master === movingTo ? '' : movingTo,
            })),
        );
        this.props.socket
            .getAdapterInstances(true)
            .then(instances => {
                const own = instances
                    .filter(({ common }) => common.host === this.props.hostName)
                    .sort((a, b) => a._id.localeCompare(b._id, undefined, { numeric: true }));
                if (this.mounted) {
                    this.setState({ instances: own });
                }
            })
            .catch((e: unknown) => this.showError(e));
    }

    componentWillUnmount(): void {
        this.mounted = false;
        this.stopWatching?.();
    }

    showError(e: unknown): void {
        if (this.mounted) {
            this.setState({ error: (e as Error)?.message || String(e), movingTo: '' });
        }
    }

    async move(pair: PairState): Promise<void> {
        this.setState({ confirmMove: false, movingTo: pair.slave, error: '' });
        try {
            const answer = await sendToHostAsync<{ result?: 'ok'; error?: string } | null>(
                this.props.socket,
                this.props.hostId,
                'redundancyMove',
                null,
                MOVE_ANSWER_TIMEOUT_MS,
            );
            if (answer?.error) {
                this.showError(answer.error);
            }
        } catch (e) {
            // the host may have stopped before the answer has arrived, then the states show it
            if ((e as Error).message !== 'timeout') {
                this.showError(e);
            }
        }
    }

    /**
     * Change what an instance does in the pair. js-controller restarts the instance
     *
     * @param instance the instance
     * @param redundancy the new `common.redundancy`
     */
    async save(instance: ioBroker.InstanceObject, redundancy: InstanceRedundancy): Promise<void> {
        this.setState({ error: '' });
        try {
            const obj = await this.props.socket.getObject(instance._id);
            if (!obj) {
                throw new Error(this.props.t('The instance does not exist anymore'));
            }
            const newObj = { ...obj, common: { ...obj.common, redundancy } } as ioBroker.InstanceObject;
            await this.props.socket.setObject(instance._id, newObj);
            if (this.mounted) {
                this.setState(({ instances }) => ({
                    instances: instances?.map(item => (item._id === instance._id ? newObj : item)) ?? null,
                }));
            }
        } catch (e) {
            this.showError(e);
        }
    }

    renderHost(pair: PairState, address: string): JSX.Element {
        const { t } = this.props;
        const isMaster = address === pair.master;
        let info = '';
        if (isMaster) {
            info = t('All devices use the address %s', pair.sharedAddress);
        } else if (!pair.partner) {
            info = t('Does not answer');
        } else if (pair.behind === null) {
            info = t('Gets a copy of all data');
        } else if (pair.behind) {
            info = t('%s changes still to copy', pair.behind);
        } else {
            info = t('Has all data');
        }
        return (
            <Paper
                variant="outlined"
                sx={{ ...styles.host, ...(isMaster && { borderColor: 'primary.main', borderWidth: 2 }) }}
            >
                <Box sx={styles.hostTitle}>
                    <HostIcon color={!isMaster && !pair.partner ? 'disabled' : 'inherit'} />
                    <Typography variant="h6">{address}</Typography>
                    <Chip
                        size="small"
                        sx={{ ml: 'auto' }}
                        color={isMaster ? 'primary' : 'default'}
                        label={t(isMaster ? 'Master' : 'Slave')}
                    />
                </Box>
                <Typography
                    variant="body2"
                    color="textSecondary"
                >
                    {info}
                </Typography>
            </Paper>
        );
    }

    renderConnection(title: string, works: boolean): JSX.Element {
        const color = works ? 'success' : 'error';
        return (
            <Box sx={{ ...styles.connection, borderColor: `${color}.main`, ...(!works && styles.broken) }}>
                {works ? (
                    <OkIcon
                        color={color}
                        fontSize="small"
                        titleAccess={this.props.t('Works')}
                    />
                ) : (
                    <ErrorIcon
                        color={color}
                        fontSize="small"
                        titleAccess={this.props.t('Does not work')}
                    />
                )}
                <Typography variant="body2">{title}</Typography>
            </Box>
        );
    }

    renderPicture(pair: PairState): JSX.Element {
        const { t } = this.props;
        // every host keeps its place if the role moves
        const [first, second] = [pair.master, pair.slave].sort();
        return (
            <Box sx={styles.picture}>
                {this.renderHost(pair, first)}
                <Box sx={styles.connections}>
                    {this.renderConnection(t('Main network'), pair.mainNetwork)}
                    {pair.directLine === null ? null : this.renderConnection(t('Direct line'), pair.directLine)}
                    {pair.router ? null : <Alert severity="warning">{t('The master does not see the router')}</Alert>}
                </Box>
                {this.renderHost(pair, second)}
            </Box>
        );
    }

    renderMode(pair: PairState, instance: ioBroker.InstanceObject): JSX.Element {
        const { t } = this.props;
        const mode = getMode(instance);
        const { host = '' } = getRedundancy(instance);
        return (
            <Box sx={styles.selects}>
                <Select
                    variant="standard"
                    value={mode}
                    renderValue={value => value}
                    sx={{ minWidth: 80 }}
                    inputProps={{ 'aria-label': t('On the slave') }}
                    onChange={e => void this.save(instance, changeMode(instance, e.target.value, host))}
                >
                    {getSelectableModes(instance).map(item => (
                        <MenuItem
                            key={item}
                            value={item}
                        >
                            <ListItemText
                                primary={item}
                                secondary={t(MODE_DESCRIPTIONS[item])}
                            />
                        </MenuItem>
                    ))}
                </Select>
                {mode === 'none' ? (
                    <Select
                        variant="standard"
                        displayEmpty
                        value={host}
                        inputProps={{ 'aria-label': t('Host') }}
                        onChange={e => void this.save(instance, changeMode(instance, mode, e.target.value))}
                    >
                        <MenuItem value="">{t('On the master')}</MenuItem>
                        {[...new Set([pair.master, pair.slave, host])]
                            .filter(address => address)
                            .sort()
                            .map(address => (
                                <MenuItem
                                    key={address}
                                    value={address}
                                >
                                    {t('Only on %s', address)}
                                </MenuItem>
                            ))}
                    </Select>
                ) : null}
            </Box>
        );
    }

    /** The settings of an instance that can be different on both hosts */
    renderHostSettings(pair: PairState, instance: ioBroker.InstanceObject, names: string[]): JSX.Element {
        const addresses = [pair.master, pair.slave].sort();
        return (
            <Box sx={styles.settings}>
                {names.flatMap(name =>
                    addresses.map(address => {
                        const value = getHostSetting(instance, address, name);
                        const save = (newValue: string): void => {
                            if (newValue !== value) {
                                void this.save(instance, changeHostSetting(instance, address, name, newValue));
                            }
                        };
                        const isDevice = String(getSetting(instance, name) ?? value).startsWith('/dev/');
                        return (
                            <Autocomplete
                                // shows what is stored if it was changed
                                key={`${name}/${address}/${value}`}
                                freeSolo
                                disableClearable
                                size="small"
                                options={(isDevice && pair.devices[address]) || []}
                                filterOptions={options => options}
                                defaultValue={value}
                                onChange={(_e, newValue) => save(newValue)}
                                renderInput={params => (
                                    <TextField
                                        {...params}
                                        variant="standard"
                                        label={this.props.t('%s on %s', name, address)}
                                        onBlur={e => save(e.target.value)}
                                    />
                                )}
                            />
                        );
                    }),
                )}
            </Box>
        );
    }

    renderInstance(pair: PairState, instance: ioBroker.InstanceObject): JSX.Element {
        const { t } = this.props;
        const id = instance._id.replace(/^system\.adapter\./, '');
        const problem = pair.problems[instance._id];
        const names = getMode(instance) === 'none' ? [] : getHostSettings(instance);
        const isOpen = this.state.openInstance === instance._id && !!names.length;
        return (
            <React.Fragment key={instance._id}>
                <TableRow sx={isOpen ? { '& > td': { borderBottom: 0 } } : undefined}>
                    <TableCell>
                        <Box sx={{ ...styles.instance, opacity: instance.common.enabled ? 1 : 0.5 }}>
                            <Box sx={styles.instanceIcon}>
                                {instance.common.icon ? (
                                    <Icon
                                        src={`adapter/${instance.common.name}/${instance.common.icon}`}
                                        style={styles.icon}
                                    />
                                ) : null}
                            </Box>
                            {id}
                        </Box>
                    </TableCell>
                    <TableCell>{this.renderMode(pair, instance)}</TableCell>
                    <TableCell>
                        {names.length ? (
                            <Tooltip title={t('Settings that are different on both hosts')}>
                                <IconButton
                                    size="small"
                                    onClick={() => this.setState({ openInstance: isOpen ? '' : instance._id })}
                                >
                                    <Badge
                                        variant="dot"
                                        color="primary"
                                        invisible={!getRedundancy(instance).hosts}
                                    >
                                        <SettingsIcon />
                                    </Badge>
                                </IconButton>
                            </Tooltip>
                        ) : null}
                    </TableCell>
                    <TableCell>
                        {problem ? (
                            <Typography
                                variant="body2"
                                color="error"
                            >
                                {problem}
                            </Typography>
                        ) : null}
                    </TableCell>
                </TableRow>
                {isOpen ? (
                    <TableRow>
                        <TableCell colSpan={4}>{this.renderHostSettings(pair, instance, names)}</TableCell>
                    </TableRow>
                ) : null}
            </React.Fragment>
        );
    }

    renderInstances(pair: PairState): JSX.Element {
        const { t } = this.props;
        const { instances } = this.state;
        if (!instances) {
            return <CircularProgress size={28} />;
        }
        return (
            <>
                <Typography
                    variant="body2"
                    color="textSecondary"
                    sx={{ mb: 1 }}
                >
                    {t('All instances are on both hosts. If you change something here, the instance restarts.')}
                </Typography>
                <Box sx={{ overflowX: 'auto' }}>
                    <Table size="small">
                        <TableHead>
                            <TableRow>
                                <TableCell>{t('Instance')}</TableCell>
                                <TableCell>{t('On the slave')}</TableCell>
                                <TableCell>{t('Settings per host')}</TableCell>
                                <TableCell>{t('Problem on the slave')}</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>{instances.map(instance => this.renderInstance(pair, instance))}</TableBody>
                    </Table>
                </Box>
            </>
        );
    }

    renderConfirmDialog(pair: PairState): JSX.Element | null {
        const { t } = this.props;
        const close = (): void => this.setState({ confirmMove: false });
        const bound = (this.state.instances ?? []).filter(
            instance => instance.common.enabled && getRedundancy(instance).host === pair.master,
        );
        return this.state.confirmMove ? (
            <Dialog
                open={!0}
                maxWidth="sm"
                onClose={close}
            >
                <DialogTitle>{t('Make %s the master?', pair.slave)}</DialogTitle>
                <DialogContent>
                    <Typography>
                        {t(
                            'All instances stop on %s and start on the other host. For some seconds nobody controls the devices.',
                            pair.master,
                        )}
                    </Typography>
                    {bound.length ? (
                        <Alert
                            severity="warning"
                            sx={{ mt: 1 }}
                        >
                            {t(
                                'These instances do not run afterwards, they only work on the current master: %s',
                                bound.map(({ _id }) => _id.replace(/^system\.adapter\./, '')).join(', '),
                            )}
                        </Alert>
                    ) : null}
                </DialogContent>
                <DialogActions>
                    <Button
                        variant="contained"
                        autoFocus
                        startIcon={<MoveIcon />}
                        onClick={() => void this.move(pair)}
                    >
                        {t('Make it the master')}
                    </Button>
                    <Button
                        variant="contained"
                        color="grey"
                        startIcon={<CloseIcon />}
                        onClick={close}
                    >
                        {t('Cancel')}
                    </Button>
                </DialogActions>
            </Dialog>
        ) : null;
    }

    /** Whoever uses the address of a host cannot reach admin anymore after it has become the slave */
    renderAddressHint(pair: PairState): JSX.Element | null {
        const { protocol, hostname, port } = window.location;
        if (hostname !== pair.master || !pair.sharedAddress) {
            return null;
        }
        const url = `${protocol}//${pair.sharedAddress}${port ? `:${port}` : ''}/`;
        return (
            <Alert
                severity="info"
                sx={{ mt: 1 }}
            >
                {this.props.t('You use the address of one host. Admin is always here, whoever is the master:')}{' '}
                <Link href={url}>{url}</Link>
            </Alert>
        );
    }

    renderContent(pair: PairState): JSX.Element {
        const { t } = this.props;
        const { severity, text } = getPairSummary(pair);
        const ids = (this.state.instances ?? []).map(({ _id }) => _id as string);
        const others = Object.entries(pair.problems).filter(([id]) => !ids.includes(id));
        return (
            <>
                {this.state.movingTo ? (
                    <Alert
                        severity="info"
                        icon={<CircularProgress size={20} />}
                    >
                        {t('The other host %s becomes the master', this.state.movingTo)}
                    </Alert>
                ) : (
                    <Alert severity={severity}>
                        {t(text, pair.slave)}
                        {others.map(([id, reason]) => (
                            <div key={id}>{`${id}: ${reason}`}</div>
                        ))}
                    </Alert>
                )}
                {this.renderAddressHint(pair)}
                {this.renderPicture(pair)}
                {this.renderInstances(pair)}
            </>
        );
    }

    render(): JSX.Element {
        const { t } = this.props;
        const pair = parsePair(this.state.values);
        return (
            <Dialog
                open={!0}
                maxWidth="md"
                fullWidth
                onClose={() => this.props.onClose()}
            >
                <DialogTitle>{t('Redundant pair %s', this.props.hostName)}</DialogTitle>
                <DialogContent>
                    {pair ? this.renderContent(pair) : <CircularProgress size={28} />}
                    {this.state.error ? (
                        <Alert
                            severity="error"
                            sx={{ mt: 1 }}
                        >
                            {this.state.error}
                        </Alert>
                    ) : null}
                    {pair ? this.renderConfirmDialog(pair) : null}
                </DialogContent>
                <DialogActions>
                    <Button
                        variant="contained"
                        disabled={!pair || !canMove(pair) || !!this.state.movingTo}
                        startIcon={<MoveIcon />}
                        onClick={() => this.setState({ confirmMove: true })}
                    >
                        {pair ? t('Make %s the master', pair.slave) : t('Make it the master')}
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
            </Dialog>
        );
    }
}
