const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const {
    parsePair,
    canMove,
    getPairSummary,
    getSelectableModes,
    getMode,
    getHostSettings,
    getHostSetting,
    changeHostSetting,
    changeMode,
    watchPair,
} = requireTs('../src-admin/src/helpers/redundancy.ts', __filename);

const { addSample, describeEvent, describeReason, getMainArea, getPercent, getSpeed, getSyncAreas, parseEvents } = requireTs(
    '../src-admin/src/helpers/redundancyDetails.ts',
    __filename,
);

const [A, B] = ['192.168.1.11', '192.168.1.12'];
const healthy = {
    master: A,
    slave: B,
    sharedAddress: '192.168.1.10',
    synchronized: true,
    partner: true,
    mainNetwork: true,
    directLine: true,
    router: true,
    partnerRouter: true,
    behind: 0,
    devices: JSON.stringify({ [A]: ['/dev/ttyUSB0'], [B]: [] }),
    problems: '{}',
};
const create = (redundancy, native = {}, common = {}) => ({
    common: { mode: 'daemon', platform: 'Javascript/Node.js', redundancy, ...common },
    native,
});

describe('Redundant pair', () => {
    it('is only there if js-controller shows it', () => {
        assert.equal(parsePair({}), null);
        assert.equal(parsePair({ master: A }), null);
        assert.deepEqual(parsePair(healthy), {
            ...healthy,
            devices: { [A]: ['/dev/ttyUSB0'], [B]: [] },
            problems: {},
            copying: '',
            progress: null,
        });
    });

    it('can be shown before all states are known', () => {
        const pair = parsePair({ master: A, slave: B });
        assert.deepEqual([pair.directLine, pair.behind, pair.devices, pair.problems], [null, null, {}, {}]);
        assert.deepEqual(parsePair({ ...healthy, problems: '[1' }).problems, {});
    });

    it('is read again after a reconnect, as the new master has written its state before', async () => {
        const prefix = 'system.host.pair.redundancy.';
        let subscriber = null;
        let onConnection = null;
        let states = {};
        const socket = {
            subscribeState: async (_id, cb) => (subscriber = cb),
            unsubscribeState: () => (subscriber = null),
            getForeignStates: async () => states,
            registerConnectionHandler: cb => (onConnection = cb),
            unregisterConnectionHandler: () => (onConnection = null),
        };
        let values;
        const stop = watchPair(socket, 'system.host.pair', newValues => (values = newValues));
        subscriber(`${prefix}master`, { val: A });
        subscriber(`${prefix}slave`, { val: B });
        assert.deepEqual(values, { master: A, slave: B });

        states = { [`${prefix}master`]: { val: B }, [`${prefix}slave`]: { val: A } };
        onConnection(false);
        onConnection(true);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(values, { master: B, slave: A });

        stop();
        assert.deepEqual([subscriber, onConnection], [null, null]);
    });

    it('says what is wrong, the worst first', () => {
        const getSeverity = change => getPairSummary(parsePair({ ...healthy, ...change }));
        assert.equal(getSeverity({}).severity, 'success');
        assert.equal(getSeverity({ directLine: null }).severity, 'success');
        assert.match(getSeverity({ directLine: false }).text, /direct line/);
        assert.match(getSeverity({ mainNetwork: false, problems: '{"a":"b"}' }).text, /only answers on the direct/);
        assert.equal(getSeverity({ problems: '{"system.adapter.zigbee.0":"no stick"}' }).severity, 'warning');
        assert.match(getSeverity({ synchronized: false }).text, /does not have all data/);
        assert.match(getSeverity({ synchronized: false, router: false }).text, /router does not answer/);
        assert.match(getSeverity({ synchronized: false, partnerRouter: false }).text, /does not see the router/);
        assert.match(getSeverity({ synchronized: false, partner: false }).text, /does not answer/);
        const problems = '{"iputils-arping":"is not installed"}';
        assert.match(getSeverity({ synchronized: false, problems }).text, /a program is missing/);
    });

    it('can move the role if both hosts hear each other and have the same data', () => {
        const isPossible = change => canMove(parsePair({ ...healthy, ...change }));
        assert.equal(isPossible({}), true);
        assert.equal(isPossible({ synchronized: false }), false);
        assert.equal(isPossible({ synchronized: false, router: false }), true);
        assert.equal(isPossible({ synchronized: false, partnerRouter: false }), true);
        assert.equal(isPossible({ synchronized: false, router: false, partner: false }), false);
        assert.equal(isPossible({ synchronized: false, problems: '{"iputils-ping":"is not installed"}' }), true);
    });

    describe('modes of an instance', () => {
        it('can always be cold and none, the others only if the adapter is prepared', () => {
            assert.deepEqual(getSelectableModes(create()), ['cold', 'none']);
            assert.deepEqual(getSelectableModes(create({ supportedModes: ['hot', 'warm'] })), [
                'cold',
                'warm',
                'hot',
                'none',
            ]);
            const supportedModes = ['hot'];
            assert.deepEqual(getSelectableModes(create({ supportedModes }, {}, { mode: 'schedule' })), [
                'cold',
                'none',
            ]);
            assert.deepEqual(getSelectableModes(create({ supportedModes }, {}, { platform: 'Python' })), [
                'cold',
                'none',
            ]);
        });

        it('fall back to cold as in js-controller', () => {
            assert.equal(getMode(create()), 'cold');
            assert.equal(getMode(create({ mode: 'hot' })), 'cold');
            assert.equal(getMode(create({ mode: 'hot', supportedModes: ['hot'] })), 'hot');
            assert.equal(getMode(create({ mode: 'none' })), 'none');
        });

        it('keep what the developer says when they are changed', () => {
            const instance = create({ supportedModes: ['hot'], mode: 'none', host: B });
            assert.deepEqual(changeMode(instance, 'hot', B), { supportedModes: ['hot'], mode: 'hot' });
            assert.deepEqual(changeMode(instance, 'none', A), { supportedModes: ['hot'], mode: 'none', host: A });
            assert.deepEqual(changeMode(instance, 'none', ''), { supportedModes: ['hot'], mode: 'none' });
        });
    });

    describe('settings per host', () => {
        const native = { port: '/dev/serial/by-id/usb-a', baudRate: 9600, name: 'x', list: ['/dev/null'] };

        it('are what the developer says and all devices', () => {
            assert.deepEqual(getHostSettings(create(undefined, native)), ['port']);
            assert.deepEqual(getHostSettings(create({ hostSpecific: ['baudRate', 'list'] }, native)), [
                'baudRate',
                'port',
            ]);
            assert.deepEqual(getHostSettings(create({ hosts: { [B]: { name: 'y' } } }, native)), ['port', 'name']);
        });

        it('can be in an object', () => {
            const nested = { params: { comName: '/dev/ttyUSB0', baudRate: 9600 }, 'a.b': 'x' };
            const instance = create({ hostSpecific: ['params.baudRate', 'a.b', 'missing.name'] }, nested);
            assert.deepEqual(getHostSettings(instance), [
                'params.baudRate',
                'a.b',
                'missing.name',
                'params.comName',
            ]);
            assert.equal(getHostSetting(instance, A, 'params.comName'), '/dev/ttyUSB0');
            assert.equal(getHostSetting(instance, A, 'missing.name'), '');
            const { hosts } = changeHostSetting(instance, B, 'params.baudRate', '19200');
            assert.deepEqual(hosts, { [B]: { 'params.baudRate': 19200 } });
            assert.equal(getHostSetting(create({ hosts }, nested), B, 'params.baudRate'), '19200');
        });

        it('replace the normal ones only where they are different', () => {
            const instance = create({ mode: 'warm' }, native);
            const redundancy = changeHostSetting(instance, B, 'port', '/dev/serial/by-id/usb-b');
            assert.deepEqual(redundancy, { mode: 'warm', hosts: { [B]: { port: '/dev/serial/by-id/usb-b' } } });

            const changed = create(redundancy, native);
            assert.equal(getHostSetting(changed, A, 'port'), native.port);
            assert.equal(getHostSetting(changed, B, 'port'), '/dev/serial/by-id/usb-b');
            assert.deepEqual(changeHostSetting(changed, B, 'port', native.port), { mode: 'warm' });
        });

        it('stay numbers', () => {
            const instance = create({}, native);
            assert.deepEqual(changeHostSetting(instance, B, 'baudRate', '115200').hosts[B], { baudRate: 115200 });
            assert.deepEqual(changeHostSetting(instance, B, 'baudRate', '').hosts[B], { baudRate: '' });
        });
    });
});

describe('Copy of a redundant pair', () => {
    const same = { type: 'jsonl', state: 'same', count: 10, behind: 0,
            copying: '',
            progress: null, sentAt: 1 };
    const create = (change = {}) => ({
        time: 1_000,
        master: A,
        slave: B,
        bytesSent: 0,
        hosts: { [A]: {}, [B]: {} },
        databases: { objects: same, states: same, files: same },
        folders: {
            copiedAt: 1,
            progress: { 'zigbee.0': { files: 2, size: 1_000, missingFiles: 0, missingSize: 0 } },
            notCopied: [],
        },
        packages: { state: 'same', total: 5, different: 0, adapters: { mqtt: { state: 'same' } } },
        running: [],
        ...change,
    });
    const getStates = details => Object.fromEntries(getSyncAreas(details).map(({ name, state }) => [name, state]));

    it('says that everything is the same', () => {
        const areas = getSyncAreas(create());
        assert.deepEqual(
            areas.map(({ name }) => name),
            ['objects', 'states', 'files', 'folders', 'adapters'],
        );
        assert(areas.every(({ state, percent }) => state === 'same' && percent === 100));
        assert.equal(getMainArea(areas).state, 'same');
        // some changes are always on the way
        const databases = { objects: { ...same, state: 'behind', behind: 2 } };
        assert.equal(getStates(create({ databases })).objects, 'same');
    });

    it('says how far something is, and tells the most important one first', () => {
        const copy = { done: 30, total: 40, unit: 'files', current: 'vis.0/main/a.png' };
        const details = create({
            databases: { objects: { ...same, state: 'behind', behind: 200 }, files: { ...same, state: 'copying', copy } },
        });
        const main = getMainArea(getSyncAreas(details));
        assert.deepEqual(main, {
            name: 'files',
            state: 'copying',
            percent: 75,
            missingSize: null,
            current: 'vis.0/main/a.png',
            files: { done: 30, total: 40 },
        });
    });

    it('never says 100 % as long as something is missing', () => {
        const folder = { files: 1_000, size: 1_000_000, missingFiles: 1, missingSize: 1 };
        const folders = { copiedAt: null, progress: { 'history.0': folder }, notCopied: [] };
        const area = getSyncAreas(create({ folders })).find(({ name }) => name === 'folders');
        assert.deepEqual([area.state, area.percent, area.missingSize], ['copying', 99, 1]);
        // an empty file has no size
        folders.progress['history.0'] = { files: 1, size: 0, missingFiles: 1, missingSize: 0 };
        assert.equal(getSyncAreas(create({ folders })).find(({ name }) => name === 'folders').percent, 99);
        assert.equal(getPercent(999, 1_000), 99);
        assert.equal(getPercent(5, null), null);
    });

    it('knows the states of the adapters', () => {
        const base = { total: 5, different: 1 };
        for (const [packages, expected] of [
            [null, 'waiting'],
            [{ ...base, state: 'unknown', adapters: {} }, 'waiting'],
            [{ ...base, state: 'copying', adapters: { mqtt: { state: 'copying' } } }, 'copying'],
            [{ ...base, state: 'ready', adapters: { mqtt: { state: 'ready' } } }, 'waiting'],
            [{ ...base, state: 'npm', adapters: { mqtt: { state: 'installing' } } }, 'copying'],
            [{ ...base, state: 'npm', adapters: { mqtt: { state: 'same' } } }, 'same'],
            [{ ...base, state: 'npm', adapters: { mqtt: { state: 'failed' } } }, 'problem'],
            [{ ...base, state: 'failed', adapters: {} }, 'problem'],
        ]) {
            assert.equal(getStates(create({ packages })).adapters, expected, JSON.stringify(packages));
        }
    });

    it('knows that the slave is not connected', () => {
        const disconnected = { ...same, state: 'disconnected', behind: null };
        const details = create({
            hosts: { [A]: {} },
            databases: { objects: disconnected, states: disconnected },
            folders: { copiedAt: null, progress: null, notCopied: [] },
            packages: null,
        });
        assert.deepEqual(new Set(Object.values(getStates(details))), new Set(['disconnected']));
    });

    it('knows how fast it is', () => {
        assert.equal(getSpeed([]), null);
        let samples = [];
        for (let i = 0; i <= 10; i++) {
            samples = addSample(samples, { time: i * 1_000, bytesSent: i < 5 ? 0 : (i - 5) * 2_000 });
        }
        assert.equal(getSpeed(samples), 2_000);
        // after the role was moved the other host starts at zero
        samples = addSample(samples, { time: 11_000, bytesSent: 10 });
        assert.equal(getSpeed(samples), null);
    });

    it('says what has happened', () => {
        const event = { ts: 1, ok: true, host: B };
        assert.deepEqual(describeEvent({ ...event, type: 'master', text: 'The master does not answer' }), [
            ['%s is the master now', B],
            ['The master does not answer'],
        ]);
        assert.deepEqual(describeEvent({ ...event, type: 'router', ok: false }), [['%s does not see the router', B]]);
        assert.deepEqual(describeEvent({ ...event, type: 'copied', name: 'files', time: 1_234 }), [
            ['%s has got a whole copy: %s, %s', B, 'Files', '1.2 s'],
        ]);
        assert.deepEqual(describeEvent({ ...event, type: 'problem', ok: false, name: 'zigbee.0', text: 'no stick' }), [
            ['Problem on %s: %s', B, 'zigbee.0'],
            ['no stick'],
        ]);
        assert.deepEqual(describeReason('version 1.0.0 of the adapter is installed, but the master has 1.1.0'), [
            'Version %s is installed, but the master has %s',
            '1.0.0',
            '1.1.0',
        ]);
        assert.deepEqual(describeReason('not the same processor: arm64 here, x64 on the master'), [
            'Not the same processor: %s on the slave, %s on the master',
            'arm64',
            'x64',
        ]);
        assert.deepEqual(parseEvents('[{"ts":1}]'), [{ ts: 1 }]);
        assert.deepEqual(parseEvents(undefined), []);
        assert.deepEqual(parseEvents('{}'), []);
    });
});
