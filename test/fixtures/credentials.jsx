// Isolated browser fixture: the real tab "Credentials" of the system settings. The data stay in the page.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import CredentialsDialog from '../../src-admin/src/components/SystemSettings/CredentialsDialog';
import translations from '../../src-admin/src/i18n/en.json';

// admin's own theme has a color "grey" for the buttons
const theme = createTheme({
    palette: { grey: { main: '#9e9e9e', dark: '#616161', light: '#e0e0e0', contrastText: '#000' } },
});
const root = createRoot(document.getElementById('root'));

const socket = {
    getAdapterInstances: async () => [],
    getObjectViewSystem: async () => ({}),
    getObject: async () => null,
};

function Settings({ initial }) {
    const [data, setData] = useState(initial);
    window.credentials = data;
    return (
        <CredentialsDialog
            t={(text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), translations[text] || text)}
            data={data}
            onChange={setData}
            saving={false}
            socket={socket}
        />
    );
}

let key = 0;
window.openCredentials = credentials =>
    root.render(
        <ThemeProvider theme={theme}>
            <Settings
                key={key++}
                initial={credentials}
            />
        </ThemeProvider>,
    );
