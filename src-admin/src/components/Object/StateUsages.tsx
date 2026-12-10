/**
 * Where a state or an object is used: grouped by the instance that reported it (scripts, views, scenes, ...),
 * plus the aliases, enums and custom settings. Used as tab of the edit dialog and in the delete dialog.
 */
import React, { useCallback, useEffect, useState, type JSX } from 'react';

import { Alert, Box, Chip, IconButton, LinearProgress, Tooltip, Typography } from '@mui/material';
import { OpenInNew as IconOpen, Refresh as IconRefresh } from '@mui/icons-material';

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

const ACCESS_TEXT: Record<StateUsageAccess, string> = {
    read: 'reads',
    write: 'writes',
    trigger: 'triggers on change',
};

const styles: Record<string, React.CSSProperties> = {
    source: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginTop: 12,
        marginBottom: 4,
        fontWeight: 'bold',
    },
    icon: {
        width: 20,
        height: 20,
    },
    usage: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexWrap: 'wrap',
        padding: '2px 0 2px 28px',
    },
    inactive: {
        opacity: 0.6,
    },
    id: {
        fontFamily: 'monospace',
        fontSize: 'smaller',
        opacity: 0.8,
    },
    hint: {
        marginTop: 12,
        opacity: 0.7,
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
                    window.location.hash = link;
                }, 0);
            } else {
                window.location.hash = link;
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
    // in the delete dialog the reasons are not shown: only which instances were not checked
    const notCheckedHint = notChecked.length ? (
        <div style={styles.hint}>{t('Not checked: %s', notChecked.join(', '))}</div>
    ) : null;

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

    const renderStatus = (data: StateUsagesSource): JSX.Element | null => {
        if (data.notRunning) {
            return (
                <Chip
                    size="small"
                    color="warning"
                    label={t('not running, not checked')}
                />
            );
        }
        if (data.timeout) {
            return (
                <Chip
                    size="small"
                    color="warning"
                    label={t('No answer within %s s', 10)}
                />
            );
        }
        if (data.error) {
            return (
                <Chip
                    size="small"
                    color="error"
                    label={data.error}
                />
            );
        }
        return null;
    };

    const renderUsage = (source: string, usage: StateUsage, index: number): JSX.Element => {
        const where = usage.where.length ? usage.where.join(' › ') : usage.objectId || usage.id;
        const href = hrefs[`${source}/${index}`];
        return (
            <div
                key={index}
                style={{ ...styles.usage, ...(usage.active === false ? styles.inactive : undefined) }}
            >
                <span>{where}</span>
                {usage.id !== id ? (
                    <span style={styles.id}>
                        {usage.pattern ? `${t('pattern')}: ` : ''}
                        {usage.id}
                    </span>
                ) : null}
                {usage.access?.map(access => (
                    <Chip
                        key={access}
                        size="small"
                        variant="outlined"
                        label={t(ACCESS_TEXT[access])}
                    />
                ))}
                {usage.active === false ? (
                    <Chip
                        size="small"
                        label={t('inactive')}
                    />
                ) : null}
                {usage.runtime ? (
                    <Chip
                        size="small"
                        variant="outlined"
                        label={t('seen at runtime')}
                    />
                ) : null}
                {href ? (
                    <Tooltip
                        title={t('Open')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <IconButton
                            size="small"
                            component="a"
                            href={href}
                            target={href.startsWith('#') ? undefined : '_blank'}
                            rel={href.startsWith('#') ? undefined : 'noopener noreferrer'}
                            onClick={(event: React.MouseEvent) => onLinkClick(event, href)}
                        >
                            <IconOpen fontSize="small" />
                        </IconButton>
                    </Tooltip>
                ) : null}
            </div>
        );
    };

    const list = sources.map(source => {
        const data = collected.sources[source];
        const status = renderStatus(data);
        if (!data.usages.length && (!status || compact)) {
            return null;
        }
        return (
            <div key={source}>
                <div style={styles.source}>
                    {renderSourceName(source)}
                    {status}
                </div>
                {data.usages.map((usage, index) => renderUsage(source, usage, index))}
            </div>
        );
    });

    if (compact) {
        if (!count) {
            return (
                <Typography
                    variant="body2"
                    style={styles.hint}
                >
                    {t('Not used anywhere')}
                    {notCheckedHint}
                </Typography>
            );
        }
        return (
            <Alert
                severity="warning"
                sx={{ mt: 1, maxHeight: 300, overflowY: 'auto' }}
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
                    variant="body1"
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
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IconButton onClick={() => setReload(reload + 1)}>
                        <IconRefresh />
                    </IconButton>
                </Tooltip>
            </div>
            {list}
            <Typography
                variant="body2"
                component="div"
                style={styles.hint}
            >
                <div>{t('Checked: %s', [t('aliases, categories and custom settings'), ...checked].join(', '))}</div>
                {notChecked.length ? <div>{t('Not checked: %s', notChecked.join(', '))}</div> : null}
                <div>
                    {asked.length
                        ? t('Only adapters that report their usages are checked.')
                        : t('No adapter reports its usages yet.')}
                </div>
            </Typography>
        </Box>
    );
}
