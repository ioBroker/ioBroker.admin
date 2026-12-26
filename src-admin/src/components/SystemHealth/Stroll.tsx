import React, { useEffect, useRef, useState } from 'react';
import { Box, ButtonBase, Portal, Typography } from '@mui/material';
import Figure from './Figure';

interface Props {
    /** What Mio says when he stops */
    message: string;
    /** Mio comes in from the left edge, else from the right one */
    fromLeft: boolean;
    /** Px on the right that the docked assistant covers */
    dockWidth: number;
    /** Label of Mio himself: a click pets him */
    label: string;
    /** Title of the speech bubble: a click opens the health page */
    openLabel: string;
    onOpen: () => void;
    /** Mio has left the screen */
    onDone: () => void;
    /** Px per second */
    speed?: number;
    /** How long Mio sits and talks, in ms */
    talk?: number;
}

const WIDTH = 90;

/** Mio walks along the lower edge of the window, sits down somewhere in the middle, says something and walks on */
export default function Stroll({
    message,
    fromLeft,
    dockWidth,
    label,
    openLabel,
    onOpen,
    onDone,
    speed = 110,
    talk = 7000,
}: Props): React.JSX.Element {
    // the portal attaches Mio only after the first render: the walk starts as soon as he is there
    const [element, setElement] = useState<HTMLDivElement | null>(null);
    const [phase, setPhase] = useState<'in' | 'talk' | 'out'>('in');
    const [pats, setPats] = useState(0);
    const [hover, setHover] = useState(false);
    // the way is fixed when Mio comes in: from outside to a point in the middle, then out on the other side
    const [path] = useState(() => {
        const room = Math.max(window.innerWidth - dockWidth, WIDTH * 3);
        const outside = [-WIDTH - 10, room + 10];
        const [start, end] = fromLeft ? outside : [outside[1], outside[0]];
        return { start, stop: room * (0.3 + Math.random() * 0.4) - WIDTH / 2, end, room };
    });
    const done = useRef(onDone);
    done.current = onDone;

    useEffect(() => {
        if (!element || phase === 'talk') {
            return;
        }
        const from = phase === 'in' ? path.start : path.stop;
        const to = phase === 'in' ? path.stop : path.end;
        const walk = element.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], {
            duration: (Math.abs(to - from) / speed) * 1000,
            easing: 'linear',
        });
        walk.onfinish = () => {
            element.style.transform = `translateX(${to}px)`;
            if (phase === 'in') {
                setPhase('talk');
            } else {
                done.current();
            }
        };
        return () => {
            walk.onfinish = null;
            walk.cancel();
        };
    }, [element, phase, path, speed]);

    useEffect(() => {
        if (phase !== 'talk' || hover) {
            return;
        }
        const timer = setTimeout(() => setPhase('out'), talk);
        return () => clearTimeout(timer);
    }, [phase, hover, talk]);

    useEffect(() => {
        if (!pats) {
            return;
        }
        const timer = setTimeout(() => setPats(0), 1100);
        return () => clearTimeout(timer);
    }, [pats]);

    const walking = phase !== 'talk';
    const left = path.end < path.start;
    // the bubble opens towards the middle of the screen
    const bubbleLeft = path.stop + WIDTH / 2 < path.room / 2;
    return (
        <Portal>
            <Box
                ref={setElement}
                className="mio-stroll"
                sx={{
                    position: 'fixed',
                    left: 0,
                    bottom: 0,
                    width: WIDTH,
                    zIndex: theme => theme.zIndex.drawer + 1,
                    pointerEvents: 'none',
                    transform: `translateX(${path.start}px)`,
                }}
            >
                {phase === 'talk' ? (
                    <Box
                        role="status"
                        sx={{
                            position: 'absolute',
                            bottom: '100%',
                            mb: 0.5,
                            [bubbleLeft ? 'left' : 'right']: 24,
                            width: 'max-content',
                            maxWidth: `min(280px, ${Math.max(160, path.room - 32)}px)`,
                        }}
                    >
                        <ButtonBase
                            title={openLabel}
                            onClick={onOpen}
                            onMouseEnter={() => setHover(true)}
                            onMouseLeave={() => setHover(false)}
                            onFocus={() => setHover(true)}
                            onBlur={() => setHover(false)}
                            className="mio-bubble"
                            sx={{
                                position: 'relative',
                                p: 1.25,
                                borderRadius: 3,
                                bgcolor: 'background.paper',
                                color: 'text.primary',
                                boxShadow: 6,
                                pointerEvents: 'auto',
                                textAlign: 'left',
                                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' },
                                '&::after': {
                                    content: '""',
                                    position: 'absolute',
                                    bottom: -6,
                                    [bubbleLeft ? 'left' : 'right']: 16,
                                    width: 12,
                                    height: 12,
                                    bgcolor: 'background.paper',
                                    transform: 'rotate(45deg)',
                                },
                            }}
                        >
                            <Typography
                                variant="body2"
                                sx={{ fontStyle: 'italic', overflowWrap: 'anywhere' }}
                            >
                                {message}
                            </Typography>
                        </ButtonBase>
                    </Box>
                ) : null}
                <ButtonBase
                    aria-label={label}
                    title={label}
                    onClick={() => setPats(count => count + 1)}
                    sx={{
                        width: '100%',
                        borderRadius: '50%',
                        pointerEvents: 'auto',
                        '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' },
                        '& svg': { scale: walking && left ? '-1 1' : undefined },
                    }}
                >
                    <Figure
                        key={pats}
                        pose={pats ? 'happy' : walking ? 'walking' : 'sitting'}
                    />
                </ButtonBase>
            </Box>
        </Portal>
    );
}
