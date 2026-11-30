import React, { useState, type JSX } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, TextField } from '@mui/material';
import { Add as IconAdd, Close as IconClose, Delete as IconDelete, Check as IconCheck } from '@mui/icons-material';
import { Utils, type Translate } from '@iobroker/gui-components';

type StateType = 'number' | 'string' | 'boolean';
type StateEntry = { key: string; value: string };
type StatesCommon = {
    type?: string;
    states?: unknown;
    min?: unknown;
    max?: unknown;
    step?: unknown;
};

const NUMBER_KEY = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function setting(value: unknown): number | null {
    if (value === undefined || value === null || value === '') {
        return null;
    }
    const number = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(number) ? number : NaN;
}

/**
 * `common.states` as an object `{value: label}`, also from the older forms an array or `"val1:text1;val2:text2"`
 * that js-controller still accepts
 *
 * @param common common part of the state
 */
export function getCommonStates(common: StatesCommon | undefined): Record<string, unknown> | null {
    if (!common || common.states === undefined || common.states === null) {
        return null;
    }
    if (typeof common.states === 'object' && !Array.isArray(common.states)) {
        return common.states as Record<string, unknown>;
    }
    return Utils.getStates({ common } as ioBroker.StateObject);
}

export function invalidStateKey(key: string, common: StatesCommon): boolean {
    if (common.type === 'boolean') {
        // a boolean value is looked up as `states["true"]` / `states["false"]`
        return key !== 'false' && key !== 'true';
    }
    if (!key.trim()) {
        return true;
    }
    if (common.type === 'string') {
        return false;
    }
    if (common.type !== 'number' || !NUMBER_KEY.test(key)) {
        return true;
    }

    const value = Number(key);
    const min = setting(common.min);
    const max = setting(common.max);
    const step = setting(common.step);
    if (!Number.isFinite(value) || Number.isNaN(min) || Number.isNaN(max)) {
        return true;
    }
    if ((min !== null && value < min) || (max !== null && value > max)) {
        return true;
    }
    // Without either boundary, step only controls the existing up/down input.
    if (step !== null && (min !== null || max !== null)) {
        if (!Number.isFinite(step) || step <= 0) {
            return true;
        }
        const anchor = min ?? max!;
        const steps = (value - anchor) / step;
        return !Number.isFinite(steps) || Math.abs(steps - Math.round(steps)) > 1e-9;
    }
    return false;
}

export function invalidCommonStates(common: StatesCommon | undefined): boolean {
    if (!common || common.states === undefined || common.states === null) {
        return false;
    }
    // the dialog edits only these types, the others are not checked
    if (!['number', 'string', 'boolean'].includes(common.type || '')) {
        return false;
    }
    const states = getCommonStates(common);
    if (!states) {
        return true;
    }
    const entries = Object.entries(states);
    const numericKeys = new Set<number>();
    return entries.some(([key, value]) => {
        if (typeof value !== 'string' || invalidStateKey(key, common)) {
            return true;
        }
        if (common.type === 'number') {
            const numericKey = Number(key);
            if (numericKeys.has(numericKey)) {
                return true;
            }
            numericKeys.add(numericKey);
        }
        return false;
    });
}

interface ObjectBrowserCommonStatesDialogProps {
    common: StatesCommon & { type: StateType };
    t: Translate;
    onClose: () => void;
    onSave: (states: Record<string, string> | undefined) => void;
}

export default function ObjectBrowserCommonStatesDialog(props: ObjectBrowserCommonStatesDialogProps): JSX.Element {
    const { common, t } = props;
    const [entries, setEntries] = useState<StateEntry[]>(() => {
        const states = getCommonStates(common) || {};
        if (common.type === 'boolean') {
            // labels stored under 0 and 1 are never shown for a boolean value, take them over
            const label = (key: 'false' | 'true', numericKey: string, fallback: string): string => {
                const value = states[key] ?? states[numericKey];
                return typeof value === 'string' ? value : fallback;
            };
            return [
                { key: 'false', value: label('false', '0', 'Off') },
                { key: 'true', value: label('true', '1', 'On') },
            ];
        }
        return Object.entries(states).map(([key, value]) => ({ key, value: typeof value === 'string' ? value : '' }));
    });

    const invalidEntries = entries.map(
        (entry, index) =>
            invalidStateKey(entry.key, common) ||
            entries.some(
                (other, otherIndex) =>
                    otherIndex !== index &&
                    (common.type === 'number'
                        ? NUMBER_KEY.test(entry.key) &&
                          NUMBER_KEY.test(other.key) &&
                          Number(entry.key) === Number(other.key)
                        : entry.key === other.key),
            ),
    );

    function changeEntry(index: number, field: 'key' | 'value', value: string): void {
        setEntries(current => current.map((entry, i) => (i === index ? { ...entry, [field]: value } : entry)));
    }

    return (
        <Dialog
            open
            onClose={props.onClose}
            onKeyDown={event => event.stopPropagation()}
            maxWidth="sm"
            fullWidth
        >
            <DialogTitle>{t('common_states')}</DialogTitle>
            <DialogContent>
                {entries.map((entry, index) => (
                    <div
                        key={index}
                        style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}
                    >
                        <TextField
                            variant="standard"
                            label={t('Key')}
                            value={entry.key}
                            disabled={common.type === 'boolean'}
                            error={invalidEntries[index]}
                            onChange={event => changeEntry(index, 'key', event.target.value)}
                            sx={{ flex: 1 }}
                        />
                        <TextField
                            variant="standard"
                            label={t('Value')}
                            value={entry.value}
                            onChange={event => changeEntry(index, 'value', event.target.value)}
                            sx={{ flex: 2 }}
                        />
                        {common.type !== 'boolean' ? (
                            <IconButton
                                aria-label={t('Delete')}
                                onClick={() => setEntries(current => current.filter((_, i) => i !== index))}
                            >
                                <IconDelete />
                            </IconButton>
                        ) : null}
                    </div>
                ))}
                {common.type !== 'boolean' ? (
                    <Button
                        startIcon={<IconAdd />}
                        onClick={() => setEntries(current => [...current, { key: '', value: '' }])}
                        sx={{ mt: 2 }}
                    >
                        {t('Add')}
                    </Button>
                ) : null}
            </DialogContent>
            <DialogActions>
                <Button
                    color="error"
                    startIcon={<IconDelete />}
                    disabled={!entries.length}
                    onClick={() => setEntries([])}
                    sx={{ mr: 'auto' }}
                >
                    {t('Delete all')}
                </Button>
                <Button
                    startIcon={<IconCheck />}
                    disabled={invalidEntries.some(Boolean)}
                    onClick={() =>
                        props.onSave(
                            entries.length
                                ? Object.fromEntries(entries.map(entry => [entry.key, entry.value]))
                                : undefined,
                        )
                    }
                >
                    {t('Save')}
                </Button>
                <Button
                    color="grey"
                    startIcon={<IconClose />}
                    onClick={props.onClose}
                >
                    {t('Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
