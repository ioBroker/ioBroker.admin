/**
 * The pictures of Mio's world: one per kind of finding and one per area, drawn like Mio, with a dark outline and
 * light colors, so they can be read on a light and on a dark background. They move only while the pointer is on
 * their card (`.mio-live`), so a long list does not keep the processor busy.
 */
import React, { useContext } from 'react';
import { FigureContext } from './plainContext';
import type { Lens } from './types';
import './icons.css';

const OUT = '#173b5e';
const WHITE = '#ffffff';
const PAPER = '#f4f8fc';
const GREY = '#d5dde6';
const STEEL = '#9fb3c8';
const BLUE = '#9fd6f5';
const BLUE2 = '#5aaee0';
const SKY = '#52b5ec';
const YELLOW = '#ffcd76';
const ORANGE = '#ffa443';
const RED = '#f05069';
const PINK = '#f69789';
const GREEN = '#8cc84b';
const CARD = '#e8b67a';
const CARD_LIGHT = '#f3cf9d';
const CARD_DARK = '#c98f4f';
const WOOD = '#a7814c';

const round = (value: number): number => Math.round(value * 10) / 10;

/** A gear with `teeth` teeth around `x`, `y` */
function gear(x: number, y: number, outer: number, inner: number, teeth: number): string {
    const step = (Math.PI * 2) / teeth;
    const points: string[] = [];
    for (let i = 0; i < teeth; i++) {
        const angle = i * step;
        for (const [radius, offset] of [
            [inner, -0.3],
            [outer, -0.17],
            [outer, 0.17],
            [inner, 0.3],
        ]) {
            points.push(
                `${round(x + radius * Math.cos(angle + offset * step))} ${round(y + radius * Math.sin(angle + offset * step))}`,
            );
        }
    }
    return `M${points.join('L')}Z`;
}

/** A certificate: a sheet with lines and a seal with ribbons at the bottom */
function Certificate({ seal = YELLOW }: { seal?: string }): React.JSX.Element {
    return (
        <>
            <rect
                x="5"
                y="7"
                width="30"
                height="24"
                rx="2.5"
                fill={PAPER}
            />
            <path
                d="M10 13h20M10 18h14"
                strokeWidth="2"
                stroke={STEEL}
            />
            <path
                d="M13 30l-3 11 4.5-2.5L17 42l1-9"
                fill={BLUE2}
                strokeWidth="2"
            />
            <circle
                cx="16"
                cy="28"
                r="6"
                fill={seal}
            />
        </>
    );
}

/** A thing that does not exist: a little ghost, 14 wide, from `x`, `y` */
function Ghost({ x, y, scale = 1 }: { x: number; y: number; scale?: number }): React.JSX.Element {
    return (
        <g transform={`translate(${x} ${y}) scale(${scale})`}>
            <g className="mio-i-float">
                <path
                    d="M0 18V7a7 7 0 0 1 14 0v11l-2.4-2-2.3 2-2.3-2-2.3 2-2.3-2z"
                    fill={WHITE}
                    opacity=".95"
                />
                <circle
                    cx="4.8"
                    cy="7.5"
                    r="1.3"
                    fill={OUT}
                    stroke="none"
                />
                <circle
                    cx="9.4"
                    cy="7.5"
                    r="1.3"
                    fill={OUT}
                    stroke="none"
                />
                <path
                    d="M5.6 11.6q1.5 1.2 3 0"
                    strokeWidth="1.6"
                />
            </g>
        </g>
    );
}

/** A sheet of paper with a folded corner, from `x`, `y` */
function Sheet({ x, y, w, h }: { x: number; y: number; w: number; h: number }): React.JSX.Element {
    return (
        <>
            <path
                d={`M${x} ${y}h${w - 6}l6 6v${h - 6}H${x}z`}
                fill={WHITE}
            />
            <path
                d={`M${x + w - 6} ${y}v6h6`}
                fill={GREY}
            />
        </>
    );
}

/** A cardboard box, closed, from `x`, `y` */
function Box({ x, y }: { x: number; y: number }): React.JSX.Element {
    return (
        <g transform={`translate(${x} ${y})`}>
            <path
                d="M0 8L6 1h30l-6 7z"
                fill={CARD_LIGHT}
            />
            <path
                d="M30 8l6-7v21l-6 7z"
                fill={CARD_DARK}
            />
            <rect
                y="8"
                width="30"
                height="21"
                rx="1.5"
                fill={CARD}
            />
            <path
                d="M12 8v7h6V8"
                fill={CARD_LIGHT}
                strokeWidth="2"
            />
        </g>
    );
}

/** A little round badge, e.g. with a cross */
function Badge({
    x,
    y,
    color,
    children,
}: {
    x: number;
    y: number;
    color: string;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <g transform={`translate(${x} ${y})`}>
            <g className="mio-i-pulse">
                <circle
                    r="8"
                    fill={color}
                />
                <g
                    stroke={WHITE}
                    strokeWidth="2.6"
                >
                    {children}
                </g>
            </g>
        </g>
    );
}

const bulb = 'M18 31c-4-3-6-7-6-11a10 10 0 0 1 20 0c0 4-2 8-6 11v4h-8z';

/** The pictures of the kinds of findings */
const CHECK_PICTURES: Record<string, () => React.JSX.Element> = {
    // an instance that sleeps
    stopped: () => (
        <>
            <path d="M19 15v-4" />
            <circle
                cx="19"
                cy="9"
                r="2.6"
                fill={YELLOW}
            />
            <rect
                x="5"
                y="15"
                width="28"
                height="26"
                rx="7"
                fill={BLUE}
            />
            <path d="M10.5 26.5q3 3 6 0M21.5 26.5q3 3 6 0" />
            <ellipse
                cx="11"
                cy="32"
                rx="2.4"
                ry="1.4"
                fill={PINK}
                stroke="none"
            />
            <ellipse
                cx="27"
                cy="32"
                rx="2.4"
                ry="1.4"
                fill={PINK}
                stroke="none"
            />
            <path
                d="M17 34q2 1.4 4 0"
                strokeWidth="2"
            />
            <g
                stroke={SKY}
                strokeWidth="2.6"
            >
                <path
                    className="mio-i-z"
                    d="M33 22h4.5l-4.5 4.5h4.5"
                />
                <path
                    className="mio-i-z mio-i-later"
                    d="M37.5 8h7l-7 7h7"
                />
            </g>
        </>
    ),
    // the plug of the controller is pulled
    controller: () => (
        <>
            <path d="M8 24H2" />
            <g className="mio-i-nudge">
                <rect
                    x="8"
                    y="16"
                    width="11"
                    height="16"
                    rx="3"
                    fill={YELLOW}
                />
                <path
                    d="M19 20.5h5M19 27.5h5"
                    strokeWidth="3"
                />
            </g>
            <path
                d="M34 12h7a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4h-7z"
                fill={GREY}
            />
            <path
                d="M34 20.5h3M34 27.5h3"
                strokeWidth="3"
            />
            <path
                className="mio-i-blink"
                d="M30.5 17l-3 6h4l-3 6"
                stroke={ORANGE}
                strokeWidth="2.2"
            />
        </>
    ),
    // no line to the device or the service in the cloud
    device: () => (
        <>
            <path
                d="M24 22h17a5 5 0 0 0 0-10a8 8 0 0 0-15-2a6 6 0 0 0-2 12z"
                fill={WHITE}
            />
            <rect
                x="3"
                y="30"
                width="15"
                height="13"
                rx="3.5"
                fill={BLUE}
            />
            <circle
                cx="8.5"
                cy="36.5"
                r="1.3"
                fill={OUT}
                stroke="none"
            />
            <circle
                cx="12.5"
                cy="36.5"
                r="1.3"
                fill={OUT}
                stroke="none"
            />
            <path
                className="mio-i-march"
                d="M18 34q9 0 13-11"
                strokeDasharray="3 3"
            />
            <path
                d="M24 26l5 5M29 26l-5 5"
                stroke={RED}
            />
        </>
    ),
    // a mode that the adapter does not know
    mode: () => (
        <>
            <g className="mio-i-turn">
                <path
                    d={gear(20, 22, 17, 12.5, 8)}
                    fill={GREY}
                />
                <circle
                    cx="20"
                    cy="22"
                    r="5"
                    fill={WHITE}
                />
            </g>
            <circle
                cx="36"
                cy="36"
                r="9"
                fill={YELLOW}
            />
            <path d="M33 33.6a3 3 0 1 1 4 2.8c-.8.3-1 .9-1 1.7" />
            <circle
                cx="36"
                cy="41.4"
                r=".6"
                fill={OUT}
            />
        </>
    ),
    // a bug that writes and writes
    debugLog: () => (
        <>
            <Sheet
                x={6}
                y={4}
                w={26}
                h={38}
            />
            <path
                d="M11 13h13M11 18h15M11 23h10M11 28h7"
                stroke={STEEL}
                strokeWidth="2"
            />
            <g className="mio-i-crawl">
                <path
                    d="M27 31l-4-2M27 36l-4 1M38 31l4-2M38 36l4 1M31 23l-2-3M34 23l2-3"
                    strokeWidth="2"
                />
                <circle
                    cx="32.5"
                    cy="25.5"
                    r="3.5"
                    fill={OUT}
                />
                <ellipse
                    cx="32.5"
                    cy="34"
                    rx="6.5"
                    ry="7.5"
                    fill={RED}
                />
                <path
                    d="M32.5 27v14"
                    strokeWidth="2"
                />
                <circle
                    cx="29.6"
                    cy="32.5"
                    r="1.4"
                    fill={OUT}
                    stroke="none"
                />
                <circle
                    cx="35.4"
                    cy="36.5"
                    r="1.4"
                    fill={OUT}
                    stroke="none"
                />
            </g>
        </>
    ),
    // the host has something to say
    notification: () => (
        <>
            <path
                d="M40 14q3 4 0 8M8 14q-3 4 0 8"
                stroke={SKY}
            />
            <g className="mio-i-ring">
                <circle
                    cx="24"
                    cy="38"
                    r="3.5"
                    fill={ORANGE}
                />
                <path
                    d="M24 5a2.5 2.5 0 0 1 2.5 2.5v1A11 11 0 0 1 35 19v8l4 6H9l4-6v-8a11 11 0 0 1 8.5-10.5v-1A2.5 2.5 0 0 1 24 5z"
                    fill={YELLOW}
                />
            </g>
        </>
    ),
    // the host is switched off
    offline: () => (
        <>
            <rect
                x="11"
                y="4"
                width="26"
                height="40"
                rx="4"
                fill={GREY}
            />
            <path
                d="M16 11h16M16 17h16"
                stroke={STEEL}
                strokeWidth="3"
            />
            <g
                className="mio-i-blink"
                stroke={RED}
            >
                <path d="M20.2 27.8a6.5 6.5 0 1 0 7.6 0" />
                <path d="M24 25v7" />
            </g>
        </>
    ),
    // an alias that points to nothing
    aliasNoTarget: () => (
        <>
            <rect
                x="3"
                y="18"
                width="12"
                height="12"
                rx="3"
                fill={BLUE}
            />
            <path
                className="mio-i-march"
                d="M15 24h14"
                strokeDasharray="3 3"
            />
            <path d="M26.5 20.5l3.5 3.5-3.5 3.5" />
            <circle
                cx="39"
                cy="24"
                r="6.5"
                strokeDasharray="2.6 3"
                stroke={STEEL}
            />
            <path
                className="mio-i-float"
                d="M37 22a2 2 0 1 1 2.6 1.9c-.5.2-.6.6-.6 1.1M39 27.6v.1"
                strokeWidth="2"
            />
        </>
    ),
    // an alias that points to a ghost
    aliasMissingTarget: () => (
        <>
            <rect
                x="3"
                y="18"
                width="12"
                height="12"
                rx="3"
                fill={BLUE}
            />
            <path
                className="mio-i-march"
                d="M15 24h12"
                strokeDasharray="3 3"
            />
            <path d="M24.5 20.5l3.5 3.5-3.5 3.5" />
            <Ghost
                x={32}
                y={14}
            />
        </>
    ),
    // a script that uses ghosts
    missingUsage: () => (
        <>
            <Sheet
                x={5}
                y={5}
                w={26}
                h={36}
            />
            <path
                d="M13 15l-3.5 3.5L13 22M21 15l3.5 3.5L21 22M11 29h11"
                strokeWidth="2.2"
            />
            <Ghost
                x={29}
                y={21}
                scale={1.1}
            />
        </>
    ),
    // a scene where actors are missing
    sceneMissingMember: () => (
        <>
            <rect
                x="3"
                y="19"
                width="29"
                height="22"
                rx="2.5"
                fill="#5d6f86"
            />
            <g className="mio-i-clap">
                <rect
                    x="3"
                    y="11"
                    width="29"
                    height="7"
                    rx="1.5"
                    fill={WHITE}
                />
                <path
                    d="M10 11l-3 7M17 11l-3 7M24 11l-3 7M31 11l-3 7"
                    strokeWidth="2"
                />
            </g>
            <Ghost
                x={31}
                y={22}
                scale={1.05}
            />
        </>
    ),
    // a piece of the puzzle is missing
    instanceNoAdapter: () => (
        <>
            <path
                d="M24 25h6a3.4 3.4 0 1 1 6 0h6v6a3.4 3.4 0 1 1 0 6v6H24z"
                fill={PAPER}
                stroke={STEEL}
                strokeDasharray="3 3"
            />
            <g className="mio-i-hover">
                <path
                    d="M6 7h6a3.4 3.4 0 1 1 6 0h6v6a3.4 3.4 0 1 1 0 6v6H6z"
                    fill={BLUE}
                />
            </g>
        </>
    ),
    // a house that does not exist
    instanceUnknownHost: () => (
        <>
            <path
                d="M6 22L24 7l18 15v20H6z"
                fill={PAPER}
                stroke={STEEL}
                strokeDasharray="3.2 3"
            />
            <g className="mio-i-float">
                <path d="M20 23.5a4 4 0 1 1 5.4 3.8c-1.1.4-1.4 1.2-1.4 2.2" />
                <circle
                    cx="24"
                    cy="35"
                    r=".6"
                    fill={OUT}
                />
            </g>
        </>
    ),
    // a script without an engine
    scriptUnknownEngine: () => (
        <>
            <Sheet
                x={4}
                y={4}
                w={26}
                h={36}
            />
            <path
                d="M10 13h14M10 18h11M10 23h13"
                stroke={STEEL}
                strokeWidth="2"
            />
            <g className="mio-i-turn">
                <path
                    d={gear(34, 33, 11, 8, 7)}
                    fill={PAPER}
                    stroke={STEEL}
                    strokeDasharray="2.6 2.4"
                />
            </g>
            <circle
                cx="34"
                cy="33"
                r="3"
                stroke={STEEL}
            />
        </>
    ),
    // two plugs, one socket
    portConflict: () => (
        <>
            <circle
                cx="24"
                cy="28"
                r="8"
                fill={GREY}
            />
            <circle
                cx="21"
                cy="28"
                r="1.4"
                fill={OUT}
                stroke="none"
            />
            <circle
                cx="27"
                cy="28"
                r="1.4"
                fill={OUT}
                stroke="none"
            />
            <g className="mio-i-push">
                <rect
                    x="1"
                    y="21"
                    width="8"
                    height="14"
                    rx="2.5"
                    fill={YELLOW}
                />
                <path
                    d="M9 25h4M9 31h4"
                    strokeWidth="2.6"
                />
            </g>
            <g className="mio-i-push mio-i-mirror">
                <rect
                    x="39"
                    y="21"
                    width="8"
                    height="14"
                    rx="2.5"
                    fill={BLUE}
                />
                <path
                    d="M39 25h-4M39 31h-4"
                    strokeWidth="2.6"
                />
            </g>
            <path
                className="mio-i-blink"
                d="M24 4v6M16 8l3 4M32 8l-3 4"
                stroke={ORANGE}
            />
        </>
    ),
    // a leaf that grows branches: a data point with objects below it
    stateWithChildren: () => (
        <>
            <path
                d="M6 42C6 22 18 8 38 8c0 20-12 34-32 34z"
                fill={GREEN}
            />
            <path d="M6 42L30 18" />
            <g className="mio-i-swing">
                <path
                    d="M29 32l10 8M14.5 17.5L9 9"
                    strokeWidth="2.2"
                />
                <path
                    d="M39 40c4-1 7 1 8 4-4 1-7-1-8-4z"
                    fill={YELLOW}
                    strokeWidth="2"
                />
                <path
                    d="M9 9c-1-3 0-6 3-7 1 3 0 6-3 7z"
                    fill={YELLOW}
                    strokeWidth="2"
                />
            </g>
        </>
    ),
    // a name with strange characters
    invalidIds: () => (
        <g className="mio-i-swing">
            <path
                d="M4 13h28l11 11-11 11H4z"
                fill={YELLOW}
            />
            <circle
                cx="35"
                cy="24"
                r="2.2"
                fill={WHITE}
            />
            <text
                x="17.5"
                y="29"
                textAnchor="middle"
                fontSize="14"
                fontWeight="800"
                fontFamily="monospace"
                fill={RED}
                stroke="none"
            >
                #?!
            </text>
        </g>
    ),
    // a lamp that cannot be reached
    unreachable: () => (
        <>
            <path
                d={bulb}
                fill={PAPER}
                transform="translate(-4 2)"
            />
            <path
                d="M14 41h8M15 45h6"
                strokeWidth="2.4"
            />
            <g
                className="mio-i-blink"
                stroke={SKY}
            >
                <path d="M30 14a11 11 0 0 1 15 0M33 18a6 6 0 0 1 9 0" />
                <path d="M37.5 22.5v.1" />
            </g>
            <path
                d="M30 7l15 17"
                stroke={RED}
            />
        </>
    ),
    // a battery that is almost empty
    lowBattery: () => (
        <>
            <rect
                x="3"
                y="13"
                width="36"
                height="22"
                rx="4.5"
                fill={WHITE}
            />
            <rect
                x="39"
                y="19.5"
                width="5"
                height="9"
                rx="1.5"
                fill={GREY}
            />
            <rect
                className="mio-i-blink"
                x="7"
                y="17"
                width="7"
                height="14"
                rx="1.5"
                fill={RED}
                stroke="none"
            />
            <circle
                cx="22"
                cy="22"
                r="1.5"
                fill={OUT}
                stroke="none"
            />
            <circle
                cx="31"
                cy="22"
                r="1.5"
                fill={OUT}
                stroke="none"
            />
            <path
                d="M23 29q3.5-2.6 7 0"
                strokeWidth="2"
            />
        </>
    ),
    // a battery that is half empty, and the clock that runs for it
    batterySoon: () => (
        <>
            <rect
                x="3"
                y="17"
                width="33"
                height="22"
                rx="4.5"
                fill={WHITE}
            />
            <rect
                x="7"
                y="21"
                width="12"
                height="14"
                rx="1.5"
                fill={ORANGE}
                stroke="none"
            />
            <circle
                cx="34"
                cy="14"
                r="10"
                fill={YELLOW}
            />
            <g className="mio-i-turn">
                <circle
                    cx="34"
                    cy="14"
                    r="10"
                    fill="none"
                    stroke="none"
                />
                <path d="M34 14V8" />
            </g>
            <path d="M34 14h4" />
        </>
    ),
    // a switch that was flipped, and the clock that waits for the device to confirm it
    unconfirmed: () => (
        <>
            <rect
                x="3"
                y="23"
                width="30"
                height="16"
                rx="8"
                fill={WHITE}
            />
            <circle
                cx="25"
                cy="31"
                r="4.5"
                fill={GREEN}
            />
            <circle
                cx="34"
                cy="14"
                r="10"
                fill={YELLOW}
            />
            <g className="mio-i-turn">
                <circle
                    cx="34"
                    cy="14"
                    r="10"
                    fill="none"
                    stroke="none"
                />
                <path d="M34 14V8" />
            </g>
            <path d="M34 14h4" />
        </>
    ),
    // the bars of a radio signal: only the first is lit, and it flickers
    weakSignal: () => (
        <>
            {[0, 1, 2, 3].map(n => (
                <rect
                    key={n}
                    className={n ? undefined : 'mio-i-blink'}
                    x={5 + n * 10}
                    y={34 - n * 8}
                    width="7"
                    height={9 + n * 8}
                    rx="1.5"
                    fill={n ? GREY : ORANGE}
                    strokeWidth={n ? 2 : 2.5}
                />
            ))}
        </>
    ),
    // a sensor that is quiet as a mouse
    silent: () => (
        <>
            <path
                d="M8 9h32a4 4 0 0 1 4 4v15a4 4 0 0 1-4 4H23l-8 8v-8H8a4 4 0 0 1-4-4V13a4 4 0 0 1 4-4z"
                fill={WHITE}
            />
            {[15, 24, 33].map((x, n) => (
                <circle
                    key={x}
                    className={`mio-i-dot mio-i-dot${n}`}
                    cx={x}
                    cy="20.5"
                    r="2.8"
                    fill={STEEL}
                    stroke="none"
                />
            ))}
        </>
    ),
    // the door is open
    noAuth: () => (
        <>
            <path
                className="mio-i-lift"
                d="M32 23V12a7.5 7.5 0 0 0-15 0v3"
                strokeWidth="3.2"
            />
            <rect
                x="10"
                y="22"
                width="28"
                height="21"
                rx="4"
                fill={YELLOW}
            />
            <circle
                cx="24"
                cy="30.5"
                r="2.6"
                fill={OUT}
            />
            <path
                d="M24 32v5"
                strokeWidth="2.6"
            />
        </>
    ),
    // an old Node.js with a cracked shield
    nodeOld: () => (
        <>
            <path
                d="M21 6l14 8v16l-14 8-14-8V14z"
                fill={GREEN}
            />
            <path
                d="M21 6l-2 8 4 4-3 7"
                strokeWidth="2"
            />
            <g className="mio-i-shake">
                <path
                    d="M37 25l8 3v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10v-6z"
                    fill={WHITE}
                />
                <path
                    d="M37 28.5l-1.5 4.5 3 1.5-1.5 5"
                    stroke={RED}
                    strokeWidth="2"
                />
            </g>
        </>
    ),
    // a certificate with its seal, and an hourglass that runs out
    certificateExpiring: () => (
        <>
            <Certificate />
            <g className="mio-i-swing">
                <path
                    d="M31 25h12M31 45h12"
                    strokeWidth="2.4"
                />
                <path
                    d="M33 25c0 6 8 6 8 10s-8 4-8 10h8c0-6-8-6-8-10s8-4 8-10z"
                    fill={WHITE}
                />
                <path
                    d="M34.5 43.5h5l-2.5-3z"
                    fill={ORANGE}
                    strokeWidth="1.6"
                />
            </g>
        </>
    ),
    // the certificate has ended: its seal is broken
    certificateExpired: () => (
        <>
            <Certificate seal={RED} />
            <g className="mio-i-shake">
                <circle
                    cx="37"
                    cy="35"
                    r="8"
                    fill={RED}
                />
                <path
                    d="M34 32l6 6M40 32l-6 6"
                    stroke={WHITE}
                    strokeWidth="2.4"
                />
            </g>
        </>
    ),
    // a password on a postcard: everyone on its way can read it
    noHttps: () => (
        <>
            <rect
                x="5"
                y="11"
                width="38"
                height="26"
                rx="2.5"
                fill={PAPER}
            />
            <path
                d="M24 15v18"
                stroke={STEEL}
                strokeWidth="1.6"
            />
            <path
                d="M28 22h10M28 27h10M28 32h7"
                stroke={STEEL}
                strokeWidth="2"
            />
            <rect
                x="33"
                y="14"
                width="7"
                height="6"
                rx="1"
                fill={RED}
                strokeWidth="1.6"
            />
            <g className="mio-i-swing">
                <circle
                    cx="11.5"
                    cy="24"
                    r="4"
                    fill={YELLOW}
                />
                <path
                    d="M15.5 24H21M19 24v3.5"
                    strokeWidth="2.4"
                />
            </g>
        </>
    ),
    // the database is open like a fridge: everybody helps themselves
    databaseOpen: () => (
        <>
            <path
                d="M9 12v24c0 3 5 5.5 11 5.5s11-2.5 11-5.5V12"
                fill={BLUE}
            />
            <path
                d="M9 20c0 3 5 5.5 11 5.5s11-2.5 11-5.5M9 28c0 3 5 5.5 11 5.5s11-2.5 11-5.5"
                strokeWidth="2"
            />
            <ellipse
                cx="20"
                cy="12"
                rx="11"
                ry="5"
                fill={BLUE2}
            />
            <g className="mio-i-pulse">
                <path
                    d="M36 18a9 9 0 0 1 0 14M40 14a15 15 0 0 1 0 22"
                    stroke={ORANGE}
                    strokeWidth="2.6"
                />
            </g>
        </>
    ),
    // the key is under the doormat: every burglar looks there first
    defaultPassword: () => (
        <>
            <path
                d="M4 42l6-13h34l-6 13z"
                fill={CARD}
            />
            <path
                d="M12 33.5h28M9.5 38h28"
                stroke={CARD_DARK}
                strokeWidth="1.8"
            />
            <g className="mio-i-lift">
                <circle
                    cx="14"
                    cy="15"
                    r="6"
                    fill={YELLOW}
                />
                <circle
                    cx="14"
                    cy="15"
                    r="1.8"
                    fill={WHITE}
                />
                <path
                    d="M18.5 19L33 33.5M28 28.5l3.5-3.5M31.5 32l3-3"
                    strokeWidth="2.8"
                />
            </g>
        </>
    ),
    // an empty box, only a moth flies out
    noBackup: () => (
        <>
            <path
                d="M11 17h26l4 6H7z"
                fill={CARD_DARK}
            />
            <path
                d="M11 17L7 23l-5-6 4-6z"
                fill={CARD_LIGHT}
            />
            <path
                d="M37 17l4 6 5-6-4-6z"
                fill={CARD_LIGHT}
            />
            <rect
                x="7"
                y="23"
                width="34"
                height="19"
                rx="2"
                fill={CARD}
            />
            <g className="mio-i-flutter">
                <path
                    d="M23 8.5C19 3 12 3 13 8s7 5 10 3.5zM25 8.5C29 3 36 3 35 8s-7 5-10 3.5z"
                    fill="#efe4d0"
                    strokeWidth="1.8"
                />
                <path
                    d="M23 11.5c-3 1-6 3-4 5s4-2 4-3.5zM25 11.5c3 1 6 3 4 5s-4-2-4-3.5z"
                    fill="#e2d3b8"
                    strokeWidth="1.8"
                />
                <path
                    d="M24 6.5v9M23 6.5l-2-3M25 6.5l2-3"
                    strokeWidth="1.8"
                />
            </g>
        </>
    ),
    // a dusty box where a spider lives
    oldBackup: () => (
        <>
            <Box
                x={1}
                y={14}
            />
            <path
                d="M2 23l9 9M2 33a10 10 0 0 0 10-10M2 28a5 5 0 0 0 5-5"
                stroke="#6f8399"
                strokeWidth="1.5"
            />
            <g className="mio-i-dangle">
                <path
                    d="M43 -8v30"
                    strokeWidth="1.3"
                />
                <path
                    d="M40.5 22.5l-2.5-2M40.5 25.5l-2.5 2M45.5 22.5l2.5-2M45.5 25.5l2.5 2"
                    strokeWidth="1.6"
                />
                <circle
                    cx="43"
                    cy="24"
                    r="3"
                    fill={OUT}
                />
            </g>
        </>
    ),
    // a box that fell down
    failedBackup: () => (
        <>
            <Box
                x={3}
                y={8}
            />
            <path
                d="M10 37l4-4 3 3 4-4"
                strokeWidth="2"
            />
            <Badge
                x={37}
                y={36}
                color={RED}
            >
                <path d="M-3 -3l6 6M3 -3l-6 6" />
            </Badge>
        </>
    ),
    // a list with a ghost on it
    enumMissingMember: () => (
        <>
            <rect
                x="3"
                y="5"
                width="29"
                height="36"
                rx="4"
                fill={WHITE}
            />
            {[14, 22].map(y => (
                <g key={y}>
                    <circle
                        cx="9.5"
                        cy={y}
                        r="2.2"
                        fill={BLUE2}
                    />
                    <path
                        d={`M15 ${y}h11`}
                        strokeWidth="2.2"
                    />
                </g>
            ))}
            <path
                d="M9.5 30v.1M15 30h11"
                stroke={STEEL}
                strokeWidth="2.2"
                strokeDasharray="2.5 2.5"
            />
            <Ghost
                x={31}
                y={23}
                scale={1.05}
            />
        </>
    ),
    // nothing in the room, only tumbleweed rolls through
    enumEmpty: () => (
        <>
            <path
                d="M2 43h44"
                stroke={WOOD}
            />
            <circle
                cx="39"
                cy="40"
                r="2.2"
                fill="#efe4d0"
                stroke="none"
            />
            <circle
                cx="44"
                cy="38.5"
                r="1.6"
                fill="#efe4d0"
                stroke="none"
            />
            <path
                d="M2 25h6M1 31h5M3 37h4"
                stroke={STEEL}
                strokeWidth="2"
            />
            <g className="mio-i-roll">
                <path
                    d="M24 18c6 0 12 5 12 12s-5 12-12 12-12-4-12-11 5-13 12-13z"
                    fill="#f3e1bf"
                    stroke={WOOD}
                />
                <path
                    d="M14 25c5-3 13-1 19 6M13 34c6 3 15 2 22-4M19 20c-3 7-1 15 5 21M28 19c3 7 2 15-3 22M16 29l6 2 5-6 3 9-9 3 -4-5 9-6"
                    stroke={WOOD}
                    strokeWidth="1.7"
                />
            </g>
        </>
    ),
    // leftovers: only the bones are left
    orphanObjects: () => (
        <g className="mio-i-swing">
            <path
                d="M10 24l-7-7v14z"
                fill={WHITE}
            />
            <path d="M10 24h20" />
            <path
                d="M26 15q-3.5 9 0 18M20 16q-3 8 0 16M14 18q-2.5 6 0 12"
                strokeWidth="2.2"
            />
            <path
                d="M30 14c7 0 13 5 15 10-2 5-8 10-15 10-3 0-3-20 0-20z"
                fill={WHITE}
            />
            <path
                d="M35.5 20.5l3 3M38.5 20.5l-3 3"
                strokeWidth="1.8"
            />
        </g>
    ),
    // a box with a name on it that nobody here has
    namespaceNoAdapter: () => (
        <>
            <Box
                x={4}
                y={14}
            />
            <Badge
                x={38}
                y={13}
                color={ORANGE}
            >
                <path d="M-2.6 -2.4a2.6 2.6 0 1 1 3.4 2.5c-.8 .3-.8 .9-.8 1.6M0 4v.1" />
            </Badge>
        </>
    ),
    // a menu whose last entry leads nowhere
    obsoleteTab: () => (
        <>
            <rect
                x="5"
                y="7"
                width="32"
                height="34"
                rx="4"
                fill={WHITE}
            />
            <path
                d="M12 16h18M12 24h18"
                strokeWidth="2.6"
            />
            <path
                d="M12 32h10"
                strokeWidth="2.6"
                strokeDasharray="3 3"
            />
            <Badge
                x={37}
                y={35}
                color={ORANGE}
            >
                <path d="M-3 -3l6 6M3 -3l-6 6" />
            </Badge>
        </>
    ),
    // a package that nobody unpacked: it sleeps in its box
    adapterNoInstance: () => (
        <>
            <Box
                x={4}
                y={16}
            />
            <g
                className="mio-i-blink"
                strokeWidth="2"
            >
                <path d="M31 2h7l-7 8h7" />
                <path
                    d="M42 10h4l-4 4.5h4"
                    strokeWidth="1.6"
                />
            </g>
        </>
    ),
    // stairs with a missing step: the folder or channel between the objects
    missingParents: () => (
        <>
            <path
                d="M4 34h12v8H4z"
                fill={CARD}
            />
            <path
                d="M16 24h12v18H16z"
                stroke={STEEL}
                strokeWidth="2"
                strokeDasharray="3 3"
            />
            <path
                d="M28 14h16v28H28z"
                fill={CARD}
            />
            <path
                className="mio-i-blink"
                d="M22 29v5M22 38.5v.1"
                stroke={RED}
                strokeWidth="2.8"
            />
        </>
    ),
    // a box in the attic that nobody opened for a year: a cobweb on it
    unusedState: () => (
        <>
            <path
                d="M6 20h36v22H6z"
                fill={CARD}
            />
            <path
                d="M4 14h40v6H4z"
                fill={CARD_LIGHT}
            />
            <path
                d="M20 26h8"
                stroke={CARD_DARK}
                strokeWidth="2.4"
            />
            <g
                className="mio-i-swing"
                strokeWidth="1.4"
            >
                <path d="M44 14L33 4M44 14l-5 6M44 14l-14 1" />
                <path d="M38 8.5q-2 3 2 5M35 6q-3 5 3 8.5M41 11q-1 2 1 3" />
            </g>
        </>
    ),
    // a weight that is far too heavy for a data point
    bigValue: () => (
        <>
            <path
                d="M18 14a6 6 0 0 1 12 0"
                fill="none"
                strokeWidth="3"
            />
            <path
                className="mio-i-lift"
                d="M10 18h28l6 24H4z"
                fill={STEEL}
            />
            <path
                d="M14 30h20M12 36h24"
                stroke={WHITE}
                strokeWidth="2"
            />
        </>
    ),
    // a password on a sticky note at the fridge, and an eye that reads it
    plainSecret: () => (
        <>
            <path
                d="M4 8h28v26l-6 6H4z"
                fill={YELLOW}
            />
            <path
                d="M32 34h-6v6"
                fill="#e8b23f"
            />
            <circle
                cx="12"
                cy="18"
                r="4"
                fill={WHITE}
            />
            <path
                d="M16 18h11M23 18v4M26 18v3"
                strokeWidth="2.2"
            />
            <g className="mio-i-blink">
                <path
                    d="M28 34q8-9 16 0-8 9-16 0z"
                    fill={WHITE}
                />
                <circle
                    cx="36"
                    cy="34"
                    r="2.6"
                    fill={OUT}
                />
            </g>
        </>
    ),
    // a note for an instance that moved out
    customMissingInstance: () => (
        <>
            <path
                d="M4 6h28v23l-8 8H4z"
                fill={YELLOW}
            />
            <path
                d="M32 29h-8v8"
                fill="#e8b23f"
            />
            <path
                d={gear(17, 20, 8.5, 6.3, 7)}
                fill={WHITE}
                strokeWidth="2"
            />
            <circle
                cx="17"
                cy="20"
                r="2.4"
                strokeWidth="2"
            />
            <Ghost
                x={31}
                y={23}
                scale={1.05}
            />
        </>
    ),
    // values without a name: a ghost that still leaves footprints
    stateNoObject: () => (
        <>
            <path
                d="M6 40.5h4M15 36.5h4M24 40.5h4"
                strokeWidth="3"
            />
            <Ghost
                x={26}
                y={6}
                scale={1.4}
            />
        </>
    ),
    // an old value of js-controller on the instance: the same ghost, without new footprints
    legacyInstanceState: () => (
        <Ghost
            x={14}
            y={6}
            scale={1.4}
        />
    ),
};

/** A paw for what has no picture, e.g. a check of a newer admin */
function Paw(): React.JSX.Element {
    return (
        <>
            <path
                d="M24 25c6 0 11 6 11 11 0 4-3 6-6 6-2 0-3-1-5-1s-3 1-5 1c-3 0-6-2-6-6 0-5 5-11 11-11z"
                fill={BLUE}
            />
            {[
                [11, 21, 3.6],
                [18.5, 12.5, 3.8],
                [29.5, 12.5, 3.8],
                [37, 21, 3.6],
            ].map(([cx, cy, r]) => (
                <ellipse
                    key={cx}
                    cx={cx}
                    cy={cy}
                    rx={r}
                    ry={r * 1.2}
                    fill={BLUE}
                />
            ))}
        </>
    );
}

/** For what has no picture, without Mio: an "i" in a circle */
function Info(): React.JSX.Element {
    return (
        <>
            <circle
                cx="24"
                cy="24"
                r="17"
                fill={BLUE}
            />
            <path
                d="M24 22v11"
                strokeWidth="3.5"
            />
            <circle
                cx="24"
                cy="15.5"
                r="2.2"
                fill={OUT}
                stroke="none"
            />
        </>
    );
}

/** The area "Security" without Mio: a shield with a check mark */
function PlainShield(): React.JSX.Element {
    return (
        <>
            <path
                d="M24 4l17 6v11c0 11-7 18-17 23C14 39 7 32 7 21V10z"
                fill={BLUE}
            />
            <path
                d="M16 23l6 6 11-12"
                stroke={WHITE}
                strokeWidth="3.5"
            />
        </>
    );
}

/** The pictures of the areas */
const LENS_PICTURES: Record<Lens, () => React.JSX.Element> = {
    // a heart that beats
    running: () => (
        <g className="mio-i-beat">
            <path
                d="M24 41S5 30 5 17.5A9 9 0 0 1 24 13a9 9 0 0 1 19 4.5C43 30 24 41 24 41z"
                fill={PINK}
            />
            <path
                d="M9 24h7l3-6 4 11 3-8 2 3h11"
                stroke={WHITE}
                strokeWidth="2.6"
            />
        </g>
    ),
    // two gears
    config: () => (
        <>
            <g className="mio-i-turn">
                <path
                    d={gear(19, 28, 15, 11, 8)}
                    fill={GREY}
                />
                <circle
                    cx="19"
                    cy="28"
                    r="4.5"
                    fill={WHITE}
                />
            </g>
            <g className="mio-i-turn mio-i-back">
                <path
                    d={gear(36.5, 12.5, 9.5, 7, 6)}
                    fill={BLUE}
                />
                <circle
                    cx="36.5"
                    cy="12.5"
                    r="2.8"
                    fill={WHITE}
                />
            </g>
        </>
    ),
    // a lamp that shines
    devices: () => (
        <>
            <path
                d={bulb}
                fill={YELLOW}
                transform="translate(2 1)"
            />
            <path
                d="M20 40h8M21 44h6"
                strokeWidth="2.4"
            />
            <path
                className="mio-i-blink"
                d="M24 2v3M9 8l2 2M39 8l-2 2M4 21h3M41 21h3"
                stroke={ORANGE}
            />
        </>
    ),
    // a shield with Mio's paw
    security: () => (
        <>
            <path
                d="M24 4l17 6v11c0 11-7 18-17 23C14 39 7 32 7 21V10z"
                fill={BLUE}
            />
            <g
                transform="translate(12.5 11) scale(.48)"
                stroke="none"
            >
                <path
                    d="M24 25c6 0 11 6 11 11 0 4-3 6-6 6-2 0-3-1-5-1s-3 1-5 1c-3 0-6-2-6-6 0-5 5-11 11-11z"
                    fill={WHITE}
                />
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
                        fill={WHITE}
                    />
                ))}
            </g>
            <path
                className="mio-i-blink"
                d="M33 12l3 1"
                stroke={WHITE}
                strokeWidth="2.4"
            />
        </>
    ),
    // a life buoy: Mio has nine lives, ioBroker has a backup
    recovery: () => (
        <g className="mio-i-swing">
            <circle
                cx="24"
                cy="24"
                r="13"
                stroke={WHITE}
                strokeWidth="10"
            />
            <circle
                cx="24"
                cy="24"
                r="13"
                stroke={RED}
                strokeWidth="10"
                strokeDasharray="10.2 10.2"
                strokeDashoffset="5.1"
                strokeLinecap="butt"
            />
            <circle
                cx="24"
                cy="24"
                r="18"
            />
            <circle
                cx="24"
                cy="24"
                r="8"
            />
        </g>
    ),
    // a broom that sweeps
    tidy: () => (
        <>
            <circle
                cx="38"
                cy="41"
                r="2.4"
                fill="#efe4d0"
                stroke="none"
            />
            <circle
                cx="43"
                cy="38"
                r="1.7"
                fill="#efe4d0"
                stroke="none"
            />
            <g className="mio-i-sweep">
                <path
                    d="M35 3L23 24"
                    stroke={WOOD}
                    strokeWidth="3.4"
                />
                <path
                    d="M17 21l11 7-5 14c-6 1-13-3-16-9z"
                    fill={YELLOW}
                />
                <path
                    d="M16 26l9 5.5M12 33l6 3M18 34l3 6"
                    stroke="#d99a2b"
                    strokeWidth="1.8"
                />
            </g>
        </>
    ),
};

function Picture({ children, size }: { children: React.ReactNode; size: number | string }): React.JSX.Element {
    return (
        <svg
            className="mio-icon"
            viewBox="0 0 48 48"
            width={size}
            height={size}
            aria-hidden="true"
        >
            <g
                fill="none"
                stroke={OUT}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                {children}
            </g>
        </svg>
    );
}

/** The picture of a kind of finding, e.g. a battery for `lowBattery` */
export default function CheckIcon({ check, size = 40 }: { check: string; size?: number | string }): React.JSX.Element {
    const plain = useContext(FigureContext) !== 'mio';
    const Draw = CHECK_PICTURES[check] || (plain ? Info : Paw);
    return (
        <Picture size={size}>
            <Draw />
        </Picture>
    );
}

/** The picture of an area, e.g. a heart for "Operation" */
export function LensIcon({ lens, size = 36 }: { lens: Lens; size?: number | string }): React.JSX.Element {
    const plain = useContext(FigureContext) !== 'mio';
    const Draw = plain && lens === 'security' ? PlainShield : LENS_PICTURES[lens];
    return (
        <Picture size={size}>
            <Draw />
        </Picture>
    );
}

/** Mio's ball of yarn: nothing else to chase */
export function Yarn({ size = 72 }: { size?: number }): React.JSX.Element {
    return (
        <svg
            className="mio-icon"
            viewBox="0 0 64 64"
            width={size}
            height={size}
            aria-hidden="true"
        >
            <g
                fill="none"
                stroke={OUT}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M44 47c6 9 12 9 18 4" />
                <g className="mio-i-swing">
                    <circle
                        cx="28"
                        cy="32"
                        r="20"
                        fill={PINK}
                    />
                    <path
                        d="M11 25c10-6 25-6 34 5M9 36c12-5 27-3 37 6M19 14c-5 10-3 26 8 36M33 12c5 10 5 27-4 39"
                        stroke="#d9665b"
                        strokeWidth="2.2"
                    />
                </g>
            </g>
        </svg>
    );
}

/** The kinds of findings that have a picture of their own, for the tests */
export const PICTURED = Object.keys(CHECK_PICTURES);

/** A battery that shows how full it is: red below 15 %, a question mark if the device only says "low" */
export function Battery({ level, size = 44 }: { level: number | null; size?: number }): React.JSX.Element {
    const width = level === null ? 0 : Math.max(2, Math.min(100, level) * 0.28);
    return (
        <svg
            className="mio-icon"
            viewBox="0 0 48 30"
            width={size}
            height={(size * 30) / 48}
            aria-hidden="true"
        >
            <g
                fill="none"
                stroke={OUT}
                strokeWidth="2.5"
                strokeLinejoin="round"
            >
                <rect
                    x="2"
                    y="3"
                    width="38"
                    height="24"
                    rx="5"
                    fill={WHITE}
                />
                <rect
                    x="40"
                    y="10"
                    width="5"
                    height="10"
                    rx="1.5"
                    fill={GREY}
                />
                {level === null ? (
                    <text
                        x="21"
                        y="21"
                        textAnchor="middle"
                        fontSize="15"
                        fontWeight="800"
                        fill={RED}
                        stroke="none"
                    >
                        !
                    </text>
                ) : (
                    <rect
                        className="mio-i-blink"
                        x="7"
                        y="8"
                        width={width}
                        height="14"
                        rx="1.5"
                        fill={level < 15 ? RED : level < 40 ? ORANGE : GREEN}
                        stroke="none"
                    />
                )}
            </g>
        </svg>
    );
}
