const assert = require('node:assert');

const {
    collectStateUsages,
    getSystemUsages,
    normalizeStateUsagesAnswer,
    SYSTEM_SOURCE,
} = require('../build/lib/stateUsages');

const translate = text => `[${text}]`;

const OBJECTS = {
    aliases: [
        {
            _id: 'alias.0.light',
            type: 'state',
            common: { name: { en: 'Light', de: 'Licht' }, alias: { id: 'hm-rpc.0.ABC.1.STATE' } },
        },
        {
            _id: 'alias.0.temp',
            type: 'state',
            common: { name: 'alias.0.temp', alias: { id: { read: 'hm-rpc.0.T.1.ACTUAL', write: 'hm-rpc.0.T.1.SET' } } },
        },
        { _id: 'alias.0.broken', type: 'state', common: { name: 'Broken' } },
    ],
    enums: [
        { _id: 'enum.rooms', type: 'enum', common: { name: { en: 'Rooms', de: 'Räume' }, members: [] } },
        {
            _id: 'enum.rooms.kitchen',
            type: 'enum',
            common: { name: { en: 'Kitchen', de: 'Küche' }, members: ['hm-rpc.0.ABC.1.STATE', 'other.0.x'] },
        },
    ],
    customs: {
        'hm-rpc.0.T.1.ACTUAL': { 'history.0': { enabled: true }, 'sql.0': { enabled: false } },
    },
};

describe('stateUsages: getSystemUsages', () => {
    it('finds an alias and an enum of a state', () => {
        const result = getSystemUsages(OBJECTS, ['hm-rpc.0.ABC.1.STATE'], 'de', translate);
        assert.deepStrictEqual(Object.keys(result), [SYSTEM_SOURCE]);
        assert.deepStrictEqual(result[SYSTEM_SOURCE], [
            {
                id: 'hm-rpc.0.ABC.1.STATE',
                access: ['read', 'write'],
                expectedTypes: ['state'],
                where: ['[Alias]', 'Licht (alias.0.light)'],
                objectId: 'alias.0.light',
            },
            { id: 'hm-rpc.0.ABC.1.STATE', where: ['Räume', 'Küche'], objectId: 'enum.rooms.kitchen' },
        ]);
    });

    it('splits an alias with separate read and write IDs', () => {
        const result = getSystemUsages(OBJECTS, ['hm-rpc.0.T.1.SET'], 'en', translate);
        assert.deepStrictEqual(result[SYSTEM_SOURCE], [
            {
                id: 'hm-rpc.0.T.1.SET',
                access: ['write'],
                expectedTypes: ['state'],
                where: ['[Alias]', 'alias.0.temp'],
                objectId: 'alias.0.temp',
            },
        ]);
    });

    it('reports custom settings under their instance, a disabled one as inactive', () => {
        const result = getSystemUsages(OBJECTS, ['hm-rpc.0.T.1.ACTUAL'], 'en', translate);
        assert.strictEqual(result['history.0'][0].active, true);
        assert.strictEqual(result['sql.0'][0].active, false);
        assert.strictEqual(result['sql.0'][0].link, '#tab-objects/customs/hm-rpc.0.T.1.ACTUAL');
        assert.strictEqual(result[SYSTEM_SOURCE].length, 1);
    });

    it('returns everything without ids', () => {
        const result = getSystemUsages(OBJECTS, undefined, 'en', translate);
        // 1 + 2 alias targets, 2 enum members
        assert.strictEqual(result[SYSTEM_SOURCE].length, 5);
        assert.strictEqual(result['history.0'].length, 1);
    });

    it('returns nothing for an unused ID', () => {
        assert.deepStrictEqual(getSystemUsages(OBJECTS, ['nothing.0.x'], 'en', translate), {});
    });
});

describe('stateUsages: normalizeStateUsagesAnswer', () => {
    it('preserves explicitly declared supported types without narrowing unknown alternatives', () => {
        const { usages } = normalizeStateUsagesAnswer({
            usages: [
                { id: 'a.0.x', expectedTypes: ['state', 'channel', 'state'] },
                { id: 'a.0.y', expectedTypes: ['state', 'unknown'] },
                { id: 'a.0.z', expectedTypes: [] },
                { id: 'a.0.w', expectedTypes: 'state' },
                { id: 'a.0.v', access: ['read'] },
            ],
        });
        assert.deepEqual(
            usages.map(u => u.expectedTypes),
            [['state', 'channel'], undefined, undefined, undefined, undefined],
        );
    });

    it('keeps the documented fields only', () => {
        const result = normalizeStateUsagesAnswer({
            version: 1,
            usages: [
                {
                    id: 'a.0.b',
                    pattern: 'yes',
                    access: ['read', 'delete'],
                    where: ['Script', 5],
                    objectId: 'script.js.x',
                    link: '#tab-javascript/script.js.x',
                    active: false,
                    runtime: true,
                    secret: 'source code',
                },
                { where: ['no id'] },
                null,
            ],
        });
        assert.deepStrictEqual(result, {
            usages: [
                {
                    id: 'a.0.b',
                    access: ['read'],
                    where: ['Script'],
                    objectId: 'script.js.x',
                    link: '#tab-javascript/script.js.x',
                    active: false,
                    runtime: true,
                },
            ],
        });
    });

    it('reports an invalid answer', () => {
        assert.deepStrictEqual(normalizeStateUsagesAnswer('timeout'), { usages: [], error: 'No valid answer' });
        assert.deepStrictEqual(normalizeStateUsagesAnswer({ error: 'Cannot read the views' }), {
            usages: [],
            error: 'Cannot read the views',
        });
    });
});

describe('stateUsages: collectStateUsages', () => {
    /**
     * An admin with the instances javascript.0 (running, supports the message), vis-2.0 (supports it, stopped)
     * and web.0 (does not support it)
     *
     * @param {(instance: string, message: object, callback: Function, options: object) => void} sendTo how the
     *   instances answer
     */
    function createAdapter(sendTo) {
        const instances = {
            'system.adapter.javascript.0': { common: { supportedMessages: { stateUsages: true } } },
            'system.adapter.vis-2.0': { common: { supportedMessages: { stateUsages: true } } },
            'system.adapter.web.0': { common: { messagebox: true } },
        };
        const views = {
            instance: Object.entries(instances).map(([id, value]) => ({ id, value })),
            state: OBJECTS.aliases.map(value => ({ id: value._id, value })),
            enum: OBJECTS.enums.map(value => ({ id: value._id, value })),
            custom: Object.entries(OBJECTS.customs).map(([id, value]) => ({ id, value })),
        };
        return {
            getObjectViewAsync: async (_design, search) => ({ rows: views[search] }),
            getForeignStateAsync: async id => ({ val: id === 'system.adapter.javascript.0.alive' }),
            sendTo,
        };
    }

    it('asks the running instances, marks the stopped ones and adds the system usages', async () => {
        const calls = [];
        const adapter = createAdapter((instance, command, message, callback, options) => {
            calls.push({ instance, command, message, options });
            callback({
                version: 1,
                usages: [{ id: 'hm-rpc.0.ABC.1.STATE', where: ['Script "Light"', 'Line 3'], access: ['trigger'] }],
            });
        });
        const result = await collectStateUsages(
            adapter,
            { ids: ['hm-rpc.0.ABC.1.STATE'], lang: 'de', user: 'system.user.admin' },
            translate,
        );
        assert.deepStrictEqual(calls, [
            {
                instance: 'javascript.0',
                command: 'getStateUsages',
                message: { ids: ['hm-rpc.0.ABC.1.STATE'], lang: 'de' },
                options: { user: 'system.user.admin' },
            },
        ]);
        assert.deepStrictEqual(Object.keys(result.sources).sort(), ['javascript.0', 'system', 'vis-2.0']);
        assert.deepStrictEqual(result.asked, ['javascript.0', 'vis-2.0']);
        assert.strictEqual(result.sources['javascript.0'].usages[0].where[0], 'Script "Light"');
        assert.deepStrictEqual(result.sources['vis-2.0'], { usages: [], notRunning: true });
        assert.strictEqual(result.sources.system.usages.length, 2);
    });
});

describe('stateUsages: collectStateUsages through the collector of the host', () => {
    /**
     * An admin with the hosts `nova` (runs the collectors) and `old` (js-controller 7.0)
     *
     * @param {Record<string, object>} instances the instance objects by ID
     * @param {Record<string, boolean>} [alive] the alive state of instances and hosts by ID
     */
    function createAdapter(instances, alive = {}) {
        const hostCalls = [];
        const hosts = {
            'system.host.nova': { type: 'host', common: { installedVersion: '8.0.1-alpha.1-20261213-27c7c6d64' } },
            'system.host.old': { type: 'host', common: { installedVersion: '7.0.7' } },
        };
        return {
            hostCalls,
            getObjectViewAsync: async (_design, search) => ({
                rows: search === 'instance' ? Object.entries(instances).map(([id, value]) => ({ id, value })) : [],
            }),
            getForeignObjectAsync: async id => hosts[id] || null,
            getForeignStateAsync: async id => ({ val: id.startsWith('system.host.') || !!alive[id] }),
            sendTo: (instance, command, message, callback) =>
                callback({ version: 1, usages: [{ id: 'a.0.b', where: [`asked ${instance}`] }] }),
            sendToHost: (host, command, message, callback) => {
                hostCalls.push({ host, command, message });
                if (command === 'checkFeatureSupported') {
                    callback({ result: message === 'CONTROLLER_STATE_USAGES' });
                } else {
                    callback({ version: 1, usages: [{ id: 'a.0.b', where: [`collected ${message.instance}`] }] });
                }
            },
        };
    }

    it('names the instances that are too old to tell their usages, and asks them nothing', async () => {
        const asked = [];
        const adapter = createAdapter(
            {
                'system.adapter.scenes.0': { common: { host: 'nova', version: '5.1.0' } },
                // a later release of an older branch: the version is no proof, the missing flag is
                'system.adapter.javascript.0': { common: { host: 'nova', version: '10.4.11' } },
                'system.adapter.vis-2.0': { common: { host: 'nova', supportedMessages: { stateUsages: true } } },
                // nobody knows that this one uses states
                'system.adapter.hue.0': { common: { host: 'nova' } },
            },
            {
                'system.adapter.scenes.0.alive': true,
                'system.adapter.javascript.0.alive': true,
                'system.adapter.vis-2.0.alive': true,
            },
        );
        const { sendTo } = adapter;
        adapter.sendTo = (instance, ...args) => {
            asked.push(instance);
            sendTo(instance, ...args);
        };
        const result = await collectStateUsages(adapter, { lang: 'en' }, translate);
        assert.deepStrictEqual(result.outdated, [
            { instance: 'scenes.0', version: '5.6.1' },
            { instance: 'javascript.0', version: '10.7.4' },
        ]);
        assert.deepStrictEqual(result.asked, ['vis-2.0']);
        assert.deepStrictEqual(asked, ['vis-2.0']);
        assert.strictEqual(result.sources['scenes.0'], undefined);
    });

    it('asks the host of an instance that has a collector, once per host for the feature', async () => {
        const adapter = createAdapter({
            'system.adapter.flow.0': { common: { host: 'nova', stateUsagesCollector: 'lib/stateUsages.mjs' } },
            'system.adapter.flow.1': { common: { host: 'nova', stateUsagesCollector: 'lib/stateUsages.mjs' } },
        });
        const result = await collectStateUsages(adapter, { ids: ['a.0.b'], lang: 'de' }, translate);
        assert.deepStrictEqual(result.asked, ['flow.0', 'flow.1']);
        assert.deepStrictEqual(result.sources['flow.0'].usages, [{ id: 'a.0.b', where: ['collected flow.0'] }]);
        assert.deepStrictEqual(result.sources['flow.1'].usages, [{ id: 'a.0.b', where: ['collected flow.1'] }]);
        assert.deepStrictEqual(
            adapter.hostCalls.map(call => call.command),
            ['checkFeatureSupported', 'getStateUsages', 'getStateUsages'],
        );
        assert.deepStrictEqual(adapter.hostCalls[1], {
            host: 'system.host.nova',
            command: 'getStateUsages',
            message: { ids: ['a.0.b'], lang: 'de', instance: 'flow.0' },
        });
    });

    it('asks a running instance itself, and its host only while it does not run', async () => {
        const instances = {
            'system.adapter.vis.0': {
                common: { host: 'nova', supportedMessages: { stateUsages: true }, stateUsagesCollector: 'lib/c.js' },
            },
        };
        const running = await collectStateUsages(
            createAdapter(instances, { 'system.adapter.vis.0.alive': true }),
            { lang: 'en' },
            translate,
        );
        assert.deepStrictEqual(running.sources['vis.0'].usages[0].where, ['asked vis.0']);
        const stopped = await collectStateUsages(createAdapter(instances), { lang: 'en' }, translate);
        assert.deepStrictEqual(stopped.sources['vis.0'].usages[0].where, ['collected vis.0']);
    });

    it('marks the instance as not running if the js-controller of its host is too old', async () => {
        const adapter = createAdapter({
            'system.adapter.flow.0': { common: { host: 'old', stateUsagesCollector: 'lib/stateUsages.mjs' } },
        });
        const result = await collectStateUsages(adapter, { lang: 'en' }, translate);
        assert.deepStrictEqual(result.sources['flow.0'], { usages: [], notRunning: true });
        // a js-controller older than 7.2.0 is not even asked whether it supports the feature
        assert.deepStrictEqual(adapter.hostCalls, []);
    });
});
