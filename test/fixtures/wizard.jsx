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

window.openWizard = ({ auth, licenseConfirmed }) => {
    const systemConfig = { common: { language: 'en', licenseConfirmed }, native: {} };
    root.render(
        <ThemeProvider theme={theme}>
            <WizardDialog
                key={++key}
                socket={{
                    getCurrentInstance: async () => 'admin.0',
                    getObject: async id => ({ _id: id, common: { host: 'test' }, native: { auth, secure: false } }),
                    getCompactSystemConfig: async () => systemConfig,
                    getSystemConfig: async () => systemConfig,
                    setSystemConfig: async () => {},
                    changePassword: async () => {},
                }}
                toggleTheme={() => {}}
                themeName="light"
                themeType="light"
                lang="en"
                host="system.host.test"
                executeCommand={() => {}}
                onNavigate={() => {}}
                onClose={() => {}}
            />
        </ThemeProvider>,
    );
};
