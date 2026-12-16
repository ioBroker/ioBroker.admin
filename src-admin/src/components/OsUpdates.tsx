import React, { useEffect, useState, type JSX } from 'react';
import { Button } from '@mui/material';
import { RestartAlt as RestartAltIcon, SystemUpdateAlt as SystemUpdateAltIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import { FEATURE_OS_REBOOT, FEATURE_OS_UPGRADE, hostSupportsFeature, parseStringList } from '@/helpers/osUpdates';
import OsUpdateDialog from '@/dialogs/OsUpdateDialog';
import SystemRebootDialog from '@/dialogs/SystemRebootDialog';

interface OsUpdatesButtonProps {
    socket: AdminConnection;
    /** ID of the host the notification is from, e.g. `system.host.raspi` */
    hostId: string;
    t: Translate;
}

/**
 * Whether the controller of a host has a feature; false until it answered
 *
 * @param socket connection to the backend
 * @param hostId ID of the host
 * @param feature name of the feature
 */
function useHostFeature(socket: AdminConnection, hostId: string, feature: string): boolean {
    const [supported, setSupported] = useState(false);
    useEffect(() => {
        let active = true;
        void hostSupportsFeature(socket, hostId, feature).then(result => active && setSupported(result));
        return () => {
            active = false;
        };
    }, [socket, hostId, feature]);
    return supported;
}

/**
 * The button below the notification of js-controller about OS packages with updates: it opens the dialog to install
 * them. Nothing if the controller of the host cannot install them (before 8.1).
 *
 * @param props the properties
 */
export function OsUpgradeButton(props: OsUpdatesButtonProps): JSX.Element | null {
    const upgradeSupported = useHostFeature(props.socket, props.hostId, FEATURE_OS_UPGRADE);
    const rebootSupported = useHostFeature(props.socket, props.hostId, FEATURE_OS_REBOOT);
    const [open, setOpen] = useState(false);
    if (!upgradeSupported) {
        return null;
    }
    return (
        <>
            <Button
                size="small"
                variant="outlined"
                startIcon={<SystemUpdateAltIcon />}
                sx={{ alignSelf: 'flex-start', mt: 1 }}
                onClick={e => {
                    e.stopPropagation();
                    setOpen(true);
                }}
            >
                {props.t('Install updates')}
            </Button>
            {open ? (
                <OsUpdateDialog
                    socket={props.socket}
                    hostId={props.hostId}
                    hostName={props.hostId.replace(/^system\.host\./, '')}
                    rebootSupported={rebootSupported}
                    t={props.t}
                    onClose={() => setOpen(false)}
                />
            ) : null}
        </>
    );
}

/**
 * The button below the notification of js-controller that the system has to be restarted: it asks and restarts it.
 * Nothing if the controller of the host cannot restart it (before 8.1).
 *
 * @param props the properties
 */
export function SystemRebootButton(props: OsUpdatesButtonProps): JSX.Element | null {
    const supported = useHostFeature(props.socket, props.hostId, FEATURE_OS_REBOOT);
    const [open, setOpen] = useState(false);
    const [packages, setPackages] = useState<string[]>([]);
    useEffect(() => {
        if (!open) {
            return;
        }
        let active = true;
        void props.socket
            .getState(`${props.hostId}.rebootRequiredPackages`)
            .then(state => active && setPackages(parseStringList(state?.val)))
            .catch(() => {
                // the dialog works without the list
            });
        return () => {
            active = false;
        };
    }, [open, props.socket, props.hostId]);

    if (!supported) {
        return null;
    }
    return (
        <>
            <Button
                size="small"
                variant="outlined"
                color="warning"
                startIcon={<RestartAltIcon />}
                sx={{ alignSelf: 'flex-start', mt: 1 }}
                onClick={e => {
                    e.stopPropagation();
                    setOpen(true);
                }}
            >
                {props.t('Restart system')}
            </Button>
            {open ? (
                <SystemRebootDialog
                    socket={props.socket}
                    hostId={props.hostId}
                    hostName={props.hostId.replace(/^system\.host\./, '')}
                    packages={packages}
                    t={props.t}
                    onClose={() => setOpen(false)}
                />
            ) : null}
        </>
    );
}
