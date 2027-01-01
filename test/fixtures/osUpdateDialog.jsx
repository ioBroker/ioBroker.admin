// Isolated browser fixture: the real button and dialog for the updates of the operating system of a host
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import HostGeneric from '../../src-admin/src/components/Hosts/HostGeneric';
import { connectAdminSettings } from '../../src-admin/src/helpers/adminSettings';
import en from '../../src-admin/src/i18n/en.json';

I18n.extendTranslations(en, 'en');
I18n.setLanguage('en');

class Host extends HostGeneric {
    render() {
        return (
            <>
                {this.renderOsIndicators()}
                {this.renderDialogs()}
            </>
        );
    }
}

/** Show the button of the host "pi" with these lines of apt */
window.openHost = async (lines, writable) => {
    const handlers = {};
    let onConfig;
    window.calls = [];
    window.config = { _id: 'system.config', common: { admin: { christmasOff: 2026 } } };
    const states = { 'system.host.pi.osPackageUpdates': { val: JSON.stringify(lines) } };
    window.setPackages = list => {
        const id = 'system.host.pi.osPackageUpdates';
        states[id] = { val: JSON.stringify(list) };
        handlers[id].forEach(cb => cb(id, states[id]));
    };
    const socket = {
        hasPermission: () => writable,
        getObject: async () => JSON.parse(JSON.stringify(window.config)),
        extendObject: async (id, { common }) => {
            Object.assign(window.config.common, common);
            onConfig(id, window.config);
        },
        subscribeObject: async (id, cb) => {
            onConfig = cb;
        },
        subscribeState: async (id, cb) => {
            (handlers[id] ||= []).push(cb);
            cb(id, states[id]);
        },
        unsubscribeState: (id, cb) => {
            handlers[id] = handlers[id].filter(handler => handler !== cb);
        },
        getState: async id => states[id],
        // the host is in no redundant pair
        getForeignStates: async () => ({}),
        registerConnectionHandler: () => {},
        unregisterConnectionHandler: () => {},
        checkFeatureSupportedByHost: async () => true,
        clearNotifications: async (host, category) => {
            window.calls.push(['clear', host, category]);
        },
        getRawSocket: () => ({
            emit: (_command, _host, name, message) => window.calls.push([name, message]),
        }),
    };
    await connectAdminSettings(socket);
    createRoot(document.getElementById('root')).render(
        <ThemeProvider theme={createTheme()}>
            <Host
                t={I18n.t}
                socket={socket}
                hostId="system.host.pi"
                host={{ _id: 'system.host.pi', common: { name: 'pi' }, native: {} }}
                alive
                hostsWorker={{
                    registerNotificationHandler: () => {},
                    unregisterNotificationHandler: () => {},
                    getNotifications: async () => ({}),
                }}
            />
        </ThemeProvider>,
    );
};
