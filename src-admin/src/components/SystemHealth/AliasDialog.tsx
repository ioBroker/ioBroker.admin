import React, { useEffect, useState } from 'react';
import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    LinearProgress,
    Stack,
    TextField,
    useTheme,
} from '@mui/material';
import { DialogSelectID, type AdminConnection, type IobTheme } from '@iobroker/gui-components';
import { currentTargets, readAlias, repairAlias, targetIds, type AliasTargets } from './aliasRepair';
import type { Translate } from './messages';

interface Props {
    socket: AdminConnection;
    id: string;
    lang: ioBroker.Languages;
    t: Translate;
    onClose: (changed: boolean) => void;
}

/** The user explicitly picks replacement IDs. To delete an alias, there is the object browser */
export default function AliasDialog({ socket, id, lang, t, onClose }: Props): React.JSX.Element {
    const theme = useTheme<IobTheme>();
    const [alias, setAlias] = useState<ioBroker.StateObject | null>(null);
    const [targets, setTargets] = useState<AliasTargets>('');
    const [picker, setPicker] = useState<'single' | 'read' | 'write' | null>(null);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState('');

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
                    {alias ? (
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
                </Stack>
            </DialogContent>
            <DialogActions>
                {alias ? (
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
