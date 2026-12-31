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
    Select,
    Tab,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Tabs,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    Close as CloseIcon,
    LinkOff as EndIcon,
    PlayArrow as RunningIcon,
    SwapHoriz as MoveIcon,
    Tune as SettingsIcon,
} from '@mui/icons-material';

import { I18n, Icon, type AdminConnection, type Translate } from '@iobroker/gui-components';

import PairEvents from '@/components/Redundancy/PairEvents';
import PairPicture from '@/components/Redundancy/PairPicture';
import PairSync from '@/components/Redundancy/PairSync';
import {
    type InstanceRedundancy,
    type PairState,
    type PairValues,
    type RedundancyMode,
    canMove,
    CLOCK_PROBLEM,
    changeHostSetting,
    changeMode,
    getBoundInstances,
    getHostSetting,
    getHostSettings,
    getSetting,
    hasHostSetting,
    isEncrypted,
    getMode,
    getPairSummary,
    getRedundancy,
    getSelectableModes,
    parsePair,
    watchPair,
} from '@/helpers/redundancy';
import {
    AREA_NAMES,
    addSample,
    describeReason,
    getMainArea,
    getSpeed,
    getSyncAreas,
    parseEvents,
    type PairDetails,
    type SpeedSample,
} from '@/helpers/redundancyDetails';
import { sendToHostAsync } from '@/helpers/osUpdates';

/** How long admin waits for the answer of `redundancyMove` */
const MOVE_ANSWER_TIMEOUT_MS = 10_000;
/** How often admin asks js-controller for the details while the dialog is open */
const DETAILS_INTERVAL_MS = 1_000;
/** How long admin waits for the details */
const DETAILS_TIMEOUT_MS = 5_000;
/** After so many questions without an answer the user has to know it */
const MAX_FAILURES = 5;

type PairTab = 'sync' | 'instances' | 'events';

/** What the modes mean for the instance on the slave */
const MODE_DESCRIPTIONS: Record<RedundancyMode, string> = {
    cold: 'Only starts when its host becomes the master',
    warm: 'Runs and has its data, but no connections',
    hot: 'Runs with its connections, but sends nothing',
    none: 'Only runs on one of the hosts',
};

const styles: Record<string, any> = {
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
    /** The user wants to change the addresses or the second connection */
    onSetup: () => void;
    /** The user wants to let the master work alone again */
    onEnd: (pair: PairState) => void;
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
    tab: PairTab;
    /** What js-controller says about the copy, null as long as it has not answered */
    details: PairDetails | null;
    /** How much was sent the last times */
    samples: SpeedSample[];
    /** Why there are no details */
    detailsError: string;
}

/** Shows how a redundant pair is, moves the role of the master and sets what the instances do on the slave */
export default class RedundancyDialog extends Component<RedundancyDialogProps, RedundancyDialogState> {
    private mounted = false;

    private stopWatching: (() => void) | null = null;

    private detailsTimer: ReturnType<typeof setTimeout> | null = null;

    /** Questions for details without an answer, one after another */
    private failures = 0;

    constructor(props: RedundancyDialogProps) {
        super(props);
        this.state = {
            values: {},
            instances: null,
            openInstance: '',
            confirmMove: false,
            movingTo: '',
            error: '',
            tab: 'sync',
            details: null,
            samples: [],
            detailsError: '',
        };
    }

    componentDidMount(): void {
        this.mounted = true;
        this.stopWatching = watchPair(this.props.socket, this.props.hostId, values =>
            this.setState(({ movingTo }) => ({
                values,
                movingTo: values.master === movingTo ? '' : movingTo,
            })),
        );
        void this.readDetails();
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
        if (this.detailsTimer) {
            clearTimeout(this.detailsTimer);
        }
    }

    /** Get everything about the copy, again and again */
    async readDetails(): Promise<void> {
        let details: PairDetails | null = null;
        let error = '';
        try {
            const answer = await sendToHostAsync<PairDetails | { error: string } | null>(
                this.props.socket,
                this.props.hostId,
                'redundancyDetails',
                null,
                DETAILS_TIMEOUT_MS,
            );
            if (answer && 'databases' in answer) {
                details = answer;
            } else {
                error = answer?.error ?? '';
            }
        } catch (e) {
            error = (e as Error).message;
        }
        if (!this.mounted) {
            return;
        }
        if (details) {
            const { time, bytesSent } = details;
            this.failures = 0;
            this.setState(({ samples }) => ({
                details,
                samples: addSample(samples, { time, bytesSent }),
                detailsError: '',
            }));
        } else if (++this.failures >= MAX_FAILURES) {
            // while the role moves nobody answers for some seconds
            this.setState({ details: null, samples: [], detailsError: error });
        }
        this.detailsTimer = setTimeout(() => void this.readDetails(), DETAILS_INTERVAL_MS);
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

    /** How the slave is, in a few words */
    getSlaveInfo(pair: PairState): string {
        const { t } = this.props;
        if (!pair.partner) {
            return t('Does not answer');
        }
        const area = this.state.details && getMainArea(getSyncAreas(this.state.details));
        if (area?.state === 'copying') {
            const percent = area.percent === null ? '' : `, ${area.percent} %`;
            return `${t('Is being copied')}: ${t(AREA_NAMES[area.name])}${percent}`;
        }
        if (pair.behind === null) {
            return t('Gets a copy of all data');
        }
        return pair.behind ? t('%s changes still to copy', pair.behind) : t('Has all data');
    }

    /** What an instance does on the slave right now */
    renderInstanceState(instance: ioBroker.InstanceObject): JSX.Element | null {
        const { t } = this.props;
        const { details } = this.state;
        if (!instance.common.enabled || !details || getMode(instance) === 'none') {
            return null;
        }
        return details.running.includes(instance._id) ? (
            <Chip
                size="small"
                variant="outlined"
                color="success"
                icon={<RunningIcon />}
                label={t('Runs already')}
            />
        ) : (
            <Typography
                variant="body2"
                color="textSecondary"
            >
                {t('Starts with its host')}
            </Typography>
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

    /**
     * Change an encrypted setting on one of the hosts
     *
     * @param instance the instance
     * @param address address of the host
     * @param name name of the setting
     * @param value the new value, null: the normal one
     */
    async saveSecret(
        instance: ioBroker.InstanceObject,
        address: string,
        name: string,
        value: string | null,
    ): Promise<void> {
        try {
            const encrypted = value === null ? null : await this.props.socket.encrypt(value);
            await this.save(instance, changeHostSetting(instance, address, name, encrypted));
        } catch (e) {
            this.showError(e);
        }
    }

    /** A password or a key. What is stored is not shown, only whether there is something */
    renderSecret(instance: ioBroker.InstanceObject, address: string, name: string): JSX.Element {
        const { t } = this.props;
        const isOwn = hasHostSetting(instance, address, name);
        return (
            <TextField
                // empty again after it was stored
                key={`${name}/${address}/${JSON.stringify(getHostSetting(instance, address, name))}`}
                variant="standard"
                type="password"
                autoComplete="new-password"
                label={t('%s on %s', name, address)}
                placeholder={isOwn ? '••••••••' : ''}
                helperText={t(isOwn ? 'Own value for this host' : 'Same as in the settings of the instance')}
                onBlur={e => {
                    if (e.target.value) {
                        void this.saveSecret(instance, address, name, e.target.value);
                    }
                }}
                slotProps={{
                    inputLabel: { shrink: true },
                    input: {
                        endAdornment: isOwn ? (
                            <Tooltip title={t('Use the value of the instance')}>
                                <IconButton
                                    size="small"
                                    onClick={() => void this.saveSecret(instance, address, name, null)}
                                >
                                    <CloseIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        ) : undefined,
                    },
                }}
            />
        );
    }

    /** The settings of an instance that can be different on both hosts */
    renderHostSettings(pair: PairState, instance: ioBroker.InstanceObject, names: string[]): JSX.Element {
        const addresses = [pair.master, pair.slave].sort();
        return (
            <Box sx={styles.settings}>
                {names.flatMap(name =>
                    addresses.map(address => {
                        if (isEncrypted(instance, name)) {
                            return this.renderSecret(instance, address, name);
                        }
                        const value = getHostSetting(instance, address, name);
                        const save = (newValue: string): void => {
                            if (newValue !== value) {
                                void this.save(instance, changeHostSetting(instance, address, name, newValue));
                            }
                        };
                        const setting = getSetting(instance, name) ?? value;
                        const isDevice = typeof setting === 'string' && setting.startsWith('/dev/');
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
                    <TableCell>{this.renderInstanceState(instance)}</TableCell>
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
                                {t(...describeReason(problem))}
                            </Typography>
                        ) : null}
                    </TableCell>
                </TableRow>
                {isOpen ? (
                    <TableRow>
                        <TableCell colSpan={5}>{this.renderHostSettings(pair, instance, names)}</TableCell>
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
                                <TableCell>{t('Mode')}</TableCell>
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
        const bound = getBoundInstances(this.state.instances ?? [], pair.master);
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
                                bound.join(', '),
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
                            <div key={id}>
                                {id === CLOCK_PROBLEM ? '' : `${id}: `}
                                {t(...describeReason(reason))}
                            </div>
                        ))}
                    </Alert>
                )}
                {this.renderAddressHint(pair)}
                <PairPicture
                    pair={pair}
                    details={this.state.details}
                    speed={getSpeed(this.state.samples)}
                    slaveInfo={this.getSlaveInfo(pair)}
                    t={t}
                />
                <Tabs
                    variant="scrollable"
                    allowScrollButtonsMobile
                    value={this.state.tab}
                    onChange={(_e, tab: PairTab) => this.setState({ tab })}
                    sx={{ mb: 1 }}
                >
                    <Tab
                        value="sync"
                        label={t('Synchronization')}
                    />
                    <Tab
                        value="instances"
                        label={t('Instances')}
                    />
                    <Tab
                        value="events"
                        label={t('Events')}
                    />
                </Tabs>
                {this.renderTab(pair)}
            </>
        );
    }

    renderTab(pair: PairState): JSX.Element {
        const { t } = this.props;
        const { tab, details, detailsError, samples, instances, values } = this.state;
        if (tab === 'instances') {
            return this.renderInstances(pair);
        }
        if (tab === 'events') {
            return (
                <PairEvents
                    events={parseEvents(values.events)}
                    lang={I18n.getLanguage()}
                    t={t}
                />
            );
        }
        if (details) {
            return (
                <PairSync
                    details={details}
                    speed={getSpeed(samples)}
                    instances={instances}
                    t={t}
                />
            );
        }
        return detailsError ? (
            <Alert severity="warning">{t('js-controller does not say what it is copying: %s', detailsError)}</Alert>
        ) : (
            <CircularProgress size={28} />
        );
    }

    render(): JSX.Element {
        const { t } = this.props;
        const pair = parsePair(this.state.values);
        return (
            <Dialog
                open={!0}
                maxWidth="lg"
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
                <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                    <Button
                        startIcon={<SettingsIcon />}
                        disabled={!pair}
                        onClick={() => this.props.onSetup()}
                    >
                        {t('Change setup')}
                    </Button>
                    <Button
                        sx={{ mr: 'auto' }}
                        startIcon={<EndIcon />}
                        disabled={!pair || !!this.state.movingTo}
                        onClick={() => pair && this.props.onEnd(pair)}
                    >
                        {t('End the pair')}
                    </Button>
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
