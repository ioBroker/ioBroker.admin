/**
 * Without Mio: for those who do not want the cat, the system status shows Iobix in his place (see `Iobi.tsx`), or a help
 * symbol that does not move and plain words, without jokes. The choice is in "What Mio checks", for the whole system.
 */
import React from 'react';
import { Box } from '@mui/material';
import { HelpOutlineOutlined } from '@mui/icons-material';
import { useHealthFigure } from '../../helpers/adminSettings';

export { figureTranslate } from './plainTexts';

/** Whether a figure is wanted, Mio or Iobix: on by default */
export function useMioShown(): boolean {
    return useHealthFigure()[0] !== 'none';
}

/** The help symbol in the place of Mio: it does not move */
export function HelpFigure({ size }: { size: number }): React.JSX.Element {
    return (
        <Box
            aria-hidden="true"
            className="mio-help"
            sx={{
                width: size,
                height: size,
                borderRadius: '50%',
                bgcolor: 'action.hover',
                color: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
            }}
        >
            <HelpOutlineOutlined sx={{ fontSize: size * 0.62 }} />
        </Box>
    );
}
