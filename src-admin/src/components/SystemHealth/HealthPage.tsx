import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
    Link,
    Paper,
    Snackbar,
    Stack,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    AlarmOn,
    AutoAwesome,
    AutoFixHigh,
    BatteryChargingFull,
    Block,
    BugReportOutlined,
    ChatBubbleOutlined,
    CheckCircleOutlined,
    CleaningServicesOutlined,
    Close,
    ContentCopy,
    Mic,
    Send,
    SettingsVoice,
    SnoozeOutlined,
    ExpandLess,
    ExpandMore,
    HomeOutlined,
    NotificationsOutlined,
    OpenInNew,
    QuestionAnswerOutlined,
    Refresh,
    Tune,
    ViewListOutlined,
    VisibilityOffOutlined,
    VisibilityOutlined,
} from '@mui/icons-material';
import { Utils, type AdminConnection } from '@iobroker/gui-components';
import { useHealthFigure } from '../../helpers/adminSettings';
import { resolveLink } from '../../helpers/resolveLink';
import { useHealthDetails } from './api';
import type { Pose } from './Cat';
import AliasDialog from './AliasDialog';
import BatteriesDialog from './BatteriesDialog';
import CheckIcon, { Battery, LensIcon, Yarn } from './CheckIcon';
import ChecksDialog from './ChecksDialog';
import DiskDialog from './DiskDialog';
import Figure from './Figure';
import FixDialog from './FixDialog';
import HouseView from './HouseView';
import IssueTextDialog from './IssueTextDialog';
import IdList, { IdNote } from './IdList';
import {
    batteryPeriod,
    checkHint,
    checkQuip,
    checkTitle,
    commandWaits,
    findingItem,
    fixText,
    hasExistingObjects,
    idsAsArray,
    isCheckOff,
    objectRoute,
    openLink,
    issueItem,
    LENS_TITLES,
    mood,
    quip,
    type Item,
    type Translate,
} from './messages';
import { figureTranslate, HelpFigure } from './plain';
import { FigureContext } from './plainContext';
import ScoreRing from './ScoreRing';
import StateDialog from './StateDialog';
import { DEFAULT_VOICE, LENSES, type Lens, type Severity, type UsageReason } from './types';
import { speechLang, useMio, useMioSummary, type MioPhase } from './useMio';
import { canListenHere } from './voice';
import VoiceDialog from './VoiceDialog';
import UsageLocationList from './UsageLocationList';
import { useMioBackend } from './voiceMode/adminBackend';
import { useVoiceRelay } from './voiceMode/relay';
import { voiceTexts } from './voiceMode/texts';
import VoiceCall from './voiceMode/VoiceCall';
import EntityIcon, { HostIcon } from '@/components/EntityIcon';

interface Props {
    socket: AdminConnection;
    lang: ioBroker.Languages;
    /** May the user change objects: without, Mio only reports */
    canFix: boolean;
    /** Opens the dialog with the system notifications of a host */
    showNotifications?: (host: string) => void;
    t: Translate;
}

const ORDER = { error: 0, warning: 1, info: 2 };

/** How many IDs of a finding are listed */
const SHOWN_IDS = 20;

/** How many IDs of a finding are listed in its group */
const MEMBER_IDS = 3;

/** The findings whose IDs are states without an object: the object browser does not show them, so a click shows them */
const STATE_CHECKS = ['stateNoObject', 'legacyInstanceState'];

/** How many findings of a group are listed before "Show all" */
const GROUP_PREVIEW = 5;

/** The kinds of findings that are shown as small cards, each with its own picture: like devices on a shelf */
const TILES = ['lowBattery', 'batterySoon', 'unreachable', 'silent', 'unconfirmed', 'weakSignal', 'stopped'];

/** The findings that can wait until their device is reachable again */
const UNTIL_BACK_CHECKS = ['unreachable', 'silent'];
/** The issues that can wait until their instance is online again */
const UNTIL_ONLINE_CHECKS = ['stopped', 'controller', 'device'];

/** How many small cards of a group are shown before "Show all" */
const TILE_PREVIEW = 8;

/** How long the button "Wake up" waits for the instance to run, in ms */
const WAKE_TIME = 60_000;

/** The light background behind a picture: the pictures are drawn for a light background, also in the dark theme */
const PICTURE_BACKGROUND: Record<Severity, string> = { error: '#fde7ea', warning: '#fff1d6', info: '#e5f2fc' };
const LENS_BACKGROUND = '#e9f4fc';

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

/** The notification of js-controller that the disk of a host is almost full */
function isDiskNotification(item: Item): boolean {
    return item.id.endsWith('/notification/diskSpaceIssues');
}

function scoreColor(value: number): 'success' | 'info' | 'warning' | 'error' {
    return value >= 95 ? 'success' : value >= 80 ? 'info' : value >= 50 ? 'warning' : 'error';
}

const SEVERITY_TITLES: Record<Severity, string> = { error: 'Error', warning: 'Warning!', info: 'Info' };

/** The picture of a kind of finding on a light tile, colored by how bad it is */
/**
 * The icon of a device, as the object browser shows it, with the picture of what is wrong as a badge in the corner. An
 * icon that cannot be loaded is left out: then the picture is shown as it is
 */
function DevicePicture({
    icon,
    badge,
    children,
}: {
    icon: string;
    badge: React.JSX.Element;
    children: React.JSX.Element;
}): React.JSX.Element {
    const [broken, setBroken] = useState('');
    if (broken === icon) {
        return children;
    }
    return (
        <Box sx={{ position: 'relative', width: 46, height: 46 }}>
            <Box
                component="img"
                src={icon}
                alt=""
                onError={() => setBroken(icon)}
                sx={{ width: 46, height: 46, objectFit: 'contain' }}
            />
            <Box
                sx={{
                    position: 'absolute',
                    right: -5,
                    bottom: -5,
                    p: '2px',
                    lineHeight: 0,
                    borderRadius: '50%',
                    bgcolor: 'background.paper',
                    boxShadow: 1,
                }}
            >
                {badge}
            </Box>
        </Box>
    );
}

function Picture({
    check,
    severity,
    size,
    icon,
    t,
}: {
    check: string;
    severity: Severity;
    size: number;
    /** The icon of the adapter that reported the finding: Mio has no picture for what adapters report */
    icon?: string;
    t: Translate;
}): React.JSX.Element {
    // an icon that cannot be loaded is not shown broken: Mio's paw stands in for it
    const [broken, setBroken] = useState('');
    return (
        <Box
            role="img"
            aria-label={t(SEVERITY_TITLES[severity])}
            sx={{
                p: size > 40 ? 0.75 : 0.5,
                borderRadius: size > 40 ? 3 : 2,
                bgcolor: PICTURE_BACKGROUND[severity],
                lineHeight: 0,
                flexShrink: 0,
            }}
        >
            {icon && broken !== icon ? (
                <Box
                    component="img"
                    src={icon}
                    alt=""
                    onError={() => setBroken(icon)}
                    sx={{ width: size, height: size, objectFit: 'contain', p: `${Math.round(size / 8)}px` }}
                />
            ) : (
                <CheckIcon
                    check={check}
                    size={size}
                />
            )}
        </Box>
    );
}

/** The level of a battery from the value of the finding, e.g. "8 %"; null if the device only says that it is low */
function batteryLevel(value: string | undefined): number | null {
    const level = parseInt(value || '', 10);
    return Number.isFinite(level) ? level : null;
}

/** Since when a sensor is silent, short */
function silentFor(value: string | undefined, t: Translate): string {
    const hours = parseInt(value || '', 10) || 0;
    return hours < 48 ? t('%s hours', String(hours)) : t('%s days', String(Math.floor(hours / 24)));
}

/** At most this many findings are told to the brain of Mio */
const MIO_CONTEXT_ITEMS = 60;
/** At most this many findings of a group are named in the question to Mio */
const ASKED_ITEMS = 5;

/** How Mio looks while the user talks with him */
const TALK_POSES: Partial<Record<MioPhase, Pose>> = {
    thinking: 'thinking',
};

/**
 * The health page: a score of 0 - 100, the findings by area, and Mio, who repairs what the user allows. The admin
 * adapter checks the system; the page shows what it found and repairs with the rights of the user.
 */
function HealthPageContent({ socket, lang, canFix, showNotifications, t: translate }: Props): React.JSX.Element {
    // without Mio: a help symbol in his place, plain words and no jokes
    const [figure] = useHealthFigure();
    // Mio, or Iobix in his place
    const mio = figure !== 'none';
    const t = useMemo(() => figureTranslate(figure, translate), [figure, translate]);
    const { details, error, checking: running, check: refresh, change } = useHealthDetails(socket, lang);
    // for the whole system: what is ignored or not checked here does not pop up or count either
    const ignored = details?.settings.ignored || [];
    const untilBack = details?.settings.untilBack || [];
    const checksOff = details?.settings.checksOff || [];
    const canChange = !!details?.canChange;
    const [checksOpen, setChecksOpen] = useState(false);
    const [batteriesOpen, setBatteriesOpen] = useState(false);
    // the host of the dialog to free up disk space: '' for that of admin, null when it is closed
    const [diskHost, setDiskHost] = useState<string | null>(null);
    const [lens, setLens] = useState<Lens | null>(null);
    const [open, setOpen] = useState<string[]>([]);
    const [showIgnored, setShowIgnored] = useState(false);
    const [showDiagnostics, setShowDiagnostics] = useState(false);
    const [fixing, setFixing] = useState<Item[]>([]);
    // the state without an object whose dialog is open, '' when it is closed
    const [shownState, setShownState] = useState<{ id: string; reason?: UsageReason } | null>(null);
    const [aliasId, setAliasId] = useState('');
    // the adapter diagnostic whose text for an issue is shown
    const [diagnosticItem, setDiagnosticItem] = useState<Item | null>(null);
    const [result, setResult] = useState<{ fixed: number; errors: string[] } | null>(null);
    const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
    // the instances that Mio woke up: the button waits until the instance runs or the issue is gone
    const [woken, setWoken] = useState<string[]>([]);
    const [pats, setPats] = useState(0);
    // the list of the findings, or the house with the devices in their rooms: kept in this browser
    const [view, setView] = useState<'list' | 'house'>(() =>
        window.localStorage.getItem('SystemHealth.view') === 'house' ? 'house' : 'list',
    );
    const changeView = (value: 'list' | 'house'): void => {
        setView(value);
        window.localStorage.setItem('SystemHealth.view', value);
    };
    const [voiceOpen, setVoiceOpen] = useState(false);
    const [question, setQuestion] = useState('');
    const audit = details?.audit || null;
    // right after a start of a host, devices may not be reachable yet either: checked again when the start is over
    const starting = details?.report.startingUntil || 0;
    const wasStarting = useRef(false);
    useEffect(() => {
        if (wasStarting.current && !starting) {
            refresh();
        }
        wasStarting.current = !!starting;
    }, [starting, refresh]);

    const items = useMemo(() => {
        const names: Record<string, string> = {};
        for (const [id, name] of Object.entries(audit?.names || {})) {
            names[id] = typeof name === 'object' ? name[lang] || name.en : name;
        }
        return [
            ...(details?.issues || []).map(issue => issueItem(issue, t)),
            ...(audit?.findings || []).map(finding => findingItem(finding, names, t, lang, audit?.icons)),
        ].sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || LENSES.indexOf(a.lens) - LENSES.indexOf(b.lens));
    }, [details, audit, lang, t]);
    // a host that is offline cannot be switched off: without it, nothing else can be checked
    const checked = items.filter(
        item =>
            item.check === 'offline' ||
            (!isCheckOff(item.check, checksOff) && !(starting && item.check === 'unreachable')),
    );
    const active = checked.filter(item => !ignored.includes(item.id));
    // what an adapter has to repair in its own objects: listed apart, and not counted
    const counted = active.filter(item => !item.diagnostic);
    // the admin adapter scores what counts, with the same lists
    const total = details?.report.score ?? 100;
    const lenses = details?.report.lenses;
    const fixable = canFix ? active.filter(item => item.fix) : [];
    const top = counted.find(item => item.severity !== 'info') || null;
    const loading = !details || (!audit && running);
    const counts = {
        error: active.filter(item => item.severity === 'error').length,
        warning: active.filter(item => item.severity === 'warning').length,
        info: counted.filter(item => item.severity === 'info').length,
    };
    const inLens = active.filter(item => !lens || item.lens === lens);
    const shown = inLens.filter(item => !item.diagnostic);
    const diagnostics = inLens.filter(item => item.diagnostic);
    const hidden = checked.filter(item => ignored.includes(item.id) && (!lens || item.lens === lens));

    /** What the page shows, for the brain of Mio: the score, the areas and the findings, with the IDs of the repairs */
    function mioContext(): string {
        const lines = [
            `Score ${total} of 100: ${counts.error} errors, ${counts.warning} warnings, ${counts.info} notes.`,
            `Areas (0-100): ${LENSES.map(l => `${l} ${lenses?.[l] ?? 100}`).join(', ')}.`,
            active.length ? 'Findings:' : 'No findings.',
        ];
        // the adapter diagnostics last: the adapter has to repair them, not the user
        const ordered = [...counted, ...active.filter(item => item.diagnostic)];
        for (const item of ordered.slice(0, MIO_CONTEXT_ITEMS)) {
            const repair = item.fix && canFix ? ` | repair: yes (${fixText(item, t)})` : '';
            const diagnostic = item.diagnostic ? ' | adapter diagnostic: the adapter has to fix it, not counted' : '';
            lines.push(`- id=${item.id} | ${item.severity} | ${item.lens} | ${item.message}${repair}${diagnostic}`);
        }
        if (ordered.length > MIO_CONTEXT_ITEMS) {
            lines.push(`... and ${ordered.length - MIO_CONTEXT_ITEMS} more`);
        }
        return lines.join('\n');
    }

    /** The findings with these IDs that the user may repair */
    function fixableOf(ids: string[]): Item[] {
        return canFix ? active.filter(item => ids.includes(item.id) && item.fix) : [];
    }

    const talk = useMio({
        socket,
        lang,
        t,
        context: mioContext,
        fixable: fixableOf,
        onRepair: list => setFixing(list),
        plain: !mio,
        figure: figure === 'iobi' ? figure : undefined,
    });

    // talking with Mio: the voice mode above admin, or on his HTTPS page when admin runs over plain HTTP
    const voiceTextsOfUser = useMemo(() => voiceTexts(t, figure), [t, figure]);
    const listenMode = (details?.settings.voice || DEFAULT_VOICE).stt === 'browser' ? 'browser' : 'record';
    const mioBackend = useMioBackend({
        socket,
        lang,
        t,
        context: mioContext,
        fixable: fixableOf,
        onRepaired: (fixed, errors) => {
            if (fixed || errors.length) {
                setResult({ fixed, errors });
                pat();
                refresh();
            }
        },
        plain: !mio,
        figure: figure === 'iobi' ? figure : undefined,
    });
    const relay = useVoiceRelay({ socket, backend: mioBackend, lang, mode: listenMode, texts: voiceTextsOfUser });
    const [calling, setCalling] = useState(false);
    const [offer, setOffer] = useState(false);
    useEffect(() => {
        if (relay.state === 'open') {
            setOffer(false);
        }
    }, [relay.state]);

    /** The microphone at Mio: talk on this page if the browser lets it use the microphone, else on his HTTPS page */
    function startVoice(): void {
        if (canListenHere()) {
            setCalling(true);
        } else if (relay.state !== 'closed') {
            relay.show();
        } else {
            setOffer(true);
        }
    }
    // after the check, the AI sums up what the page shows: only when there is something to say
    const summary = useMioSummary(
        socket,
        lang,
        (details?.settings.voice?.summary ?? DEFAULT_VOICE.summary) && !loading && !running && active.length
            ? mioContext()
            : null,
        figure,
    );
    const bubble = useRef<HTMLDivElement>(null);

    /**
     * Ask Mio about findings: the answer comes in his speech bubble at the top
     *
     * @param question the question, with the findings in it
     */
    function askMio(question: string): void {
        talk.ask(question);
        bubble.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }

    /** The button that asks Mio what findings mean */
    function renderAsk(group: Item[]): React.JSX.Element {
        const named = group.slice(0, ASKED_ITEMS).map(item => item.message);
        const question =
            group.length === 1
                ? t('What does this mean and what can I do? %s', group[0].message)
                : t(
                      'What do these findings mean and what can I do? %s',
                      `${group[0].title || t(checkTitle(group[0].check))}: ${named.join('; ')}${group.length > ASKED_ITEMS ? ' …' : ''}`,
                  );
        return (
            <Button
                size="small"
                color="inherit"
                startIcon={<QuestionAnswerOutlined />}
                disabled={talk.phase === 'thinking'}
                onClick={() => askMio(question)}
            >
                {t('Ask Mio')}
            </Button>
        );
    }

    const pose: Pose = TALK_POSES[talk.phase]
        ? TALK_POSES[talk.phase]!
        : calling || relay.state !== 'closed'
          ? 'listening'
          : pats
            ? 'happy'
            : loading || running
              ? 'walking'
              : counts.error
                ? 'alert'
                : total >= 100
                  ? 'sleeping'
                  : 'sitting';

    const gains = details?.report.gains || {};

    /** The kinds of findings that adapters reported, with their headings, for the switches in the settings */
    const adapterChecks = useMemo(() => {
        const list = new Map<string, string>();
        for (const item of items) {
            if (item.title && item.check.includes(':')) {
                list.set(item.check, item.title);
            }
        }
        return [...list].map(([check, title]) => ({ check, title }));
    }, [items]);

    function pat(): void {
        setPats(count => count + 1);
        setTimeout(() => setPats(count => Math.max(0, count - 1)), 1100);
    }

    /** Restart an instance that is not running, as the button in the list of instances does */
    function wake(item: Item): void {
        setWoken(list => [...list, item.id]);
        // an instance that stops again may be woken again, after it had a minute to start
        setTimeout(() => setWoken(list => list.filter(id => id !== item.id)), WAKE_TIME);
        socket.extendObject(`system.adapter.${item.subject}`, {}).then(
            () => {
                setNote({ text: t('Mio is waking up %s', item.subject), error: false });
                pat();
            },
            (error: unknown) => {
                setWoken(list => list.filter(id => id !== item.id));
                setNote({ text: error instanceof Error ? error.message : String(error), error: true });
            },
        );
    }

    /** Opens the link of a finding, with its placeholders (`%web_port%`, ...) resolved as on the intro page */
    function openItem(item: Pick<Item, 'link' | 'source'>, link = item.link): void {
        if (!link) {
            return;
        }
        resolveLink(socket, item.source || '', link).then(
            url => {
                if (!url || !openLink(url)) {
                    setNote({ text: t('Cannot open the link %s', link), error: true });
                }
            },
            (error: unknown) => setNote({ text: error instanceof Error ? error.message : String(error), error: true }),
        );
    }

    /** How many points the score gains when all findings of this kind are repaired */
    function renderGain(check: string): React.JSX.Element | null {
        const gain = gains[check];
        return gain ? (
            <Chip
                size="small"
                color="success"
                variant="outlined"
                label={`+${gain}`}
                title={t('%s more points when this is repaired', String(gain))}
                sx={{ fontWeight: 700 }}
            />
        ) : null;
    }

    function renderWake(item: Item, small: boolean): React.JSX.Element | null {
        if (item.check !== 'stopped' || !canFix || ignored.includes(item.id)) {
            return null;
        }
        const waking = woken.includes(item.id);
        return small ? (
            <IconButton
                size="small"
                color="primary"
                disabled={waking}
                title={t('Wake up')}
                aria-label={t('Wake up')}
                onClick={() => wake(item)}
            >
                <AlarmOn fontSize="small" />
            </IconButton>
        ) : (
            <Button
                size="small"
                variant="contained"
                disableElevation
                disabled={waking}
                startIcon={waking ? <CircularProgress size={14} /> : <AlarmOn />}
                onClick={() => wake(item)}
            >
                {t('Wake up')}
            </Button>
        );
    }

    function toggleIgnore(item: Item): void {
        change(ignored.includes(item.id) ? { report: [item.id] } : { ignore: [item.id] });
    }

    function ignoreAll(group: Item[], ignore: boolean): void {
        const ids = group.map(item => item.id);
        change(ignore ? { ignore: ids } : { report: ids });
    }

    /** May the finding wait until its device is reachable or its instance is online again */
    function canWait(item: Item, isIgnored: boolean): boolean {
        return (
            canChange &&
            !isIgnored &&
            (UNTIL_BACK_CHECKS.includes(item.check) || UNTIL_ONLINE_CHECKS.includes(item.check))
        );
    }

    function untilBackLabel(item: Item): string {
        return UNTIL_ONLINE_CHECKS.includes(item.check)
            ? t("Don't report until it is online again")
            : t("Don't report until it is reachable again");
    }

    /** Under "Not reported": the finding is reported again when its device or instance is back */
    function renderUntilBack(item: Item): React.JSX.Element | null {
        return untilBack.includes(item.id) ? (
            <Typography
                variant="caption"
                color="text.secondary"
                component="div"
                sx={{ fontStyle: 'italic' }}
            >
                {UNTIL_ONLINE_CHECKS.includes(item.check) ? t('until online again') : t('until reachable again')}
            </Typography>
        ) : null;
    }

    /** Copies all IDs of a finding, also those that are not listed */
    function renderCopyIds(ids: string[]): React.JSX.Element {
        const label = t('Copy the IDs as an array for a script');
        return (
            <IconButton
                size="small"
                title={label}
                aria-label={label}
                onClick={() => {
                    Utils.copyToClipboard(idsAsArray(ids));
                    setNote({ text: t('Copied'), error: false });
                }}
            >
                <ContentCopy sx={{ fontSize: 14 }} />
            </IconButton>
        );
    }

    /** The ID of a state without an object: a click shows what is in it */
    function renderStateId(item: Item, id: string): React.JSX.Element {
        return (
            <Link
                component="button"
                type="button"
                variant="inherit"
                sx={{ textAlign: 'left', verticalAlign: 'baseline', overflowWrap: 'anywhere' }}
                onClick={() => setShownState({ id, reason: item.usedBy?.[id] })}
            >
                {id}
            </Link>
        );
    }

    /** Preview missing object references in both standalone and grouped findings. */
    function renderUsageDetails(item: Item): React.JSX.Element {
        return (
            <UsageLocationList
                item={item}
                t={t}
                onOpen={link => openItem(item, link)}
            />
        );
    }

    /**
     * An ID of a finding: a link to the object browser, or only text if the object does not exist. The click goes
     * through `openLink`, as every link of the page: Safari loads the page again over HTTP on a bare hash link (#3819)
     */
    function renderId(item: Item, id: string): React.ReactNode {
        if (STATE_CHECKS.includes(item.check)) {
            return renderStateId(item, id);
        }
        if (!hasExistingObjects(item.check)) {
            return id;
        }
        const route = objectRoute(id);
        return (
            <Link
                href={route}
                onClick={event => {
                    event.preventDefault();
                    openLink(route);
                }}
            >
                {id}
            </Link>
        );
    }

    /** The own picture of the host or the category that a finding is about, in front of its message */
    function renderObjectIcon(item: Item): React.JSX.Element | null {
        if (item.subject.startsWith('enum.')) {
            return (
                <EntityIcon
                    type="enum"
                    src={item.objectIcon}
                />
            );
        }
        return item.host && (item.check === 'offline' || item.notification) ? (
            <HostIcon
                socket={socket}
                host={item.host}
            />
        ) : null;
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
                        {renderObjectIcon(item)}
                        {item.message}
                        {(item.check === 'missingUsage' || item.check === 'wrongUsageType') &&
                        item.ids &&
                        item.ids.length > 1
                            ? renderCopyIds(item.ids)
                            : null}
                    </Typography>
                    {renderSubject(item)}
                    {renderUntilBack(item)}
                    {(item.check === 'missingUsage' || item.check === 'wrongUsageType') && item.ids?.length ? (
                        renderUsageDetails(item)
                    ) : item.ids?.length && (item.written || item.usedBy) ? (
                        // states without an object: when each was written, and where it is named (#3911)
                        <>
                            <Typography
                                variant="caption"
                                color="text.secondary"
                            >
                                {`${item.ids.length === 1 ? t('State ID') : t('State IDs')}:`}
                                {item.ids.length > 1 ? renderCopyIds(item.ids) : null}
                            </Typography>
                            <IdList
                                ids={item.ids}
                                finding={item}
                                shown={MEMBER_IDS}
                                t={t}
                                sx={{ pl: 2.5, color: 'text.secondary' }}
                                renderId={id => renderId(item, id)}
                                onOpenPlace={openItem}
                            />
                        </>
                    ) : item.ids?.length ? (
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}
                        >
                            {STATE_CHECKS.includes(item.check)
                                ? `${item.ids.length === 1 ? t('State ID') : t('State IDs')}: `
                                : ''}
                            {item.ids.slice(0, MEMBER_IDS).map((id, i) => (
                                <React.Fragment key={id}>
                                    {i ? ', ' : ''}
                                    {renderId(item, id)}
                                </React.Fragment>
                            ))}
                            {item.ids.length > MEMBER_IDS
                                ? ` ${t('and %s more', String(item.ids.length - MEMBER_IDS))}`
                                : ''}
                            {item.ids.length > 1 ? renderCopyIds(item.ids) : null}
                        </Typography>
                    ) : null}
                </Box>
                {renderActions(item, isIgnored)}
            </Box>
        );
    }

    /** An alias repair needs an explicitly chosen target, not a bulk or automatic fix. */
    function renderAliasAction(item: Item, compact: boolean): React.JSX.Element | null {
        if (
            !canFix ||
            ignored.includes(item.id) ||
            !item.subject.startsWith('alias.0.') ||
            !['aliasNoTarget', 'aliasMissingTarget', 'wrongUsageType'].includes(item.check) ||
            (item.check === 'wrongUsageType' && item.value !== 'system')
        ) {
            return null;
        }
        return compact ? (
            <IconButton
                size="small"
                color="primary"
                title={t('Repair alias')}
                aria-label={t('Repair alias')}
                onClick={() => setAliasId(item.subject)}
            >
                <AutoFixHigh fontSize="small" />
            </IconButton>
        ) : (
            <Button
                size="small"
                variant="outlined"
                startIcon={<AutoFixHigh />}
                onClick={() => setAliasId(item.subject)}
            >
                {t('Repair alias')}
            </Button>
        );
    }

    /** The small buttons of a finding in a group */
    function renderActions(item: Item, isIgnored: boolean): React.JSX.Element {
        return (
            <>
                {renderWake(item, true)}
                {renderAliasAction(item, true)}
                {item.diagnostic ? (
                    <IconButton
                        size="small"
                        title={t('Text for a GitHub issue')}
                        aria-label={t('Text for a GitHub issue')}
                        onClick={() => setDiagnosticItem(item)}
                    >
                        <BugReportOutlined fontSize="small" />
                    </IconButton>
                ) : null}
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
                {item.notification && item.host && canChange && isDiskNotification(item) ? (
                    <IconButton
                        size="small"
                        color="primary"
                        title={t('Free up disk space')}
                        aria-label={t('Free up disk space')}
                        onClick={() => setDiskHost(item.host!)}
                    >
                        <CleaningServicesOutlined fontSize="small" />
                    </IconButton>
                ) : null}
                {item.notification && item.host && showNotifications ? (
                    <IconButton
                        size="small"
                        title={t('Notifications')}
                        aria-label={t('Notifications')}
                        onClick={() => showNotifications(item.host!)}
                    >
                        <NotificationsOutlined fontSize="small" />
                    </IconButton>
                ) : item.link ? (
                    <IconButton
                        size="small"
                        title={t('Open')}
                        aria-label={t('Open')}
                        onClick={() => openItem(item)}
                    >
                        <OpenInNew fontSize="small" />
                    </IconButton>
                ) : null}
                {canChange ? (
                    <IconButton
                        size="small"
                        title={isIgnored ? t('Unmute') : t("Don't report again")}
                        aria-label={isIgnored ? t('Unmute') : t("Don't report again")}
                        onClick={() => toggleIgnore(item)}
                    >
                        {isIgnored ? (
                            <VisibilityOutlined fontSize="small" />
                        ) : (
                            <VisibilityOffOutlined fontSize="small" />
                        )}
                    </IconButton>
                ) : null}
                {canWait(item, isIgnored) ? (
                    <IconButton
                        size="small"
                        title={untilBackLabel(item)}
                        aria-label={untilBackLabel(item)}
                        onClick={() => change({ untilBack: [item.id] })}
                    >
                        <SnoozeOutlined fontSize="small" />
                    </IconButton>
                ) : null}
            </>
        );
    }

    /** A finding as a small card with its own picture, e.g. a battery that shows its level */
    function renderTile(item: Item): React.JSX.Element {
        const isIgnored = ignored.includes(item.id);
        let picture: React.JSX.Element;
        let detail = '';
        // both have the level first in their value
        const isBattery = item.check === 'lowBattery' || item.check === 'batterySoon';
        if (isBattery) {
            picture = (
                <Battery
                    level={batteryLevel(item.value)}
                    size={38}
                />
            );
            detail = item.check === 'lowBattery' ? item.value || '' : batteryPeriod(item.value, t);
        } else {
            picture = (
                <CheckIcon
                    check={item.check}
                    size={32}
                />
            );
            detail =
                item.check === 'silent'
                    ? silentFor(item.value, t)
                    : item.check === 'unconfirmed' || item.check === 'unreachable'
                      ? commandWaits(item.value, t)
                      : item.check === 'weakSignal'
                        ? item.value || ''
                        : '';
        }
        if (item.objectIcon) {
            // the icon of the device, with what is wrong as a badge
            picture = (
                <DevicePicture
                    icon={item.objectIcon}
                    badge={
                        isBattery ? (
                            <Battery
                                level={batteryLevel(item.value)}
                                size={18}
                            />
                        ) : (
                            <CheckIcon
                                check={item.check}
                                size={18}
                            />
                        )
                    }
                >
                    {picture}
                </DevicePicture>
            );
        }
        return (
            <Box
                key={item.id}
                title={item.message}
                className="mio-live"
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    p: 1,
                    minWidth: 0,
                    borderRadius: 2.5,
                    border: '1px solid',
                    borderColor: 'divider',
                    bgcolor: 'background.default',
                }}
            >
                <Box
                    sx={{
                        // the icon of a device uses the whole picture: most have a wide margin of their own
                        p: item.objectIcon ? 0 : 0.5,
                        borderRadius: 2,
                        bgcolor: PICTURE_BACKGROUND[item.severity],
                        lineHeight: 0,
                        flexShrink: 0,
                        width: 46,
                        height: 46,
                        boxSizing: 'border-box',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    {picture}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                        variant="body2"
                        sx={{
                            fontWeight: 600,
                            lineHeight: 1.25,
                            overflowWrap: 'anywhere',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                        }}
                    >
                        {item.name}
                    </Typography>
                    {detail ? (
                        <Typography
                            variant="caption"
                            noWrap
                            component="div"
                            sx={{ fontWeight: 700, color: `${item.severity}.main` }}
                        >
                            {detail}
                        </Typography>
                    ) : null}
                    {item.name !== item.subject ? (
                        <Typography
                            variant="caption"
                            noWrap
                            component="div"
                            color="text.secondary"
                            sx={{ fontFamily: 'monospace', fontSize: 11 }}
                        >
                            {item.subject}
                        </Typography>
                    ) : null}
                    {renderUntilBack(item)}
                </Box>
                <Stack
                    direction="row"
                    sx={{ flexShrink: 0 }}
                >
                    {renderActions(item, isIgnored)}
                </Stack>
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
        const tiles = TILES.includes(first.check);
        const preview = tiles ? TILE_PREVIEW : GROUP_PREVIEW;
        const members = expanded ? group : group.slice(0, preview);
        return (
            <Paper
                key={key}
                variant="outlined"
                className="mio-live"
                sx={cardStyle(first.severity, isIgnored)}
            >
                <Stack
                    direction="row"
                    spacing={1.5}
                    sx={{ alignItems: 'flex-start' }}
                >
                    <Picture
                        check={first.check}
                        severity={first.severity}
                        size={48}
                        icon={first.icon}
                        t={t}
                    />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack
                            direction="row"
                            spacing={1}
                            useFlexGap
                            sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                        >
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600 }}
                            >
                                {first.title || t(checkTitle(first.check))}
                            </Typography>
                            <Chip
                                size="small"
                                label={group.length}
                            />
                            {isIgnored || first.diagnostic ? null : renderGain(first.check)}
                        </Stack>
                        {renderQuip(first)}
                        {renderHint(first)}
                        {tiles ? (
                            <Box
                                sx={{
                                    display: 'grid',
                                    gap: 1,
                                    mt: 1,
                                    gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                                }}
                            >
                                {members.map(renderTile)}
                            </Box>
                        ) : (
                            <Box
                                component="ul"
                                sx={{ listStyle: 'none', m: 0, mt: 1, p: 0 }}
                            >
                                {members.map(renderMember)}
                            </Box>
                        )}
                        {group.length > preview ? (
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
                            {isIgnored ? null : renderAsk(group)}
                            {canChange ? (
                                <Button
                                    size="small"
                                    color="inherit"
                                    startIcon={isIgnored ? <VisibilityOutlined /> : <VisibilityOffOutlined />}
                                    onClick={() => ignoreAll(group, !isIgnored)}
                                >
                                    {isIgnored ? t('Report these again') : t("Don't report these again")}
                                </Button>
                            ) : null}
                            {canWait(first, isIgnored) ? (
                                <Button
                                    size="small"
                                    color="inherit"
                                    startIcon={<SnoozeOutlined />}
                                    onClick={() => change({ untilBack: group.map(item => item.id) })}
                                >
                                    {UNTIL_ONLINE_CHECKS.includes(first.check)
                                        ? t("Don't report these until they are online again")
                                        : t("Don't report these until they are reachable again")}
                                </Button>
                            ) : null}
                            {canChange && first.check !== 'offline' ? (
                                <Button
                                    size="small"
                                    color="inherit"
                                    startIcon={<Block />}
                                    onClick={() => change({ checksOff: [...checksOff, first.check] })}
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

    /** The card of a finding: a colored edge on the left, by how bad it is */
    function cardStyle(severity: Severity, isIgnored: boolean): object {
        return {
            p: 1.5,
            borderRadius: 3,
            opacity: isIgnored ? 0.6 : 1,
            borderLeftWidth: 5,
            borderLeftColor: `${severity}.main`,
        };
    }

    /** The ID of what a finding is about, when the message gives its name: names need not be unique */
    function renderSubject(item: Item): React.JSX.Element | null {
        return item.name !== item.subject ? (
            <Typography
                variant="caption"
                color="text.secondary"
                component="div"
                sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}
            >
                {item.subject}
            </Typography>
        ) : null;
    }

    /** What Mio says about a kind of finding, under its title */
    function renderQuip(item: Item): React.JSX.Element | null {
        const text = mio ? checkQuip(item.check, t) : '';
        return text ? (
            <Typography
                variant="caption"
                color="text.secondary"
                component="div"
                sx={{ fontStyle: 'italic' }}
            >
                {text}
            </Typography>
        ) : null;
    }

    /** What the user can do about a kind of finding that Mio cannot repair */
    function renderHint(item: Item): React.JSX.Element | null {
        const text = checkHint(item, t);
        return text ? (
            <Typography
                variant="body2"
                color="text.secondary"
                sx={{ my: 0.5 }}
            >
                {text}
            </Typography>
        ) : null;
    }

    function renderList(list: Item[]): React.JSX.Element[] {
        return groupItems(list).map(group => (group.length > 1 ? renderGroup(group) : renderItem(group[0])));
    }

    function renderItem(item: Item): React.JSX.Element {
        const isIgnored = ignored.includes(item.id);
        const expanded = open.includes(item.id);
        const states = STATE_CHECKS.includes(item.check);
        return (
            <Paper
                key={item.id}
                variant="outlined"
                className="mio-live"
                sx={cardStyle(item.severity, isIgnored)}
            >
                <Stack
                    direction="row"
                    spacing={1.5}
                    sx={{ alignItems: 'flex-start' }}
                >
                    <Picture
                        check={item.check}
                        severity={item.severity}
                        size={48}
                        icon={item.icon}
                        t={t}
                    />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack
                            direction="row"
                            spacing={1}
                            useFlexGap
                            sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                        >
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}
                            >
                                {renderObjectIcon(item)}
                                {item.message}
                            </Typography>
                            {(item.check === 'missingUsage' || item.check === 'wrongUsageType') &&
                            item.ids &&
                            item.ids.length > 1
                                ? renderCopyIds(item.ids)
                                : null}
                            {isIgnored || item.diagnostic ? null : renderGain(item.check)}
                        </Stack>
                        {renderSubject(item)}
                        {renderUntilBack(item)}
                        {renderQuip(item)}
                        {renderHint(item)}
                        {(item.check === 'missingUsage' || item.check === 'wrongUsageType') && item.ids?.length ? (
                            renderUsageDetails(item)
                        ) : item.ids?.length === 1 ? (
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                component="div"
                                sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}
                            >
                                {states ? `${t('State ID')}: ` : ''}
                                {renderId(item, item.ids[0])}
                                <IdNote
                                    finding={item}
                                    id={item.ids[0]}
                                    t={t}
                                    onOpenPlace={openItem}
                                />
                            </Typography>
                        ) : item.ids?.length ? (
                            <>
                                {states ? (
                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        {`${t('State IDs')}:`}
                                    </Typography>
                                ) : null}
                                <Button
                                    size="small"
                                    color="inherit"
                                    sx={{ ml: 1, py: 0, minWidth: 0, textTransform: 'none' }}
                                    endIcon={expanded ? <ExpandLess /> : <ExpandMore />}
                                    onClick={() =>
                                        setOpen(expanded ? open.filter(id => id !== item.id) : [...open, item.id])
                                    }
                                >
                                    {t('%s IDs', String(item.ids.length))}
                                </Button>
                                {renderCopyIds(item.ids)}
                                <Collapse in={expanded}>
                                    <IdList
                                        ids={item.ids}
                                        finding={item}
                                        shown={SHOWN_IDS}
                                        t={t}
                                        sx={{ mt: 0.5, pl: 2.5 }}
                                        renderId={id => renderId(item, id)}
                                        onOpenPlace={openItem}
                                    />
                                </Collapse>
                            </>
                        ) : null}
                        <Stack
                            direction="row"
                            spacing={1}
                            useFlexGap
                            sx={{ mt: 1, flexWrap: 'wrap' }}
                        >
                            {renderWake(item, false)}
                            {renderAliasAction(item, false)}
                            {item.diagnostic ? (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<BugReportOutlined />}
                                    onClick={() => setDiagnosticItem(item)}
                                >
                                    {t('Text for a GitHub issue')}
                                </Button>
                            ) : null}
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
                            {isIgnored ? null : renderAsk([item])}
                            {item.notification && item.host && canChange && isDiskNotification(item) ? (
                                <Button
                                    size="small"
                                    variant="contained"
                                    disableElevation
                                    startIcon={<CleaningServicesOutlined />}
                                    onClick={() => setDiskHost(item.host!)}
                                >
                                    {t('Free up disk space')}
                                </Button>
                            ) : null}
                            {item.notification && item.host && showNotifications ? (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    onClick={() => showNotifications(item.host!)}
                                >
                                    {t('Notifications')}
                                </Button>
                            ) : item.link ? (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<OpenInNew />}
                                    onClick={() => openItem(item)}
                                >
                                    {t('Open')}
                                </Button>
                            ) : null}
                            {canChange ? (
                                <Button
                                    size="small"
                                    color="inherit"
                                    startIcon={isIgnored ? <VisibilityOutlined /> : <VisibilityOffOutlined />}
                                    onClick={() => toggleIgnore(item)}
                                >
                                    {isIgnored ? t('Unmute') : t("Don't report again")}
                                </Button>
                            ) : null}
                            {canWait(item, isIgnored) ? (
                                <Button
                                    size="small"
                                    color="inherit"
                                    startIcon={<SnoozeOutlined />}
                                    onClick={() => change({ untilBack: [item.id] })}
                                >
                                    {untilBackLabel(item)}
                                </Button>
                            ) : null}
                        </Stack>
                    </Box>
                </Stack>
            </Paper>
        );
    }

    /** Admin runs over plain HTTP: Mio offers his HTTPS page, or tells that he talks there */
    function renderVoiceOffer(): React.JSX.Element {
        return (
            <Stack spacing={1}>
                {relay.state === 'open' ? (
                    <>
                        <Typography variant="body1">{t('Mio talks with you on his own page.')}</Typography>
                        <Stack
                            direction="row"
                            spacing={1}
                            useFlexGap
                            sx={{ flexWrap: 'wrap' }}
                        >
                            <Button
                                size="small"
                                variant="contained"
                                disableElevation
                                startIcon={<OpenInNew />}
                                onClick={relay.show}
                            >
                                {t('Show the page')}
                            </Button>
                            <Button
                                size="small"
                                color="inherit"
                                onClick={relay.close}
                            >
                                {t('End the conversation')}
                            </Button>
                        </Stack>
                    </>
                ) : (
                    <>
                        <Typography variant="body1">
                            {t(
                                'The browser lets only secure pages use the microphone, and admin runs here without HTTPS. I open a secure page of my own, where we talk.',
                            )}
                        </Typography>
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            {t(
                                'If the browser warns about the certificate: it is the self-signed certificate of ioBroker. Choose "Advanced" and continue.',
                            )}
                        </Typography>
                        <Stack
                            direction="row"
                            spacing={1}
                            useFlexGap
                            sx={{ flexWrap: 'wrap' }}
                        >
                            <Button
                                size="small"
                                variant="contained"
                                disableElevation
                                startIcon={<Mic />}
                                disabled={relay.state === 'opening'}
                                onClick={relay.open}
                            >
                                {t('Open Mio with HTTPS')}
                            </Button>
                            <Button
                                size="small"
                                color="inherit"
                                onClick={() => {
                                    relay.close();
                                    setOffer(false);
                                }}
                            >
                                {t('Cancel')}
                            </Button>
                        </Stack>
                    </>
                )}
                {relay.error ? (
                    <Alert
                        severity="warning"
                        sx={{ py: 0 }}
                        action={
                            canChange ? (
                                <Button
                                    color="inherit"
                                    size="small"
                                    onClick={() => setVoiceOpen(true)}
                                >
                                    {t('Settings')}
                                </Button>
                            ) : undefined
                        }
                    >
                        {relay.error}
                    </Alert>
                ) : null}
            </Stack>
        );
    }

    /** The conversation with Mio, in his speech bubble */
    function renderTalk(): React.JSX.Element {
        const status = talk.phase === 'thinking' ? t('Mio is thinking...') : '';
        return (
            <Stack spacing={1}>
                {talk.heard ? (
                    <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ overflowWrap: 'anywhere' }}
                    >
                        {t('You: %s', talk.heard)}
                    </Typography>
                ) : null}
                {status ? (
                    <Typography
                        variant="body1"
                        sx={{ fontStyle: 'italic' }}
                        aria-live="polite"
                    >
                        {status}
                    </Typography>
                ) : talk.answer ? (
                    <Typography
                        variant="body1"
                        sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                        aria-live="polite"
                    >
                        {talk.answer}
                    </Typography>
                ) : !talk.error ? (
                    <Typography
                        variant="body1"
                        sx={{ fontStyle: 'italic' }}
                    >
                        {t('Ask me about your system. Tap the microphone or type.')}
                    </Typography>
                ) : null}
                {talk.phase === 'thinking' ? <LinearProgress sx={{ borderRadius: 1 }} /> : null}
                {talk.error ? (
                    <Alert
                        severity="warning"
                        sx={{ py: 0 }}
                        action={
                            canChange ? (
                                <Button
                                    color="inherit"
                                    size="small"
                                    onClick={() => setVoiceOpen(true)}
                                >
                                    {t('Settings')}
                                </Button>
                            ) : undefined
                        }
                    >
                        {talk.error}
                    </Alert>
                ) : null}
                {talk.proposals.length ? (
                    <Paper
                        variant="outlined"
                        sx={{ p: 1, borderRadius: 2 }}
                    >
                        {talk.proposals.map(item => (
                            <Typography
                                key={item.id}
                                variant="body2"
                                sx={{ overflowWrap: 'anywhere' }}
                            >
                                {fixText(item, t)}
                            </Typography>
                        ))}
                        <Stack
                            direction="row"
                            spacing={1}
                            sx={{ mt: 1 }}
                        >
                            <Button
                                size="small"
                                variant="contained"
                                disableElevation
                                startIcon={<AutoFixHigh />}
                                onClick={() => talk.decide(true)}
                            >
                                {t('Yes, repair')}
                            </Button>
                            <Button
                                size="small"
                                color="inherit"
                                onClick={() => talk.decide(false)}
                            >
                                {t('No')}
                            </Button>
                        </Stack>
                    </Paper>
                ) : null}
                <Stack
                    direction="row"
                    spacing={0.5}
                    sx={{ alignItems: 'center' }}
                >
                    <TextField
                        size="small"
                        fullWidth
                        placeholder={t('Ask Mio...')}
                        value={question}
                        disabled={talk.phase === 'thinking'}
                        onChange={event => setQuestion(event.target.value)}
                        onKeyDown={event => {
                            if (event.key === 'Enter' && question.trim()) {
                                talk.ask(question);
                                setQuestion('');
                            }
                        }}
                        slotProps={{ htmlInput: { 'aria-label': t('Ask Mio...') } }}
                    />
                    <IconButton
                        aria-label={t('Send')}
                        disabled={!question.trim() || talk.phase === 'thinking'}
                        onClick={() => {
                            talk.ask(question);
                            setQuestion('');
                        }}
                    >
                        <Send />
                    </IconButton>
                    <IconButton
                        aria-label={t('How Mio talks')}
                        title={t('How Mio talks')}
                        onClick={() => setVoiceOpen(true)}
                    >
                        <SettingsVoice />
                    </IconButton>
                    <IconButton
                        aria-label={t('End the conversation')}
                        title={t('End the conversation')}
                        onClick={() => {
                            talk.close();
                            setQuestion('');
                        }}
                    >
                        <Close />
                    </IconButton>
                </Stack>
            </Stack>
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
                            <Box sx={{ position: 'relative', width: mio ? 150 : 112, flexShrink: 0 }}>
                                {mio ? (
                                    <ButtonBase
                                        aria-label={t('Pet Mio')}
                                        title={t('Pet Mio')}
                                        sx={{ width: 150, borderRadius: '50%', position: 'relative' }}
                                        onClick={pat}
                                    >
                                        <Figure
                                            key={pats}
                                            pose={pose}
                                        />
                                        {pats ? (
                                            // not the key of the figure: with the same key, React kept the happy Mio next to the new one
                                            <span key={`hearts-${pats}`}>
                                                {[0, 1, 2].map(n => (
                                                    <svg
                                                        key={n}
                                                        className="mio-heart"
                                                        viewBox="0 0 40 36"
                                                        aria-hidden="true"
                                                    >
                                                        <path
                                                            fill="#f05069"
                                                            d="M20 34L5 20C-4 10 8-4 20 8 32-4 44 10 35 20z"
                                                        />
                                                    </svg>
                                                ))}
                                            </span>
                                        ) : null}
                                    </ButtonBase>
                                ) : (
                                    <HelpFigure size={104} />
                                )}
                                <Tooltip title={t('Talk to Mio')}>
                                    <IconButton
                                        aria-label={t('Talk to Mio')}
                                        color="primary"
                                        onClick={startVoice}
                                        disabled={relay.state === 'opening'}
                                        className={relay.state === 'open' ? 'mio-mic-on' : undefined}
                                        sx={{
                                            position: 'absolute',
                                            right: 0,
                                            bottom: 4,
                                            bgcolor: 'background.paper',
                                            boxShadow: 2,
                                            '&:hover': { bgcolor: 'background.paper' },
                                        }}
                                    >
                                        <Mic />
                                    </IconButton>
                                </Tooltip>
                            </Box>
                            <Paper
                                ref={bubble}
                                variant="outlined"
                                role="status"
                                className="mio-run"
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
                                {talk.open ? (
                                    renderTalk()
                                ) : offer || relay.state !== 'closed' || relay.error ? (
                                    renderVoiceOffer()
                                ) : (
                                    <>
                                        <Stack
                                            direction="row"
                                            spacing={1}
                                            sx={{ alignItems: 'flex-start' }}
                                        >
                                            <Typography
                                                variant="body1"
                                                sx={{ fontStyle: 'italic', flex: 1 }}
                                            >
                                                {loading
                                                    ? t('Mio is sniffing around your system...')
                                                    : mio
                                                      ? quip(top ? top.lens : null, t)
                                                      : top
                                                        ? t('What needs attention first:')
                                                        : t('No errors and no warnings')}
                                            </Typography>
                                            <Tooltip title={t('Write to Mio')}>
                                                <IconButton
                                                    size="small"
                                                    aria-label={t('Write to Mio')}
                                                    onClick={talk.write}
                                                    sx={{ mt: -0.5, mr: -0.5 }}
                                                >
                                                    <ChatBubbleOutlined fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                        </Stack>
                                        {summary.text || summary.busy ? (
                                            <Stack
                                                direction="row"
                                                spacing={1}
                                                sx={{ mt: 1.5, alignItems: 'flex-start' }}
                                                aria-live="polite"
                                            >
                                                <AutoAwesome
                                                    fontSize="small"
                                                    color="primary"
                                                    titleAccess={t('Summary by the AI')}
                                                    sx={{ mt: 0.25, flexShrink: 0 }}
                                                />
                                                <Typography
                                                    variant="body2"
                                                    color={summary.text ? 'text.primary' : 'text.secondary'}
                                                    sx={{
                                                        overflowWrap: 'anywhere',
                                                        whiteSpace: 'pre-wrap',
                                                        fontStyle: summary.text ? undefined : 'italic',
                                                    }}
                                                >
                                                    {summary.text || t('Mio sums it up...')}
                                                </Typography>
                                            </Stack>
                                        ) : null}
                                        {top && !loading ? (
                                            <>
                                                <Stack
                                                    direction="row"
                                                    spacing={1.5}
                                                    sx={{ mt: 1.5, alignItems: 'center' }}
                                                >
                                                    <Picture
                                                        check={top.check}
                                                        severity={top.severity}
                                                        size={36}
                                                        icon={top.icon}
                                                        t={t}
                                                    />
                                                    <Typography
                                                        variant="body2"
                                                        sx={{
                                                            fontWeight: 600,
                                                            overflowWrap: 'anywhere',
                                                            flex: 1,
                                                            minWidth: 0,
                                                        }}
                                                    >
                                                        {top.message}
                                                    </Typography>
                                                    {renderGain(top.check)}
                                                </Stack>
                                                {renderWake(top, false) ? (
                                                    <Box sx={{ mt: 1 }}>{renderWake(top, false)}</Box>
                                                ) : null}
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
                                    </>
                                )}
                            </Paper>
                        </Stack>
                        <Stack
                            spacing={1}
                            sx={{ alignItems: 'center', minWidth: 220 }}
                        >
                            <ScoreRing
                                value={total}
                                loading={loading}
                                color={scoreColor(total)}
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
                            </ScoreRing>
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
                        {audit?.batteries?.length ? (
                            <Button
                                variant="outlined"
                                color="inherit"
                                startIcon={<BatteryChargingFull />}
                                onClick={() => setBatteriesOpen(true)}
                            >
                                {t('Batteries')}
                            </Button>
                        ) : null}
                        {canChange ? (
                            <Button
                                variant="outlined"
                                color="inherit"
                                startIcon={<CleaningServicesOutlined />}
                                onClick={() => setDiskHost('')}
                            >
                                {t('Free up disk space')}
                            </Button>
                        ) : null}
                        <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={view}
                            onChange={(_e, value: 'list' | 'house' | null) => value && changeView(value)}
                            aria-label={t('View')}
                        >
                            <ToggleButton
                                value="list"
                                aria-label={t('List')}
                                sx={{ gap: 0.5, px: 1.25 }}
                            >
                                <ViewListOutlined fontSize="small" />
                                {t('List')}
                            </ToggleButton>
                            <ToggleButton
                                value="house"
                                aria-label={t('House')}
                                sx={{ gap: 0.5, px: 1.25 }}
                            >
                                <HomeOutlined fontSize="small" />
                                {t('House')}
                            </ToggleButton>
                        </ToggleButtonGroup>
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

                {view === 'house' ? (
                    <HouseView
                        socket={socket}
                        lang={lang}
                        t={t}
                        items={active}
                        figure={mio}
                        checkedAt={audit?.checkedAt}
                    />
                ) : (
                    <>
                        <Box
                            sx={{
                                display: 'grid',
                                gap: 1.5,
                                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' },
                            }}
                        >
                            {LENSES.map(name => {
                                const value = lenses?.[name] ?? 100;
                                const count = active.filter(item => item.lens === name).length;
                                const selected = lens === name;
                                return (
                                    <Paper
                                        key={name}
                                        variant="outlined"
                                        className="mio-live"
                                        sx={{
                                            borderRadius: 3,
                                            borderColor: selected ? 'primary.main' : undefined,
                                            borderWidth: selected ? 2 : 1,
                                        }}
                                    >
                                        <ButtonBase
                                            aria-pressed={selected}
                                            onClick={() => setLens(selected ? null : name)}
                                            sx={{
                                                width: '100%',
                                                p: 1.25,
                                                display: 'flex',
                                                gap: 1.25,
                                                alignItems: 'center',
                                                textAlign: 'left',
                                                borderRadius: 3,
                                            }}
                                        >
                                            <Box
                                                sx={{
                                                    width: 46,
                                                    height: 46,
                                                    borderRadius: '50%',
                                                    bgcolor: LENS_BACKGROUND,
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    flexShrink: 0,
                                                }}
                                            >
                                                <LensIcon
                                                    lens={name}
                                                    size={34}
                                                />
                                            </Box>
                                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                                <Stack
                                                    direction="row"
                                                    sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}
                                                >
                                                    <Typography
                                                        variant="body2"
                                                        noWrap
                                                    >
                                                        {t(LENS_TITLES[name])}
                                                    </Typography>
                                                    <Typography sx={{ fontWeight: 700 }}>
                                                        {loading ? '…' : `${value}%`}
                                                    </Typography>
                                                </Stack>
                                                <LinearProgress
                                                    variant={loading ? 'indeterminate' : 'determinate'}
                                                    value={value}
                                                    color={scoreColor(value)}
                                                    sx={{ my: 0.75, height: 6, borderRadius: 3 }}
                                                />
                                                <Typography
                                                    variant="caption"
                                                    color="text.secondary"
                                                >
                                                    {count ? `${t('Findings')}: ${count}` : t('All good')}
                                                </Typography>
                                            </Box>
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
                                <Paper
                                    variant="outlined"
                                    className="mio-run"
                                    sx={{
                                        p: 2,
                                        borderRadius: 3,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: 2,
                                    }}
                                >
                                    {figure === 'iobi' ? (
                                        <Box sx={{ width: 104, flexShrink: 0 }}>
                                            <Figure pose="sleeping" />
                                        </Box>
                                    ) : mio ? (
                                        <Yarn size={72} />
                                    ) : (
                                        <CheckCircleOutlined
                                            color="success"
                                            sx={{ fontSize: 56 }}
                                        />
                                    )}
                                    <Box>
                                        <Typography
                                            color="success.main"
                                            sx={{ fontWeight: 600 }}
                                        >
                                            {t('No errors and no warnings')}
                                        </Typography>
                                        <Typography
                                            variant="body2"
                                            color="text.secondary"
                                            sx={{ fontStyle: 'italic' }}
                                        >
                                            {mio ? t('Nothing to chase. Mio plays with his ball of yarn.') : ''}
                                        </Typography>
                                    </Box>
                                </Paper>
                            ) : null}
                            {renderList(shown)}
                            {diagnostics.length ? (
                                <>
                                    <Button
                                        color="inherit"
                                        sx={{ alignSelf: 'flex-start' }}
                                        endIcon={showDiagnostics ? <ExpandLess /> : <ExpandMore />}
                                        onClick={() => setShowDiagnostics(!showDiagnostics)}
                                    >
                                        {t('Adapter diagnostics: %s', String(diagnostics.length))}
                                    </Button>
                                    <Collapse in={showDiagnostics}>
                                        <Stack spacing={1.5}>
                                            <Typography
                                                variant="body2"
                                                color="text.secondary"
                                            >
                                                {t(
                                                    'The adapter maintains these objects and states: usually you do not need to do anything. Please check whether the adapter already has an issue about it, report it there if not, and wait for an update.',
                                                )}{' '}
                                                {t('They do not count in the score.')}
                                            </Typography>
                                            {renderList(diagnostics)}
                                        </Stack>
                                    </Collapse>
                                </>
                            ) : null}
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
                    </>
                )}
            </Stack>
            {calling
                ? createPortal(
                      <VoiceCall
                          backend={mioBackend}
                          lang={speechLang(lang)}
                          mode={listenMode}
                          texts={voiceTextsOfUser}
                          onClose={() => setCalling(false)}
                      />,
                      document.body,
                  )
                : null}
            {voiceOpen && details ? (
                <VoiceDialog
                    socket={socket}
                    voice={details.settings.voice}
                    canChange={canChange}
                    onChange={change}
                    onClose={() => setVoiceOpen(false)}
                    t={t}
                />
            ) : null}
            {checksOpen && details ? (
                <ChecksDialog
                    socket={socket}
                    lang={lang}
                    settings={details.settings}
                    canChange={canChange}
                    onChange={change}
                    adapters={audit?.adapters}
                    adapterChecks={adapterChecks}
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
            {batteriesOpen && audit?.batteries ? (
                <BatteriesDialog
                    batteries={audit.batteries}
                    names={audit.names}
                    limits={details?.settings.battery}
                    canChange={canChange}
                    onChange={change}
                    onClose={() => setBatteriesOpen(false)}
                    t={t}
                    lang={lang}
                />
            ) : null}
            {diskHost !== null ? (
                <DiskDialog
                    socket={socket}
                    host={diskHost || undefined}
                    t={t}
                    lang={lang}
                    plain={!mio}
                    onClose={() => setDiskHost(null)}
                />
            ) : null}
            {shownState ? (
                <StateDialog
                    socket={socket}
                    id={shownState.id}
                    t={t}
                    lang={lang}
                    reason={shownState.reason}
                    onOpenPlace={reason => {
                        setShownState(null);
                        openItem(reason);
                    }}
                    onClose={() => setShownState(null)}
                />
            ) : null}
            {diagnosticItem ? (
                <IssueTextDialog
                    socket={socket}
                    item={diagnosticItem}
                    t={t}
                    onClose={() => setDiagnosticItem(null)}
                />
            ) : null}
            {aliasId ? (
                <AliasDialog
                    socket={socket}
                    id={aliasId}
                    lang={lang}
                    t={t}
                    onClose={changed => {
                        setAliasId('');
                        if (changed) {
                            refresh();
                        }
                    }}
                />
            ) : null}
            {fixing.length ? (
                <FixDialog
                    socket={socket}
                    items={fixing}
                    t={t}
                    plain={!mio}
                    onClose={(fixed, errors) => {
                        setFixing([]);
                        if (fixed || errors.length) {
                            setResult({ fixed, errors });
                            pat();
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
            <Snackbar
                open={!!note && !result}
                autoHideDuration={note?.error ? null : 5000}
                // the click that brings the next note would close it at once
                onClose={(_event, reason) => reason !== 'clickaway' && setNote(null)}
            >
                <Alert
                    severity={note?.error ? 'error' : 'info'}
                    onClose={() => setNote(null)}
                    sx={{ maxWidth: 520 }}
                >
                    {note?.text}
                </Alert>
            </Snackbar>
        </Box>
    );
}

/** The health page, whose pictures have the paws of Mio only while he is there */
export default function HealthPage(props: Props): React.JSX.Element {
    const [figure] = useHealthFigure();
    return (
        <FigureContext.Provider value={figure}>
            <HealthPageContent {...props} />
        </FigureContext.Provider>
    );
}
