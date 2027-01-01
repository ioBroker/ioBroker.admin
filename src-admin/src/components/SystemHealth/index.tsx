import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, IconButton, Paper, Portal, Stack, Typography, useMediaQuery } from '@mui/material';
import { AlarmOn, AutoFixHigh, Close, NotificationsOffOutlined, VisibilityOffOutlined } from '@mui/icons-material';
import type { AdminConnection } from '@iobroker/gui-components';
import { requestHealth, useHealthReport } from './api';
import CheckIcon from './CheckIcon';
import Companion from './Companion';
import FixDialog from './FixDialog';
import { figureTranslate, HelpFigure } from './plain';
import { FigureContext } from './plainContext';
import { issueItem, issueMessage, quip, type Item } from './messages';
import { moveLocalSettings, muteKey, readMuted } from './storage';
import { useHealthFigure, useHealthSwitch } from '../../helpers/adminSettings';
import Stroll from './Stroll';
import { christmasNow } from '../Christmas/useChristmas';
import type { Issue } from './types';
import { HostIcon } from '@/components/EntityIcon';

interface Props {
    socket: AdminConnection;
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
    /** Opens the dialog with the system notifications of a host, where they can be acknowledged */
    showNotifications?: (host: string) => void;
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

/**
 * Mio while Admin is open: the admin adapter watches the hosts and instances and checks the system; here Mio pops up
 * with the first problem of a host or an instance, gives the number of all problems to the menu entry "Health" and
 * walks across the screen now and then. The page itself is `HealthPage`.
 */
export default function SystemHealth({
    socket,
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
    t: translate,
}: Props): React.JSX.Element {
    const [figure] = useHealthFigure();
    // Mio, or Iobix in his place
    const mio = figure !== 'none';
    const t = useMemo(() => figureTranslate(figure, translate), [figure, translate]);
    const mutedKey = muteKey(user);
    // the switches are on the health page, in "What Mio checks"
    const [enabled] = useHealthSwitch('watch');
    const [showCat] = useHealthSwitch('cat');
    // without the pop-up, the problems still count on the menu entry
    const [popupOn] = useHealthSwitch('popup');
    const [muted, setMuted] = useState(() => readMuted(mutedKey));
    // may the user say "Don't report again": known when Mio pops up the first time
    const [canChange, setCanChange] = useState<boolean | null>(null);
    const [closed, setClosed] = useState('');
    const [fixing, setFixing] = useState<Item[]>([]);
    const [strollOn] = useHealthSwitch('stroll');
    const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
    const [stroll, setStroll] = useState<{ message: string; fromLeft: boolean } | null>(null);
    const [nextStroll, setNextStroll] = useState(() => Date.now() + between(FIRST_STROLL));
    // what counts, from the admin adapter: what is switched off or not reported again is not in it
    const report = useHealthReport(socket, enabled, lang);
    // the problems of the hosts and instances pop up, the findings of the deep check only count
    const active = (report?.issues || []).filter(issue => issue.severity !== 'info');
    const alert = active.find(issue => !muted[issue.id]);
    const title = t('System status');
    const pet = t('Pet Mio');
    const count = enabled ? report?.problems || 0 : 0;
    const error = enabled && !!report?.errors;

    // what Admin 8.3.30 kept in the browser goes to the admin adapter
    useEffect(() => {
        moveLocalSettings(socket, user, lang).catch(() => {
            // tried again when Admin is opened the next time
        });
    }, [socket, user, lang]);

    useEffect(() => {
        if (popupOn && alert && canChange === null) {
            requestHealth(socket, { cmd: 'get' }, lang)
                .then(details => setCanChange(details.canChange))
                .catch(() => setCanChange(false));
        }
    }, [popupOn, alert, canChange, socket, lang]);

    useEffect(() => onCount?.(count, error), [count, error, onCount]);
    // nothing to count any more when Mio is gone, e.g. for another host
    useEffect(() => () => onCount?.(0, false), [onCount]);

    useEffect(() => {
        const next = Math.min(...Object.values(muted));
        if (Number.isFinite(next)) {
            const timer = setTimeout(() => setMuted(readMuted(mutedKey)), Math.max(0, next - Date.now()));
            return () => clearTimeout(timer);
        }
    }, [muted, mutedKey]);

    useEffect(() => {
        if (closed && !report?.issues.some(issue => issue.id === closed)) {
            setClosed('');
        }
    }, [closed, report]);

    function mute(issue: Issue): void {
        const updated = { ...muted, [issue.id]: Date.now() + 86_400_000 };
        window.localStorage.setItem(mutedKey, JSON.stringify(updated));
        setMuted(updated);
        setClosed('');
    }

    function ignore(issue: Issue): void {
        // gone at once: the admin adapter reports without it in a moment
        setClosed(issue.id);
        requestHealth(socket, { cmd: 'settings', change: { ignore: [issue.id] } }, lang).catch(() => {
            // still reported: the user may try again
            setClosed('');
        });
    }

    /** Restart an instance that is not running, as the button in the list of instances does */
    function wake(issue: Issue): void {
        setClosed(issue.id);
        socket.extendObject(`system.adapter.${issue.subject}`, {}).catch(() => {
            // still reported: the user may try again
            setClosed('');
        });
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
                {issue.kind === 'stopped' && canFix ? (
                    <Button
                        size="small"
                        variant="contained"
                        disableElevation
                        startIcon={<AlarmOn />}
                        onClick={() => wake(issue)}
                    >
                        {t('Wake up')}
                    </Button>
                ) : null}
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
                            showNotifications(issue.host);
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
                {issue.tab === 'tab-instances' && canChange ? (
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

    const showAlert = popupOn && alert && alert.id !== closed;
    // without Mio, nothing sits on the overview or walks across the screen
    const showIdle = !alert && mio && overview && showCat && !!report?.settled && !active.length;
    // on the overview Mio sits there anyway, and a pop-up is more important than a walk
    const canStroll = enabled && mio && strollOn && showOverlay && !reduced && !!report && !showAlert && !showIdle;

    /** What Mio says on his walk: what waits for the user, else how the last check went, else that all is quiet */
    function strollMessage(): string {
        if (count) {
            return count === 1
                ? t('One problem is waiting for you under "Health".')
                : t('%s problems are waiting for you under "Health".', String(count));
        }
        const total = report?.checkedAt && Date.now() - report.checkedAt < SCORE_AGE ? report.score : 100;
        if (total < 95) {
            return t('The last check gave %s of 100. Shall I show you?', String(total));
        }
        const lines = [
            t('Just checking on %s. All quiet.', 'ioBroker'),
            t('Nothing to report. I will do another round.'),
            quip(null, t),
        ];
        const christmas = christmasNow();
        if (christmas.active) {
            lines.push(
                ...(christmas.newYear
                    ? [t('Happy New Year! I hid from the fireworks under the sofa.')]
                    : [
                          t('I looked under the tree. Nothing for me yet.'),
                          t('I only wear this hat because you are watching.'),
                      ]),
            );
        }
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
        <FigureContext.Provider value={figure}>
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
                                    {mio ? (
                                        <Companion
                                            alert
                                            label={pet}
                                        />
                                    ) : (
                                        <HelpFigure size={40} />
                                    )}
                                    <Box
                                        sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
                                        role="status"
                                    >
                                        <Typography
                                            variant="caption"
                                            color="text.secondary"
                                        >
                                            {title} ·{' '}
                                            <HostIcon
                                                socket={socket}
                                                host={alert.host}
                                                size={16}
                                                gap={4}
                                            />
                                            {alert.host.replace(/^system\.host\./, '')}
                                        </Typography>
                                        <Stack
                                            direction="row"
                                            spacing={1}
                                            sx={{ alignItems: 'center', mt: 0.25 }}
                                        >
                                            <Box
                                                sx={{
                                                    p: 0.25,
                                                    borderRadius: 1.5,
                                                    bgcolor: alert.severity === 'error' ? '#fde7ea' : '#fff1d6',
                                                    lineHeight: 0,
                                                    flexShrink: 0,
                                                }}
                                            >
                                                <CheckIcon
                                                    check={alert.kind}
                                                    size={28}
                                                />
                                            </Box>
                                            <Typography
                                                variant="body2"
                                                sx={{ fontWeight: 600 }}
                                            >
                                                {issueMessage(alert, t)}
                                            </Typography>
                                        </Stack>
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
                    plain={!mio}
                    onClose={() => setFixing([])}
                />
            ) : null}
        </FigureContext.Provider>
    );
}
