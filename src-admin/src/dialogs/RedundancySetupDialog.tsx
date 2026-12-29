import React, { useCallback, useEffect, useState, type JSX } from 'react';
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
    MenuItem,
    Paper,
    Radio,
    Step,
    StepLabel,
    Stepper,
    TextField,
    Typography,
    useMediaQuery,
    useTheme,
} from '@mui/material';
import {
    ArrowBack as BackIcon,
    ArrowForward as NextIcon,
    Block as NoneIcon,
    Cable as SerialIcon,
    CheckCircle as OkIcon,
    Close as CloseIcon,
    ErrorOutlined as ErrorIcon,
    Lan as LanIcon,
    Refresh as RefreshIcon,
    Usb as UsbIcon,
    WarningAmber as WarningIcon,
    Wifi as WifiIcon,
} from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import CommandBox from '@/components/Redundancy/CommandBox';
import SerialWiring from '@/components/Redundancy/SerialWiring';
import { getPairSummary, type PairState } from '@/helpers/redundancy';
import {
    checkLine,
    checkMain,
    getAddressCommands,
    getAddressesToCheck,
    getChecks,
    getDirectCards,
    getInitialValues,
    getMainAddresses,
    getPinsPort,
    getPortProblem,
    getSetupMessage,
    hasDirectAddress,
    parseJoinCommand,
    proposeDirect,
    type LineType,
    type NetworkCard,
    type SetupError,
    type SetupInfo,
    type SetupResult,
    type SetupValues,
    updateValues,
} from '@/helpers/redundancySetup';
import { sendToHostAsync } from '@/helpers/osUpdates';

/** How long admin waits for an answer. js-controller waits some seconds for every address that does not answer */
const ANSWER_TIMEOUT_MS = 30_000;
/** Where everything is described */
const MANUAL_URL = 'https://github.com/ioBroker/ioBroker.js-controller/blob/feature/redundancy/doc/redundancy.md';

const STEPS = ['Preparation', 'Main network', 'Second connection', 'Check', 'Commands'] as const;

const CARD_KINDS: Record<NetworkCard['kind'], string> = {
    ethernet: 'LAN',
    usb: 'USB network adapter',
    wifi: 'WLAN',
    thunderbolt: 'Thunderbolt',
    virtual: 'Virtual network card',
};

const styles: Record<string, any> = {
    choice: {
        p: 1.5,
        my: 1,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 1,
        cursor: 'pointer',
        '&:hover': { backgroundColor: 'action.hover' },
    },
    chosen: {
        borderColor: 'primary.main',
    },
    fields: {
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
        gap: 2,
        my: 2,
    },
    check: {
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        py: 0.75,
    },
};

interface RedundancySetupDialogProps {
    socket: AdminConnection;
    /** ID of the host, e.g. `system.host.raspi` */
    hostId: string;
    hostName: string;
    /** The pair the host belongs to, null if it works alone */
    pair: PairState | null;
    t: Translate;
    onClose: () => void;
}

/** Leads through the setup of a redundant pair */
export default function RedundancySetupDialog(props: RedundancySetupDialogProps): JSX.Element {
    const { socket, hostId, hostName, pair, t, onClose } = props;
    const isNarrow = useMediaQuery(useTheme().breakpoints.down('sm'));
    const [step, setStep] = useState(0);
    const [info, setInfo] = useState<SetupInfo | null>(null);
    const [values, setValues] = useState<SetupValues | null>(null);
    const [joinCommand, setJoinCommand] = useState('');
    /** Errors are only shown after the user has tried to go on */
    const [areErrorsShown, setAreErrorsShown] = useState(false);
    const [answers, setAnswers] = useState<Record<string, boolean> | null>(null);
    const [isReplaceConfirmed, setIsReplaceConfirmed] = useState(false);
    const [isBusy, setIsBusy] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState<SetupResult | null>(null);

    const ask = useCallback(
        async <T,>(command: string, message: unknown = null): Promise<T | null> => {
            setIsBusy(true);
            setError('');
            try {
                const answer = await sendToHostAsync<T & { error?: string }>(
                    socket,
                    hostId,
                    command,
                    message,
                    ANSWER_TIMEOUT_MS,
                );
                if (!answer || answer.error) {
                    throw new Error(answer?.error ?? 'js-controller does not answer');
                }
                return answer;
            } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
                return null;
            } finally {
                setIsBusy(false);
            }
        },
        [socket, hostId],
    );

    const readInfo = useCallback(async (): Promise<void> => {
        const answer = await ask<SetupInfo>('redundancySetupInfo');
        if (answer) {
            setInfo(answer);
            setValues(former => (former ? updateValues(answer, former) : getInitialValues(answer)));
        }
    }, [ask]);

    useEffect(() => void readInfo(), [readInfo]);

    const checkAddresses = async (current: SetupValues): Promise<void> => {
        setAnswers(null);
        const message = { addresses: getAddressesToCheck(current) };
        const [answer] = await Promise.all([
            ask<{ answers: Record<string, boolean> }>('redundancyCheckAddresses', message),
            // the address of the second card can be new
            sendToHostAsync<SetupInfo & { error?: string }>(
                socket,
                hostId,
                'redundancySetupInfo',
                null,
                ANSWER_TIMEOUT_MS,
            )
                .then(next => !next.error && setInfo(next))
                .catch(() => {}),
        ]);
        setAnswers(answer?.answers ?? null);
    };

    const change = (part: Partial<SetupValues>): void => setValues(former => former && { ...former, ...part });

    const showError = (problem: SetupError | undefined): string | undefined => problem && t(...problem);

    const renderChoice = (isChosen: boolean, onChoose: () => void, content: JSX.Element, key: string): JSX.Element => (
        <Paper
            key={key}
            variant="outlined"
            sx={{ ...styles.choice, ...(isChosen && styles.chosen) }}
            onClick={onChoose}
        >
            <Radio
                size="small"
                sx={{ p: 0, mt: 0.25 }}
                checked={isChosen}
                onChange={onChoose}
                slotProps={{ input: { 'aria-label': key } }}
            />
            {content}
        </Paper>
    );

    const renderText = (title: string, text: string, icon?: JSX.Element): JSX.Element => (
        <>
            {icon}
            <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2">{title}</Typography>
                <Typography
                    variant="body2"
                    color="textSecondary"
                >
                    {text}
                </Typography>
            </Box>
        </>
    );

    const renderRepeat = (): JSX.Element => (
        <Button
            size="small"
            variant="outlined"
            startIcon={isBusy ? <CircularProgress size={16} /> : <RefreshIcon />}
            disabled={isBusy}
            onClick={() => void readInfo()}
        >
            {t('Check again')}
        </Button>
    );

    const renderProblem = ({ type, text }: SetupInfo['problems'][0]): JSX.Element => {
        const texts = {
            platform: t('A redundant pair only works on Linux'),
            systemd: t('This host does not use systemd, e.g. as it is a container. The service for the pair needs it'),
            programs: t('Some programs are missing. Install them with this command:'),
            database: t('The settings of the databases do not fit: %s', text),
        };
        return (
            <Alert
                key={`${type}/${text}`}
                severity="error"
                sx={{ my: 1, '& .MuiAlert-message': { flexGrow: 1, minWidth: 0 } }}
            >
                {texts[type]}
                {type === 'programs' ? (
                    <CommandBox
                        commands={[`sudo apt install ${text}`]}
                        t={t}
                    />
                ) : null}
            </Alert>
        );
    };

    const renderPreparation = (host: SetupInfo, current: SetupValues): JSX.Element => {
        const canRead = !joinCommand || current.key;
        return (
            <>
                <Typography
                    variant="body2"
                    sx={{ mb: 1 }}
                >
                    {t(
                        'Two hosts work as one ioBroker system. The master runs everything, and the slave keeps a copy and takes over within seconds if the master fails.',
                    )}{' '}
                    <Link
                        href={MANUAL_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {t('Manual')}
                    </Link>
                </Typography>
                {/* admin runs on the master, and as a second host it would lose its data */}
                {host.pair ? null : (
                    <>
                        {renderChoice(
                            !current.join,
                            () => {
                                setJoinCommand('');
                                setValues(getInitialValues(host));
                            },
                            renderText(
                                t('This is the first host'),
                                t('It keeps its system. The other host gets everything from it. Start here.'),
                            ),
                            'first',
                        )}
                        {renderChoice(
                            current.join,
                            () => change({ join: true }),
                            renderText(
                                t('This is the second host'),
                                t(
                                    'It gets everything from the first one. Its own objects, states and files are replaced.',
                                ),
                            ),
                            'second',
                        )}
                    </>
                )}
                {current.join ? (
                    <TextField
                        variant="standard"
                        fullWidth
                        multiline
                        minRows={3}
                        margin="normal"
                        label={t('Command that the first host has shown for this one')}
                        placeholder="iobroker redundancy setup --join ..."
                        value={joinCommand}
                        error={!canRead}
                        helperText={
                            canRead
                                ? t('It contains the addresses and the key of the pair')
                                : t('This is not the command of the first host. Please copy all of it')
                        }
                        onChange={e => {
                            const text = e.target.value;
                            setJoinCommand(text);
                            setValues(parseJoinCommand(text, host) ?? { ...getInitialValues(host), join: true });
                        }}
                    />
                ) : null}
                {host.problems.map(renderProblem)}
                {host.problems.length ? (
                    renderRepeat()
                ) : (
                    <Alert
                        severity="success"
                        sx={{ mt: 1 }}
                    >
                        {t('This host has everything a redundant pair needs')}
                    </Alert>
                )}
            </>
        );
    };

    const renderMain = (host: SetupInfo, current: SetupValues): JSX.Element => {
        const errors = areErrorsShown ? checkMain(host, current) : {};
        const addresses = getMainAddresses(host);
        const own = addresses.find(({ address }) => address === current.address);
        const renderField = (name: 'shared' | 'partner' | 'router', label: string, help: string): JSX.Element => (
            <TextField
                variant="standard"
                label={label}
                value={current[name]}
                disabled={current.join}
                error={!!errors[name]}
                helperText={showError(errors[name]) ?? help}
                onChange={e => change({ [name]: e.target.value.trim() })}
            />
        );
        return (
            <>
                <Typography variant="body2">
                    {t(
                        'Every host has an address of its own, and the master also has the shared one. All devices, apps and browsers use the shared address.',
                    )}
                </Typography>
                <Box sx={styles.fields}>
                    <TextField
                        variant="standard"
                        select
                        label={t('Address of this host')}
                        value={own ? current.address : ''}
                        disabled={current.join}
                        error={!!errors.address || (current.join && !own)}
                        helperText={
                            showError(errors.address) ??
                            (current.join && !own
                                ? t('This host does not have the address %s', current.address)
                                : t('Network card with the connection to the router'))
                        }
                        onChange={e => change({ address: e.target.value })}
                    >
                        {addresses.map(({ card, address }) => (
                            <MenuItem
                                key={address}
                                value={address}
                            >
                                {`${address} (${card.name}, ${t(CARD_KINDS[card.kind])})`}
                            </MenuItem>
                        ))}
                    </TextField>
                    {renderField('partner', t('Address of the other host'), t('Its fixed address in the same network'))}
                    {renderField(
                        'shared',
                        t('Shared address'),
                        t('A free address in the same network, outside of the DHCP range'),
                    )}
                    {renderField(
                        'router',
                        t('Address of the router'),
                        t('It decides which host is cut off if both do not hear each other'),
                    )}
                </Box>
                {own?.isDynamic ? (
                    <Alert severity="warning">
                        {t(
                            'This host has got its address %s from the router, so it can change. Always give it the same one in the router, or set a fixed one.',
                            own.address,
                        )}
                    </Alert>
                ) : null}
            </>
        );
    };

    const renderNetworkLine = (host: SetupInfo, current: SetupValues): JSX.Element => {
        const errors = areErrorsShown ? checkLine(host, current) : {};
        const cards = getDirectCards(host, current);
        const card = cards.find(({ name }) => name === current.directCard);
        const isReady = hasDirectAddress(host, current);
        const isValid = !checkLine(host, current).direct;
        const describeCard = ({ kind, isConnected, addresses }: NetworkCard): string =>
            [
                t(CARD_KINDS[kind]),
                ...(isConnected === null ? [] : [t(isConnected ? 'Cable is plugged in' : 'No cable')]),
                addresses.map(({ address }) => address).join(', ') || t('No address yet'),
            ].join(' · ');
        if (!cards.length) {
            return (
                <Alert
                    severity="info"
                    action={renderRepeat()}
                >
                    {t('This host has no second network card. Plug in a USB network adapter, and check again.')}
                </Alert>
            );
        }
        return (
            <>
                {cards.map(entry => {
                    const Icon = entry.kind === 'wifi' ? WifiIcon : entry.kind === 'usb' ? UsbIcon : LanIcon;
                    return renderChoice(
                        entry.name === current.directCard,
                        () =>
                            change({
                                directCard: entry.name,
                                // the command of the first host has the addresses already
                                ...(!current.join && proposeDirect(host, { ...current, directPartner: '' }, entry)),
                            }),
                        renderText(entry.name, describeCard(entry), <Icon color="action" />),
                        entry.name,
                    );
                })}
                <Box sx={styles.fields}>
                    <TextField
                        variant="standard"
                        label={t('Address of this host on it')}
                        value={current.direct}
                        disabled={current.join}
                        error={!!errors.direct}
                        helperText={showError(errors.direct) ?? t('In a network that is not used anywhere else')}
                        onChange={e => change({ direct: e.target.value.trim() })}
                    />
                    <TextField
                        variant="standard"
                        label={t('Address of the other host on it')}
                        value={current.directPartner}
                        disabled={current.join}
                        error={!!errors.directPartner}
                        helperText={showError(errors.directPartner)}
                        onChange={e => change({ directPartner: e.target.value.trim() })}
                    />
                </Box>
                {isReady ? (
                    <Alert severity="success">{t('This host already has the address %s', current.direct)}</Alert>
                ) : card && isValid ? (
                    <Alert
                        severity="info"
                        sx={{ '& .MuiAlert-message': { flexGrow: 1, minWidth: 0 } }}
                    >
                        {host.networkManager
                            ? t('Give the network card %s its address with these commands:', card.name)
                            : t(
                                  'Give the network card %s its address. These commands only work until the next restart:',
                                  card.name,
                              )}
                        <CommandBox
                            commands={getAddressCommands(host.networkManager, card.name, current.direct)}
                            t={t}
                        />
                        {renderRepeat()}
                    </Alert>
                ) : null}
            </>
        );
    };

    const renderSerialLine = (host: SetupInfo, current: SetupValues): JSX.Element => {
        const errors = areErrorsShown ? checkLine(host, current) : {};
        const port = host.serialPorts.find(entry => entry.port === current.serial);
        const problem = port && getPortProblem(port);
        return (
            <>
                <SerialWiring t={t} />
                <Alert
                    severity="warning"
                    sx={{ my: 1 }}
                >
                    {t(
                        'Do not leave out the resistors, or the running host feeds the other one through the data line. Only 3.3 V, never 5 V, and wires shorter than 1 m.',
                    )}
                </Alert>
                <Typography
                    variant="body2"
                    color="textSecondary"
                >
                    {t(
                        'Two USB serial adapters with 3.3 V work too, connected the same way. Only signs of life use this line, so nothing is copied while the main network does not work.',
                    )}
                </Typography>
                <Box sx={{ ...styles.fields, alignItems: 'start' }}>
                    <TextField
                        variant="standard"
                        select={!!host.serialPorts.length}
                        label={t('Serial port')}
                        value={host.serialPorts.length && !port ? '' : current.serial}
                        placeholder="/dev/serial0"
                        error={!!errors.serial || !!problem}
                        helperText={showError(errors.serial) ?? (problem ? showError(problem) : '')}
                        onChange={e => change({ serial: e.target.value.trim() })}
                    >
                        {host.serialPorts.map(entry => (
                            <MenuItem
                                key={entry.port}
                                value={entry.port}
                            >
                                {entry.port}
                                {entry.isOnPins ? ` (${t('Pins 8 and 10')})` : ''}
                                {entry.usedBy.length ? ` (${entry.usedBy.join(', ')})` : ''}
                            </MenuItem>
                        ))}
                    </TextField>
                    <Box>{renderRepeat()}</Box>
                </Box>
                <Alert severity="info">
                    <div>
                        {t(
                            'Raspberry Pi 3 and 4: switch the port on with "sudo raspi-config", "Interface Options", "Serial Port", without a login. It is /dev/serial0.',
                        )}
                    </div>
                    <div>
                        {t(
                            'Raspberry Pi 5: add the line "dtparam=uart0=on" to /boot/firmware/config.txt and restart. It is /dev/ttyAMA0.',
                        )}
                    </div>
                </Alert>
            </>
        );
    };

    const renderLine = (host: SetupInfo, current: SetupValues): JSX.Element => {
        const lines: { line: LineType; title: string; text: string; icon: JSX.Element }[] = [
            {
                line: 'network',
                title: t('Second network cable (recommended)'),
                text: t('Directly from host to host, e.g. with a USB network adapter on each side'),
                icon: <LanIcon color="action" />,
            },
            {
                line: 'serial',
                title: t('Serial line'),
                text: t('Three wires between two Raspberry Pi, or two USB serial adapters'),
                icon: <SerialIcon color="action" />,
            },
            {
                line: 'none',
                title: t('No second connection'),
                text: t('If the switch fails, nobody is the master until it is back'),
                icon: <NoneIcon color="action" />,
            },
        ];
        return (
            <>
                <Typography variant="body2">
                    {t(
                        'With a second connection the hosts can tell a broken switch or cable from a failed host. If the main network fails, the master goes on.',
                    )}
                </Typography>
                {lines
                    // the first host has decided it
                    .filter(({ line }) => !current.join || line === current.line)
                    .map(({ line, title, text, icon }) =>
                        renderChoice(
                            line === current.line,
                            () => {
                                setAreErrorsShown(false);
                                change({
                                    line,
                                    ...(line === 'serial' && !current.serial && { serial: getPinsPort(host) ?? '' }),
                                });
                            },
                            renderText(title, text, icon),
                            line,
                        ),
                    )}
                <Box sx={{ mt: 2 }}>
                    {current.line === 'network' ? renderNetworkLine(host, current) : null}
                    {current.line === 'serial' ? renderSerialLine(host, current) : null}
                </Box>
            </>
        );
    };

    const checks = info && values && answers ? getChecks(info, values, answers) : null;

    const renderCheck = (current: SetupValues): JSX.Element => {
        const icons = {
            success: <OkIcon color="success" />,
            warning: <WarningIcon color="warning" />,
            error: <ErrorIcon color="error" />,
        };
        return (
            <>
                {checks ? (
                    checks.map(({ severity, text }) => (
                        <Box
                            key={text[0]}
                            sx={styles.check}
                        >
                            {icons[severity]}
                            <Typography variant="body2">{t(...text)}</Typography>
                        </Box>
                    ))
                ) : isBusy ? (
                    <Box sx={styles.check}>
                        <CircularProgress size={24} />
                        <Typography variant="body2">{t('Looking for the hosts and the router')}</Typography>
                    </Box>
                ) : null}
                <Button
                    size="small"
                    variant="outlined"
                    sx={{ my: 1 }}
                    startIcon={<RefreshIcon />}
                    disabled={isBusy}
                    onClick={() => void checkAddresses(current)}
                >
                    {t('Check again')}
                </Button>
                {checks?.some(({ severity }) => severity === 'warning') &&
                !checks.some(({ severity }) => severity === 'error') ? (
                    <Alert severity="info">{t('You can go on. What is yellow can be repaired later too.')}</Alert>
                ) : null}
                {current.join ? (
                    <Alert
                        severity="warning"
                        sx={{ mt: 1 }}
                    >
                        {t(
                            'All objects, states and files of this host are replaced by the ones of %s. Make a backup if you still need them.',
                            current.partner,
                        )}
                        <br />
                        <FormControlLabel
                            control={
                                <Checkbox
                                    checked={isReplaceConfirmed}
                                    onChange={e => setIsReplaceConfirmed(e.target.checked)}
                                />
                            }
                            label={t('Replace the data of this host')}
                        />
                    </Alert>
                ) : null}
            </>
        );
    };

    const renderCommands = (current: SetupValues, { commands, joinCommand: command }: SetupResult): JSX.Element => {
        const { protocol, port } = window.location;
        const url = `${protocol}//${current.shared.split('/')[0]}${port ? `:${port}` : ''}/`;
        const summary = pair && getPairSummary(pair);
        return (
            <>
                <Alert severity="success">
                    {t('The settings are written. They are used after the restart of ioBroker.')}
                </Alert>
                <Typography
                    variant="subtitle2"
                    sx={{ mt: 2 }}
                >
                    {t('1. Run this on the console of this host. It installs the service and restarts ioBroker:')}
                </Typography>
                <CommandBox
                    commands={commands}
                    t={t}
                />
                {command ? (
                    <>
                        <Typography
                            variant="subtitle2"
                            sx={{ mt: 2 }}
                        >
                            {t(
                                '2. Then set up the other host with this command, on its console or in this dialog of its admin:',
                            )}
                        </Typography>
                        <CommandBox
                            commands={[command]}
                            t={t}
                        />
                        <Alert severity="warning">
                            {t('It contains the key of the pair, so keep it secret.')}{' '}
                            {current.line === 'serial'
                                ? t('If the serial port has another name there, change --serial.')
                                : null}
                        </Alert>
                    </>
                ) : null}
                <Typography
                    variant="body2"
                    sx={{ my: 2 }}
                >
                    {t('After that, admin is always here, whoever is the master:')} <Link href={url}>{url}</Link>
                </Typography>
                {summary ? (
                    <Alert severity={summary.severity}>{t(summary.text, pair.slave)}</Alert>
                ) : (
                    <Alert severity="info">
                        {t(
                            current.join
                                ? 'This host is the slave after the restart, and its own admin does not run then. Open the shared address to see how the pair is.'
                                : 'After the restart you see here how the pair is. It takes about a minute, as this host looks for the other one first.',
                        )}
                    </Alert>
                )}
            </>
        );
    };

    const renderStep = (): JSX.Element | null => {
        if (!info || !values) {
            return error ? null : <CircularProgress size={28} />;
        }
        if (step === 0) {
            return renderPreparation(info, values);
        }
        if (step === 1) {
            return renderMain(info, values);
        }
        if (step === 2) {
            return renderLine(info, values);
        }
        return step === 3 ? renderCheck(values) : result && renderCommands(values, result);
    };

    const goTo = (next: number): void => {
        setAreErrorsShown(false);
        setError('');
        setStep(next);
    };

    const goOn = async (): Promise<void> => {
        if (!info || !values) {
            return;
        }
        if (step === 1 || step === 2) {
            const errors = step === 1 ? checkMain(info, values) : checkLine(info, values);
            if (Object.keys(errors).length) {
                setAreErrorsShown(true);
                return;
            }
        }
        if (step === 3) {
            const answer = await ask<SetupResult>('redundancySetup', getSetupMessage(values));
            if (answer) {
                setResult(answer);
                goTo(4);
            }
            return;
        }
        goTo(step + 1);
        if (step === 2) {
            await checkAddresses(values);
        }
    };

    const canGoOn =
        !!info &&
        !!values &&
        !isBusy &&
        (step !== 0 || (!info.problems.length && (!values.join || !!values.key))) &&
        (step !== 3 ||
            (!!checks && !checks.some(({ severity }) => severity === 'error') && (!values.join || isReplaceConfirmed)));

    return (
        <Dialog
            open={!0}
            maxWidth="md"
            fullWidth
            fullScreen={isNarrow}
            // a click next to the dialog must not lose what was entered
            onClose={(_e, reason) => reason !== 'backdropClick' && onClose()}
        >
            <DialogTitle>{t('Set up a redundant pair with %s', hostName)}</DialogTitle>
            <DialogContent>
                <Stepper
                    activeStep={step}
                    alternativeLabel={!isNarrow}
                    sx={{ mb: 3, mt: 1 }}
                >
                    {STEPS.map((title, index) => (
                        <Step
                            key={title}
                            completed={index < step}
                        >
                            <StepLabel>{isNarrow ? null : t(title)}</StepLabel>
                        </Step>
                    ))}
                </Stepper>
                {isNarrow ? (
                    <Typography
                        variant="h6"
                        sx={{ mb: 1 }}
                    >
                        {t(STEPS[step])}
                    </Typography>
                ) : null}
                {renderStep()}
                {error ? (
                    <Alert
                        severity="error"
                        sx={{ mt: 2 }}
                    >
                        {error}
                    </Alert>
                ) : null}
            </DialogContent>
            <DialogActions>
                {step > 0 && step < 4 ? (
                    <Button
                        variant="outlined"
                        startIcon={<BackIcon />}
                        disabled={isBusy}
                        onClick={() => goTo(step - 1)}
                    >
                        {t('Back')}
                    </Button>
                ) : null}
                {step < 4 ? (
                    <Button
                        variant="contained"
                        endIcon={<NextIcon />}
                        disabled={!canGoOn}
                        onClick={() => void goOn()}
                    >
                        {t(step === 3 ? 'Set up' : 'Next')}
                    </Button>
                ) : null}
                <Button
                    variant="contained"
                    color="grey"
                    startIcon={<CloseIcon />}
                    onClick={onClose}
                >
                    {t(step < 4 ? 'Cancel' : 'Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
