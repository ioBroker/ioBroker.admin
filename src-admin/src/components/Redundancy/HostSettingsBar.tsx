import React, { useEffect, useState, type JSX } from 'react';
import { Alert, Box, Button, Collapse, Typography } from '@mui/material';
import { ExpandMore as OpenIcon, SyncAlt as PairIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import {
    getDifferentSettings,
    getHostSettings,
    getMode,
    parsePair,
    saveRedundancy,
    watchPair,
    type InstanceRedundancy,
    type PairValues,
} from '@/helpers/redundancy';
import HostSettings, { useSettingNames } from './HostSettings';

interface HostSettingsBarProps {
    socket: AdminConnection;
    /** ID of the instance */
    instanceId: ioBroker.ObjectIDs.Instance;
    t: Translate;
}

/**
 * The settings page of an instance shows one value for both hosts of a redundant pair. This bar above it says which ones
 * are different, and lets the user change them. It is empty if the host does not belong to a pair, or if nothing can be
 * different
 */
export default function HostSettingsBar({ socket, instanceId, t }: HostSettingsBarProps): JSX.Element | null {
    const [instance, setInstance] = useState<ioBroker.InstanceObject | null>(null);
    const [values, setValues] = useState<PairValues>({});
    const [isOpen, setOpen] = useState(false);
    const [error, setError] = useState('');
    const host = instance?.common.host;
    const getName = useSettingNames(socket, instance);
    const showError = (e: unknown): void => setError((e as Error)?.message || String(e));

    useEffect(() => {
        let isMounted = true;
        const onObject = (_id: string, obj: ioBroker.Object | null | undefined): void => {
            if (isMounted) {
                setInstance((obj as ioBroker.InstanceObject) ?? null);
            }
        };
        socket
            .getObject(instanceId)
            .then(obj => onObject(instanceId, obj))
            .catch(showError);
        void socket.subscribeObject(instanceId, onObject);
        return () => {
            isMounted = false;
            void socket.unsubscribeObject(instanceId, onObject);
        };
    }, [socket, instanceId]);

    useEffect(() => (host ? watchPair(socket, `system.host.${host}`, setValues) : undefined), [socket, host]);

    const pair = parsePair(values);
    if (!instance || !pair || getMode(instance) === 'none' || !getHostSettings(instance).length) {
        return null;
    }
    const different = getDifferentSettings(instance, [pair.master, pair.slave]);

    const save = (redundancy: InstanceRedundancy): void => {
        setError('');
        saveRedundancy(socket, instanceId, redundancy)
            .then(obj => (obj ? setInstance(obj) : setError(t('The instance does not exist anymore'))))
            .catch(showError);
    };

    return (
        <Box sx={{ px: 2, py: 0.5, borderBottom: 1, borderColor: 'divider', flexShrink: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                <PairIcon color={different.length ? 'info' : 'action'} />
                <Typography
                    variant="body2"
                    sx={{ flexGrow: 1 }}
                >
                    <b>{t('Redundant pair')}:</b>{' '}
                    {different.length
                        ? t('Different on both hosts: %s', different.map(getName).join(', '))
                        : t('Both hosts use the same settings')}
                </Typography>
                <Button
                    size="small"
                    aria-expanded={isOpen}
                    endIcon={
                        <OpenIcon
                            sx={{ transition: 'transform 0.2s', ...(isOpen && { transform: 'rotate(180deg)' }) }}
                        />
                    }
                    onClick={() => setOpen(!isOpen)}
                >
                    {t('Settings per host')}
                </Button>
            </Box>
            {error ? <Alert severity="error">{error}</Alert> : null}
            <Collapse
                in={isOpen}
                unmountOnExit
            >
                <Box sx={{ maxHeight: '45vh', overflowY: 'auto', pb: 1 }}>
                    <Typography
                        variant="body2"
                        color="textSecondary"
                    >
                        {t(
                            'Only these settings can be different, all others are for both hosts. A change here is stored at once and restarts the instance.',
                        )}
                    </Typography>
                    <HostSettings
                        socket={socket}
                        pair={pair}
                        instance={instance}
                        t={t}
                        onChange={save}
                        onError={showError}
                    />
                </Box>
            </Collapse>
        </Box>
    );
}
