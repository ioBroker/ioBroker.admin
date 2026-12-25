import React from 'react';

import { IconButton, Tooltip } from '@mui/material';

import type { Translate } from '@iobroker/gui-components';

import { adminSettingsWritable } from '../../helpers/adminSettings';
import { setChristmasHidden, useChristmas } from './useChristmas';

export { christmasNow, moveLocalChristmasSwitch, useChristmas } from './useChristmas';

/** The hat on the ioBroker logo in the menu, placed on the stem of the "i" */
export function ChristmasHat(): React.JSX.Element | null {
    const { active } = useChristmas();
    if (!active) {
        return null;
    }
    return (
        <svg
            aria-hidden="true"
            data-testid="christmas-hat"
            viewBox="0 0 42 30"
            style={{
                position: 'absolute',
                left: 13,
                top: -5,
                width: 26,
                height: 19,
                transform: 'rotate(-12deg)',
                pointerEvents: 'none',
                overflow: 'visible',
            }}
        >
            <path
                d="M7 21Q8 4 26 3Q37 3 38 14Q34 9 30 10Q31 15 30 21Z"
                fill="#d32f2f"
                stroke="#8e1b1b"
                strokeWidth="1.2"
                strokeLinejoin="round"
            />
            <path
                d="M12 19Q13 9 24 7"
                fill="none"
                stroke="#ef6b6b"
                strokeWidth="2"
                strokeLinecap="round"
            />
            <rect
                x="3"
                y="18.5"
                width="31"
                height="8"
                rx="4"
                fill="#f7f7f7"
                stroke="#c9c9c9"
                strokeWidth="1"
            />
            <circle
                cx="38"
                cy="15.5"
                r="3.8"
                fill="#f7f7f7"
                stroke="#c9c9c9"
                strokeWidth="1"
            />
        </svg>
    );
}

/** A small Christmas tree, colored while the decoration is shown */
function TreeIcon({ on }: { on: boolean }): React.JSX.Element {
    return (
        <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            aria-hidden="true"
        >
            <path
                d="M12 3L6 11h3l-4 5h4l-4 4h14l-4-4h4l-4-5h3z"
                fill={on ? '#2e9d4f' : 'currentColor'}
            />
            <rect
                x="10.5"
                y="20"
                width="3"
                height="2.5"
                fill={on ? '#8d5a2b' : 'currentColor'}
            />
            {on ? (
                <>
                    <circle
                        cx="10"
                        cy="13"
                        r="1.1"
                        fill="#ff3b3b"
                    />
                    <circle
                        cx="14.5"
                        cy="16.5"
                        r="1.1"
                        fill="#ffd23f"
                    />
                    <circle
                        cx="13"
                        cy="9.5"
                        r="1"
                        fill="#3fa9ff"
                    />
                </>
            ) : null}
        </svg>
    );
}

/**
 * Hides the decoration for this ioBroker until next December, or shows it again. Only in the Christmas time, and
 * only for those who may change `system.config`
 */
export function ChristmasToggle({ t }: { t: Translate }): React.JSX.Element | null {
    const { time, active } = useChristmas();
    if (!time || !adminSettingsWritable()) {
        return null;
    }
    const title = active ? t('Hide the Christmas decoration') : t('Show the Christmas decoration');
    return (
        <Tooltip
            title={title}
            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
        >
            <IconButton
                aria-label={title}
                onClick={() => setChristmasHidden(active)}
                style={{ opacity: active ? 1 : 0.5 }}
            >
                <TreeIcon on={active} />
            </IconButton>
        </Tooltip>
    );
}
