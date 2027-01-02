const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const {
    parsePair,
    canMove,
    getBoundInstances,
    getPairSummary,
    getSelectableModes,
    getMode,
    getHostSettings,
    getHostSetting,
    changeHostSetting,
    changeMode,
    getDifferentSettings,
    hasHostSetting,
    isEncrypted,
    saveRedundancy,
    watchPair,
} = requireTs('../src-admin/src/helpers/redundancy.ts', __filename);

const { getSettingNames } = requireTs('../src-admin/src/helpers/settingNames.ts', __filename);
const { findMovedAdmin } = requireTs('../src-admin/src/helpers/slavePage.ts', __filename);
const {
    addSample,
    describeEvent,
    describeReason,
    getHostRecords,
    getMainArea,
    getPercent,
    getSpeed,
    getSyncAreas,
    parseEvents,
} = requireTs('../src-admin/src/helpers/redundancyDetails.ts', __filename);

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

        // the pair has ended, and js-controller has deleted the states before admin started
        states = {};
        onConnection(true);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(values, {});

        // a host that works alone has no states, this has to be known too
        states = {};
        let count = 0;
        const stopSecond = watchPair(socket, 'system.host.alone', newValues => {
            count++;
            assert.deepEqual(newValues, {});
        });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(count, 1);
        stopSecond();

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
        const clock = 'the clock of the slave is 26 s behind the one of the master';
        assert.match(getSeverity({ problems: JSON.stringify({ clock }) }).text, /clocks of both hosts/);
        const others = JSON.stringify({ clock, 'system.adapter.zigbee.0': 'no stick' });
        assert.match(getSeverity({ problems: others }).text, /not everything works there/);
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

    it('knows the instances that only work on one host', () => {
        const instances = [
            { _id: 'system.adapter.zigbee.0', ...create({ mode: 'none', host: B }, {}, { enabled: true }) },
            { _id: 'system.adapter.zigbee.1', ...create({ mode: 'none', host: B }, {}, { enabled: false }) },
            { _id: 'system.adapter.ble.0', ...create({ mode: 'none', host: A }, {}, { enabled: true }) },
            { _id: 'system.adapter.admin.0', ...create(undefined, {}, { enabled: true }) },
        ];
        assert.deepEqual(getBoundInstances(instances, B), ['zigbee.0']);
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
            assert.deepEqual(getHostSettings(instance), ['params.baudRate', 'a.b', 'missing.name', 'params.comName']);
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

        it('can be encrypted, and are stored again even if they are the same', () => {
            const instance = { ...create({ hostSpecific: ['password'] }, { password: 'encrypted 1' }) };
            instance.encryptedNative = ['password'];
            assert.deepEqual([isEncrypted(instance, 'password'), isEncrypted(instance, 'host')], [true, false]);
            assert.equal(isEncrypted(create({}), 'password'), false);
            assert.equal(hasHostSetting(instance, B, 'password'), false);
            const redundancy = changeHostSetting(instance, B, 'password', 'encrypted 2');
            assert.deepEqual(redundancy.hosts, { [B]: { password: 'encrypted 2' } });
            const changed = create(redundancy, instance.native);
            assert.deepEqual(
                [A, B].map(host => hasHostSetting(changed, host, 'password')),
                [false, true],
            );
            assert.equal(changeHostSetting(changed, B, 'password', null).hosts, undefined);
        });

        it('are different if one host has another value', async () => {
            const { hostSpecific, ...native2 } = { hostSpecific: ['host', 'port'], host: 'localhost', port: 3306 };
            const instance = create({ hostSpecific }, native2);
            assert.deepEqual(getDifferentSettings(instance, [A, B]), []);
            const redundancy = changeHostSetting(instance, B, 'host', '192.168.1.52');
            assert.deepEqual(getDifferentSettings(create(redundancy, native2), [A, B]), ['host']);

            const objects = { x: { ...instance, _id: 'x' } };
            const socket = {
                getObject: async id => objects[id],
                setObject: async (id, obj) => (objects[id] = obj),
            };
            assert.equal(await saveRedundancy(socket, 'y', redundancy), null);
            assert.deepEqual((await saveRedundancy(socket, 'x', redundancy)).common.redundancy, redundancy);
            assert.deepEqual(objects.x.native, native2);
        });

        it('have the names of the settings page', async () => {
            const files = {
                'jsonConfig.json': {
                    i18n: true,
                    type: 'tabs',
                    items: {
                        dbTab: {
                            type: 'panel',
                            label: 'DB',
                            items: {
                                host: { type: 'text', label: 'Host' },
                                port: { type: 'number', label: { en: 'Port:', de: 'Anschluss:' } },
                                button: { type: 'sendTo' },
                            },
                        },
                    },
                },
                'i18n/de.json': { Host: 'Server' },
            };
            const socket = {
                readFile: async (id, name) => {
                    assert.equal(id, 'sql.admin');
                    if (!files[name]) {
                        throw new Error('Not exists');
                    }
                    return { file: JSON.stringify(files[name]), mimeType: 'application/json' };
                },
            };
            assert.deepEqual(await getSettingNames(socket, 'sql', 'de'), { host: 'Server', port: 'Anschluss' });
            assert.deepEqual(await getSettingNames(socket, 'sql', 'fr'), { host: 'Host', port: 'Port' });
            const broken = { readFile: async () => ({ file: '{ // json5' }) };
            assert.deepEqual(await getSettingNames(broken, 'other', 'de'), {});
        });

        it('stay numbers', () => {
            const instance = create({}, native);
            assert.deepEqual(changeHostSetting(instance, B, 'baudRate', '115200').hosts[B], { baudRate: 115200 });
            assert.deepEqual(changeHostSetting(instance, B, 'baudRate', '').hosts[B], { baudRate: '' });
        });
    });
});

describe('Copy of a redundant pair', () => {
    const same = { type: 'jsonl', state: 'same', count: 10, behind: 0, copying: '', progress: null, sentAt: 1 };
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
            databases: {
                objects: { ...same, state: 'behind', behind: 200 },
                files: { ...same, state: 'copying', copy },
            },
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

    it('shows the backups if they are copied', () => {
        const progress = { files: 3, size: 1_000, missingFiles: 1, missingSize: 250 };
        const getArea = (backups, hosts = { [A]: {}, [B]: {} }) =>
            getSyncAreas(create({ backups: { dir: '/opt/iobroker/backups', ...backups }, hosts })).find(
                ({ name }) => name === 'backups',
            );
        const area = getArea({ progress, current: 'a.tar.gz' });
        assert.deepEqual([area.state, area.percent, area.current], ['copying', 75, 'a.tar.gz']);
        assert.equal(getArea({ progress }).state, 'problem');
        assert.equal(getArea({ progress: { ...progress, missingFiles: 0, missingSize: 0 } }).state, 'same');
        assert.equal(getArea({ progress: null, isOnNetworkDrive: true }).state, 'same');
        // an older slave says nothing about them
        assert.equal(getArea({ progress: null }), undefined);
        assert.equal(getArea({ progress: null }, { [A]: {} }), undefined);
        assert.deepEqual(describeReason('there is not enough space for the backup (12 MB)'), [
            'There is not enough space for the backup (%s)',
            '12 MB',
        ]);
    });

    it('shows the recorded values of the instances with a database on each host', () => {
        const getArea = records => getSyncAreas(create({ records })).find(({ name }) => name === 'records');
        assert.equal(getArea(undefined), undefined);
        assert.equal(getArea({}), undefined);
        const [sql, influx] = ['system.adapter.sql.0', 'system.adapter.influxdb.0'];
        const everything = { state: 'same', values: 5 };
        assert.deepEqual(getArea({ [sql]: { [A]: everything, [B]: everything } }), {
            name: 'records',
            state: 'same',
            percent: 100,
            missingSize: null,
            current: undefined,
        });
        const waiting = { state: 'waiting', from: 0, to: 5, values: 0, reason: 'The instance does not run there' };
        const records = {
            [sql]: { [A]: everything, [B]: { state: 'copying', done: 1, total: 4, current: 'a.b', values: 7 } },
            [influx]: { [A]: waiting },
        };
        const { state, percent, current } = getArea(records);
        assert.deepEqual([state, percent, current], ['copying', 25, 'sql.0: a.b']);
        assert.equal(getArea({ [influx]: { [A]: waiting } }).state, 'waiting');
        assert.deepEqual(
            getHostRecords(records).map(({ instance, host }) => [instance, host]),
            [
                ['influxdb.0', A],
                ['sql.0', A],
                ['sql.0', B],
            ],
        );
        assert.deepEqual(describeReason(waiting.reason), ['The instance does not run on the other host']);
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
        assert.deepEqual(
            describeReason('another device with the hardware address 24:24:b7:2f:5a:f0 uses this address too').slice(1),
            ['24:24:b7:2f:5a:f0'],
        );
        const text = 'the clock of the slave is 26 s ahead of the one of the master';
        assert.deepEqual(describeEvent({ ...event, type: 'problem', ok: false, name: 'clock', text }), [
            ['The clocks of both hosts show a different time'],
            [
                'The clock of the slave is %s ahead of the one of the master. Check the time synchronization (NTP) of both hosts.',
                '26 s',
            ],
        ]);
        assert.deepEqual(describeEvent({ ...event, type: 'problem', ok: true, name: 'clock', text }), [
            ['The clocks of both hosts show the same time again'],
        ]);
        assert.deepEqual(describeReason(text.replace('ahead of', 'behind')).slice(1), ['26 s']);
        assert.deepEqual(parseEvents(undefined), []);
        assert.deepEqual(parseEvents('{}'), []);
    });
});

const {
    checkLine,
    checkMain,
    getAddressCommands,
    getAddressesToCheck,
    getChecks,
    getDirectCards,
    getInitialValues,
    getSetupMessage,
    isInNetwork,
    parseJoinCommand,
    updateValues,
} = requireTs('../src-admin/src/helpers/redundancySetup.ts', __filename);

describe('Setup of a redundant pair', () => {
    const card = (name, change = {}) => ({
        name,
        kind: 'ethernet',
        isConnected: true,
        speed: 1000,
        addresses: [],
        isDefault: false,
        ...change,
    });
    const main = card('eth0', {
        addresses: [{ address: A, prefixLength: 24, isDynamic: false }],
        isDefault: true,
    });
    const info = {
        hostname: 'raspi',
        problems: [],
        cards: [card('wlan0', { kind: 'wifi' }), main, card('eth1', { kind: 'usb', isConnected: null })],
        router: '192.168.1.1',
        networkManager: 'NetworkManager',
        service: 'missing',
        pair: null,
        serialPorts: [
            {
                port: '/dev/serial/by-id/usb-a',
                device: 'ttyUSB0',
                isConsole: false,
                isOnPins: false,
                usedBy: ['zigbee.0'],
            },
            { port: '/dev/serial0', device: 'ttyS0', isConsole: false, isOnPins: true, usedBy: [] },
        ],
    };
    const values = { ...getInitialValues(info), shared: '192.168.1.10', partner: B };
    const KEY = '0123456789abcdef'.repeat(4);
    const command = `iobroker redundancy setup --join --shared 192.168.1.10/24 --address ${B} --partner ${A} --router 192.168.1.1 --direct 10.10.10.2 --direct-partner 10.10.10.1 --hostname raspi --key ${KEY}`;

    it('proposes what it knows', () => {
        assert.deepEqual(getInitialValues(info), {
            join: false,
            shared: '',
            address: A,
            partner: '',
            router: '192.168.1.1',
            line: 'network',
            directCard: 'eth1',
            direct: '10.10.10.1',
            directPartner: '10.10.10.2',
            serial: '',
            hostname: '',
            key: '',
        });
        // the main network is the one that is proposed otherwise
        const inside = card('eth0', { addresses: [{ address: '10.10.10.5', prefixLength: 8 }], isDefault: true });
        assert.equal(getInitialValues({ ...info, cards: [inside] }).direct, '172.31.255.1');
        // the second card has an address already
        const ready = card('eth1', { addresses: [{ address: '10.0.0.7', prefixLength: 24 }] });
        const proposed = getInitialValues({ ...info, cards: [main, ready] });
        assert.deepEqual([proposed.direct, proposed.directPartner], ['10.0.0.7', '10.0.0.1']);
        assert.equal(getInitialValues({ ...info, cards: [] }).address, '');
        assert.deepEqual(
            getDirectCards(info, values).map(({ name }) => name),
            ['wlan0', 'eth1'],
        );
    });

    it('chooses what was plugged in after it was opened', () => {
        const alone = { ...info, cards: [main], serialPorts: [] };
        const before = { ...getInitialValues(alone), direct: '10.9.9.1' };
        assert.equal(before.directCard, '');
        const after = updateValues(info, before);
        // what the user has entered stays
        assert.deepEqual([after.directCard, after.direct], ['eth1', '10.9.9.1']);
        assert.equal(updateValues(info, { ...after, directCard: 'wlan0' }).directCard, 'wlan0');
        assert.equal(updateValues(alone, after).directCard, '');
        // an address it has already is a better one
        const ready = card('eth1', { addresses: [{ address: '10.0.0.7', prefixLength: 24 }] });
        const { direct, directPartner } = updateValues({ ...info, cards: [main, ready] }, before);
        assert.deepEqual([direct, directPartner], ['10.0.0.7', '10.0.0.1']);
        const second = { ...before, join: true };
        assert.equal(updateValues({ ...info, cards: [main, ready] }, second).direct, '10.9.9.1');

        assert.equal(updateValues(info, { ...before, line: 'serial' }).serial, '/dev/serial0');
        assert.equal(updateValues(info, { ...before, line: 'serial', serial: '/dev/x' }).serial, '/dev/x');
    });

    it('shows the settings of an existing pair', () => {
        const shared = { address: '192.168.1.10', prefixLength: 24, isDynamic: true };
        const pair = {
            sharedAddress: '192.168.1.10/24',
            router: '192.168.1.1',
            main: { address: A, partner: B },
            serial: { port: '/dev/serial0' },
        };
        const paired = { ...info, pair, cards: [{ ...main, addresses: [shared, ...main.addresses] }] };
        const current = getInitialValues(paired);
        assert.equal(current.address, A);
        assert.deepEqual([current.line, current.serial, current.shared], ['serial', '/dev/serial0', '192.168.1.10']);
        assert.deepEqual(checkMain(paired, current), {});
        // its own address is not a problem
        assert.ok(
            !getChecks(paired, current, { answers: { '192.168.1.10': true } }).some(({ text }) =>
                /shared/.test(text[0]),
            ),
        );
    });

    it('starts with the settings of a pair that has ended', () => {
        const endedPair = {
            sharedAddress: '192.168.1.10/24',
            router: '192.168.1.1',
            main: { address: A, partner: B },
        };
        const shared = { address: '192.168.1.10', prefixLength: 24, isDynamic: true };
        const alone = { ...info, endedPair, cards: [{ ...main, addresses: [shared, ...main.addresses] }] };
        const proposed = getInitialValues(alone);
        assert.deepEqual([proposed.address, proposed.partner, proposed.shared], [A, B, '192.168.1.10']);
        // this host still has the address, so it answers
        assert.ok(
            !getChecks(alone, proposed, { answers: { '192.168.1.10': true } }).some(({ text }) =>
                /shared/.test(text[0]),
            ),
        );
        const other = { ...proposed, shared: '192.168.1.9' };
        assert.ok(
            getChecks(alone, other, { answers: { '192.168.1.9': true } }).some(({ text }) =>
                /already uses/.test(text[0]),
            ),
        );
    });

    it('finds wrong addresses', () => {
        const check = change => {
            const errors = checkMain(info, { ...values, ...change });
            return Object.fromEntries(Object.entries(errors).map(([name, [text]]) => [name, text]));
        };
        assert.deepEqual(check({}), {});
        assert.deepEqual(check({ shared: '' }), { shared: 'Please enter an address' });
        assert.deepEqual(check({ shared: '192.168.1.300' }), { shared: 'This is not an IPv4 address' });
        assert.deepEqual(check({ shared: '192.168.2.10' }), { shared: 'It has to be in the network of %s' });
        assert.deepEqual(check({ partner: A }), { partner: 'This host has this address already' });
        assert.deepEqual(check({ shared: B }), { shared: 'It has to be another address than the ones of the hosts' });
        assert.deepEqual(check({ router: B }), { router: 'It has to be another address than the ones of the hosts' });
        assert.deepEqual(check({ address: '192.168.1.99' }), { address: 'This host does not have the address %s' });
        assert.equal(isInNetwork('192.168.3.4', '192.168.1.1', 22), true);
        assert.equal(isInNetwork('192.168.4.4', '192.168.1.1', 22), false);

        const checkDirect = change => Object.keys(checkLine(info, { ...values, ...change }));
        assert.deepEqual(checkDirect({}), []);
        assert.deepEqual(checkDirect({ direct: '192.168.1.50' }), ['direct']);
        assert.deepEqual(checkDirect({ directPartner: '10.10.11.2' }), ['directPartner']);
        assert.deepEqual(checkDirect({ directPartner: '10.10.10.1' }), ['directPartner']);
        assert.deepEqual(checkDirect({ line: 'none', direct: '' }), []);
        assert.deepEqual(checkDirect({ line: 'serial' }), ['serial']);
    });

    it('reads the command of the first host', () => {
        const other = {
            ...info,
            cards: [card('end0', { addresses: [{ address: B, prefixLength: 24 }] }), info.cards[2]],
        };
        const joining = parseJoinCommand(`  ${command}\n`, other);
        assert.deepEqual(joining, {
            join: true,
            shared: '192.168.1.10/24',
            address: B,
            partner: A,
            router: '192.168.1.1',
            line: 'network',
            directCard: 'eth1',
            direct: '10.10.10.2',
            directPartner: '10.10.10.1',
            serial: '',
            hostname: 'raspi',
            key: KEY,
        });
        assert.deepEqual(checkMain(other, joining), {});
        assert.deepEqual(getSetupMessage(joining), {
            shared: '192.168.1.10/24',
            address: B,
            partner: A,
            router: '192.168.1.1',
            direct: '10.10.10.2',
            directPartner: '10.10.10.1',
            join: true,
            hostname: 'raspi',
            key: KEY,
        });
        // the port has another name here
        const serial = command.replace(/--direct .* --hostname/, '--serial /dev/ttyAMA0 --hostname');
        assert.equal(parseJoinCommand(serial, other).serial, '/dev/serial0');
        assert.equal(parseJoinCommand('iobroker redundancy setup --shared 192.168.1.10', other), null);
        assert.equal(parseJoinCommand('', other), null);
    });

    it('only sends what is used', () => {
        const base = { shared: '192.168.1.10', address: A, partner: B, router: '192.168.1.1' };
        assert.deepEqual(getSetupMessage({ ...values, line: 'none' }), base);
        const serial = { ...values, line: 'serial', serial: '/dev/serial0' };
        assert.deepEqual(getSetupMessage(serial), { ...base, serial: '/dev/serial0' });
        assert.equal(getAddressesToCheck(serial).length, 4);
        assert.equal(getAddressesToCheck(values).length, 5);
    });

    it('finds another device with the address of a host', () => {
        const answers = { '192.168.1.1': true, [B]: true };
        const find = conflicts =>
            getChecks(info, values, { answers, conflicts })
                .filter(({ text }) => /device/.test(text[0]) && !/shared/.test(text[0]))
                .map(({ severity, text }) => [severity, ...text.slice(1)]);
        const mac = '24:24:b7:2f:5a:f0';
        assert.deepEqual(find({ [A]: [], [B]: [] }), [['success', A]]);
        assert.deepEqual(find({ [A]: [mac], [B]: [] }), [['warning', A, mac]]);
        assert.deepEqual(find({ [B]: [mac, '02:11:32:27:65:18'] }), [['warning', B, `${mac}, 02:11:32:27:65:18`]]);
        // js-controller is older, or must not ask
        assert.deepEqual(find(undefined), []);
        assert.deepEqual(find({}), []);
    });

    it('says what does not fit', () => {
        const getSeverities = (change, answers) =>
            getChecks(info, { ...values, ...change }, { answers }).map(({ severity }) => severity);
        const good = { '192.168.1.1': true, [B]: true };
        assert.deepEqual(getSeverities({}, good), ['success', 'success', 'success', 'warning']);
        assert.deepEqual(getSeverities({}, { '192.168.1.10': true }), ['error', 'warning', 'error', 'warning']);
        assert.deepEqual(getSeverities({ line: 'none' }, good), ['success', 'success', 'success', 'warning']);
        const serial = { line: 'serial', serial: '/dev/serial0' };
        assert.deepEqual(getSeverities(serial, good), ['success', 'success', 'success', 'success']);
        assert.deepEqual(getSeverities({ ...serial, serial: '/dev/x' }, good).at(-1), 'warning');
        const used = { line: 'serial', serial: '/dev/serial/by-id/usb-a' };
        assert.deepEqual(getChecks(info, { ...values, ...used }, { answers: good }).at(-1).text[1], 'zigbee.0');
        const console = { ...info, serialPorts: [{ ...info.serialPorts[1], isConsole: true }] };
        assert.equal(getChecks(console, { ...values, ...serial }, { answers: good }).at(-1).severity, 'error');
        // the host that joins expects that the first one uses it already
        assert.deepEqual(getSeverities({ join: true }, { ...good, '192.168.1.10': true }).slice(0, 3), [
            'success',
            'success',
            'success',
        ]);
    });

    it('knows how to give a card an address', () => {
        for (const manager of ['NetworkManager', 'netplan', 'systemd-networkd', 'dhcpcd', 'ifupdown', null]) {
            const commands = getAddressCommands(manager, 'eth1', '10.10.10.1');
            assert.ok(commands.length >= 2, `${manager}`);
            assert.ok(commands.join('\n').includes('10.10.10.1/24'));
            assert.ok(commands.every(line => !line.includes('\n')));
        }
        assert.equal(
            getAddressCommands('netplan', 'eth1', '10.10.10.1')[0],
            "printf 'network:\\n  version: 2\\n  ethernets:\\n    eth1:\\n      optional: true\\n      addresses: [10.10.10.1/24]\\n' | sudo tee /etc/netplan/90-iobroker-direct.yaml",
        );
    });
});

describe('Admin that was open when the role has moved', () => {
    const find = (headers, address = `http://${A}:8081/?x=1#tab-hosts`) => {
        const asked = [];
        const get = url => {
            asked.push(url);
            return headers ? Promise.resolve({ headers: new Headers(headers) }) : Promise.reject(new Error('refused'));
        };
        return findMovedAdmin(address, get).then(url => ({ url, asked }));
    };

    it('finds the one of the master', async () => {
        const { url, asked } = await find({ 'x-iobroker-redundancy-url': 'http://192.168.1.10:8081/' });
        assert.equal(url, 'http://192.168.1.10:8081/#tab-hosts');
        assert.deepEqual(asked, [`http://${A}:8081/`]);
    });

    it('waits if nobody answers, or someone else', async () => {
        assert.equal((await find(null)).url, null);
        assert.equal((await find({})).url, null);
        assert.equal((await find({ 'x-iobroker-redundancy-url': 'javascript:alert(1)' })).url, null);
    });
});
