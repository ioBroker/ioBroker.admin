/**
 * Iobix: the power button of the ioBroker logo with a face, gloves and sneakers. Who does not want the cat may choose
 * him in "What Mio checks"; he has the same poses and stands on the same ground as Mio (see `Cat.tsx`). The idea comes
 * from the ioBroker forum.
 */
import React, { useId } from 'react';
import { useChristmas } from '../Christmas/useChristmas';
import type { Pose } from './Cat';
import './cat.css';
import './iobi.css';

const OUTLINE = '#12263f';
const GLOVE = '#ffffff';
const SHOE = '#3d94dc';
/** The middle of the button */
const X = 85;
const Y = 56;

type HandShape = 'open' | 'point' | 'fist';

/** The fingers of a glove, as lines from the palm; the thumb comes first */
const FINGERS: Record<HandShape, string> = {
    open: 'M0 1L9 -3M-3 -3L-6 -13M0 -4L0 -15M3 -3L6 -13',
    point: 'M-1 1L6 -2M-2 -4L-2 -16',
    fist: 'M-1 2L5 5',
};

/** A glove at the end of an arm. The same lines twice, wide and dark below, give it an outline of its own shape */
function Hand({ shape, transform }: { shape: HandShape; transform: string }): React.JSX.Element {
    return (
        <g
            transform={transform}
            fill="none"
        >
            {[OUTLINE, GLOVE].map((color, n) => (
                <g
                    key={color}
                    stroke={color}
                    strokeWidth={n ? 4.6 : 9}
                >
                    <path d={FINGERS[shape]} />
                    <circle
                        r="4.6"
                        fill={color}
                    />
                </g>
            ))}
            {shape === 'open' ? null : (
                <path
                    d={shape === 'point' ? 'M1 -4.5v3M4 -3.5v3' : 'M-3 -5v4M0 -5.5v4M3 -5v4'}
                    stroke={OUTLINE}
                    strokeWidth="1.4"
                />
            )}
        </g>
    );
}

function Arm({ d }: { d: string }): React.JSX.Element {
    return (
        <>
            <path
                d={d}
                fill="none"
                stroke={OUTLINE}
                strokeWidth="7.5"
            />
            <path
                d={d}
                fill="none"
                stroke="#3a5573"
                strokeWidth="2.4"
            />
        </>
    );
}

/** A leg from the hip (0, 0) with its shoe; `out` turns the shoe to the right */
function Leg({ out }: { out: boolean }): React.JSX.Element {
    return (
        <g transform={out ? undefined : 'scale(-1 1)'}>
            <path
                d="M0 -4V13"
                stroke={OUTLINE}
                strokeWidth="8.5"
            />
            <path
                d="M0 -4V8"
                stroke="#3a5573"
                strokeWidth="3.4"
            />
            <path
                d="M0 11V15"
                stroke={GLOVE}
                strokeWidth="5"
            />
            <path
                d="M-6.5 14Q0 11.5 5.5 14L8 18.5Q18 19 19 26V29H-7.5Q-8.5 21 -6.5 14Z"
                fill={SHOE}
                strokeWidth="2.4"
            />
            {/* the sole and the toe cap */}
            <path
                d="M10.5 28.5Q10 21.5 14 20.2Q18.4 22 18.9 26V29H-7.6V26H10.4"
                fill={GLOVE}
                strokeWidth="1.8"
            />
            <path
                d="M3 17.5L7.5 16M5 20.5L10 18.6"
                stroke={GLOVE}
                strokeWidth="1.9"
            />
        </g>
    );
}

/** What each pose shows in the face: the eyes look to `look`, the eyebrows and the mouth */
const FACES: Record<
    Pose,
    { look: [number, number]; brows: string; mouth: 'smile' | 'asleep' | 'laugh' | 'oh' | 'hm' | 'talk' }
> = {
    sitting: { look: [0, 0], brows: 'M65 38Q71 33 77 36M93 36Q99 33 105 38', mouth: 'smile' },
    icon: { look: [0, 0], brows: '', mouth: 'smile' },
    walking: { look: [2, 0], brows: 'M66 38Q72 33 78 36M94 36Q100 33 106 38', mouth: 'smile' },
    sleeping: { look: [0, 0], brows: '', mouth: 'asleep' },
    happy: { look: [0, 0], brows: 'M64 36Q71 30 77 34M93 34Q99 30 106 36', mouth: 'laugh' },
    alert: { look: [0, -0.5], brows: 'M64 35Q70 29 77 33M93 33Q100 29 106 35', mouth: 'oh' },
    listening: { look: [2.4, 0], brows: 'M65 37Q71 33 77 36M93 34Q99 30 105 35', mouth: 'smile' },
    thinking: { look: [2, -3], brows: 'M65 39Q71 38 77 41M93 34Q99 29 106 34', mouth: 'hm' },
    speaking: { look: [0, 0], brows: 'M65 37Q71 32 77 35M93 35Q99 32 105 37', mouth: 'talk' },
};

const MOUTHS = {
    smile: 'M74 66Q85 77 96 66',
    hm: 'M78 70Q85 66 92 69',
    asleep: 'M79 67Q85 72 91 67',
};

function Face({ pose }: { pose: Pose }): React.JSX.Element {
    const { look, brows, mouth } = FACES[pose];
    const icon = pose === 'icon';
    return (
        // turned a little to where he walks
        <g transform={pose === 'walking' ? 'translate(5 0)' : undefined}>
            {brows ? (
                <path
                    d={brows}
                    fill="none"
                    strokeWidth="2.6"
                />
            ) : null}
            {[73, 97].map(x => (
                <g
                    key={x}
                    transform={`translate(${x} 51)`}
                >
                    {pose === 'sleeping' || (pose === 'happy' && x > X) ? (
                        // asleep, and a wink when he is happy
                        <path
                            d={pose === 'happy' ? 'M-7 2Q0 -6 7 2' : 'M-7 0Q0 6 7 0'}
                            fill="none"
                            strokeWidth="2.8"
                        />
                    ) : (
                        <g className="eyes">
                            <ellipse
                                rx={icon ? 8.5 : 7.6}
                                ry={icon ? 10.5 : 9.4}
                                fill="#fff"
                                strokeWidth="2"
                            />
                            <g
                                className="pupil"
                                stroke="none"
                            >
                                <ellipse
                                    cx={look[0]}
                                    cy={1 + look[1]}
                                    rx={icon ? 5 : 4}
                                    ry={icon ? 6.5 : 5.4}
                                    fill={OUTLINE}
                                />
                                <circle
                                    cx={look[0] - 1.4}
                                    cy={look[1] - 1.4}
                                    r="1.7"
                                    fill="#fff"
                                />
                            </g>
                        </g>
                    )}
                </g>
            ))}
            {mouth === 'smile' || mouth === 'hm' || mouth === 'asleep' ? (
                <path
                    d={MOUTHS[mouth]}
                    fill="none"
                    strokeWidth={icon ? 3.4 : 2.6}
                />
            ) : null}
            {mouth === 'laugh' ? (
                <>
                    <path
                        d="M71 64Q85 69 99 64Q98 80 85 80Q72 80 71 64Z"
                        fill="#7c1f2e"
                        strokeWidth="2.2"
                    />
                    <path
                        d="M73.5 65.8Q85 69.5 96.5 65.8Q96 69 85 69.8Q74 69 73.5 65.8Z"
                        fill="#fff"
                        stroke="none"
                    />
                    <path
                        d="M78 77Q85 71.5 92 77Q85 80.5 78 77Z"
                        fill="#f2606c"
                        stroke="none"
                    />
                </>
            ) : null}
            {mouth === 'oh' || mouth === 'talk' ? (
                <ellipse
                    className="mouth"
                    cx={X}
                    cy="71"
                    rx={mouth === 'oh' ? 4.6 : 6.5}
                    ry={mouth === 'oh' ? 6 : 5.5}
                    fill="#a32738"
                    strokeWidth="2.2"
                />
            ) : null}
        </g>
    );
}

/** The power button itself: the rim, the white ring with its gap, the bar and the blue face */
function PowerButton({ id, pose, hat }: { id: string; pose: Pose; hat: boolean }): React.JSX.Element {
    const asleep = pose === 'sleeping';
    // on standby, the light is dimmed
    const light = asleep ? '#b9d3ea' : '#ffffff';
    const ring = `M${X + 17} 24.3A36 36 0 1 1 ${X - 17} 24.3`;
    return (
        <>
            <circle
                cx={pose === 'walking' ? X - 5 : X + 5}
                cy={Y + 2}
                r="45"
                fill="#143a68"
            />
            <circle
                cx={X}
                cy={Y}
                r="45.5"
                fill={`url(#${id}-rim)`}
            />
            <path
                d="M47 45Q52 30 64 22"
                fill="none"
                stroke="#8cc4f2"
                strokeWidth="3"
                opacity=".75"
            />
            <circle
                cx={X}
                cy={Y + 1}
                r="29.5"
                fill={`url(#${id}-face)`}
                strokeWidth="2.2"
            />
            <path
                d={ring}
                fill="none"
                strokeWidth="8.6"
            />
            <path
                d={ring}
                fill="none"
                stroke={light}
                strokeWidth="5"
            />
            <path
                d={`M${X} 16.5V31`}
                strokeWidth="10.6"
            />
            <path
                className={asleep ? 'iobi-standby' : undefined}
                d={`M${X} 16.5V31`}
                stroke={asleep ? '#ffb13b' : light}
                strokeWidth="6.6"
            />
            <Face pose={pose} />
            {hat ? (
                <g
                    className="mio-hat"
                    strokeWidth="2.5"
                >
                    <path
                        d="M81 5C70 -13 52 -14 39 -7C27 0 22 14 24 31C30 24 37 20 46 20Z"
                        fill="#d32f2f"
                    />
                    <path
                        d="M66 -5Q56 -10 45 -5"
                        stroke="#f07c7c"
                        strokeWidth="3"
                        fill="none"
                    />
                    <path
                        d="M43 17Q58 2 81 -1Q86 0 86 5T81 11Q63 13 50 27Q45 29 42 25T43 17Z"
                        fill="#f7f7f7"
                    />
                    <circle
                        cx="24"
                        cy="34"
                        r="6.5"
                        fill="#f7f7f7"
                    />
                </g>
            ) : null}
        </>
    );
}

/** The arms of each pose: the path of the arm, the glove at its end and whether it moves */
const ARMS: Partial<Record<Pose, { d: string; hand: HandShape; at: string; wave?: boolean }[]>> = {
    sitting: [
        { d: 'M41 70Q24 74 17 60', hand: 'open', at: 'translate(14 52) rotate(-20) scale(-1 1)', wave: true },
        { d: 'M130 68Q144 74 135 88', hand: 'fist', at: 'translate(131 91) rotate(20)' },
    ],
    happy: [
        { d: 'M42 62Q28 60 24 44', hand: 'open', at: 'translate(22 36) rotate(-16) scale(-1 1)' },
        { d: 'M129 62Q143 60 147 44', hand: 'open', at: 'translate(149 36) rotate(16)' },
    ],
    alert: [
        { d: 'M41 68Q26 70 24 53', hand: 'point', at: 'translate(23 46) scale(-1 1)' },
        { d: 'M130 68Q144 74 135 88', hand: 'fist', at: 'translate(131 91) rotate(20)' },
    ],
    thinking: [
        { d: 'M42 76Q20 74 27 48', hand: 'fist', at: 'translate(37 35) rotate(-120)' },
        { d: 'M130 68Q144 74 135 88', hand: 'fist', at: 'translate(131 91) rotate(20)' },
    ],
    listening: [
        { d: 'M41 68Q27 74 36 88', hand: 'fist', at: 'translate(40 91) rotate(-20)' },
        { d: 'M129 72Q148 70 143 52', hand: 'open', at: 'translate(139 44) rotate(-22)' },
    ],
    speaking: [
        { d: 'M41 68Q27 72 23 60', hand: 'open', at: 'translate(19 53) rotate(-34) scale(-1 1)', wave: true },
        { d: 'M130 68Q144 72 148 60', hand: 'open', at: 'translate(151 53) rotate(34)' },
    ],
    sleeping: [
        { d: 'M42 70Q30 78 33 90', hand: 'fist', at: 'translate(34 95)' },
        { d: 'M129 70Q142 78 139 90', hand: 'fist', at: 'translate(138 95)' },
    ],
};

function Arms({ pose }: { pose: Pose }): React.JSX.Element {
    return (
        <>
            {(ARMS[pose] || []).map(({ d, hand, at, wave }) => (
                <g
                    key={d}
                    className={wave ? 'iobi-wave' : undefined}
                >
                    <Arm d={d} />
                    <Hand
                        shape={hand}
                        transform={at}
                    />
                </g>
            ))}
        </>
    );
}

export default function Iobix({ pose }: { pose: Pose }): React.JSX.Element {
    const id = useId();
    const walking = pose === 'walking';
    const asleep = pose === 'sleeping';
    const icon = pose === 'icon';
    // In the Christmas time he wears a hat, as Mio does
    const festive = useChristmas().active;
    // a hand at his head, or beside the hat, is in front of it
    const armsInFront = pose === 'thinking' || (festive && !asleep);

    return (
        <svg
            className={`mio-figure iobi mio-${pose}`}
            aria-hidden="true"
            viewBox={icon ? '34 7 107 98' : '0 0 170 138'}
        >
            <defs>
                <linearGradient
                    id={`${id}-rim`}
                    x2=".6"
                    y2="1"
                >
                    <stop stopColor="#4189cf" />
                    <stop
                        offset=".5"
                        stopColor="#2565aa"
                    />
                    <stop
                        offset="1"
                        stopColor="#194a86"
                    />
                </linearGradient>
                <linearGradient
                    id={`${id}-face`}
                    x2=".3"
                    y2="1"
                >
                    <stop stopColor={asleep ? '#7fb8d8' : '#8fe3f8'} />
                    <stop
                        offset="1"
                        stopColor={asleep ? '#3f86b4' : '#2f9ad6'}
                    />
                </linearGradient>
            </defs>
            {icon ? null : (
                <ellipse
                    cx="85"
                    cy="131"
                    rx={asleep ? 52 : 40}
                    ry="4.5"
                    fill="#291619"
                    opacity=".19"
                />
            )}
            <g
                stroke={OUTLINE}
                strokeWidth="2.8"
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="none"
            >
                {walking
                    ? [96, 76].map((x, n) => (
                          <g
                              key={x}
                              transform={`translate(${x} 101)`}
                          >
                              <g className={n ? 'stride' : 'stride opposite'}>
                                  <Leg out />
                              </g>
                          </g>
                      ))
                    : null}
                {icon || walking || asleep ? null : (
                    <>
                        <g transform="translate(69 101)">
                            <Leg out={false} />
                        </g>
                        <g transform="translate(101 101)">
                            <Leg out />
                        </g>
                    </>
                )}
                {walking ? (
                    <g transform="translate(116 66)">
                        <g className="stride">
                            <Arm d="M0 0Q12 8 14 22" />
                            <Hand
                                shape="fist"
                                transform="translate(15 26)"
                            />
                        </g>
                    </g>
                ) : null}
                {/* asleep he sits on the ground */}
                <g transform={asleep ? 'translate(0 25)' : undefined}>
                    <g className="head">
                        {armsInFront ? null : <Arms pose={pose} />}
                        <PowerButton
                            id={id}
                            pose={pose}
                            hat={festive}
                        />
                        {armsInFront ? <Arms pose={pose} /> : null}
                    </g>
                </g>
                {asleep ? (
                    // the soles of his shoes
                    <>
                        {[62, 108].map(x => (
                            <g
                                key={x}
                                transform={`translate(${x} 122)`}
                            >
                                <path
                                    d="M-10 8V-2Q-10 -11 0 -11T10 -2V8Z"
                                    fill={SHOE}
                                    strokeWidth="2.4"
                                />
                                <path
                                    d="M-10 8V1Q-8 -4 0 -4T10 1V8Z"
                                    fill={GLOVE}
                                    strokeWidth="1.8"
                                />
                            </g>
                        ))}
                    </>
                ) : null}
                {walking ? (
                    <g transform="translate(50 72)">
                        <g className="stride opposite">
                            <Arm d="M0 0Q2 12 -4 22" />
                            <Hand
                                shape="fist"
                                transform="translate(-5 26)"
                            />
                        </g>
                    </g>
                ) : null}
            </g>
            {pose === 'alert' ? (
                <g
                    className="iobi-alarm"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path
                        d="M137 12l-7 -5M135 24l-8 0M163 14l5 -5M163 26l6 2"
                        stroke="#ffa726"
                        strokeWidth="3.4"
                    />
                    <path
                        d="M145 4L157 6L151 27H146Z"
                        fill="#38a8e0"
                        stroke={OUTLINE}
                        strokeWidth="2.4"
                    />
                    <circle
                        cx="147.5"
                        cy="35.5"
                        r="4"
                        fill="#38a8e0"
                        stroke={OUTLINE}
                        strokeWidth="2.4"
                    />
                </g>
            ) : null}
            {pose === 'listening' ? (
                <g
                    fill="none"
                    stroke="#3184c4"
                    strokeWidth="4"
                    strokeLinecap="round"
                >
                    {['M153 26q6 9 0 18', 'M161 20q10 15 0 30'].map((d, n) => (
                        <path
                            key={d}
                            className="mio-wave"
                            style={{ animationDelay: `${n * 0.3}s` }}
                            d={d}
                        />
                    ))}
                </g>
            ) : null}
            {pose === 'thinking' ? (
                <g
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    {[
                        [137, 24, 0.62],
                        [153, 14, 1],
                    ].map(([x, y, scale], n) => (
                        <g
                            key={n}
                            transform={`translate(${x} ${y}) scale(${scale})`}
                        >
                            <g
                                className="mio-dot"
                                style={{ animationDelay: `${n * 0.4}s` }}
                            >
                                {[OUTLINE, '#38a8e0'].map((color, layer) => (
                                    <path
                                        key={color}
                                        d="M-7 -5Q-6 -13 1 -13T8 -6Q8 -1 1 1V6M1 14V14.5"
                                        stroke={color}
                                        strokeWidth={layer ? 5 : 9}
                                    />
                                ))}
                            </g>
                        </g>
                    ))}
                </g>
            ) : null}
            {pose === 'happy' ? (
                <path
                    className="iobi-alarm"
                    d="M133 8l3 -7M146 13l7 -6M37 8l-3 -7M24 13l-7 -6"
                    fill="none"
                    stroke="#ffa726"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                />
            ) : null}
            {asleep ? (
                <path
                    d="M137 38h9L137 49h9M150 16h14L150 32h14"
                    stroke="#52b5ec"
                    strokeWidth="4.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                />
            ) : null}
        </svg>
    );
}
