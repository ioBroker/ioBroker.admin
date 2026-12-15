import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider, CssBaseline } from '@mui/material';
import SystemHealth from '../../src-admin/src/components/SystemHealth';
import Stroll from '../../src-admin/src/components/SystemHealth/Stroll';
import de from '../../src-admin/src/i18n/de.json';

const host = 'system.host.home';
const id = 'system.adapter.hue.0';
let root = createRoot(document.getElementById('root'));
const states = { [host + '.alive']: true, [id + '.alive']: true, [id + '.connected']: true };
const socket = {
    async subscribeState(ids, cb) {
        window.listener = cb;
        ids.forEach(key => {
            if (key in states) {
                cb(key, { val: states[key], lc: 1 });
            }
        });
    },
    unsubscribeState(ids, cb) {
        if (window.listener === cb) {
            window.listener = null;
        }
    },
    // for the deep check in the background: an alias without a target, and no backup
    async getObjects() {
        return {
            'alias.0.empty': { _id: 'alias.0.empty', type: 'state', common: { alias: {} }, native: {} },
        };
    },
    async getForeignStates() {
        return {};
    },
};
// the deep check in the background has its own test
localStorage.setItem('SystemHealth.tester.auditEvery', '0');
const vis = { _id: 'system.adapter.vis.0', common: { mode: 'once', enabled: true, host: 'home' } };
const adaptersWorker = {
    registerHandler(cb) {
        window.adapterHandler = cb;
    },
    unregisterHandler() {
        window.adapterHandler = null;
    },
    async getObjects() {
        return { 'system.adapter.vis': { common: { mode: 'once' } } };
    },
};
window.visMode = mode => {
    vis.common.mode = mode;
    window.handler();
};
const worker = {
    registerHandler(cb) {
        window.handler = cb;
    },
    unregisterHandler() {
        window.handler = null;
    },
    async getObjects() {
        return { [vis._id]: vis, [id]: { _id: id, common: { mode: 'daemon', enabled: true, host: 'home' } } };
    },
};
const notificationHandlers = [];
let notifications = null;
const hostsWorker = {
    async getNotifications(hostId) {
        return { [hostId]: notifications };
    },
    registerNotificationHandler(cb) {
        notificationHandlers.push(cb);
    },
    unregisterNotificationHandler(cb) {
        notificationHandlers.splice(notificationHandlers.indexOf(cb), 1);
    },
};
window.notify = severity => {
    notifications = severity
        ? {
              result: {
                  system: {
                      categories: {
                          diskSpaceIssues: {
                              severity,
                              name: { en: 'Disk space', de: 'Wenig Speicherplatz' },
                              instances: { [host]: { messages: [{ message: 'low' }] } },
                          },
                      },
                  },
              },
          }
        : null;
    notificationHandlers.forEach(cb => cb({ [host]: notifications }));
};
window.notificationHandlers = notificationHandlers;
window.running = val => {
    states[id + '.alive'] = val;
    window.listener(id + '.alive', { val, lc: 1 });
};
window.setValue = (key, val) => {
    states[key] = val;
    window.listener(key, { val, lc: 1 });
};
window.unmount = () => {
    root.unmount();
    root = null;
};
window.draw = mode => {
    root ||= createRoot(document.getElementById('root'));
    root.render(
        <ThemeProvider theme={createTheme({ palette: { mode } })}>
            <CssBaseline />
            <SystemHealth
                socket={socket}
                worker={worker}
                adaptersWorker={adaptersWorker}
                hostsWorker={hostsWorker}
                user="tester"
                host={host}
                lang="de"
                t={(key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), de[key] || key)}
                navigate={(...route) => {
                    window.tab = route.join('/');
                }}
                showNotifications={() => {
                    window.notificationsShown = true;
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
