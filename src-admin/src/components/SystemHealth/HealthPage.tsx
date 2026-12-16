import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    ButtonBase,
    Chip,
    CircularProgress,
    Collapse,
    IconButton,
    LinearProgress,
    Paper,
    Snackbar,
    Stack,
    Typography,
} from '@mui/material';
import {
    AutoFixHigh,
    Block,
    ErrorOutlined,
    ExpandLess,
    ExpandMore,
    InfoOutlined,
    NotificationsOutlined,
    OpenInNew,
    Refresh,
    Tune,
    VisibilityOffOutlined,
    VisibilityOutlined,
    WarningAmber,
} from '@mui/icons-material';
import type { AdminConnection } from '@iobroker/gui-components';
import type { AdaptersWorker } from '@/Workers/AdaptersWorker';
import type { InstancesWorker } from '@/Workers/InstancesWorker';
import { LENSES, score, type Lens } from './audit';
import Cat, { type Pose } from './Cat';
import ChecksDialog from './ChecksDialog';
import FixDialog from './FixDialog';
import { checkTitle, findingItem, issueItem, LENS_TITLES, mood, quip, type Item, type Translate } from './messages';
import { auditKey, checksOffKey, useStoredList, writeAudit } from './storage';
import { summarize, useAudit } from './useAudit';
import { useHealth, type NotificationSource } from './useHealth';

interface Props {
    socket: AdminConnection;
    worker: InstancesWorker;
    adaptersWorker: AdaptersWorker;
    hostsWorker?: NotificationSource | null;
    host: string;
    user: string;
    lang: ioBroker.Languages;
    /** May the user change objects: without, Mio only reports */
    canFix: boolean;
    /** Opens the dialog with the system notifications of the host */
    showNotifications?: () => void;
    t: Translate;
}

const ORDER = { error: 0, warning: 1, info: 2 };

/** How many IDs of a finding are listed */
const SHOWN_IDS = 20;

/** How many findings of a group are listed before "Show all" */
const GROUP_PREVIEW = 5;

/** The findings by kind, in the order of the first finding of each kind */
function groupItems(list: Item[]): Item[][] {
    const groups = new Map<string, Item[]>();
    for (const item of list) {
        const group = groups.get(item.check);
        if (group) {
            group.push(item);
        } else {
            groups.set(item.check, [item]);
        }
    }
    return [...groups.values()];
}

function scoreColor(value: number): 'success' | 'info' | 'warning' | 'error' {
    return value >= 95 ? 'success' : value >= 80 ? 'info' : value >= 50 ? 'warning' : 'error';
}

function SeverityIcon({ severity, t }: { severity: Item['severity']; t: Translate }): React.JSX.Element {
    if (severity === 'error') {
        return (
            <ErrorOutlined
                color="error"
                titleAccess={t('Error')}
            />
        );
    }
    if (severity === 'warning') {
        return (
            <WarningAmber
                color="warning"
                titleAccess={t('Warning!')}
            />
        );
    }
    return (
        <InfoOutlined
            color="info"
            titleAccess={t('Info')}
        />
    );
}

/** The health page: a score of 0 - 100, the findings by area, and Mio, who repairs what the user allows */
export default function HealthPage({
    socket,
    worker,
    adaptersWorker,
    hostsWorker,
    host,
    user,
    lang,
    canFix,
    showNotifications,
    t,
}: Props): React.JSX.Element {
    // the same lists as Mio in the background: what is ignored or not checked here does not pop up either
    const [ignored, setIgnored] = useStoredList(`SystemHealth.${user}.${host}.ignored`);
    const [checksOff, setChecksOff] = useStoredList(checksOffKey(user));
    const [checksOpen, setChecksOpen] = useState(false);
    const [lens, setLens] = useState<Lens | null>(null);
    const [open, setOpen] = useState<string[]>([]);
    const [showIgnored, setShowIgnored] = useState(false);
    const [fixing, setFixing] = useState<Item[]>([]);
    const [result, setResult] = useState<{ fixed: number; errors: string[] } | null>(null);
    const [pats, setPats] = useState(0);
    const report = useHealth(socket, worker, adaptersWorker, hostsWorker, host, lang, true);
    const { audit, running, error, refresh } = useAudit(socket, host, lang, checksOff);
    // right after a start of the host, devices may not be reachable yet either: checked again when the start is over
    const starting = report?.startingUntil || 0;
    const wasStarting = useRef(false);
    useEffect(() => {
        if (wasStarting.current && !starting) {
            refresh();
        }
        wasStarting.current = !!starting;
    }, [starting, refresh]);

    const items = useMemo(
        () =>
            [
                ...(report?.issues || []).map(issue => issueItem(issue, t)),
                ...(audit?.findings || []).map(finding => findingItem(finding, audit?.names || {}, t)),
            ].sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || LENSES.indexOf(a.lens) - LENSES.indexOf(b.lens)),
        [report, audit, t],
    );
    // a host that is offline cannot be switched off: without it, nothing else can be checked
    const checked = items.filter(
        item =>
            item.check === 'offline' ||
            (!checksOff.includes(item.check) && !(starting && item.check === 'unreachable')),
    );
    const active = checked.filter(item => !ignored.includes(item.id));
    const offline = !!report?.issues.some(issue => issue.kind === 'offline');
    const health = score(active, offline);
    const total = health.total;
    const fixable = canFix ? active.filter(item => item.fix) : [];
    const top = active.find(item => item.severity !== 'info') || null;
    const loading = (!audit && running) || !report;
    const counts = {
        error: active.filter(item => item.severity === 'error').length,
        warning: active.filter(item => item.severity === 'warning').length,
        info: active.filter(item => item.severity === 'info').length,
    };
    const shown = active.filter(item => !lens || item.lens === lens);
    const hidden = checked.filter(item => ignored.includes(item.id) && (!lens || item.lens === lens));

    // what the page found counts on the menu entry "Health" at once, and Mio tells it on his walks through Admin
    const startingNow = useRef(starting);
    startingNow.current = starting;
    useEffect(() => {
        if (audit && !startingNow.current) {
            writeAudit(auditKey(user, host), summarize(audit));
        }
    }, [audit, user, host]);

    const pose: Pose = pats
        ? 'happy'
        : loading || running
          ? 'walking'
          : counts.error
            ? 'alert'
            : total >= 100
              ? 'sleeping'
              : 'sitting';

    function toggleIgnore(item: Item): void {
        setIgnored(ignored.includes(item.id) ? ignored.filter(id => id !== item.id) : [...ignored, item.id]);
    }

    function ignoreAll(group: Item[], ignore: boolean): void {
        const ids = group.map(item => item.id);
        setIgnored(ignore ? [...new Set([...ignored, ...ids])] : ignored.filter(id => !ids.includes(id)));
    }

    /** A finding in the list of its group: one line with small buttons */
    function renderMember(item: Item): React.JSX.Element {
        const isIgnored = ignored.includes(item.id);
        return (
            <Box
                component="li"
                key={item.id}
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                    py: 0.25,
                    borderTop: '1px solid',
                    borderColor: 'divider',
                }}
            >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                        variant="body2"
                        sx={{ overflowWrap: 'anywhere' }}
                    >
                        {item.message}
                    </Typography>
                    {item.ids?.length ? (
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}
                        >
                            {item.ids.slice(0, 3).join(', ')}
                            {item.ids.length > 3 ? ` ${t('and %s more', String(item.ids.length - 3))}` : ''}
                        </Typography>
                    ) : null}
                </Box>
                {!isIgnored && item.fix && canFix ? (
                    <IconButton
                        size="small"
                        color="primary"
                        title={t('Let Mio fix it')}
                        aria-label={t('Let Mio fix it')}
                        onClick={() => setFixing([item])}
                    >
                        <AutoFixHigh fontSize="small" />
                    </IconButton>
                ) : null}
                {item.notification && showNotifications ? (
                    <IconButton
                        size="small"
                        title={t('Notifications')}
                        aria-label={t('Notifications')}
                        onClick={showNotifications}
                    >
                        <NotificationsOutlined fontSize="small" />
                    </IconButton>
                ) : item.link ? (
                    <IconButton
                        size="small"
                        title={t('Open')}
                        aria-label={t('Open')}
                        onClick={() => {
                            window.location.hash = item.link!;
                        }}
                    >
                        <OpenInNew fontSize="small" />
                    </IconButton>
                ) : null}
                <IconButton
                    size="small"
                    title={isIgnored ? t('Unmute') : t("Don't report again")}
                    aria-label={isIgnored ? t('Unmute') : t("Don't report again")}
                    onClick={() => toggleIgnore(item)}
                >
                    {isIgnored ? <VisibilityOutlined fontSize="small" /> : <VisibilityOffOutlined fontSize="small" />}
                </IconButton>
            </Box>
        );
    }

    /** Several findings of one kind in one card, with what can be done with all of them */
    function renderGroup(group: Item[]): React.JSX.Element {
        const first = group[0];
        const key = `group/${first.check}`;
        const expanded = open.includes(key);
        // a group is either reported or not: the ignored findings are listed apart
        const isIgnored = ignored.includes(first.id);
        const fixes = canFix && !isIgnored ? group.filter(item => item.fix) : [];
        return (
            <Paper
                key={key}
                variant="outlined"
                sx={{ p: 1.5, borderRadius: 2, opacity: isIgnored ? 0.6 : 1 }}
            >
                <Stack
                    direction="row"
                    spacing={1.5}
                    sx={{ alignItems: 'flex-start' }}
                >
                    <Box sx={{ pt: 0.25 }}>
                        <SeverityIcon
                            severity={first.severity}
                            t={t}
                        />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack
                            direction="row"
                            spacing={1}
                            sx={{ alignItems: 'center' }}
                        >
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600 }}
                            >
                                {t(checkTitle(first.check))}
                            </Typography>
                            <Chip
                                size="small"
                                label={group.length}
                            />
                        </Stack>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                        >
                            {t(LENS_TITLES[first.lens])}
                        </Typography>
                        <Box
                            component="ul"
                            sx={{ listStyle: 'none', m: 0, mt: 1, p: 0 }}
                        >
                            {(expanded ? group : group.slice(0, GROUP_PREVIEW)).map(renderMember)}
                        </Box>
                        {group.length > GROUP_PREVIEW ? (
                            <Button
                                size="small"
                                color="inherit"
                                sx={{ textTransform: 'none' }}
                                endIcon={expanded ? <ExpandLess /> : <ExpandMore />}
                                onClick={() => setOpen(expanded ? open.filter(id => id !== key) : [...open, key])}
                            >
                                {expanded ? t('Show less') : t('Show all')}
                            </Button>
                        ) : null}
                        <Stack
                            direction="row"
                            spacing={1}
                            useFlexGap
                            sx={{ mt: 1, flexWrap: 'wrap' }}
                        >
                            {fixes.length ? (
                                <Button
                                    size="small"
                                    variant="contained"
                                    disableElevation
                                    startIcon={<AutoFixHigh />}
                                    onClick={() => setFixing(fixes)}
                                >
                                    {t('Let Mio fix all of them')}
                                </Button>
                            ) : null}
                            <Button
                                size="small"
                                color="inherit"
                                startIcon={isIgnored ? <VisibilityOutlined /> : <VisibilityOffOutlined />}
                                onClick={() => ignoreAll(group, !isIgnored)}
                            >
                                {isIgnored ? t('Report these again') : t("Don't report these again")}
                            </Button>
                            {first.check !== 'offline' ? (
                                <Button
                                    size="small"
                                    color="inherit"
                                    startIcon={<Block />}
                                    onClick={() => setChecksOff([...checksOff, first.check])}
                                >
                                    {t("Don't check this any more")}
                                </Button>
                            ) : null}
                        </Stack>
                    </Box>
                </Stack>
            </Paper>
        );
    }

    function renderList(list: Item[]): React.JSX.Element[] {
        return groupItems(list).map(group => (group.length > 1 ? renderGroup(group) : renderItem(group[0])));
    }

    function renderItem(item: Item): React.JSX.Element {
        const isIgnored = ignored.includes(item.id);
        const expanded = open.includes(item.id);
        return (
            <Paper
                key={item.id}
                variant="outlined"
                sx={{ p: 1.5, borderRadius: 2, opacity: isIgnored ? 0.6 : 1 }}
            >
                <Stack
                    direction="row"
                    spacing={1.5}
                    sx={{ alignItems: 'flex-start' }}
                >
                    <Box sx={{ pt: 0.25 }}>
                        <SeverityIcon
                            severity={item.severity}
                            t={t}
                        />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography
                            variant="body2"
                            sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}
                        >
                            {item.message}
                        </Typography>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                        >
                            {t(LENS_TITLES[item.lens])}
                        </Typography>
                        {item.ids?.length ? (
                            <>
                                <Button
                                    size="small"
                                    color="inherit"
                                    sx={{ ml: 1, py: 0, minWidth: 0, textTransform: 'none' }}
                                    endIcon={expanded ? <ExpandLess /> : <ExpandMore />}
                                    onClick={() =>
                                        setOpen(expanded ? open.filter(id => id !== item.id) : [...open, item.id])
                                    }
                                >
                                    {item.ids.length === 1 ? item.ids[0] : t('%s IDs', String(item.ids.length))}
                                </Button>
                                <Collapse in={expanded && item.ids.length > 1}>
                                    <Box
                                        component="ul"
                                        sx={{
                                            m: 0,
                                            mt: 0.5,
                                            pl: 2.5,
                                            fontFamily: 'monospace',
                                            fontSize: 12,
                                            overflowWrap: 'anywhere',
                                        }}
                                    >
                                        {item.ids.slice(0, SHOWN_IDS).map(id => (
                                            <li key={id}>{id}</li>
                                        ))}
                                        {item.ids.length > SHOWN_IDS ? (
                                            <li>{t('and %s more', String(item.ids.length - SHOWN_IDS))}</li>
                                        ) : null}
                                    </Box>
                                </Collapse>
                            </>
                        ) : null}
                        <Stack
                            direction="row"
                            spacing={1}
                            useFlexGap
                            sx={{ mt: 1, flexWrap: 'wrap' }}
                        >
                            {!isIgnored && item.fix && canFix ? (
                                <Button
                                    size="small"
                                    variant="contained"
                                    disableElevation
                                    startIcon={<AutoFixHigh />}
                                    onClick={() => setFixing([item])}
                                >
                                    {t('Let Mio fix it')}
                                </Button>
                            ) : null}
                            {item.notification && showNotifications ? (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    onClick={showNotifications}
                                >
                                    {t('Notifications')}
                                </Button>
                            ) : item.link ? (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<OpenInNew />}
                                    onClick={() => {
                                        window.location.hash = item.link!;
                                    }}
                                >
                                    {t('Open')}
                                </Button>
                            ) : null}
                            <Button
                                size="small"
                                color="inherit"
                                startIcon={isIgnored ? <VisibilityOutlined /> : <VisibilityOffOutlined />}
                                onClick={() => toggleIgnore(item)}
                            >
                                {isIgnored ? t('Unmute') : t("Don't report again")}
                            </Button>
                        </Stack>
                    </Box>
                </Stack>
            </Paper>
        );
    }

    return (
        <Box sx={{ height: '100%', overflow: 'auto', p: { xs: 1.5, sm: 3 }, boxSizing: 'border-box' }}>
            <Stack
                spacing={3}
                sx={{ maxWidth: 1100, mx: 'auto' }}
            >
                <Paper sx={{ p: { xs: 2, sm: 3 }, borderRadius: 4 }}>
                    <Stack
                        direction={{ xs: 'column', md: 'row' }}
                        spacing={3}
                        sx={{ alignItems: { xs: 'stretch', md: 'center' } }}
                    >
                        <Stack
                            direction="row"
                            spacing={2}
                            sx={{ alignItems: 'center', flex: 1, minWidth: 0 }}
                        >
                            <ButtonBase
                                aria-label={t('Pet Mio')}
                                title={t('Pet Mio')}
                                sx={{ width: 150, flexShrink: 0, borderRadius: '50%' }}
                                onClick={() => {
                                    setPats(count => count + 1);
                                    setTimeout(() => setPats(count => Math.max(0, count - 1)), 1100);
                                }}
                            >
                                <Cat
                                    key={pats}
                                    pose={pose}
                                />
                            </ButtonBase>
                            <Paper
                                variant="outlined"
                                role="status"
                                sx={{
                                    position: 'relative',
                                    flex: 1,
                                    minWidth: 0,
                                    p: 2,
                                    borderRadius: 3,
                                    '&::before': {
                                        content: '""',
                                        position: 'absolute',
                                        left: -8,
                                        top: 'calc(50% - 8px)',
                                        width: 14,
                                        height: 14,
                                        bgcolor: 'background.paper',
                                        borderLeft: '1px solid',
                                        borderBottom: '1px solid',
                                        borderColor: 'divider',
                                        transform: 'rotate(45deg)',
                                    },
                                }}
                            >
                                <Typography
                                    variant="body1"
                                    sx={{ fontStyle: 'italic' }}
                                >
                                    {loading
                                        ? t('Mio is sniffing around your system...')
                                        : quip(top ? top.lens : null, t)}
                                </Typography>
                                {top && !loading ? (
                                    <>
                                        <Typography
                                            variant="body2"
                                            sx={{ mt: 1, fontWeight: 600, overflowWrap: 'anywhere' }}
                                        >
                                            {top.message}
                                        </Typography>
                                        {top.fix && canFix ? (
                                            <Button
                                                size="small"
                                                variant="contained"
                                                disableElevation
                                                startIcon={<AutoFixHigh />}
                                                sx={{ mt: 1 }}
                                                onClick={() => setFixing([top])}
                                            >
                                                {t('Let Mio fix it')}
                                            </Button>
                                        ) : null}
                                    </>
                                ) : null}
                            </Paper>
                        </Stack>
                        <Stack
                            spacing={1}
                            sx={{ alignItems: 'center', minWidth: 220 }}
                        >
                            <Box sx={{ position: 'relative', width: 140, height: 140 }}>
                                <CircularProgress
                                    variant="determinate"
                                    value={100}
                                    size={140}
                                    thickness={3.5}
                                    sx={{ position: 'absolute', color: 'action.hover' }}
                                />
                                <CircularProgress
                                    variant={loading ? 'indeterminate' : 'determinate'}
                                    value={loading ? undefined : Math.max(total, 1)}
                                    size={140}
                                    thickness={3.5}
                                    color={scoreColor(total)}
                                    sx={{ position: 'absolute', '& circle': { strokeLinecap: 'round' } }}
                                />
                                <Stack
                                    sx={{
                                        position: 'absolute',
                                        inset: 0,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}
                                >
                                    <Typography
                                        component="div"
                                        sx={{ fontSize: 44, fontWeight: 700, lineHeight: 1 }}
                                        aria-label={t('Health %s of 100', String(total))}
                                    >
                                        {loading ? '…' : total}
                                    </Typography>
                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        {t('of 100')}
                                    </Typography>
                                </Stack>
                            </Box>
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600, textAlign: 'center' }}
                            >
                                {loading ? t('Checking...') : mood(total, t)}
                            </Typography>
                            <Typography
                                variant="caption"
                                color="text.secondary"
                            >
                                {t(
                                    '%s errors, %s warnings, %s notes',
                                    String(counts.error),
                                    String(counts.warning),
                                    String(counts.info),
                                )}
                            </Typography>
                        </Stack>
                    </Stack>
                    <Stack
                        direction="row"
                        spacing={1}
                        useFlexGap
                        sx={{ mt: 2, flexWrap: 'wrap', alignItems: 'center' }}
                    >
                        {fixable.length ? (
                            <Button
                                variant="contained"
                                disableElevation
                                startIcon={<AutoFixHigh />}
                                onClick={() => setFixing(fixable)}
                            >
                                {t('Mio can fix %s of them', String(fixable.length))}
                            </Button>
                        ) : null}
                        <Button
                            variant="outlined"
                            startIcon={running ? <CircularProgress size={16} /> : <Refresh />}
                            disabled={running}
                            onClick={refresh}
                        >
                            {running ? t('Checking...') : t('Check again')}
                        </Button>
                        <Button
                            variant="outlined"
                            color="inherit"
                            startIcon={<Tune />}
                            onClick={() => setChecksOpen(true)}
                        >
                            {t('What Mio checks')}
                        </Button>
                        {audit ? (
                            <Typography
                                variant="caption"
                                color="text.secondary"
                            >
                                {t('Checked at %s', new Date(audit.checkedAt).toLocaleTimeString(lang))}
                            </Typography>
                        ) : null}
                    </Stack>
                    {starting ? (
                        <Alert
                            severity="info"
                            sx={{ mt: 2 }}
                        >
                            {t(
                                'The host has just started. Mio waits until %s before reporting instances that are not running.',
                                new Date(starting).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }),
                            )}
                        </Alert>
                    ) : null}
                    {error ? (
                        <Alert
                            severity="error"
                            sx={{ mt: 2 }}
                        >
                            {t('The check failed: %s', error)}
                        </Alert>
                    ) : null}
                    {audit?.usagesError ? (
                        <Alert
                            severity="info"
                            sx={{ mt: 2 }}
                        >
                            {t('Mio could not ask the scripts and views: %s', audit.usagesError)}
                        </Alert>
                    ) : null}
                    {!canFix ? (
                        <Alert
                            severity="info"
                            sx={{ mt: 2 }}
                        >
                            {t('You may not change objects: Mio only reports.')}
                        </Alert>
                    ) : null}
                </Paper>

                <Box
                    sx={{
                        display: 'grid',
                        gap: 1.5,
                        gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
                    }}
                >
                    {LENSES.map(name => {
                        const value = health.lenses[name];
                        const count = active.filter(item => item.lens === name).length;
                        const selected = lens === name;
                        return (
                            <Paper
                                key={name}
                                variant="outlined"
                                sx={{
                                    borderRadius: 3,
                                    borderColor: selected ? 'primary.main' : undefined,
                                    borderWidth: selected ? 2 : 1,
                                }}
                            >
                                <ButtonBase
                                    aria-pressed={selected}
                                    onClick={() => setLens(selected ? null : name)}
                                    sx={{ width: '100%', p: 1.5, display: 'block', textAlign: 'left', borderRadius: 3 }}
                                >
                                    <Stack
                                        direction="row"
                                        sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}
                                    >
                                        <Typography variant="body2">{t(LENS_TITLES[name])}</Typography>
                                        <Typography sx={{ fontWeight: 700 }}>{loading ? '…' : `${value}%`}</Typography>
                                    </Stack>
                                    <LinearProgress
                                        variant={loading ? 'indeterminate' : 'determinate'}
                                        value={value}
                                        color={scoreColor(value)}
                                        sx={{ my: 1, height: 6, borderRadius: 3 }}
                                    />
                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        {count ? `${t('Findings')}: ${count}` : t('All good')}
                                    </Typography>
                                </ButtonBase>
                            </Paper>
                        );
                    })}
                </Box>

                <Stack spacing={1.5}>
                    <Stack
                        direction="row"
                        spacing={1}
                        sx={{ alignItems: 'center' }}
                    >
                        <Typography variant="h6">{t('Findings')}</Typography>
                        {lens ? (
                            <Chip
                                size="small"
                                label={t(LENS_TITLES[lens])}
                                onDelete={() => setLens(null)}
                            />
                        ) : null}
                        {checksOff.length ? (
                            <Button
                                size="small"
                                color="inherit"
                                sx={{ textTransform: 'none' }}
                                onClick={() => setChecksOpen(true)}
                            >
                                {t('Not checked: %s', String(checksOff.length))}
                            </Button>
                        ) : null}
                    </Stack>
                    {!loading && !shown.length ? (
                        <Typography color="success.main">{t('No errors and no warnings')}</Typography>
                    ) : null}
                    {renderList(shown)}
                    {hidden.length ? (
                        <>
                            <Button
                                color="inherit"
                                sx={{ alignSelf: 'flex-start' }}
                                endIcon={showIgnored ? <ExpandLess /> : <ExpandMore />}
                                onClick={() => setShowIgnored(!showIgnored)}
                            >
                                {t('Not reported: %s', String(hidden.length))}
                            </Button>
                            <Collapse in={showIgnored}>
                                <Stack spacing={1.5}>{renderList(hidden)}</Stack>
                            </Collapse>
                        </>
                    ) : null}
                </Stack>
            </Stack>
            {checksOpen ? (
                <ChecksDialog
                    user={user}
                    off={checksOff}
                    onChange={setChecksOff}
                    onClose={() => {
                        setChecksOpen(false);
                        // a check whose data was not read needs a new check
                        if (audit?.skipped.some(check => !checksOff.includes(check))) {
                            refresh();
                        }
                    }}
                    t={t}
                />
            ) : null}
            {fixing.length ? (
                <FixDialog
                    socket={socket}
                    items={fixing}
                    t={t}
                    onClose={(fixed, errors) => {
                        setFixing([]);
                        if (fixed || errors.length) {
                            setResult({ fixed, errors });
                            setPats(count => count + 1);
                            setTimeout(() => setPats(count => Math.max(0, count - 1)), 1100);
                            refresh();
                        }
                    }}
                />
            ) : null}
            <Snackbar
                open={!!result}
                autoHideDuration={result?.errors.length ? null : 6000}
                onClose={() => setResult(null)}
            >
                <Alert
                    severity={result?.errors.length ? 'warning' : 'success'}
                    onClose={() => setResult(null)}
                    sx={{ maxWidth: 520 }}
                >
                    {t('Mio fixed %s problems', String(result?.fixed || 0))}
                    {result?.errors.map(text => (
                        <div key={text}>{text}</div>
                    ))}
                </Alert>
            </Snackbar>
        </Box>
    );
}
