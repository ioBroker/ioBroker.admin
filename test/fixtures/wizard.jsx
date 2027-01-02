// Isolated browser fixture: the real wizard of the first start. The connection is faked, it only keeps what is written.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import WizardDialog from '../../src-admin/src/dialogs/WizardDialog';

// admin's own theme has a color "grey" for the buttons
const theme = createTheme({
    palette: { grey: { main: '#9e9e9e', dark: '#616161', light: '#e0e0e0', contrastText: '#000' } },
});
const root = createRoot(document.getElementById('root'));
let key = 0;

window.openWizard = ({ auth, licenseConfirmed, native, certificates, instances }) => {
    // React renders later: until then, the wizard of the test before must not be taken for the new one
    window.wizard = null;
    window.written = [];
    window.closedWith = [];
    window.commands = [];
    const systemConfig = { common: { language: 'en', licenseConfirmed }, native: {} };
    root.render(
        <ThemeProvider theme={theme}>
            <WizardDialog
                key={++key}
                ref={wizard => (window.wizard = wizard)}
                socket={{
                    getCurrentInstance: async () => 'admin.0',
                    getObject: async id => ({
                        _id: id,
                        common: { host: 'test' },
                        native: { auth, secure: false, ...native },
                    }),
                    getState: async () => null,
                    getCertificates: async () => certificates || [],
                    setObject: async (id, obj) => window.written.push(JSON.parse(JSON.stringify(obj.native))),
                    getCompactSystemConfig: async () => systemConfig,
                    getSystemConfig: async () => systemConfig,
                    setSystemConfig: async () => {},
                    changePassword: async () => {},
                    getAdapterInstances: async name => (instances || []).filter(id => id.startsWith(`${name}.`)),
                    getReducedRepository: async (_host, { adapters }) =>
                        Object.fromEntries(adapters.map(name => [name, { titleLang: { en: `Title of ${name}` } }])),
                }}
                toggleTheme={() => {}}
                themeName="light"
                themeType="light"
                lang="en"
                host="system.host.test"
                executeCommand={(cmd, _host, cb) => {
                    window.commands.push(cmd);
                    cb();
                }}
                onNavigate={() => {}}
                onClose={url => window.closedWith.push(url)}
            />
        </ThemeProvider>,
    );
};
