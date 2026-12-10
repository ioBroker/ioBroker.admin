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
                where: ['[Alias]', 'Licht (alias.0.light)'],
                objectId: 'alias.0.light',
            },
            { id: 'hm-rpc.0.ABC.1.STATE', where: ['Räume', 'Küche'], objectId: 'enum.rooms.kitchen' },
        ]);
    });

    it('splits an alias with separate read and write IDs', () => {
        const result = getSystemUsages(OBJECTS, ['hm-rpc.0.T.1.SET'], 'en', translate);
        assert.deepStrictEqual(result[SYSTEM_SOURCE], [
            { id: 'hm-rpc.0.T.1.SET', access: ['write'], where: ['[Alias]', 'alias.0.temp'], objectId: 'alias.0.temp' },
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
