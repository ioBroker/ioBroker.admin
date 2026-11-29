import React, { useEffect, useRef, type JSX } from 'react';
import { Box, Tooltip } from '@mui/material';
import { DragIndicator } from '@mui/icons-material';
import {
    clampInstanceTitleWidth,
    DEFAULT_INSTANCE_TITLE_WIDTH,
    MAX_INSTANCE_TITLE_WIDTH,
    MIN_INSTANCE_TITLE_WIDTH,
} from '../../helpers/instanceTitleWidth';

interface InstanceTitleResizeHandleProps {
    width: number;
    label: string;
    tabIndex: 0 | -1;
    onChange: (width: number) => void;
}

export default function InstanceTitleResizeHandle({
    width,
    label,
    tabIndex,
    onChange,
}: InstanceTitleResizeHandleProps): JSX.Element {
    const drag = useRef<{ pointerId: number; x: number; width: number; userSelect: string } | null>(null);
    const frame = useRef<number | null>(null);
    const pendingWidth = useRef<number | null>(null);

    const finishDrag = (): void => {
        if (frame.current !== null) {
            cancelAnimationFrame(frame.current);
            frame.current = null;
        }
        if (drag.current) {
            document.body.style.userSelect = drag.current.userSelect;
            drag.current = null;
        }
        if (pendingWidth.current !== null) {
            const nextWidth = pendingWidth.current;
            pendingWidth.current = null;
            onChange(nextWidth);
        }
    };

    useEffect(
        () => () => {
            if (frame.current !== null) {
                cancelAnimationFrame(frame.current);
            }
            if (drag.current) {
                document.body.style.userSelect = drag.current.userSelect;
            }
        },
        [],
    );

    return (
        <Tooltip title={label}>
            <Box
                component="span"
                role="separator"
                tabIndex={tabIndex}
                aria-label={label}
                aria-orientation="vertical"
                aria-valuemin={MIN_INSTANCE_TITLE_WIDTH}
                aria-valuemax={MAX_INSTANCE_TITLE_WIDTH}
                aria-valuenow={width}
                sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    width: 24,
                    height: 32,
                    cursor: 'col-resize',
                    touchAction: 'none',
                    userSelect: 'none',
                    color: 'text.secondary',
                    borderRight: '1px solid',
                    borderColor: 'divider',
                    '&:hover, &:focus-visible': { color: 'primary.main', backgroundColor: 'action.hover' },
                    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
                }}
                onClick={event => event.stopPropagation()}
                onDoubleClick={event => {
                    event.stopPropagation();
                    onChange(DEFAULT_INSTANCE_TITLE_WIDTH);
                }}
                onPointerDown={event => {
                    event.stopPropagation();
                    if (event.button !== 0 || !event.isPrimary || drag.current) {
                        return;
                    }
                    event.currentTarget.focus();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drag.current = {
                        pointerId: event.pointerId,
                        x: event.clientX,
                        width,
                        userSelect: document.body.style.userSelect,
                    };
                    document.body.style.userSelect = 'none';
                }}
                onPointerMove={event => {
                    const start = drag.current;
                    if (start && start.pointerId === event.pointerId) {
                        event.stopPropagation();
                        pendingWidth.current = clampInstanceTitleWidth(start.width + event.clientX - start.x);
                        if (frame.current === null) {
                            frame.current = requestAnimationFrame(() => {
                                frame.current = null;
                                const nextWidth = pendingWidth.current;
                                pendingWidth.current = null;
                                if (nextWidth !== null) {
                                    onChange(nextWidth);
                                }
                            });
                        }
                    }
                }}
                onPointerUp={event => {
                    event.stopPropagation();
                    if (drag.current?.pointerId === event.pointerId) {
                        finishDrag();
                        event.currentTarget.releasePointerCapture(event.pointerId);
                    }
                }}
                onPointerCancel={finishDrag}
                onLostPointerCapture={finishDrag}
                onKeyDown={event => {
                    // The summary handles keyboard events too: never let it toggle while resizing.
                    event.stopPropagation();
                    const step = event.shiftKey ? 50 : 10;
                    const next = {
                        ArrowLeft: width - step,
                        ArrowRight: width + step,
                        Home: DEFAULT_INSTANCE_TITLE_WIDTH,
                        End: MAX_INSTANCE_TITLE_WIDTH,
                        Enter: DEFAULT_INSTANCE_TITLE_WIDTH,
                    }[event.key];
                    if (next !== undefined || event.key === ' ') {
                        event.preventDefault();
                    }
                    if (next !== undefined) {
                        onChange(clampInstanceTitleWidth(next));
                    }
                }}
                onKeyUp={event => event.stopPropagation()}
            >
                <DragIndicator sx={{ fontSize: 16, pointerEvents: 'none' }} />
            </Box>
        </Tooltip>
    );
}
