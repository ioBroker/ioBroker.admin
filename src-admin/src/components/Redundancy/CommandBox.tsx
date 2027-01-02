import React, { useState, type JSX } from 'react';
import { Box, Button } from '@mui/material';
import { ContentCopy as CopyIcon, Done as DoneIcon } from '@mui/icons-material';

import { Utils, type Translate } from '@iobroker/gui-components';

/** How long the button says that it was copied */
const COPIED_TIME_MS = 2_000;

interface CommandBoxProps {
    /** The commands, one per line */
    commands: string[];
    t: Translate;
}

/** Commands for the console, with a button that copies them */
export default function CommandBox({ commands, t }: CommandBoxProps): JSX.Element {
    const [isCopied, setIsCopied] = useState(false);
    return (
        <Box
            sx={{
                my: 1,
                border: 1,
                borderColor: 'divider',
                borderRadius: 1,
                backgroundColor: 'action.hover',
                display: 'flex',
                flexDirection: 'column',
            }}
        >
            <Box
                component="pre"
                sx={{
                    m: 0,
                    p: 1.5,
                    fontSize: 13,
                    fontFamily: 'monospace',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                }}
            >
                {commands.join('\n')}
            </Box>
            <Button
                size="small"
                sx={{ alignSelf: 'flex-end', m: 0.5 }}
                startIcon={isCopied ? <DoneIcon /> : <CopyIcon />}
                onClick={() => {
                    Utils.copyToClipboard(commands.join('\n'));
                    setIsCopied(true);
                    setTimeout(() => setIsCopied(false), COPIED_TIME_MS);
                }}
            >
                {t(isCopied ? 'Copied' : 'Copy commands')}
            </Button>
        </Box>
    );
}
