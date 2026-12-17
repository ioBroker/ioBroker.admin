import React, { useEffect, useState, type JSX } from 'react';
import { Button } from '@mui/material';
import { ViewInAr as ContainerIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import { parseDockerAgent } from '@/helpers/dockerUpdate';
import DockerUpdateDialog from '@/dialogs/DockerUpdateDialog';

interface DockerUpdateButtonProps {
    socket: AdminConnection;
    /** ID of the host the notification is from, e.g. `system.host.iobroker` */
    hostId: string;
    t: Translate;
}

/**
 * The button below the notifications of js-controller about a newer image of the container and a failed update: it
 * opens the dialog to update the container. Nothing if no iob-docker-agent serves the container of the host.
 *
 * @param props the properties
 */
export function DockerUpdateButton(props: DockerUpdateButtonProps): JSX.Element | null {
    const [agentAvailable, setAgentAvailable] = useState(false);
    const [open, setOpen] = useState(false);
    useEffect(() => {
        let active = true;
        void props.socket
            .getState(`${props.hostId}.dockerAgent`)
            .then(state => active && setAgentAvailable(!!parseDockerAgent(state?.val)))
            .catch(() => {
                // a controller before 8.1 has no such state
            });
        return () => {
            active = false;
        };
    }, [props.socket, props.hostId]);

    if (!agentAvailable) {
        return null;
    }
    return (
        <>
            <Button
                size="small"
                variant="outlined"
                startIcon={<ContainerIcon />}
                sx={{ alignSelf: 'flex-start', mt: 1 }}
                onClick={e => {
                    e.stopPropagation();
                    setOpen(true);
                }}
            >
                {props.t('Update container')}
            </Button>
            {open ? (
                <DockerUpdateDialog
                    socket={props.socket}
                    hostId={props.hostId}
                    hostName={props.hostId.replace(/^system\.host\./, '')}
                    t={props.t}
                    onClose={() => setOpen(false)}
                />
            ) : null}
        </>
    );
}
