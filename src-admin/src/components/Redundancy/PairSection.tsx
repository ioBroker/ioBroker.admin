import React, { type JSX } from 'react';
import { Box, Button, LinearProgress, Paper, Typography } from '@mui/material';
import { SyncAlt as PairIcon } from '@mui/icons-material';

import type { Translate } from '@iobroker/gui-components';

import { getPairSummary, type PairState } from '@/helpers/redundancy';
import { AREA_NAMES, type AreaName } from '@/helpers/redundancyDetails';

const styles: Record<string, any> = {
    paper: {
        mx: 2,
        mb: 1.5,
        px: 2,
        py: 1,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 2,
        rowGap: 1,
        borderLeftWidth: 4,
        cursor: 'pointer',
        '&:hover': { backgroundColor: 'action.hover' },
    },
    text: {
        flex: '1 1 260px',
        minWidth: 0,
    },
    title: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        columnGap: 1.5,
    },
    progress: {
        mt: 0.5,
        height: 6,
        borderRadius: 3,
        maxWidth: 400,
    },
};

interface PairSectionProps {
    pair: PairState;
    t: Translate;
    /** Opens the dialog with everything about the pair */
    onOpen: () => void;
}

/** The redundant pair in the data of a host. It says how the pair is, and leads to the dialog */
export default function PairSection({ pair, t, onOpen }: PairSectionProps): JSX.Element {
    const { severity, text } = getPairSummary(pair);
    const { master, slave, copying, progress } = pair;
    return (
        <Paper
            variant="outlined"
            sx={{ ...styles.paper, borderLeftColor: `${severity}.main` }}
            onClick={event => {
                event.stopPropagation();
                onOpen();
            }}
        >
            <PairIcon color={severity} />
            <Box sx={styles.text}>
                <Box sx={styles.title}>
                    <Typography
                        variant="subtitle2"
                        sx={{ fontWeight: 'bold' }}
                    >
                        {t('Redundant pair')}
                    </Typography>
                    <Typography
                        variant="body2"
                        color="textSecondary"
                    >
                        {`${t('Master')} ${master} · ${t('Slave')} ${slave}`}
                    </Typography>
                </Box>
                <Typography
                    variant="body2"
                    sx={{ color: `${severity}.main` }}
                >
                    {t(text, slave)}
                </Typography>
                {copying ? (
                    <>
                        <Typography
                            variant="body2"
                            color="textSecondary"
                        >
                            {`${t('Is being copied')}: ${t(AREA_NAMES[copying as AreaName] ?? copying)}${progress === null ? '' : `, ${progress} %`}`}
                        </Typography>
                        <LinearProgress
                            color="info"
                            variant={progress === null ? 'indeterminate' : 'determinate'}
                            value={progress ?? undefined}
                            aria-label={t('Is being copied')}
                            sx={styles.progress}
                        />
                    </>
                ) : null}
            </Box>
            {/* the click also reaches the whole section, the button is for the keyboard and to be recognized */}
            <Button
                size="small"
                variant="outlined"
                startIcon={<PairIcon />}
            >
                {t('Show synchronization')}
            </Button>
        </Paper>
    );
}
