import React, { useId } from 'react';
import { useChristmas } from '../Christmas/useChristmas';
import './cat.css';

/** `listening`, `thinking` and `speaking`: while the user talks with Mio */
export type Pose =
    'walking' | 'sitting' | 'sleeping' | 'happy' | 'alert' | 'icon' | 'listening' | 'thinking' | 'speaking';

/** The colors of Mio's fur, outline and eyes */
const PALETTES = {
    orange: {
        fur: ['#ffcd76', '#ffa443', '#ef8031'],
        outline: '#552e26',
        stripe: '#c96229',
        cream: '#fff3d9',
        legBack: '#cd692e',
        legFront: '#fca345',
        paw: '#ffb356',
        iris: '#36a6aa',
    },
    blue: {
        fur: ['#9fd6f5', '#5aaee0', '#3184c4'],
        outline: '#173b5e',
        stripe: '#235f96',
        cream: '#eef8ff',
        legBack: '#2f78b6',
        legFront: '#62b4e6',
        paw: '#72bde9',
        iris: '#f2b632',
    },
};
const colors = PALETTES.blue;

export default function Cat({ pose }: { pose: Pose }): React.JSX.Element {
    const id = useId();
    const fur = `url(#${id}-fur)`;
    const walking = pose === 'walking';
    const asleep = pose === 'sleeping';
    const cream = colors.cream;
    const stripe = colors.stripe;
    const head = walking ? 'translate(56 19) scale(.84)' : asleep ? 'translate(14 55) scale(.82)' : 'translate(28 2)';
    // In the Christmas time Mio wears a hat, and a scarf while sitting
    const festive = useChristmas().active;
    const scarf = festive && !walking && !asleep && pose !== 'icon';

    return (
        <svg
            className={`mio-figure mio-${pose}`}
            aria-hidden="true"
            viewBox={pose === 'icon' ? '26 1 108 95' : '0 0 170 138'}
        >
            <defs>
                <linearGradient
                    id={`${id}-fur`}
                    x2="0"
                    y2="1"
                >
                    <stop stopColor={colors.fur[0]} />
                    <stop
                        offset=".58"
                        stopColor={colors.fur[1]}
                    />
                    <stop
                        offset="1"
                        stopColor={colors.fur[2]}
                    />
                </linearGradient>
            </defs>
            {pose !== 'icon' ? (
                <ellipse
                    cx="85"
                    cy="130"
                    rx="68"
                    ry="5"
                    fill="#291619"
                    opacity=".19"
                />
            ) : null}
            <g
                stroke={colors.outline}
                strokeWidth="3"
                strokeLinejoin="round"
                strokeLinecap="round"
                fill={fur}
            >
                {walking ? (
                    <>
                        <path
                            className="tail"
                            d="M47 95C7 102 0 60 17 42Q28 33 31 44C34 51 24 54 25 64Q25 80 50 78Z"
                        />
                        {[0, 1, 2, 3].map(n => (
                            <g
                                key={n}
                                transform={`translate(${[51, 105, 45, 99][n]} 93)`}
                            >
                                <g className={n === 0 || n === 3 ? 'stride' : 'stride opposite'}>
                                    <path
                                        d="M-9 0L-7 30Q-3 38 11 35Q21 31 10 24L9 0Z"
                                        fill={n < 2 ? colors.legBack : colors.legFront}
                                    />
                                    <path
                                        d="M-5 26Q3 20 12 27Q19 35 -4 33Z"
                                        stroke="none"
                                        fill={cream}
                                    />
                                </g>
                            </g>
                        ))}
                        <path d="M31 102C21 60 62 60 92 64Q129 67 120 102Q114 121 79 110Q61 107 49 112Q33 115 31 102Z" />
                        <path
                            fill={stripe}
                            stroke="none"
                            d="M46 69Q46 85 60 88L55 66M65 65Q65 78 79 84L74 65"
                        />
                    </>
                ) : asleep ? (
                    <path d="M43 120Q28 69 92 62Q154 53 154 104Q152 132 107 128Z" />
                ) : pose !== 'icon' ? (
                    <>
                        <path
                            className="tail"
                            d="M110 112C145 119 132 84 145 77Q162 70 161 89Q156 133 106 127Z"
                        />
                        <path d="M40 118Q33 105 53 85L57 67H107L110 86Q132 105 119 123Q111 130 82 125Q41 133 40 118Z" />
                        <path
                            fill={cream}
                            stroke="none"
                            d="M59 85Q76 74 102 86Q104 99 81 121Q61 104 59 85Z"
                        />
                        <path
                            stroke={stripe}
                            strokeWidth="5"
                            d="M46 99l10 4m60-5-10 5"
                        />
                        {[66, 95].map(x => (
                            <g
                                key={x}
                                transform={`translate(${x} 117)`}
                            >
                                <path
                                    d="M-10 -10L-12 5Q-11 13 3 12Q14 11 11 5L10 -9"
                                    fill={colors.paw}
                                />
                                <path
                                    d="M-11 1Q1 -6 11 2L11 7Q9 12 -1 11T-11 1"
                                    stroke="none"
                                    fill={cream}
                                />
                                <path
                                    d="M-5 10v-3m6 3V7"
                                    strokeWidth="1.5"
                                />
                            </g>
                        ))}
                    </>
                ) : null}
                {scarf ? (
                    <g
                        strokeWidth="2.5"
                        fill="#2f9e57"
                    >
                        <path d="M104 99L117 98L120 121L108 123Z" />
                        <path
                            d="M108 123l-1 4m5-4.5l0 4.5m5-5l1 4"
                            strokeWidth="1.8"
                        />
                        <path d="M46 93Q82 104 117 92L119 103Q82 117 44 104Z" />
                        <path
                            d="M60 98V107M75 99.5V109M90 99V109M104 97V106M106.5 112L119 111"
                            stroke="#a9e4bd"
                            strokeWidth="3"
                            fill="none"
                        />
                    </g>
                ) : null}
                <g transform={pose === 'icon' ? 'translate(28 2)' : head}>
                    <g className="head">
                        <path d="M10 45Q1 23 7 5Q11 -3 35 18Q51 12 69 18Q91 -2 96 6Q102 22 94 45Q103 59 102 64L97 63L101 71Q82 96 51 91Q19 94 3 71L7 63L1 65Q2 54 10 45Z" />
                        <path
                            fill="#f69789"
                            stroke="none"
                            d="M13 34Q8 18 12 11L28 22ZM75 22L91 12Q94 23 90 35Z"
                        />
                        <path
                            fill={stripe}
                            stroke="none"
                            d="M32 21Q34 32 44 36L40 18M46 17Q48 32 52 33Q57 28 58 17M65 18L60 36Q70 30 72 21M8 53L20 58L6 59M95 53L84 58L98 59"
                        />
                        <path
                            fill={cream}
                            stroke="none"
                            d="M6 69Q14 61 31 65Q41 55 52 61Q65 56 73 66Q85 61 97 70Q83 91 51 89Q22 91 6 69Z"
                        />
                        {[30, 74].map(x => (
                            <g
                                key={x}
                                transform={`translate(${x} 51)`}
                            >
                                {asleep || pose === 'happy' ? (
                                    <path
                                        d={asleep ? 'M-10 1Q0 11 10 1' : 'M-10 4Q0 -9 10 4'}
                                        fill="none"
                                        strokeWidth="4"
                                    />
                                ) : (
                                    <g className="eyes">
                                        <ellipse
                                            rx="12"
                                            ry="14"
                                            fill="#fff"
                                            strokeWidth="2.5"
                                        />
                                        <g className="pupil">
                                            <ellipse
                                                rx="9.5"
                                                ry="12.5"
                                                fill={colors.iris}
                                                stroke="none"
                                            />
                                            <ellipse
                                                cy="-2"
                                                rx="8"
                                                ry="10"
                                                fill="#152636"
                                                stroke="none"
                                            />
                                            <circle
                                                cx="-3"
                                                cy="-6"
                                                r="4"
                                                fill="white"
                                                stroke="none"
                                            />
                                            <circle
                                                cx="4"
                                                cy="5"
                                                r="1.8"
                                                fill="#efffff"
                                                stroke="none"
                                            />
                                        </g>
                                    </g>
                                )}
                                <ellipse
                                    cy="17"
                                    rx="7"
                                    ry="3"
                                    fill="#ff9e8e"
                                    stroke="none"
                                />
                            </g>
                        ))}
                        <path
                            d="M47 64Q52 61 57 64Q57 67 52 69Q47 67 47 64Z"
                            fill="#fb8791"
                            strokeWidth="1.6"
                        />
                        {pose === 'speaking' ? (
                            <ellipse
                                className="mouth"
                                cx="52"
                                cy="77"
                                rx="6"
                                ry="5"
                                fill="#8c2a3c"
                                strokeWidth="2"
                            />
                        ) : null}
                        <path
                            d="M52 69Q47 77 42 71M52 69Q57 77 62 71M17 69L-2 67M18 73L1 78M87 69L106 67M86 73L103 78"
                            fill="none"
                            strokeWidth="2"
                        />
                        {festive ? (
                            <g
                                className="mio-hat"
                                strokeWidth="2.5"
                            >
                                {/* the tip hangs down on the left, behind the head while walking */}
                                <path
                                    d="M82 14C79 1 64 -2 47 0C28 2 12 15 7 35C13 28 19 22 27 17Z"
                                    fill="#d32f2f"
                                />
                                <path
                                    d="M68 7Q58 3 46 4"
                                    stroke="#f07c7c"
                                    strokeWidth="3"
                                    fill="none"
                                />
                                <path
                                    d="M18 17Q52 4 88 14L88 24Q52 14 18 27Z"
                                    fill="#f7f7f7"
                                />
                                <circle
                                    cx="7"
                                    cy="37"
                                    r="6.5"
                                    fill="#f7f7f7"
                                />
                            </g>
                        ) : null}
                    </g>
                </g>
                {asleep ? <path d="M148 95Q166 134 76 129Q59 127 66 116Q70 111 80 112Q123 117 131 103" /> : null}
            </g>
            {pose === 'listening' ? (
                <g
                    fill="none"
                    stroke="#3184c4"
                    strokeWidth="4"
                    strokeLinecap="round"
                >
                    {['M138 22q8 11 0 22', 'M147 15q13 18 0 36', 'M156 8q18 25 0 50'].map((d, n) => (
                        <path
                            key={d}
                            className="mio-wave"
                            style={{ animationDelay: `${n * 0.25}s` }}
                            d={d}
                        />
                    ))}
                </g>
            ) : null}
            {pose === 'thinking' ? (
                <g
                    fill="#fff"
                    stroke={colors.outline}
                    strokeWidth="2"
                >
                    {[
                        [134, 26, 4],
                        [145, 14, 5.5],
                        [158, 1, 7],
                    ].map(([cx, cy, r], n) => (
                        <circle
                            key={n}
                            className="mio-dot"
                            style={{ animationDelay: `${n * 0.3}s` }}
                            cx={cx}
                            cy={cy}
                            r={r}
                        />
                    ))}
                </g>
            ) : null}
            {pose === 'happy' ? (
                <path
                    fill="#f05069"
                    stroke="white"
                    strokeWidth="2"
                    d="M143 40L125 23C115 9 134 1 143 14C152 1 171 10 161 23Z"
                />
            ) : null}
            {asleep ? (
                <path
                    d="M31 44h12L31 57h12M50 18h18L50 37h18"
                    stroke="#52b5ec"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                />
            ) : null}
        </svg>
    );
}
