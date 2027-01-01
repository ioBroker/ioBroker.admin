const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');

const aliasId = 'alias.0.light';
const good = 'hue.0.light.on';
const missing = 'hue.0.light.old';
const copy = obj => (obj === undefined ? undefined : JSON.parse(JSON.stringify(obj)));
const t = (key, value) => (value === undefined ? key : key.replace('%s', value));
const state = (id, common = {}) => ({ _id: id, type: 'state', common, native: {} });

function socketFixture(alias = state(aliasId, { alias: { id: missing } })) {
    const objects = {
        [aliasId]: alias,
        [good]: state(good),
        'hue.0.light': { _id: 'hue.0.light', type: 'channel', common: {}, native: {} },
        'alias.0.other': state('alias.0.other', { alias: { id: good } }),
    };
    const calls = [];
    return {
        objects,
        calls,
        socket: {
            async getObject(id) {
                return copy(objects[id]);
            },
            async setObject(id, obj) {
                calls.push(['set', id]);
                objects[id] = copy(obj);
            },
        },
    };
}

describe('Health: explicit alias repair', () => {
    let helper;
    before(async () => {
        const bundle = await build({
            entryPoints: [path.join(__dirname, '../src-admin/src/components/SystemHealth/aliasRepair.ts')],
            bundle: true,
            platform: 'node',
            format: 'cjs',
            write: false,
        });
        const module = { exports: {} };
        new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(module, module.exports, require);
        helper = module.exports;
    });

    it('replaces a broken target, preserving all other metadata and formulas', async () => {
        const alias = state(aliasId, { type: 'boolean', alias: { id: missing, read: '!val', write: '!val' } });
        const f = socketFixture(alias);
        await helper.repairAlias(f.socket, copy(alias), good, t);
        assert.deepEqual(f.objects[aliasId], {
            ...alias,
            common: { ...alias.common, alias: { ...alias.common.alias, id: good } },
        });
        assert.deepEqual(f.calls, [['set', aliasId]]);
    });

    it('preserves the separate write target when repairing the read target', async () => {
        const separate = 'hue.0.light.write';
        const alias = state(aliasId, { alias: { id: { read: missing, write: separate }, read: 'val * 2' } });
        const f = socketFixture(alias);
        f.objects[separate] = state(separate);
        await helper.repairAlias(f.socket, copy(alias), { read: good, write: separate }, t);
        assert.deepEqual(f.objects[aliasId].common.alias, { id: { read: good, write: separate }, read: 'val * 2' });
        assert.deepEqual(f.calls, [['set', aliasId]]);
    });

    it('keeps an intentionally empty disabled direction when repairing a one-sided alias', async () => {
        for (const direction of ['read', 'write']) {
            const other = direction === 'read' ? 'write' : 'read';
            const alias = state(aliasId, { [other]: false, alias: { id: { [direction]: missing, [other]: '' } } });
            const f = socketFixture(alias);
            const targets = { [direction]: good, [other]: '' };
            await helper.repairAlias(f.socket, copy(alias), targets, t);
            assert.deepEqual(f.objects[aliasId].common.alias.id, targets);
            await assert.rejects(
                () => helper.repairAlias(f.socket, copy(f.objects[aliasId]), targets, t),
                /valid target again/,
            );
            assert.deepEqual(f.calls, [['set', aliasId]]);
        }
    });

    it('requires a target in an enabled direction and does not erase an existing mapping', async () => {
        const alias = state(aliasId, { write: false, alias: { id: { read: missing, write: good } } });
        const f = socketFixture(alias);
        await assert.rejects(
            () => helper.repairAlias(f.socket, copy(alias), { read: good, write: '' }, t),
            /Select an existing state/,
        );
        await assert.rejects(
            () => helper.repairAlias(f.socket, copy(alias), { read: '', write: good }, t),
            /Select an existing state/,
        );
        assert.deepEqual(f.calls, []);
    });

    it('refuses channels, missing targets and other aliases', async () => {
        const f = socketFixture();
        for (const id of ['hue.0.light', missing, 'alias.0.other', '']) {
            await assert.rejects(
                () => helper.repairAlias(f.socket, copy(f.objects[aliasId]), id, t),
                /Select an existing state/,
            );
        }
        assert.deepEqual(f.calls, []);
    });

    it('refuses changes to an alias that was edited since opening the dialog', async () => {
        const f = socketFixture();
        const before = copy(f.objects[aliasId]);
        f.objects[aliasId].common.name = 'Edited';
        await assert.rejects(() => helper.repairAlias(f.socket, before, good, t), /alias has changed/);
        assert.deepEqual(f.calls, []);
    });

    it('refuses the repair if the old target now exists again', async () => {
        const f = socketFixture();
        const before = copy(f.objects[aliasId]);
        f.objects[missing] = state(missing);
        await assert.rejects(() => helper.repairAlias(f.socket, before, good, t), /valid target again/);
        assert.deepEqual(f.calls, []);
    });
});
