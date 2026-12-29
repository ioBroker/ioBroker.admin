import React, { type JSX } from 'react';
import { Box, Typography } from '@mui/material';
import {
    CheckCircle as OkIcon,
    ErrorOutlined as ErrorIcon,
    Extension as AdapterIcon,
    FileCopy as CopyIcon,
    SwapHoriz as MasterIcon,
} from '@mui/icons-material';

import type { Translate } from '@iobroker/gui-components';

import { AREA_NAMES, describeEvent, type PairEvent, type Text } from '@/helpers/redundancyDetails';

const styles: Record<string, any> = {
    event: {
        display: 'grid',
        gridTemplateColumns: '24px auto 1fr',
        columnGap: 1.5,
        alignItems: 'start',
        py: 0.75,
        borderBottom: 1,
        borderColor: 'divider',
    },
    time: {
        whiteSpace: 'nowrap',
        fontVariantNumeric: 'tabular-nums',
    },
};

interface PairEventsProps {
    /** The last one is the first one */
    events: PairEvent[];
    /** Language of the user, for the time */
    lang: ioBroker.Languages;
    t: Translate;
}

/** What has happened to the pair */
export default function PairEvents({ events, lang, t }: PairEventsProps): JSX.Element {
    const areas = Object.values(AREA_NAMES);
    const translate = ([text, ...args]: Text): string =>
        t(text, ...args.map(arg => (areas.includes(String(arg)) ? t(String(arg)) : arg)));
    const renderIcon = ({ type, ok }: PairEvent): JSX.Element => {
        if (type === 'master') {
            return <MasterIcon color="primary" />;
        }
        if (type === 'copied') {
            return <CopyIcon color="info" />;
        }
        if (type === 'adapter') {
            return <AdapterIcon color="info" />;
        }
        return ok ? <OkIcon color="success" /> : <ErrorIcon color="error" />;
    };
    if (!events.length) {
        return <Typography color="textSecondary">{t('Nothing has happened yet')}</Typography>;
    }
    return (
        <Box>
            {events.map((event, i) => {
                const [text, reason] = describeEvent(event);
                return (
                    <Box
                        key={`${event.ts}/${i}`}
                        sx={styles.event}
                    >
                        {renderIcon(event)}
                        <Typography
                            variant="body2"
                            color="textSecondary"
                            sx={styles.time}
                        >
                            {new Date(event.ts).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'medium' })}
                        </Typography>
                        <Typography
                            variant="body2"
                            sx={{ overflowWrap: 'anywhere' }}
                        >
                            {translate(text)}
                            {reason ? `: ${translate(reason)}` : ''}
                        </Typography>
                    </Box>
                );
            })}
        </Box>
    );
}
