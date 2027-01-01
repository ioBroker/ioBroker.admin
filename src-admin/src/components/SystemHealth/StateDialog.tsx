/**
 * What is in a state that has no object (#3866): the object browser does not show such a state. Only shown, not changed:
 * deleting is a repair with its own checks.
 */
import React, { useEffect, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    LinearProgress,
    Typography,
} from '@mui/material';
import { IconCopy, Utils, type AdminConnection } from '@iobroker/gui-components';
import { usedByText, type Translate } from './messages';
import type { UsageReason } from './types';

/** How many characters of a value are shown */
const SHOWN_CHARACTERS = 1000;

interface Props {
    socket: AdminConnection;
    /** The ID of the state */
    id: string;
    t: Translate;
    lang: ioBroker.Languages;
    /** Why the state is kept: the place that names it or its folder, if it is known (#3911) */
    reason?: UsageReason;
    /** Opens the place */
    onOpenPlace: (reason: UsageReason) => void;
    onClose: () => void;
}

function valueType(value: unknown): string {
    return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
}

/** The value as text, an object as JSON; a long one is cut off */
function valueText(value: unknown): string {
    // a text as it is, everything else as JSON: a number, true/false, null and objects
    const text = typeof value === 'string' ? value : JSON.stringify(value ?? null, null, 2);
    return text.length > SHOWN_CHARACTERS ? `${text.substring(0, SHOWN_CHARACTERS)}…` : text;
}

/** Reads the state when it opens, and shows it */
export default function StateDialog({ socket, id, t, lang, reason, onOpenPlace, onClose }: Props): React.JSX.Element {
    // undefined until it is read, null if it does not exist any more
    const [state, setState] = useState<ioBroker.State | null | undefined>(undefined);
    const [error, setError] = useState('');

    useEffect(() => {
        socket
            .getState(id)
            .then(value => setState(value || null))
            .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    }, [socket, id]);

    const time = (ts: number | undefined): string => (ts ? new Date(ts).toLocaleString(lang) : '-');

    function renderState(current: ioBroker.State): React.JSX.Element {
        const rows: [string, string][] = [
            [t('Value'), valueText(current.val)],
            [t('Type'), valueType(current.val)],
            [t('Acknowledged'), current.ack ? t('Yes') : t('No')],
            [t('Written by'), current.from || '-'],
            [t('Timestamp'), time(current.ts)],
            [t('Last changed'), time(current.lc)],
        ];
        return (
            <>
                <Box
                    component="dl"
                    sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 0.5, m: 0, mb: 2 }}
                >
                    {rows.map(([label, value]) => (
                        <React.Fragment key={label}>
                            <Typography
                                component="dt"
                                variant="body2"
                                color="text.secondary"
                            >
                                {label}
                            </Typography>
                            <Typography
                                component="dd"
                                variant="body2"
                                sx={{ m: 0, minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                            >
                                {value}
                            </Typography>
                        </React.Fragment>
                    ))}
                </Box>
                <Alert severity="info">{t('This state has no object, so the object browser does not show it.')}</Alert>
                {reason ? (
                    <Alert
                        severity="warning"
                        data-used-by
                        sx={{ mt: 1, overflowWrap: 'anywhere' }}
                        action={
                            reason.link ? (
                                <Button
                                    size="small"
                                    color="inherit"
                                    onClick={() => onOpenPlace(reason)}
                                >
                                    {t('Open')}
                                </Button>
                            ) : undefined
                        }
                    >
                        {usedByText(reason, id, t)}
                    </Alert>
                ) : null}
            </>
        );
    }

    return (
        <Dialog
            open
            onClose={onClose}
            fullWidth
            maxWidth="sm"
            aria-labelledby="mio-state-title"
        >
            <DialogTitle id="mio-state-title">
                <Typography
                    variant="caption"
                    color="text.secondary"
                    component="div"
                >
                    {t('State ID')}
                </Typography>
                <Box sx={{ fontFamily: 'monospace', fontSize: 16, overflowWrap: 'anywhere' }}>
                    {id}
                    <IconButton
                        size="small"
                        title={t('Copy to clipboard')}
                        aria-label={t('Copy to clipboard')}
                        onClick={() => Utils.copyToClipboard(id)}
                    >
                        <IconCopy fontSize="small" />
                    </IconButton>
                </Box>
            </DialogTitle>
            <DialogContent dividers>
                {error ? (
                    <Alert severity="error">
                        {t('Cannot read the state: %s', error === 'permissionError' ? t('permissionError') : error)}
                    </Alert>
                ) : state ? (
                    renderState(state)
                ) : state === null ? (
                    <Alert severity="warning">{t('This state does not exist any more.')}</Alert>
                ) : (
                    <LinearProgress />
                )}
            </DialogContent>
            <DialogActions>
                <Button
                    color="inherit"
                    onClick={onClose}
                >
                    {t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
