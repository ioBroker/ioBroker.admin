// Isolated browser fixture: the real dialog that asks for the values of a discovered instance, without a server.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import GenerateInputsModal from '../../src-admin/src/dialogs/GenerateInputsModal';
import translations from '../../src-admin/src/i18n/en.json';

// admin's own theme has a color "grey" for the buttons
const theme = createTheme({
    palette: { grey: { main: '#9e9e9e', dark: '#616161', light: '#e0e0e0', contrastText: '#000' } },
});
I18n.setTranslations({ en: translations });
I18n.setLanguage('en');

const proposals = {
    enigma2: {
        add: ['Enigma2 / OpenWebif', '192.168.1.5'],
        inputs: [
            { name: 'native.Username', def: 'root', type: 'text', title: 'Username' },
            { name: 'native.Password', def: 'proposed', type: 'password', title: 'Password' },
            { name: 'native.mqttPort', def: 1883, type: 'number', title: 'MQTT broker port' },
            { def: 'Only a hint', type: 'comment', title: '' },
        ],
    },
    // a bare text instead of a list
    mihome: {
        add: 'Xiaomi Mi Home',
        inputs: [{ name: 'native.key', def: '', type: 'text', title: 'Gateway key' }],
    },
};
const name = window.location.hash.slice(1);

window.results = [];
createRoot(document.getElementById('root')).render(
    <ThemeProvider theme={theme}>
        <GenerateInputsModal
            theme={theme}
            themeType="light"
            themeName="light"
            socket={{ getObject: async () => null, getState: async () => null }}
            systemConfig={{ language: 'en' }}
            newInstance={{
                _id: `system.adapter.${name}.0`,
                common: { name },
                native: {},
                comment: proposals[name],
            }}
            onClose={result => window.results.push(result || null)}
        />
    </ThemeProvider>,
);
