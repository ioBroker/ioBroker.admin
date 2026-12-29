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
    let usages = { asked: [], sources: {} };
    return {
        objects,
        calls,
        setUsages: data => (usages = data),
        socket: {
            async getCurrentInstance() {
                return 'admin.0';
            },
            async subscribeOnInstance() {
                return {};
            },
            async sendTo(_instance, command) {
                assert.equal(command, 'admin:getStateUsages');
                return copy(usages);
            },
            async getObject(id) {
                return copy(objects[id]);
            },
            async getObjects(update) {
                assert.equal(update, true);
                return copy(objects);
            },
            async setObject(id, obj) {
                calls.push(['set', id]);
                objects[id] = copy(obj);
            },
            async delObject(id) {
                calls.push(['delete', id]);
                delete objects[id];
            },
        },
    };
}

describe('Health: explicit alias repair and safe deletion', () => {
    let helper;
    before(async () => {
        const bundle = await build({
            entryPoints: [path.join(__dirname, '../src-admin/src/components/SystemHealth/aliasRepair.ts')],
            bundle: true,
            platform: 'node',
            format: 'cjs',
            write: false,
            plugins: [
                {
                    name: 'browser-only-gui',
                    setup(build) {
                        build.onResolve({ filter: /^@iobroker\/gui-components$/ }, () => ({
                            path: 'gui',
                            namespace: 'stub',
                        }));
                        build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
                            contents: 'exports.I18n = { t: key => key };',
                            loader: 'js',
                        }));
                    },
                },
            ],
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
            const before = copy(f.objects[aliasId]);
            const review = await helper.reviewAliasDeletion(f.socket, before, 'en');
            await assert.rejects(() => helper.deleteAlias(f.socket, before, review, 'en', t), /valid target again/);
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

    it('refuses repair or deletion if the old target now exists again', async () => {
        const f = socketFixture();
        const before = copy(f.objects[aliasId]);
        const review = await helper.reviewAliasDeletion(f.socket, before, 'en');
        f.objects[missing] = state(missing);
        await assert.rejects(() => helper.repairAlias(f.socket, before, good, t), /valid target again/);
        await assert.rejects(() => helper.deleteAlias(f.socket, before, review, 'en', t), /valid target again/);
        assert.deepEqual(f.calls, []);
    });

    it('generates only the alias object backup and deletes only that alias after a clean recheck', async () => {
        const f = socketFixture();
        const before = copy(f.objects[aliasId]);
        assert.deepEqual(JSON.parse(helper.aliasBackup(before)), { [aliasId]: before });
        const review = await helper.reviewAliasDeletion(f.socket, before, 'en');
        assert.deepEqual(review, { references: [], incomplete: [] });
        await helper.deleteAlias(f.socket, before, review, 'en', t);
        assert.deepEqual(f.calls, [['delete', aliasId]]);
        assert.ok(f.objects[good]);
        assert.ok(f.objects['alias.0.other']);
    });

    it('blocks inactive references, matching patterns, and stored configuration mentions', async () => {
        const f = socketFixture();
        const before = copy(f.objects[aliasId]);
        f.setUsages({
            asked: ['javascript.0'],
            sources: {
                'javascript.0': {
                    usages: [
                        { id: aliasId, where: ['Disabled script'], active: false },
                        { id: 'alias.0.*', where: ['Wildcard'], pattern: true },
                    ],
                },
            },
        });
        f.objects['script.js.hidden'] = {
            _id: 'script.js.hidden',
            type: 'script',
            common: { source: "getState('alias.0.light')" },
            native: {},
        };
        const review = await helper.reviewAliasDeletion(f.socket, before, 'en');
        assert.equal(review.references.length, 3);
        await assert.rejects(() => helper.deleteAlias(f.socket, before, review, 'en', t), /Cannot safely delete/);
        assert.deepEqual(f.calls, []);
    });

    it('keeps an alias that has its own voice assistant or custom history configuration', async () => {
        const f = socketFixture();
        f.objects[aliasId].common.smartName = 'Light';
        const before = copy(f.objects[aliasId]);
        const review = await helper.reviewAliasDeletion(f.socket, before, 'en');
        assert.deepEqual(review.references, [aliasId]);
        await assert.rejects(() => helper.deleteAlias(f.socket, before, review, 'en', t), /Cannot safely delete/);
        assert.deepEqual(f.calls, []);
    });

    it('blocks incomplete or unavailable reference coverage', async () => {
        const f = socketFixture();
        const before = copy(f.objects[aliasId]);
        f.objects['system.adapter.yahka.0'] = {
            _id: 'system.adapter.yahka.0',
            type: 'instance',
            common: {},
            native: {},
        };
        f.setUsages({ asked: ['javascript.0'], sources: { 'javascript.0': { timeout: true, usages: [] } } });
        const review = await helper.reviewAliasDeletion(f.socket, before, 'en');
        assert.deepEqual(review.incomplete, ['javascript.0', 'system.adapter.yahka.0']);
        await assert.rejects(() => helper.deleteAlias(f.socket, before, review, 'en', t), /Cannot safely delete/);
        assert.deepEqual(f.calls, []);
    });

    it('rejects a new reference between review and delete', async () => {
        const f = socketFixture();
        const before = copy(f.objects[aliasId]);
        const review = await helper.reviewAliasDeletion(f.socket, before, 'en');
        f.setUsages({ asked: ['vis-2.0'], sources: { 'vis-2.0': { usages: [{ id: aliasId, where: ['View'] }] } } });
        await assert.rejects(() => helper.deleteAlias(f.socket, before, review, 'en', t), /references have changed/);
        assert.deepEqual(f.calls, []);
    });

    it('rejects a new child, so deleting never removes a branch', async () => {
        const f = socketFixture();
        const before = copy(f.objects[aliasId]);
        const review = await helper.reviewAliasDeletion(f.socket, before, 'en');
        f.objects[aliasId + '.child'] = state(aliasId + '.child');
        await assert.rejects(() => helper.deleteAlias(f.socket, before, review, 'en', t), /references have changed/);
        assert.deepEqual(f.calls, []);
    });
});
