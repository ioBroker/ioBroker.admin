import React, { type JSX } from 'react';
import { Autocomplete, Box, IconButton, TextField, Tooltip } from '@mui/material';
import { Close as ClearIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import {
    changeHostSetting,
    getHostSetting,
    getHostSettings,
    getSetting,
    hasHostSetting,
    isEncrypted,
    type InstanceRedundancy,
    type PairState,
} from '@/helpers/redundancy';

const styles: Record<string, any> = {
    settings: {
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
        columnGap: 2,
        rowGap: 1.5,
        py: 1,
    },
};

interface HostSettingsProps {
    socket: AdminConnection;
    pair: PairState;
    instance: ioBroker.InstanceObject;
    t: Translate;
    /** The user has changed a value. `redundancy` is the new `common.redundancy` */
    onChange: (redundancy: InstanceRedundancy) => void;
    onError: (e: unknown) => void;
}

/** The settings of an instance that can be different on both hosts, with a field for each host */
export default function HostSettings({ socket, pair, instance, t, onChange, onError }: HostSettingsProps): JSX.Element {
    const addresses = [pair.master, pair.slave].sort();

    /** A password or a key. What is stored is not shown, only whether there is something */
    const renderSecret = (name: string, address: string): JSX.Element => {
        const isOwn = hasHostSetting(instance, address, name);
        const save = (value: string): void => {
            socket
                .encrypt(value)
                .then(encrypted => onChange(changeHostSetting(instance, address, name, encrypted)))
                .catch(onError);
        };
        return (
            <TextField
                // empty again after it was stored
                key={`${name}/${address}/${JSON.stringify(getHostSetting(instance, address, name))}`}
                variant="standard"
                type="password"
                autoComplete="new-password"
                label={t('%s on %s', name, address)}
                placeholder={isOwn ? '••••••••' : ''}
                helperText={t(isOwn ? 'Own value for this host' : 'Same as in the settings of the instance')}
                onBlur={e => e.target.value && save(e.target.value)}
                slotProps={{
                    inputLabel: { shrink: true },
                    input: {
                        endAdornment: isOwn ? (
                            <Tooltip title={t('Use the value of the instance')}>
                                <IconButton
                                    size="small"
                                    onClick={() => onChange(changeHostSetting(instance, address, name, null))}
                                >
                                    <ClearIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        ) : undefined,
                    },
                }}
            />
        );
    };

    const renderValue = (name: string, address: string): JSX.Element => {
        const value = getHostSetting(instance, address, name);
        const save = (newValue: string): void => {
            if (newValue !== value) {
                onChange(changeHostSetting(instance, address, name, newValue));
            }
        };
        const setting = getSetting(instance, name) ?? value;
        const isDevice = typeof setting === 'string' && setting.startsWith('/dev/');
        return (
            <Autocomplete
                // shows what is stored if it was changed
                key={`${name}/${address}/${value}`}
                freeSolo
                disableClearable
                size="small"
                options={(isDevice && pair.devices[address]) || []}
                filterOptions={options => options}
                defaultValue={value}
                onChange={(_e, newValue) => save(newValue)}
                renderInput={params => (
                    <TextField
                        {...params}
                        variant="standard"
                        label={t('%s on %s', name, address)}
                        onBlur={e => save(e.target.value)}
                    />
                )}
            />
        );
    };

    return (
        <Box sx={styles.settings}>
            {getHostSettings(instance).flatMap(name =>
                addresses.map(address =>
                    isEncrypted(instance, name) ? renderSecret(name, address) : renderValue(name, address),
                ),
            )}
        </Box>
    );
}
