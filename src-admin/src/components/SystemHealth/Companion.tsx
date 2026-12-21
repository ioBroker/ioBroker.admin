import React, { useEffect, useState } from 'react';
import { ButtonBase, useMediaQuery } from '@mui/material';
import type { Pose } from './Cat';
import Figure from './Figure';

interface Props {
    alert: boolean;
    label: string;
}

export default function Companion({ alert, label }: Props): React.JSX.Element {
    const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
    const [pose, setPose] = useState<Pose>('sitting');
    const [left, setLeft] = useState(false);
    const [pats, setPats] = useState(0);
    const [visible, setVisible] = useState(!document.hidden);

    useEffect(() => {
        const update = (): void => setVisible(!document.hidden);
        document.addEventListener('visibilitychange', update);
        return () => document.removeEventListener('visibilitychange', update);
    }, []);

    useEffect(() => {
        if (!pats) {
            return;
        }
        const timer = setTimeout(() => setPats(0), 1100);
        return () => clearTimeout(timer);
    }, [pats]);

    useEffect(() => {
        if (alert || reduced || !visible) {
            return;
        }
        const timer = setTimeout(
            () => {
                if (pose === 'walking') {
                    setPose(left ? 'sleeping' : 'sitting');
                } else {
                    setLeft(!left);
                    setPose('walking');
                }
            },
            pose === 'walking' ? 1800 : pose === 'sleeping' ? 45_000 : 6000,
        );
        return () => clearTimeout(timer);
    }, [alert, reduced, visible, pose, left]);

    const current = alert ? 'alert' : reduced ? 'sitting' : pose;
    return (
        <ButtonBase
            aria-label={label}
            title={label}
            className="mio-track"
            sx={{
                width: alert ? 82 : 106,
                flexShrink: 0,
                pointerEvents: 'auto',
                borderRadius: '50%',
                transform: !alert && left && !reduced ? 'translateX(-80px)' : undefined,
                visibility: visible ? 'visible' : 'hidden',
                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' },
                '& svg': { scale: current === 'walking' && left ? '-1 1' : undefined },
            }}
            onClick={() => setPats(count => count + 1)}
        >
            <Figure
                key={pats}
                pose={pats ? 'happy' : current}
            />
        </ButtonBase>
    );
}
