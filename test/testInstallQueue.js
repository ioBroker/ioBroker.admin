const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { InstallQueue, getInstallProgress } = requireTs('../src-admin/src/helpers/installQueue.ts', __filename);

/** A queue whose installations end when the test says so */
const createQueue = () => {
    const started = [];
    const test = { started, items: [] };
    test.queue = new InstallQueue(
        adapter => new Promise((resolve, reject) => started.push({ adapter, resolve, reject })),
        items => (test.items = items),
    );
    test.names = () => started.map(({ adapter }) => adapter);
    test.status = () => Object.fromEntries(test.items.map(({ adapter, status }) => [adapter, status]));
    /** End the last installation that was started */
    test.finish = async (exitCode = 0) => {
        started[started.length - 1].resolve(exitCode);
        await new Promise(resolve => setImmediate(resolve));
    };
    return test;
};

describe('Installation of the adapters of the setup wizard', () => {
    it('installs one after another', async () => {
        const test = createQueue();
        test.queue.select(['devices', 'vis-2']);
        assert.deepEqual(test.names(), ['devices']);
        assert.deepEqual(getInstallProgress(test.items), {
            busy: true,
            current: 1,
            total: 2,
            running: 'devices',
            failed: [],
            skipped: [],
        });

        await test.finish();
        assert.deepEqual(test.names(), ['devices', 'vis-2']);
        assert.equal(getInstallProgress(test.items).current, 2);

        await test.finish();
        assert.deepEqual(test.status(), { devices: 'done', 'vis-2': 'done' });
        assert.equal(getInstallProgress(test.items).busy, false);
    });

    it('goes on after an error and names the adapter', async () => {
        const test = createQueue();
        test.queue.select(['devices', 'vis-2', 'scenes']);
        await test.finish(25);
        test.started[1].reject(new Error('no connection'));
        await new Promise(resolve => setImmediate(resolve));
        await test.finish();
        const progress = getInstallProgress(test.items);
        assert.deepEqual([progress.busy, progress.failed], [false, ['devices', 'vis-2']]);
    });

    it('installs nothing twice if the step is visited again', async () => {
        const test = createQueue();
        test.queue.select(['devices', 'vis-2', 'scenes']);
        await test.finish();
        // "devices" is done, "vis-2" is being installed, "scenes" is not wanted any more
        test.queue.select(['devices', 'vis-2', 'history']);
        assert.deepEqual(test.status(), { devices: 'done', 'vis-2': 'running', history: 'waiting' });
        await test.finish();
        await test.finish();
        assert.deepEqual(test.names(), ['devices', 'vis-2', 'history']);
    });

    it('tries an adapter with an error again', async () => {
        const test = createQueue();
        test.queue.select(['devices']);
        await test.finish(1);
        test.queue.select(['devices']);
        assert.equal(test.status().devices, 'running');
        await test.finish();
        assert.deepEqual([test.names(), test.status()], [['devices', 'devices'], { devices: 'done' }]);
    });

    it('starts nothing more if the user does not want to wait', async () => {
        const test = createQueue();
        test.queue.select(['devices', 'vis-2']);
        test.queue.skip();
        assert.deepEqual(getInstallProgress(test.items), {
            busy: false,
            current: 0,
            total: 0,
            running: '',
            failed: [],
            skipped: ['devices', 'vis-2'],
        });
        await test.finish();
        // the host has finished it nevertheless
        assert.deepEqual([test.names(), test.status()], [['devices'], { devices: 'done', 'vis-2': 'skipped' }]);
    });

    it('has nothing to do without adapters', () => {
        const test = createQueue();
        test.queue.select([]);
        assert.deepEqual([test.items, test.started, getInstallProgress(test.items).busy], [[], [], false]);
    });
});
