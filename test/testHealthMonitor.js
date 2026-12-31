const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { HealthMonitor, clearHealth } = requireTs('../src/lib/health/monitor.ts', __filename);
const {
    readSettings,
    changeSettings,
    buildReport,
    applyExceptions,
    exceptionTest,
    issuesWithoutExceptions,
    recoveryJudge,
    releaseRecovered,
    untilBackInstance,
} = requireTs('../src/lib/health/report.ts', __filename);
const { fakeAdapter } = require('./fixtures/fakeAdapter');

describe('System health in the admin adapter', () => {
    const host = 'system.host.home';
    const old = Date.now() - 3_600_000;
    let objects;
    let states;
    let adapter;
    let monitor;
    const instance = (id, common = {}) => ({
        _id: `system.adapter.${id}`,
        type: 'instance',
        common: { name: id.split('.')[0], enabled: true, host: 'home', mode: 'daemon', ...common },
        native: {},
    });
    const adapterObject = name => ({ _id: `system.adapter.${name}`, type: 'adapter', common: { name } });
    const report = () => JSON.parse(states['admin.0.health.report'].val);
    const flush = () => new Promise(resolve => setImmediate(resolve));
    const create = (options = {}) => {
        monitor = new HealthMonitor(adapter, {
            language: () => 'en',
            translate: text => text,
            getUsages: async () => ({ sources: {} }),
            // everything at once: the tests call tick() themselves
            timing: { tick: 1e9, firstAudit: 0, notifyAfter: 0, ...options },
        });
        return monitor;
    };

    beforeEach(() => {
        objects = {};
        states = {};
        const add = obj => (objects[obj._id] = obj);
        add({ _id: host, type: 'host', common: { name: 'home' }, native: {} });
        for (const name of ['admin', 'hue', 'zigbee']) {
            add(adapterObject(name));
        }
        add(instance('admin.0'));
        add(instance('hue.0'));
        add(instance('zigbee.0'));
        add({ _id: 'alias.0.light', type: 'state', common: { alias: { id: 'hue.0.lamp.gone' } }, native: {} });
        states[`${host}.alive`] = { val: true, lc: old };
        for (const id of ['admin.0', 'hue.0', 'zigbee.0']) {
            states[`system.adapter.${id}.alive`] = { val: true, lc: old };
            states[`system.adapter.${id}.connected`] = { val: true, lc: old };
        }
        states['system.adapter.hue.0.alive'] = { val: false, lc: old };
        states['zigbee.0.info.connection'] = { val: false, lc: old };
        adapter = fakeAdapter(objects, states);
    });
    afterEach(() => monitor?.stop());

    it('watches the instances of all hosts, checks the system and writes what counts', async () => {
        await create().start();
        await monitor.check();
        await flush();
        const result = report();
        assert.deepEqual(
            result.issues.map(issue => `${issue.kind}:${issue.subject}:${issue.host}`),
            [`stopped:hue.0:${host}`, `device:zigbee.0:${host}`],
        );
        assert.ok(result.findings.some(finding => finding.id === 'aliasMissingTarget/alias.0.light'));
        assert.ok(result.findings.every(finding => !('ids' in finding) && !('fix' in finding)));
        assert.equal(states['admin.0.health.problems'].val, result.problems);
        assert.equal(states['admin.0.health.errors'].val, result.errors);
        assert.ok(result.errors >= 2 && result.score < 80, `errors keep the score below 80: ${result.score}`);
        assert.equal(states['admin.0.health.lastCheck'].val, result.checkedAt);
        assert.equal(states['admin.0.health.running'].val, false);
        assert.equal(result.settled, true);

        // the GUI gets everything, with the IDs and the repairs
        const details = monitor.details(true);
        assert.equal(details.canChange, true);
        assert.equal(details.issues.length, 2);
        assert.ok(details.audit.findings.find(finding => finding.check === 'aliasMissingTarget').ids);
    });

    it('includes exact usage locations in the GUI message after a deep check, not in the compact report', async () => {
        const location = {
            id: 'missing.0.value',
            where: ['main', 'view', 'Widget w0001'],
            link: 'https://example.com/edit?main&widget=w0001#view',
        };
        monitor = new HealthMonitor(adapter, {
            language: () => 'en',
            translate: text => text,
            getUsages: async () => ({ sources: { 'vis-2.0': { usages: [location] } } }),
            timing: { tick: 1e9, firstAudit: 0 },
        });
        await monitor.start();
        const checked = JSON.parse(JSON.stringify(await monitor.handle({ cmd: 'check' }, true)));
        const read = JSON.parse(JSON.stringify(await monitor.handle({ cmd: 'get' }, true)));
        for (const result of [checked, read]) {
            const finding = result.audit.findings.find(item => item.check === 'missingUsage');
            assert.deepEqual(finding.usageLocations, [location]);
            assert.deepEqual(finding.ids, ['missing.0.value']);
            assert.equal(result.report.findings.find(item => item.check === 'missingUsage').usageLocations, undefined);
        }
    });

    it('keeps what is not reported and what is not checked for the whole system', async () => {
        await create().start();
        await monitor.check();
        const before = report().problems;
        await monitor.change({ ignore: [`${host}/stopped/hue.0`], checksOff: ['device'] });
        assert.deepEqual(objects['admin.0.health'].native, {
            every: 60,
            checksOff: ['device'],
            ignored: [`${host}/stopped/hue.0`],
            untilBack: [],
            exceptions: [],
            notify: true,
            voice: { brain: 'admin', stt: 'browser', sttModel: '', port: 8444, summary: true },
            battery: { level: 15, days: 30 },
        });
        assert.equal(report().problems, before - 2);
        assert.deepEqual(report().issues, []);
        // the page still lists them, as not reported
        assert.equal(monitor.details(true).issues.length, 2);

        // a new monitor, e.g. after a restart, reads them again, and what the last check found counts until the next
        monitor.stop();
        await create().start();
        assert.equal(report().problems, before - 2);
        assert.equal(monitor.details(true).audit.restored, true);
        await monitor.change({ report: [`${host}/stopped/hue.0`] });
        assert.deepEqual(
            report().issues.map(issue => issue.kind),
            ['stopped'],
        );
    });

    it('reports a weak radio signal at a check an hour later, also after a restart of admin', async () => {
        states['system.adapter.hue.0.alive'] = { val: true, lc: old };
        objects['hue.0.lamp'] = { _id: 'hue.0.lamp', type: 'device', common: { name: 'Lamp' }, native: {} };
        objects['hue.0.lamp.rssi'] = {
            _id: 'hue.0.lamp.rssi',
            type: 'state',
            common: { name: 'RSSI', role: 'value.rssi', type: 'number', read: true, write: false },
            native: {},
        };
        const realNow = Date.now;
        let later = 0;
        Date.now = () => realNow() + later;
        try {
            states['hue.0.lamp.rssi'] = { val: -90, ack: true, ts: Date.now() };
            const weak = () =>
                monitor
                    .details(true)
                    .audit.findings.filter(finding => finding.check === 'weakSignal')
                    .map(finding => finding.subject);
            await create().start();
            await monitor.check();
            assert.deepEqual(weak(), [], 'a single weak value may be a dip');
            assert.ok(monitor.details(true).audit.weakSignals['hue.0.lamp']);

            later = 3_600_000;
            states['hue.0.lamp.rssi'] = { val: -91, ack: true, ts: Date.now() };
            await monitor.check();
            assert.deepEqual(weak(), ['hue.0.lamp']);

            // after a restart, the report tells that it was weak: the next check reports it again at once
            monitor.stop();
            await create().start();
            await monitor.check();
            assert.deepEqual(weak(), ['hue.0.lamp']);
        } finally {
            Date.now = realNow;
        }
    });

    it('leaves the exceptions out of the page and the report at once', async () => {
        await create().start();
        await monitor.check();
        const alias = 'aliasMissingTarget/alias.0.light';
        assert.ok(report().findings.some(finding => finding.id === alias));
        await monitor.change({ exceptions: ['alias.0.*'] });
        assert.ok(!report().findings.some(finding => finding.id === alias));
        assert.ok(!monitor.details(true).audit.findings.some(finding => finding.id === alias));
        assert.deepEqual(objects['admin.0.health'].native.exceptions, ['alias.0.*']);
        await monitor.change({ exceptions: [] });
        assert.ok(monitor.details(true).audit.findings.some(finding => finding.id === alias));
    });

    it('tells new errors once in a notification, and again when they come back', async () => {
        await create().start();
        await monitor.check();
        await flush();
        const texts = () => adapter.notifications.map(note => note.text).join('\n');
        assert.ok(adapter.notifications.every(note => note.scope === 'admin' && note.category === 'systemHealth'));
        assert.match(texts(), /Enabled instances that are not running: hue\.0/);
        assert.match(texts(), /Aliases that point to objects that do not exist: alias\.0\.light/);
        assert.doesNotMatch(texts(), /zigbee/, 'a warning is no notification');
        const count = adapter.notifications.length;

        await monitor.tick();
        await monitor.check();
        await flush();
        assert.equal(adapter.notifications.length, count, 'nothing new');

        states['system.adapter.hue.0.alive'] = { val: true, lc: old };
        await monitor.tick();
        states['system.adapter.hue.0.alive'] = { val: false, lc: old };
        await monitor.tick();
        assert.equal(adapter.notifications.length, count + 1);
        assert.equal(adapter.notifications.at(-1).text, 'Enabled instances that are not running: hue.0');
    });

    it('waits before it tells that an instance stopped: an update stops it for a while', async () => {
        await create({ notifyAfter: 60_000 }).start();
        assert.deepEqual(adapter.notifications, []);
        assert.equal(report().issues[0].kind, 'stopped', 'but it counts at once');
    });

    it('notifies only from the first admin instance, and not when switched off', async () => {
        objects['system.adapter.admin.1'] = instance('admin.1');
        adapter = fakeAdapter(objects, states, 'admin.1');
        await create().start();
        await monitor.check();
        await flush();
        assert.deepEqual(adapter.notifications, []);
        monitor.stop();

        adapter = fakeAdapter(objects, states, 'admin.0');
        objects['admin.0.health'] = { _id: 'admin.0.health', type: 'channel', common: {}, native: { notify: false } };
        await create().start();
        await monitor.check();
        await flush();
        assert.deepEqual(adapter.notifications, []);
    });

    it('leaves the notifications to another admin instance when the health is switched off in the first one', async () => {
        objects['system.adapter.admin.0'].native.disableHealth = true;
        objects['system.adapter.admin.1'] = instance('admin.1');
        states['system.adapter.admin.1.alive'] = { val: true, lc: old };
        states['system.adapter.admin.1.connected'] = { val: true, lc: old };
        adapter = fakeAdapter(objects, states, 'admin.1');
        await create().start();
        await monitor.tick();
        assert.ok(adapter.notifications.length, 'admin.1 tells the errors');
    });

    describe('a crashed host', () => {
        const remote = 'system.host.remote';
        const texts = () => adapter.notifications.map(note => note.text);
        const issues = () =>
            JSON.parse(states[`${adapter.namespace}.health.report`].val).issues.map(
                issue => `${issue.kind}:${issue.subject}`,
            );
        /** Its states expire, only the uptime stays */
        const crash = (id, ...instances) =>
            [`${id}.alive`, ...instances.map(name => `system.adapter.${name}.alive`)].forEach(name => {
                delete states[name];
            });
        const run = (id, ...instances) =>
            [`${id}.alive`, ...instances.map(name => `system.adapter.${name}.alive`)].forEach(name => {
                states[name] = { val: true, lc: old };
            });

        beforeEach(() => {
            objects[remote] = { _id: remote, type: 'host', common: { name: 'remote' }, native: {} };
            objects['system.adapter.admin.1'] = instance('admin.1', { host: 'remote' });
            run(remote, 'admin.1', 'hue.0');
            states['system.adapter.admin.1.connected'] = { val: true, lc: old };
            states[`${host}.uptime`] = { val: 100, lc: old };
            states[`${remote}.uptime`] = { val: 100, lc: old };
        });

        it('is reported when its alive state is missing for a while', async () => {
            await create({ expired: 30, firstAudit: 1e9 }).start();
            crash(remote, 'admin.1');
            await monitor.tick();
            assert.deepEqual(issues(), ['device:zigbee.0'], 'the database may have restarted');
            assert.equal(report().settled, false);
            await new Promise(resolve => setTimeout(resolve, 40));
            await monitor.tick();
            assert.deepEqual(issues(), ['device:zigbee.0', 'offline:remote']);
            assert.deepEqual(texts(), ['Hosts that are offline: remote']);
            monitor.stop();

            // a restart of admin does not forget it, or it would be notified again
            await create({ expired: 60_000, firstAudit: 1e9 }).start();
            assert.deepEqual(issues(), ['device:zigbee.0', 'offline:remote']);
            assert.deepEqual(texts(), ['Hosts that are offline: remote']);
        });

        it('is notified by an admin instance on another host if the first one ran on it', async () => {
            adapter = fakeAdapter(objects, states, 'admin.1');
            await create({ expired: 0 }).start();
            await monitor.tick();
            assert.deepEqual(texts(), [], 'admin.0 tells the errors');

            crash(host, 'admin.0', 'hue.0', 'zigbee.0');
            await monitor.tick();
            assert.deepEqual(texts(), ['Hosts that are offline: home']);
            // the other errors wait for admin.0: it knows which of them it told already
            await monitor.check();
            await flush();
            assert.equal(adapter.notifications.length, 1);

            run(host, 'admin.0', 'hue.0', 'zigbee.0');
            await monitor.tick();
            crash(remote);
            await monitor.tick();
            assert.equal(adapter.notifications.length, 1, 'admin.0 is back and tells the errors again');
        });

        it('leaves the other errors to the only admin instance, even if its own host seems to be offline', async () => {
            delete objects['system.adapter.admin.1'];
            await create({ expired: 0 }).start();
            crash(host);
            await monitor.check();
            await flush();
            assert.ok(texts().some(text => text.includes('alias.0.light')));
        });
    });

    it('empties the states when the health is switched off, and keeps the settings', async () => {
        await create().start();
        await monitor.check();
        await monitor.change({ checksOff: ['device'] });
        await flush();
        monitor.stop();
        assert.ok(states['admin.0.health.problems'].val > 0);

        await clearHealth(adapter);
        for (const name of ['report', 'problems', 'errors', 'warnings', 'score', 'lastCheck', 'running']) {
            const state = states[`admin.0.health.${name}`];
            assert.equal(state.val, null, name);
            assert.equal(state.ack, true, name);
        }
        assert.deepEqual(objects['admin.0.health'].native.checksOff, ['device']);

        // nothing is written again at the next start, and a missing state is not created
        const { ts } = states['admin.0.health.report'];
        delete states['admin.0.health.score'];
        await new Promise(resolve => setTimeout(resolve, 5));
        await clearHealth(adapter);
        assert.equal(states['admin.0.health.report'].ts, ts);
        assert.equal(states['admin.0.health.score'], undefined);

        // switched on again: it starts with the settings and without the old results
        await create().start();
        assert.equal(monitor.details(true).audit, null);
        assert.deepEqual(monitor.details(true).settings.checksOff, ['device']);
        assert.ok(report().issues.length);
    });

    it('does not tell again after a restart of admin what it told before', async () => {
        await create().start();
        await monitor.check();
        await flush();
        assert.ok(adapter.notifications.length);
        monitor.stop();
        adapter.notifications.length = 0;
        await create().start();
        await monitor.check();
        await flush();
        assert.deepEqual(adapter.notifications, []);
    });

    it('checks when the button is pressed, and not by itself while a host starts', async () => {
        states[`${host}.alive`] = { val: true, lc: Date.now() };
        await create().start();
        await flush();
        assert.ok(report().startingUntil > Date.now());
        assert.equal(report().checkedAt, 0, 'no deep check while the host starts');

        states['admin.0.health.check'] = { val: true, ack: false };
        await monitor.tick();
        await monitor.check();
        await flush();
        assert.ok(report().checkedAt > 0);
        assert.deepEqual([states['admin.0.health.check'].val, states['admin.0.health.check'].ack], [false, true]);
    });

    it('answers the GUI, and lets only administrators change the settings', async () => {
        await create().start();
        const details = await monitor.handle({ cmd: 'check' }, false);
        assert.ok(details.audit.checkedAt > 0);
        assert.equal(details.canChange, false);
        assert.match((await monitor.handle({ cmd: 'settings', change: { every: 0 } }, false)).error, /administrators/);
        assert.equal((await monitor.handle({ cmd: 'settings', change: { every: 0 } }, true)).settings.every, 0);
        assert.match((await monitor.handle({ cmd: 'nonsense' }, true)).error, /Unknown/);
        // a repaired instance is gone at once after the check
        states['system.adapter.hue.0.alive'] = { val: true, lc: old };
        objects['system.adapter.zigbee.0'].common.enabled = false;
        assert.deepEqual((await monitor.handle({ cmd: 'check' }, true)).issues, []);
    });

    it('reads the settings with defaults, and changes the lists without losing those of other pages', () => {
        assert.deepEqual(readSettings(null), {
            every: 60,
            checksOff: [],
            ignored: [],
            untilBack: [],
            exceptions: [],
            notify: true,
            voice: { brain: 'admin', stt: 'browser', sttModel: '', port: 8444, summary: true },
            battery: { level: 15, days: 30 },
        });
        assert.deepEqual(readSettings({ every: 7, checksOff: 'x', ignored: ['a', 'a', 3], notify: 0 }), {
            every: 60,
            checksOff: [],
            ignored: ['a'],
            untilBack: [],
            exceptions: [],
            notify: true,
            voice: { brain: 'admin', stt: 'browser', sttModel: '', port: 8444, summary: true },
            battery: { level: 15, days: 30 },
        });
        const settings = readSettings({ every: 0, ignored: ['a', 'b'] });
        assert.equal(settings.every, 0);
        assert.deepEqual(changeSettings(settings, { ignore: ['c'], report: ['a'] }).ignored, ['b', 'c']);
        assert.deepEqual(changeSettings(settings, { every: 180, notify: false }), {
            every: 180,
            checksOff: [],
            ignored: ['a', 'b'],
            untilBack: [],
            exceptions: [],
            notify: false,
            voice: { brain: 'admin', stt: 'browser', sttModel: '', port: 8444, summary: true },
            battery: { level: 15, days: 30 },
        });
    });

    describe('Not reported until the device is reachable again', () => {
        const id = 'unreachable/zigbee.0.valve';
        const settings = changeSettings(readSettings({ ignored: ['a'] }), { untilBack: [id] });
        const running = new Set(['zigbee.0']);

        it('hides the finding until the device is back, and "report" or "ignore" end the waiting', () => {
            assert.deepEqual(settings.ignored, ['a', id]);
            assert.deepEqual(settings.untilBack, [id]);
            assert.equal(buildReport(liveOf(), auditOf([finding(id)]), settings, new Set()).findings.length, 0);
            const reported = changeSettings(settings, { report: [id] });
            assert.deepEqual([reported.ignored, reported.untilBack], [['a'], []]);
            // "don't report again" makes it for good
            const ignored = changeSettings(settings, { ignore: [id] });
            assert.deepEqual([ignored.ignored, ignored.untilBack], [['a', id], []]);
            // `back` does not touch what is not reported for good
            assert.deepEqual(changeSettings(settings, { back: [id, 'a'] }).ignored, ['a']);
            assert.equal(untilBackInstance('silent/hm-rpc.1.ABC123.0'), 'hm-rpc.1');
            assert.equal(untilBackInstance('lowBattery/zigbee.0.valve'), null);
        });

        it('reports the finding again when the device is back', () => {
            const released = releaseRecovered(settings, [], recoveryJudge(settings, [], 0, running));
            assert.deepEqual([released.ignored, released.untilBack], [['a'], []]);
        });

        it('keeps waiting while the device is unreachable, the instance is stopped or a host is starting', () => {
            assert.equal(releaseRecovered(settings, [finding(id)], recoveryJudge(settings, [], 0, running)), null);
            assert.equal(releaseRecovered(settings, [], recoveryJudge(settings, [], 0, new Set())), null);
            assert.equal(releaseRecovered(settings, [], recoveryJudge(settings, [], Date.now(), running)), null);
            assert.equal(releaseRecovered(settings, [], recoveryJudge(settings, ['unreachable'], 0, running)), null);
        });

        it('keeps waiting for a device that is an exception', () => {
            for (const exception of ['zigbee.0.valve', 'zigbee.0', 'zigbee.*']) {
                const excepted = changeSettings(settings, { exceptions: [exception] });
                assert.equal(releaseRecovered(excepted, [], recoveryJudge(excepted, [], 0, running)), null);
            }
        });

        function finding(findingId) {
            const [check, subject] = findingId.split('/');
            return { id: findingId, check, lens: 'devices', severity: 'warning', subject };
        }
        function auditOf(findings) {
            return { findings, checkedAt: Date.now(), names: {}, skipped: [] };
        }
        function liveOf() {
            return { issues: [], incomplete: false, pending: false, startingUntil: 0 };
        }
    });

    describe('Not reported until the instance is online again', () => {
        const deviceId = `${host}/device/zigbee.0`;
        const stoppedId = `${host}/stopped/hue.0`;
        const kinds = () => report().issues.map(issue => issue.id);
        const settings = () => objects['admin.0.health'].native;
        const now = () => Date.now();

        it('hides the instances, and reports each one again after it was online for a minute', async () => {
            await create().start();
            assert.deepEqual(kinds(), [stoppedId, deviceId]);
            await monitor.change({ untilBack: [deviceId, stoppedId] });
            await monitor.tick();
            assert.deepEqual(kinds(), []);
            assert.deepEqual(settings().untilBack, [deviceId, stoppedId]);

            // online, but only just
            states['zigbee.0.info.connection'] = { val: true, lc: now() - 5_000 };
            await monitor.tick();
            assert.deepEqual(settings().untilBack, [deviceId, stoppedId]);

            states['zigbee.0.info.connection'] = { val: true, lc: now() - 70_000 };
            await monitor.tick();
            assert.deepEqual([settings().untilBack, settings().ignored], [[stoppedId], [stoppedId]]);

            // the next outage is reported, the other instance still waits
            states['zigbee.0.info.connection'] = { val: false, lc: old };
            await monitor.tick();
            assert.deepEqual(kinds(), [deviceId]);
        });

        it('keeps waiting while the instance is stopped, disabled or the host is starting', async () => {
            await create().start();
            await monitor.change({ untilBack: [deviceId] });
            states['zigbee.0.info.connection'] = { val: true, lc: old };
            states['system.adapter.zigbee.0.alive'] = { val: false, lc: old };
            await monitor.tick();
            assert.deepEqual(settings().untilBack, [deviceId]);

            states['system.adapter.zigbee.0.alive'] = { val: true, lc: old };
            states[`${host}.alive`] = { val: true, lc: now() - 1_000 };
            await monitor.tick();
            assert.deepEqual(settings().untilBack, [deviceId]);

            states[`${host}.alive`] = { val: true, lc: old };
            objects['system.adapter.zigbee.0'].common.enabled = false;
            monitor.stop();
            await create().start();
            assert.deepEqual(settings().untilBack, [deviceId]);
        });

        it('does not touch what is not reported for good', async () => {
            await create().start();
            await monitor.change({ ignore: [deviceId] });
            states['zigbee.0.info.connection'] = { val: true, lc: old };
            await monitor.tick();
            assert.deepEqual(settings().ignored, [deviceId]);
        });
    });

    it('leaves out the exceptions: the ID with everything below it, or a pattern', () => {
        assert.deepEqual(
            readSettings({ exceptions: [' 0_userdata.0.config ', '0_userdata.0.config', '', 5] }).exceptions,
            ['0_userdata.0.config'],
        );
        assert.deepEqual(changeSettings(readSettings({}), { exceptions: ['a.0.*'] }).exceptions, ['a.0.*']);
        const test = exceptionTest(['0_userdata.0.config', 'shelly.0.*#metering#?.online']);
        assert.ok(test('0_userdata.0.config') && test('0_userdata.0.config.limit'));
        assert.ok(!test('0_userdata.0.configs'));
        assert.ok(
            test('shelly.0.shellyplugsg3#metering#1.online') && !test('shelly.0.shellyplugsg3#metering#12.online'),
        );

        const findings = [
            { id: 'silent/shelly.0.dev', check: 'silent', subject: 'shelly.0.dev', value: '30' },
            {
                id: 'unusedState/0_userdata.0.config',
                check: 'unusedState',
                subject: '0_userdata.0.config',
                value: '2',
                ids: ['0_userdata.0.config.a', '0_userdata.0.config.b'],
                fix: { type: 'delete', ids: ['0_userdata.0.config'] },
            },
            {
                id: 'unusedState/0_userdata.0.old',
                check: 'unusedState',
                subject: '0_userdata.0.old',
                value: '3|vis-2.0',
                ids: ['0_userdata.0.old.a', '0_userdata.0.old.keep', '0_userdata.0.old.b'],
                fix: { type: 'delete', ids: ['0_userdata.0.old'] },
            },
            {
                id: 'enumMissingMember/enum.rooms.x',
                check: 'enumMissingMember',
                subject: 'enum.rooms.x',
                ids: ['hue.0.a', 'hue.0.b'],
                fix: { type: 'enumMembers', id: 'enum.rooms.x', remove: ['hue.0.a', 'hue.0.b'] },
            },
        ];
        assert.equal(applyExceptions(findings, []), findings);
        const left = applyExceptions(findings, [
            'shelly.0.dev',
            '0_userdata.0.config.*',
            '0_userdata.0.old.keep',
            'hue.0.b',
        ]);
        assert.deepEqual(
            left.map(f => f.id),
            ['unusedState/0_userdata.0.old', 'enumMissingMember/enum.rooms.x'],
        );
        // the folder is not deleted with the exception in it: only the other data points
        assert.deepEqual(left[0].ids, ['0_userdata.0.old.a', '0_userdata.0.old.b']);
        assert.equal(left[0].value, '2|vis-2.0');
        assert.deepEqual(left[0].fix, { type: 'delete', ids: ['0_userdata.0.old.a', '0_userdata.0.old.b'] });
        assert.deepEqual(left[1].fix.remove, ['hue.0.a']);
        assert.equal(findings[2].ids.length, 3, 'the findings themselves stay as they are');
    });

    it('hides an instance that is an exception: its issues, its own findings and the usages it reports', () => {
        const issue = (kind, subject, severity = 'error') => ({
            id: `${host}/${kind}/${subject}`,
            host,
            subject,
            kind,
            severity,
            tab: kind === 'offline' ? 'tab-hosts' : 'tab-instances',
        });
        const live = {
            issues: [
                issue('stopped', 'shelly.0'),
                issue('device', 'shelly.0', 'warning'),
                issue('mode', 'vis-2.0'),
                issue('stopped', 'shelly.10'),
                issue('stopped', 'hue.0'),
                // a host is no instance, even if it is named like one
                issue('offline', 'shelly.0'),
            ],
            incomplete: false,
            pending: false,
            startingUntil: 0,
        };
        const finding = (id, check, subject, more = {}) => ({
            id,
            check,
            lens: 'devices',
            severity: 'warning',
            subject,
            ...more,
        });
        const audit = {
            checkedAt: 1,
            findings: [
                finding('debugLog/shelly.0', 'debugLog', 'shelly.0'),
                finding('silent/shelly.0.dev', 'silent', 'shelly.0.dev', { value: '30' }),
                // reported by the adapter itself, about a device with a name of its own
                finding('shelly:firmware/plug', 'shelly:firmware', 'Plug', { instance: 'shelly.0' }),
                finding('missingUsage/main', 'missingUsage', 'main', { value: 'vis-2.0', ids: ['hue.0.a'] }),
                finding('missingUsage/common.x', 'missingUsage', 'common.x', {
                    value: 'javascript.0',
                    ids: ['shelly.0.gone', 'hue.0.b'],
                    link: '#tab-javascript/script/script.js.Test/1',
                    usageLocations: [
                        {
                            id: 'shelly.0.gone',
                            where: ['Script', 'Line 1'],
                            link: '#tab-javascript/script/script.js.Test/1',
                        },
                        { id: 'hue.0.b', where: ['Script', 'Line 2'], link: '#tab-javascript/script/script.js.Test/2' },
                    ],
                }),
                finding('missingUsage/common.y', 'missingUsage', 'common.y', {
                    value: 'javascript.0',
                    ids: ['shelly.0.gone'],
                }),
            ],
        };
        const settings = readSettings({ exceptions: ['shelly.0', 'vis-2.*'] });
        const report = buildReport(live, audit, settings, new Set());
        assert.deepEqual(
            report.issues.map(item => item.id),
            [`${host}/stopped/shelly.10`, `${host}/stopped/hue.0`, `${host}/offline/shelly.0`],
        );
        assert.deepEqual(
            report.findings.map(item => item.id),
            ['missingUsage/common.x'],
        );
        // the objects of the hidden instance are left out of what the other instances use
        assert.deepEqual(applyExceptions(audit.findings, settings.exceptions).at(-1).ids, ['hue.0.b']);
        assert.deepEqual(applyExceptions(audit.findings, settings.exceptions).at(-1).usageLocations, [
            { id: 'hue.0.b', where: ['Script', 'Line 2'], link: '#tab-javascript/script/script.js.Test/2' },
        ]);
        assert.equal(
            applyExceptions(audit.findings, settings.exceptions).at(-1).link,
            '#tab-javascript/script/script.js.Test/2',
        );
        assert.equal(issuesWithoutExceptions(live.issues, []), live.issues);
        assert.equal(issuesWithoutExceptions(live.issues, settings.exceptions).length, 3);
    });

    it('scores an offline host low only if instances should run on it', () => {
        const live = {
            issues: [
                {
                    id: 'system.host.old/offline/old',
                    host: 'system.host.old',
                    subject: 'old',
                    kind: 'offline',
                    severity: 'error',
                    tab: 'tab-hosts',
                },
            ],
            incomplete: false,
            pending: false,
            startingUntil: 0,
        };
        const settings = readSettings(null);
        assert.equal(buildReport(live, null, settings, new Set()).score, 79);
        assert.equal(buildReport(live, null, settings, new Set(['system.host.old'])).score, 20);
        assert.equal(
            buildReport(live, null, readSettings({ ignored: ['system.host.old/offline/old'] }), new Set()).score,
            100,
        );
    });

    it('lists the adapter diagnostics, but does not count them in the score (#3854)', () => {
        const live = { issues: [], incomplete: false, pending: false, startingUntil: 0 };
        const structure = (subject, diagnostic) => ({
            id: `missingParents/${subject}`,
            check: 'missingParents',
            lens: 'tidy',
            severity: 'info',
            subject,
            value: '3',
            ids: [`${subject}.a`],
            ...(diagnostic ? { diagnostic } : {}),
        });
        const audit = findings => ({ findings, checkedAt: Date.now(), names: {}, skipped: [] });
        const settings = readSettings(null);
        const adapters = buildReport(
            live,
            audit([structure('hue.0', true), structure('tr-064.0', true)]),
            settings,
            new Set(),
        );
        assert.equal(adapters.score, 100);
        assert.deepEqual(adapters.gains, {});
        assert.deepEqual(
            adapters.findings.map(f => [f.subject, f.diagnostic]),
            [
                ['hue.0', true],
                ['tr-064.0', true],
            ],
        );
        // the own objects of the user still count
        const own = buildReport(
            live,
            audit([structure('hue.0', true), structure('0_userdata.0')]),
            settings,
            new Set(),
        );
        assert.ok(own.score < 100);
        assert.deepEqual(Object.keys(own.gains), ['missingParents']);
    });
});
