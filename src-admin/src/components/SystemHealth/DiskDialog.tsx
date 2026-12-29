/**
 * Free up disk space: what can go on a host, by kind. Admin deletes on its own host what the user chose; what needs
 * root, and everything on another host, Mio offers as commands for the shell.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    Checkbox,
    Chip,
    Collapse,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    LinearProgress,
    MenuItem,
    Select,
    Stack,
    Typography,
} from '@mui/material';
import { ExpandLess, ExpandMore, LockOutlined, Terminal } from '@mui/icons-material';
import { IconCopy, Utils, type AdminConnection } from '@iobroker/gui-components';
import {
    CATEGORY_TITLES,
    categoryText,
    cleanDisk,
    possibleSize,
    proposedSelection,
    scanDisk,
    selectedSize,
    shellScript,
    type CleanupCategory,
    type CleanupKey,
    type DiskReport,
    type Selection,
} from './disk';
import type { Translate } from './messages';
import Figure from './Figure';
import { HelpFigure } from './plain';
import { HostIcon } from '@/components/EntityIcon';

interface Props {
    socket: AdminConnection;
    /** The host to look at first; without, that of the admin adapter */
    host?: string;
    t: Translate;
    lang: ioBroker.Languages;
    /** Without Mio: a help symbol in his place */
    plain?: boolean;
    onClose: () => void;
}

const formatBytes = (bytes: number): string => Utils.formatBytes(bytes);

/** Commands for the shell with a button to copy them */
function Code({ lines, t }: { lines: string[]; t: Translate }): React.JSX.Element {
    const text = lines.join('\n');
    return (
        <Box
            sx={{
                position: 'relative',
                mt: 0.5,
                p: 1,
                pr: 5,
                borderRadius: 1,
                bgcolor: 'action.hover',
                fontFamily: 'monospace',
                fontSize: 12,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
            }}
        >
            {text}
            <IconButton
                size="small"
                sx={{ position: 'absolute', top: 2, right: 2 }}
                title={t('Copy to clipboard')}
                aria-label={t('Copy to clipboard')}
                onClick={() => Utils.copyToClipboard(text)}
            >
                <IconCopy fontSize="small" />
            </IconButton>
        </Box>
    );
}

export default function DiskDialog({ socket, host, t, lang, plain, onClose }: Props): React.JSX.Element {
    const [hosts, setHosts] = useState<string[]>([]);
    const [wanted, setWanted] = useState(host || '');
    const [report, setReport] = useState<DiskReport | null>(null);
    const [error, setError] = useState('');
    const [selection, setSelection] = useState<Selection>({});
    const [open, setOpen] = useState<CleanupKey[]>([]);
    const [showShell, setShowShell] = useState(false);
    const [confirm, setConfirm] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [result, setResult] = useState<{ freed: number; deleted: number; errors: string[] } | null>(null);
    const loading = !report && !error;

    useEffect(() => {
        socket
            .getCompactHosts()
            .then(list => setHosts(list.map(item => item._id.replace(/^system\.host\./, '')).sort()))
            .catch(() => setHosts([]));
    }, [socket]);

    const scan = useCallback(
        (name: string): void => {
            setReport(null);
            setError('');
            setConfirm(false);
            scanDisk(socket, name || undefined)
                .then(answer => {
                    setReport(answer);
                    setWanted(answer.host);
                    setSelection(proposedSelection(answer));
                })
                .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
        },
        [socket],
    );

    useEffect(() => scan(host || ''), [scan, host]);

    async function clean(): Promise<void> {
        if (!report) {
            return;
        }
        setDeleting(true);
        setConfirm(false);
        try {
            const answer = await cleanDisk(socket, report.host, selection);
            setResult({ freed: answer.freed, deleted: answer.deleted, errors: answer.errors });
            setReport(answer.report);
            setSelection(proposedSelection(answer.report));
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setDeleting(false);
        }
    }

    const chosen = report ? selectedSize(report, selection) : 0;
    const possible = report ? possibleSize(report) : 0;

    function setChosen(key: CleanupKey, ids: string[]): void {
        setSelection({ ...selection, [key]: ids });
        setResult(null);
    }

    function renderItems(category: CleanupCategory): React.JSX.Element | null {
        const items = category.items || [];
        if (!category.canDelete || items.length < 2) {
            return null;
        }
        const ids = new Set(selection[category.key] || []);
        const isOpen = open.includes(category.key);
        return (
            <>
                <Button
                    size="small"
                    color="inherit"
                    sx={{ textTransform: 'none', ml: -0.5 }}
                    endIcon={isOpen ? <ExpandLess /> : <ExpandMore />}
                    onClick={() => setOpen(isOpen ? open.filter(key => key !== category.key) : [...open, category.key])}
                >
                    {t('%s entries', String(items.length + (category.more || 0)))}
                </Button>
                <Collapse in={isOpen}>
                    <Box sx={{ maxHeight: 260, overflow: 'auto' }}>
                        {items.map(item => (
                            <Box
                                key={item.id}
                                sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 12 }}
                            >
                                <Checkbox
                                    size="small"
                                    sx={{ p: 0.5 }}
                                    disabled={deleting}
                                    checked={ids.has(item.id)}
                                    slotProps={{ input: { 'aria-label': item.name } }}
                                    onChange={(_, checked) =>
                                        setChosen(
                                            category.key,
                                            checked ? [...ids, item.id] : [...ids].filter(id => id !== item.id),
                                        )
                                    }
                                />
                                <Box
                                    sx={{
                                        flex: 1,
                                        minWidth: 0,
                                        fontFamily: 'monospace',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                    }}
                                    title={item.id}
                                >
                                    {item.name}
                                </Box>
                                {item.keep ? (
                                    <Chip
                                        size="small"
                                        label={t('newest')}
                                        sx={{ height: 18, fontSize: 11 }}
                                    />
                                ) : null}
                                <Box sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                                    {new Date(item.mtime).toLocaleDateString(lang)}
                                </Box>
                                <Box sx={{ width: 70, textAlign: 'right', whiteSpace: 'nowrap' }}>
                                    {formatBytes(item.size)}
                                </Box>
                            </Box>
                        ))}
                        {category.more ? (
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ pl: 4 }}
                            >
                                {t('and %s more', String(category.more))}
                            </Typography>
                        ) : null}
                    </Box>
                </Collapse>
            </>
        );
    }

    function renderCategory(category: CleanupCategory): React.JSX.Element {
        const items = category.items || [];
        // an opt-in kind proposes nothing, but its checkbox still chooses all of it
        const proposed = items.filter(item => !item.keep).map(item => item.id);
        const ids = selection[category.key] || [];
        const all = !!proposed.length && proposed.every(id => ids.includes(id));
        const size =
            category.size === null
                ? ''
                : category.partial
                  ? t('at least %s', formatBytes(category.size))
                  : formatBytes(category.size);
        return (
            <Box
                key={category.key}
                data-category={category.key}
                sx={{ display: 'flex', gap: 1, py: 1, borderTop: 1, borderColor: 'divider' }}
            >
                <Box sx={{ width: 42, flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
                    {category.canDelete ? (
                        <Checkbox
                            sx={{ p: 0.75 }}
                            disabled={deleting || (!proposed.length && !ids.length)}
                            checked={all}
                            indeterminate={!all && !!ids.length}
                            slotProps={{ input: { 'aria-label': t(CATEGORY_TITLES[category.key]) } }}
                            onChange={(_, checked) => setChosen(category.key, checked ? proposed : [])}
                        />
                    ) : category.root ? (
                        <LockOutlined
                            color="action"
                            sx={{ mt: 0.75 }}
                            titleAccess={t('Needs root rights')}
                        />
                    ) : (
                        <Terminal
                            color="action"
                            sx={{ mt: 0.75 }}
                        />
                    )}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline' }}>
                        <Typography sx={{ fontWeight: 600, flex: 1 }}>{t(CATEGORY_TITLES[category.key])}</Typography>
                        <Typography sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{size}</Typography>
                    </Box>
                    <Typography
                        variant="body2"
                        color="text.secondary"
                    >
                        {categoryText(category, t)}
                    </Typography>
                    {category.paths.length ? (
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            component="div"
                            sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}
                        >
                            {category.paths.join(', ')}
                        </Typography>
                    ) : null}
                    {category.packages?.length ? (
                        <Typography
                            variant="caption"
                            component="div"
                            sx={{ overflowWrap: 'anywhere' }}
                        >
                            {t('Packages: %s', category.packages.join(', '))}
                        </Typography>
                    ) : null}
                    {category.otherDisk ? (
                        <Alert
                            severity="info"
                            sx={{ mt: 0.5, py: 0 }}
                        >
                            {t('This folder is on another drive: deleting there frees nothing on this one.')}
                        </Alert>
                    ) : null}
                    {category.root && report?.scanned && category.commands.length ? (
                        <>
                            <Typography
                                variant="caption"
                                component="div"
                                sx={{ mt: 0.5 }}
                            >
                                {t('Only root may delete this. Run in the shell:')}
                            </Typography>
                            <Code
                                lines={category.commands}
                                t={t}
                            />
                        </>
                    ) : null}
                    {renderItems(category)}
                </Box>
            </Box>
        );
    }

    function renderScanned(current: DiskReport): React.JSX.Element {
        return (
            <>
                {current.categories.length ? (
                    current.categories.map(renderCategory)
                ) : (
                    <Typography sx={{ py: 1 }}>{t('Nothing to clean up here.')}</Typography>
                )}
                {current.look.length ? (
                    <Box sx={{ borderTop: 1, borderColor: 'divider', pt: 1 }}>
                        <Button
                            size="small"
                            color="inherit"
                            startIcon={<Terminal />}
                            endIcon={showShell ? <ExpandLess /> : <ExpandMore />}
                            sx={{ textTransform: 'none' }}
                            onClick={() => setShowShell(!showShell)}
                        >
                            {t('Everything as commands for the shell')}
                        </Button>
                        <Collapse in={showShell}>{renderCommands(current)}</Collapse>
                    </Box>
                ) : null}
            </>
        );
    }

    function renderCommands(current: DiskReport): React.JSX.Element {
        const script = shellScript(current.categories, t);
        return (
            <>
                <Typography
                    variant="subtitle2"
                    sx={{ mt: 1 }}
                >
                    {t('Look first')}
                </Typography>
                <Code
                    lines={current.look}
                    t={t}
                />
                {script ? (
                    <>
                        <Typography
                            variant="subtitle2"
                            sx={{ mt: 1.5 }}
                        >
                            {t('Then clean up what you do not need')}
                        </Typography>
                        <Code
                            lines={[script]}
                            t={t}
                        />
                    </>
                ) : null}
            </>
        );
    }

    function renderRemote(current: DiskReport): React.JSX.Element {
        if (!current.look.length) {
            return (
                <Alert severity="info">
                    {t('Admin cannot look at the disk of this host and has no commands for it.')}
                </Alert>
            );
        }
        return (
            <>
                <Alert severity="info">
                    {t(
                        'Admin cannot look at the disk of host %s from here. Run these commands in a shell on %s.',
                        current.host,
                        current.host,
                    )}
                </Alert>
                {renderCommands(current)}
                <Typography
                    variant="caption"
                    color="text.secondary"
                    component="div"
                    sx={{ mt: 1 }}
                >
                    {t('The commands keep the newest backups and the log of today. Read them before you run them.')}
                </Typography>
            </>
        );
    }

    let summary = '';
    if (loading) {
        summary = t('Looking at the disk...');
    } else if (report?.scanned) {
        summary = possible
            ? t('%s can be freed on %s.', formatBytes(possible), report.host)
            : t('Nothing to clean up on %s.', report.host);
    } else if (report) {
        summary = report.host;
    }
    const disk = report?.disk;
    const deletable = report?.scanned && report.categories.some(category => category.canDelete);

    return (
        <Dialog
            open
            onClose={() => !deleting && onClose()}
            fullWidth
            maxWidth="md"
            aria-labelledby="mio-disk-title"
        >
            <DialogTitle id="mio-disk-title">
                <Stack
                    direction="row"
                    spacing={2}
                    sx={{ alignItems: 'center' }}
                >
                    {plain ? (
                        <HelpFigure size={48} />
                    ) : (
                        <Box sx={{ width: 64, flexShrink: 0 }}>
                            <Figure pose={loading || deleting ? 'walking' : result?.freed ? 'happy' : 'sitting'} />
                        </Box>
                    )}
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        {t('Free up disk space')}
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            {summary}
                        </Typography>
                    </Box>
                    {hosts.length > 1 ? (
                        <Select
                            size="small"
                            variant="standard"
                            value={hosts.includes(wanted) ? wanted : ''}
                            disabled={loading || deleting}
                            slotProps={{ input: { 'aria-label': t('Host') } }}
                            onChange={event => {
                                setResult(null);
                                scan(event.target.value);
                            }}
                        >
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
                        </Select>
                    ) : null}
                </Stack>
            </DialogTitle>
            <DialogContent dividers>
                {disk ? (
                    <Box sx={{ mb: 1.5 }}>
                        <LinearProgress
                            variant="determinate"
                            color={
                                disk.free / disk.size < 0.1
                                    ? 'error'
                                    : disk.free / disk.size < 0.2
                                      ? 'warning'
                                      : 'primary'
                            }
                            value={Math.min(100, Math.max(0, 100 - (disk.free / disk.size) * 100))}
                            sx={{ height: 8, borderRadius: 4 }}
                        />
                        <Typography
                            variant="caption"
                            color="text.secondary"
                        >
                            {t('%s of %s free', formatBytes(disk.free), formatBytes(disk.size))}
                        </Typography>
                    </Box>
                ) : null}
                {loading || deleting ? <LinearProgress sx={{ mb: 1 }} /> : null}
                {error ? (
                    <Alert
                        severity="error"
                        sx={{ mb: 1 }}
                    >
                        {error}
                    </Alert>
                ) : null}
                {result ? (
                    <Alert
                        severity={result.errors.length ? 'warning' : 'success'}
                        sx={{ mb: 1 }}
                        onClose={() => setResult(null)}
                    >
                        {t(
                            '%s freed: %s files and folders deleted.',
                            formatBytes(result.freed),
                            String(result.deleted),
                        )}
                        {result.errors.slice(0, 5).map(text => (
                            <div key={text}>{text}</div>
                        ))}
                    </Alert>
                ) : null}
                {report ? (report.scanned ? renderScanned(report) : renderRemote(report)) : null}
            </DialogContent>
            {/*
             * The question stands in place of the buttons, not at the end of the list: there it was below the visible
             * part of a long list, and the button above looked as if it did nothing.
             */}
            <DialogActions>
                {confirm ? (
                    <Alert
                        severity="warning"
                        sx={{ flex: 1, py: 0 }}
                        action={
                            <Stack
                                direction="row"
                                spacing={1}
                            >
                                <Button
                                    color="inherit"
                                    size="small"
                                    onClick={() => setConfirm(false)}
                                >
                                    {t('Cancel')}
                                </Button>
                                <Button
                                    color="warning"
                                    variant="contained"
                                    size="small"
                                    disableElevation
                                    autoFocus
                                    onClick={() => void clean()}
                                >
                                    {t('Yes, delete')}
                                </Button>
                            </Stack>
                        }
                    >
                        {t('Delete %s for good? This cannot be undone.', formatBytes(chosen))}
                    </Alert>
                ) : (
                    <>
                        <Button
                            color="inherit"
                            disabled={deleting}
                            onClick={onClose}
                        >
                            {t('Close')}
                        </Button>
                        {deletable ? (
                            <Button
                                variant="contained"
                                disableElevation
                                disabled={deleting || loading || !chosen}
                                onClick={() => setConfirm(true)}
                            >
                                {t('Delete %s', formatBytes(chosen))}
                            </Button>
                        ) : null}
                    </>
                )}
            </DialogActions>
        </Dialog>
    );
}
