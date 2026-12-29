import React, { type JSX } from 'react';
import { Box, Chip, LinearProgress, Paper, Tooltip, Typography } from '@mui/material';
import {
    ArrowForward as ArrowIcon,
    CheckCircle as OkIcon,
    Dns as HostIcon,
    ErrorOutlined as ErrorIcon,
    Router as RouterIcon,
} from '@mui/icons-material';

import { Utils, type Translate } from '@iobroker/gui-components';

import type { PairState } from '@/helpers/redundancy';
import type { HostDetails, PairDetails } from '@/helpers/redundancyDetails';

/** From this share on the user should look at it */
const HIGH = 0.9;

const styles: Record<string, any> = {
    picture: {
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: '1fr minmax(210px, 0.7fr) 1fr' },
        alignItems: 'stretch',
        gap: 1,
        my: 2,
    },
    host: {
        p: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.5,
    },
    hostTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 1,
    },
    meters: {
        display: 'grid',
        gridTemplateColumns: 'auto 1fr auto',
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 0.5,
        mt: 1,
    },
    meter: {
        height: 6,
        borderRadius: 3,
    },
    connections: {
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 1.5,
        minWidth: 0,
    },
    connection: {
        borderBottomWidth: 2,
        borderBottomStyle: 'solid',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.5,
        pb: 0.25,
    },
    speed: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.5,
        minHeight: 24,
    },
};

interface PairPictureProps {
    pair: PairState;
    /** Null as long as js-controller has not said more */
    details: PairDetails | null;
    /** Bytes per second the master sends to the slave, null if it is not known */
    speed: number | null;
    /** How the slave is, already translated */
    slaveInfo: string;
    t: Translate;
}

/**
 * How long a host is running, in the largest unit
 *
 * @param seconds the time
 * @param t translates it
 */
function formatUptime(seconds: number, t: Translate): string {
    if (seconds >= 2 * 86_400) {
        return t('%s days', Math.floor(seconds / 86_400));
    }
    return seconds >= 2 * 3_600
        ? t('%s hours', Math.floor(seconds / 3_600))
        : t('%s minutes', Math.max(1, Math.floor(seconds / 60)));
}

/** The two hosts and what connects them */
export default function PairPicture({ pair, details, speed, slaveInfo, t }: PairPictureProps): JSX.Element {
    const renderMeter = (name: string, share: number, text: string): JSX.Element => (
        <React.Fragment key={name}>
            <Typography
                variant="caption"
                color="textSecondary"
            >
                {name}
            </Typography>
            <LinearProgress
                variant="determinate"
                aria-label={name}
                color={share >= HIGH ? 'warning' : 'primary'}
                value={Math.min(100, Math.max(0, share * 100))}
                sx={styles.meter}
            />
            <Typography
                variant="caption"
                sx={{ textAlign: 'right' }}
            >
                {text}
            </Typography>
        </React.Fragment>
    );

    const renderDetails = ({ version, node, system, uptime, load, memory, disk }: HostDetails): JSX.Element => (
        <>
            <Typography
                variant="caption"
                color="textSecondary"
            >
                {[`js-controller ${version}`, `Node.js ${node.replace(/^v/, '')}`, system].join(' · ')}
                {' · '}
                {t('running for %s', formatUptime(uptime, t))}
            </Typography>
            <Box sx={styles.meters}>
                {renderMeter(t('Processor'), load, `${Math.round(load * 100)} %`)}
                {renderMeter(t('RAM'), 1 - memory.free / memory.total, t('%s free', Utils.formatBytes(memory.free)))}
                {disk
                    ? renderMeter(t('Disk'), 1 - disk.free / disk.total, t('%s free', Utils.formatBytes(disk.free)))
                    : null}
            </Box>
        </>
    );

    const renderHost = (address: string): JSX.Element => {
        const isMaster = address === pair.master;
        const host = details?.hosts[address];
        return (
            <Paper
                variant="outlined"
                sx={{ ...styles.host, ...(isMaster && { borderColor: 'primary.main', borderWidth: 2 }) }}
            >
                <Box sx={styles.hostTitle}>
                    <HostIcon color={!isMaster && !pair.partner ? 'disabled' : 'inherit'} />
                    <Typography variant="h6">{address}</Typography>
                    <Chip
                        size="small"
                        sx={{ ml: 'auto' }}
                        color={isMaster ? 'primary' : 'default'}
                        label={t(isMaster ? 'Master' : 'Slave')}
                    />
                </Box>
                <Typography
                    variant="body2"
                    color="textSecondary"
                >
                    {isMaster ? t('All devices use the address %s', pair.sharedAddress) : slaveInfo}
                </Typography>
                {host && (isMaster || pair.partner) ? renderDetails(host) : null}
            </Paper>
        );
    };

    const renderConnection = (title: string, works: boolean, icon?: JSX.Element): JSX.Element => {
        const color = works ? 'success' : 'error';
        return (
            <Box
                sx={{
                    ...styles.connection,
                    borderColor: `${color}.main`,
                    ...(!works && { borderBottomStyle: 'dashed' }),
                }}
            >
                {works ? (
                    <OkIcon
                        color={color}
                        fontSize="small"
                        titleAccess={t('Works')}
                    />
                ) : (
                    <ErrorIcon
                        color={color}
                        fontSize="small"
                        titleAccess={t('Does not work')}
                    />
                )}
                {icon}
                <Typography variant="body2">{title}</Typography>
            </Box>
        );
    };

    // every host keeps its place if the role moves
    const [first, second] = [pair.master, pair.slave].sort();
    const routerText = !pair.router
        ? t('The master does not see the router')
        : !pair.partnerRouter
          ? t('The slave does not see the router')
          : t('Both hosts see the router');
    return (
        <Box sx={styles.picture}>
            {renderHost(first)}
            <Box sx={styles.connections}>
                <Tooltip title={t('What the master sends to the slave')}>
                    <Box sx={styles.speed}>
                        <ArrowIcon
                            fontSize="small"
                            color={speed ? 'primary' : 'disabled'}
                            sx={{
                                transform: {
                                    xs: pair.master === first ? 'rotate(90deg)' : 'rotate(-90deg)',
                                    md: pair.master === first ? 'none' : 'rotate(180deg)',
                                },
                            }}
                        />
                        <Typography variant="body2">
                            {speed === null || !pair.partner ? '...' : `${Utils.formatBytes(Math.round(speed))}/s`}
                        </Typography>
                    </Box>
                </Tooltip>
                {renderConnection(t('Main network'), pair.mainNetwork)}
                {pair.directLine === null ? null : renderConnection(t('Direct line'), pair.directLine)}
                {renderConnection(
                    routerText,
                    pair.router && pair.partnerRouter,
                    <RouterIcon
                        fontSize="small"
                        color="action"
                    />,
                )}
            </Box>
            {renderHost(second)}
        </Box>
    );
}
