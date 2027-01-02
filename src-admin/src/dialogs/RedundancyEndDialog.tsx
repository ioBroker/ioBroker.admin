import React, { useEffect, useState, type JSX } from 'react';
import {
    Alert,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Typography,
} from '@mui/material';
import { Close as CloseIcon, LinkOff as EndIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import { getBoundInstances, type PairState } from '@/helpers/redundancy';
import { sendToHostAsync } from '@/helpers/osUpdates';

/** The host waits some seconds for the other one */
const END_ANSWER_TIMEOUT_MS = 10_000;

interface RedundancyEndDialogProps {
    socket: AdminConnection;
    /** ID of the host, both hosts of the pair have the same */
    hostId: ioBroker.ObjectIDs.Host;
    /** Its name to show */
    hostName: string;
    /** The pair. Its states disappear when it has ended */
    pair: PairState;
    t: Translate;
    onClose: () => void;
}

/** Ends a redundant pair: the master goes on alone, and the other host does not start anymore */
export default function RedundancyEndDialog(props: RedundancyEndDialogProps): JSX.Element {
    const { socket, hostId, hostName, t, onClose } = props;
    const [pair] = useState(props.pair);
    const [boundInstances, setBoundInstances] = useState<string[]>([]);
    const [isBusy, setIsBusy] = useState(false);
    const [error, setError] = useState('');
    /** Whether the other host knows it, null as long as the pair has not ended */
    const [isPartnerInformed, setIsPartnerInformed] = useState<boolean | null>(null);

    useEffect(() => {
        let isMounted = true;
        socket
            .getAdapterInstances()
            .then(instances => {
                const own = instances.filter(({ common }) => common.host === hostName);
                if (isMounted) {
                    setBoundInstances(getBoundInstances(own, pair.slave));
                }
            })
            .catch((e: unknown) => isMounted && setError(e instanceof Error ? e.message : String(e)));
        return () => {
            isMounted = false;
        };
    }, [socket, hostName, pair.slave]);

    const end = async (): Promise<void> => {
        setIsBusy(true);
        setError('');
        try {
            const answer = await sendToHostAsync<{ isPartnerInformed?: boolean; error?: string } | null>(
                socket,
                hostId,
                'redundancyEnd',
                null,
                END_ANSWER_TIMEOUT_MS,
            );
            if (!answer || answer.error) {
                throw new Error(answer?.error ?? t('No answer'));
            }
            setIsPartnerInformed(!!answer.isPartnerInformed);
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setIsBusy(false);
        }
    };

    const renderQuestion = (): JSX.Element => (
        <>
            <Typography>
                {t(
                    'The host %s goes on alone with all instances. It keeps the address %s, so nothing changes for devices and apps.',
                    pair.master,
                    pair.sharedAddress,
                )}
            </Typography>
            <Typography sx={{ mt: 1 }}>
                {t(
                    'ioBroker does not start on %s anymore, so only one host controls the devices. It can join again later.',
                    pair.slave,
                )}
            </Typography>
            <Typography sx={{ mt: 1 }}>{t('ioBroker restarts for this, which takes about a minute.')}</Typography>
            {pair.partner ? null : (
                <Alert
                    severity="warning"
                    sx={{ mt: 1 }}
                >
                    {t('The other host %s does not answer. It gets to know it as soon as it is on again.', pair.slave)}
                </Alert>
            )}
            {boundInstances.length ? (
                <Alert
                    severity="info"
                    sx={{ mt: 1 }}
                >
                    {t(
                        'These instances only worked on the other host so far, now they start here: %s',
                        boundInstances.join(', '),
                    )}
                </Alert>
            ) : null}
        </>
    );

    const renderResult = (): JSX.Element => (
        <>
            <Alert severity="success">
                {t('The pair has ended. ioBroker restarts now, which takes about a minute.')}
            </Alert>
            <Alert
                severity={isPartnerInformed ? 'success' : 'warning'}
                sx={{ mt: 1 }}
            >
                {isPartnerInformed
                    ? t('The other host %s knows it and does not start anymore.', pair.slave)
                    : t('The other host %s does not answer. It gets to know it as soon as it is on again.', pair.slave)}
            </Alert>
        </>
    );

    const hasEnded = isPartnerInformed !== null;
    return (
        <Dialog
            open={!0}
            maxWidth="sm"
            fullWidth
            onClose={() => !isBusy && onClose()}
        >
            <DialogTitle>{hasEnded ? t('Redundant pair %s', hostName) : t('End the redundant pair?')}</DialogTitle>
            <DialogContent>
                {hasEnded ? renderResult() : renderQuestion()}
                {error ? (
                    <Alert
                        severity="error"
                        sx={{ mt: 1 }}
                    >
                        {error}
                    </Alert>
                ) : null}
            </DialogContent>
            <DialogActions>
                {hasEnded ? null : (
                    <Button
                        variant="contained"
                        color="error"
                        disabled={isBusy}
                        startIcon={isBusy ? <CircularProgress size={18} /> : <EndIcon />}
                        onClick={() => void end()}
                    >
                        {t('End the pair')}
                    </Button>
                )}
                <Button
                    variant="contained"
                    color="grey"
                    autoFocus
                    disabled={isBusy}
                    startIcon={<CloseIcon />}
                    onClick={onClose}
                >
                    {t(hasEnded ? 'Close' : 'Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
