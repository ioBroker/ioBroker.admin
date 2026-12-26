// Isolated browser fixture: the real dialog "Host Base Settings". The host is faked, it only keeps what is written.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import BaseSettingsDialog from '../../src-admin/src/dialogs/BaseSettingsDialog';
import translations from '../../src-admin/src/i18n/en.json';

// admin's own theme has a color "grey" for the buttons
const theme = createTheme({
    palette: { grey: { main: '#9e9e9e', dark: '#616161', light: '#e0e0e0', contrastText: '#000' } },
});
const root = createRoot(document.getElementById('root'));

window.written = null;
window.openDialog = config =>
    root.render(
        <ThemeProvider theme={theme}>
            <BaseSettingsDialog
                t={text => translations[text] || text}
                currentHost="system.host.test"
                currentHostName="test"
                themeType="light"
                socket={{
                    readBaseSettings: async () => ({ config: JSON.parse(JSON.stringify(config)), isActive: true }),
                    writeBaseSettings: async (_host, settings) => {
                        window.written = JSON.parse(JSON.stringify(settings));
                    },
                    getIpAddresses: async () => ['10.0.0.1'],
                    encrypt: async text => `encrypted:${text}`,
                    decrypt: async text => text.replace('encrypted:', ''),
                }}
                onClose={() => root.render(null)}
            />
        </ThemeProvider>,
    );
