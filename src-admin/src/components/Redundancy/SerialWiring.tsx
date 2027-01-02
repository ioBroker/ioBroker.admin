import React, { type JSX } from 'react';
import { Box, useTheme } from '@mui/material';

import type { Translate } from '@iobroker/gui-components';

/** The pins of both hosts from top to bottom. The two data lines are crossed */
const PINS = [
    { pin: 6, name: 'GND' },
    { pin: 8, name: 'TX, GPIO 14' },
    { pin: 10, name: 'RX, GPIO 15' },
];
const WIRES = [
    { from: 0, to: 0, color: '#9e9e9e' },
    { from: 1, to: 2, color: '#fb8c00' },
    { from: 2, to: 1, color: '#42a5f5' },
];
const ROW = 40;
const TOP = 46;
const LEFT = 150;
const RIGHT = 330;

/** How two Raspberry Pi are connected with three wires */
export default function SerialWiring({ t }: { t: Translate }): JSX.Element {
    const { palette, typography } = useTheme();
    const getY = (row: number): number => TOP + row * ROW;
    const renderHost = (x: number, title: string, isLeft: boolean): JSX.Element => (
        <g>
            <rect
                x={x}
                y={8}
                width={LEFT - 10}
                height={ROW * 3 + 28}
                rx={8}
                fill={palette.action.hover}
                stroke={palette.divider}
            />
            <text
                x={x + (LEFT - 10) / 2}
                y={26}
                textAnchor="middle"
                fontSize={12}
                fontWeight="bold"
                fill={palette.text.primary}
            >
                {title}
            </text>
            {PINS.map(({ pin, name }, row) => (
                <g key={pin}>
                    <circle
                        cx={isLeft ? LEFT : RIGHT}
                        cy={getY(row)}
                        r={5}
                        fill={palette.text.secondary}
                    />
                    <text
                        x={isLeft ? LEFT - 12 : RIGHT + 12}
                        y={getY(row)}
                        textAnchor={isLeft ? 'end' : 'start'}
                        fontSize={12}
                        fill={palette.text.primary}
                    >
                        {`Pin ${pin}`}
                        <tspan
                            x={isLeft ? LEFT - 12 : RIGHT + 12}
                            dy={13}
                            fontSize={10}
                            fill={palette.text.secondary}
                        >
                            {name}
                        </tspan>
                    </text>
                </g>
            ))}
        </g>
    );
    return (
        <Box
            component="svg"
            viewBox="0 0 480 180"
            role="img"
            aria-label={t('Connect TX of each host with RX of the other one, and GND with GND')}
            sx={{ width: '100%', maxWidth: 520, display: 'block', fontFamily: typography.fontFamily }}
        >
            {renderHost(2, t('This host'), true)}
            {renderHost(RIGHT + 8, t('Other host'), false)}
            {WIRES.map(({ from, to, color }) => {
                const [x1, y1, x2, y2] = [LEFT, getY(from), RIGHT, getY(to)];
                // the resistors are next to the sending pin, so they do not cover each other
                const share = from === 1 ? 0.22 : 0.78;
                const x = x1 + (x2 - x1) * share;
                const y = y1 + (y2 - y1) * share;
                const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
                return (
                    <g key={from}>
                        <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={color}
                            strokeWidth={2.5}
                        />
                        {from ? (
                            <g transform={`translate(${x} ${y}) rotate(${angle})`}>
                                <rect
                                    x={-17}
                                    y={-7}
                                    width={34}
                                    height={14}
                                    rx={3}
                                    fill={palette.background.paper}
                                    stroke={color}
                                    strokeWidth={2}
                                />
                                <text
                                    textAnchor="middle"
                                    y={3.5}
                                    fontSize={10}
                                    fill={palette.text.primary}
                                >
                                    1 kΩ
                                </text>
                            </g>
                        ) : null}
                    </g>
                );
            })}
        </Box>
    );
}
