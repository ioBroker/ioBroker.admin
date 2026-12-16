/**
 * Just enough of an adapter for the system health: objects and states in memory, the notifications are collected.
 * Used by the tests in node and, bundled, in the browser.
 *
 * @param {Record<string, any>} objects all objects, by ID
 * @param {Record<string, any>} states all states, by ID
 * @param {string} namespace e.g. `admin.0`
 * @param {(id: string, state: any) => void} [onState] called when the adapter writes a state
 */
function fakeAdapter(objects, states, namespace = 'admin.0', onState) {
    const own = id => `${namespace}.${id}`;
    const set = (id, val, ack) => {
        const old = states[own(id)];
        const state = { val, ack, ts: Date.now(), lc: old?.val === val ? old.lc : Date.now() };
        states[own(id)] = state;
        onState?.(own(id), state);
    };
    const rows = filter =>
        Object.values(objects)
            .filter(filter)
            .map(doc => ({ id: doc._id, value: doc, doc }));
    return {
        namespace,
        notifications: [],
        hostAnswers: {},
        /** What instances answer to `sendTo`, by instance: a value, or a function of the command and the message */
        instanceAnswers: {},
        /** The messages sent to instances: `[instance, command, message]` */
        sent: [],
        log: { debug() {}, info() {}, warn() {}, error() {} },
        async getObjectAsync(id) {
            return objects[own(id)] || null;
        },
        async getForeignObjectAsync(id) {
            return objects[id] || null;
        },
        async setForeignObjectAsync(id, obj) {
            objects[id] = { _id: id, ...JSON.parse(JSON.stringify(obj)) };
        },
        async setObjectAsync(id, obj) {
            objects[own(id)] = { _id: own(id), ...JSON.parse(JSON.stringify(obj)) };
        },
        async getStateAsync(id) {
            return states[own(id)] || null;
        },
        async setStateAsync(id, val, ack) {
            set(id, val, ack);
        },
        async setStateChangedAsync(id, val, ack) {
            if (states[own(id)]?.val !== val) {
                set(id, val, ack);
            }
        },
        async getForeignStateAsync(id) {
            return states[id] || null;
        },
        async getForeignStatesAsync(ids) {
            return Object.fromEntries(ids.filter(id => states[id]).map(id => [id, states[id]]));
        },
        async getObjectViewAsync(_design, type, { startkey }) {
            return { rows: rows(obj => obj.type === type && obj._id.startsWith(startkey)) };
        },
        async getObjectListAsync() {
            return { rows: rows(() => true) };
        },
        sendTo(instance, command, message, callback) {
            this.sent.push([instance, command, message]);
            const answer = this.instanceAnswers[instance];
            // an instance without an answer does not answer at all
            if (answer !== undefined) {
                setTimeout(() => callback(typeof answer === 'function' ? answer(command, message) : answer), 0);
            }
        },
        sendToHost(host, _command, _message, callback) {
            callback({ result: this.hostAnswers[host] || {} });
        },
        async registerNotification(scope, category, text) {
            this.notifications.push({ scope, category, text });
        },
        setInterval(fn, ms) {
            return setInterval(fn, ms);
        },
        clearInterval(timer) {
            clearInterval(timer);
        },
    };
}

module.exports = { fakeAdapter };
