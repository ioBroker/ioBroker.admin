/**
 * The log of one instance in a dialog, opened from the instance settings.
 *
 * It shows what the instance logged and what its host logged about it ("instance ... started", "terminated
 * with code 1"), live and from the log files, so a restart can be checked without leaving the settings.
 * The entries of the files come from the log search of the admin backend (`admin:searchLogs`), the new ones
 * from the live log of the socket.
 */
import React, { useCallback, useEffect, useRef, useState, type JSX } from 'react';

import {
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControl,
    IconButton,
    InputLabel,
    LinearProgress,
    MenuItem,
    Select,
    Tooltip,
    Typography,
} from '@mui/material';
import { amber, grey, red } from '@mui/material/colors';

import {
    ArrowDownward as IconDown,
    ArrowUpward as IconUp,
    CheckCircle as IconOk,
    Close as IconClose,
    ContentCopy as IconCopy,
    ErrorOutlined as IconError,
    PlayArrow as IconStart,
    Refresh as IconRestart,
    Warning as IconWarning,
} from '@mui/icons-material';

import { Utils, type AdminConnection, type ThemeType, type Translate } from '@iobroker/gui-components';

import { HostIcon } from '@/components/EntityIcon';
import { parseLogFileLine, type LogLineSaved } from '@/Workers/LogsWorker';
import AdminUtils from '@/helpers/AdminUtils';
import { sendPushRequest } from '@/helpers/pushRequest';

/** Time ranges in hours; `0` is "since the last start" */
const RANGES = [0, 1, 24, 168];

const LEVELS: ioBroker.LogLevel[] = ['silly', 'debug', 'info', 'warn', 'error'];

/** More entries are not kept */
const MAX_ENTRIES = 2000;

/** Entries of the instance asked from the files */
const MAX_ROWS_INSTANCE = 1000;

/** Entries of the host about the instance asked from the files */
const MAX_ROWS_HOST = 200;

/** Reading the files of another host can take long */
const SEARCH_TIMEOUT_MS = 120_000;

/** The host logs the start of the instance before the instance reports itself alive */
const START_MARGIN_MS = 30_000;

/** "Since the last start" never reads further back than this, in hours */
const MAX_SINCE_START_HOURS = 168;

const LEVEL_STORAGE_KEY = 'InstanceLog.level';

/** The direction is the one of the log tab: the newest entry is on top, `true` is the oldest on top */
const REVERSE_STORAGE_KEY = 'Log.reverse';

const styles: Record<string, any> = {
    paper: {
        height: '85vh',
    },
    title: {
        display: 'flex',
        alignItems: 'flex-end',
        columnGap: 2,
        rowGap: 1,
        flexWrap: 'wrap',
        pb: 1,
    },
    titleText: {
        flexGrow: 1,
        overflowWrap: 'anywhere',
    },
    select: {
        minWidth: 140,
    },
    status: {
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 3,
        pb: 1,
        minHeight: 32,
        boxSizing: 'border-box',
        fontSize: 14,
    },
    // lies on the line above the entries: they do not move when it comes and goes
    progress: {
        position: 'absolute',
        top: -2,
        left: 0,
        right: 0,
        height: 3,
        zIndex: 1,
    },
    content: {
        p: 0,
        fontFamily: 'monospace',
        fontSize: 13,
    },
    row: {
        display: 'grid',
        columnGap: 1,
        // in line with the title and the buttons
        px: 3,
        py: '2px',
    },
    rowOdd: {
        backgroundColor: 'action.hover',
    },
    message: {
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
    },
    hostName: {
        opacity: 0.6,
        marginRight: 8,
    },
    empty: {
        p: 3,
        opacity: 0.7,
    },
    actions: {
        px: 3,
        flexWrap: 'wrap',
        gap: 1,
        '& > :not(style) ~ :not(style)': { ml: 0 },
    },
    light_error: { color: red[800] },
    light_warn: { color: amber[800] },
    light_debug: { color: grey[800] },
    light_silly: { color: grey[700] },
    dark_error: { color: red[200] },
    dark_warn: { color: amber[200] },
    dark_debug: { color: '#b1b1b1' },
    dark_silly: { color: '#7e7e7e' },
};

interface LogEntry {
    key: number;
    ts: number;
    severity: string;
    from: string;
    message: LogLineSaved['message'];
}

interface InstanceLogDialogProps {
    socket: AdminConnection;
    t: Translate;
    themeType: ThemeType;
    /** e.g. `bluetooth-player.0` */
    instanceId: string;
    /** Host the instance runs on, without `system.host.` */
    host: string;
    /** Admin instance that searches the log files, e.g. `admin.0` */
    adminInstance: string;
    running: boolean;
    /** The instance can be started at all (it is not of mode `none`) */
    canStart: boolean;
    onClose: () => void;
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The message without the source and the process ID in front: `zigbee.0 (1234) text` -> `text`
 *
 * @param text message as logged
 * @param from source of the entry
 */
function stripSource(text: string, from: string): string {
    return text.replace(new RegExp(`^${escapeRegExp(from)} (\\(\\d+\\) )?`), '');
}

function isToday(ts: number): boolean {
    return new Date(ts).toDateString() === new Date().toDateString();
}

function formatTime(ts: number): string {
    const date = new Date(ts);
    const time = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}.${date.getMilliseconds().toString().padStart(3, '0')}`;
    if (isToday(ts)) {
        return time;
    }
    return `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')} ${time}`;
}

function getText(message: LogEntry['message']): string {
    return typeof message === 'object' ? message.original : message;
}

function getStorage(): Storage {
    return ((window as any)._localStorage as Storage) || window.localStorage;
}

function getStoredLevel(): ioBroker.LogLevel {
    const level = getStorage().getItem(LEVEL_STORAGE_KEY);
    return LEVELS.includes(level as ioBroker.LogLevel) ? (level as ioBroker.LogLevel) : 'silly';
}

export default function InstanceLogDialog(props: InstanceLogDialogProps): JSX.Element {
    const { socket, t, instanceId, host, adminInstance } = props;
    const hostSource = `host.${host}`;

    const [range, setRange] = useState<number>(props.running ? 0 : 24);
    const [level, setLevel] = useState<ioBroker.LogLevel>(getStoredLevel);
    /** The oldest entry is on top */
    const [reverse, setReverse] = useState(() => getStorage().getItem(REVERSE_STORAGE_KEY) === 'true');
    /** With "since the last start": entries before this time are hidden. `null` while it is not known */
    const [sinceTs, setSinceTs] = useState<number | null>(null);
    const [startKnown, setStartKnown] = useState(false);
    /** With a time range: its start */
    const [rangeFrom, setRangeFrom] = useState(0);
    const [entries, setEntries] = useState<LogEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [truncated, setTruncated] = useState(false);

    const scrollRef = useRef<HTMLDivElement | null>(null);
    /** The list follows the new entries while it is scrolled to the newest one */
    const atNewestRef = useRef(true);
    const keyRef = useRef(0);
    /** Start time the files were searched with, so a restart from here does not search again */
    const sinceRef = useRef<number | null>(null);

    /** The host also logs about the instance: `instance system.adapter.zigbee.0 started with pid 1234` */
    const aboutInstance = useRef(new RegExp(`system\\.adapter\\.${escapeRegExp(instanceId)}(?!\\d)`)).current;

    const isOwnEntry = useCallback(
        (from: string, text: string): boolean =>
            from === instanceId || (from === hostSource && aboutInstance.test(text)),
        [instanceId, hostSource, aboutInstance],
    );

    const toEntry = useCallback((ts: number, severity: string, from: string, text: string): LogEntry => {
        // the keys only grow, also for entries of the same millisecond
        keyRef.current = Math.max(ts, keyRef.current + 1);
        return {
            key: keyRef.current,
            ts,
            severity,
            from,
            message: AdminUtils.parseColorMessage(stripSource(text, from)),
        };
    }, []);

    // when the instance started; it is read once, so the entries do not disappear by themselves
    useEffect(() => {
        void socket
            .getState(`system.adapter.${instanceId}.alive`)
            .then(state => {
                if (state?.val && state.lc) {
                    sinceRef.current = state.lc - START_MARGIN_MS;
                    setSinceTs(state.lc - START_MARGIN_MS);
                }
            })
            .catch(() => {})
            .finally(() => setStartKnown(true));
    }, [socket, instanceId]);

    // the live log
    useEffect(() => {
        const onLog = (line: { severity: string; ts: number; message: string; from: string }): void => {
            if (line && typeof line === 'object' && isOwnEntry(line.from, line.message)) {
                const entry = toEntry(line.ts, line.severity, line.from, line.message);
                setEntries(list => [...list, entry].slice(-MAX_ENTRIES));
            }
        };
        socket.registerLogHandler(onLog);
        return () => socket.unregisterLogHandler(onLog);
    }, [socket, isOwnEntry, toEntry]);

    // the entries of the log files
    useEffect(() => {
        if (!startKnown) {
            return;
        }
        let hours = range;
        if (!hours) {
            hours = sinceRef.current
                ? Math.min(Math.ceil((Date.now() - sinceRef.current) / 3_600_000) || 1, MAX_SINCE_START_HOURS)
                : 24;
        }
        let cancelled = false;
        // the time range starts when it was chosen; the live entries go on adding to it
        setRangeFrom(range ? Date.now() - range * 3_600_000 : 0);
        setLoading(true);
        setError('');

        type Answer = { lines?: string[]; truncated?: boolean; until?: number; error?: string } | string | null;
        const search = (source: string, maxRows: number, text?: string): Promise<Answer> =>
            sendPushRequest<Answer>(
                socket,
                adminInstance,
                'admin:searchLogs',
                {
                    host: `system.host.${host}`,
                    hours,
                    level: level === 'silly' ? undefined : level,
                    source,
                    text,
                    maxRows,
                },
                SEARCH_TIMEOUT_MS,
            );

        void Promise.all([
            search(instanceId, MAX_ROWS_INSTANCE),
            search(hostSource, MAX_ROWS_HOST, `system.adapter.${instanceId}`),
        ])
            .then(answers => {
                if (cancelled) {
                    return;
                }
                const found: LogLineSaved[] = [];
                let until = Date.now();
                let isTruncated = false;
                for (const answer of answers) {
                    // a missing permission is answered with a plain text
                    if (!answer || typeof answer !== 'object' || !Array.isArray(answer.lines)) {
                        throw new Error((typeof answer === 'string' ? answer : answer?.error) || 'no answer');
                    }
                    until = Math.min(until, answer.until || until);
                    isTruncated ||= !!answer.truncated && answer === answers[0];
                    for (const line of answer.lines) {
                        const item = parseLogFileLine(line);
                        if (item && isOwnEntry(item.from, item.message as string)) {
                            found.push(item);
                        }
                    }
                }
                found.sort((a, b) => a.ts - b.ts);
                keyRef.current = 0;
                const fromFiles = found.map(item => toEntry(item.ts, item.severity, item.from, item.message as string));
                // the live log went on while the files were read: keep what is newer than them
                setEntries(list => {
                    const newer = list.filter(entry => entry.ts > until);
                    newer.forEach(entry => {
                        keyRef.current = Math.max(entry.ts, keyRef.current + 1);
                        entry.key = keyRef.current;
                    });
                    return [...fromFiles, ...newer].slice(-MAX_ENTRIES);
                });
                setTruncated(isTruncated);
                atNewestRef.current = true;
                setLoading(false);
            })
            .catch((e: unknown) => {
                if (!cancelled) {
                    setError(t('Search failed: %s', (e as Error)?.message || String(e)));
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
        // `sinceRef` is read on purpose: a restart from here must not search the files again
    }, [startKnown, range, level, socket, adminInstance, host, hostSource, instanceId, isOwnEntry, toEntry, t]);

    const minLevel = LEVELS.indexOf(level);
    const minTs = range ? rangeFrom : sinceTs || 0;
    const shown = entries.filter(
        entry => entry.ts >= minTs && LEVELS.indexOf(entry.severity as ioBroker.LogLevel) >= minLevel,
    );
    const errors = shown.filter(entry => entry.severity === 'error').length;
    const warnings = shown.filter(entry => entry.severity === 'warn').length;
    const ordered = reverse ? shown : [...shown].reverse();
    // the time of an entry of another day has its date in front
    const timeWidth = shown.some(entry => !isToday(entry.ts)) ? 190 : 100;

    // follow the new entries while the list is scrolled to the newest one
    useEffect(() => {
        if (atNewestRef.current && scrollRef.current) {
            scrollRef.current.scrollTop = reverse ? scrollRef.current.scrollHeight : 0;
        }
    }, [shown.length, reverse]);

    const restart = (): void => {
        // from now on: what the instance logs while it stops and starts again
        setSinceTs(Date.now());
        setRange(0);
        atNewestRef.current = true;
        socket
            .extendObject(`system.adapter.${instanceId}`, props.running ? {} : { common: { enabled: true } })
            .catch(e => window.alert(`Cannot restart ${instanceId}: ${e}`));
    };

    const copy = (): void => {
        Utils.copyToClipboard(
            ordered
                .map(
                    entry =>
                        `${formatTime(entry.ts)} ${entry.severity.padEnd(5)} ${entry.from}: ${getText(entry.message)}`,
                )
                .join('\n'),
        );
    };

    const renderStatus = (): JSX.Element => {
        if (error) {
            return <Typography sx={styles[`${props.themeType}_error`]}>{error}</Typography>;
        }
        if (loading) {
            return <Typography>{t('Loading...')}</Typography>;
        }
        return (
            <>
                {errors || warnings ? (
                    <>
                        {errors ? <IconError sx={{ ...styles[`${props.themeType}_error`], fontSize: 20 }} /> : null}
                        {warnings ? <IconWarning sx={{ ...styles[`${props.themeType}_warn`], fontSize: 20 }} /> : null}
                        <Typography>{t('%s errors, %s warnings', errors, warnings)}</Typography>
                    </>
                ) : (
                    <>
                        <IconOk
                            color="success"
                            sx={{ fontSize: 20 }}
                        />
                        <Typography>{t('No errors and no warnings')}</Typography>
                    </>
                )}
                {truncated ? <Typography sx={{ opacity: 0.7 }}>· {t('Older entries are not shown')}</Typography> : null}
            </>
        );
    };

    return (
        <Dialog
            open={!0}
            onClose={props.onClose}
            fullWidth
            maxWidth="xl"
            sx={{ '& .MuiDialog-paper': styles.paper }}
        >
            <DialogTitle sx={styles.title}>
                <span style={styles.titleText}>{t('Log of %s', instanceId)}</span>
                <FormControl
                    variant="standard"
                    sx={styles.select}
                >
                    <InputLabel>{t('Period')}</InputLabel>
                    <Select
                        variant="standard"
                        value={range}
                        onChange={event => setRange(Number(event.target.value))}
                    >
                        {RANGES.map(hours => (
                            <MenuItem
                                key={hours}
                                value={hours}
                            >
                                {!hours
                                    ? t('Since the last start')
                                    : hours === 1
                                      ? t('1 hour')
                                      : hours < 72
                                        ? t('%s hours', hours)
                                        : t('%s days', hours / 24)}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
                <FormControl
                    variant="standard"
                    sx={styles.select}
                >
                    <InputLabel>{t('Level')}</InputLabel>
                    <Select
                        variant="standard"
                        value={level}
                        onChange={event => {
                            const value = event.target.value;
                            getStorage().setItem(LEVEL_STORAGE_KEY, value);
                            setLevel(value);
                        }}
                    >
                        {LEVELS.map(item => (
                            <MenuItem
                                key={item}
                                value={item}
                            >
                                {item}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
                <Tooltip title={t('Reverse output direction')}>
                    <IconButton
                        size="small"
                        aria-label={t('Reverse output direction')}
                        color={reverse ? 'primary' : 'default'}
                        onClick={() => {
                            getStorage().setItem(REVERSE_STORAGE_KEY, reverse ? 'false' : 'true');
                            // the newest entry is at the other end now
                            atNewestRef.current = true;
                            setReverse(!reverse);
                        }}
                    >
                        {reverse ? <IconDown /> : <IconUp />}
                    </IconButton>
                </Tooltip>
            </DialogTitle>
            <Box sx={styles.status}>{renderStatus()}</Box>
            <Box sx={{ position: 'relative' }}>{loading ? <LinearProgress sx={styles.progress} /> : null}</Box>
            <DialogContent
                dividers
                sx={styles.content}
                ref={scrollRef}
                onScroll={() => {
                    const el = scrollRef.current;
                    if (el) {
                        atNewestRef.current =
                            (reverse ? el.scrollHeight - el.scrollTop - el.clientHeight : el.scrollTop) < 30;
                    }
                }}
            >
                {!shown.length && !loading ? <Box sx={styles.empty}>{t('No entries found')}</Box> : null}
                {ordered.map((entry, i) => {
                    // counted from the oldest entry: a new one on top does not change the stripes of the others
                    const isOdd = (reverse ? i : ordered.length - 1 - i) % 2 === 0;
                    const color = styles[`${props.themeType}_${entry.severity}`];
                    return (
                        <Box
                            key={entry.key}
                            sx={isOdd ? { ...styles.row, ...styles.rowOdd } : styles.row}
                            style={{ gridTemplateColumns: `${timeWidth}px 50px 1fr` }}
                        >
                            <span style={color}>{formatTime(entry.ts)}</span>
                            <span style={{ ...color, fontWeight: 'bold' }}>{entry.severity}</span>
                            <span style={{ ...styles.message, ...color }}>
                                {entry.from !== instanceId ? (
                                    <span style={styles.hostName}>
                                        <HostIcon
                                            socket={socket}
                                            host={host}
                                            size={14}
                                            gap={4}
                                        />
                                        {entry.from}
                                    </span>
                                ) : null}
                                {typeof entry.message === 'object'
                                    ? entry.message.parts.map((part, j) => (
                                          <span
                                              key={j}
                                              style={part.style}
                                          >
                                              {part.text}
                                          </span>
                                      ))
                                    : entry.message}
                            </span>
                        </Box>
                    );
                })}
            </DialogContent>
            <DialogActions sx={styles.actions}>
                <Button
                    color="grey"
                    variant="outlined"
                    startIcon={<IconCopy />}
                    disabled={!shown.length}
                    onClick={copy}
                >
                    {t('Copy log')}
                </Button>
                {props.canStart ? (
                    <Button
                        color="grey"
                        variant="outlined"
                        startIcon={props.running ? <IconRestart /> : <IconStart />}
                        onClick={restart}
                    >
                        {props.running ? t('Restart') : t('Start')}
                    </Button>
                ) : null}
                <Box sx={{ flexGrow: 1 }} />
                <Button
                    variant="contained"
                    color="primary"
                    startIcon={<IconClose />}
                    onClick={props.onClose}
                >
                    {t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
