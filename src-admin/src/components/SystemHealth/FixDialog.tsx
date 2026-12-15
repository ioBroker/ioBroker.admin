import React, { useState } from 'react';
import {
    Alert,
    Box,
    Button,
    Checkbox,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    LinearProgress,
    Stack,
    Typography,
} from '@mui/material';
import type { AdminConnection } from '@iobroker/gui-components';
import Cat from './Cat';
import { applyFix } from './fixes';
import { fixText, type Item, type Translate } from './messages';

interface Props {
    socket: AdminConnection;
    /** The findings that Mio may repair; nothing is shown without */
    items: Item[];
    t: Translate;
    /** Called when the dialog closes, with the number of repairs done and the errors */
    onClose: (fixed: number, errors: string[]) => void;
}

/** Asks the user whether Mio may do the repairs, and does them */
export default function FixDialog({ socket, items, t, onClose }: Props): React.JSX.Element {
    const [selected, setSelected] = useState<string[]>(() => items.map(item => item.id));
    const [progress, setProgress] = useState(-1);
    const deletes = items.some(item => selected.includes(item.id) && item.fix?.type === 'delete');
    const chosen = items.filter(item => selected.includes(item.id));

    async function run(): Promise<void> {
        const errors: string[] = [];
        let fixed = 0;
        for (let i = 0; i < chosen.length; i++) {
            setProgress(i);
            try {
                await applyFix(socket, chosen[i].fix!);
                fixed++;
            } catch (error) {
                errors.push(`${fixText(chosen[i], t)}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        onClose(fixed, errors);
    }

    const running = progress >= 0;
    return (
        <Dialog
            open={!!items.length}
            onClose={() => !running && onClose(0, [])}
            fullWidth
            maxWidth="sm"
            aria-labelledby="mio-fix-title"
        >
            <DialogTitle id="mio-fix-title">
                <Stack
                    direction="row"
                    spacing={2}
                    sx={{ alignItems: 'center' }}
                >
                    <Box sx={{ width: 64, flexShrink: 0 }}>
                        <Cat pose={running ? 'walking' : 'sitting'} />
                    </Box>
                    <Box>
                        {t('May Mio do this?')}
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            {t('Mio changes the objects with your rights.')}
                        </Typography>
                    </Box>
                </Stack>
            </DialogTitle>
            <DialogContent dividers>
                <Stack spacing={0.5}>
                    {items.map(item => (
                        <FormControlLabel
                            key={item.id}
                            sx={{ alignItems: 'flex-start', m: 0, py: 0.5 }}
                            control={
                                <Checkbox
                                    sx={{ pt: 0.25 }}
                                    disabled={running}
                                    checked={selected.includes(item.id)}
                                    onChange={(_, checked) =>
                                        setSelected(
                                            checked ? [...selected, item.id] : selected.filter(id => id !== item.id),
                                        )
                                    }
                                />
                            }
                            label={
                                <Box sx={{ overflowWrap: 'anywhere' }}>
                                    <Typography
                                        variant="body2"
                                        sx={{ fontWeight: 600 }}
                                    >
                                        {fixText(item, t)}
                                    </Typography>
                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        {item.message}
                                    </Typography>
                                </Box>
                            }
                        />
                    ))}
                </Stack>
                {deletes ? (
                    <Alert
                        severity="warning"
                        sx={{ mt: 2 }}
                    >
                        {t('Deleted objects can only be restored from a backup.')}
                    </Alert>
                ) : null}
                {running ? (
                    <Box sx={{ mt: 2 }}>
                        <LinearProgress
                            variant="determinate"
                            value={(progress / chosen.length) * 100}
                        />
                    </Box>
                ) : null}
            </DialogContent>
            <DialogActions>
                <Button
                    color="inherit"
                    disabled={running}
                    onClick={() => onClose(0, [])}
                >
                    {t('Cancel')}
                </Button>
                <Button
                    variant="contained"
                    disableElevation
                    disabled={running || !chosen.length}
                    onClick={() => void run()}
                >
                    {t('Allow')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
