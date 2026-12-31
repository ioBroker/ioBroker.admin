import React, { useContext } from 'react';
import { Box, useTheme } from '@mui/material';
import { FigureContext } from './plainContext';
import './icons.css';

const RADIUS = 60;
const LENGTH = 2 * Math.PI * RADIUS;

interface Props {
    /** 0 - 100 */
    value: number;
    loading: boolean;
    color: 'success' | 'info' | 'warning' | 'error';
    /** What stands in the middle: the number */
    children: React.ReactNode;
}

/** The score as a ring that fills clockwise. At its end walks the paw of Mio, the power symbol of Iobix, or a dot */
export default function ScoreRing({ value, loading, color, children }: Props): React.JSX.Element {
    const theme = useTheme();
    const figure = useContext(FigureContext);
    const stroke = theme.palette[color].main;
    const shown = loading ? 25 : Math.max(0, Math.min(100, value));
    return (
        <Box sx={{ position: 'relative', width: 140, height: 140 }}>
            <svg
                viewBox="0 0 140 140"
                width="140"
                height="140"
                className={loading ? 'mio-ring-loading' : undefined}
                // the sign at the end of the arc is wider than the ring and would be cut off at the edges
                style={{ overflow: 'visible' }}
                aria-hidden="true"
            >
                <circle
                    cx="70"
                    cy="70"
                    r={RADIUS}
                    fill="none"
                    stroke={theme.palette.action.hover}
                    strokeWidth="11"
                />
                {/* the spinning is on its own group: a CSS transform on the arc itself would replace its rotate(-90) and throw it off the ring */}
                <g className="mio-ring-spin">
                    <circle
                        className="mio-ring-arc"
                        cx="70"
                        cy="70"
                        r={RADIUS}
                        fill="none"
                        stroke={stroke}
                        strokeWidth="11"
                        strokeLinecap="round"
                        strokeDasharray={LENGTH}
                        strokeDashoffset={LENGTH * (1 - Math.max(shown, 1) / 100)}
                        transform="rotate(-90 70 70)"
                    />
                </g>
                {!loading ? (
                    <g
                        className="mio-ring-paw"
                        style={{ transform: `rotate(${shown * 3.6}deg)`, transformOrigin: '70px 70px' }}
                    >
                        <circle
                            cx="70"
                            cy="10"
                            r={figure === 'none' ? 8 : 12}
                            fill={theme.palette.background.paper}
                            stroke={stroke}
                            strokeWidth="3"
                        />
                        {/* upright, wherever it stands on the ring */}
                        <g
                            className="mio-ring-paw"
                            style={{ transform: `rotate(${shown * -3.6}deg)`, transformOrigin: '70px 10px' }}
                        >
                            {figure === 'iobi' ? (
                                <path
                                    d="M73.4 5.4A5.6 5.6 0 1 1 66.6 5.4M70 3V9"
                                    fill="none"
                                    stroke={stroke}
                                    strokeWidth="2.4"
                                    strokeLinecap="round"
                                />
                            ) : null}
                            {figure === 'mio' ? (
                                <g
                                    transform="translate(60.9 .6) scale(.37)"
                                    fill={stroke}
                                >
                                    <path d="M24 25c6 0 11 6 11 11 0 4-3 6-6 6-2 0-3-1-5-1s-3 1-5 1c-3 0-6-2-6-6 0-5 5-11 11-11z" />
                                    {[
                                        [11, 21],
                                        [18.5, 12.5],
                                        [29.5, 12.5],
                                        [37, 21],
                                    ].map(([cx, cy]) => (
                                        <ellipse
                                            key={cx}
                                            cx={cx}
                                            cy={cy}
                                            rx="3.8"
                                            ry="4.6"
                                        />
                                    ))}
                                </g>
                            ) : null}
                        </g>
                    </g>
                ) : null}
            </svg>
            <Box
                sx={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                }}
            >
                {children}
            </Box>
        </Box>
    );
}
