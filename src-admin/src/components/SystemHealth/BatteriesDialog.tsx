/**
 * All batteries with their level, when they will probably be almost empty, and what tells it. A battery without a
 * forecast is listed too, with the reason.
 */
import React from 'react';
import {
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Link,
    MenuItem,
    Stack,
    TextField,
    Typography,
} from '@mui/material';
import { basisText, forecastText, sortBatteries } from './batteries';
import { Battery } from './CheckIcon';
import { objectRoute, openLink, textOf, type Translate } from './messages';
import { DEFAULT_BATTERY, type BatteryLimits, type BatteryState, type SettingsChange } from './types';

const LEVELS = [5, 10, 15, 20, 25, 30, 40, 50];
const DAYS = [7, 14, 30, 60, 90];

interface Props {
    batteries: BatteryState[];
    names: Record<string, ioBroker.StringOrTranslated>;
    limits?: BatteryLimits;
    canChange: boolean;
    onChange: (change: SettingsChange) => void;
    onClose: () => void;
    t: Translate;
    lang: ioBroker.Languages;
}

export default function BatteriesDialog({
    batteries,
    names,
    limits = DEFAULT_BATTERY,
    canChange,
    onChange,
    onClose,
    t,
    lang,
}: Props): React.JSX.Element {
    /** The choices, with the value that was set otherwise */
    const choice = (key: keyof BatteryLimits, values: number[], label: string, unit: string): React.JSX.Element => (
        <TextField
            select
            size="small"
            variant="standard"
            disabled={!canChange}
            label={label}
            value={limits[key]}
            onChange={event => onChange({ battery: { [key]: Number(event.target.value) } })}
            sx={{ minWidth: 200 }}
        >
            {[...new Set([...values, limits[key]])]
                .sort((a, b) => a - b)
                .map(value => (
                    <MenuItem
                        key={value}
                        value={value}
                    >
                        {unit.replace('%s', String(value))}
                    </MenuItem>
                ))}
        </TextField>
    );

    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth="sm"
            fullWidth
            aria-labelledby="health-batteries-title"
        >
            <DialogTitle id="health-batteries-title">{t('Batteries')}</DialogTitle>
            <DialogContent dividers>
                <Typography
                    variant="body2"
                    color="text.secondary"
                >
                    {t(
                        'Admin keeps one level per day of every battery that reports percent. A forecast needs at least two weeks and a level that falls evenly.',
                    )}
                </Typography>
                <Stack
                    direction="row"
                    spacing={2}
                    useFlexGap
                    sx={{ my: 2, flexWrap: 'wrap' }}
                >
                    {choice('level', LEVELS, t('Almost empty below'), '%s %')}
                    {choice('days', DAYS, t('Report before'), t('%s days'))}
                </Stack>
                <Box
                    component="ul"
                    sx={{ listStyle: 'none', m: 0, p: 0 }}
                >
                    {sortBatteries(batteries).map(battery => (
                        <Box
                            component="li"
                            key={battery.id}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1.5,
                                py: 1,
                                borderTop: '1px solid',
                                borderColor: 'divider',
                            }}
                        >
                            <Box sx={{ width: 64, flexShrink: 0, textAlign: 'center', lineHeight: 1.2 }}>
                                <Battery
                                    level={battery.level}
                                    size={38}
                                />
                                <Typography
                                    variant="caption"
                                    component="div"
                                    sx={{ fontWeight: 700 }}
                                >
                                    {`${Math.round(battery.level)} %`}
                                </Typography>
                            </Box>
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                                <Link
                                    component="button"
                                    variant="body2"
                                    underline="hover"
                                    color="inherit"
                                    title={battery.id}
                                    onClick={() => {
                                        onClose();
                                        openLink(objectRoute(battery.id));
                                    }}
                                    sx={{ fontWeight: 600, textAlign: 'left', overflowWrap: 'anywhere' }}
                                >
                                    {textOf(names[battery.device], lang) || battery.device}
                                </Link>
                                <Typography
                                    variant="body2"
                                    color={
                                        battery.forecast.result === 'low'
                                            ? 'error.main'
                                            : battery.forecast.result === 'date'
                                              ? 'text.primary'
                                              : 'text.secondary'
                                    }
                                >
                                    {forecastText(battery, t, lang)}
                                </Typography>
                                <Typography
                                    variant="caption"
                                    component="div"
                                    color="text.secondary"
                                >
                                    {basisText(battery, t, lang)}
                                </Typography>
                            </Box>
                        </Box>
                    ))}
                </Box>
            </DialogContent>
            <DialogActions>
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
