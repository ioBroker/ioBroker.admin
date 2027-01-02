import React, { useEffect, useState, type JSX } from 'react';
import { Box, Button, Paper, Typography } from '@mui/material';
import { SyncAlt as PairIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import { sendToHostAsync } from '@/helpers/osUpdates';
import { FEATURE_REDUNDANCY, type PairSettings, type SetupInfo } from '@/helpers/redundancySetup';

/** How long admin waits until the host says whether it has belonged to a pair */
const ANSWER_TIMEOUT_MS = 10_000;

interface PairSetupSectionProps {
    socket: AdminConnection;
    /** ID of the host, e.g. `system.host.raspi` */
    hostId: string;
    t: Translate;
    /** Opens the dialog that sets up a pair */
    onOpen: () => void;
}

/**
 * Offers to set up a redundant pair, in the data of a host that works alone. Nothing if js-controller cannot do it, or
 * if there is a pair already
 */
export default function PairSetupSection({ socket, hostId, t, onOpen }: PairSetupSectionProps): JSX.Element | null {
    const [isSupported, setIsSupported] = useState(false);
    const [endedPair, setEndedPair] = useState<PairSettings | null>(null);

    useEffect(() => {
        let isMounted = true;
        const check = async (): Promise<void> => {
            const answer: unknown = await socket.checkFeatureSupportedByHost(hostId, FEATURE_REDUNDANCY);
            // an ordinary host next to a pair uses its databases, so it cannot belong to another one
            const masters = await socket.getForeignStates('system.host.*.redundancy.master');
            const isPairThere = Object.values(masters).some(state => state?.val);
            if (isMounted) {
                setIsSupported(answer === true && !isPairThere);
            }
            if (answer === true && !isPairThere) {
                const info = await sendToHostAsync<SetupInfo | null>(
                    socket,
                    hostId,
                    'redundancySetupInfo',
                    null,
                    ANSWER_TIMEOUT_MS,
                );
                if (isMounted) {
                    setEndedPair(info?.endedPair ?? null);
                }
            }
        };
        check().catch(() => {});
        return () => {
            isMounted = false;
        };
    }, [socket, hostId]);

    return isSupported ? (
        <Paper
            variant="outlined"
            sx={{ mx: 2, mb: 1.5, px: 2, py: 1, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}
            onClick={event => event.stopPropagation()}
        >
            <PairIcon color="disabled" />
            <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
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
                    {endedPair
                        ? t(
                              'The pair with %s has ended. This host works alone and keeps the address %s.',
                              endedPair.main.partner,
                              endedPair.sharedAddress.split('/')[0],
                          )
                        : t('This host works alone. A second one can take over within seconds if it fails.')}
                </Typography>
            </Box>
            <Button
                size="small"
                variant="outlined"
                onClick={onOpen}
            >
                {t('Set up')}
            </Button>
        </Paper>
    ) : null;
}
