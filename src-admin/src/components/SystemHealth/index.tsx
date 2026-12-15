import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, IconButton, Paper, Portal, Stack, Typography, useMediaQuery } from '@mui/material';
import { AutoFixHigh, Close, NotificationsOffOutlined, VisibilityOffOutlined } from '@mui/icons-material';
import type { AdminConnection } from '@iobroker/gui-components';
import type { AdaptersWorker } from '@/Workers/AdaptersWorker';
import type { InstancesWorker } from '@/Workers/InstancesWorker';
import { score } from './audit';
import Companion from './Companion';
import type { Issue } from './checks';
import FixDialog from './FixDialog';
import { issueItem, issueMessage, quip, type Item } from './messages';
import {
    auditEveryKey,
    auditKey,
    catKey,
    checksOffKey,
    strollKey,
    useStoredAudit,
    useStoredEvery,
    useStoredFlag,
    useStoredList,
    watchKey,
} from './storage';
import Stroll from './Stroll';
import { useBackgroundAudit } from './useAudit';
import { useHealth, type NotificationSource } from './useHealth';

interface Props {
    socket: AdminConnection;
    worker: InstancesWorker;
    adaptersWorker: AdaptersWorker;
    /** Reads the system notifications of js-controller on the host */
    hostsWorker?: NotificationSource | null;
    host: string;
    user: string;
    lang: ioBroker.Languages;
    overview: boolean;
    showOverlay: boolean;
    dockWidth: number;
    allowHosts: boolean;
    allowInstances: boolean;
    /** May the user change objects: then Mio offers to repair what it can */
    canFix?: boolean;
    navigate: (tab: string, subTab?: string, param?: string) => void;
    /** Opens the dialog with the system notifications of the host, where they can be acknowledged */
    showNotifications?: () => void;
    /** Gets the number of the problems for the menu entry "Health", and whether one of them is an error */
    onCount?: (count: number, error: boolean) => void;
    t: (key: string, ...args: string[]) => string;
}

/** When Mio takes his first walk after Admin was opened, and then the time between two walks, in ms */
const FIRST_STROLL = [20_000, 40_000];
const NEXT_STROLL = [5 * 60_000, 10 * 60_000];
/** A score that Mio tells on his walk is at most this old */
const SCORE_AGE = 7 * 86_400_000;

function between([min, max]: number[]): number {
    return min + Math.random() * (max - min);
}

function readMuted(key: string): Record<string, number> {
    try {
        const saved = JSON.parse(window.localStorage.getItem(key) || '{}');
        return Object.fromEntries(
            Object.entries(saved).filter(([, until]) => typeof until === 'number' && until > Date.now()),
        ) as Record<string, number>;
    } catch {
        return {};
    }
}

/**
 * Mio in the background while Admin is open: checks the instances and the system notifications of the host and pops up
 * with the first problem, runs the deep check of the health page now and then, and gives the number of all problems
 * to the menu entry "Health". The page itself is `HealthPage`.
 */
export default function SystemHealth({
    socket,
    worker,
    adaptersWorker,
    hostsWorker,
    host,
    user,
    lang,
    overview,
    showOverlay,
    dockWidth,
    allowHosts,
    allowInstances,
    canFix,
    navigate,
    showNotifications,
    onCount,
    t,
}: Props): React.JSX.Element {
    const key = watchKey(user);
    const muteKey = `${key}.${host}.muted`;
    // issues the user does not want to hear about at all, e.g. an adapter whose device is switched off for good
    const ignoreKey = `${key}.${host}.ignored`;
    // both switches are on the health page, in "What Mio checks"
    const [enabled] = useStoredFlag(key);
    const [showCat] = useStoredFlag(catKey(user));
    const [muted, setMuted] = useState(() => readMuted(muteKey));
    const [ignored, setIgnored] = useStoredList(ignoreKey);
    // the checks switched off on the health page: a host that is offline is always reported
    const [checksOff] = useStoredList(checksOffKey(user));
    const [closed, setClosed] = useState('');
    const [fixing, setFixing] = useState<Item[]>([]);
    const [strollOn] = useStoredFlag(strollKey(user));
    const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
    const [stroll, setStroll] = useState<{ message: string; fromLeft: boolean } | null>(null);
    const [nextStroll, setNextStroll] = useState(() => Date.now() + between(FIRST_STROLL));
    const report = useHealth(socket, worker, adaptersWorker, hostsWorker, host, lang, enabled);
    // the deep check of the health page, also in the background: its findings count, but do not pop up
    const [auditEvery] = useStoredEvery(auditEveryKey(user));
    const audit = useStoredAudit(auditKey(user, host));
    useBackgroundAudit(socket, host, user, lang, enabled ? auditEvery : 0, !!report && !report.startingUntil);
    // notifications that only inform and ignored issues neither count nor pop up
    const active = (report?.issues || []).filter(
        issue =>
            (issue.kind === 'offline' || !checksOff.includes(issue.kind)) &&
            issue.severity !== 'info' &&
            !ignored.includes(issue.id),
    );
    const findings = (audit?.findings || []).filter(
        finding => !checksOff.includes(finding.check) && !ignored.includes(finding.id),
    );
    // without checks in the background, only what the page found the last time it was open: not counted
    const counted = auditEvery ? findings.filter(finding => finding.severity !== 'info') : [];
    const alert = active.find(issue => !muted[issue.id]);
    const title = t('System status');
    const pet = t('Pet Mio');
    const count = enabled ? active.length + counted.length : 0;
    const error =
        enabled &&
        (active.some(issue => issue.severity === 'error') || counted.some(finding => finding.severity === 'error'));

    useEffect(() => onCount?.(count, error), [count, error, onCount]);
    // nothing to count any more when Mio is gone, e.g. for another host
    useEffect(() => () => onCount?.(0, false), [onCount]);

    useEffect(() => {
        const next = Math.min(...Object.values(muted));
        if (Number.isFinite(next)) {
            const timer = setTimeout(() => setMuted(readMuted(muteKey)), Math.max(0, next - Date.now()));
            return () => clearTimeout(timer);
        }
    }, [muted, muteKey]);

    useEffect(() => {
        if (closed && !report?.issues.some(issue => issue.id === closed)) {
            setClosed('');
        }
    }, [closed, report]);

    function mute(issue: Issue): void {
        const updated = { ...muted, [issue.id]: Date.now() + 86_400_000 };
        window.localStorage.setItem(muteKey, JSON.stringify(updated));
        setMuted(updated);
        setClosed('');
    }

    function ignore(issue: Issue): void {
        setIgnored([...ignored, issue.id]);
        setClosed('');
    }

    function actions(issue: Issue): React.JSX.Element {
        const hosts = issue.tab === 'tab-hosts';
        return (
            <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ mt: 1, flexWrap: 'wrap' }}
            >
                {issue.kind === 'mode' && canFix ? (
                    <Button
                        size="small"
                        variant="contained"
                        disableElevation
                        startIcon={<AutoFixHigh />}
                        onClick={() => setFixing([issueItem(issue, t)])}
                    >
                        {t('Let Mio fix it')}
                    </Button>
                ) : null}
                {issue.kind === 'notification' && showNotifications ? (
                    <Button
                        size="small"
                        variant="contained"
                        disableElevation
                        onClick={() => {
                            setClosed(issue.id);
                            showNotifications();
                        }}
                    >
                        {t('Notifications')}
                    </Button>
                ) : null}
                {issue.kind !== 'notification' && (hosts ? allowHosts : allowInstances) ? (
                    <Button
                        size="small"
                        variant="contained"
                        disableElevation
                        onClick={() => {
                            setClosed(issue.id);
                            if (hosts) {
                                navigate(issue.tab);
                            } else {
                                navigate(issue.tab, 'instance', issue.subject);
                            }
                        }}
                    >
                        {t(hosts ? 'Hosts' : 'Instances')}
                    </Button>
                ) : null}
                <Button
                    size="small"
                    color="inherit"
                    startIcon={<NotificationsOffOutlined />}
                    onClick={() => mute(issue)}
                >
                    {t('Mute for 24 hours')}
                </Button>
                {issue.tab === 'tab-instances' ? (
                    <Button
                        size="small"
                        color="inherit"
                        startIcon={<VisibilityOffOutlined />}
                        onClick={() => ignore(issue)}
                    >
                        {t("Don't report again")}
                    </Button>
                ) : null}
            </Stack>
        );
    }

    const showAlert = alert && alert.id !== closed;
    const showIdle = !alert && overview && showCat && report && !report.incomplete && !report.retryAt && !active.length;
    // on the overview Mio sits there anyway, and a pop-up is more important than a walk
    const canStroll = enabled && strollOn && showOverlay && !reduced && !!report && !showAlert && !showIdle;

    /** What Mio says on his walk: what waits for the user, else how the last check went, else that all is quiet */
    function strollMessage(): string {
        if (count) {
            return count === 1
                ? t('One problem is waiting for you under "Health".')
                : t('%s problems are waiting for you under "Health".', String(count));
        }
        const total = audit && Date.now() - audit.at < SCORE_AGE ? score(findings).total : 100;
        if (total < 95) {
            return t('The last check gave %s of 100. Shall I show you?', String(total));
        }
        const lines = [
            t('Just checking on %s. All quiet.', host.replace(/^system\.host\./, '')),
            t('Nothing to report. I will do another round.'),
            quip(null, t),
        ];
        return lines[Math.floor(Math.random() * lines.length)];
    }
    const message = useRef(strollMessage);
    message.current = strollMessage;

    function endStroll(): void {
        setStroll(null);
        setNextStroll(Date.now() + between(NEXT_STROLL));
    }

    useEffect(() => {
        if (!canStroll || stroll) {
            return;
        }
        // not right away when the user comes back to a page where Mio may walk
        const timer = setTimeout(
            () => {
                if (document.hidden) {
                    setNextStroll(Date.now() + 60_000);
                } else {
                    setStroll({ message: message.current(), fromLeft: Math.random() < 0.5 });
                }
            },
            Math.max(nextStroll - Date.now(), 10_000),
        );
        return () => clearTimeout(timer);
    }, [canStroll, stroll, nextStroll]);

    useEffect(() => {
        if (stroll && !canStroll) {
            endStroll();
        }
    }, [stroll, canStroll]);
    return (
        <>
            {enabled && showOverlay && (showAlert || showIdle) ? (
                <Portal>
                    <Box
                        sx={{
                            position: 'fixed',
                            pointerEvents: 'none',
                            right: dockWidth + (showAlert ? 12 : 88),
                            bottom: showAlert ? 'min(150px, 30vh)' : 14,
                            zIndex: theme => theme.zIndex.drawer - 1,
                            maxWidth: `calc(100vw - ${dockWidth + 24}px)`,
                        }}
                    >
                        {showAlert ? (
                            <Paper
                                elevation={6}
                                sx={{
                                    pointerEvents: 'auto',
                                    p: 1.5,
                                    width: 372,
                                    maxWidth: '100%',
                                    maxHeight: '65vh',
                                    overflow: 'auto',
                                    borderRadius: 3,
                                    borderTop: '3px solid',
                                    borderColor: `${alert.severity}.main`,
                                }}
                            >
                                <Stack
                                    direction="row"
                                    sx={{ alignItems: 'center' }}
                                    spacing={1}
                                >
                                    <Companion
                                        alert
                                        label={pet}
                                    />
                                    <Box
                                        sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
                                        role="status"
                                    >
                                        <Typography
                                            variant="caption"
                                            color="text.secondary"
                                        >
                                            {title} · {host.replace(/^system\.host\./, '')}
                                        </Typography>
                                        <Typography
                                            variant="body2"
                                            sx={{ fontWeight: 600 }}
                                        >
                                            {issueMessage(alert, t)}
                                        </Typography>
                                    </Box>
                                    <IconButton
                                        size="small"
                                        aria-label={t('Close')}
                                        sx={{ alignSelf: 'flex-start' }}
                                        onClick={() => setClosed(alert.id)}
                                    >
                                        <Close fontSize="small" />
                                    </IconButton>
                                </Stack>
                                {actions(alert)}
                            </Paper>
                        ) : (
                            <Companion
                                alert={false}
                                label={pet}
                            />
                        )}
                    </Box>
                </Portal>
            ) : null}
            {stroll && canStroll ? (
                <Stroll
                    message={stroll.message}
                    fromLeft={stroll.fromLeft}
                    dockWidth={dockWidth}
                    label={pet}
                    openLabel={t('Health')}
                    onOpen={() => {
                        endStroll();
                        navigate('tab-health');
                    }}
                    onDone={endStroll}
                />
            ) : null}
            {fixing.length ? (
                <FixDialog
                    socket={socket}
                    items={fixing}
                    t={t}
                    onClose={() => setFixing([])}
                />
            ) : null}
        </>
    );
}
