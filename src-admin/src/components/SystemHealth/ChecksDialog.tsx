import React from 'react';
import {
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    MenuItem,
    Switch,
    TextField,
    Typography,
} from '@mui/material';
import { LENSES } from './audit';
import { CHECKS, LENS_TITLES, type Translate } from './messages';
import { AUDIT_EVERY, auditEveryKey, catKey, strollKey, useStoredEvery, useStoredFlag, watchKey } from './storage';

/** The choices for the deep check in the background, by minutes */
const EVERY_TITLES: Record<number, string> = {
    0: 'Never',
    15: 'Every 15 minutes',
    30: 'Every 30 minutes',
    60: 'Every hour',
    180: 'Every 3 hours',
    360: 'Every 6 hours',
    1440: 'Once a day',
};

interface Props {
    user: string;
    /** The checks that are switched off */
    off: string[];
    onChange: (off: string[]) => void;
    onClose: () => void;
    t: Translate;
}

/** What Mio checks at all: whether it watches in the background, and a switch per kind of finding, by area */
export default function ChecksDialog({ user, off, onChange, onClose, t }: Props): React.JSX.Element {
    const [watch, setWatch] = useStoredFlag(watchKey(user));
    const [cat, setCat] = useStoredFlag(catKey(user));
    const [stroll, setStroll] = useStoredFlag(strollKey(user));
    const [every, setEvery] = useStoredEvery(auditEveryKey(user));
    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth="sm"
            fullWidth
            aria-labelledby="mio-checks-title"
        >
            <DialogTitle id="mio-checks-title">{t('What Mio checks')}</DialogTitle>
            <DialogContent dividers>
                <Typography
                    variant="subtitle2"
                    color="text.secondary"
                >
                    {t('While Admin is open')}
                </Typography>
                <Box>
                    <FormControlLabel
                        control={
                            <Switch
                                size="small"
                                checked={watch}
                                onChange={(_event, checked) => setWatch(checked)}
                            />
                        }
                        label={t('Monitor system health')}
                    />
                </Box>
                <TextField
                    select
                    variant="standard"
                    size="small"
                    disabled={!watch}
                    label={t('Deep check in the background')}
                    helperText={t('What it finds counts on the menu entry "Health".')}
                    value={every}
                    onChange={event => setEvery(Number(event.target.value))}
                    sx={{ ml: 1, my: 1, minWidth: 280 }}
                >
                    {AUDIT_EVERY.map(minutes => (
                        <MenuItem
                            key={minutes}
                            value={minutes}
                        >
                            {t(EVERY_TITLES[minutes])}
                        </MenuItem>
                    ))}
                </TextField>
                <Box>
                    <FormControlLabel
                        disabled={!watch}
                        control={
                            <Switch
                                size="small"
                                checked={watch && cat}
                                onChange={(_event, checked) => setCat(checked)}
                            />
                        }
                        label={t('Show the cat Mio on the overview when all is well')}
                    />
                </Box>
                <Box>
                    <FormControlLabel
                        disabled={!watch}
                        control={
                            <Switch
                                size="small"
                                checked={watch && stroll}
                                onChange={(_event, checked) => setStroll(checked)}
                            />
                        }
                        label={t('Mio walks across the screen now and then')}
                    />
                </Box>
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 2, mb: 1 }}
                >
                    {t('A check that is switched off is not done, and the pop-up does not report it either.')}
                </Typography>
                {LENSES.map(lens => (
                    <Box
                        key={lens}
                        sx={{ mt: 2 }}
                    >
                        <Typography
                            variant="subtitle2"
                            color="text.secondary"
                        >
                            {t(LENS_TITLES[lens])}
                        </Typography>
                        {CHECKS.filter(item => item.lens === lens).map(item => (
                            <Box key={item.check}>
                                <FormControlLabel
                                    control={
                                        <Switch
                                            size="small"
                                            checked={!off.includes(item.check)}
                                            onChange={(_event, checked) =>
                                                onChange(
                                                    checked
                                                        ? off.filter(check => check !== item.check)
                                                        : [...off, item.check],
                                                )
                                            }
                                        />
                                    }
                                    label={t(item.title)}
                                />
                            </Box>
                        ))}
                    </Box>
                ))}
            </DialogContent>
            <DialogActions>
                <Button
                    color="inherit"
                    disabled={!off.length}
                    onClick={() => onChange([])}
                >
                    {t('Check everything')}
                </Button>
                <Button
                    variant="contained"
                    onClick={onClose}
                >
                    {t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
