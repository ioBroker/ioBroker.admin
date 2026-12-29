/**
 * The admin adapter in the browser tests: the real monitor of the system health with objects and states in memory,
 * and a socket that answers `admin:health`, delivers the state `admin.0.health.report` and does the repairs. What the
 * disk holds (`admin:disk`) the test answers itself with `backend.disk(message)`.
 */
import { collectAdapterHealth } from '../../src/lib/health/adapters';
import { HealthMonitor } from '../../src/lib/health/monitor';
import { fakeAdapter } from './fakeAdapter';

const copy = obj => JSON.parse(JSON.stringify(obj));

/**
 * @param {object} options
 * @param {Record<string, any>} options.objects all objects, by ID
 * @param {Record<string, any>} options.states all states, by ID
 * @param {() => any} [options.usages] what the scripts and views use
 */
export function createBackend({ objects, states, usages }) {
    const listeners = new Map();
    const emit = (id, state) => listeners.get(id)?.forEach(cb => cb(id, state));
    /** Who follows the changes of an object, e.g. the switches of admin in `system.config` */
    const objectListeners = new Map();
    const emitObject = id => objectListeners.get(id)?.forEach(cb => cb(id, objects[id] ? copy(objects[id]) : null));
    const adapter = fakeAdapter(objects, states, 'admin.0', emit);
    const monitor = new HealthMonitor(adapter, {
        language: () => 'de',
        translate: text => text,
        getUsages: async () => {
            await new Promise(resolve => setTimeout(resolve, 20));
            return usages?.() || { sources: {} };
        },
        // the answers of the instances are in `adapter.instanceAnswers`
        getAdapterHealth: off => collectAdapterHealth(adapter, 'de', off),
        // the tests look themselves: no timer, the objects are read every time, and no deep check by itself
        timing: { tick: 1e9, objects: 0, firstAudit: 1e9, notifyAfter: 0 },
    });
    const backend = {
        adapter,
        monitor,
        listeners,
        /** Is the user an administrator */
        canChange: true,
        /** Read the hosts and instances again, as the admin adapter does every few seconds */
        tick: () => monitor.tick(),
    };
    /** What a repair changed: the admin adapter would see it within a minute */
    const changed = () => setTimeout(() => void monitor.tick(), 0);
    /** The messages of the page to Mio (`admin:mio`), the summaries apart */
    backend.mioSent = [];
    backend.summarySent = [];
    /** The messages of the page to free up disk space (`admin:disk`) */
    backend.diskSent = [];
    backend.socket = {
        async getCurrentInstance() {
            return 'admin.0';
        },
        // no pushed answers: the plain answer of sendTo
        async subscribeOnInstance() {
            return null;
        },
        async sendTo(instance, command, message) {
            if (instance === 'admin.0' && command === 'admin:mio' && message?.cmd === 'summary') {
                // the page asks for it by itself after every check: `backend.summary(message)`
                backend.summarySent.push(copy(message));
                return copy(backend.summary ? await backend.summary(message) : { error: 'No AI in this test' });
            }
            if (instance === 'admin.0' && command === 'admin:mio') {
                // what the test lets Mio answer: `backend.mio(message)`
                backend.mioSent.push(copy(message));
                return copy(backend.mio ? await backend.mio(message) : { error: 'Mio has no brain in this test' });
            }
            if (instance === 'admin.0' && command === 'admin:disk') {
                backend.diskSent.push(copy(message));
                return copy(backend.disk ? await backend.disk(message) : { error: 'No disk in this test' });
            }
            if (instance === 'admin.0' && command === 'admin:getStateUsages') {
                return copy(usages?.() || { asked: [], sources: {} });
            }
            if (instance !== 'admin.0' || command !== 'admin:health') {
                return null;
            }
            return copy(await monitor.handle(message, backend.canChange));
        },
        async subscribeState(id, cb) {
            for (const key of Array.isArray(id) ? id : [id]) {
                if (!listeners.has(key)) {
                    listeners.set(key, new Set());
                }
                listeners.get(key).add(cb);
                if (states[key]) {
                    cb(key, states[key]);
                }
            }
        },
        unsubscribeState(id, cb) {
            for (const key of Array.isArray(id) ? id : [id]) {
                listeners.get(key)?.delete(cb);
                if (!listeners.get(key)?.size) {
                    listeners.delete(key);
                }
            }
        },
        async getCompactHosts() {
            return Object.values(objects)
                .filter(obj => obj.type === 'host')
                .map(obj => ({ _id: obj._id, common: { name: obj.common.name } }));
        },
        async getObjects() {
            return copy(objects);
        },
        async getObject(id) {
            return objects[id] ? copy(objects[id]) : null;
        },
        async getState(id) {
            return states[id] ? copy(states[id]) : null;
        },
        /** Only for `delState`, which the connection of admin has no method for */
        getRawSocket: () => ({
            emit(command, id, callback) {
                if (command !== 'delState') {
                    callback(`Unknown command ${command}`);
                    return;
                }
                delete states[id];
                changed();
                callback(null);
            },
        }),
        async getObjectViewSystem(type, start, end) {
            return Object.fromEntries(
                Object.values(objects)
                    .filter(obj => obj.type === type && obj._id >= start && obj._id <= end)
                    .map(obj => [obj._id, copy(obj)]),
            );
        },
        async getAdapterInstances(name) {
            return Object.values(objects)
                .filter(obj => obj.type === 'instance' && obj._id.startsWith(`system.adapter.${name}.`))
                .map(copy);
        },
        async setObject(id, obj) {
            // as js-controller: the settings of an instance in `common.custom` are removed only with null, a
            // missing one is taken from the stored object, and so is a missing `common.custom`
            const stored = objects[id]?.common?.custom;
            if (stored && obj.common) {
                const custom = { ...stored, ...obj.common.custom };
                for (const key of Object.keys(custom)) {
                    if (custom[key] === null) {
                        delete custom[key];
                    }
                }
                if (Object.keys(custom).length) {
                    obj.common.custom = custom;
                } else {
                    delete obj.common.custom;
                }
            }
            objects[id] = obj;
            emitObject(id);
            changed();
        },
        async extendObject(id, patch) {
            objects[id] = { _id: id, ...objects[id], common: { ...objects[id]?.common, ...patch.common } };
            emitObject(id);
            changed();
        },
        async subscribeObject(id, cb) {
            if (!objectListeners.has(id)) {
                objectListeners.set(id, new Set());
            }
            objectListeners.get(id).add(cb);
        },
        async unsubscribeObject(id, cb) {
            objectListeners.get(id)?.delete(cb);
        },
        /** The rights of the user, as the socket knows them after the login */
        hasPermission() {
            return backend.canChange;
        },
        async delObject(id) {
            delete objects[id];
            emitObject(id);
            changed();
        },
        async delObjects(id) {
            Object.keys(objects)
                .filter(key => key === id || key.startsWith(`${id}.`))
                .forEach(key => delete objects[key]);
            changed();
        },
    };
    return backend;
}
