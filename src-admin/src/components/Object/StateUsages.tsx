/**
 * Where a state or an object is used: grouped by the instance that reported it (scripts, views, scenes, ...),
 * plus the aliases, enums and custom settings. Used as tab of the edit dialog and in the delete dialog.
 */
import React, { useCallback, useEffect, useState, type JSX } from 'react';

import { Alert, Box, IconButton, LinearProgress, Tooltip, Typography } from '@mui/material';
import {
    BoltOutlined as IconTrigger,
    EditOutlined as IconWrite,
    InfoOutlined as IconInfo,
    OpenInNew as IconOpen,
    Refresh as IconRefresh,
    VisibilityOutlined as IconRead,
} from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import {
    countUsages,
    filterUsagesOfBranch,
    getUsageLink,
    loadStateUsages,
    SYSTEM_SOURCE,
    type CollectedStateUsages,
    type StateUsage,
    type StateUsageAccess,
    type StateUsagesSource,
} from '@/helpers/stateUsages';
import { adminHref } from '@/helpers/utils';
import { setLocationHash } from '../../helpers/locationHash';

const ACCESS: Record<StateUsageAccess, { text: string; Icon: typeof IconRead }> = {
    read: { text: 'reads', Icon: IconRead },
    write: { text: 'writes', Icon: IconWrite },
    trigger: { text: 'triggers on change', Icon: IconTrigger },
};
const ACCESS_ORDER: StateUsageAccess[] = ['read', 'write', 'trigger'];

/** Tooltips must not catch the mouse, or they cover the next row */
const TOOLTIP_PROPS = { popper: { sx: { pointerEvents: 'none' } } } as const;

const styles: Record<string, React.CSSProperties> = {
    icon: {
        width: 20,
        height: 20,
        flexShrink: 0,
    },
    id: {
        fontFamily: 'monospace',
        fontSize: 'smaller',
        opacity: 0.7,
        wordBreak: 'break-all',
    },
    separator: {
        opacity: 0.45,
        margin: '0 4px',
    },
    accessIcon: {
        fontSize: 18,
        verticalAlign: 'middle',
        opacity: 0.8,
    },
    linkIcon: {
        fontSize: 14,
        marginLeft: 4,
        verticalAlign: 'middle',
        opacity: 0.6,
    },
};

interface StateUsagesProps {
    socket: AdminConnection;
    /** The ID whose usages are shown */
    id: string;
    /** Show the usages of the IDs below `id` too, without the patterns (deleting a branch) */
    withChildren?: boolean;
    t: Translate;
    lang: ioBroker.Languages;
    /** Smaller, for the delete dialog: no hints, no refresh button */
    compact?: boolean;
    /** Called before a route inside admin is opened, e.g. to close the dialog */
    onNavigate?: () => void;
    /** The number of usages, `null` while loading or on error */
    onCount?: (count: number | null) => void;
}

/** Instance objects by ID, for the icons and the names of the sources */
type InstanceObjects = Record<string, ioBroker.InstanceObject>;

/**
 * Order of the sources: the system first, then the instances by name
 *
 * @param a source
 * @param b source
 */
function sortSources(a: string, b: string): number {
    if (a === SYSTEM_SOURCE) {
        return -1;
    }
    if (b === SYSTEM_SOURCE) {
        return 1;
    }
    return a.localeCompare(b, undefined, { numeric: true });
}

export default function StateUsages(props: StateUsagesProps): JSX.Element {
    const { socket, id, withChildren, t, lang, compact, onNavigate, onCount } = props;
    const [collected, setCollected] = useState<CollectedStateUsages | null>(null);
    const [instances, setInstances] = useState<InstanceObjects>({});
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [reload, setReload] = useState(0);
    /** The resolved link of each usage (`<source>/<index>`): real links, so they open in a new window too */
    const [hrefs, setHrefs] = useState<Record<string, string>>({});

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError('');
        onCount?.(null);
        Promise.all([
            loadStateUsages(socket, withChildren ? undefined : [id], lang),
            socket
                .getObjectViewSystem('instance', 'system.adapter.', 'system.adapter.\u9999')
                .catch((): InstanceObjects => ({})),
        ])
            .then(([result, instanceObjects]) => {
                if (cancelled) {
                    return;
                }
                const shown = withChildren ? filterUsagesOfBranch(result, id) : result;
                setCollected(shown);
                setInstances(instanceObjects);
                setLoading(false);
                onCount?.(countUsages(shown));
            })
            .catch((e: unknown) => {
                if (!cancelled) {
                    setError(e instanceof Error ? e.message : String(e));
                    setLoading(false);
                }
            });
        return () => {
            cancelled = true;
        };
        // onCount is a callback of the parent and may change with every render
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [socket, id, withChildren, lang, reload]);

    useEffect(() => {
        let cancelled = false;
        setHrefs({});
        if (!collected) {
            return;
        }
        void (async () => {
            const result: Record<string, string> = {};
            for (const source of Object.keys(collected.sources)) {
                const usages = collected.sources[source].usages || [];
                for (let index = 0; index < usages.length; index++) {
                    // only links with placeholders (like in common.localLinks) need the instances and hosts
                    const link = await getUsageLink(socket, source, usages[index]).catch(() => null);
                    if (link) {
                        result[`${source}/${index}`] = link;
                    }
                }
            }
            if (!cancelled) {
                setHrefs(result);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [collected, socket]);

    /** A plain click on a link of admin stays in this window; with a modifier key the browser opens a new one */
    const onLinkClick = useCallback(
        (event: React.MouseEvent, link: string): void => {
            if (!link.startsWith('#') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
                return;
            }
            event.preventDefault();
            if (onNavigate) {
                onNavigate();
                // The closed dialog writes its own route (e.g. `select/<id>`) into the URL while React
                // renders the change: the link must come after that, or it is overwritten.
                setTimeout(() => {
                    setLocationHash(link);
                }, 0);
            } else {
                setLocationHash(link);
            }
        },
        [onNavigate],
    );

    if (loading) {
        return (
            <Box sx={{ p: 1 }}>
                <Typography variant="body2">{t('Checking where it is used...')}</Typography>
                <LinearProgress />
            </Box>
        );
    }
    if (error || !collected) {
        // in the delete dialog it is only an extra: no error there, e.g. for a user who is no administrator
        return compact ? <span /> : <Alert severity="error">{error || t('No answer')}</Alert>;
    }

    const sources = Object.keys(collected.sources).sort(sortSources);
    const count = countUsages(collected);
    const asked = collected.asked || [];
    // a stopped instance, one that did not answer in time or answered with an error was not checked
    const notChecked = asked.filter(instance => {
        const data = collected.sources[instance];
        return !data || data.notRunning || data.timeout || !!data.error;
    });
    const checked = asked.filter(instance => !notChecked.includes(instance));
    // an adapter that is too old says nothing: without this hint, a state that e.g. a scene uses would look unused
    const outdatedHint = collected.outdated?.length ? (
        <Box
            data-usages-outdated
            sx={{ mt: compact ? 1 : 0, fontSize: '0.75rem', color: 'warning.main' }}
        >
            {t(
                'Not checked, the adapter is too old: %s',
                collected.outdated.map(({ instance, version }) => `${instance} (< ${version})`).join(', '),
            )}
        </Box>
    ) : null;
    // in the delete dialog the reasons are not shown: only which instances were not checked
    const notCheckedHint = (
        <>
            {notChecked.length ? (
                <Box sx={{ mt: 1, fontSize: '0.75rem', opacity: 0.8 }}>
                    {t('Not checked: %s', notChecked.join(', '))}
                </Box>
            ) : null}
            {outdatedHint}
        </>
    );

    const renderSourceName = (source: string): JSX.Element => {
        // the aliases, enums and custom settings are collected by admin itself, so they get its icon
        const obj =
            source === SYSTEM_SOURCE
                ? Object.values(instances).find(instance => instance?.common?.name === 'admin')
                : instances[`system.adapter.${source}`];
        const icon = obj?.common?.icon ? adminHref(`adapter/${obj.common.name}/${obj.common.icon}`) : '';
        return (
            <>
                {icon ? (
                    <img
                        src={icon}
                        alt=""
                        style={styles.icon}
                        onError={e => {
                            (e.target as HTMLImageElement).style.display = 'none';
                        }}
                    />
                ) : null}
                <span>{source === SYSTEM_SOURCE ? t('aliases, categories and custom settings') : source}</span>
            </>
        );
    };

    /** Why an instance was not checked, or `null` if it was */
    const renderStatus = (data: StateUsagesSource): JSX.Element | null => {
        const text = data.notRunning
            ? t('not running, not checked')
            : data.timeout
              ? t('No answer within %s s', 10)
              : data.error;
        if (!text) {
            return null;
        }
        return (
            <Typography
                component="span"
                variant="caption"
                sx={{ color: data.error ? 'error.main' : 'warning.main', fontWeight: 'normal' }}
            >
                {text}
            </Typography>
        );
    };

    /** The place, from coarse to fine; a link if the reporting adapter knows where it is */
    const renderPlace = (source: string, usage: StateUsage, index: number): JSX.Element => {
        const parts = usage.where.length ? usage.where : [usage.objectId || usage.id];
        const text = parts.map((part, i) => (
            <React.Fragment key={i}>
                {i ? <span style={styles.separator}>›</span> : null}
                {part}
            </React.Fragment>
        ));
        const href = hrefs[`${source}/${index}`];
        if (!href) {
            return <span>{text}</span>;
        }
        const external = !href.startsWith('#');
        return (
            <Box
                component="a"
                href={href}
                target={external ? '_blank' : undefined}
                rel={external ? 'noopener noreferrer' : undefined}
                onClick={(event: React.MouseEvent) => onLinkClick(event, href)}
                title={t('Open')}
                sx={{
                    color: 'inherit',
                    textDecoration: 'none',
                    '&:hover': { color: 'primary.main', textDecoration: 'underline' },
                }}
            >
                {text}
                {external ? <IconOpen style={styles.linkIcon} /> : null}
            </Box>
        );
    };

    const usedAccess = new Set<StateUsageAccess>();

    const renderUsage = (source: string, usage: StateUsage, index: number): JSX.Element => {
        const notes: string[] = [];
        if (usage.active === false) {
            notes.push(t('inactive'));
        }
        if (usage.runtime) {
            notes.push(t('seen at runtime'));
        }
        usage.access?.forEach(access => usedAccess.add(access));
        return (
            <Box
                component="tr"
                key={`${source}/${index}`}
                sx={{
                    opacity: usage.active === false ? 0.55 : 1,
                    '&:hover': { bgcolor: 'action.hover' },
                }}
            >
                <Box
                    component="td"
                    sx={{ py: 0.5, pl: compact ? 3.5 : 5, pr: 1 }}
                >
                    {renderPlace(source, usage, index)}
                    {usage.id !== id ? (
                        <div style={styles.id}>
                            {usage.pattern ? `${t('pattern')}: ` : ''}
                            {usage.id}
                        </div>
                    ) : null}
                </Box>
                <Box
                    component="td"
                    sx={{ py: 0.5, px: 1, whiteSpace: 'nowrap', width: '1%', textAlign: 'right' }}
                >
                    {ACCESS_ORDER.filter(access => usage.access?.includes(access)).map(access => {
                        const { text, Icon } = ACCESS[access];
                        return (
                            <Tooltip
                                key={access}
                                title={t(text)}
                                slotProps={TOOLTIP_PROPS}
                            >
                                <Icon style={styles.accessIcon} />
                            </Tooltip>
                        );
                    })}
                </Box>
                <Box
                    component="td"
                    sx={{
                        py: 0.5,
                        pl: 1,
                        pr: compact ? 0 : 1.5,
                        whiteSpace: 'nowrap',
                        width: '1%',
                        color: 'text.secondary',
                        fontSize: '0.75rem',
                    }}
                >
                    {notes.join(', ')}
                </Box>
            </Box>
        );
    };

    const rows: JSX.Element[] = [];
    for (const source of sources) {
        const data = collected.sources[source];
        const status = renderStatus(data);
        if (!data.usages.length && (!status || compact)) {
            continue;
        }
        rows.push(
            <Box
                component="tr"
                key={source}
                sx={{ bgcolor: compact ? undefined : 'action.selected' }}
            >
                <Box
                    component="td"
                    colSpan={3}
                    sx={{ py: 0.75, px: compact ? 0 : 1.5, pt: compact ? 1 : undefined }}
                >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, fontWeight: 'bold' }}>
                        {renderSourceName(source)}
                        {status}
                        <Box sx={{ flexGrow: 1 }} />
                        {data.usages.length ? (
                            <Typography
                                component="span"
                                variant="caption"
                                sx={{ color: 'text.secondary', fontWeight: 'normal' }}
                            >
                                {data.usages.length}
                            </Typography>
                        ) : null}
                    </Box>
                </Box>
            </Box>,
        );
        data.usages.forEach((usage, index) => rows.push(renderUsage(source, usage, index)));
    }

    const list = rows.length ? (
        <Box
            sx={{
                mt: compact ? 0.5 : 1,
                border: compact ? undefined : 1,
                borderColor: 'divider',
                borderRadius: 1,
                overflow: 'hidden',
            }}
        >
            <Box
                component="table"
                sx={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}
            >
                <tbody>{rows}</tbody>
            </Box>
        </Box>
    ) : null;

    // what the symbols mean, only for those that are shown
    const legend = usedAccess.size ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
            {ACCESS_ORDER.filter(access => usedAccess.has(access)).map(access => {
                const { text, Icon } = ACCESS[access];
                return (
                    <span key={access}>
                        <Icon style={{ ...styles.accessIcon, fontSize: 14, marginRight: 4 }} />
                        {t(text)}
                    </span>
                );
            })}
        </Box>
    ) : null;

    if (compact) {
        if (!count) {
            return (
                <Typography
                    variant="body2"
                    component="div"
                    sx={{ mt: 1.5 }}
                >
                    <Box sx={{ opacity: 0.7 }}>{t('Not used anywhere')}</Box>
                    {notCheckedHint}
                </Typography>
            );
        }
        return (
            <Alert
                severity="warning"
                sx={{ mt: 1, maxHeight: 300, overflowY: 'auto', '& .MuiAlert-message': { flexGrow: 1 } }}
            >
                {count > 1 ? t('Used at %s places', count) : t('Used at one place')}
                {list}
                {notCheckedHint}
            </Alert>
        );
    }

    return (
        <Box sx={{ p: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
                <Typography
                    variant="subtitle1"
                    style={{ flexGrow: 1 }}
                >
                    {count > 1
                        ? t('Used at %s places', count)
                        : count
                          ? t('Used at one place')
                          : t('Not used anywhere')}
                </Typography>
                <Tooltip
                    title={t('Refresh')}
                    slotProps={TOOLTIP_PROPS}
                >
                    <IconButton
                        size="small"
                        onClick={() => setReload(reload + 1)}
                    >
                        <IconRefresh fontSize="small" />
                    </IconButton>
                </Tooltip>
            </div>
            {list}
            <Typography
                variant="caption"
                component="div"
                sx={{ mt: 1.5, color: 'text.secondary', display: 'flex', flexDirection: 'column', gap: 0.5 }}
            >
                {legend}
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
                    <Tooltip
                        title={
                            asked.length
                                ? t('Only adapters that report their usages are checked.')
                                : t('No adapter reports its usages yet.')
                        }
                        slotProps={TOOLTIP_PROPS}
                    >
                        <IconInfo sx={{ fontSize: 16 }} />
                    </Tooltip>
                    <span>
                        {t('Checked: %s', [t('aliases, categories and custom settings'), ...checked].join(', '))}
                    </span>
                </Box>
                {notChecked.length ? (
                    <Box sx={{ color: 'warning.main' }}>{t('Not checked: %s', notChecked.join(', '))}</Box>
                ) : null}
                {outdatedHint}
            </Typography>
        </Box>
    );
}
