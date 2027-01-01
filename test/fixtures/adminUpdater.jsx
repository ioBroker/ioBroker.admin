// Isolated browser fixture: the dialog that updates admin, with a simulated web server of the update.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import AdminUpdater from '../../src-admin/src/dialogs/AdminUpdater';
import en from '../../src-admin/src/i18n/en.json';

I18n.extendTranslations(en, 'en');
I18n.setLanguage('en');

const progress = data => ({ status: 200, body: JSON.stringify({ running: false, stdout: [], stderr: [], ...data }) });
const ANSWERS = {
    running: progress({ running: true, stdout: ['npm install'] }),
    success: progress({ success: true, stdout: ['done'] }),
    failed: progress({ success: false, stderr: ['npm error'] }),
    proxy: { status: 502, body: 'Bad Gateway' },
    admin: { status: 200, body: '<html></html>' },
};

window.server = 'running';
window.fetch = url => {
    if (url === './version') {
        return Promise.resolve(new Response('8.5.2'));
    }
    const { status, body } = ANSWERS[window.server];
    return Promise.resolve(new Response(body, { status }));
};

createRoot(document.getElementById('root')).render(
    <ThemeProvider theme={createTheme()}>
        <AdminUpdater
            socket={{
                getObject: () => Promise.resolve({ native: { secure: false, port: 8081 } }),
                upgradeAdapterWithWebserver: () => Promise.resolve({ result: true }),
            }}
            host="system.host.test"
            version="8.5.3"
            currentAdminVersion="8.5.2"
            adminInstance="admin.0"
            themeType="light"
            onUpdating={() => {}}
            onClose={() => {}}
        />
    </ThemeProvider>,
);
