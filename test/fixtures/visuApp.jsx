// Isolated browser fixture: the real tab "Intro" with a faked connection, to open the QR code for the app.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import Intro from '../../src-admin/src/tabs/Intro';
import en from '../../src-admin/src/i18n/en.json';

I18n.extendTranslations(en, 'en');
I18n.setLanguage('en');

const instance = (id, native) => ({
    _id: `system.adapter.${id}`,
    type: 'instance',
    common: { name: id.split('.')[0], enabled: true, host: 'server' },
    native,
});
const interfaces = { eth0: [{ family: 'IPv4', address: '192.168.1.10', netmask: '255.255.255.0', internal: false }] };

/** Show the tab with these web instances and, if wanted, an account of iobroker.pro */
window.openIntro = (webs, withAccount, intro) => {
    const instances = [
        instance('admin.0', { port: 8081 }),
        ...webs.map((native, i) => instance(`web.${i}`, { port: 8082 + i, bind: '0.0.0.0', ...native })),
        ...(withAccount ? [instance('iot.0', { login: 'user@example.com', pass: 'encrypted' })] : []),
    ];
    const systemConfig = { common: { intro }, native: { introLinks: [] } };
    window.saved = null;
    const socket = {
        getObject: async id =>
            id === 'system.host.server'
                ? { native: { hardware: { networkInterfaces: interfaces } } }
                : instances.find(({ _id }) => _id === id),
        getState: async () => ({ val: true }),
        checkFeatureSupported: async () => false,
        getSystemConfig: async () => JSON.parse(JSON.stringify(systemConfig)),
        setSystemConfig: async config => {
            window.saved = config;
        },
        getCompactHosts: async () => [],
        getAdapterInstances: async () => instances,
        getCurrentUser: async () => 'admin',
        decrypt: async () => 'cloudSecret',
    };
    const worker = {
        registerHandler: () => {},
        unregisterHandler: () => {},
        registerAliveHandler: () => {},
        unregisterAliveHandler: () => {},
    };
    window.introRoot?.unmount();
    window.introRoot = createRoot(document.getElementById('root'));
    window.introRoot.render(
        <ThemeProvider theme={createTheme()}>
            <Intro
                t={I18n.t}
                lang="en"
                theme={createTheme()}
                hostname="server"
                adminInstance="admin.0"
                instancesWorker={worker}
                hostsWorker={worker}
                showAlert={() => {}}
                socket={socket}
            />
        </ThemeProvider>,
    );
};
