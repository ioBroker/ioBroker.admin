import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';

import {
    Box,
    Button,
    Chip,
    IconButton,
    InputAdornment,
    LinearProgress,
    MenuItem,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    AddCircleOutlined as InstalledIcon,
    ArrowDownward as DowngradeIcon,
    ArrowUpward as UpgradeIcon,
    Close as CloseIcon,
    DeleteOutlined as DeleteIcon,
    DriveFileMove as MovedIcon,
    KeyboardArrowDown as ExpandedIcon,
    KeyboardArrowRight as CollapsedIcon,
    Login as AddedIcon,
    Pause as DisabledIcon,
    PersonOutlined as UserIcon,
    PlayArrow as EnabledIcon,
    Refresh as RefreshIcon,
    RestartAlt as RestartIcon,
    SwapHoriz as SourceIcon,
    Tune as ChangedIcon,
} from '@mui/icons-material';

import {
    Icon,
    InfoBox,
    Router,
    TabContainer,
    TabContent,
    TabHeader,
    type AdminConnection,
    type IobTheme,
    type Translate,
} from '@iobroker/gui-components';

import {
    AUDIT_LOG_ID,
    EVENT_GROUPS,
    formatValue,
    isAccessError,
    parseFileName,
    readAuditLog,
    readAuditLogDay,
    readAuditLogHosts,
    sortAuditLog,
    utcDay,
    type AuditLogEvent,
    type AuditLogFiles,
    type AuditLogGroup,
    type AuditLogItem,
} from '@/components/AuditLog/auditLogData';
import { adminHref } from '@/helpers/utils';
import IoBrokerLogo from '@/assets/logo.svg';
import { HostIcon } from '@/components/EntityIcon';

/** Periods to show, in days; 0 = everything that is kept */
const RANGES = [1, 7, 30, 90, 365, 0];
/** Entries shown at once, "Show more" adds this many */
const PAGE_SIZE = 200;
/** The empty value of a select ("All hosts") is shown as well */
const SELECT_SLOTS = { select: { displayEmpty: true }, inputLabel: { shrink: true } };
const DAY_MS = 24 * 60 * 60 * 1000;
/** Size of the icons of the adapters and users in the list */
const ICON_SIZE = 24;

const STORAGE = (): Storage => ((window as any)._localStorage as Storage) || window.localStorage;

type Status = 'loading' | 'unsupported' | 'noPermission' | 'ready' | 'error';
type Color = 'success' | 'info' | 'warning' | 'error' | 'default';

const EVENTS: Record<AuditLogEvent, { label: string; icon: JSX.Element; color: Color }> = {
    adapterInstalled: { label: 'Adapter installed', icon: <InstalledIcon />, color: 'success' },
    adapterUpgraded: { label: 'Adapter upgraded', icon: <UpgradeIcon />, color: 'info' },
    adapterDowngraded: { label: 'Adapter downgraded', icon: <DowngradeIcon />, color: 'warning' },
    adapterSourceChanged: { label: 'Adapter source changed', icon: <SourceIcon />, color: 'info' },
    adapterDeleted: { label: 'Adapter deleted', icon: <DeleteIcon />, color: 'error' },
    controllerUpgraded: { label: 'js-controller upgraded', icon: <UpgradeIcon />, color: 'info' },
    controllerDowngraded: { label: 'js-controller downgraded', icon: <DowngradeIcon />, color: 'warning' },
    instanceCreated: { label: 'Instance created', icon: <InstalledIcon />, color: 'success' },
    instanceAdded: { label: 'Instance appeared', icon: <AddedIcon />, color: 'success' },
    instanceDeleted: { label: 'Instance deleted', icon: <DeleteIcon />, color: 'error' },
    instanceEnabled: { label: 'Instance enabled', icon: <EnabledIcon />, color: 'success' },
    instanceDisabled: { label: 'Instance disabled', icon: <DisabledIcon />, color: 'default' },
    instanceMoved: { label: 'Instance moved', icon: <MovedIcon />, color: 'info' },
    instanceChanged: { label: 'Settings changed', icon: <ChangedIcon />, color: 'info' },
    instanceRestarted: { label: 'Instance restarted', icon: <RestartIcon />, color: 'default' },
};

const GROUPS: { value: AuditLogGroup | ''; label: string }[] = [
    { value: '', label: 'All changes' },
    { value: 'adapter', label: 'Adapter versions' },
    { value: 'controller', label: 'js-controller versions' },
    { value: 'instance', label: 'Instances: created, deleted, enabled, moved' },
    { value: 'settings', label: 'Instance settings' },
    { value: 'restart', label: 'Instance restarts' },
];

// spread into each other, so plain objects
const styles: Record<string, any> = {
    toolbar: { display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', width: '100%', py: 1 },
    select: { minWidth: 140 },
    list: { px: 2, pb: 2 },
    day: {
        position: 'sticky',
        top: 0,
        zIndex: 1,
        py: 0.5,
        mt: 1,
        fontWeight: 'bold',
        backgroundColor: 'background.default',
        borderBottom: '1px solid',
        borderColor: 'divider',
    },
    row: {
        display: 'grid',
        gridTemplateColumns:
            '28px 80px minmax(170px, 1.2fr) minmax(120px, 1fr) minmax(140px, 1.5fr) minmax(120px, 1fr)',
        alignItems: 'center',
        gap: 1,
        py: 0.5,
        borderBottom: '1px solid',
        borderColor: 'divider',
        '@media (max-width: 800px)': {
            gridTemplateColumns: '28px 70px 1fr 1fr',
        },
    },
    hideNarrow: {
        '@media (max-width: 800px)': { display: 'none' },
    },
    /** An icon in front of the texts of a cell: of the adapter or of the user */
    withIcon: { display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 },
    listIcon: {
        width: ICON_SIZE,
        height: ICON_SIZE,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'text.secondary',
    },
    details: {
        pl: '36px',
        py: 1,
        borderBottom: '1px solid',
        borderColor: 'divider',
        fontSize: 13,
    },
    changes: {
        display: 'grid',
        gridTemplateColumns: 'minmax(140px, auto) minmax(100px, 1fr) minmax(100px, 1fr)',
        maxWidth: 1100,
        gap: '2px 16px',
        alignItems: 'start',
    },
    value: {
        m: 0,
        fontFamily: 'monospace',
        fontSize: 12,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-all',
        maxHeight: 200,
        overflow: 'auto',
    },
    settings: {
        m: 0,
        fontFamily: 'monospace',
        fontSize: 12,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-all',
        maxHeight: 300,
        overflow: 'auto',
        p: 1,
        borderRadius: 1,
        backgroundColor: 'action.hover',
    },
    hint: { fontStyle: 'italic', color: 'text.secondary' },
};

interface AuditLogProps {
    t: Translate;
    lang: ioBroker.Languages;
    socket: AdminConnection;
    theme: IobTheme;
    /** The host the repository is read from, e.g. `system.host.raspi`: the icons of deleted adapters are only there */
    currentHost?: string;
    /** Filter from the URL `#tab-auditlog/<filterType>/<filterId>`: `instance` (e.g. "mqtt.0") or `adapter` */
    filterType?: string;
    filterId?: string;
}

/**
 * The adapter an entry belongs to, also for the events of an instance, e.g. "vis-2" for "vis-2.0"
 *
 * @param item the entry
 */
function getAdapterName(item: AuditLogItem): string {
    return item.adapter || (item.instance || '').replace(/\.\d+$/, '');
}

/**
 * The URL of the icon of an installed adapter: `common.icon` is a file of the adapter, rarely a data or web URL
 *
 * @param adapter name of the adapter
 * @param icon `common.icon`
 */
function getAdapterIconUrl(adapter: string, icon: string): string {
    return /^(data:|https?:\/\/)/.test(icon) ? icon : adminHref(`adapter/${adapter}/${icon}`);
}

/**
 * The icon of an adapter or a user in the list. Without an icon its place stays free, so the names stay under each
 * other
 *
 * @param props properties
 * @param props.src URL of the icon
 * @param props.fallback what is shown without an icon
 */
function ListIcon(props: { src?: string; fallback?: JSX.Element }): JSX.Element {
    /** An icon that cannot be loaded, e.g. one the adapter names but does not bring, is not shown broken */
    const [failed, setFailed] = useState('');
    const src = props.src && props.src !== failed ? props.src : '';
    return (
        <Box sx={styles.listIcon}>
            {src ? (
                <Icon
                    src={src}
                    alt=""
                    style={{ width: ICON_SIZE, height: ICON_SIZE, objectFit: 'contain' }}
                    onError={() => setFailed(src)}
                />
            ) : (
                props.fallback || null
            )}
        </Box>
    );
}

/**
 * Who made the change, e.g. "admin (admin.0)"
 *
 * @param item the entry
 * @param t translation
 */
function getWho(item: AuditLogItem, t: Translate): { user: string; from: string } {
    const user = item.user ? item.user.replace(/^system\.user\./, '') : '';
    let from = item.from || '';
    const cli = from.match(/^system\.host\.(.+)\.cli$/);
    // the MCP server marks what it writes with the instance it runs in, e.g. `system.adapter.web.0.mcp`
    const mcp = from.match(/^system\.adapter\.(.+)\.mcp$/);
    if (cli) {
        from = t('Command line on %s', cli[1]);
    } else if (mcp) {
        from = t('MCP via %s', mcp[1]);
    } else if (from.startsWith('system.adapter.')) {
        from = from.replace(/^system\.adapter\./, '');
    } else if (from.startsWith('system.host.')) {
        from = t('Host %s', from.replace(/^system\.host\./, ''));
    }
    return { user, from };
}

/**
 * The short description of the change in the row
 *
 * @param item the entry
 * @param t translation
 */
function getSummary(item: AuditLogItem, t: Translate): string {
    switch (item.event) {
        case 'adapterUpgraded':
        case 'adapterDowngraded':
        case 'controllerUpgraded':
        case 'controllerDowngraded':
            return item.previousVersion ? `${item.previousVersion} → ${item.version || '?'}` : item.version || '';
        case 'adapterDeleted':
            return item.previousVersion || item.version || '';
        case 'instanceMoved':
            return item.toHost ? `→ ${item.toHost}` : '';
        case 'instanceChanged': {
            const paths = (item.changes || []).map(change => change.path.join('.'));
            if (paths.length > 3) {
                return `${paths.slice(0, 3).join(', ')} ${t('and %s more', paths.length - 3)}`;
            }
            return paths.join(', ');
        }
        default:
            return item.version || '';
    }
}

/**
 * Does the entry match the search text?
 *
 * @param item the entry
 * @param text search text in lower case
 * @param t translation
 */
function matchesText(item: AuditLogItem, text: string, t: Translate): boolean {
    const fields = [
        item.adapter,
        item.instance,
        item.host,
        item.user,
        item.from,
        item.version,
        item.previousVersion,
        item.installedFrom,
        item.previousInstalledFrom,
        item.toHost,
        t(EVENTS[item.event]?.label || item.event),
        ...(item.changes || []).map(change => change.path.join('.')),
    ];
    return fields.some(field => field && field.toLowerCase().includes(text));
}

function ChangesTable(props: { item: AuditLogItem; t: Translate }): JSX.Element {
    const { item, t } = props;
    return (
        <Box sx={styles.changes}>
            <Typography
                variant="caption"
                color="text.secondary"
            >
                {t('Setting')}
            </Typography>
            <Typography
                variant="caption"
                color="text.secondary"
            >
                {t('Before')}
            </Typography>
            <Typography
                variant="caption"
                color="text.secondary"
            >
                {t('After')}
            </Typography>
            {(item.changes || []).map((change, i) => (
                <Fragment key={i}>
                    <Box sx={{ fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>
                        {change.path.join('.')}
                    </Box>
                    {change.secret || change.tooLarge ? (
                        <Box sx={{ ...styles.hint, gridColumn: 'span 2' }}>
                            {change.secret ? t('changed (hidden)') : t('changed (too large to show)')}
                        </Box>
                    ) : (
                        <>
                            {'old' in change ? (
                                <Box
                                    component="pre"
                                    sx={styles.value}
                                >
                                    {formatValue(change.old)}
                                </Box>
                            ) : (
                                <Box sx={styles.hint}>{t('not set')}</Box>
                            )}
                            {'new' in change ? (
                                <Box
                                    component="pre"
                                    sx={styles.value}
                                >
                                    {formatValue(change.new)}
                                </Box>
                            ) : (
                                <Box sx={styles.hint}>{t('removed')}</Box>
                            )}
                        </>
                    )}
                </Fragment>
            ))}
        </Box>
    );
}

function EntryDetails(props: { item: AuditLogItem; t: Translate }): JSX.Element {
    const { item, t } = props;
    return (
        <Box sx={styles.details}>
            {item.offline ? (
                <Box sx={{ mb: 1, ...styles.hint }}>
                    {t('Changed while the js-controller was not running, noticed on its start')}
                </Box>
            ) : null}
            {item.instance && item.version ? (
                // the settings belong to this version - a later restore on another version has to warn
                <Box sx={{ mb: 1 }}>{t('Version of the adapter: %s', item.version)}</Box>
            ) : null}
            {item.installedFrom || item.previousInstalledFrom ? (
                <Box sx={{ mb: 1, wordBreak: 'break-all' }}>
                    {item.installedFrom ? (
                        <div>
                            {t('Installed from')}: <code>{item.installedFrom}</code>
                        </div>
                    ) : null}
                    {item.previousInstalledFrom ? (
                        <div>
                            {t('Installed from before')}: <code>{item.previousInstalledFrom}</code>
                        </div>
                    ) : null}
                </Box>
            ) : null}
            {item.changes?.length ? (
                <ChangesTable
                    item={item}
                    t={t}
                />
            ) : null}
            {item.settings ? (
                <>
                    <Typography
                        variant="caption"
                        color="text.secondary"
                    >
                        {t('Last settings of the instance')}
                    </Typography>
                    <Box
                        component="pre"
                        sx={styles.settings}
                    >
                        {JSON.stringify(item.settings, null, 2)}
                    </Box>
                </>
            ) : null}
            {/* The buttons to restore a version or the settings of an instance will come here */}
        </Box>
    );
}

/**
 * Does the entry have anything to show below its row?
 *
 * @param item the entry
 */
function hasDetails(item: AuditLogItem): boolean {
    return !!(
        item.changes?.length ||
        item.settings ||
        item.installedFrom ||
        item.previousInstalledFrom ||
        item.offline
    );
}

/**
 * The audit log of the js-controller: what happened to the adapters and instances of all hosts
 *
 * @param props properties
 */
export default function AuditLog(props: AuditLogProps): JSX.Element {
    const { t, lang, socket } = props;

    const [status, setStatus] = useState<Status>('loading');
    const [error, setError] = useState('');
    const [hosts, setHosts] = useState<string[]>([]);
    const [files, setFiles] = useState<AuditLogFiles>({});
    const [unreadable, setUnreadable] = useState<string[]>([]);
    const [loading, setLoading] = useState(false);
    const [range, setRange] = useState<number>(() => {
        const stored = parseInt(STORAGE().getItem('AuditLog.range') || '', 10);
        return RANGES.includes(stored) ? stored : 30;
    });
    const [group, setGroup] = useState<AuditLogGroup | ''>(
        () => (STORAGE().getItem('AuditLog.group') as AuditLogGroup | '') || '',
    );
    const [host, setHost] = useState(() => STORAGE().getItem('AuditLog.host') || '');
    const [filterText, setFilterText] = useState('');
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const [shown, setShown] = useState(PAGE_SIZE);
    /** When the log was read: the period is counted from here, so that the list does not change by itself */
    const [readAt, setReadAt] = useState(0);
    /** The first day read, a change of a file before it is not shown */
    const sinceDay = useRef('');
    /** Icons of the installed adapters, null till read */
    const [installedIcons, setInstalledIcons] = useState<Record<string, string> | null>(null);
    /** Icons from the repository, for the adapters that are not installed anymore; null till read */
    const [repositoryIcons, setRepositoryIcons] = useState<Record<string, string> | null>(null);
    /** Own icons of the users, by the ID of the user */
    const [userIcons, setUserIcons] = useState<Record<string, string>>({});

    const load = useCallback(async (): Promise<void> => {
        setLoading(true);
        try {
            if (!(await socket.getObject(AUDIT_LOG_ID))) {
                setStatus('unsupported');
                return;
            }
            let hostList: string[];
            try {
                hostList = await readAuditLogHosts(socket);
            } catch (e) {
                if (isAccessError(e) || !socket.isAdministrator()) {
                    setStatus('noPermission');
                } else {
                    setError(String(e));
                    setStatus('error');
                }
                return;
            }
            if (!hostList.length && !socket.isAdministrator()) {
                // the folders of the hosts are only listed for the administrators
                setStatus('noPermission');
                return;
            }
            sinceDay.current = range ? utcDay(Date.now() - range * DAY_MS) : '';
            const failed: string[] = [];
            const read = await readAuditLog(socket, hostList, sinceDay.current, file => failed.push(file));
            setHosts(hostList);
            setFiles(read);
            setUnreadable(failed);
            setReadAt(Date.now());
            setStatus('ready');
        } catch (e) {
            // e.g. a user who may not even read the object `system.auditLog`
            if (isAccessError(e)) {
                setStatus('noPermission');
            } else {
                setError(String(e));
                setStatus('error');
            }
        } finally {
            setLoading(false);
        }
    }, [socket, range]);

    useEffect(() => {
        void load();
    }, [load]);

    // new entries appear without a reload: only the changed day file is read again
    useEffect(() => {
        if (status !== 'ready') {
            return undefined;
        }
        const onFileChange = (_id: string, fileName: string, size: number | null): void => {
            const file = parseFileName(fileName);
            if (!file || (sinceDay.current && file.day < sinceDay.current)) {
                return;
            }
            const key = `${file.host}/${file.day}`;
            if (size === null) {
                // deleted, e.g. older than the retention
                setFiles(old => {
                    const copy = { ...old };
                    delete copy[key];
                    return copy;
                });
                return;
            }
            readAuditLogDay(socket, file.host, file.day)
                .then(items => {
                    setFiles(old => ({ ...old, [key]: items }));
                    setHosts(old => (old.includes(file.host) ? old : [...old, file.host].sort()));
                })
                .catch(e => console.warn(`Cannot read the audit log ${fileName}: ${e}`));
        };
        void socket.subscribeFiles(AUDIT_LOG_ID, '*', onFileChange);
        return () => socket.unsubscribeFiles(AUDIT_LOG_ID, '*', onFileChange);
    }, [socket, status]);

    const items = useMemo(() => sortAuditLog(files), [files]);

    // the icons are read once the log can be shown: nobody waits for them
    useEffect(() => {
        if (status !== 'ready') {
            return undefined;
        }
        let active = true;
        socket
            .getCompactAdapters()
            .then(adapters => {
                const icons: Record<string, string> = {};
                Object.keys(adapters || {}).forEach(name => {
                    const icon = adapters[name]?.icon;
                    if (icon) {
                        icons[name] = getAdapterIconUrl(name, icon);
                    }
                });
                if (active) {
                    setInstalledIcons(icons);
                }
            })
            .catch((e: unknown) => {
                console.warn(`Cannot read the icons of the adapters: ${e as Error}`);
                if (active) {
                    setInstalledIcons({});
                }
            });
        socket
            .getUsers()
            .then(users => {
                const icons: Record<string, string> = {};
                (users || []).forEach(user => {
                    if (user?.common?.icon) {
                        icons[user._id] = user.common.icon;
                    }
                });
                if (active) {
                    setUserIcons(icons);
                }
            })
            .catch((e: unknown) => console.warn(`Cannot read the icons of the users: ${e as Error}`));
        return () => {
            active = false;
        };
    }, [socket, status]);

    /** A deleted adapter has no icon of its own anymore: only then the repository is read */
    const repositoryHost = props.currentHost || hosts[0] || '';
    const needsRepository = useMemo(
        () =>
            !!installedIcons &&
            !repositoryIcons &&
            !!repositoryHost &&
            items.some(item => {
                const adapter = getAdapterName(item);
                return adapter && adapter !== 'js-controller' && !installedIcons[adapter];
            }),
        [installedIcons, repositoryIcons, repositoryHost, items],
    );

    useEffect(() => {
        if (!needsRepository) {
            return undefined;
        }
        let active = true;
        socket
            .getCompactRepository(repositoryHost)
            .then(repository => {
                const icons: Record<string, string> = {};
                Object.keys(repository || {}).forEach(name => {
                    // `extIcon` of the repository: a web URL
                    const icon = repository[name]?.icon;
                    if (icon) {
                        icons[name] = icon;
                    }
                });
                if (active) {
                    setRepositoryIcons(icons);
                }
            })
            .catch((e: unknown) => {
                console.warn(`Cannot read the repository for the icons of deleted adapters: ${e as Error}`);
                if (active) {
                    setRepositoryIcons({});
                }
            });
        return () => {
            active = false;
        };
    }, [socket, needsRepository, repositoryHost]);

    const filtered = useMemo(() => {
        const since = range ? readAt - range * DAY_MS : 0;
        const text = filterText.trim().toLowerCase();
        return items.filter(
            item =>
                item.ts >= since &&
                (!host || item.host === host) &&
                (!group || EVENT_GROUPS[item.event] === group) &&
                (props.filterType !== 'instance' || item.instance === props.filterId) &&
                (props.filterType !== 'adapter' || item.adapter === props.filterId) &&
                (!text || matchesText(item, text, t)),
        );
    }, [items, range, readAt, host, group, filterText, props.filterType, props.filterId, t]);

    useEffect(() => setShown(PAGE_SIZE), [range, host, group, filterText, props.filterType, props.filterId]);

    const urlFilter =
        (props.filterType === 'instance' || props.filterType === 'adapter') && props.filterId ? props.filterId : '';

    const renderToolbar = (): JSX.Element => (
        <Box sx={styles.toolbar}>
            <Tooltip title={t('Reload')}>
                <span>
                    <IconButton
                        disabled={loading}
                        onClick={() => void load()}
                    >
                        <RefreshIcon />
                    </IconButton>
                </span>
            </Tooltip>
            {status === 'ready' ? (
                <>
                    {hosts.length > 1 ? (
                        <TextField
                            select
                            variant="standard"
                            label={t('Host')}
                            value={hosts.includes(host) ? host : ''}
                            onChange={e => {
                                STORAGE().setItem('AuditLog.host', e.target.value);
                                setHost(e.target.value);
                            }}
                            sx={styles.select}
                            slotProps={SELECT_SLOTS}
                        >
                            <MenuItem value="">{t('All hosts')}</MenuItem>
                            {hosts.map(name => (
                                <MenuItem
                                    key={name}
                                    value={name}
                                >
                                    <HostIcon
                                        socket={socket}
                                        host={name}
                                    />
                                    {name}
                                </MenuItem>
                            ))}
                        </TextField>
                    ) : null}
                    <TextField
                        select
                        variant="standard"
                        label={t('Period')}
                        value={range}
                        onChange={e => {
                            const value = parseInt(String(e.target.value), 10);
                            STORAGE().setItem('AuditLog.range', String(value));
                            setRange(value);
                        }}
                        sx={styles.select}
                        slotProps={SELECT_SLOTS}
                    >
                        {RANGES.map(days => (
                            <MenuItem
                                key={days}
                                value={days}
                            >
                                {days === 0
                                    ? t('Everything')
                                    : days === 1
                                      ? t('Last 24 hours')
                                      : t('Last %s days', days)}
                            </MenuItem>
                        ))}
                    </TextField>
                    <TextField
                        select
                        variant="standard"
                        label={t('Changes')}
                        value={group}
                        onChange={e => {
                            STORAGE().setItem('AuditLog.group', e.target.value);
                            setGroup(e.target.value as AuditLogGroup | '');
                        }}
                        sx={styles.select}
                        slotProps={SELECT_SLOTS}
                    >
                        {GROUPS.map(item => (
                            <MenuItem
                                key={item.value}
                                value={item.value}
                            >
                                {t(item.label)}
                            </MenuItem>
                        ))}
                    </TextField>
                    <TextField
                        variant="standard"
                        label={t('Filter')}
                        value={filterText}
                        onChange={e => setFilterText(e.target.value)}
                        slotProps={{
                            input: {
                                endAdornment: filterText ? (
                                    <InputAdornment position="end">
                                        <IconButton
                                            size="small"
                                            tabIndex={-1}
                                            onClick={() => setFilterText('')}
                                        >
                                            <CloseIcon />
                                        </IconButton>
                                    </InputAdornment>
                                ) : null,
                            },
                        }}
                    />
                    {urlFilter ? (
                        <Chip
                            label={
                                props.filterType === 'instance'
                                    ? t('Instance: %s', urlFilter)
                                    : t('Adapter: %s', urlFilter)
                            }
                            onDelete={() => Router.doNavigate('tab-auditlog')}
                        />
                    ) : null}
                </>
            ) : null}
            <Box sx={{ flexGrow: 1 }} />
            {status === 'ready' ? (
                <Typography
                    variant="body2"
                    color="text.secondary"
                >
                    {t('%s entries', filtered.length)}
                </Typography>
            ) : null}
        </Box>
    );

    const renderRow = (item: AuditLogItem): JSX.Element => {
        const event = EVENTS[item.event] || { label: item.event, icon: <ChangedIcon />, color: 'default' };
        const who = getWho(item, t);
        const open = !!expanded[item.key];
        const details = hasDetails(item);
        const adapter = getAdapterName(item);
        // the js-controller has no icon of its own, neither installed nor in the repository
        const adapterIcon =
            adapter === 'js-controller'
                ? IoBrokerLogo
                : adapter
                  ? installedIcons?.[adapter] || repositoryIcons?.[adapter]
                  : undefined;
        return (
            <Fragment key={item.key}>
                <Box
                    sx={{ ...styles.row, cursor: details ? 'pointer' : undefined }}
                    onClick={details ? () => setExpanded({ ...expanded, [item.key]: !open }) : undefined}
                >
                    <Box sx={{ display: 'flex' }}>
                        {details ? open ? <ExpandedIcon fontSize="small" /> : <CollapsedIcon fontSize="small" /> : null}
                    </Box>
                    <Typography variant="body2">{new Date(item.ts).toLocaleTimeString(lang)}</Typography>
                    <Box>
                        <Chip
                            size="small"
                            variant="outlined"
                            color={event.color}
                            icon={event.icon}
                            label={t(event.label)}
                            // a long translation is cut off in a narrow window
                            title={t(event.label)}
                            sx={{ maxWidth: '100%' }}
                        />
                    </Box>
                    <Box sx={styles.withIcon}>
                        <ListIcon src={adapterIcon} />
                        <Box sx={{ minWidth: 0 }}>
                            <Typography
                                variant="body2"
                                noWrap
                                sx={{ fontWeight: 'bold' }}
                            >
                                {item.instance || item.adapter || ''}
                            </Typography>
                            {hosts.length > 1 ? (
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    noWrap
                                    component="div"
                                >
                                    <HostIcon
                                        socket={socket}
                                        host={item.host}
                                        size={14}
                                        gap={4}
                                    />
                                    {item.host}
                                </Typography>
                            ) : null}
                        </Box>
                    </Box>
                    <Typography
                        variant="body2"
                        sx={{ ...styles.hideNarrow, wordBreak: 'break-all' }}
                    >
                        {getSummary(item, t)}
                    </Typography>
                    <Box sx={{ ...styles.hideNarrow, ...styles.withIcon }}>
                        <ListIcon
                            src={item.user ? userIcons[item.user] : undefined}
                            fallback={item.user ? <UserIcon fontSize="small" /> : undefined}
                        />
                        <Box sx={{ minWidth: 0 }}>
                            <Typography
                                variant="body2"
                                noWrap
                            >
                                {who.user}
                                {item.offline ? (
                                    <Tooltip
                                        title={t(
                                            'Changed while the js-controller was not running, noticed on its start',
                                        )}
                                    >
                                        <Chip
                                            size="small"
                                            label={t('offline')}
                                            sx={{ ml: who.user ? 1 : 0, height: 18, fontSize: 11 }}
                                        />
                                    </Tooltip>
                                ) : null}
                            </Typography>
                            {who.from ? (
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    noWrap
                                    component="div"
                                >
                                    {who.from}
                                </Typography>
                            ) : null}
                        </Box>
                    </Box>
                </Box>
                {open ? (
                    <EntryDetails
                        item={item}
                        t={t}
                    />
                ) : null}
            </Fragment>
        );
    };

    const renderList = (): JSX.Element => {
        if (!filtered.length) {
            return (
                <Box sx={{ p: 2 }}>
                    <InfoBox type="info">
                        {items.length
                            ? t('No changes match the filter.')
                            : t(
                                  'No changes in this period. The js-controller logs them from its first start with the audit log on.',
                              )}
                    </InfoBox>
                </Box>
            );
        }
        const rows: JSX.Element[] = [];
        let lastDay = '';
        filtered.slice(0, shown).forEach(item => {
            const day = new Date(item.ts).toLocaleDateString(lang, {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
            });
            if (day !== lastDay) {
                lastDay = day;
                rows.push(
                    <Typography
                        key={`day-${item.key}`}
                        variant="body2"
                        sx={styles.day}
                    >
                        {day}
                    </Typography>,
                );
            }
            rows.push(renderRow(item));
        });
        return (
            <Box sx={styles.list}>
                {rows}
                {filtered.length > shown ? (
                    <Box sx={{ textAlign: 'center', mt: 2 }}>
                        <Button
                            variant="outlined"
                            onClick={() => setShown(shown + PAGE_SIZE)}
                        >
                            {t('Show more (%s)', filtered.length - shown)}
                        </Button>
                    </Box>
                ) : null}
            </Box>
        );
    };

    const renderContent = (): JSX.Element => {
        switch (status) {
            case 'loading':
                return <Box />;
            case 'unsupported':
                return (
                    <Box sx={{ p: 2 }}>
                        <InfoBox type="info">
                            {t('The js-controller keeps no audit log: it is too old, or the audit log is disabled.')}
                        </InfoBox>
                    </Box>
                );
            case 'noPermission':
                return (
                    <Box sx={{ p: 2 }}>
                        <InfoBox type="warning">{t('Only administrators can see the audit log.')}</InfoBox>
                    </Box>
                );
            case 'error':
                return (
                    <Box sx={{ p: 2 }}>
                        <InfoBox type="error">{t('Cannot read the audit log: %s', error)}</InfoBox>
                    </Box>
                );
            default:
                return (
                    <>
                        {unreadable.length ? (
                            <Box sx={{ px: 2, pt: 1 }}>
                                <InfoBox type="warning">
                                    {t('Some days of the audit log cannot be read: %s', unreadable.join(', '))}
                                </InfoBox>
                            </Box>
                        ) : null}
                        {renderList()}
                    </>
                );
        }
    };

    return (
        <TabContainer>
            <TabHeader>{renderToolbar()}</TabHeader>
            {loading ? <LinearProgress /> : null}
            <TabContent overflow="auto">{renderContent()}</TabContent>
        </TabContainer>
    );
}
