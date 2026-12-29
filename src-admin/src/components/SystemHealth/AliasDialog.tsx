import React, { useEffect, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    Checkbox,
    FormControlLabel,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    LinearProgress,
    Stack,
    TextField,
    Typography,
    useTheme,
} from '@mui/material';
import { DialogSelectID, type AdminConnection, type IobTheme } from '@iobroker/gui-components';
import {
    aliasBackup,
    currentTargets,
    deleteAlias,
    readAlias,
    repairAlias,
    reviewAliasDeletion,
    targetIds,
    type AliasDeletionReview,
    type AliasTargets,
} from './aliasRepair';
import type { Translate } from './messages';

interface Props {
    socket: AdminConnection;
    id: string;
    lang: ioBroker.Languages;
    t: Translate;
    onClose: (changed: boolean) => void;
}

/** The user explicitly picks replacement IDs, or reviews references and backs up the alias before deleting it. */
export default function AliasDialog({ socket, id, lang, t, onClose }: Props): React.JSX.Element {
    const theme = useTheme<IobTheme>();
    const [alias, setAlias] = useState<ioBroker.StateObject | null>(null);
    const [targets, setTargets] = useState<AliasTargets>('');
    const [picker, setPicker] = useState<'single' | 'read' | 'write' | null>(null);
    const [review, setReview] = useState<AliasDeletionReview | null>(null);
    const [backedUp, setBackedUp] = useState(false);
    const [backupConfirmed, setBackupConfirmed] = useState(false);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState('');
    const [deleting, setDeleting] = useState(false);

    useEffect(() => {
        let cancelled = false;
        readAlias(socket, id, t)
            .then(object => {
                if (!cancelled) {
                    setAlias(object);
                    setTargets(currentTargets(object));
                }
            })
            .catch((e: unknown) => {
                if (!cancelled) {
                    setError(String(e));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setBusy(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [socket, id, t]);

    const run = async (action: () => Promise<void>): Promise<void> => {
        setBusy(true);
        setError('');
        try {
            await action();
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    };
    const field = (kind: 'single' | 'read' | 'write', label: string, value: string): React.JSX.Element => (
        <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}
        >
            <TextField
                fullWidth
                sx={{ minWidth: 0 }}
                size="small"
                label={label}
                value={value}
                onChange={event => {
                    const value = event.target.value;
                    setTargets(old => (typeof old === 'string' ? value : { ...old, [kind]: value }));
                }}
            />
            <Button
                disabled={busy}
                sx={{ whiteSpace: 'nowrap', flexShrink: 0, alignSelf: { xs: 'flex-end', sm: 'auto' } }}
                onClick={() => setPicker(kind)}
            >
                {t('Select ID')}
            </Button>
        </Stack>
    );
    const canSave =
        alias &&
        targetIds(alias, targets).every(Boolean) &&
        JSON.stringify(targets) !== JSON.stringify(currentTargets(alias));
    const canDelete = review && !review.references.length && !review.incomplete.length && backedUp && backupConfirmed;
    const download = (): void => {
        if (!alias) {
            return;
        }
        const url = URL.createObjectURL(new Blob([aliasBackup(alias)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `${alias._id}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setBackedUp(true);
        setBackupConfirmed(false);
    };

    return (
        <Dialog
            open
            fullWidth
            maxWidth="sm"
            onClose={() => !busy && onClose(false)}
            aria-labelledby="health-alias-title"
        >
            <DialogTitle id="health-alias-title">
                {t('Repair alias')}: {id}
            </DialogTitle>
            <DialogContent dividers>
                <Stack spacing={2}>
                    {busy ? <LinearProgress /> : null}
                    {error ? <Alert severity="error">{error}</Alert> : null}
                    {alias && !deleting ? (
                        <>
                            {typeof targets === 'string' ? (
                                field('single', t('Alias state'), targets)
                            ) : (
                                <>
                                    {field('read', t('Read'), targets.read)}
                                    {field('write', t('Write'), targets.write)}
                                </>
                            )}
                        </>
                    ) : null}
                    {deleting ? (
                        <>
                            <Alert severity="warning">
                                {t('Deleting removes only this alias. Unknown dynamic references may remain.')}
                            </Alert>
                            {review?.incomplete.length ? (
                                <Alert severity="error">{t('Not checked: %s', review.incomplete.join(', '))}</Alert>
                            ) : null}
                            {review?.references.length ? (
                                <Alert severity="error">
                                    {t('Cannot safely delete this alias.')} ({review.references.length})
                                    <Box
                                        component="ul"
                                        sx={{ overflowWrap: 'anywhere' }}
                                    >
                                        {review.references.slice(0, 20).map(reference => (
                                            <li key={reference}>{reference}</li>
                                        ))}
                                    </Box>
                                </Alert>
                            ) : null}
                            {review && !review.references.length && !review.incomplete.length ? (
                                <Alert severity="info">
                                    {t('No known references found. Download a backup before deleting.')}
                                </Alert>
                            ) : null}
                            {review ? (
                                <Button
                                    disabled={busy}
                                    variant="outlined"
                                    onClick={download}
                                >
                                    {t('Download backup')}
                                </Button>
                            ) : null}
                            {backedUp ? (
                                <>
                                    <Typography variant="caption">{t('Backup download started')}</Typography>
                                    <FormControlLabel
                                        control={
                                            <Checkbox
                                                checked={backupConfirmed}
                                                disabled={busy}
                                                onChange={event => setBackupConfirmed(event.target.checked)}
                                            />
                                        }
                                        label={t('I have saved the alias backup')}
                                    />
                                </>
                            ) : null}
                        </>
                    ) : null}
                </Stack>
            </DialogContent>
            <DialogActions>
                {!deleting && alias ? (
                    <>
                        <Button
                            color="error"
                            disabled={busy}
                            onClick={() => {
                                setDeleting(true);
                                void run(async () => setReview(await reviewAliasDeletion(socket, alias, lang)));
                            }}
                        >
                            {t('Delete alias')}
                        </Button>
                        <Button
                            variant="contained"
                            disabled={busy || !canSave}
                            onClick={() => {
                                void run(async () => {
                                    await repairAlias(socket, alias, targets, t);
                                    onClose(true);
                                });
                            }}
                        >
                            {t('Save')}
                        </Button>
                    </>
                ) : null}
                {deleting && alias ? (
                    <Button
                        color="error"
                        variant="contained"
                        disabled={busy || !canDelete}
                        onClick={() => {
                            void run(async () => {
                                await deleteAlias(socket, alias, review!, lang, t);
                                onClose(true);
                            });
                        }}
                    >
                        {t('Delete')}
                    </Button>
                ) : null}
                <Button
                    color="inherit"
                    disabled={busy}
                    onClick={() => onClose(false)}
                >
                    {t('Cancel')}
                </Button>
            </DialogActions>
            {picker ? (
                <DialogSelectID
                    dialogName="healthAliasTarget"
                    title={t('Select ID')}
                    socket={socket}
                    lang={lang}
                    theme={theme}
                    themeName={theme.name}
                    types={['state']}
                    selected={typeof targets === 'string' ? targets : picker === 'single' ? '' : targets[picker]}
                    onOk={selection => {
                        const value = Array.isArray(selection) ? selection[0] : selection;
                        if (value) {
                            setTargets(old => (typeof old === 'string' ? value : { ...old, [picker]: value }));
                        }
                        setPicker(null);
                    }}
                    onClose={() => setPicker(null)}
                />
            ) : null}
        </Dialog>
    );
}
