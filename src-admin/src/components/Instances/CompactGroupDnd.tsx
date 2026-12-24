import React, { useEffect, useRef, useState, type JSX } from 'react';
import { useDrag, useDrop } from 'react-dnd';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, type Theme } from '@mui/material';
import { Check as CheckIcon, Close as CloseIcon, Delete as DeleteIcon } from '@mui/icons-material';

import { ColorPicker } from '@iobroker/gui-components';

import type { CompactGroupSettings } from '@/helpers/adminSettings';

/** The type of an instance that is dragged in the list by compact groups */
export const INSTANCE_DRAG_TYPE = 'instance';

/** What is dragged: the ID of the instance, e.g. `system.adapter.mqtt.0` */
export interface InstanceDragItem {
    id: string;
}

/** Colors offered for a compact group: they can be told apart in the light and in the dark theme */
const PALETTE = [
    '#e53935',
    '#fb8c00',
    '#fdd835',
    '#7cb342',
    '#00897b',
    '#00acc1',
    '#1e88e5',
    '#3949ab',
    '#8e24aa',
    '#d81b60',
    '#6d4c41',
    '#757575',
];

/**
 * An instance that can be dragged into another compact group or to another host
 *
 * @param props the properties
 * @param props.id the ID of the instance
 * @param props.canDrag whether the user may move it
 * @param props.onDragChange called with `true` when it is picked up and with `false` when it is let go
 * @param props.children the row of the instance
 */
export function DraggableInstance(props: {
    id: string;
    canDrag: boolean;
    onDragChange: (dragging: boolean) => void;
    children: JSX.Element;
}): JSX.Element {
    const ref = useRef<HTMLDivElement>(null);
    const { id, canDrag, onDragChange } = props;
    const [{ isDragging }, drag] = useDrag<InstanceDragItem, void, { isDragging: boolean }>(
        () => ({
            type: INSTANCE_DRAG_TYPE,
            item: () => {
                // the list shows more groups to drop on: not in the event that starts the drag, or the browser stops it
                setTimeout(() => onDragChange(true), 0);
                return { id };
            },
            canDrag: () => canDrag,
            end: () => onDragChange(false),
            collect: monitor => ({ isDragging: monitor.isDragging() }),
        }),
        [id, canDrag, onDragChange],
    );

    // Attach the connector after the ref is bound - touching refs during render is not allowed.
    // Without the right to move it, the row is not draggable at all, so that text in it can be selected.
    useEffect(() => {
        drag(canDrag ? ref : null);
    }, [drag, canDrag]);

    return (
        <div
            ref={ref}
            style={{ opacity: isDragging ? 0.4 : 1, cursor: canDrag ? 'grab' : undefined }}
        >
            {props.children}
        </div>
    );
}

/**
 * A compact group, an own process or a host on which an instance can be dropped
 *
 * @param props the properties
 * @param props.canDrop whether the instance may go there
 * @param props.onDrop called with the ID of the dropped instance
 * @param props.children the group with its instances
 */
export function CompactGroupDropTarget(props: {
    canDrop: (id: string) => boolean;
    onDrop: (id: string) => void;
    children: JSX.Element;
}): JSX.Element {
    const ref = useRef<HTMLDivElement>(null);
    const { canDrop, onDrop } = props;
    const [{ isOver, allowed }, drop] = useDrop<InstanceDragItem, void, { isOver: boolean; allowed: boolean }>(
        () => ({
            accept: INSTANCE_DRAG_TYPE,
            canDrop: item => canDrop(item.id),
            drop: item => onDrop(item.id),
            collect: monitor => ({
                isOver: monitor.isOver({ shallow: false }),
                allowed: !!monitor.getItem() && monitor.canDrop(),
            }),
        }),
        [canDrop, onDrop],
    );

    useEffect(() => {
        drop(ref);
    }, [drop]);

    return (
        <Box
            ref={ref}
            sx={
                allowed
                    ? {
                          position: 'relative',
                          // above the rows, which paint their own background
                          '&::after': {
                              content: '""',
                              position: 'absolute',
                              inset: 0,
                              zIndex: 2,
                              pointerEvents: 'none',
                              borderRadius: '4px',
                              border: (theme: Theme) =>
                                  `2px ${isOver ? 'solid' : 'dashed'} ${theme.palette.primary.main}`,
                              background: (theme: Theme) =>
                                  isOver ? `${theme.palette.primary.main}22` : 'transparent',
                          },
                      }
                    : undefined
            }
        >
            {props.children}
        </Box>
    );
}

/**
 * Gives a compact group a name and a color
 *
 * @param props the properties
 * @param props.title what the group is, e.g. "Compact group 3 · vitanova"
 * @param props.value the name and the color it has
 * @param props.t the translation
 * @param props.onClose called with the new name and color, `null` to remove both, `undefined` if nothing changes
 */
export function CompactGroupDialog(props: {
    title: string;
    value: CompactGroupSettings | null;
    t: (text: string, ...args: any[]) => string;
    onClose: (value: CompactGroupSettings | null | undefined) => void;
}): JSX.Element {
    const { t } = props;
    const [name, setName] = useState(props.value?.name || '');
    const [color, setColor] = useState(props.value?.color || '');
    const changed = name !== (props.value?.name || '') || color !== (props.value?.color || '');

    return (
        <Dialog
            open={!0}
            onClose={() => props.onClose(undefined)}
            maxWidth="xs"
            fullWidth
        >
            <DialogTitle>{props.title}</DialogTitle>
            <DialogContent>
                <TextField
                    variant="standard"
                    fullWidth
                    autoFocus
                    label={t('Name')}
                    value={name}
                    onChange={e => setName(e.target.value)}
                    onKeyUp={e => e.key === 'Enter' && changed && props.onClose({ name, color })}
                    style={{ marginBottom: 24 }}
                />
                <ColorPicker
                    label={t('Color')}
                    value={color}
                    onChange={value => setColor(value || '')}
                />
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '6px', mt: 2 }}>
                    {PALETTE.map(c => (
                        <Box
                            key={c}
                            title={c}
                            onClick={() => setColor(c)}
                            sx={{
                                width: 24,
                                height: 24,
                                borderRadius: '50%',
                                cursor: 'pointer',
                                background: c,
                                outline: color === c ? '2px solid' : 'none',
                                outlineColor: 'text.primary',
                                outlineOffset: '2px',
                            }}
                        />
                    ))}
                </Box>
            </DialogContent>
            <DialogActions>
                {props.value ? (
                    <Button
                        color="grey"
                        variant="outlined"
                        startIcon={<DeleteIcon />}
                        onClick={() => props.onClose(null)}
                        style={{ marginRight: 'auto' }}
                    >
                        {t('Remove name and color')}
                    </Button>
                ) : null}
                <Button
                    variant="contained"
                    disabled={!changed}
                    startIcon={<CheckIcon />}
                    onClick={() => props.onClose({ name, color })}
                >
                    {t('Save')}
                </Button>
                <Button
                    color="grey"
                    variant="contained"
                    startIcon={<CloseIcon />}
                    onClick={() => props.onClose(undefined)}
                >
                    {t('Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
