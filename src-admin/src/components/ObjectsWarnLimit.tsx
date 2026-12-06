import React, { useEffect, useState, type JSX } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';
import { Check as CheckIcon, Close as CloseIcon, Tune as TuneIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

/**
 * js-controller (from 7.1) warns with a notification of this category when an instance has more objects than
 * `system.adapter.<instance>.objectsWarnLimit`. It is only a warning, the instance keeps working. The number is
 * checked when the instance starts.
 */
export const OBJECTS_WARN_LIMIT_CATEGORY = 'numberObjectsLimitExceeded';

/** The limit js-controller takes when the state holds no number */
export const DEFAULT_OBJECTS_WARN_LIMIT = 5_000;

/**
 * The number of objects the warning of js-controller names: "This instance has 12034 objects, the limit ..."
 *
 * @param message the text of the notification
 */
export function getObjectsCountOfMessage(message: string | undefined): number | null {
    const match = message?.match(/has (\d+) objects/);
    return match ? parseInt(match[1], 10) : null;
}

/**
 * A limit with some room above the number of objects, rounded to whole thousands
 *
 * @param objectsCount the number of objects the instance has
 */
function suggestLimit(objectsCount: number): number {
    return Math.ceil((objectsCount * 1.2) / 1000) * 1000;
}

interface ObjectsWarnLimitDialogProps {
    socket: AdminConnection;
    /** The instance, e.g. `hm-rega.0` or `system.adapter.hm-rega.0` */
    instance: string;
    /** The number of objects, if known - e.g. from the warning */
    objectsCount?: number | null;
    t: Translate;
    onClose: () => void;
}

/**
 * Change the number of objects above which js-controller warns about an instance
 *
 * @param props the properties
 */
export function ObjectsWarnLimitDialog(props: ObjectsWarnLimitDialogProps): JSX.Element {
    const { t } = props;
    const instance = props.instance.replace(/^system\.adapter\./, '');
    const stateId = `system.adapter.${instance}.objectsWarnLimit`;
    const [current, setCurrent] = useState<number | null>(null);
    const [value, setValue] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        void props.socket
            .getState(stateId)
            .catch(() => null)
            .then(state => {
                if (!active) {
                    return;
                }
                const limit = typeof state?.val === 'number' ? state.val : DEFAULT_OBJECTS_WARN_LIMIT;
                setCurrent(limit);
                // a warning that is still too low gets a proposal right away, so saving is all that is left
                setValue(
                    String(props.objectsCount && props.objectsCount > limit ? suggestLimit(props.objectsCount) : limit),
                );
            });
        return () => {
            active = false;
        };
    }, [props.socket, stateId, props.objectsCount]);

    const limit = Number(value);
    const valid = /^\s*\d+\s*$/.test(value) && limit > 0;

    const save = async (): Promise<void> => {
        setSaving(true);
        try {
            await props.socket.setState(stateId, { val: limit, ack: false });
            props.onClose();
        } catch (e) {
            setSaving(false);
            setError(String(e));
        }
    };

    return (
        <Dialog
            open={!0}
            onClose={props.onClose}
            maxWidth="sm"
            fullWidth
        >
            <DialogTitle>{t('Objects warning limit of %s', instance)}</DialogTitle>
            <DialogContent>
                <Typography
                    variant="body2"
                    sx={{ mb: 2 }}
                >
                    {t(
                        'js-controller warns when the instance has more objects than this. It is only a warning: the instance keeps working. The number is checked when the instance starts.',
                    )}
                </Typography>
                {props.objectsCount ? (
                    <Typography
                        variant="body2"
                        sx={{ mb: 2 }}
                    >
                        {t('The instance has %s objects', props.objectsCount.toString())}
                    </Typography>
                ) : null}
                <TextField
                    variant="standard"
                    fullWidth
                    autoFocus
                    type="number"
                    disabled={current === null || saving}
                    label={t('Warn above this number of objects')}
                    value={value}
                    error={!!value && !valid}
                    helperText={
                        error ||
                        (current !== null ? t('Now: %s, default: %s', current, DEFAULT_OBJECTS_WARN_LIMIT) : ' ')
                    }
                    slotProps={{ htmlInput: { min: 1, step: 1000 } }}
                    onChange={e => setValue(e.target.value)}
                    onKeyUp={e => {
                        if (e.key === 'Enter' && valid && limit !== current) {
                            void save();
                        }
                    }}
                />
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    color="primary"
                    disabled={!valid || limit === current || saving}
                    onClick={() => void save()}
                    startIcon={<CheckIcon />}
                >
                    {t('Save')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    onClick={props.onClose}
                    startIcon={<CloseIcon />}
                >
                    {t('Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

interface ObjectsWarnLimitButtonProps {
    socket: AdminConnection;
    /** The instance the warning is about, e.g. `system.adapter.hm-rega.0` */
    instance: string;
    /** The text of the warning, it names the number of objects */
    message?: string;
    t: Translate;
}

/**
 * The button below the warning of js-controller about too many objects: it opens the dialog to raise the limit
 *
 * @param props the properties
 */
export function ObjectsWarnLimitButton(props: ObjectsWarnLimitButtonProps): JSX.Element {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Button
                size="small"
                variant="outlined"
                startIcon={<TuneIcon />}
                sx={{ alignSelf: 'flex-start', mt: 1 }}
                onClick={e => {
                    e.stopPropagation();
                    setOpen(true);
                }}
            >
                {props.t('Change the limit')}
            </Button>
            {open ? (
                <ObjectsWarnLimitDialog
                    socket={props.socket}
                    instance={props.instance}
                    objectsCount={getObjectsCountOfMessage(props.message)}
                    t={props.t}
                    onClose={() => setOpen(false)}
                />
            ) : null}
        </>
    );
}
