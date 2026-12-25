import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider, CssBaseline } from '@mui/material';
import SystemHealth from '../../src-admin/src/components/SystemHealth';
import { connectAdminSettings } from '../../src-admin/src/helpers/adminSettings';
import Stroll from '../../src-admin/src/components/SystemHealth/Stroll';
import de from '../../src-admin/src/i18n/de.json';
import { createBackend } from './healthBackend';

const host = 'system.host.home';
let root = createRoot(document.getElementById('root'));
const instance = (id, common = {}) => ({
    _id: `system.adapter.${id}`,
    type: 'instance',
    common: { name: id.split('.')[0], enabled: true, host: 'home', mode: 'daemon', ...common },
    native: {},
});
const objects = {
    [host]: { _id: host, type: 'host', common: { name: 'home' }, native: {} },
    'system.adapter.admin': { _id: 'system.adapter.admin', type: 'adapter', common: { name: 'admin' } },
    'system.adapter.admin.0': instance('admin.0'),
    'system.adapter.hue': { _id: 'system.adapter.hue', type: 'adapter', common: { name: 'hue' } },
    'system.adapter.hue.0': instance('hue.0'),
    'system.adapter.vis': { _id: 'system.adapter.vis', type: 'adapter', common: { name: 'vis', mode: 'once' } },
    'system.adapter.vis.0': instance('vis.0', { mode: 'once' }),
    // for the deep check: an alias without a target, and no backup
    'alias.0.empty': { _id: 'alias.0.empty', type: 'state', common: { alias: {} }, native: {} },
};
const states = {
    [`${host}.alive`]: { val: true, lc: 1 },
    'system.adapter.hue.0.alive': { val: true, lc: 1 },
    'system.adapter.hue.0.connected': { val: true, lc: 1 },
    'system.adapter.admin.0.alive': { val: true, lc: 1 },
    'system.adapter.admin.0.connected': { val: true, lc: 1 },
};
const backend = createBackend({ objects, states });
window.backend = backend;
const ready = backend.monitor.start();
// the switches of Mio in `system.config`, as admin reads them when it starts
window.settingsRead = connectAdminSettings(backend.socket);
/** Another browser switches Mio for the whole system */
window.setSwitch = (name, on) => {
    const admin = objects['system.config']?.common?.admin || {};
    return backend.socket.extendObject('system.config', {
        common: { admin: { ...admin, health: { ...admin.health, [name]: on } } },
    });
};
/** The admin adapter looks again, as it does every few seconds */
const update = async () => {
    await ready;
    await backend.tick();
};
window.visMode = mode => {
    objects['system.adapter.vis.0'].common.mode = mode;
    return update();
};
window.running = val => {
    states['system.adapter.hue.0.alive'] = { val, lc: 1 };
    return update();
};
window.setValue = (key, val) => {
    states[key] = { val, lc: 1 };
    return update();
};
window.notify = severity => {
    backend.adapter.hostAnswers[host] = severity
        ? {
              system: {
                  categories: {
                      diskSpaceIssues: {
                          severity,
                          name: { en: 'Disk space', de: 'Wenig Speicherplatz' },
                          instances: { [host]: { messages: [{ message: 'low' }] } },
                      },
                  },
              },
          }
        : {};
    return update();
};
/** Does a component listen to the report of the admin adapter */
window.listening = () => backend.listeners.has('admin.0.health.report');
window.unmount = () => {
    root?.unmount();
    root = null;
};
window.draw = mode => {
    root ||= createRoot(document.getElementById('root'));
    root.render(
        <ThemeProvider theme={createTheme({ palette: { mode } })}>
            <CssBaseline />
            <SystemHealth
                socket={backend.socket}
                user="tester"
                lang="de"
                t={(key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), de[key] || key)}
                navigate={(...route) => {
                    window.tab = route.join('/');
                }}
                showNotifications={id => {
                    window.notificationsShown = id;
                }}
                onCount={(count, error) => {
                    window.count = count;
                    window.error = error;
                }}
                overview
                showOverlay
                allowInstances
                allowHosts
                dockWidth={0}
            />
        </ThemeProvider>,
    );
};
window.draw('light');

const strollRoot = createRoot(document.body.appendChild(document.createElement('div')));
window.drawStroll = ({ fromLeft, speed, talk }) =>
    strollRoot.render(
        <ThemeProvider theme={createTheme()}>
            <Stroll
                message="Alles ruhig"
                fromLeft={fromLeft}
                dockWidth={0}
                label="Mio streicheln"
                openLabel="Gesundheit"
                speed={speed}
                talk={talk}
                onOpen={() => {
                    window.opened = true;
                }}
                onDone={() => {
                    window.strollDone = true;
                    strollRoot.render(null);
                }}
            />
        </ThemeProvider>,
    );
