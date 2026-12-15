import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider, CssBaseline } from '@mui/material';
import HealthPage from '../../src-admin/src/components/SystemHealth/HealthPage';
import de from '../../src-admin/src/i18n/de.json';

const host = 'system.host.home';
const now = Date.now();
const day = 86_400_000;
const instance = (id, common = {}, native = {}) => ({
    _id: `system.adapter.${id}`,
    type: 'instance',
    common: { name: id.split('.')[0], enabled: true, host: 'home', mode: 'daemon', ...common },
    native,
});
const adapter = (name, common = {}) => ({
    _id: `system.adapter.${name}`,
    type: 'adapter',
    common: { name, ...common },
});
const state = (id, common = {}, native = {}) => ({ _id: id, type: 'state', common, native });
const objects = {
    [host]: {
        _id: host,
        type: 'host',
        common: { name: 'home' },
        native: { process: { versions: { node: '22.12.0' } } },
    },
    'system.adapter.hue': adapter('hue'),
    'system.adapter.hue.0': instance('hue.0', { loglevel: 'debug' }),
    'system.adapter.vis': adapter('vis', { mode: 'none' }),
    'system.adapter.vis.0': instance('vis.0', { mode: 'once' }),
    'system.adapter.javascript': adapter('javascript'),
    'system.adapter.javascript.0': instance('javascript.0'),
    'system.adapter.backitup': adapter('backitup'),
    'system.adapter.backitup.0': instance('backitup.0'),
    'hue.0.lamp': { _id: 'hue.0.lamp', type: 'device', common: { name: 'Lampe' } },
    'hue.0.lamp.on': state('hue.0.lamp.on', { role: 'switch', custom: { 'history.1': { enabled: true } } }),
    'hue.0.motion': { _id: 'hue.0.motion', type: 'device', common: { name: 'Bewegungsmelder Flur' } },
    'hue.0.motion.presence': state('hue.0.motion.presence', { role: 'sensor.motion', write: false }),
    'hue.0.motion.battery': state('hue.0.motion.battery', { role: 'value.battery', unit: '%', write: false }),
    'hue.0.window': { _id: 'hue.0.window', type: 'device', common: { name: 'Fenster Bad' } },
    'hue.0.window.opened': state('hue.0.window.opened', { role: 'sensor.window', write: false }),
    'hue.0.window.battery': state('hue.0.window.battery', {
        role: 'value',
        type: 'number',
        unit: '%',
        write: false,
    }),
    'alias.0.light': state('alias.0.light', { alias: { id: 'hue.0.lamp.old' } }),
    'enum.rooms.kitchen': {
        _id: 'enum.rooms.kitchen',
        type: 'enum',
        common: { name: { en: 'Kitchen', de: 'Küche' }, members: ['hue.0.lamp.on', 'zigbee.0.plug'] },
    },
    'enum.rooms.attic': { _id: 'enum.rooms.attic', type: 'enum', common: { name: 'Dachboden', members: [] } },
    'zigbee.1.plug': { _id: 'zigbee.1.plug', type: 'device', common: {} },
    'zigbee.1.plug.on': state('zigbee.1.plug.on'),
    'backitup.0.history.iobrokerLastTime': state('backitup.0.history.iobrokerLastTime'),
};
window.objects = objects;
window.usages = {
    sources: {
        'javascript.0': {
            usages: [
                {
                    id: 'shelly.0.relay',
                    where: ['Rollladen', 'Zeile 12'],
                    objectId: 'script.js.Rollladen',
                    link: '#tab-javascript/script/script.js.Rollladen/12',
                },
            ],
        },
    },
};
const states = {
    [`${host}.alive`]: { val: true, lc: 1 },
    'backitup.0.history.iobrokerLastTime': { val: '13.12.2026 03:00', lc: now - day },
    'hue.0.motion.presence': { val: false, ack: true, ts: now - 3 * day, lc: now - 3 * day },
    'hue.0.motion.battery': { val: 80, ack: true, ts: now - 3 * day, lc: now - 3 * day },
    'hue.0.window.opened': { val: false, ack: true, ts: now - 2 * day - 3_600_000, lc: now - 3 * day },
    'hue.0.window.battery': { val: 10, ack: true, ts: now - 2 * day - 3_600_000, lc: now - 3 * day },
};
for (const id of ['hue.0', 'javascript.0', 'backitup.0']) {
    states[`system.adapter.${id}.alive`] = { val: true, lc: 1 };
    states[`system.adapter.${id}.connected`] = { val: true, lc: 1 };
}
const handlers = new Set();
const copy = obj => JSON.parse(JSON.stringify(obj));
const socket = {
    async subscribeState(ids, cb) {
        ids.forEach(key => key in states && cb(key, states[key]));
    },
    unsubscribeState() {},
    async getObjects() {
        return copy(objects);
    },
    async getForeignStates(ids) {
        return Object.fromEntries(ids.map(id => [id, states[id] || null]));
    },
    async getObject(id) {
        return objects[id] ? copy(objects[id]) : null;
    },
    async setObject(id, obj) {
        objects[id] = obj;
    },
    async extendObject(id, patch) {
        objects[id] = { ...objects[id], common: { ...objects[id].common, ...patch.common } };
        handlers.forEach(cb => cb());
    },
    async delObjects(id) {
        Object.keys(objects)
            .filter(key => key === id || key.startsWith(`${id}.`))
            .forEach(key => delete objects[key]);
    },
};
const ofType = type => () => Object.fromEntries(Object.entries(objects).filter(([, obj]) => obj.type === type));
const workerOf = getObjects => ({
    registerHandler: cb => handlers.add(cb),
    unregisterHandler: cb => handlers.delete(cb),
    getObjects: async () => copy(getObjects()),
});
const hostsWorker = {
    async getNotifications(id) {
        return { [id]: null };
    },
    registerNotificationHandler() {},
    unregisterNotificationHandler() {},
};
createRoot(document.getElementById('root')).render(
    <ThemeProvider theme={createTheme()}>
        <CssBaseline />
        <div style={{ height: '100vh' }}>
            <HealthPage
                socket={socket}
                worker={workerOf(ofType('instance'))}
                adaptersWorker={workerOf(ofType('adapter'))}
                hostsWorker={hostsWorker}
                host={host}
                user="tester"
                lang="de"
                canFix
                t={(key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), de[key] || key)}
            />
        </div>
    </ThemeProvider>,
);
