/**
 * Without Mio: for those who do not want the cat, the system status shows a help symbol that does not move in his
 * place, and says the same in plain words, without his jokes. The switch is in "What is checked", in this browser.
 */
import React from 'react';
import { Box } from '@mui/material';
import { HelpOutlineOutlined } from '@mui/icons-material';
import { mioKey, useStoredFlag } from './storage';

export { plainTranslate } from './plainTexts';

/** Whether the user wants Mio: on by default */
export function useMioShown(user: string): boolean {
    return useStoredFlag(mioKey(user))[0];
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
