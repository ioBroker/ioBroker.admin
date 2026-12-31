/**
 * Draws a diagram of the documentation (#3886) as SVG for the HTML file: where a device is used. The backend writes the
 * diagrams as Mermaid, see `src/lib/documentationDiagram.ts`. Only this one form is read here, so the HTML needs neither
 * a script nor a library.
 *
 * Three columns: the places by instance, the aliases, the device. Every arrow starts in a row of its own with its text
 * above it, so nothing overlaps.
 */
import React, { type JSX } from 'react';

interface Arrow {
    from: string;
    /** The key of an alias or `d`, the device */
    to: string;
    label: string;
    dashed: boolean;
}

export interface Diagram {
    groups: { title: string; places: { key: string; text: string }[] }[];
    aliases: { key: string; text: string }[];
    device: string;
    arrows: Arrow[];
}

const FONT_SIZE = 13;
const FONT = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif';
const LINE = 17;
const PAD = 8;
const GAP = 10;
const TITLE = 24;
const PLACE_WIDTH = 270;
const LABEL_WIDTH = 170;
const ALIAS_WIDTH = 250;
const DEVICE_WIDTH = 190;
/** For the curve of an arrow */
const CURVE = 60;

/** Read a diagram of the backend, `null` if it has another form */
export function parseDiagram(code: string): Diagram | null {
    const text = (label: string): string =>
        label.replace(/#(\d+);/g, (_match, char: string) => String.fromCharCode(Number(char)));
    const diagram: Diagram = { groups: [], aliases: [], device: '', arrows: [] };
    const lines = code.trim().split('\n');
    if (lines.shift() !== 'flowchart LR') {
        return null;
    }
    for (const line of lines.map(item => item.trim())) {
        let match: RegExpExecArray | null;
        if ((match = /^subgraph s\d+\["([^"]*)"]$/.exec(line))) {
            diagram.groups.push({ title: text(match[1]), places: [] });
        } else if ((match = /^(p\d+)\["([^"]*)"]$/.exec(line)) && diagram.groups.length) {
            diagram.groups[diagram.groups.length - 1].places.push({ key: match[1], text: text(match[2]) });
        } else if ((match = /^(a\d+)\(\["([^"]*)"]\)$/.exec(line))) {
            diagram.aliases.push({ key: match[1], text: text(match[2]) });
        } else if ((match = /^d\[\["([^"]*)"]]$/.exec(line))) {
            diagram.device = text(match[1]);
        } else if ((match = /^(p\d+) (-->|-\.->)\|"([^"]*)"\| (d|a\d+)$/.exec(line))) {
            diagram.arrows.push({ from: match[1], to: match[4], label: text(match[3]), dashed: match[2] !== '-->' });
        } else if (line !== 'end' && !/^a\d+ --> d$/.test(line)) {
            return null;
        }
    }
    return diagram.groups.length && diagram.arrows.length ? diagram : null;
}

let context: CanvasRenderingContext2D | null | undefined;
function widthOf(text: string): number {
    context ??= document.createElement('canvas').getContext('2d');
    if (!context) {
        return text.length * FONT_SIZE * 0.6;
    }
    context.font = `${FONT_SIZE}px ${FONT}`;
    // another computer may have another font
    return context.measureText(text).width * 1.06;
}

/** Break a text into lines: at spaces, and a word that is too long (an ID) at its dots, else where the line ends */
function wrap(text: string, width: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (widthOf(next) <= width) {
            line = next;
            continue;
        }
        if (line) {
            lines.push(line);
        }
        line = '';
        for (const part of word.split(/(?<=[._-])/)) {
            if (line && widthOf(line + part) > width) {
                lines.push(line);
                line = '';
            }
            for (const char of part) {
                if (line && widthOf(line + char) > width) {
                    lines.push(line);
                    line = '';
                }
                line += char;
            }
        }
    }
    return [...lines, line];
}

interface Box {
    key: string;
    lines: string[];
    y: number;
    height: number;
}

const heightOf = (lines: string[]): number => lines.length * LINE + 2 * PAD;

function Lines(props: { x: number; y: number; lines: string[]; anchor?: 'middle'; color?: string }): JSX.Element {
    const { x, y, lines, anchor, color } = props;
    return (
        <text
            textAnchor={anchor}
            fill={color || '#1c2733'}
        >
            {lines.map((line, i) => (
                <tspan
                    key={i}
                    x={x}
                    y={y + i * LINE + FONT_SIZE}
                >
                    {line}
                </tspan>
            ))}
        </text>
    );
}

export default function DocumentationDiagram({ diagram }: { diagram: Diagram }): JSX.Element {
    const { groups, aliases, device, arrows } = diagram;

    // the places with a row for every arrow
    let y = 1;
    const places: Box[] = [];
    const frames: { title: string; y: number; height: number }[] = [];
    const rows: (Arrow & { y: number; lines: string[] })[] = [];
    for (const group of groups) {
        const top = y;
        y += TITLE;
        for (const place of group.places) {
            const lines = wrap(place.text, PLACE_WIDTH - 2 * PAD);
            const ofPlace = arrows
                .filter(arrow => arrow.from === place.key)
                .map(arrow => ({ ...arrow, lines: wrap(arrow.label, LABEL_WIDTH - PAD) }));
            const rowsHeight = ofPlace.reduce((sum, row) => sum + row.lines.length * LINE + PAD, 0);
            const height = Math.max(heightOf(lines), rowsHeight + 4);
            places.push({ key: place.key, lines, y, height });
            let rowY = y + (height - rowsHeight) / 2;
            for (const row of ofPlace) {
                rowY += row.lines.length * LINE + PAD;
                rows.push({ ...row, y: rowY - PAD / 2 });
            }
            y += height + GAP;
        }
        frames.push({ title: group.title, y: top, height: y - top });
        y += GAP;
    }
    let height = y - GAP;

    // the aliases, each near the middle of its arrows. What goes past them to the device gets a place between them
    const meanOf = (to: string): number => {
        const ofTarget = rows.filter(row => row.to === to);
        return ofTarget.reduce((sum, row) => sum + row.y, 0) / (ofTarget.length || 1);
    };
    const direct = rows.filter(row => row.to === 'd');
    const targets: (Box & { mean: number })[] = aliases.map(({ key, text }) => {
        const lines = wrap(text, ALIAS_WIDTH - 4 * PAD);
        return { key, lines, y: 0, height: heightOf(lines), mean: meanOf(key) };
    });
    if (aliases.length && direct.length) {
        targets.push({ key: 'd', lines: [], y: 0, height: 2, mean: meanOf('d') });
    }
    targets.sort((a, b) => a.mean - b.mean);
    let free = 1;
    for (const target of targets) {
        target.y = Math.max(free, target.mean - target.height / 2);
        free = target.y + target.height + GAP;
    }
    // too low: move up as far as needed
    let limit = Math.max(
        height,
        targets.reduce((sum, target) => sum + target.height + GAP, 0),
    );
    height = limit;
    for (const target of [...targets].reverse()) {
        target.y = Math.min(target.y, limit - target.height - 1);
        limit = target.y - GAP;
    }

    const deviceLines = wrap(device, DEVICE_WIDTH - 2 * PAD);
    const deviceHeight = heightOf(deviceLines);
    height = Math.max(height, deviceHeight + 2);
    const deviceY = Math.min(
        Math.max(
            1,
            (targets.length ? targets.reduce((sum, t) => sum + t.y + t.height / 2, 0) / targets.length : meanOf('d')) -
                deviceHeight / 2,
        ),
        height - deviceHeight - 1,
    );
    const placeX = GAP;
    const rowX = placeX + PLACE_WIDTH;
    const labelX = rowX + GAP + PAD;
    const curveX = labelX + LABEL_WIDTH;
    const aliasX = curveX + CURVE;
    const deviceX = targets.length ? aliasX + ALIAS_WIDTH + CURVE : aliasX;
    const width = deviceX + DEVICE_WIDTH + 1;
    const deviceMiddle = deviceY + deviceHeight / 2;

    const line = (fromX: number, fromY: number, toX: number, toY: number): string =>
        `C ${(fromX + toX) / 2} ${fromY}, ${(fromX + toX) / 2} ${toY}, ${toX} ${toY}`;
    const head = (x: number, middle: number): JSX.Element => (
        <path
            key={`${x}/${middle}`}
            d={`M ${x} ${middle} l -9 -4.5 v 9 z`}
            fill="#5a6b7a"
        />
    );
    const stroke = (dashed: boolean): React.SVGProps<SVGPathElement> => ({
        fill: 'none',
        stroke: '#5a6b7a',
        strokeWidth: 1.3,
        strokeDasharray: dashed ? '4 3' : undefined,
    });

    return (
        <svg
            role="img"
            aria-label={device}
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            fontFamily={FONT}
            fontSize={FONT_SIZE}
        >
            {frames.map((frame, i) => (
                <g key={i}>
                    <rect
                        x={1}
                        y={frame.y}
                        width={PLACE_WIDTH + 2 * GAP - 2}
                        height={frame.height}
                        rx={6}
                        fill="#f5f8fa"
                        stroke="#ccd5dd"
                    />
                    <Lines
                        x={placeX}
                        y={frame.y + 4}
                        lines={[frame.title]}
                        color="#5a6b7a"
                    />
                </g>
            ))}
            {rows.map((row, i) => {
                const target = targets.find(item => item.key === row.to);
                const x = target ? aliasX : deviceX;
                const middle = target ? target.y + target.height / 2 : deviceMiddle;
                return (
                    <g key={i}>
                        <path
                            d={`M ${rowX} ${row.y} H ${curveX} ${line(curveX, row.y, x, middle)}`}
                            {...stroke(row.dashed)}
                        />
                        <Lines
                            x={labelX}
                            y={row.y - row.lines.length * LINE - 1}
                            lines={row.lines}
                        />
                    </g>
                );
            })}
            {targets.map(target => {
                const middle = target.y + target.height / 2;
                const isAlias = target.key !== 'd';
                const fromX = isAlias ? aliasX + ALIAS_WIDTH : aliasX;
                return (
                    <g key={target.key}>
                        <path
                            d={`M ${fromX} ${middle} H ${aliasX + ALIAS_WIDTH} ${line(aliasX + ALIAS_WIDTH, middle, deviceX, deviceMiddle)}`}
                            {...stroke(!isAlias && direct.every(row => row.dashed))}
                        />
                        {isAlias ? (
                            <>
                                <rect
                                    x={aliasX}
                                    y={target.y}
                                    width={ALIAS_WIDTH}
                                    height={target.height}
                                    rx={16}
                                    fill="#fff"
                                    stroke="#3399cc"
                                />
                                <Lines
                                    x={aliasX + ALIAS_WIDTH / 2}
                                    y={target.y + PAD}
                                    lines={target.lines}
                                    anchor="middle"
                                />
                                {head(aliasX, middle)}
                            </>
                        ) : null}
                    </g>
                );
            })}
            {places.map(place => (
                <g key={place.key}>
                    <rect
                        x={placeX}
                        y={place.y}
                        width={PLACE_WIDTH}
                        height={place.height}
                        rx={4}
                        fill="#fff"
                        stroke="#8fa3b3"
                    />
                    <Lines
                        x={placeX + PAD}
                        y={place.y + (place.height - place.lines.length * LINE) / 2}
                        lines={place.lines}
                    />
                </g>
            ))}
            <rect
                x={deviceX}
                y={deviceY}
                width={DEVICE_WIDTH}
                height={deviceHeight}
                rx={4}
                fill="#e3f1f9"
                stroke="#3399cc"
                strokeWidth={2}
            />
            <Lines
                x={deviceX + DEVICE_WIDTH / 2}
                y={deviceY + PAD}
                lines={deviceLines}
                anchor="middle"
            />
            {head(deviceX - 1, deviceMiddle)}
        </svg>
    );
}
