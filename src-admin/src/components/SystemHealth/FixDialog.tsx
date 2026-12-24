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
import Figure from './Figure';
import { HelpFigure } from './plain';
import { applyFix } from './fixes';
import { fixText, type Item, type Translate } from './messages';

/** How many IDs of a repair are listed before "Show all" */
const SHOWN_IDS = 10;

/** The IDs that a repair changes or deletes: the mode or the host of an instance stands in the text itself */
export function affectedIds(item: Item): string[] {
    const fix = item.fix;
    if (!fix || fix.type === 'extend' || fix.type === 'uninstall') {
        return [];
    }
    // of the states without an object, some may stay
    if (item.ids?.length && fix.type !== 'deleteStates') {
        return item.ids;
    }
    return fix.type === 'enumMembers' || fix.type === 'sceneMembers' ? fix.remove : fix.ids;
}

interface Props {
    socket: AdminConnection;
    /** The findings that Mio may repair; nothing is shown without */
    items: Item[];
    t: Translate;
    /** Without Mio: a help symbol in his place */
    plain?: boolean;
    /** Called when the dialog closes, with the number of repairs done and the errors */
    onClose: (fixed: number, errors: string[]) => void;
}

/** Asks the user whether Mio may do the repairs, and does them */
export default function FixDialog({ socket, items, t, plain, onClose }: Props): React.JSX.Element {
    // the states without an object of an existing instance may be its data: among other repairs, the user chooses them
    const [selected, setSelected] = useState<string[]>(() => {
        const mixed = items.some(item => item.check !== items[0].check);
        return items
            .filter(item => !mixed || item.fix?.type !== 'deleteStates' || !item.fix.before)
            .map(item => item.id);
    });
    const [progress, setProgress] = useState(-1);
    const [expanded, setExpanded] = useState<string[]>([]);
    const deletes = items.some(
        item => selected.includes(item.id) && (item.fix?.type === 'delete' || item.fix?.type === 'deleteStates'),
    );
    const uninstalls = items.some(item => selected.includes(item.id) && item.fix?.type === 'uninstall');
    const chosen = items.filter(item => selected.includes(item.id));

    async function run(): Promise<void> {
        const errors: string[] = [];
        let fixed = 0;
        for (let i = 0; i < chosen.length; i++) {
            setProgress(i);
            try {
                await applyFix(socket, chosen[i].fix!, t);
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
                    {plain ? (
                        <HelpFigure size={48} />
                    ) : (
                        <Box sx={{ width: 64, flexShrink: 0 }}>
                            <Figure pose={running ? 'walking' : 'sitting'} />
                        </Box>
                    )}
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
                    {items.map(item => {
                        const text = fixText(item, t);
                        // one ID that the text names already is not listed again
                        const ids = affectedIds(item).filter((id, _i, all) => all.length > 1 || !text.includes(id));
                        const open = expanded.includes(item.id);
                        return (
                            <Box key={item.id}>
                                <FormControlLabel
                                    sx={{ alignItems: 'flex-start', m: 0, py: 0.5 }}
                                    control={
                                        <Checkbox
                                            sx={{ pt: 0.25 }}
                                            disabled={running}
                                            checked={selected.includes(item.id)}
                                            onChange={(_, checked) =>
                                                setSelected(
                                                    checked
                                                        ? [...selected, item.id]
                                                        : selected.filter(id => id !== item.id),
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
                                                {text}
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
                                {ids.length ? (
                                    <Box sx={{ pl: 5.25 }}>
                                        <Box
                                            component="ul"
                                            sx={{
                                                m: 0,
                                                pl: 2,
                                                maxHeight: 220,
                                                overflow: 'auto',
                                                fontFamily: 'monospace',
                                                fontSize: 12,
                                                overflowWrap: 'anywhere',
                                            }}
                                        >
                                            {(open ? ids : ids.slice(0, SHOWN_IDS)).map(id => (
                                                <li key={id}>{id}</li>
                                            ))}
                                        </Box>
                                        {ids.length > SHOWN_IDS ? (
                                            <Button
                                                size="small"
                                                color="inherit"
                                                sx={{ textTransform: 'none' }}
                                                onClick={() =>
                                                    setExpanded(
                                                        open
                                                            ? expanded.filter(id => id !== item.id)
                                                            : [...expanded, item.id],
                                                    )
                                                }
                                            >
                                                {open ? t('Show less') : `${t('Show all')} (${ids.length})`}
                                            </Button>
                                        ) : null}
                                    </Box>
                                ) : null}
                            </Box>
                        );
                    })}
                </Stack>
                {deletes ? (
                    <Alert
                        severity="warning"
                        sx={{ mt: 2 }}
                    >
                        {t('Deleted objects can only be restored from a backup.')}
                    </Alert>
                ) : null}
                {uninstalls ? (
                    <Alert
                        severity="info"
                        sx={{ mt: 2 }}
                    >
                        {t('Uninstalled adapters can be installed again from the list of adapters.')}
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
