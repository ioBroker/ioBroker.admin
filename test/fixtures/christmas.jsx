// Isolated browser fixture: the Christmas decoration of admin, the hat on the logo, the switch and
// Mio. The test sets the date of the page.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Avatar, Box, createTheme, CssBaseline, ThemeProvider } from '@mui/material';
import { ChristmasHat, ChristmasToggle } from '../../src-admin/src/components/Christmas';
import Cat from '../../src-admin/src/components/SystemHealth/Cat';
import translations from '../../src-admin/src/i18n/en.json';
import logo from '../../src-admin/public/img/no-image.svg';

const dark = new URLSearchParams(window.location.search).get('theme') !== 'light';
const t = text => translations[text] || text;

createRoot(document.getElementById('root')).render(
    <ThemeProvider theme={createTheme({ palette: { mode: dark ? 'dark' : 'light' } })}>
        <CssBaseline />
        <Box
            sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                width: 240,
                p: '5px 8px 0',
                bgcolor: 'background.paper',
            }}
        >
            <Box sx={{ display: 'flex', alignItems: 'center', flex: 1, overflow: 'hidden', pt: '5px' }}>
                <span style={{ position: 'relative', display: 'inline-block' }}>
                    <Avatar
                        style={{ width: 50, height: 50 }}
                        alt="ioBroker"
                        src={logo}
                    />
                    <ChristmasHat />
                </span>
                <span style={{ marginLeft: 8, fontSize: 12 }}>v7.8.0</span>
            </Box>
            <ChristmasToggle t={t} />
        </Box>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: 16 }}>
            {['sitting', 'walking', 'sleeping', 'happy', 'icon'].map(pose => (
                <div
                    key={pose}
                    data-pose={pose}
                    style={{ width: 170 }}
                >
                    <Cat pose={pose} />
                </div>
            ))}
        </div>
    </ThemeProvider>,
);
