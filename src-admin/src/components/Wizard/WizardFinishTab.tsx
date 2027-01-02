import React, { useEffect, useState, type JSX } from 'react';

import { Alert, Box, Button, LinearProgress, Paper, Typography } from '@mui/material';
import { Check as IconCheck } from '@mui/icons-material';

import { I18n, type AdminConnection } from '@iobroker/gui-components';

import WizardFinishImage from '@/assets/wizard-finish.jpg';
import LongLogo from '@/assets/longLogo.svg';
import { getOpenWebInstances } from '@/helpers/dashboard';
import { getInstallProgress, type InstallItem } from '@/helpers/installQueue';

interface WizardFinishTabProps {
    socket: AdminConnection;
    /** The adapters that the wizard installs */
    installs: InstallItem[];
    /** Admin asks for a login */
    auth: boolean;
    /** The search for devices comes after the wizard */
    discovery: boolean;
    /** Finish without the adapters that are not installed yet */
    onSkip: () => void;
    /** Show what the running installation writes. Not given if there is nothing to show */
    onShowLog?: () => void;
    onDone: () => void;
}

/** Last step: admin could restart now, so it waits until the selected adapters are installed */
export default function WizardFinishTab(props: WizardFinishTabProps): JSX.Element {
    const { socket, installs, auth, discovery, onSkip, onShowLog, onDone } = props;
    const { busy, current, total, running, failed, skipped } = getInstallProgress(installs);
    const [openWebs, setOpenWebs] = useState<string[]>([]);

    useEffect(() => {
        let closed = false;
        // who wants a login for admin may not expect that the dashboards have none
        if (auth && !busy) {
            getOpenWebInstances(socket)
                .then(instances => !closed && setOpenWebs(instances))
                .catch(e => console.warn(`Cannot read the web instances: ${e}`));
        }
        return () => {
            closed = true;
        };
    }, [socket, auth, busy]);

    // Free Image license: https://pixabay.com/illustrations/road-sky-mountains-clouds-black-908176/
    return (
        <Box
            sx={{
                position: 'relative',
                height: '100%',
                borderRadius: 2,
                overflow: 'auto',
                display: 'flex',
                backgroundImage: `url(${WizardFinishImage})`,
                backgroundRepeat: 'no-repeat',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
            }}
        >
            {/* The image is bright, so a light scrim and dark text are used here independently of the theme */}
            <Box
                sx={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0.8) 100%)',
                }}
            />
            <Box
                sx={{
                    position: 'relative',
                    m: 'auto',
                    p: { xs: 2, md: 4 },
                    maxWidth: 680,
                    textAlign: 'center',
                }}
            >
                <Typography
                    component="div"
                    sx={{
                        fontSize: { xs: 24, sm: 32, md: 40 },
                        fontWeight: 700,
                        color: '#265063',
                    }}
                >
                    {I18n.t('Have fun automating your home with')}
                </Typography>
                <Box
                    component="img"
                    src={LongLogo}
                    alt="ioBroker"
                    sx={{
                        width: { xs: 240, md: 380 },
                        maxWidth: '100%',
                        mt: 2,
                        // without the empty space above and below the logo in the file, so the button stays visible
                        height: { xs: 80, md: 120 },
                        objectFit: 'cover',
                    }}
                />
                {busy ? (
                    <Paper sx={{ mt: 3, p: 2, textAlign: 'left' }}>
                        <Typography aria-live="polite">
                            {I18n.t('Installing %s of %s: %s', current, total, running)}
                        </Typography>
                        <LinearProgress sx={{ my: 1.5 }} />
                        <Typography
                            variant="body2"
                            sx={{ color: 'text.secondary' }}
                        >
                            {I18n.t('wizard installation wait')}
                        </Typography>
                        <Box sx={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 1, mt: 1 }}>
                            {onShowLog ? <Button onClick={onShowLog}>{I18n.t('Show log')}</Button> : null}
                            <Button onClick={onSkip}>{I18n.t('Do not wait')}</Button>
                        </Box>
                    </Paper>
                ) : null}
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 2, textAlign: 'left' }}>
                    {failed.length ? (
                        <Alert
                            severity="error"
                            action={
                                // there is only the log of the last command
                                onShowLog && !busy && installs[installs.length - 1].status === 'error' ? (
                                    <Button
                                        color="inherit"
                                        size="small"
                                        sx={{ whiteSpace: 'nowrap' }}
                                        onClick={onShowLog}
                                    >
                                        {I18n.t('Show log')}
                                    </Button>
                                ) : null
                            }
                        >
                            {I18n.t('wizard installation failed', failed.join(', '))}
                        </Alert>
                    ) : null}
                    {skipped.length ? (
                        <Alert severity="warning">{I18n.t('wizard installation skipped', skipped.join(', '))}</Alert>
                    ) : null}
                    {!busy && openWebs.length ? (
                        <Alert severity="info">{I18n.t('wizard web without login', openWebs.join(', '))}</Alert>
                    ) : null}
                </Box>
                <Button
                    variant="contained"
                    color="primary"
                    size="large"
                    sx={{
                        mt: 2,
                        // the image behind it is bright in every theme
                        '&.Mui-disabled': { color: 'rgba(0, 0, 0, 0.45)', backgroundColor: 'rgba(0, 0, 0, 0.15)' },
                    }}
                    disabled={busy}
                    onClick={onDone}
                    startIcon={<IconCheck />}
                >
                    {I18n.t('Finish')}
                </Button>
                {discovery ? (
                    <Typography sx={{ mt: 1.5, color: '#265063' }}>{I18n.t('wizard next discovery')}</Typography>
                ) : null}
            </Box>
        </Box>
    );
}
