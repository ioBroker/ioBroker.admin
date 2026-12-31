const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { checkHealth, inspectInstances, notificationIssues, stateIds, withNotifications } = requireTs(
    '../src/lib/health/checks.ts',
    __filename,
);

describe('System health', () => {
    const host = 'system.host.local';
    // long enough after the start of the host (lc 1) that its instances are judged
    const now = 1_000_000;
    const state = (val, lc = 1) => ({ val, lc });
    let values;
    beforeEach(() => {
        values = new Map([
            [host + '.alive', state(true)],
            ['system.adapter.hue.0.alive', state(true)],
            ['system.adapter.hue.0.connected', state(true)],
        ]);
    });

    it('only watches enabled, stand-alone daemons on the selected host', () => {
        const instance = (id, common, native = {}) => ({
            _id: 'system.adapter.' + id,
            common: { enabled: true, host: 'local', mode: 'daemon', ...common },
            native,
        });
        const { daemons: ids } = inspectInstances(
            host,
            [
                instance('hue.0'),
                instance('hue.1', { host: 'remote' }),
                instance('cron.0', { mode: 'schedule' }),
                instance('once.0', { mode: 'once' }),
                instance('zigbee.0', { enabled: false }),
                instance('webext.0', { webExtension: true }, { webInstance: 'web.0' }),
            ],
            {},
        );
        assert.deepEqual(ids, ['hue.0']);
        assert.deepEqual(stateIds(host, ids), [
            host + '.alive',
            host + '.uptime',
            'system.adapter.hue.0.alive',
            'system.adapter.hue.0.connected',
            'hue.0.info.connection',
        ]);
    });

    it('reports the vis.0 mode conflict instead of a stopped process, even without runtime readings', () => {
        const vis = {
            _id: 'system.adapter.vis.0',
            common: { mode: 'daemon', enabled: true, host: 'local', version: '1.6.1' },
        };
        const adapters = { 'system.adapter.vis': { common: { mode: 'once', version: '1.6.1' } } };
        const { daemons, modeIssues } = inspectInstances(host, [vis], adapters);
        assert.deepEqual(daemons, []);
        const result = checkHealth(host, daemons, values, now, modeIssues);
        assert.equal(result.incomplete, false);
        assert.equal(result.issues.length, 1);
        assert.deepEqual(result.issues[0], {
            id: 'system.host.local/mode/vis.0/daemon/once',
            host,
            subject: 'vis.0',
            kind: 'mode',
            severity: 'error',
            tab: 'tab-instances',
            actual: 'daemon',
            expected: 'once',
        });
        vis.common.mode = 'once';
        assert.deepEqual(inspectInstances(host, [vis], adapters), { daemons: [], modeIssues: [] });
    });

    it('allows supported overrides and ignores adapter metadata for a different version', () => {
        const instance = {
            _id: 'system.adapter.example.0',
            common: { mode: 'daemon', enabled: true, host: 'local', version: '2.0.0' },
        };
        for (const common of [
            { mode: 'schedule', availableModes: ['schedule', 'daemon'] },
            { mode: 'once', version: '1.0.0' },
        ]) {
            assert.deepEqual(inspectInstances(host, [instance], { 'system.adapter.example': { common } }), {
                daemons: ['example.0'],
                modeIssues: [],
            });
        }
    });

    it('distinguishes a missing optional indicator from missing required data', () => {
        assert.deepEqual(checkHealth(host, ['hue.0'], values, now), { incomplete: false, issues: [] });
        values.delete('system.adapter.hue.0.alive');
        assert.deepEqual(checkHealth(host, ['hue.0'], values, now), { incomplete: true, issues: [] });
    });

    it('waits after a start of the host until its instances had time to start', () => {
        const minute = 60_000;
        // js-controller started a minute ago, hue.0 has not started yet
        values.set(host + '.alive', state(true, now - minute));
        values.set('system.adapter.hue.0.alive', state(false, now - 5 * minute));
        let report = checkHealth(host, ['hue.0', 'zigbee.0'], values, now);
        assert.deepEqual(report.issues, []);
        assert.equal(report.startingUntil, now + minute, 'two minutes after the start');
        assert.equal(report.retryAt, now + minute);

        // an instance that starts late extends the wait by a minute
        values.set('system.adapter.zigbee.0.alive', state(true, now + 80_000));
        values.set('system.adapter.zigbee.0.connected', state(true, now + 80_000));
        report = checkHealth(host, ['hue.0', 'zigbee.0'], values, now + 90_000);
        assert.equal(report.startingUntil, now + 140_000);
        // ... but not beyond ten minutes after the start
        values.set('system.adapter.zigbee.0.alive', state(true, now + 8.9 * minute));
        report = checkHealth(host, ['hue.0', 'zigbee.0'], values, now + 8.95 * minute);
        assert.equal(report.startingUntil, now + 9 * minute);
        // then the instance that did not start is reported
        assert.deepEqual(
            checkHealth(host, ['hue.0', 'zigbee.0'], values, now + 9 * minute).issues.map(
                i => i.kind + ':' + i.subject,
            ),
            ['stopped:hue.0'],
        );

        // a quick restart may leave the host alive: its uptime tells the start
        values.set(host + '.alive', state(true, 1));
        values.set('system.adapter.zigbee.0.alive', state(true, 1));
        values.set(host + '.uptime', state(30, now));
        assert.equal(checkHealth(host, ['hue.0'], values, now).startingUntil, now + 90_000);
        // a clock of the host ahead of the browser does not make the wait longer than its maximum
        values.set(host + '.uptime', state(30, now + 20 * minute));
        assert.equal(checkHealth(host, ['hue.0'], values, now).startingUntil, now + 2 * minute);
        // the configuration is reported during the start too
        const mode = { id: 'mode', subject: 'vis.0', kind: 'mode', severity: 'error', tab: 'tab-instances' };
        assert.deepEqual(checkHealth(host, ['hue.0'], values, now, [mode]).issues, [mode]);
    });

    it('rechecks after restart grace time and clears recovered failures', () => {
        values.set('system.adapter.hue.0.alive', state(false, now));
        const report = checkHealth(host, ['hue.0'], values, now);
        assert.equal(report.retryAt, now + 30_000);
        assert.deepEqual(report.issues, []);
        assert.equal(checkHealth(host, ['hue.0'], values, report.retryAt).issues[0].kind, 'stopped');
        values.set('system.adapter.hue.0.alive', state(true));
        assert.deepEqual(checkHealth(host, ['hue.0'], values, report.retryAt).issues, []);
    });

    it('orders errors before warnings and suppresses consequential failures', () => {
        values.set('system.adapter.hue.0.alive', state(false));
        values.set('system.adapter.hue.0.connected', state(false));
        values.set('hue.0.info.connection', state(false));
        const kinds = () => checkHealth(host, ['hue.0'], values, now).issues.map(i => i.kind);
        assert.deepEqual(kinds(), ['stopped']);
        values.set(host + '.alive', state(false));
        assert.deepEqual(kinds(), ['offline']);
        values.set(host + '.alive', state(true));
        values.set('system.adapter.hue.0.alive', state(true));
        assert.deepEqual(kinds(), ['controller']);
        values.set('system.adapter.hue.0.connected', state(true));
        assert.deepEqual(kinds(), ['device']);
    });

    it('reports a crashed host: its alive state is not false, but expired', () => {
        const check = expired => checkHealth(host, ['hue.0'], values, now, [], expired);
        values.set(host + '.uptime', state(500, now - 30_000));
        assert.deepEqual(check(true).issues, []);
        // js-controller renews it as long as it runs; the states of the instances expire too
        values.delete(host + '.alive');
        values.delete('system.adapter.hue.0.alive');
        assert.deepEqual(
            check(false),
            { incomplete: true, issues: [] },
            'not at once: the database may have restarted',
        );
        assert.deepEqual(check(true), {
            incomplete: false,
            issues: [
                {
                    id: host + '/offline/local',
                    host,
                    subject: 'local',
                    kind: 'offline',
                    severity: 'error',
                    tab: 'tab-hosts',
                },
            ],
        });
        // it started again
        values.set(host + '.alive', state(true, now));
        assert.deepEqual(check(true).issues, []);

        // no state of the host at all: it never ran, or the database lost them. That tells nothing
        values.delete(host + '.alive');
        values.delete(host + '.uptime');
        assert.deepEqual(check(true), { incomplete: true, issues: [] });
    });

    it('takes the system notifications of the host instead of checking the disk itself', () => {
        const category = (severity, messages, name) => ({
            severity,
            name,
            instances: { 'system.host.local': { messages } },
        });
        const result = {
            system: {
                categories: {
                    diskSpaceIssues: category('alert', [{ message: 'low' }], { en: 'Disk space', de: 'Speicherplatz' }),
                    packageUpdates: category('notify', [{ message: '3 updates' }], 'OS updates'),
                    restartLoop: category('alert', [], { en: 'Restart loop' }),
                },
            },
            other: { categories: { x: category('alert', [{ message: 'not here' }], 'Bell') } },
        };
        // the GUI shows the name in the language of the user
        const notes = notificationIssues(host, result);
        assert.deepEqual(notes, [
            {
                id: host + '/notification/diskSpaceIssues',
                host,
                subject: 'Disk space',
                title: { en: 'Disk space', de: 'Speicherplatz' },
                kind: 'notification',
                severity: 'error',
                tab: 'tab-hosts',
            },
            {
                id: host + '/notification/packageUpdates',
                host,
                subject: 'OS updates',
                title: 'OS updates',
                kind: 'notification',
                severity: 'info',
                tab: 'tab-hosts',
            },
        ]);
        assert.deepEqual(notificationIssues(host, null), []);

        values.set('hue.0.info.connection', state(false));
        const merged = withNotifications(checkHealth(host, ['hue.0'], values, now), notes);
        assert.deepEqual(
            merged.issues.map(i => i.kind + ':' + i.severity),
            ['notification:error', 'device:warning', 'notification:info'],
        );
        values.set(host + '.alive', state(false));
        assert.deepEqual(
            withNotifications(checkHealth(host, ['hue.0'], values, now), notes).issues.map(i => i.kind),
            ['offline'],
        );
        assert.equal(withNotifications(null, notes), null);
    });
});

describe('Deep check of the system health', () => {
    const audit = requireTs('../src/lib/health/audit.ts', __filename);
    const { modeFix, findingMessage, commandWaits, idsAsArray, usedByText } = requireTs(
        '../src-admin/src/components/SystemHealth/messages.ts',
        __filename,
    );
    const { applyFix } = requireTs('../src-admin/src/components/SystemHealth/fixes.ts', __filename);
    const { activeFindings, applyExceptions, buildReport, readSettings } = requireTs(
        '../src/lib/health/report.ts',
        __filename,
    );
    const host = 'system.host.local';
    const now = Date.UTC(2026, 11, 14);
    const instance = (id, common = {}, native = {}) => ({
        _id: `system.adapter.${id}`,
        type: 'instance',
        common: { name: id.replace(/\.\d+$/, ''), enabled: true, host: 'local', mode: 'daemon', ...common },
        native,
    });
    const adapter = name => ({ _id: `system.adapter.${name}`, type: 'adapter', common: { name } });
    const state = (id, common = {}, native = {}) => ({ _id: id, type: 'state', common, native });
    let objects;
    beforeEach(() => {
        objects = {
            [host]: { _id: host, type: 'host', common: {}, native: { process: { versions: { node: '22.12.0' } } } },
            'system.adapter.hue': adapter('hue'),
            'system.adapter.hue.0': instance('hue.0'),
            'system.adapter.javascript': adapter('javascript'),
            'system.adapter.javascript.0': instance('javascript.0'),
            'hue.0.lamp.on': state('hue.0.lamp.on', { role: 'switch' }),
        };
    });
    const checks = findings => findings.map(finding => finding.check).sort();

    it('finds aliases without a target or with a missing one, and keeps the working ones', () => {
        objects['alias.0.empty'] = state('alias.0.empty', { alias: {} });
        objects['alias.0.gone'] = state('alias.0.gone', { alias: { id: 'hue.0.lamp.off' } });
        objects['alias.0.split'] = state('alias.0.split', {
            alias: { id: { read: 'hue.0.lamp.on', write: 'hue.0.lamp.missing' } },
        });
        objects['alias.0.ok'] = state('alias.0.ok', { alias: { id: 'hue.0.lamp.on' } });
        const findings = audit.checkReferences(objects);
        assert.deepEqual(checks(findings), ['aliasMissingTarget', 'aliasMissingTarget', 'aliasNoTarget']);
        assert.deepEqual(findings.find(f => f.subject === 'alias.0.split').ids, ['hue.0.lamp.missing']);
        assert.ok(
            findings.every(f => !f.fix),
            'Mio cannot know the right target',
        );
    });

    it('removes missing members of enums and scenes, but never a missing scene trigger', () => {
        objects['enum.rooms.kitchen'] = {
            _id: 'enum.rooms.kitchen',
            type: 'enum',
            common: { members: ['hue.0.lamp.on', 'zigbee.0.gone'] },
        };
        objects['scene.0.evening'] = state(
            'scene.0.evening',
            { engine: 'system.adapter.scenes.0' },
            {
                members: [{ id: 'hue.0.lamp.on' }, { id: 'hue.0.old' }],
            },
        );
        objects['scene.0.night'] = state(
            'scene.0.night',
            { engine: 'system.adapter.scenes.0' },
            {
                members: [{ id: 'hue.0.old' }],
                onTrue: { trigger: { id: 'hue.0.button' } },
            },
        );
        const findings = audit.checkReferences(objects);
        assert.equal(
            findings.find(f => f.subject === 'enum.rooms.kitchen').link,
            '#tab-enums/select/enum.rooms.kitchen',
        );
        assert.deepEqual(findings.find(f => f.subject === 'enum.rooms.kitchen').fix, {
            type: 'enumMembers',
            id: 'enum.rooms.kitchen',
            remove: ['zigbee.0.gone'],
        });
        assert.deepEqual(findings.find(f => f.subject === 'scene.0.evening').fix.remove, ['hue.0.old']);
        assert.equal(findings.find(f => f.subject === 'scene.0.night').fix, undefined);
    });

    it('leads from an empty room or function directly to it in the categories', () => {
        const getEnum = (id, members) => ({ _id: id, type: 'enum', common: { name: id, members }, native: {} });
        const findings = audit.checkEmptyEnums({
            'enum.rooms': getEnum('enum.rooms', []),
            'enum.rooms.bath': getEnum('enum.rooms.bath', ['hue.0.lamp.on']),
            'enum.rooms.büro/süd': getEnum('enum.rooms.büro/süd', []),
            'enum.functions.light': getEnum('enum.functions.light', undefined),
        });
        assert.deepEqual(
            findings.map(f => f.link),
            [
                `#tab-enums/select/${encodeURIComponent('enum.rooms.büro/süd')}`,
                '#tab-enums/select/enum.functions.light',
            ],
        );
    });

    it('reports the IDs that active scripts use but that do not exist, one finding per script', () => {
        const usages = {
            sources: {
                'javascript.0': {
                    usages: [
                        { id: 'hue.0.lamp.on', where: ['Light'], objectId: 'script.js.Light' },
                        {
                            id: 'hue.0.lamp.off',
                            where: ['Light', 'Line 3'],
                            objectId: 'script.js.Light',
                            link: '#tab-javascript/script/script.js.Light/3',
                        },
                        { id: 'hue.0.dimmer', where: ['Light', 'Line 9'], objectId: 'script.js.Light' },
                        { id: 'hue.0.*', pattern: true, where: ['Light'], objectId: 'script.js.Light' },
                        { id: 'hue.0.later', where: ['Old'], objectId: 'script.js.Old', active: false },
                        { id: 'hue.0.computed', where: ['Light'], objectId: 'script.js.Light', runtime: true },
                    ],
                },
                system: { usages: [{ id: 'gone.0.x', where: ['Rooms'], objectId: 'enum.rooms.x' }] },
            },
        };
        const findings = audit.checkUsages(objects, usages);
        assert.equal(findings.length, 1);
        assert.equal(findings[0].subject, 'Light');
        assert.equal(findings[0].value, 'javascript.0');
        assert.deepEqual(findings[0].ids, ['hue.0.lamp.off', 'hue.0.dimmer']);
        assert.equal(findings[0].link, '#tab-javascript/script/script.js.Light/3');
        assert.deepEqual(findings[0].usageLocations, [
            { id: 'hue.0.lamp.off', where: ['Light', 'Line 3'], link: '#tab-javascript/script/script.js.Light/3' },
            { id: 'hue.0.dimmer', where: ['Light', 'Line 9'], link: undefined },
        ]);

        assert.deepEqual(audit.checkUsages(objects, null), []);
    });

    it('retains all distinct widget locations without changing view grouping, IDs or score', () => {
        const first = {
            id: 'gone.0.one',
            where: ['main', 'view', 'w0001', 'Light'],
            link: 'https://example.com/edit?main&widget=w0001#view',
        };
        const second = {
            id: 'gone.0.one',
            where: ['main', 'view', 'Group', 'w0002'],
            link: 'https://example.com/edit?main&widget=w0002#view',
        };
        const third = { id: 'gone.0.two', where: ['main', 'view', 'w0003'] };
        const fourth = {
            id: 'gone.0.two',
            where: ['main', 'view', 'w0003'],
            link: 'https://example.com/edit?main&widget=w0003#view',
        };
        const samePlace = { ...fourth, id: 'gone.0.three' };
        const source = 'vis-2.0';
        const found = audit.checkUsages(objects, {
            sources: { [source]: { usages: [first, second, first, third, fourth, samePlace] } },
        });
        assert.equal(found.length, 1);
        assert.equal(found[0].id, 'missingUsage/vis-2.0/main › view');
        assert.equal(found[0].link, first.link);
        assert.deepEqual(found[0].ids, ['gone.0.one', 'gone.0.two', 'gone.0.three']);
        assert.deepEqual(found[0].usageLocations, [first, second, { ...third, link: undefined }, fourth, samePlace]);
        const legacy = { ...found[0] };
        delete legacy.usageLocations;
        assert.deepEqual(audit.score(found), audit.score([legacy]));
        const noLocations = audit.checkUsages(objects, {
            sources: { [source]: { usages: [{ id: 'gone.0.one', where: [] }] } },
        });
        assert.deepEqual(noLocations[0].ids, ['gone.0.one']);
        assert.equal(noLocations[0].usageLocations, undefined);
    });

    it('reports existing objects of explicitly incompatible types without confusing unknown or inactive references', () => {
        const target = 'radar2.0.phone';
        const withTarget = { ...objects, [target]: { type: 'channel', common: {}, native: {} } };
        const usage = {
            id: target,
            expectedTypes: ['state'],
            where: ['Phone', 'Line 2'],
            objectId: 'script.js.Phone',
            link: '#script/2',
        };
        const findings = audit.checkUsages(withTarget, {
            sources: {
                'javascript.0': {
                    usages: [
                        usage,
                        { ...usage, expectedTypes: ['state', 'channel'] },
                        { ...usage, expectedTypes: undefined },
                        { ...usage, pattern: true },
                        { ...usage, active: false },
                        { ...usage, runtime: true },
                        { ...usage, id: 'radar2.0.missing' },
                    ],
                },
                system: { usages: [{ ...usage, objectId: 'alias.0.phone', where: ['Alias'] }] },
            },
        });
        const wrong = findings.filter(f => f.check === 'wrongUsageType');
        assert.equal(wrong.length, 2);
        assert.equal(wrong[0].id, 'wrongUsageType/javascript.0/script.js.Phone');
        assert.deepEqual(wrong[0].ids, [target]);
        assert.deepEqual(wrong[0].usageLocations, [
            {
                id: target,
                where: ['Phone', 'Line 2'],
                link: '#script/2',
                expectedTypes: ['state'],
                actualType: 'channel',
            },
        ]);
        assert.equal(wrong[0].fix, undefined);
        assert.deepEqual(findings.find(f => f.check === 'missingUsage').ids, ['radar2.0.missing']);
        assert.deepEqual(
            audit.checkUsages(
                { ...withTarget, [target]: { type: 'state' } },
                {
                    sources: { 'javascript.0': { usages: [usage] } },
                },
            ),
            [],
        );
    });

    it('finds broken instances and offers the fixes only where they are unambiguous', () => {
        objects['system.adapter.zigbee.0'] = instance('zigbee.0');
        objects['system.adapter.hue.1'] = instance('hue.1', { host: 'old-pi' });
        objects['system.adapter.hue.0'].common.loglevel = 'debug';
        objects['script.js.Light'] = {
            _id: 'script.js.Light',
            type: 'script',
            common: { enabled: true, engine: 'system.adapter.javascript.1' },
        };
        const findings = audit.checkInstances(objects);
        assert.deepEqual(checks(findings), [
            'debugLog',
            'instanceNoAdapter',
            'instanceUnknownHost',
            'scriptUnknownEngine',
        ]);
        assert.deepEqual(findings.find(f => f.check === 'instanceUnknownHost').fix.patch, {
            common: { host: 'local' },
        });
        assert.deepEqual(findings.find(f => f.check === 'debugLog').fix.patch, { common: { loglevel: 'info' } });
        assert.deepEqual(findings.find(f => f.check === 'scriptUnknownEngine').fix.patch, {
            common: { engine: 'system.adapter.javascript.0' },
        });
        // with a second host Mio cannot know where the instance belongs
        objects['system.host.other'] = { _id: 'system.host.other', type: 'host', common: {}, native: {} };
        assert.equal(audit.checkInstances(objects).find(f => f.check === 'instanceUnknownHost').fix, undefined);
    });

    it('finds a default history that is a deleted instance and sets the only one that is left', () => {
        const config = history => ({ _id: 'system.config', type: 'config', common: { defaultHistory: history } });
        const found = () => audit.checkInstances(objects).filter(f => f.check === 'defaultHistoryMissing');
        objects['system.adapter.sql.1'] = instance('sql.1', { getHistory: true });
        objects['system.config'] = config('sql.1');
        assert.deepEqual(found(), []);
        // nothing is chosen: js-controller takes the first history instance itself
        objects['system.config'] = config('');
        assert.deepEqual(found(), []);
        objects['system.config'] = config('influxdb.1');
        assert.deepEqual(found(), [
            {
                id: 'defaultHistoryMissing/influxdb.1',
                check: 'defaultHistoryMissing',
                lens: 'config',
                severity: 'warning',
                subject: 'influxdb.1',
                link: '#tab-health/system',
                fix: { type: 'extend', id: 'system.config', patch: { common: { defaultHistory: 'sql.1' } } },
            },
        ]);
        // with a second history instance Mio cannot know which one is meant, without any there is nothing to set
        objects['system.adapter.history.0'] = instance('history.0', { getHistory: true });
        assert.equal(found()[0].fix, undefined);
        delete objects['system.adapter.history.0'];
        delete objects['system.adapter.sql.1'];
        assert.equal(found().length, 1);
        assert.equal(found()[0].fix, undefined);
    });

    it('finds two servers on one port and an admin without password, but not the port of a device', () => {
        objects['system.adapter.admin'] = adapter('admin');
        objects['system.adapter.admin.0'] = instance('admin.0', {}, { port: 8081, bind: '0.0.0.0', auth: false });
        objects['system.adapter.web'] = adapter('web');
        objects['system.adapter.web.0'] = instance('web.0', {}, { port: 8081, bind: '0.0.0.0', auth: true });
        objects['system.adapter.hue.0'].native = { port: 8081 };
        const findings = audit.checkInstances(objects);
        assert.deepEqual(checks(findings), ['noAuth', 'portConflict']);
        assert.equal(findings.find(f => f.check === 'portConflict').subject, 'admin.0, web.0');
        objects['system.adapter.admin.0'].native.bind = '127.0.0.1';
        assert.ok(!audit.checkInstances(objects).some(f => f.check === 'noAuth'));
    });

    it('takes servers on one port from the registry of the host, if it has one', () => {
        const conflicts = (states = {}) =>
            audit
                .checkInstances(objects, states)
                .filter(f => f.check === 'portConflict')
                .map(f => [f.subject, f.value]);
        // telegram polls: its port is the one of the webhook, which it does not open, and it says so
        for (const id of ['telegram.0', 'telegram.1']) {
            objects[`system.adapter.${id}`] = instance(
                id,
                { declareUsedResources: true },
                { port: 8443, bind: '0.0.0.0', server: false },
            );
        }
        objects['system.adapter.mqtt.0'] = instance('mqtt.0', {}, { port: 1883, bind: '0.0.0.0' });
        objects['system.adapter.mqtt.1'] = instance('mqtt.1', {}, { port: 1883, bind: '0.0.0.0' });
        // without a registry (js-controller 7): only the instances that do not tell what they use
        assert.deepEqual(conflicts(), [['mqtt.0, mqtt.1', '1883']]);

        objects['system.adapter.simple-api.0'] = instance('simple-api.0');
        objects['system.adapter.sonos.0'] = instance('sonos.0');
        objects['system.adapter.sonos.1'] = instance('sonos.1', { enabled: false });
        const entry = (instance, data, isBlocked = true) => ({ type: 'tcpPort', data, instance, ts: 1, isBlocked });
        const registry = (tcp, udp) => ({
            [`${host}.usedResources.tcpPort`]: { val: JSON.stringify(tcp) },
            [`${host}.usedResources.udpPort`]: { val: JSON.stringify(udp) },
        });
        assert.deepEqual(
            conflicts(
                registry(
                    [
                        // one instance on two families never conflicts with itself
                        entry('simple-api.0', { port: 8087, bind: '0.0.0.0', family: 4 }),
                        entry('simple-api.0', { port: 8087, bind: '::', family: 6 }),
                        entry('mqtt.0', { port: 1883, bind: '0.0.0.0' }),
                        // not running, as it cannot get the port: it will try again
                        entry('mqtt.1', { port: 1883, bind: '127.0.0.1' }, false),
                        // a disabled instance does not start
                        entry('sonos.1', { port: 1400, bind: '0.0.0.0' }, false),
                    ],
                    [
                        { ...entry('sonos.0', { port: 1400 }), type: 'udpPort' },
                        { ...entry('sonos.1', { port: 1400 }, false), type: 'udpPort' },
                    ],
                ),
            ),
            [['mqtt.0, mqtt.1', '1883']],
        );
        // two addresses are two sockets, and a host without entries has no conflict, even if native.port says so
        assert.deepEqual(
            conflicts(
                registry(
                    [
                        entry('mqtt.0', { port: 1883, bind: '192.168.0.2' }),
                        entry('mqtt.1', { port: 1883, bind: '127.0.0.1' }),
                    ],
                    [],
                ),
            ),
            [],
        );
        // UDP
        objects['system.adapter.sonos.1'].common.enabled = true;
        assert.deepEqual(
            conflicts(
                registry(
                    [],
                    [
                        { ...entry('sonos.0', { port: 1400 }), type: 'udpPort' },
                        { ...entry('sonos.1', { port: 1400, bind: '0.0.0.0' }), type: 'udpPort' },
                    ],
                ),
            ),
            [['sonos.0, sonos.1', '1400 (UDP)']],
        );
    });

    it('collects the leftovers of deleted instances and deletes only the topmost objects', () => {
        objects['zigbee.1.lamp'] = { _id: 'zigbee.1.lamp', type: 'device', common: {} };
        objects['zigbee.1.lamp.on'] = state('zigbee.1.lamp.on');
        objects['zigbee.1.info.connection'] = state('zigbee.1.info.connection');
        objects['alias.0.x'] = state('alias.0.x', { alias: { id: 'hue.0.lamp.on' } });
        objects['0_userdata.0.x'] = state('0_userdata.0.x');
        objects['hue.0.lamp.on'].common.custom = { 'history.1': { enabled: true }, 'hue.0': null };
        const findings = audit.checkLeftovers(objects);
        assert.deepEqual(checks(findings), ['customMissingInstance', 'orphanObjects']);
        const orphans = findings.find(f => f.check === 'orphanObjects');
        assert.equal(orphans.value, '3');
        assert.deepEqual(orphans.fix.ids.sort(), ['zigbee.1.info.connection', 'zigbee.1.lamp']);
        assert.deepEqual(findings.find(f => f.check === 'customMissingInstance').fix, {
            type: 'customs',
            instance: 'history.1',
            ids: ['hue.0.lamp.on'],
        });
    });

    it('keeps the scenes in scene.0: they are of the adapter scenes, not of a deleted instance', () => {
        // as the adapter scenes makes them: a folder and the scenes, which its instance runs
        objects['scene.0'] = { _id: 'scene.0', type: 'folder', common: { name: 'scene' } };
        objects['scene.0.home'] = { _id: 'scene.0.home', type: 'folder', common: { name: 'home' } };
        objects['scene.0.home.presence'] = state('scene.0.home.presence', {
            role: 'scene.state',
            engine: 'system.adapter.scenes.0',
        });
        objects['system.adapter.scenes'] = adapter('scenes');
        objects['system.adapter.scenes.0'] = instance('scenes.0');
        assert.deepEqual(audit.checkLeftovers(objects), []);
        // also while all the scenes run in another instance
        delete objects['system.adapter.scenes.0'];
        objects['system.adapter.scenes.1'] = instance('scenes.1');
        assert.deepEqual(audit.checkLeftovers(objects), []);

        // the adapter is deleted: they are left over
        delete objects['system.adapter.scenes'];
        delete objects['system.adapter.scenes.1'];
        const [orphans] = audit.checkLeftovers(objects);
        assert.equal(orphans.check, 'orphanObjects');
        assert.equal(orphans.subject, 'scene.0');
        assert.equal(orphans.value, '3');

        // another namespace with objects that an existing instance runs
        objects['rules.0.night'] = state('rules.0.night', { engine: 'system.adapter.javascript.0' });
        assert.deepEqual(
            audit.checkLeftovers(objects).map(finding => finding.subject),
            ['scene.0'],
        );
    });

    it('reports data points with objects below them, but not in the adapters of MQTT topics and not in alias', () => {
        objects['hue.0.lamp'] = { _id: 'hue.0.lamp', type: 'device', common: {} };
        objects['hue.0.lamp.on.color'] = state('hue.0.lamp.on.color');
        // below a missing channel: the data point above it is found all the same
        objects['hue.0.lamp.on.extra.level'] = state('hue.0.lamp.on.extra.level');
        objects['0_userdata.0.a'] = state('0_userdata.0.a');
        objects['0_userdata.0.a.b'] = state('0_userdata.0.a.b');
        objects['system.adapter.mqtt'] = adapter('mqtt');
        objects['system.adapter.mqtt.0'] = instance('mqtt.0');
        objects['mqtt.0.home'] = state('mqtt.0.home');
        objects['mqtt.0.home.light'] = state('mqtt.0.home.light');
        objects['alias.0.room'] = state('alias.0.room', { alias: { id: 'hue.0.lamp.on' } });
        objects['alias.0.room.light'] = state('alias.0.room.light', { alias: { id: 'hue.0.lamp.on' } });
        const findings = audit.checkStructure(objects).filter(f => f.check === 'stateWithChildren');
        assert.deepEqual(
            findings.map(f => [f.subject, f.value, f.ids]),
            [
                ['hue.0', '1', ['hue.0.lamp.on']],
                ['0_userdata.0', '1', ['0_userdata.0.a']],
            ],
        );
        assert.ok(findings.every(f => f.severity === 'info' && !f.fix));
    });

    it('reports the missing folders and channels above the objects of instances and 0_userdata.0, not of alias', () => {
        // the fixture has `hue.0.lamp.on` without `hue.0.lamp`
        objects['hue.0.info'] = { _id: 'hue.0.info', type: 'channel', common: {} };
        objects['hue.0.info.connection'] = state('hue.0.info.connection');
        objects['hue.0.rooms.kitchen.scene.on'] = state('hue.0.rooms.kitchen.scene.on');
        objects['zigbee.1.lamp.on'] = state('zigbee.1.lamp.on');
        objects['0_userdata.0.x.y'] = state('0_userdata.0.x.y');
        objects['0_userdata.0.top'] = state('0_userdata.0.top');
        objects['alias.0.room.light'] = state('alias.0.room.light', { alias: { id: 'hue.0.lamp.on' } });
        const findings = audit.checkStructure(objects);
        assert.ok(findings.every(f => f.check === 'missingParents' && f.severity === 'info' && !f.fix));
        assert.deepEqual(
            findings.map(f => [f.subject, f.value, f.ids]),
            [
                ['hue.0', '4', ['hue.0.lamp', 'hue.0.rooms', 'hue.0.rooms.kitchen', 'hue.0.rooms.kitchen.scene']],
                ['0_userdata.0', '1', ['0_userdata.0.x']],
            ],
            'zigbee.1 is deleted, 0_userdata.0 itself needs no object, alias is not checked',
        );
        // the objects of an adapter: only the adapter can repair them, they are shown apart (#3854)
        assert.deepEqual(
            findings.map(f => [f.subject, !!f.diagnostic]),
            [
                ['hue.0', true],
                ['0_userdata.0', false],
            ],
        );
        assert.deepEqual(
            ['hue.0', 'tr-064.0', '0_userdata.0', 'javascript.1', 'alias.0', 'system.adapter', 'hue'].map(
                audit.isAdapterNamespace,
            ),
            [true, true, false, false, false, false, false],
        );

        objects['hue.0.lamp'] = { _id: 'hue.0.lamp', type: 'device', common: {} };
        objects['hue.0.rooms'] = { _id: 'hue.0.rooms', type: 'folder', common: {} };
        objects['hue.0.rooms.kitchen'] = { _id: 'hue.0.rooms.kitchen', type: 'folder', common: {} };
        objects['hue.0.rooms.kitchen.scene'] = { _id: 'hue.0.rooms.kitchen.scene', type: 'channel', common: {} };
        objects['0_userdata.0.x'] = { _id: '0_userdata.0.x', type: 'folder', common: {} };
        assert.deepEqual(audit.checkStructure(objects), []);
    });

    describe('missing folders in javascript.X (#3910)', () => {
        const add = (...ids) => ids.forEach(id => (objects[id] = state(id)));
        const missing = () => audit.checkStructure(objects).filter(f => f.subject.startsWith('javascript.'));
        const brief = findings => findings.map(f => [f.id, f.subject, f.value, f.ids, !!f.diagnostic]);
        const score = findings =>
            buildReport(
                { issues: [], incomplete: false, pending: false, startingUntil: 0 },
                { findings, checkedAt: now, names: {}, skipped: [] },
                readSettings(null),
                new Set(),
            ).score;

        it('lists those in scriptEnabled and scriptProblem as adapter diagnostics, not counted in the score', () => {
            add('javascript.0.scriptEnabled.Heating.main', 'javascript.0.scriptProblem.Heating.main');
            const findings = missing();
            assert.deepEqual(brief(findings), [
                [
                    'missingParents/javascript.0/adapter',
                    'javascript.0',
                    '4',
                    [
                        'javascript.0.scriptEnabled',
                        'javascript.0.scriptEnabled.Heating',
                        'javascript.0.scriptProblem',
                        'javascript.0.scriptProblem.Heating',
                    ],
                    true,
                ],
            ]);
            assert.equal(score(findings), 100);
        });

        it('keeps those above the states of the user as a regular finding with the same ID', () => {
            add('javascript.0.my.folder.state', 'javascript.0.scriptEnabledFoo.x');
            const findings = missing();
            assert.deepEqual(brief(findings), [
                [
                    'missingParents/javascript.0',
                    'javascript.0',
                    '3',
                    ['javascript.0.my', 'javascript.0.my.folder', 'javascript.0.scriptEnabledFoo'],
                    false,
                ],
            ]);
            assert.ok(score(findings) < 100);
        });

        it('makes two findings of both, in every instance, and hides each on its own', () => {
            objects['system.adapter.javascript.1'] = instance('javascript.1');
            add('javascript.1.my.state', 'javascript.1.scriptEnabled.main');
            const findings = missing();
            const own = ['missingParents/javascript.1', 'javascript.1', '1', ['javascript.1.my'], false];
            const maintained = [
                'missingParents/javascript.1/adapter',
                'javascript.1',
                '1',
                ['javascript.1.scriptEnabled'],
                true,
            ];
            assert.deepEqual(brief(findings), [own, maintained]);
            const without = id => brief(activeFindings(findings, readSettings({ ignored: [id] }), false));
            assert.deepEqual(without(own[0]), [maintained]);
            assert.deepEqual(without(maintained[0]), [own]);
            assert.deepEqual(applyExceptions(findings, ['javascript.1']), []);
        });
    });

    it('reports states without an object by namespace, and deletes all of deleted instances, else the old ones', () => {
        const old = { val: 1, ts: Date.UTC(2020, 0, 1), from: 'system.adapter.hue.1' };
        const states = {
            'hue.1.lamp.on': old,
            'system.adapter.hue.1.alive': { val: false, ts: Date.UTC(2019, 0, 1), from: 'system.host.boat' },
            'hue.0.gone': { val: 1, ts: Date.UTC(2021, 0, 1), from: 'system.adapter.web.0' },
            // written in the last hour: its object may follow
            'hue.0.fresh': { val: 1, ts: now - 60_000, from: 'system.adapter.hue.0' },
            'system.host.boat.old': old,
            'system.adapter.hue.upload': { val: 0, ts: Date.UTC(2020, 0, 1) },
            'hue.0.lamp.on': old,
        };
        const ids = Object.keys(states);
        assert.deepEqual(audit.stateWithoutObjectIds(objects, ids), [
            'hue.1.lamp.on',
            'system.adapter.hue.1.alive',
            'hue.0.gone',
            'hue.0.fresh',
            'system.host.boat.old',
        ]);
        const findings = audit.checkStatesWithoutObject(objects, ids, states, now);
        assert.deepEqual(
            findings.map(f => [f.subject, f.value, f.ids, f.fix]),
            [
                [
                    'hue.1',
                    '2|deleted|hue.1',
                    ['hue.1.lamp.on', 'system.adapter.hue.1.alive'],
                    {
                        type: 'deleteStates',
                        instance: 'hue.1',
                        ids: ['hue.1.lamp.on', 'system.adapter.hue.1.alive'],
                    },
                ],
                [
                    'hue.0',
                    '1||web.0|',
                    ['hue.0.gone'],
                    { type: 'deleteStates', instance: 'hue.0', ids: ['hue.0.gone'], before: now - 30 * 86_400_000 },
                ],
                // what js-controller keeps below `system.` stays, however old it is
                ['system.host.boat', '1||hue.1|system', ['system.host.boat.old'], undefined],
            ],
        );
        assert.ok(findings.every(f => f.check === 'stateNoObject' && f.lens === 'tidy' && f.severity === 'info'));
        const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
        assert.equal(findingMessage(findings[0], {}, t), '2 states of the deleted instance hue.1 have no object');
        // nobody wrote it for years: then no script or view does it still
        assert.equal(findingMessage(findings[1], {}, t), 'One state in hue.0 has no object');
        assert.equal(
            findingMessage(findings[2], {}, t),
            'One state in system.host.boat has no object. Not offered for deletion: belongs to the system',
        );
        // a plugin of the instance itself, e.g. `system.adapter.esphome.0.plugins.docker`, is no script or view
        assert.equal(
            findingMessage(
                { ...findings[2], subject: 'esphome.0', value: '1||esphome.0.plugins.docker|recent' },
                {},
                t,
            ),
            'One state in esphome.0 has no object. Not offered for deletion: written in the last 30 days (would come back)',
        );
        // a host is no script or view either, but it is named (#3866)
        const writtenBy = from =>
            findingMessage({ ...findings[2], subject: 'esphome.0', value: `1||${from}|recent` }, {}, t);
        assert.equal(
            writtenBy('system.host.boat'),
            'One state in esphome.0 has no object (last written by system.host.boat). ' +
                'Not offered for deletion: written in the last 30 days (would come back)',
        );
        assert.equal(
            writtenBy('web.0'),
            'One state in esphome.0 has no object (last written by web.0: probably a script or view still uses it). ' +
                'Not offered for deletion: written in the last 30 days (would come back)',
        );
    });

    it('deletes no state without an object that was written lately or that a script, a view or a setting names', () => {
        const day = 86_400_000;
        const old = { val: 1, ts: now - 400 * day, from: 'system.adapter.javascript.0' };
        const states = {
            // as `setState('0_userdata.0.x')` of a wrong script made it in the namespace of admin
            'admin.0.0_userdata.0.Counter.Costs.Day': old,
            'admin.0.just.over': { ...old, ts: now - 30 * day - 1 },
            'admin.0.just.under': { ...old, ts: now - 30 * day },
            'admin.0.noTime': { val: 1, from: 'system.adapter.admin.0' },
            'admin.0.inScript': old,
            'admin.0.inView': old,
            'admin.0.inSettings': old,
            'system.adapter.admin.0.old': old,
            '0_userdata.0.gone': old,
        };
        objects['system.adapter.admin.0'] = instance('admin.0', {}, { source: 'admin.0.inSettings' });
        objects['script.js.a'] = {
            _id: 'script.js.a',
            type: 'script',
            common: { source: "getState('admin.0.inScript').val" },
        };
        const usages = {
            sources: {
                'vis-2.0': {
                    usages: [
                        { id: 'admin.0.inView', where: ['main'] },
                        // waits for values that are written: nobody writes these
                        { id: '*', pattern: true, where: ['all'] },
                    ],
                },
            },
        };
        const [admin, user, ...rest] = audit.checkStatesWithoutObject(
            objects,
            Object.keys(states),
            states,
            now,
            usages,
        );
        assert.deepEqual(rest, []);
        assert.equal(admin.ids.length, 8);
        assert.equal(admin.value, '8||javascript.0|recent,system,used');
        const before = now - 30 * day;
        assert.deepEqual(admin.fix, {
            type: 'deleteStates',
            instance: 'admin.0',
            ids: ['admin.0.0_userdata.0.Counter.Costs.Day', 'admin.0.just.over'],
            before,
        });
        assert.deepEqual(user.fix, {
            type: 'deleteStates',
            instance: '0_userdata.0',
            ids: ['0_userdata.0.gone'],
            before,
        });
        const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
        assert.equal(
            findingMessage(admin, {}, t),
            '8 states in admin.0 have no object (last written by javascript.0: probably a script or view still uses it). ' +
                '6 of them not offered for deletion: written in the last 30 days (would come back), ' +
                'belongs to the system, named in a script or a setting. ' +
                'Check the place where a state is named, and remove the reference if the state is not needed there ' +
                'any more: after the next check it can be offered for deletion',
        );
        // without the usages, what the scripts and the settings name still counts
        const [blind] = audit.checkStatesWithoutObject(objects, Object.keys(states), states, now, null);
        assert.deepEqual(blind.fix.ids, [...admin.fix.ids.slice(0, 1), 'admin.0.inView', 'admin.0.just.over']);
        // an exception is not deleted
        const [excepted] = applyExceptions([admin], ['admin.0.0_userdata.0.*']);
        assert.deepEqual(excepted.fix, { ...admin.fix, ids: ['admin.0.just.over'] });
        const [less] = applyExceptions([admin], ['admin.0.in*']);
        assert.match(findingMessage(less, {}, t), /^5 states .* 3 of them not offered/);
    });

    it('tells why an old state without an object is kept, and a room of its channel does not keep it', () => {
        const day = 86_400_000;
        const old = { val: 1, ts: now - 400 * day, from: 'system.adapter.hm-rpc.0' };
        const states = {
            // the channel is in a room: says nothing about a state below it without an object
            'hm-rpc.0.ABC.1.OLD': old,
            // the room names the state itself
            'hm-rpc.0.ABC.1.NAMED': { ...old, ts: now - 500 * day },
            // a script names the channel
            'hm-rpc.0.ABC.2.BUILT': old,
            // only a longer ID stands in the script: hm-rpc.0.ABC.2 is no mention of hm-rpc.0.ABC.20
            'hm-rpc.0.ABC.20.OTHER': old,
            // a view uses the device
            'hm-rpc.0.DEF.1.STATE': old,
            // the settings of an instance name the state
            'hm-rpc.0.GHI.1.STATE': old,
        };
        objects['system.adapter.hm-rpc.0'] = instance('hm-rpc.0', {}, { watched: 'hm-rpc.0.GHI.1.STATE' });
        objects['script.js.Heizung'] = {
            _id: 'script.js.Heizung',
            type: 'script',
            common: { source: "const channel = 'hm-rpc.0.ABC.2'; on(`${channel}.LEVEL`, () => {});" },
        };
        const usages = {
            sources: {
                system: {
                    usages: [
                        { id: 'hm-rpc.0.ABC.1', where: ['Rooms', 'Kitchen'], objectId: 'enum.rooms.kitchen' },
                        { id: 'hm-rpc.0.ABC.1.NAMED', where: ['Rooms', 'Kitchen'], objectId: 'enum.rooms.kitchen' },
                    ],
                },
                'vis-2.0': {
                    usages: [
                        {
                            id: 'hm-rpc.0.DEF',
                            where: ['main', 'w000001'],
                            link: '%web_protocol%://%ip%:%web_port%/vis-2/edit.html#main/w000001',
                        },
                    ],
                },
            },
        };
        const [finding, ...rest] = audit.checkStatesWithoutObject(objects, Object.keys(states), states, now, usages);
        assert.deepEqual(rest, []);
        assert.deepEqual(finding.fix.ids, ['hm-rpc.0.ABC.1.OLD', 'hm-rpc.0.ABC.20.OTHER']);
        assert.deepEqual(finding.usedBy, {
            'hm-rpc.0.ABC.1.NAMED': {
                kind: 'usage',
                id: 'hm-rpc.0.ABC.1.NAMED',
                source: 'system',
                where: ['Rooms', 'Kitchen'],
                objectId: 'enum.rooms.kitchen',
                link: '#tab-enums/select/enum.rooms.kitchen',
            },
            'hm-rpc.0.ABC.2.BUILT': {
                kind: 'mention',
                id: 'hm-rpc.0.ABC.2',
                objectId: 'script.js.Heizung',
                link: '#tab-javascript/script/script.js.Heizung',
            },
            'hm-rpc.0.DEF.1.STATE': {
                kind: 'usage',
                id: 'hm-rpc.0.DEF',
                source: 'vis-2.0',
                where: ['main', 'w000001'],
                objectId: undefined,
                link: '%web_protocol%://%ip%:%web_port%/vis-2/edit.html#main/w000001',
            },
            // named in the settings of an instance: they are opened (#3911)
            'hm-rpc.0.GHI.1.STATE': {
                kind: 'mention',
                id: 'hm-rpc.0.GHI.1.STATE',
                objectId: 'system.adapter.hm-rpc.0',
                link: '#tab-instances/config/system.adapter.hm-rpc.0',
            },
        });
        // when each was written last, for the list
        assert.equal(finding.written['hm-rpc.0.ABC.1.NAMED'], now - 500 * day);
        assert.equal(Object.keys(finding.written).length, 6);

        const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
        assert.equal(
            usedByText(finding.usedBy['hm-rpc.0.ABC.1.NAMED'], 'hm-rpc.0.ABC.1.NAMED', t),
            'kept: used in Rooms › Kitchen',
        );
        assert.equal(
            usedByText(finding.usedBy['hm-rpc.0.ABC.2.BUILT'], 'hm-rpc.0.ABC.2.BUILT', t),
            'kept: its folder hm-rpc.0.ABC.2 is named in script.js.Heizung',
        );
        assert.equal(
            usedByText(finding.usedBy['hm-rpc.0.DEF.1.STATE'], 'hm-rpc.0.DEF.1.STATE', t),
            'kept: its folder hm-rpc.0.DEF is used in vis-2.0 › main › w000001',
        );
        assert.equal(
            usedByText({ kind: 'mention', id: 'x.0.a', objectId: 'system.adapter.telegram.0' }, 'x.0.a', t),
            'kept: named in the settings of telegram.0',
        );
    });

    it('deletes old states without an object only when nothing changed since the check', async () => {
        const before = now - 30 * 86_400_000;
        const store = {
            'admin.0.old': { val: 1, ts: before - 1 },
            'admin.0.written': { val: 1, ts: now },
            'admin.0.hasObject': { val: 1, ts: before - 1 },
        };
        const socket = {
            getObject: async id => (['system.adapter.admin.0', 'admin.0.hasObject'].includes(id) ? { _id: id } : null),
            getState: async id => store[id] || null,
            getRawSocket: () => ({
                emit: (command, id, cb) => {
                    assert.equal(command, 'delState');
                    delete store[id];
                    cb(null);
                },
            }),
        };
        const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
        const fix = { type: 'deleteStates', instance: 'admin.0', ids: [...Object.keys(store), 'admin.0.gone'] };
        // without the time it is a repair for a deleted instance, and this one exists
        await assert.rejects(applyFix(socket, fix, t), /Instance admin\.0 exists again/);
        await applyFix(socket, { ...fix, before }, t);
        assert.deepEqual(Object.keys(store), ['admin.0.written', 'admin.0.hasObject']);
    });

    it('lists the states that an instance itself writes without an object as adapter diagnostics (#3911)', () => {
        const day = 86_400_000;
        const own = { val: 1, ts: now - 2 * 3_600_000, from: 'system.adapter.hue.0' };
        const states = {
            'hue.0.own.a': own,
            'hue.0.own.b': { ...own, ts: now - 30 * day },
            // a script or a plugin wrote it
            'hue.0.byScript': { ...own, from: 'system.adapter.javascript.0' },
            'hue.0.byPlugin': { ...own, from: 'system.adapter.hue.0.plugins.docker' },
            // the adapter does not write them any more
            'hue.0.old': { ...own, ts: now - 400 * day },
            'hue.0.named.value': { ...own, ts: now - 400 * day },
            'system.adapter.hue.0.own': own,
            // of a deleted instance
            'hue.1.own': { ...own, from: 'system.adapter.hue.1' },
            // scripts make these
            'javascript.0.own': { ...own, from: 'system.adapter.javascript.0' },
        };
        objects['script.js.a'] = {
            _id: 'script.js.a',
            type: 'script',
            common: { source: "getState('hue.0.named.value').val" },
        };
        const findings = audit.checkStatesWithoutObject(objects, Object.keys(states), states, now);
        const before = now - 30 * day;
        assert.deepEqual(
            findings.map(f => [f.id, f.subject, f.diagnostic, f.value, f.ids, f.fix]),
            [
                [
                    'stateNoObject/hue.0/adapter',
                    'hue.0',
                    true,
                    '2||hue.0|recent',
                    ['hue.0.own.a', 'hue.0.own.b'],
                    undefined,
                ],
                [
                    'stateNoObject/hue.0',
                    'hue.0',
                    undefined,
                    '5||javascript.0|recent,used',
                    ['hue.0.byPlugin', 'hue.0.byScript', 'hue.0.named.value', 'hue.0.old', 'system.adapter.hue.0.own'],
                    { type: 'deleteStates', instance: 'hue.0', ids: ['hue.0.old'], before },
                ],
                [
                    'stateNoObject/hue.1',
                    'hue.1',
                    undefined,
                    '1|deleted|hue.1',
                    ['hue.1.own'],
                    { type: 'deleteStates', instance: 'hue.1', ids: ['hue.1.own'] },
                ],
                [
                    'stateNoObject/javascript.0',
                    'javascript.0',
                    undefined,
                    '1||javascript.0|recent',
                    ['javascript.0.own'],
                    undefined,
                ],
            ],
        );
        const [adapterOwn, others] = findings;
        assert.ok(findings.every(f => f.check === 'stateNoObject'));
        assert.deepEqual(Object.keys(adapterOwn.written), adapterOwn.ids);
        assert.equal(adapterOwn.usedBy, undefined);
        assert.deepEqual(Object.keys(others.written), others.ids);
        assert.deepEqual(Object.keys(others.usedBy), ['hue.0.named.value']);

        const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
        assert.equal(
            findingMessage(adapterOwn, {}, t),
            '2 states in hue.0 have no object. The adapter itself writes values here without creating an object for them',
        );

        // only the others count in the score, and "don't report again" for them does not hide those of the adapter
        const live = { issues: [], incomplete: false, pending: false, startingUntil: 0 };
        const report = list =>
            buildReport(
                live,
                { findings: list, checkedAt: now, names: {}, skipped: [] },
                readSettings(null),
                new Set(),
            );
        assert.equal(report([adapterOwn]).score, 100);
        assert.deepEqual(report([adapterOwn]).gains, {});
        assert.ok(report([adapterOwn, others]).score < 100);
        const settings = readSettings({ ignored: ['stateNoObject/hue.0'] });
        assert.deepEqual(activeFindings([adapterOwn, others], settings, false), [adapterOwn]);
    });

    it('deletes the old values of "iobroker update", but no other state of the system (#3911)', async () => {
        const day = 86_400_000;
        const number = 'system.adapter.admin.0.info.updatesNumber';
        const list = 'system.adapter.admin.0.info.updatesList';
        const other = 'system.adapter.admin.0.info.other';
        const recent = { val: 1, ts: now - day, from: 'system.host.local.cli' };
        const old = { ...recent, ts: now - 31 * day };
        const before = now - 30 * day;
        objects['system.adapter.admin.0'] = instance('admin.0');
        const run = states => audit.checkStatesWithoutObject(objects, Object.keys(states), states, now);
        const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
        const hint = ids =>
            `Old values of "iobroker update" (${ids}): fixed in js-controller, no issue is needed. ` +
            'They can be deleted when nobody has written them for 30 days';

        // still written: nothing to do for the user
        const [written, ...none] = run({ [number]: recent, [list]: recent });
        assert.deepEqual(none, []);
        assert.equal(written.id, 'stateNoObject/admin.0/adapter');
        assert.equal(written.diagnostic, true);
        assert.equal(written.fix, undefined);
        assert.equal(
            findingMessage(written, {}, t),
            `2 states in admin.0 have no object. ${hint(`${list}, ${number}`)}`,
        );

        // not written any more: offered, the other state of the system is not
        const [offered, ...rest] = run({ [number]: old, [list]: old, [other]: old });
        assert.deepEqual(rest, []);
        assert.equal(offered.id, 'stateNoObject/admin.0');
        assert.equal(offered.diagnostic, undefined);
        assert.match(offered.value, /^3\|\|.*\|system$/);
        assert.deepEqual(offered.fix, { type: 'deleteStates', instance: 'admin.0', ids: [list, number], before });
        assert.equal(
            findingMessage(offered, {}, t),
            '3 states in admin.0 have no object. 1 of them not offered for deletion: belongs to the system. ' +
                hint(`${list}, ${number}`),
        );

        // one of each: two findings
        assert.deepEqual(
            run({ [number]: recent, [list]: old }).map(f => [f.id, f.ids, f.fix?.ids]),
            [
                ['stateNoObject/admin.0/adapter', [number], undefined],
                ['stateNoObject/admin.0', [list], [list]],
            ],
        );

        // the same name at another adapter is no value of `iobroker update`, neither old nor new
        const foreign = 'system.adapter.hue.0.info.updatesList';
        for (const state of [recent, old]) {
            const [finding] = run({ [foreign]: state });
            assert.equal(finding.id, 'stateNoObject/hue.0');
            assert.equal(finding.diagnostic, undefined);
            assert.equal(finding.fix, undefined);
        }

        // named in a script: kept
        objects['script.js.a'] = { _id: 'script.js.a', type: 'script', common: { source: `getState('${list}').val` } };
        const [named] = run({ [list]: old });
        assert.equal(named.fix, undefined);
        assert.deepEqual(named.usedBy, {
            [list]: {
                kind: 'mention',
                id: list,
                objectId: 'script.js.a',
                link: '#tab-javascript/script/script.js.a',
            },
        });

        // before deleting, Mio looks again: no other state of the system, none written meanwhile
        const store = { [number]: recent, [list]: old, [other]: old, [foreign]: old };
        const socket = {
            getObject: async () => null,
            getState: async id => store[id] || null,
            getRawSocket: () => ({
                emit: (command, id, cb) => {
                    assert.equal(command, 'delState');
                    delete store[id];
                    cb(null);
                },
            }),
        };
        await applyFix(socket, { type: 'deleteStates', instance: 'admin.0', ids: Object.keys(store), before }, t);
        assert.deepEqual(Object.keys(store), [number, other, foreign]);
        // of a deleted instance, all of it is deleted as before
        await applyFix(socket, { type: 'deleteStates', instance: 'hue.0', ids: [foreign] }, t);
        assert.deepEqual(Object.keys(store), [number, other]);
    });

    it('reports old values of js-controller on an instance by themselves, and deletes only them', async () => {
        const ts = Date.UTC(2024, 0, 1);
        const legacy = { val: false, ack: true, ts, from: 'system.host.boat' };
        const states = {
            'hue.0': legacy,
            'javascript.0': { ...legacy, ts: ts + 1000, from: 'system.host.raspi' },
            // below the instance: no old value of js-controller
            'hue.0.foo': legacy,
        };
        const findings = audit.checkStatesWithoutObject(objects, Object.keys(states), states, now);
        assert.deepEqual(
            findings.map(f => [f.id, f.check, f.lens, f.severity, f.subject, f.value, f.ids, f.fix]),
            [
                [
                    'stateNoObject/hue.0',
                    'stateNoObject',
                    'tidy',
                    'info',
                    'hue.0',
                    '1||system.host.boat|',
                    ['hue.0.foo'],
                    { type: 'deleteStates', instance: 'hue.0', ids: ['hue.0.foo'], before: now - 30 * 86_400_000 },
                ],
                [
                    'legacyInstanceState/hue.0',
                    'legacyInstanceState',
                    'tidy',
                    'info',
                    'hue.0',
                    'system.host.boat',
                    ['hue.0'],
                    { type: 'deleteStates', instance: 'hue.0', ids: ['hue.0'], before: ts + 1, legacy: true },
                ],
                [
                    'legacyInstanceState/javascript.0',
                    'legacyInstanceState',
                    'tidy',
                    'info',
                    'javascript.0',
                    'system.host.raspi',
                    ['javascript.0'],
                    {
                        type: 'deleteStates',
                        instance: 'javascript.0',
                        ids: ['javascript.0'],
                        before: ts + 1001,
                        legacy: true,
                    },
                ],
            ],
        );
        const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
        assert.match(findingMessage(findings[1], {}, t), /^hue\.0: old value written by js-controller/);
        assert.match(findingMessage(findings[2], {}, t), /^javascript\.0: old value written by js-controller/);

        // an exception or "don't report again" for one instance does not hide the other
        const old = findings.slice(1);
        assert.deepEqual(applyExceptions(old, ['hue.*']), [findings[2]]);
        const settings = readSettings({ ignored: ['legacyInstanceState/hue.0'] });
        assert.deepEqual(activeFindings(old, settings, false), [findings[2]]);

        // another value, not confirmed, or from a script: its cause is unknown, so it is not deleted
        for (const other of [
            { ...legacy, val: true },
            { ...legacy, ack: false },
            { ...legacy, from: 'system.adapter.javascript.0' },
        ]) {
            const [finding, ...rest] = audit.checkStatesWithoutObject(objects, ['hue.0'], { 'hue.0': other }, now);
            assert.deepEqual(rest, []);
            assert.equal(finding.check, 'stateNoObject');
            assert.deepEqual(finding.ids, ['hue.0']);
            assert.equal(finding.fix, undefined);
            assert.match(finding.value, /\|root$/);
        }
        // of a deleted instance, all of it is deleted as before
        delete objects['system.adapter.hue.0'];
        delete objects['hue.0.lamp.on'];
        const [deleted] = audit.checkStatesWithoutObject(objects, ['hue.0'], { 'hue.0': legacy }, now);
        assert.deepEqual(deleted.fix, { type: 'deleteStates', instance: 'hue.0', ids: ['hue.0'] });

        // before deleting, Mio looks again
        const store = {
            'hue.0': { ...legacy },
            'javascript.0': { ...legacy, ts: ts + 1000 },
            'zigbee.0': { ...legacy, val: true },
            'web.0': { ...legacy, ts: now },
            'hue.0.foo': { ...legacy },
        };
        const socket = {
            getObject: async id => (id.startsWith('system.adapter.') ? { _id: id } : null),
            getState: async id => store[id] || null,
            getRawSocket: () => ({
                emit: (command, id, cb) => {
                    assert.equal(command, 'delState');
                    delete store[id];
                    cb(null);
                },
            }),
        };
        await applyFix(
            socket,
            {
                type: 'deleteStates',
                instance: 'hue.0, javascript.0',
                ids: [...Object.keys(store), 'system.adapter.hue.0'],
                before: ts + 1001,
                legacy: true,
            },
            t,
        );
        assert.deepEqual(Object.keys(store), ['zigbee.0', 'web.0', 'hue.0.foo']);
    });

    it('copies IDs as an array for a script', () => {
        assert.equal(idsAsArray(['a.0.b', 'a.0.c']), "['a.0.b', 'a.0.c']");
        const strange = ["it's", 'a "b"', 'back\\slash', 'x'.repeat(100)];
        const text = idsAsArray(strange);
        assert.equal(text.split('\n').length, 6);
        assert.deepEqual(new Function(`return ${text}`)(), strange);
    });

    it('reports objects of adapters that are not installed, without a repair', () => {
        objects['hue.admin'] = { _id: 'hue.admin', type: 'meta', common: {} };
        objects.knx = { _id: 'knx', type: 'meta', common: {} };
        objects['knx.admin'] = { _id: 'knx.admin', type: 'meta', common: {} };
        objects['_design/system'] = { _id: '_design/system', views: {} };
        objects['enum.rooms'] = { _id: 'enum.rooms', type: 'enum', common: { members: [] } };
        objects['script.js.common'] = { _id: 'script.js.common', type: 'channel', common: {} };
        const [finding, ...rest] = audit.checkLeftovers(objects);
        assert.equal(rest.length, 0);
        assert.equal(finding.check, 'namespaceNoAdapter');
        assert.equal(finding.subject, 'knx');
        assert.deepEqual(finding.ids, ['knx', 'knx.admin']);
        assert.equal(finding.link, '#tab-objects/select/knx');
        assert.equal(finding.fix, undefined);
    });

    it('explains what to do about them, and offers to delete the old object `connected` (#3924)', () => {
        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        const { checkHint, findingItem } = requireTs(
            '../src-admin/src/components/SystemHealth/messages.ts',
            __filename,
        );
        objects['knx.admin'] = { _id: 'knx.admin', type: 'meta', common: {} };
        const [knx] = audit.checkLeftovers(objects).map(finding => findingItem(finding, {}, t));
        assert.equal(knx.message, 'One object begins with "knx", but no adapter of this name is installed');
        assert.match(checkHint(knx, t), /delete it in the object list/);

        delete objects['knx.admin'];
        objects.connected = {
            _id: 'connected',
            type: 'info',
            common: { name: 'Info about connected socket clients', type: 'string', read: true, write: false },
        };
        const [old, ...rest] = audit.checkLeftovers(objects).map(finding => findingItem(finding, {}, t));
        assert.equal(rest.length, 0);
        assert.match(old.message, /^The object "connected" was left behind by an old version/);
        assert.deepEqual(old.fix, { type: 'delete', ids: ['connected'] });
        assert.equal(checkHint(old, t), '');

        // vis-web-admin still brings it, and another object of this name is not known
        objects['system.adapter.vis-web-admin'] = { _id: 'system.adapter.vis-web-admin', type: 'adapter', common: {} };
        assert.equal(audit.checkLeftovers(objects)[0].fix, undefined);
        delete objects['system.adapter.vis-web-admin'];
        objects.connected.common.name = 'My connections';
        assert.equal(audit.checkLeftovers(objects)[0].fix, undefined);
    });

    describe('menu entries that the adapter no longer has (#3895)', () => {
        const id = 'system.adapter.tractive-gps.0';
        let files;
        const fileExists = async (storage, file) => files.includes(`${storage}/${file}`);
        const check = async () =>
            (await audit.checkObsoleteTabs(objects, fileExists)).map(f => [f.id, f.severity, f.value, f.fix]);
        const broken = [['obsoleteTab/tractive-gps.0', 'warning', undefined, { type: 'removeTab', id }]];
        beforeEach(() => {
            files = [];
            objects['system.adapter.tractive-gps'] = {
                _id: 'system.adapter.tractive-gps',
                type: 'adapter',
                common: { name: 'tractive-gps', version: '4.0.1' },
            };
            objects[id] = instance('tractive-gps.0', { version: '4.0.1', adminTab: { name: 'Tractive GPS' } });
        });

        it('offers to remove an entry whose page is gone', async () => {
            assert.deepEqual(await check(), broken);
            objects[id].common.adminTab = { link: 'adapter/tractive-gps/map.html?x=1#y' };
            assert.deepEqual(await check(), broken);
            objects[id].common.adminTab = { link: 'tab.json5' };
            assert.deepEqual(await check(), broken);
        });

        it('does not report an entry that works', async () => {
            files = ['tractive-gps.admin/tab_m.html'];
            assert.deepEqual(await check(), []);
            objects[id].common.adminTab = { link: '/adapter/tractive-gps/map.html' };
            files = ['tractive-gps.admin/map.html'];
            assert.deepEqual(await check(), []);
            // the adapter still has it
            files = [];
            objects['system.adapter.tractive-gps'].common.adminTab = {};
            assert.deepEqual(await check(), []);
            // the host of the instance still has the version with the tab
            delete objects['system.adapter.tractive-gps'].common.adminTab;
            objects[id].common.version = '2.1.0';
            assert.deepEqual(await check(), []);
        });

        it('only mentions an entry that leads elsewhere, and none that cannot be checked', async () => {
            for (const link of ['%protocol%://%ip%:%port%', 'https://example.com/tab.html', 'adapter/other/tab.html']) {
                objects[id].common.adminTab = { link };
                assert.deepEqual(await check(), [['obsoleteTab/tractive-gps.0', 'info', 'link', undefined]], link);
            }
            objects[id].common.adminTab = {};
            const failing = await audit.checkObsoleteTabs(objects, async () => {
                throw new Error('no connection');
            });
            assert.deepEqual(failing, []);
        });

        it('is part of the deep check, unless switched off', async () => {
            const asked = [];
            const source = {
                getObjects: async () => objects,
                getStates: async () => ({}),
                getUsages: async () => ({ sources: {} }),
                fileExists: async (storage, file) => {
                    asked.push(`${storage}/${file}`);
                    return false;
                },
            };
            const count = result => result.findings.filter(f => f.check === 'obsoleteTab').length;
            assert.equal(count(await audit.runAudit(source, [], () => now)), 1);
            assert.deepEqual(asked, ['tractive-gps.admin/tab.html', 'tractive-gps.admin/tab_m.html']);
            assert.equal(count(await audit.runAudit(source, ['obsoleteTab'], () => now)), 0);
            assert.equal(asked.length, 2);
        });

        it('removes only the menu entry', async () => {
            const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
            const { applyFix } = requireTs('../src-admin/src/components/SystemHealth/fixes.ts', __filename);
            const written = [];
            const socket = {
                getObject: async key => (objects[key] ? structuredClone(objects[key]) : null),
                setObject: async (key, obj) => void written.push([key, obj]),
            };
            objects[id].native = { user: 'me' };
            const { adminTab, ...common } = objects[id].common;
            assert.ok(adminTab);
            await applyFix(socket, { type: 'removeTab', id }, t);
            assert.deepEqual(written, [[id, { ...objects[id], common }]]);
            // updated meanwhile: the adapter has a tab again
            objects['system.adapter.tractive-gps'].common.adminTab = {};
            await applyFix(socket, { type: 'removeTab', id }, t);
            assert.equal(written.length, 1);
        });
    });

    it('writes the text of an adapter diagnostic for an issue, in English and with the versions (#3896)', async () => {
        const { readIssueInfo, issuesUrl } = requireTs(
            '../src-admin/src/components/SystemHealth/issueText.ts',
            __filename,
        );
        const item = {
            id: 'stateWithChildren/homeconnect.0',
            check: 'stateWithChildren',
            lens: 'config',
            severity: 'info',
            subject: 'homeconnect.0',
            name: 'homeconnect.0',
            value: '60',
            message: 'Auf Deutsch',
            ids: Array.from({ length: 60 }, (_, i) => `homeconnect.0.s${i}`),
            diagnostic: true,
        };
        const store = {
            'system.adapter.homeconnect.0': {
                common: {
                    host: 'pi',
                    version: '1.4.2',
                    readme: 'https://github.com/iobroker-community-adapters/ioBroker.homeconnect/blob/master/README.md',
                },
            },
            'system.host.pi': {
                common: { installedVersion: '8.0.3' },
                native: { process: { versions: { node: '24.1.0' } }, os: { platform: 'linux' } },
            },
            'system.adapter.admin.0': { common: { version: '8.5.5' } },
        };
        const socket = { getCurrentInstance: async () => 'admin.0', getObject: async key => store[key] };
        const { text, issues } = await readIssueInfo(socket, item);
        assert.equal(issues, 'https://github.com/iobroker-community-adapters/ioBroker.homeconnect/issues');
        assert.match(
            text,
            /^### States with objects below them\n\n60 states in homeconnect\.0 have objects below them/,
        );
        assert.match(text, /homeconnect\.0\.s49\n\.\.\. and 10 more\n```/);
        assert.match(
            text,
            /- Adapter homeconnect: 1\.4\.2\n- js-controller: 8\.0\.3\n- Node\.js: 24\.1\.0\n- Platform: linux\n- admin: 8\.5\.5\n/,
        );
        assert.doesNotMatch(text, /Deutsch/);

        // what cannot be read is left out
        const bare = await readIssueInfo(
            { getCurrentInstance: async () => 'admin.0', getObject: () => Promise.reject(new Error('no rights')) },
            item,
        );
        assert.equal(bare.issues, undefined);
        assert.doesNotMatch(bare.text, /undefined|^- /m);
        assert.equal(issuesUrl('https://example.com/a/b/README.md'), undefined);
    });

    it('reports adapters that are installed on a host without an instance there, except those the host needs', () => {
        const remote = 'system.host.remote';
        objects[remote] = { _id: remote, type: 'host', common: {}, native: {} };
        objects['system.adapter.web.0'] = instance('web.0', { host: 'remote', webExtendable: true });
        // a web server of `remote` loads the web extension of frigate, but not the one of a Python adapter
        objects['system.adapter.frigate.0'] = instance(
            'frigate.0',
            { webExtension: 'lib/web.js' },
            { webInstance: '*' },
        );
        objects['system.adapter.pyext.0'] = instance(
            'pyext.0',
            { webExtension: 'web.py', platform: 'Python' },
            { webInstance: 'web.0' },
        );
        // the first host that sees it takes it
        objects['system.adapter.newone.0'] = instance('newone.0', { host: '' });
        objects['system.adapter.backitup'] = {
            ...adapter('backitup'),
            common: { name: 'backitup', nondeletable: true },
        };
        // only files, without an instance on purpose: pictures that the views link, and the widgets of vis (#3837)
        for (const name of ['icons-icons8', 'vis-bars']) {
            objects[`system.adapter.${name}`] = { ...adapter(name), common: { name, onlyWWW: true, mode: 'none' } };
        }
        const installed = {
            [host]: ['backitup', 'hue', 'icons-icons8', 'javascript', 'newone', 'sonos', 'vis-bars'],
            [remote]: ['frigate', 'hue', 'js-controller', 'newone', 'pyext', 'web'],
            'system.host.off': null,
        };
        const findings = audit.checkInstalledAdapters(objects, installed);
        assert.deepEqual(
            findings.map(finding => finding.id),
            ['adapterNoInstance/local/sonos', 'adapterNoInstance/remote/hue', 'adapterNoInstance/remote/pyext'],
        );
        const hue = findings[1];
        assert.deepEqual(
            [hue.check, hue.lens, hue.severity, hue.subject, hue.value, hue.link],
            ['adapterNoInstance', 'tidy', 'info', 'hue', 'remote', '#tab-adapters'],
        );
        assert.deepEqual(hue.fix, { type: 'uninstall', host: 'remote', adapter: 'hue' });

        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        const { fixText } = requireTs('../src-admin/src/components/SystemHealth/messages.ts', __filename);
        assert.equal(findingMessage(hue, {}, t), 'hue is installed on host remote, but has no instance there');
        assert.equal(fixText({ ...hue, fix: hue.fix }, t), 'Uninstall hue from host remote');

        // a disabled extension is loaded only if the web server starts disabled extensions too
        objects['system.adapter.frigate.0'].common.enabled = false;
        assert.ok(
            audit
                .checkInstalledAdapters(objects, installed)
                .some(finding => finding.id === 'adapterNoInstance/remote/frigate'),
        );
        objects['system.adapter.web.0'].native.startDisabledExtensions = true;
        assert.ok(
            !audit
                .checkInstalledAdapters(objects, installed)
                .some(finding => finding.id === 'adapterNoInstance/remote/frigate'),
        );
    });

    it('asks the running hosts for their adapters, unless switched off', async () => {
        objects['system.host.off'] = { _id: 'system.host.off', type: 'host', common: {}, native: {} };
        const asked = [];
        const source = {
            getObjects: async () => objects,
            getStates: async ids =>
                Object.fromEntries(ids.filter(id => id === `${host}.alive`).map(id => [id, { val: true }])),
            getUsages: async () => ({ sources: {} }),
            getInstalled: async name => {
                asked.push(name);
                return ['hue', 'javascript', 'sonos'];
            },
        };
        const ids = result => result.findings.filter(f => f.check === 'adapterNoInstance').map(f => f.id);
        let result = await audit.runAudit(source, [], () => now);
        assert.deepEqual(asked, ['local'], 'a host that does not run is not asked');
        assert.deepEqual(ids(result), ['adapterNoInstance/local/sonos']);

        asked.length = 0;
        result = await audit.runAudit(source, ['adapterNoInstance'], () => now);
        assert.deepEqual(asked, []);
        assert.ok(result.skipped.includes('adapterNoInstance'));

        // a host that does not answer does not break the deep check
        source.getInstalled = async () => {
            throw new Error('timeout');
        };
        result = await audit.runAudit(source, [], () => now);
        assert.deepEqual(ids(result), []);
    });

    it('knows when a node.js version gets no security updates any more', () => {
        assert.deepEqual(audit.checkHosts(objects, now), []);
        objects[host].native.process.versions.node = '20.18.0';
        assert.equal(audit.checkHosts(objects, now)[0].check, 'nodeOld');
        assert.deepEqual(audit.checkHosts(objects, Date.UTC(2026, 3, 1)), [], 'until the end of April 2026');
        objects[host].native.process.versions.node = '23.1.0';
        assert.equal(audit.checkHosts(objects, now).length, 1);
    });

    it('reports the certificates of servers that end within two weeks or have ended', () => {
        // a self-signed certificate for 30 days; the clock is set from its end
        const pem =
            '-----BEGIN CERTIFICATE-----\nMIIDETCCAfmgAwIBAgIUZfaVwxR2EE75OVnABW+FV74hi6QwDQYJKoZIhvcNAQEL\nBQAwGDEWMBQGA1UEAwwNaW9icm9rZXItdGVzdDAeFw0yNjEyMTYxMDU5NDRaFw0y\nNzAxMTUxMDU5NDRaMBgxFjAUBgNVBAMMDWlvYnJva2VyLXRlc3QwggEiMA0GCSqG\nSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCzUG+fTnNe3jKxkrYIZL0GL+xNLWBghDDo\ngl/Xw3HY4gAE/WWhL9C4wS0Phv/07/ijOu8uVDhEWCNLnHDJCy56bMYW4+lJU7G6\nSdhX3Ysop4sXaYMCvHAqs55z6+AennbJiw+ONEPOcHLGigdgzxynrRiSrD23pZW2\neciSHhp3ozEv57c8/FAHxzYZwYHfNS19eRtrUsP9cO0lcMt5vNxolrRiQSvvzQ2t\nfcmUNEtpjpqqcQnHyO8uBZUVm8ILIfipUoQuipzCGRGBHbO9a4XEZiHPq4hXuwgi\nwUj33xaqCXu5VPXEgfbYR6UZK6aDkJ5V/C85fitDgBgYxYpM7MdJAgMBAAGjUzBR\nMB0GA1UdDgQWBBSjTMmAlAepSTYvBMaxgN4i55AEMjAfBgNVHSMEGDAWgBSjTMmA\nlAepSTYvBMaxgN4i55AEMjAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3DQEBCwUA\nA4IBAQA91SkUV2wwp+TGbFrn3vqmG7mdUWgAQ3Be/HiT06tAu2LBNfRzrGVgkyTW\nmH+dHPnD83tJBwcpw1Zyz2BiB7l+jHly0AxTw5zMiRC80pCoq/+/aLYoqpbINROk\nzfwp/0vSThbbgrr58GDzit+bjOGLemVikPJ+dztCFveZ2F0ubRFfvEMQ4TbjmL/0\nMfgOUSI8wgmFjMP6Q6rJgawmfiPWKcGK+pjdlhD7pLUqNkkBsTCCrREstEo7793y\nb77kZlLFWLqB6Y/Efht3UGSXtlJOB3f+sZB055ZhYnnf59tgkjIPJXskWhatfdls\nIN1KsvSOUEd0D4g7NrCBJOa9qhoq\n-----END CERTIFICATE-----\n';
        const end = audit.certificateEnd(pem);
        assert.ok(end > 0);
        assert.equal(audit.certificateEnd('/opt/iobroker/cert.pem'), null, 'a file may be on another host');
        const DAY = 86_400_000;
        const instance = (native, enabled = true) => ({ type: 'instance', common: { name: 'web', enabled }, native });
        const certs = {
            'system.certificates': {
                type: 'config',
                common: {},
                native: {
                    certificates: { defaultPublic: pem, own: pem },
                    collections: {
                        home: { from: 'acme.0', domains: ['home.example.com'], tsExpires: end - 20 * DAY },
                        old: { from: 'acme.0', domains: ['old.example.com'], tsExpires: end - 60 * DAY },
                    },
                },
            },
            // the default certificate, as the web server takes it without a name
            'system.adapter.web.0': instance({ secure: true, certPublic: '', leCollection: false }),
            'system.adapter.admin.0': instance({ secure: true, certPublic: 'defaultPublic', leCollection: 'home' }),
            // not secure, disabled, or a client that uses `secure` for its device: no certificate of its own
            'system.adapter.web.1': instance({ secure: false, certPublic: 'own' }),
            'system.adapter.web.2': instance({ secure: true, certPublic: 'own' }, false),
            'system.adapter.shelly.0': instance({ secure: true }),
        };
        assert.deepEqual(audit.checkCertificates(certs, end - 40 * DAY), [], 'more than two weeks left');

        let findings = audit.checkCertificates(certs, end - 5 * DAY);
        assert.deepEqual(
            findings.map(f => [f.check, f.severity, f.lens, f.subject, f.ids, f.link]),
            [
                [
                    'certificateExpiring',
                    'warning',
                    'security',
                    'defaultPublic',
                    ['admin.0', 'web.0'],
                    '#tab-health/system/tabCertificates',
                ],
                // the collection of acme ended 15 days before
                [
                    'certificateExpired',
                    'error',
                    'security',
                    'home.example.com',
                    ['admin.0'],
                    '#tab-instances/config/system.adapter.acme.0',
                ],
            ],
        );
        assert.equal(findings[0].value, new Date(end).toISOString().substring(0, 10));

        // all collections; an old one that no instance uses is not reported
        certs['system.adapter.admin.0'].native.leCollection = true;
        findings = audit.checkCertificates(certs, end + DAY);
        assert.deepEqual(
            findings.map(f => [f.id, f.ids]),
            [
                ['certificateExpired/certificate/defaultPublic', ['admin.0', 'web.0']],
                ['certificateExpired/collection/home', ['admin.0']],
                ['certificateExpired/collection/old', ['admin.0']],
            ],
        );
        delete certs['system.adapter.admin.0'];
        delete certs['system.adapter.web.0'];
        assert.deepEqual(audit.checkCertificates(certs, end + DAY), []);
    });

    it('reports servers that ask for a password but send it without HTTPS', () => {
        const server = (id, native) =>
            (objects[`system.adapter.${id}`] = instance(id, {}, { bind: '0.0.0.0', port: 8082, ...native }));
        server('web.0', { auth: true, secure: false });
        server('web.1', { auth: true, secure: true });
        server('web.2', { auth: true, secure: false, bind: '127.0.0.1' });
        // a server that cannot do HTTPS: nothing to switch on
        server('rest-api.0', { auth: true });
        server('web.3', { auth: false, secure: false });
        let findings = audit.checkInstances(objects, {}).filter(f => f.check === 'noHttps');
        assert.deepEqual(
            findings.map(f => [f.id, f.subject, f.value, f.lens, f.severity]),
            [['noHttps/web.0', 'web.0', '8082', 'security', 'info']],
        );
        assert.equal(findings[0].link, '#tab-instances/config/system.adapter.web.0');
        // reachable from the internet (OAuth of an extension in it): a warning
        objects['system.adapter.mcp.0'] = instance(
            'mcp.0',
            {},
            { webInstance: 'web.0', publicUrl: 'https://x.example' },
        );
        findings = audit.checkInstances(objects, {}).filter(f => f.check === 'noHttps');
        assert.equal(findings[0].severity, 'warning');
        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        assert.equal(
            findingMessage(findings[0], {}, t),
            'web.0 asks for a password, but sends it without HTTPS (port 8082)',
        );
    });

    it('reports databases that are open in the network without a password', () => {
        objects[host].native.hardware = { networkInterfaces: { eth0: [{ address: '192.168.1.10' }] } };
        objects['system.host.other'] = { _id: 'system.host.other', type: 'host', common: {}, native: {} };
        const jsonl = (address, port) => ({ type: 'jsonl', host: address, port });
        let findings = audit.checkDatabases(objects, {
            [host]: { objects: jsonl('0.0.0.0', 9001), states: jsonl('127.0.0.1', 9000) },
            // the address of another host: this one is the client of a database somewhere else
            'system.host.other': { objects: jsonl('192.168.1.10', 9001), states: jsonl('192.168.1.10', 9000) },
            'system.host.gone': { objects: jsonl('0.0.0.0', 9001) },
        });
        assert.deepEqual(
            findings.map(f => [f.id, f.subject, f.value, f.lens, f.severity, f.link]),
            [['databaseOpen/system.host.local/objects', host, 'objects|jsonl|9001', 'security', 'error', '#tab-hosts']],
        );
        // on its own address; with multihost the other hosts need it
        findings = audit.checkDatabases(objects, {
            [host]: { states: jsonl('192.168.1.10', 9000), multihostService: { enabled: true } },
        });
        assert.deepEqual(
            findings.map(f => [f.value, f.severity]),
            [['states|jsonl|9000', 'warning']],
        );
        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        assert.equal(
            findingMessage(findings[0], {}, t),
            'Everyone in the network can read and change the states of local: their database has no password ' +
                '(port 9000). Multihost needs it: only the other hosts should reach the port (firewall).',
        );
        // Redis: only without a password and not on the host itself
        const redis = (address, password) => ({
            type: 'redis',
            host: address,
            port: 6379,
            options: { auth_pass: password },
        });
        findings = audit.checkDatabases(objects, {
            [host]: { objects: redis('192.168.1.5', ''), states: redis('192.168.1.5', true) },
            'system.host.other': { objects: redis('127.0.0.1', '') },
        });
        assert.deepEqual(
            findings.map(f => [f.id, f.value, f.severity]),
            [['databaseOpen/system.host.local/objects', 'objects|redis|6379', 'warning']],
        );
        assert.equal(
            findingMessage(findings[0], {}, t),
            'local uses a Redis database for the objects without a password (port 6379)',
        );
    });

    it('reports the default password of the user admin', () => {
        objects['system.user.admin'] = {
            _id: 'system.user.admin',
            type: 'user',
            common: { name: 'admin', enabled: true },
        };
        assert.deepEqual(audit.checkDefaultPassword(objects, false), []);
        const [finding] = audit.checkDefaultPassword(objects, true);
        assert.deepEqual(
            [finding.id, finding.subject, finding.lens, finding.severity, finding.link],
            ['defaultPassword/system.user.admin', 'system.user.admin', 'security', 'error', '#tab-users'],
        );
        const t = key => key;
        assert.equal(findingMessage(finding, {}, t), 'The user admin still has the default password of ioBroker');
        // a disabled admin cannot log in
        objects['system.user.admin'].common.enabled = false;
        assert.deepEqual(audit.checkDefaultPassword(objects, true), []);
    });

    it('asks the running hosts for their databases and js-controller for the password, unless switched off', async () => {
        objects['system.host.off'] = { _id: 'system.host.off', type: 'host', common: {}, native: {} };
        objects['system.user.admin'] = { _id: 'system.user.admin', type: 'user', common: { name: 'admin' } };
        const asked = [];
        const passwords = [];
        const source = {
            getObjects: async () => objects,
            getStates: async ids =>
                Object.fromEntries(ids.filter(id => id === `${host}.alive`).map(id => [id, { val: true }])),
            getUsages: async () => ({ sources: {} }),
            getBaseSettings: async name => {
                asked.push(name);
                return { objects: { type: 'jsonl', host: '0.0.0.0', port: 9001 } };
            },
            checkPassword: async (user, password) => {
                passwords.push(`${user}:${password}`);
                return true;
            },
        };
        let result = await audit.runAudit(source, [], () => now);
        assert.deepEqual(asked, ['local'], 'a host that does not run is not asked');
        assert.deepEqual(passwords, ['admin:iobroker']);
        assert.deepEqual(
            result.findings.filter(f => f.lens === 'security').map(f => f.id),
            ['databaseOpen/system.host.local/objects', 'defaultPassword/system.user.admin'],
        );
        // switched off, they are not asked, and a new check is needed when they are switched on again
        asked.length = 0;
        passwords.length = 0;
        result = await audit.runAudit(source, ['databaseOpen', 'defaultPassword'], () => now);
        assert.deepEqual(asked, []);
        assert.deepEqual(passwords, []);
        assert.ok(result.skipped.includes('databaseOpen') && result.skipped.includes('defaultPassword'));
        // a host that does not answer or a failing check do not break the deep check
        source.getBaseSettings = async () => {
            throw new Error('timeout');
        };
        source.checkPassword = async () => {
            throw new Error('no');
        };
        result = await audit.runAudit(source, [], () => now);
        assert.deepEqual(
            result.findings.filter(f => f.lens === 'security').map(f => f.id),
            [],
        );
    });

    it('reports empty batteries and unreachable devices of enabled instances only', () => {
        objects['hue.0.lamp'] = { _id: 'hue.0.lamp', type: 'device', common: { name: { en: 'Lamp', de: 'Lampe' } } };
        objects['hue.0.lamp.battery'] = state('hue.0.lamp.battery', { role: 'value.battery', unit: '%' });
        objects['hue.0.door.lowbat'] = state('hue.0.door.lowbat', { role: 'indicator.lowbat' });
        objects['hue.0.door.unreach'] = state('hue.0.door.unreach', { role: 'indicator.unreach' });
        objects['system.adapter.zigbee.0'] = instance('zigbee.0', { enabled: false });
        objects['zigbee.0.x.lowbat'] = state('zigbee.0.x.lowbat', { role: 'indicator.lowbat' });
        // batteries that an adapter gives only the role `value`: a level in percent and a flag count, a voltage not
        const device = (id, name) => (objects[id] = { _id: id, type: 'device', common: { name } });
        device('hue.0.blu', 'BLU');
        objects['hue.0.blu.battery'] = state('hue.0.blu.battery', { role: 'value', type: 'number', unit: '%' });
        device('hue.0.volt', 'Volt');
        objects['hue.0.volt.battery'] = state('hue.0.volt.battery', { role: 'value', type: 'number', unit: 'V' });
        device('hue.0.flag', 'Flag');
        objects['hue.0.flag.low_battery'] = state('hue.0.flag.low_battery', { role: 'indicator', type: 'boolean' });
        assert.equal(audit.deviceRole('hue.0.blu.battery', objects['hue.0.blu.battery'].common), 'value.battery');
        assert.equal(audit.deviceRole('hue.0.volt.battery', objects['hue.0.volt.battery'].common), '');
        assert.equal(
            audit.deviceRole('hue.0.flag.low_battery', objects['hue.0.flag.low_battery'].common),
            'indicator.lowbat',
        );
        assert.equal(audit.deviceRole('x.0.y.Battery', { type: 'number', max: 100 }), 'value.battery');
        assert.equal(
            audit.deviceRole('x.0.y.battery', { type: 'number' }),
            '',
            'without unit and range it may be a voltage',
        );
        // the state of charge of a house battery and its settings have the role too, but are no device battery
        assert.equal(audit.deviceRole('x.0.y.TargetSoc', { role: 'value.battery', type: 'number', unit: '%' }), '');
        assert.equal(audit.deviceRole('x.0.y.battery_pct', { role: 'value.battery', unit: '%' }), 'value.battery');
        assert.equal(
            audit.deviceRole('x.0.y.BatteryPercent', { role: 'value', type: 'number', unit: '%' }),
            'value.battery',
        );
        assert.deepEqual(audit.deviceStateIds(objects).sort(), [
            'hue.0.blu.battery',
            'hue.0.door.lowbat',
            'hue.0.door.unreach',
            'hue.0.flag.low_battery',
            'hue.0.info.connection',
            'hue.0.lamp.battery',
            // a battery voltage alone makes no sensor whose last report counts (#3834)
            'system.adapter.hue.0.alive',
        ]);
        assert.deepEqual(audit.deviceStateIds(objects, false).sort(), [
            'hue.0.blu.battery',
            'hue.0.door.lowbat',
            'hue.0.door.unreach',
            'hue.0.flag.low_battery',
            // whether the instance runs
            'hue.0.info.connection',
            'hue.0.lamp.battery',
            'system.adapter.hue.0.alive',
        ]);
        const findings = audit.checkDevices(
            objects,
            {
                'hue.0.lamp.battery': { val: 8 },
                'hue.0.door.lowbat': { val: true },
                'hue.0.door.unreach': { val: true },
                'hue.0.blu.battery': { val: 9 },
                'hue.0.volt.battery': { val: 3.1 },
                'hue.0.flag.low_battery': { val: true },
            },
            now,
        );
        assert.deepEqual(
            findings.map(f => [f.check, f.subject, f.value]),
            [
                ['unreachable', 'hue.0.door', undefined],
                ['lowBattery', 'hue.0.lamp', '8 %'],
                ['lowBattery', 'hue.0.blu', '9 %'],
                ['lowBattery', 'hue.0.flag', ''],
            ],
        );
    });

    it('shows the icon of a device as the object browser does', () => {
        const list = {
            'shelly.0.ble.38:39': { type: 'device', common: { name: 'Window', icon: 'icons/ble-door-window.png' } },
            'shelly.0.ble.38:39.battery': { type: 'state', common: { name: 'Battery' } },
            'hue.0.lamp': { type: 'device', common: { name: 'Lamp', icon: '/lamp.svg' } },
            'web.0.cam': { type: 'device', common: { name: 'Camera', icon: 'data:image/png;base64,AAAA' } },
            'web.0.far': { type: 'device', common: { name: 'Far', icon: 'https://example.com/far.png' } },
            'x.0.emoji': { type: 'device', common: { name: 'Emoji', icon: '💡' } },
            'x.0.big': { type: 'device', common: { name: 'Big', icon: `data:image/png;base64,${'A'.repeat(40_000)}` } },
            'x.0': { type: 'meta', common: { name: 'x.0', icon: 'x.png' } },
        };
        assert.equal(audit.objectIcon(list, 'shelly.0.ble.38:39'), 'adapter/shelly/icons/ble-door-window.png');
        // a state without an icon takes the one of its device
        assert.equal(audit.objectIcon(list, 'shelly.0.ble.38:39.battery'), 'adapter/shelly/icons/ble-door-window.png');
        assert.equal(audit.objectIcon(list, 'hue.0.lamp'), 'adapter/hue/lamp.svg');
        assert.equal(audit.objectIcon(list, 'web.0.cam'), 'data:image/png;base64,AAAA');
        assert.equal(audit.objectIcon(list, 'web.0.far'), 'https://example.com/far.png');
        // an emoji, a picture that is too big and the instance itself are no icon of the device
        assert.equal(audit.objectIcon(list, 'x.0.emoji'), null);
        assert.equal(audit.objectIcon(list, 'x.0.big'), null);
        assert.equal(audit.objectIcon(list, 'x.0.none'), null);
    });

    it('sends the icons of the reported devices with the result of the check', async () => {
        objects['hue.0.door'] = { _id: 'hue.0.door', type: 'device', common: { name: 'Door', icon: 'icons/door.png' } };
        objects['hue.0.door.unreach'] = state('hue.0.door.unreach', { role: 'indicator.unreach' });
        const result = await audit.runAudit(
            {
                getObjects: async () => objects,
                getStates: async () => ({ 'hue.0.door.unreach': { val: true } }),
                getUsages: async () => ({ sources: {} }),
            },
            [],
            () => now,
        );
        assert.ok(result.findings.some(f => f.check === 'unreachable' && f.subject === 'hue.0.door'));
        assert.deepEqual(result.icons, { 'hue.0.door': 'adapter/hue/icons/door.png' });
    });

    it('sends the picture of a reported category, but no file name', async () => {
        const picture = 'data:image/svg+xml;base64,AAAA';
        const room = (id, icon) =>
            (objects[id] = { _id: id, type: 'enum', common: { name: 'Room', members: ['hue.9.gone'], icon } });
        room('enum.rooms.withPicture', picture);
        room('enum.rooms.withFile', 'room.png');
        const result = await audit.runAudit(
            { getObjects: async () => objects, getStates: async () => ({}), getUsages: async () => ({ sources: {} }) },
            [],
            () => now,
        );
        for (const id of ['enum.rooms.withPicture', 'enum.rooms.withFile']) {
            assert.ok(result.findings.some(finding => finding.subject === id));
        }
        assert.equal(result.icons['enum.rooms.withPicture'], picture);
        assert.equal(result.icons['enum.rooms.withFile'], undefined);
    });

    it('takes the connection of an instance for the instance, never for a device', () => {
        const device = (id, name) => (objects[id] = { _id: id, type: 'device', common: { name } });
        const info = instanceId =>
            (objects[`${instanceId}.info`] = {
                _id: `${instanceId}.info`,
                type: 'channel',
                common: { name: { en: 'Information', de: 'Information' } },
            });
        // some adapters give their connection the role of a device
        objects['system.adapter.nmea.0'] = instance('nmea.0');
        info('nmea.0');
        objects['nmea.0.info.connection'] = state('nmea.0.info.connection', {
            role: 'indicator.reachable',
            type: 'boolean',
        });
        // the clients of a broker are states of the instance: each one stands for itself
        objects['system.adapter.mqtt.0'] = instance('mqtt.0');
        info('mqtt.0');
        objects['mqtt.0.info.clients'] = { _id: 'mqtt.0.info.clients', type: 'channel', common: { name: 'Clients' } };
        objects['mqtt.0.info.clients.esp32'] = state('mqtt.0.info.clients.esp32', {
            name: 'esp32',
            role: 'indicator.reachable',
            type: 'boolean',
        });
        // the devices of a daemon without a connection cannot report: the runtime check reports the instance
        objects['system.adapter.zigbee.0'] = instance('zigbee.0');
        device('zigbee.0.door', 'Tür');
        objects['zigbee.0.door.available'] = state('zigbee.0.door.available', { role: 'indicator.reachable' });
        // an instance on a schedule does not run most of the time
        objects['system.adapter.cloudy.0'] = instance('cloudy.0', { mode: 'schedule' });
        device('cloudy.0.sensor', 'Sensor');
        objects['cloudy.0.sensor.unreach'] = state('cloudy.0.sensor.unreach', { role: 'indicator.unreach' });

        assert.equal(audit.deviceRole('nmea.0.info.connection', objects['nmea.0.info.connection'].common), '');
        assert.deepEqual(audit.deviceStateIds(objects, false).sort(), [
            'cloudy.0.info.connection',
            'cloudy.0.sensor.unreach',
            'mqtt.0.info.clients.esp32',
            'mqtt.0.info.connection',
            'system.adapter.cloudy.0.alive',
            'system.adapter.mqtt.0.alive',
            'system.adapter.zigbee.0.alive',
            'zigbee.0.door.available',
            'zigbee.0.info.connection',
        ]);
        const states = {
            'nmea.0.info.connection': { val: false },
            'system.adapter.mqtt.0.alive': { val: true },
            // the list of the clients
            'mqtt.0.info.connection': { val: 'esp32' },
            'mqtt.0.info.clients.esp32': { val: false },
            'system.adapter.zigbee.0.alive': { val: true },
            'zigbee.0.info.connection': { val: false },
            'zigbee.0.door.available': { val: false },
            'system.adapter.cloudy.0.alive': { val: false },
            'cloudy.0.info.connection': { val: false },
            'cloudy.0.sensor.unreach': { val: true },
        };
        assert.deepEqual(
            audit.checkDevices(objects, states, now).map(f => [f.check, f.subject, f.value]),
            [
                ['unreachable', 'mqtt.0.info.clients.esp32', undefined],
                ['unreachable', 'cloudy.0.sensor', undefined],
            ],
        );
        // connected again, the instance tells of its devices
        states['zigbee.0.info.connection'].val = true;
        assert.deepEqual(
            audit.checkDevices(objects, states, now).map(f => f.subject),
            ['mqtt.0.info.clients.esp32', 'zigbee.0.door', 'cloudy.0.sensor'],
        );
    });

    it('reports the offline target of a collection, not the collection', () => {
        const parent = (id, type) => (objects[id] = { _id: id, type, common: { name: id } });
        const reachable = id => (objects[id] = state(id, { role: 'indicator.reachable', type: 'boolean' }));
        // the clients of a broker in their channel
        objects['system.adapter.mqtt.0'] = instance('mqtt.0');
        parent('mqtt.0.info', 'channel');
        parent('mqtt.0.info.clients', 'channel');
        reachable('mqtt.0.info.clients.client_one');
        reachable('mqtt.0.info.clients.client_two');
        // the targets of a Ping instance in the device of its host
        objects['system.adapter.ping.0'] = instance('ping.0');
        parent('ping.0.monitoring_host', 'device');
        reachable('ping.0.monitoring_host.target_one');
        reachable('ping.0.monitoring_host.target_two');
        // a device with one flag and other states
        objects['system.adapter.hue.0'] = instance('hue.0');
        parent('hue.0.door', 'device');
        objects['hue.0.door.unreach'] = state('hue.0.door.unreach', { role: 'indicator.unreach', type: 'boolean' });
        objects['hue.0.door.maintenance_unreach'] = state('hue.0.door.maintenance_unreach', {
            role: 'indicator.maintenance.unreach',
            type: 'boolean',
        });
        objects['hue.0.door.open'] = state('hue.0.door.open', { role: 'sensor.window', type: 'boolean' });
        const states = {
            'system.adapter.mqtt.0.alive': { val: true },
            'mqtt.0.info.connection': { val: 'client_two' },
            'mqtt.0.info.clients.client_one': { val: false },
            'mqtt.0.info.clients.client_two': { val: true },
            'system.adapter.ping.0.alive': { val: true },
            'ping.0.info.connection': { val: true },
            'ping.0.monitoring_host.target_one': { val: false },
            'ping.0.monitoring_host.target_two': { val: true },
            'system.adapter.hue.0.alive': { val: true },
            'hue.0.info.connection': { val: true },
            'hue.0.door.unreach': { val: true },
            'hue.0.door.maintenance_unreach': { val: true },
            'hue.0.door.open': { val: false },
        };
        const findings = audit.checkDevices(objects, states, now).filter(f => f.check === 'unreachable');
        assert.deepEqual(
            findings.map(f => [f.subject, f.link]),
            [
                ['mqtt.0.info.clients.client_one', '#tab-objects/select/mqtt.0.info.clients.client_one'],
                ['ping.0.monitoring_host.target_one', '#tab-objects/select/ping.0.monitoring_host.target_one'],
                ['hue.0.door', '#tab-objects/select/hue.0.door'],
            ],
        );
    });

    it('judges a device with an unreach state by it, not by its reachable state', () => {
        const parent = (id, type) => (objects[id] = { _id: id, type, common: { name: id } });
        objects['system.adapter.shelly.0'] = instance('shelly.0');
        for (const name of ['ht', 'plug', 'old']) {
            parent(`shelly.0.${name}`, 'device');
            objects[`shelly.0.${name}.online`] = state(`shelly.0.${name}.online`, {
                role: 'indicator.reachable',
                type: 'boolean',
            });
        }
        // an older version of the adapter has no unreach state
        for (const name of ['ht', 'plug']) {
            objects[`shelly.0.${name}.unreachable`] = state(`shelly.0.${name}.unreachable`, {
                role: 'indicator.maintenance.unreach',
                type: 'boolean',
            });
        }
        const states = {
            'system.adapter.shelly.0.alive': { val: true },
            'shelly.0.info.connection': { val: true },
            // a sensor on battery sleeps: not online, but in its time
            'shelly.0.ht.online': { val: false },
            'shelly.0.ht.unreachable': { val: false },
            'shelly.0.plug.online': { val: false },
            'shelly.0.plug.unreachable': { val: true },
            'shelly.0.old.online': { val: false },
        };
        assert.deepEqual(
            audit
                .checkDevices(objects, states, now)
                .filter(f => f.check === 'unreachable')
                .map(f => f.subject),
            ['shelly.0.plug', 'shelly.0.old'],
        );
        // without a value the unreach state tells nothing
        states['shelly.0.ht.unreachable'] = { val: null };
        assert.deepEqual(
            audit
                .checkDevices(objects, states, now)
                .filter(f => f.check === 'unreachable')
                .map(f => f.subject),
            ['shelly.0.ht', 'shelly.0.plug', 'shelly.0.old'],
        );
    });

    it('does not count a client in info.clients that is a device of the instance too', () => {
        const reachable = id => (objects[id] = state(id, { role: 'indicator.reachable', type: 'boolean' }));
        objects['system.adapter.sonoff.0'] = instance('sonoff.0');
        objects['sonoff.0.Apfel'] = {
            _id: 'sonoff.0.Apfel',
            type: 'device',
            common: { name: 'Apfel', statusStates: { onlineId: 'sonoff.0.Apfel.alive' } },
        };
        reachable('sonoff.0.Apfel.alive');
        objects['sonoff.0.info'] = { _id: 'sonoff.0.info', type: 'channel', common: { name: 'Info' } };
        reachable('sonoff.0.info.clients.Apfel');
        // a client of a broker without a device of its own stands for itself
        objects['system.adapter.mqtt.0'] = instance('mqtt.0');
        reachable('mqtt.0.info.clients.foo');
        // a Shelly Gen2 publishes below its client ID: the folder of its topics tells nothing about the connection
        const shelly = 'shellyplus1pm-a8032ab12345';
        objects[`mqtt.0.${shelly}`] = { _id: `mqtt.0.${shelly}`, type: 'folder', common: { name: shelly } };
        objects[`mqtt.0.${shelly}.online`] = state(`mqtt.0.${shelly}.online`, { role: 'variable', type: 'boolean' });
        reachable(`mqtt.0.info.clients.${shelly}`);
        const states = {
            'system.adapter.sonoff.0.alive': { val: true },
            'sonoff.0.info.connection': { val: true },
            'sonoff.0.Apfel.alive': { val: false },
            'sonoff.0.info.clients.Apfel': { val: false },
            'system.adapter.mqtt.0.alive': { val: true },
            'mqtt.0.info.connection': { val: true },
            'mqtt.0.info.clients.foo': { val: false },
            [`mqtt.0.${shelly}.online`]: { val: false },
            [`mqtt.0.info.clients.${shelly}`]: { val: false },
        };
        assert.deepEqual(
            audit
                .checkDevices(objects, states, now)
                .filter(f => f.check === 'unreachable')
                .map(f => f.subject),
            ['sonoff.0.Apfel', 'mqtt.0.info.clients.foo', `mqtt.0.info.clients.${shelly}`],
        );
    });

    it('takes the reachability of hm-rpc from UNREACH, not from STICKY_UNREACH, which has the same role', () => {
        objects['system.adapter.hm-rpc.0'] = instance('hm-rpc.0');
        const add = (id, type, common = {}) => (objects[id] = { _id: id, type, common });
        add('hm-rpc.0.ABC123', 'device');
        add('hm-rpc.0.ABC123.0', 'channel');
        objects['hm-rpc.0.ABC123.0.UNREACH'] = state('hm-rpc.0.ABC123.0.UNREACH', {
            role: 'indicator.maintenance.unreach',
            type: 'boolean',
        });
        objects['hm-rpc.0.ABC123.0.STICKY_UNREACH'] = state('hm-rpc.0.ABC123.0.STICKY_UNREACH', {
            role: 'indicator.maintenance.unreach',
            type: 'boolean',
        });
        const states = {
            'system.adapter.hm-rpc.0.alive': { val: true },
            'hm-rpc.0.info.connection': { val: true },
            // was not reachable once, and answers again
            'hm-rpc.0.ABC123.0.UNREACH': { val: false },
            'hm-rpc.0.ABC123.0.STICKY_UNREACH': { val: true },
        };
        const unreachable = () =>
            audit
                .checkDevices(objects, states, now)
                .filter(f => f.check === 'unreachable')
                .map(f => f.subject);
        assert.deepEqual(unreachable(), []);
        states['hm-rpc.0.ABC123.0.UNREACH'] = { val: true };
        // the device, not one of the two states as a target of a collection
        assert.deepEqual(unreachable(), ['hm-rpc.0.ABC123']);
    });

    it('finds sensors that have not reported for more than a day', () => {
        const hour = 3_600_000;
        objects['system.adapter.zigbee.0'] = instance('zigbee.0');
        objects['system.adapter.weather.0'] = instance('weather.0', { mode: 'schedule' });
        const device = (id, name) => (objects[id] = { _id: id, type: 'device', common: { name } });
        device('zigbee.0.temp', 'Temperatur');
        objects['zigbee.0.temp.temperature'] = state('zigbee.0.temp.temperature', {
            role: 'value.temperature',
            write: false,
        });
        objects['zigbee.0.temp.link_quality'] = state('zigbee.0.temp.link_quality', { role: 'value', write: false });
        device('zigbee.0.window', 'Fenster');
        objects['zigbee.0.window.opened'] = state('zigbee.0.window.opened', { role: 'sensor.window', write: false });
        // a battery that some adapters give only the role `value`
        objects['zigbee.0.window.battery'] = state('zigbee.0.window.battery', { role: 'value', unit: '%' });
        // a plug without a sensor is no sensor, a device that never reported is new
        device('zigbee.0.plug', 'Steckdose');
        objects['zigbee.0.plug.state'] = state('zigbee.0.plug.state', { role: 'switch' });
        device('zigbee.0.new', 'Neu');
        objects['zigbee.0.new.temperature'] = state('zigbee.0.new.temperature', { role: 'value.temperature' });
        objects['zigbee.0.new.battery'] = state('zigbee.0.new.battery', { role: 'value.battery' });
        // a folder of data without a battery or a radio keeps its values for days
        objects['zigbee.0.groups'] = { _id: 'zigbee.0.groups', type: 'channel', common: { name: 'Gruppen' } };
        objects['zigbee.0.groups.count'] = state('zigbee.0.groups.count', { role: 'value', write: false });
        // computed values, a schedule and the info of the instance are not asked
        device('javascript.0.calc', 'Rechnung');
        objects['javascript.0.calc.sum'] = state('javascript.0.calc.sum', { role: 'value' });
        device('weather.0.today', 'Heute');
        objects['weather.0.today.temp'] = state('weather.0.today.temp', { role: 'value.temperature' });
        objects['zigbee.0.info'] = { _id: 'zigbee.0.info', type: 'channel', common: { name: 'Information' } };
        objects['zigbee.0.info.load'] = state('zigbee.0.info.load', { role: 'value', write: false });

        assert.deepEqual(audit.deviceStateIds(objects).sort(), [
            'system.adapter.zigbee.0.alive',
            'zigbee.0.info.connection',
            'zigbee.0.new.battery',
            'zigbee.0.new.temperature',
            'zigbee.0.temp.link_quality',
            'zigbee.0.temp.temperature',
            'zigbee.0.window.battery',
            'zigbee.0.window.opened',
        ]);
        const states = {
            'system.adapter.zigbee.0.alive': { val: true, ack: true, ts: now },
            'zigbee.0.info.connection': { val: true, ack: true, ts: now },
            'zigbee.0.temp.temperature': { val: 21, ack: true, ts: now - 30 * hour },
            'zigbee.0.temp.link_quality': { val: 80, ack: true, ts: now - 26 * hour },
            // a command of the user is no sign of life
            'zigbee.0.window.opened': { val: false, ack: false, ts: now - hour },
            'zigbee.0.info.load': { val: 1, ack: true, ts: now - 100 * hour },
            'zigbee.0.groups.count': { val: 2, ack: true, ts: now - 100 * hour },
            'weather.0.today.temp': { val: 3, ack: true, ts: now - 100 * hour },
            'javascript.0.calc.sum': { val: 3, ack: true, ts: now - 100 * hour },
        };
        let findings = audit.checkDevices(objects, states, now);
        assert.deepEqual(
            findings.map(f => [f.check, f.subject, f.value, f.lens, f.severity]),
            [['silent', 'zigbee.0.temp', '26', 'devices', 'warning']],
        );
        assert.equal(findings[0].id, 'silent/zigbee.0.temp');
        assert.equal(findings[0].link, '#tab-objects/select/zigbee.0.temp', 'in the tree, not as JSON');
        assert.equal(findings[0].fix, undefined, 'Mio cannot change a battery');

        states['zigbee.0.window.opened'] = { val: false, ack: true, ts: now - 5 * 24 * hour };
        findings = audit.checkDevices(objects, states, now);
        assert.deepEqual(
            findings.map(f => [f.subject, f.value]),
            [
                ['zigbee.0.temp', '26'],
                ['zigbee.0.window', '120'],
            ],
        );
        // the subject is the device: the GUI shows its name
        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        const names = { 'zigbee.0.temp': 'Temperatur', 'zigbee.0.window': 'Fenster' };
        assert.deepEqual(
            findings.map(f => findingMessage(f, names, t)),
            ['Temperatur has not reported for 26 hours', 'Fenster has not reported for 5 days'],
        );

        // a day is not yet silent: a device may report once a day
        states['zigbee.0.temp.link_quality'].ts = now - 24 * hour;
        assert.deepEqual(
            audit.checkDevices(objects, states, now).map(f => f.subject),
            ['zigbee.0.window'],
        );

        // an unreachable device is reported only as such
        objects['zigbee.0.window.available'] = state('zigbee.0.window.available', {
            role: 'indicator.reachable',
            write: false,
        });
        states['zigbee.0.window.available'] = { val: false, ack: true, ts: now - 5 * 24 * hour };
        assert.deepEqual(
            audit.checkDevices(objects, states, now).map(f => f.check),
            ['unreachable'],
        );

        // a stopped or disconnected instance is reported by the runtime check
        delete states['zigbee.0.window.available'];
        states['zigbee.0.info.connection'].val = false;
        assert.deepEqual(audit.checkDevices(objects, states, now), []);
        states['zigbee.0.info.connection'].val = true;
        states['system.adapter.zigbee.0.alive'].val = false;
        assert.deepEqual(audit.checkDevices(objects, states, now), []);
    });

    it('takes no button, remote control or presence for a silent sensor', () => {
        const hour = 3_600_000;
        const old = now - 3 * 24 * hour;
        const device = (id, name) => (objects[id] = { _id: id, type: 'device', common: { name } });
        const states = {};
        for (const id of ['hm-rpc.1', 'hue.1', 'unifi-network.0']) {
            objects[`system.adapter.${id}`] = instance(id);
            states[`system.adapter.${id}.alive`] = { val: true, ack: true, ts: now };
            states[`${id}.info.connection`] = { val: true, ack: true, ts: now };
        }
        // a push-button and a doorbell of Homematic send only when they are pressed, the battery and RSSI with it (#3834)
        device('hm-rpc.1.KEY0001', 'Klingel');
        objects['hm-rpc.1.KEY0001.0.UNREACH'] = state('hm-rpc.1.KEY0001.0.UNREACH', {
            role: 'indicator.unreach',
            type: 'boolean',
            write: false,
        });
        objects['hm-rpc.1.KEY0001.0.LOWBAT'] = state('hm-rpc.1.KEY0001.0.LOWBAT', {
            role: 'indicator.lowbat',
            type: 'boolean',
            write: false,
        });
        objects['hm-rpc.1.KEY0001.0.RSSI_DEVICE'] = state('hm-rpc.1.KEY0001.0.RSSI_DEVICE', {
            role: 'value.rssi',
            write: false,
        });
        objects['hm-rpc.1.KEY0001.1.PRESS_SHORT'] = state('hm-rpc.1.KEY0001.1.PRESS_SHORT', { role: 'button' });
        // HM-PBI-4-FM also exposes a technical status with the generic role value (#3858)
        objects['hm-rpc.1.KEY0001.0.AES_KEY'] = state('hm-rpc.1.KEY0001.0.AES_KEY', {
            role: 'value',
            type: 'number',
            read: true,
            write: false,
            min: 0,
            max: 127,
        });
        states['hm-rpc.1.KEY0001.0.AES_KEY'] = { val: 0, ack: true, ts: old };
        states['hm-rpc.1.KEY0001.0.UNREACH'] = { val: false, ack: true, ts: old };
        states['hm-rpc.1.KEY0001.0.LOWBAT'] = { val: false, ack: true, ts: old };
        states['hm-rpc.1.KEY0001.0.RSSI_DEVICE'] = { val: -60, ack: true, ts: old };
        // a dimmer switch of Hue: a battery, its events and its reachability
        device('hue.1.Dimmer', 'Dimmer');
        objects['hue.1.Dimmer.battery'] = state('hue.1.Dimmer.battery', { role: 'value.battery', write: false });
        objects['hue.1.Dimmer.buttonevent'] = state('hue.1.Dimmer.buttonevent', { role: 'state', write: false });
        objects['hue.1.Dimmer.reachable'] = state('hue.1.Dimmer.reachable', {
            role: 'indicator.reachable',
            write: false,
        });
        states['hue.1.Dimmer.battery'] = { val: 80, ack: true, ts: old };
        states['hue.1.Dimmer.buttonevent'] = { val: 1002, ack: true, ts: old };
        states['hue.1.Dimmer.reachable'] = { val: true, ack: true, ts: old };
        // a phone that left the WLAN: its presence, no reachability (#3833)
        device('unifi-network.0.clients.users.aabbccddeeff', 'Handy');
        objects['unifi-network.0.clients.users.aabbccddeeff.isOnline'] = state(
            'unifi-network.0.clients.users.aabbccddeeff.isOnline',
            { role: 'sensor.presence', type: 'boolean', write: false },
        );
        objects['unifi-network.0.clients.users.aabbccddeeff.signal'] = state(
            'unifi-network.0.clients.users.aabbccddeeff.signal',
            { role: 'value.rssi', write: false },
        );
        states['unifi-network.0.clients.users.aabbccddeeff.isOnline'] = { val: false, ack: true, ts: old };
        states['unifi-network.0.clients.users.aabbccddeeff.signal'] = { val: -60, ack: true, ts: old };
        assert.deepEqual(audit.checkDevices(objects, states, now), []);

        // a window contact of Homematic measures: it is still reported when it is silent
        device('hm-rpc.1.WIN0001', 'Fenster');
        objects['hm-rpc.1.WIN0001.0.RSSI_DEVICE'] = state('hm-rpc.1.WIN0001.0.RSSI_DEVICE', {
            role: 'value.rssi',
            write: false,
        });
        objects['hm-rpc.1.WIN0001.1.STATE'] = state('hm-rpc.1.WIN0001.1.STATE', {
            role: 'sensor.window',
            write: false,
        });
        states['hm-rpc.1.WIN0001.0.RSSI_DEVICE'] = { val: -60, ack: true, ts: old };
        states['hm-rpc.1.WIN0001.1.STATE'] = { val: false, ack: true, ts: old };
        assert.deepEqual(
            audit.checkDevices(objects, states, now).map(f => [f.check, f.subject]),
            [['silent', 'hm-rpc.1.WIN0001']],
        );
    });

    it('requires a measurement role to qualify a device, but keeps generic values as reports', () => {
        const old = now - 3 * 24 * 3_600_000;
        const device = 'zigbee.0.generic';
        const value = `${device}.reading`;
        const radio = `${device}.link_quality`;
        objects['system.adapter.zigbee.0'] = instance('zigbee.0');
        objects[device] = { _id: device, type: 'device', common: { name: 'Generic value' } };
        objects[value] = state(value, { role: 'value', write: false });
        objects[radio] = state(radio, { role: 'value', write: false });
        const states = {
            'system.adapter.zigbee.0.alive': { val: true, ack: true, ts: now },
            'zigbee.0.info.connection': { val: true, ack: true, ts: now },
            [value]: { val: 21, ack: true, ts: old },
            [radio]: { val: 80, ack: true, ts: old },
        };
        assert.deepEqual(audit.checkDevices(objects, states, now), []);
        assert.ok(!audit.deviceStateIds(objects).includes(value));

        // A specific measurement role qualifies the same device, even with a generically labelled radio.
        objects[value].common.role = 'value.temperature';
        assert.deepEqual(
            audit.checkDevices(objects, states, now).map(f => [f.check, f.subject]),
            [['silent', device]],
        );
        assert.ok(audit.deviceStateIds(objects).includes(radio));

        // A fresh generic radio value still counts as a report from a genuine sensor.
        states[radio].ts = now;
        assert.deepEqual(audit.checkDevices(objects, states, now), []);
    });

    it('finds commands that the device has not confirmed', () => {
        const minute = 60_000;
        const day = 24 * 60 * minute;
        objects['system.adapter.shelly.0'] = instance('shelly.0');
        const device = (id, name) => (objects[id] = { _id: id, type: 'device', common: { name } });
        const command = (id, common = {}) =>
            (objects[id] = state(id, { role: 'switch', type: 'boolean', read: true, write: true, ...common }));
        const online = id => (objects[id] = state(id, { role: 'indicator.reachable', type: 'boolean', write: false }));
        // a plug that counts as reachable, but has reported nothing for months
        device('shelly.0.plug', 'Steckdose');
        command('shelly.0.plug.Relay0.Switch');
        objects['shelly.0.plug.Relay0.Power'] = state('shelly.0.plug.Relay0.Power', {
            role: 'value.power',
            write: false,
        });
        online('shelly.0.plug.online');
        // a light whose channels of another profile never answer
        device('shelly.0.rgbw', 'Gästezimmer');
        command('shelly.0.rgbw.RGB0.Switch');
        command('shelly.0.rgbw.Light0.Switch');
        // a stove that is offline
        device('shelly.0.herd', 'Herd');
        command('shelly.0.herd.Relay0.Switch');
        online('shelly.0.herd.online');
        // a button has no value to confirm, a state that cannot be read is no command, a script confirms nothing
        command('shelly.0.plug.Reboot', { role: 'button', read: false });
        command('shelly.0.plug.Relay0.Pulse', { read: false });
        device('javascript.0.virtual', 'Virtuell');
        command('javascript.0.virtual.on');

        const ids = audit.deviceStateIds(objects, false, true).sort();
        assert.deepEqual(ids, [
            'shelly.0.herd.Relay0.Switch',
            'shelly.0.herd.online',
            'shelly.0.info.connection',
            'shelly.0.plug.Relay0.Switch',
            'shelly.0.plug.online',
            'shelly.0.rgbw.Light0.Switch',
            'shelly.0.rgbw.RGB0.Switch',
            'system.adapter.shelly.0.alive',
        ]);
        assert.ok(!audit.deviceStateIds(objects, false, false).includes('shelly.0.plug.Relay0.Switch'), 'switched off');

        const states = {
            'system.adapter.shelly.0.alive': { val: true, ack: true, ts: now },
            'shelly.0.info.connection': { val: true, ack: true, ts: now },
            // the adapter keeps "online" fresh: that is no answer of the device
            'shelly.0.plug.online': { val: true, ack: true, ts: now - minute },
            'shelly.0.plug.Relay0.Power': { val: 0, ack: true, ts: now - 300 * day },
            'shelly.0.plug.Relay0.Switch': {
                val: false,
                ack: false,
                ts: now - 16 * day,
                from: 'system.adapter.javascript.0',
            },
            'shelly.0.rgbw.RGB0.Switch': { val: false, ack: true, ts: now - 120 * minute },
            'shelly.0.rgbw.Light0.Switch': {
                val: false,
                ack: false,
                ts: now - 18 * day,
                from: 'system.adapter.admin.0',
            },
            'shelly.0.herd.online': { val: false, ack: true, ts: now - day },
            'shelly.0.herd.Relay0.Switch': { val: true, ack: false, ts: now - 360 * minute },
            'shelly.0.plug.Reboot': { val: true, ack: false, ts: now - day },
            'javascript.0.virtual.on': { val: true, ack: false, ts: now - day },
        };
        let findings = audit.checkDevices(objects, states, now);
        assert.deepEqual(
            findings.map(f => [f.id, f.value, f.ids, f.severity]),
            [
                ['unreachable/shelly.0.herd', '360|on', ['shelly.0.herd.Relay0.Switch'], 'warning'],
                [
                    'unconfirmed/shelly.0.rgbw',
                    `${18 * 24 * 60}|part|off|admin.0`,
                    ['shelly.0.rgbw.Light0.Switch'],
                    'warning',
                ],
                [
                    'unconfirmed/shelly.0.plug',
                    `${16 * 24 * 60}|device|off|javascript.0`,
                    ['shelly.0.plug.Relay0.Switch'],
                    'warning',
                ],
            ],
        );
        assert.equal(findings[1].link, '#tab-objects/select/shelly.0.rgbw.Light0.Switch', 'the command in the tree');
        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        const names = { 'shelly.0.herd': 'Herd', 'shelly.0.rgbw': 'Gästezimmer', 'shelly.0.plug': 'Steckdose' };
        assert.deepEqual(
            findings.map(f => findingMessage(f, names, t)),
            [
                'Herd cannot be reached: a command has been waiting for it for 6 hours',
                'Gästezimmer has not confirmed a command for 18 days, but has reported other values since: the adapter does not set ack for this state, or the state is not available in the current mode of the device (sent by admin.0)',
                'Steckdose has not confirmed a command for 16 days and has reported nothing since, though it counts as reachable (sent by javascript.0)',
            ],
        );
        assert.deepEqual(
            findings.map(f => commandWaits(f.value, t)),
            ['On, open for 6 hours', 'Off, open for 18 days', 'Off, open for 16 days'],
        );

        // a device answers within seconds: a fresh command is not reported, nor one that was confirmed
        states['shelly.0.rgbw.Light0.Switch'] = { val: false, ack: false, ts: now - 2 * minute };
        states['shelly.0.plug.Relay0.Switch'].ack = true;
        assert.deepEqual(
            audit.checkDevices(objects, states, now).map(f => f.check),
            ['unreachable'],
        );

        // an adapter that confirms no command to several devices is reported itself
        objects['system.adapter.tasmota.0'] = instance('tasmota.0');
        for (const name of ['a', 'b', 'c']) {
            device(`tasmota.0.${name}`, name);
            command(`tasmota.0.${name}.POWER`);
            states[`tasmota.0.${name}.POWER`] = { val: true, ack: false, ts: now - (60 + name.charCodeAt(0)) * minute };
        }
        states['system.adapter.tasmota.0.alive'] = { val: true, ack: true, ts: now };
        findings = audit.checkDevices(objects, states, now).filter(f => f.check === 'unconfirmed');
        assert.deepEqual(
            findings.map(f => [f.id, f.subject, f.value, f.ids.length, f.link]),
            [['unconfirmed/tasmota.0', 'tasmota.0', '159|adapter|3', 3, '#tab-instances/instance/tasmota.0']],
        );
        assert.equal(
            findingMessage(findings[0], {}, t),
            'tasmota.0 has not confirmed its commands to 3 devices for 2 hours: it does not set ack, or does not reach the devices',
        );
        // but it confirmed another command since: then its devices do not answer
        command('tasmota.0.d.POWER');
        objects['tasmota.0.d'] = { _id: 'tasmota.0.d', type: 'device', common: { name: 'd' } };
        states['tasmota.0.d.POWER'] = { val: true, ack: true, ts: now - 5 * minute };
        assert.deepEqual(
            audit
                .checkDevices(objects, states, now)
                .filter(f => f.check === 'unconfirmed')
                .map(f => f.subject),
            ['tasmota.0.c', 'tasmota.0.b', 'tasmota.0.a'],
        );

        // a stopped or disconnected instance is reported by the runtime check
        states['system.adapter.tasmota.0.alive'].val = false;
        assert.deepEqual(
            audit.checkDevices(objects, states, now).filter(f => f.check === 'unconfirmed'),
            [],
        );
    });

    it('finds devices whose radio signal stays weak', async () => {
        const hour = 3_600_000;
        objects['system.adapter.shelly.0'] = instance('shelly.0');
        objects['system.adapter.zigbee.0'] = instance('zigbee.0');
        const device = (id, name) => (objects[id] = { _id: id, type: 'device', common: { name } });
        const signal = (id, common = {}) => (objects[id] = state(id, { role: 'value', write: false, ...common }));
        // a plug far from the router, with two signal states: the weaker counts
        device('shelly.0.far', 'Waschmaschine');
        signal('shelly.0.far.rssi');
        signal('shelly.0.far.WiFi.rssi');
        signal('shelly.0.far.WiFi.roamRssiThr');
        // a lamp with a link quality of 0 - 255, a sensor in percent
        device('zigbee.0.lamp', 'Lampe');
        signal('zigbee.0.lamp.link_quality');
        device('zigbee.0.sensor', 'Sensor');
        signal('zigbee.0.sensor.signal_strength', { unit: '%' });
        // good, old, unknown and offline
        device('shelly.0.near', 'Nah');
        signal('shelly.0.near.rssi', { role: 'value.rssi' });
        device('shelly.0.old', 'Alt');
        signal('shelly.0.old.rssi');
        device('shelly.0.bars', 'Balken');
        signal('shelly.0.bars.rssi');
        device('shelly.0.off', 'Aus');
        signal('shelly.0.off.rssi');
        signal('shelly.0.off.online', { role: 'indicator.reachable' });

        assert.equal(audit.weakSignal('x.rssi', {}, -85), '-85 dBm');
        assert.equal(audit.weakSignal('x.rssi', {}, -84), '');
        assert.equal(audit.weakSignal('x.link_quality', {}, 30), 'LQI 30');
        assert.equal(audit.weakSignal('x.link_quality', { unit: '%' }, 30), '', 'a percent is no link quality');
        assert.equal(audit.weakSignal('x.signal', { max: 100 }, 20), '20 %');
        assert.equal(audit.weakSignal('x.rssi', {}, 3), '', 'a scale that is not known');
        assert.equal(audit.weakSignal('x.lqi', {}, 0), '', 'no value');

        const ids = audit.deviceStateIds(objects, false, false, true);
        assert.ok(ids.includes('shelly.0.far.WiFi.rssi') && ids.includes('zigbee.0.sensor.signal_strength'));
        assert.ok(!ids.includes('shelly.0.far.WiFi.roamRssiThr'), 'a setting, not a signal');
        assert.ok(!audit.deviceStateIds(objects, false, false, false).includes('shelly.0.far.rssi'), 'switched off');

        let now = Date.UTC(2026, 11, 14);
        const states = {};
        const read = () => {
            Object.assign(states, {
                'system.adapter.shelly.0.alive': { val: true, ack: true, ts: now },
                'system.adapter.zigbee.0.alive': { val: true, ack: true, ts: now },
                'shelly.0.far.rssi': { val: -86, ack: true, ts: now - 60_000 },
                'shelly.0.far.WiFi.rssi': { val: -88, ack: true, ts: now - 60_000 },
                'zigbee.0.lamp.link_quality': { val: 25, ack: true, ts: now - 60_000 },
                'zigbee.0.sensor.signal_strength': { val: 15, ack: true, ts: now - 60_000 },
                'shelly.0.near.rssi': { val: -60, ack: true, ts: now },
                // a value of yesterday says nothing about now
                'shelly.0.old.rssi': { val: -95, ack: true, ts: now - 26 * hour },
                'shelly.0.bars.rssi': { val: 3, ack: true, ts: now },
                'shelly.0.off.rssi': { val: -90, ack: true, ts: now },
                'shelly.0.off.online': { val: false, ack: true, ts: now },
            });
            return states;
        };
        const source = {
            getObjects: async () => objects,
            getStates: async () => read(),
            getUsages: async () => ({ sources: {} }),
        };
        const weak = findings => findings.filter(f => f.check === 'weakSignal').map(f => [f.subject, f.value]);

        // the first check only notes since when the signals are weak: a single value may be a dip
        let result = await audit.runAudit(source, [], () => now);
        assert.deepEqual(weak(result.findings), []);
        assert.deepEqual(result.weakSignals, {
            'shelly.0.far': now,
            'zigbee.0.lamp': now,
            'zigbee.0.sensor': now,
            'shelly.0.off': now,
        });
        // a check soon after does not report them yet
        const first = now;
        now += 10 * 60_000;
        result = await audit.runAudit(source, [], () => now, result.weakSignals);
        assert.deepEqual(weak(result.findings), []);
        assert.equal(result.weakSignals['shelly.0.far'], first, 'weak since the first check');
        // an hour later, still weak: reported; an unreachable device only as such
        now = first + hour;
        result = await audit.runAudit(source, [], () => now, result.weakSignals);
        assert.deepEqual(weak(result.findings), [
            ['shelly.0.far', '-88 dBm'],
            ['zigbee.0.lamp', 'LQI 25'],
            ['zigbee.0.sensor', '15 %'],
        ]);
        const far = result.findings.find(f => f.id === 'weakSignal/shelly.0.far');
        assert.equal(far.severity, 'warning');
        assert.equal(far.link, '#tab-objects/select/shelly.0.far.WiFi.rssi', 'the weakest signal in the tree');
        assert.ok(result.findings.some(f => f.id === 'unreachable/shelly.0.off'));
        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        assert.equal(
            findingMessage(far, { 'shelly.0.far': 'Waschmaschine' }, t),
            'Waschmaschine has a weak radio signal (-88 dBm)',
        );

        // good again: it starts over
        objects['shelly.0.far.rssi'] = undefined;
        objects['shelly.0.far.WiFi.rssi'] = undefined;
        result = await audit.runAudit(source, [], () => now, result.weakSignals);
        assert.ok(!('shelly.0.far' in result.weakSignals));
        // switched off, it is not read and remembers nothing
        result = await audit.runAudit(source, ['weakSignal'], () => now, result.weakSignals);
        assert.deepEqual(result.weakSignals, {});
        assert.ok(result.skipped.includes('weakSignal'));
    });

    it('finds own data points that nothing uses, but keeps what anything may use', () => {
        const day = 86_400_000;
        const old = now - 400 * day;
        const states = {};
        const own = (id, ts, common = {}, from = 'system.adapter.admin.0') => {
            objects[id] = { ...state(id, { type: 'number', ...common }), from, ts: old };
            states[id] = ts === null ? null : { val: 1, ts };
        };
        objects['0_userdata.0.convert'] = { _id: '0_userdata.0.convert', type: 'folder', common: {}, native: {} };
        own('0_userdata.0.convert.a', old);
        own('0_userdata.0.convert.b', old);
        own('0_userdata.0.test', old);
        own('0_userdata.0.room.dimmer', old);
        own('0_userdata.0.room.fresh', now - 10 * day);
        // what the instances tell, also for a folder and by a pattern
        own('0_userdata.0.used.exact', old);
        own('0_userdata.0.pat.x', old);
        own('0_userdata.0.fold.y', old);
        // in the settings of an instance, put together in a script, for voice assistants, logged
        own('0_userdata.0.cfg.z', old);
        objects['system.adapter.hue.0'].native = { target: '0_userdata.0.cfg.z' };
        own('0_userdata.0.dyn.k1', old);
        objects['script.js.lights'] = {
            _id: 'script.js.lights',
            type: 'script',
            common: { source: "getState('0_userdata.0.dyn.' + name)" },
            native: {},
        };
        own('0_userdata.0.voice', old, { smartName: { de: 'Licht' } });
        own('0_userdata.0.logged', old, { custom: { 'history.0': { enabled: true } } });
        // an adapter keeps its data here; of a deleted one it is left over
        objects['system.adapter.kisshome-research.0'] = instance('kisshome-research.0');
        own('0_userdata.0.keys', old, {}, 'system.adapter.kisshome-research.0');
        own('0_userdata.0.leftover', old, {}, 'system.adapter.gone.0');
        // never written: counts by the age of the object
        own('0_userdata.0.never', null);
        own('0_userdata.0.newer', null);
        objects['0_userdata.0.newer'].ts = now - day;
        // the states of the scripts are written by them
        own('javascript.0.mine', old);
        const usages = {
            sources: {
                'javascript.0': {
                    usages: [
                        { id: '0_userdata.0.used.exact', where: ['Script'] },
                        { id: '0_userdata.0.pat.*', pattern: true, where: ['Script'] },
                        { id: '0_userdata.0.fold', where: ['Script'] },
                    ],
                },
                system: { usages: [] },
            },
        };
        const unused = findings =>
            findings
                .filter(f => f.check === 'unusedState')
                .map(f => [f.subject, f.value, f.ids, f.fix.ids])
                .sort((a, b) => a[0].localeCompare(b[0]));
        assert.deepEqual(unused(audit.checkUserStates(objects, states, usages, now)), [
            [
                '0_userdata.0',
                '3',
                ['0_userdata.0.leftover', '0_userdata.0.never', '0_userdata.0.test'],
                ['0_userdata.0.leftover', '0_userdata.0.never', '0_userdata.0.test'],
            ],
            // a folder of only unused states goes with them
            [
                '0_userdata.0.convert',
                '2',
                ['0_userdata.0.convert.a', '0_userdata.0.convert.b'],
                ['0_userdata.0.convert'],
            ],
            ['0_userdata.0.room', '1', ['0_userdata.0.room.dimmer'], ['0_userdata.0.room.dimmer']],
        ]);
        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        let findings = audit.checkUserStates(objects, states, usages, now);
        const root = findings.find(f => f.id === 'unusedState/0_userdata.0');
        assert.equal(root.severity, 'info');
        assert.equal(root.lens, 'tidy');
        assert.equal(
            findingMessage(root, {}, t),
            '3 data points in 0_userdata.0 were not written for over a year, and nothing uses them',
        );

        // views that do not tell their usages: said in the finding
        objects['system.adapter.vis-2.0'] = instance('vis-2.0');
        findings = audit.checkUserStates(objects, states, usages, now);
        const blind = findings.find(f => f.id === 'unusedState/0_userdata.0.room');
        assert.equal(blind.value, '1|vis-2.0');
        assert.equal(
            findingMessage(blind, {}, t),
            'One data point in 0_userdata.0.room was not written for over a year, and nothing uses it (vis-2.0 does not tell what it uses: look there before deleting)',
        );
        // too old to tell them (scenes before 5.6.1), but not javascript: its scripts are searched here
        objects['system.adapter.scenes.0'] = instance('scenes.0');
        const outdated = [{ instance: 'scenes.0' }, { instance: 'javascript.0' }];
        const withOldScenes = audit
            .checkUserStates(objects, states, { ...usages, outdated }, now)
            .find(f => f.id === 'unusedState/0_userdata.0.room');
        assert.equal(withOldScenes.value, '1|vis-2.0, scenes.0');
        // an instance that could not tell: nothing is sure
        usages.sources['javascript.0'].timeout = true;
        assert.deepEqual(unused(audit.checkUserStates(objects, states, usages, now)), []);
        assert.deepEqual(unused(audit.checkUserStates(objects, states, null, now)), []);
    });

    it('finds very big values and passwords or keys in plain text, but never tells them', () => {
        const key = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkq\n-----END PRIVATE KEY-----\n';
        const states = {};
        const own = (id, val, from = 'system.adapter.admin.0') => {
            objects[id] = { ...state(id, { type: typeof val === 'string' ? 'string' : 'json' }), from };
            states[id] = { val, ts: now };
        };
        own('0_userdata.0.table', 'x'.repeat(150_000));
        own('javascript.0.log', { list: 'y'.repeat(1_200_000) });
        own('0_userdata.0.small', 'z'.repeat(1000));
        objects['system.adapter.kisshome-research.0'] = instance('kisshome-research.0');
        own('0_userdata.0.kisshomeKeys', key, 'system.adapter.kisshome-research.0');
        own('0_userdata.0.mail.password', 'Geheim123');
        own('0_userdata.0.mail.token', '');
        own('0_userdata.0.encrypted', '-----BEGIN ENCRYPTED PRIVATE KEY-----\nabc');
        own('hue.0.password', 'Geheim456');
        const findings = audit.checkUserStates(objects, states, null, now);
        assert.deepEqual(
            findings.map(f => [f.id, f.severity, f.value]),
            [
                ['bigValue/0_userdata.0.table', 'info', '150000'],
                ['bigValue/javascript.0.log', 'warning', '1200011'],
                ['plainSecret/0_userdata.0.kisshomeKeys', 'warning', 'key|kisshome-research.0'],
                ['plainSecret/0_userdata.0.mail.password', 'info', 'password'],
            ],
        );
        assert.ok(!JSON.stringify(findings).includes('MIIEvQ') && !JSON.stringify(findings).includes('Geheim'));
        const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
        const message = id =>
            findingMessage(
                findings.find(f => f.id === id),
                {},
                t,
            );
        assert.match(message('bigValue/0_userdata.0.table'), /holds a value of 150 KB/);
        assert.match(message('bigValue/javascript.0.log'), /holds a value of 1\.2 MB/);
        assert.match(
            message('plainSecret/0_userdata.0.kisshomeKeys'),
            /private key .*\(made by kisshome-research\.0\)$/,
        );
        assert.match(message('plainSecret/0_userdata.0.mail.password'), /looks like a password or token/);
    });

    it('reads the own data points only for their checks, and asks the usages for the unused ones', async () => {
        objects['0_userdata.0.x'] = state('0_userdata.0.x');
        objects['javascript.0.y'] = state('javascript.0.y');
        let read = [];
        let asked = 0;
        const source = {
            getObjects: async () => objects,
            getStates: async ids => {
                read = ids;
                return {};
            },
            getUsages: async () => {
                asked++;
                return { sources: { 'javascript.0': { usages: [{ id: 'hue.0.gone', where: ['Script'] }] } } };
            },
        };
        await audit.runAudit(source, [], () => now);
        assert.ok(read.includes('0_userdata.0.x') && read.includes('javascript.0.y'));
        let result = await audit.runAudit(source, ['unusedState', 'bigValue', 'plainSecret'], () => now);
        assert.ok(!read.includes('0_userdata.0.x'));
        assert.ok(['unusedState', 'bigValue', 'plainSecret'].every(check => result.skipped.includes(check)));
        // the usages are asked for the unused data points, even when the missing ones are not checked
        asked = 0;
        result = await audit.runAudit(source, ['missingUsage'], () => now);
        assert.equal(asked, 1);
        assert.ok(!result.findings.some(f => f.check === 'missingUsage'));
        asked = 0;
        result = await audit.runAudit(source, ['missingUsage', 'unusedState'], () => now);
        assert.equal(asked, 1, 'type check still needs usages');
        assert.ok(!result.findings.some(f => f.check === 'missingUsage'));
        asked = 0;
        await audit.runAudit(source, ['missingUsage', 'wrongUsageType', 'unusedState'], () => now);
        assert.equal(asked, 0);
    });

    it('wants a recent and successful backup', () => {
        assert.deepEqual(checks(audit.checkBackup(objects, {}, now)), ['noBackup']);
        objects['system.adapter.backitup'] = adapter('backitup');
        objects['system.adapter.backitup.0'] = instance('backitup.0', { mode: 'daemon' });
        const ids = audit.backupStateIds(objects);
        assert.deepEqual(ids, ['backitup.0.history.iobrokerLastTime', 'backitup.0.history.iobrokerSuccess']);
        assert.deepEqual(checks(audit.checkBackup(objects, { [ids[0]]: { val: 'No backups yet', lc: now } }, now)), [
            'noBackup',
        ]);
        const day = 86_400_000;
        assert.deepEqual(
            audit.checkBackup(
                objects,
                { [ids[0]]: { val: '13.12.2026 03:00', lc: now - day }, [ids[1]]: { val: true } },
                now,
            ),
            [],
        );
        assert.deepEqual(
            checks(
                audit.checkBackup(
                    objects,
                    { [ids[0]]: { val: '01.12.2026', lc: now - 13 * day }, [ids[1]]: { val: false } },
                    now,
                ),
            ),
            ['failedBackup', 'oldBackup'],
        );
    });

    it('scores 100 without findings and keeps errors below 80, however few', () => {
        assert.equal(audit.score([]).total, 100);
        const info = { check: 'debugLog', lens: 'running', severity: 'info' };
        const warning = { check: 'lowBattery', lens: 'devices', severity: 'warning' };
        const error = { check: 'aliasMissingTarget', lens: 'config', severity: 'error' };
        assert.equal(audit.score([info]).total, 99);
        assert.equal(audit.score([warning]).total, 94);
        assert.equal(audit.score([error]).total, 79);
        assert.equal(audit.score([error], true).total, 20);
        // a hundred leftovers of one kind cost no more than three
        const many = Array.from({ length: 100 }, () => ({ check: 'orphanObjects', lens: 'tidy', severity: 'warning' }));
        assert.equal(audit.score(many).total, audit.score(many.slice(0, 4)).total);
        assert.equal(audit.score([warning]).lenses.config, 100);
        assert.ok(audit.score([warning]).lenses.devices <= 94);
    });

    it('repairs an unsupported mode with the mode of the adapter', () => {
        assert.deepEqual(modeFix({ kind: 'mode', subject: 'vis.0', expected: 'none', actual: 'once' }), {
            type: 'extend',
            id: 'system.adapter.vis.0',
            patch: { common: { mode: 'none' } },
        });
        assert.equal(modeFix({ kind: 'stopped', subject: 'hue.0' }), undefined);
    });
});

describe('What Mio reads aloud', () => {
    const { spokenPart, SPOKEN_MAX } = requireTs('../src-admin/src/components/SystemHealth/voice.ts', __filename);

    it('reads a short answer whole, of a long one only the first sentences', () => {
        assert.equal(spokenPart('Alles **gut**. Siehe `x`.'), 'Alles gut. Siehe .');
        const long = 'Erster Satz der Antwort ist hier. '.repeat(30);
        const said = spokenPart(long);
        assert.ok(said.length <= SPOKEN_MAX && said.endsWith('hier.'), said);
        // without the end of a sentence: cut at a word
        const words = spokenPart('wort '.repeat(200));
        assert.ok(words.length <= SPOKEN_MAX + 2 && words.endsWith('wort …'), words);
    });
});

describe('System status without Mio', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const { PLAIN, IOBI, plainTranslate, figureTranslate } = requireTs(
        '../src-admin/src/components/SystemHealth/plainTexts.ts',
        __filename,
    );
    const dir = path.join(__dirname, '..', 'src-admin', 'src', 'components', 'SystemHealth');
    const i18n = path.join(__dirname, '..', 'src-admin', 'src', 'i18n');
    // what may name Mio without him: the switches for him, and what is shown only with him
    const WITH_MIO = [
        'Show the cat Mio on the overview when all is well',
        'Mio walks across the screen now and then',
        'Nothing to chase. Mio plays with his ball of yarn.',
    ];

    it('has plain words for every text that names Mio', () => {
        const files = fs
            .readdirSync(dir, { recursive: true })
            .filter(file => /\.tsx?$/.test(file) && !file.endsWith('plainTexts.ts'));
        const named = new Set();
        for (const file of files) {
            const source = fs.readFileSync(path.join(dir, file), 'utf8');
            for (const match of source.matchAll(
                /\bt\(\s*(['"])((?:(?!\1)[^\\]|\\.)*?\bMio\b(?:(?!\1)[^\\]|\\.)*)\1/g,
            )) {
                named.add(match[2].replace(/\\(['"])/g, '$1'));
            }
        }
        assert.ok(named.size > 30, 'the texts are found');
        assert.deepEqual(
            [...named].filter(text => !PLAIN[text] && !WITH_MIO.includes(text)),
            [],
        );
        // the plain words name him nowhere, and keep the places of the values
        for (const [text, plain] of Object.entries(PLAIN)) {
            assert.doesNotMatch(plain, /Mio/, plain);
            assert.equal(plain.split('%s').length, text.split('%s').length, plain);
        }
    });

    it('has the plain words in every language', () => {
        for (const file of fs.readdirSync(i18n).filter(file => file.endsWith('.json'))) {
            const words = JSON.parse(fs.readFileSync(path.join(i18n, file), 'utf8'));
            assert.deepEqual(
                Object.values(PLAIN).filter(plain => !words[plain]),
                [],
                file,
            );
        }
    });

    it('translates the plain words instead of those with Mio', () => {
        const t = (key, ...args) => `<${args.reduce((text, arg) => text.replace('%s', arg), key)}>`;
        const plain = plainTranslate(t);
        assert.equal(plain('Mio fixed %s problems', '3'), '<3 problems fixed>');
        assert.equal(plain('Health'), '<Health>');
    });

    it('lets Iobix speak instead of Mio, in every language', () => {
        const english = JSON.parse(fs.readFileSync(path.join(i18n, 'en.json'), 'utf8'));
        const about = Object.keys(english).filter(key => /\bMio\b/.test(key));
        assert.ok(about.length > 30, 'the texts are found');
        for (const [text, own] of Object.entries(IOBI)) {
            assert.ok(english[text] && english[own], own);
            assert.equal(own.split('%s').length, text.split('%s').length, own);
        }
        for (const file of fs.readdirSync(i18n).filter(file => file.endsWith('.json'))) {
            const words = JSON.parse(fs.readFileSync(path.join(i18n, file), 'utf8'));
            const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), words[key] || key);
            const iobi = figureTranslate('iobi', t);
            for (const key of [...about, ...Object.keys(IOBI)]) {
                const said = iobi(key);
                assert.doesNotMatch(said, /Mio|Мио|Міо/, `${file}: ${said}`);
                assert.equal(said.split('%s').length, key.split('%s').length, `${file}: ${said}`);
            }
            for (const own of Object.values(IOBI)) {
                assert.ok(words[own], `${file}: ${own}`);
                assert.ok(file === 'en.json' || words[own] !== own, `${file} is not translated: ${own}`);
            }
        }
    });

    it('keeps the values in the texts of Iobix, also a device that is called Mio', () => {
        const t = (key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), key);
        const iobi = figureTranslate('iobi', t);
        assert.equal(iobi('Mio is waking %s', 'Mio $& 1'), 'Iobix is waking Mio $& 1');
        assert.equal(iobi('%s does not run', 'Mio'), 'Mio does not run');
        assert.equal(figureTranslate('mio', t), t);
        assert.equal(figureTranslate('none', t)('Mio fixed %s problems', '3'), '3 problems fixed');
    });
});

describe('Links of the findings', () => {
    const { resolveLink } = requireTs('../src-admin/src/helpers/resolveLink.ts', __filename);
    const { findingItem, usageLocationsById, openLink, hasExistingObjects, objectRoute } = requireTs(
        '../src-admin/src/components/SystemHealth/messages.ts',
        __filename,
    );
    const t = (text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text);
    const instance = (id, common, native = {}) => ({
        _id: `system.adapter.${id}`,
        type: 'instance',
        common: { name: id.split('.')[0], host: 'boat', enabled: true, ...common },
        native,
    });
    const instances = {
        'system.adapter.admin.0': instance('admin.0', {}, { port: 8081, secure: false, bind: '0.0.0.0' }),
        'system.adapter.web.0': instance('web.0', {}, { port: 8082, secure: false, bind: '0.0.0.0' }),
        'system.adapter.vis-2.0': instance('vis-2.0', {
            localLinks: { _default: '%web_protocol%://%ip%:%web_port%/vis-2/edit.html' },
        }),
    };
    const hosts = {
        'system.host.boat': { _id: 'system.host.boat', type: 'host', common: { name: 'boat' }, native: {} },
    };
    const socket = {
        getObjectViewSystem: async type => (type === 'instance' ? instances : hosts),
        getCurrentInstance: async () => 'admin.0',
    };
    before(() => {
        global.window = { location: { hostname: '192.168.1.129', protocol: 'http:', port: '8081' } };
    });
    after(() => {
        delete global.window;
    });

    it('resolves the placeholders for the instance that gave the link, as the intro page does', async () => {
        assert.equal(
            await resolveLink(
                socket,
                'vis-2.0',
                '%web_protocol%://%ip%:%web_port%/vis-2/edit.html?JaegerDesign&widget=w000400#21_Alarm',
            ),
            'http://192.168.1.129:8082/vis-2/edit.html?JaegerDesign&widget=w000400#21_Alarm',
        );
    });

    it('keeps a route of admin and a URL without placeholders', async () => {
        assert.equal(await resolveLink(socket, 'vis-2.0', '#tab-objects'), '#tab-objects');
        assert.equal(await resolveLink(socket, '', 'https://example.com/a%C3%A4'), 'https://example.com/a%C3%A4');
    });

    it('gives nothing for placeholders that cannot be resolved', async () => {
        assert.equal(await resolveLink(socket, '', '%web_protocol%://%ip%:%web_port%/x'), null);
        // an instance that does not exist has no host
        assert.equal(await resolveLink(socket, 'flow.0', '%web_protocol%://%ip%:%web_port%/x'), null);
    });

    it('keeps individual location links associated with the missing IDs and resolves each with its source', async () => {
        const first = {
            id: 'gone.0.one',
            where: ['main', 'view', 'w0001'],
            link: '%web_protocol%://%ip%:%web_port%/vis-2/edit.html?main&widget=w0001#view',
        };
        const second = {
            id: 'gone.0.one',
            where: ['main', 'view', 'Group', 'w0002'],
            link: '%web_protocol%://%ip%:%web_port%/vis-2/edit.html?main&widget=w0002#view',
        };
        const third = { id: 'gone.0.two', where: ['main', 'view', 'w0003'] };
        const usage = findingItem(
            {
                id: 'missingUsage/vis-2.0/main › view',
                check: 'missingUsage',
                lens: 'config',
                severity: 'warning',
                subject: 'main › view',
                value: 'vis-2.0',
                ids: ['gone.0.one', 'gone.0.two', 'gone.0.legacy'],
                usageLocations: [first, second, third, { ...third, id: 'gone.0.filtered' }],
                link: first.link,
            },
            {},
            t,
        );
        assert.deepEqual(usageLocationsById(usage), [
            { id: 'gone.0.one', locations: [first, second] },
            { id: 'gone.0.two', locations: [third] },
            { id: 'gone.0.legacy', locations: [] },
        ]);
        for (const [index, location] of [first, second].entries()) {
            assert.equal(
                await resolveLink(socket, usage.source, location.link),
                'http://192.168.1.129:8082/vis-2/edit.html?main&widget=w000' + (index + 1) + '#view',
            );
        }
        assert.equal(openLink('javascript:alert(1)'), false);
        assert.deepEqual(
            usageLocationsById({ ...usage, usageLocations: undefined }),
            usage.ids.map(id => ({ id, locations: [] })),
        );
    });

    it('renders incompatible object types and the exact source location in Health', function () {
        this.timeout(180000);
        const { createRequire } = require('node:module');
        const frontendRequire = createRequire(require('node:path').join(__dirname, '../src-admin/package.json'));
        const React = frontendRequire('react');
        const { renderToStaticMarkup } = frontendRequire('react-dom/server');
        const { default: UsageLocationList } = requireTs(
            '../src-admin/src/components/SystemHealth/UsageLocationList.tsx',
            __filename,
        );
        const item = findingItem(
            {
                id: 'wrongUsageType/javascript.0/script.js.Phone',
                check: 'wrongUsageType',
                lens: 'config',
                severity: 'warning',
                subject: 'Phone',
                value: 'javascript.0',
                ids: ['radar2.0.phone'],
                usageLocations: [
                    {
                        id: 'radar2.0.phone',
                        where: ['Phone', 'Line 2'],
                        link: '#script/2',
                        expectedTypes: ['state'],
                        actualType: 'channel',
                    },
                ],
            },
            {},
            t,
        );
        assert.equal(item.message, 'Phone uses objects of the wrong type');
        assert.equal(item.source, 'javascript.0');
        const html = renderToStaticMarkup(React.createElement(UsageLocationList, { item, t, onOpen: () => {} }));
        assert.match(html, /radar2\.0\.phone/);
        assert.match(html, /Line 2/);
        assert.match(html, /Expected object type: state; actual: channel/);
        assert.match(html, /aria-label="Open: radar2\.0\.phone/);
    });

    it('renders small findings directly with exact widget links and no expansion control', function () {
        this.timeout(180_000);
        const { createRequire } = require('node:module');
        const frontendRequire = createRequire(require('node:path').join(__dirname, '../src-admin/package.json'));
        const React = frontendRequire('react');
        const { renderToStaticMarkup } = frontendRequire('react-dom/server');
        const { default: UsageLocationList } = requireTs(
            '../src-admin/src/components/SystemHealth/UsageLocationList.tsx',
            __filename,
        );
        const item = {
            subject: 'main › view',
            source: 'vis-2.0',
            ids: ['gone.0.one', 'gone.0.two', 'gone.0.sameWidget', 'gone.0.noDetails'],
            usageLocations: [
                { id: 'gone.0.one', where: ['main', 'view', 'Widget w0001 (tplJquiSlider)'], link: '#widget1' },
                {
                    id: 'gone.0.one',
                    where: ['main', 'view', 'Group g0001', 'Widget w0002 "Light (kitchen)"'],
                    link: '#widget2',
                },
                { id: 'gone.0.two', where: ['Script', 'Line 3'] },
                { id: 'gone.0.sameWidget', where: ['main', 'view', 'Widget w0001 (tplJquiSlider)'], link: '#widget1' },
            ],
        };
        const html = renderToStaticMarkup(React.createElement(UsageLocationList, { item, t, onOpen: () => {} }));
        assert.match(html, /gone\.0\.one/);
        assert.match(html, /gone\.0\.two/);
        assert.match(html, /gone\.0\.noDetails/);
        assert.match(html, />Widget w0001</);
        assert.doesNotMatch(html, /tplJquiSlider/);
        assert.match(html, />Group g0001 › Widget w0002 &quot;Light \(kitchen\)&quot;</);
        assert.match(html, />Script › Line 3</);
        assert.match(html, /aria-label="Open: main › view › Group g0001 › Widget w0002 &quot;Light \(kitchen\)&quot;"/);
        // Widget first, followed by every missing target, with only one opening icon per widget.
        assert.match(
            html,
            />Widget w0001<[^]*?>gone\.0\.one<[^]*?>gone\.0\.sameWidget<[^]*?>Group g0001 › Widget w0002/,
        );
        assert.match(html, />Script › Line 3<[^]*?>gone\.0\.two</);
        assert.equal((html.match(/>Widget w0001</g) || []).length, 1);
        const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) || [];
        assert.equal(buttons.length, 2);
        for (const button of buttons) {
            assert.doesNotMatch(button.slice(button.indexOf('>') + 1), /Widget w000[12]/);
            assert.match(button, /<svg/);
        }
        assert.doesNotMatch(html, /aria-expanded|MuiCollapse/);

        const previous = renderToStaticMarkup(
            React.createElement(UsageLocationList, {
                item: { subject: 'old', ids: ['gone.0.legacy'] },
                t,
                onOpen: () => {},
            }),
        );
        assert.match(previous, /gone\.0\.legacy/);
        assert.doesNotMatch(previous, /<button |aria-expanded/);
    });

    it('limits the initial preview to five widgets or IDs and preserves all copyable IDs', function () {
        this.timeout(15000);
        const { createRequire } = require('node:module');
        const frontendRequire = createRequire(require('node:path').join(__dirname, '../src-admin/package.json'));
        const React = frontendRequire('react');
        const { renderToStaticMarkup } = frontendRequire('react-dom/server');
        const { default: UsageLocationList } = requireTs(
            '../src-admin/src/components/SystemHealth/UsageLocationList.tsx',
            __filename,
        );
        const ids = Array.from({ length: 8 }, (_, index) => `gone.0.${index + 1}`);
        const render = item =>
            renderToStaticMarkup(React.createElement(UsageLocationList, { item, t, onOpen: () => {} }));
        for (const source of ['vis-2.0', 'javascript.0']) {
            const item = {
                source,
                subject: 'main › view',
                ids,
                usageLocations: ids.slice(0, 7).map((id, index) => ({
                    id,
                    where: ['main', 'view', `Widget w000${index + 1}`],
                    link: `#widget${index + 1}`,
                })),
            };
            const html = render(item);
            for (const id of ids.slice(0, 5)) {
                assert.ok(html.includes(id));
            }
            for (const id of ids.slice(5)) {
                assert.ok(!html.includes(id));
            }
            assert.match(html, /aria-expanded="false"/);
            assert.match(html, /Show all/);
            assert.doesNotMatch(html, /Widget w0006/);
            // Previewing does not modify the finding or truncate the IDs copied by HealthPage.
            assert.deepEqual(item.ids, ids);
        }
        const exactlyFive = render({ subject: 'old', ids: ids.slice(0, 5) });
        assert.doesNotMatch(exactlyFive, /Show all|aria-expanded/);
        const legacy = render({ source: 'vis-2.0', subject: 'old', ids });
        assert.match(legacy, /gone\.0\.5/);
        assert.doesNotMatch(legacy, /gone\.0\.6/);
        assert.match(legacy, /Show all/);
    });

    it('also limits multiple targets of one widget and multiple locations of one script ID', function () {
        this.timeout(15000);
        const { createRequire } = require('node:module');
        const frontendRequire = createRequire(require('node:path').join(__dirname, '../src-admin/package.json'));
        const React = frontendRequire('react');
        const { renderToStaticMarkup } = frontendRequire('react-dom/server');
        const { default: UsageLocationList } = requireTs(
            '../src-admin/src/components/SystemHealth/UsageLocationList.tsx',
            __filename,
        );
        const render = item =>
            renderToStaticMarkup(React.createElement(UsageLocationList, { item, t, onOpen: () => {} }));
        const ids = Array.from({ length: 7 }, (_, index) => `gone.0.${index + 1}`);
        const vis = render({
            subject: 'main › view',
            source: 'vis-2.0',
            ids,
            usageLocations: ids.map(id => ({ id, where: ['main', 'view', 'Widget w0001'], link: '#widget1' })),
        });
        assert.match(vis, /gone\.0\.5/);
        assert.doesNotMatch(vis, /gone\.0\.6/);
        assert.match(vis, /Show all/);
        const script = render({
            subject: 'script.js.Test',
            source: 'javascript.0',
            ids: [ids[0]],
            usageLocations: ids.map((_, index) => ({
                id: ids[0],
                where: [`Line ${index + 1}`],
                link: `#line${index + 1}`,
            })),
        });
        assert.match(script, /Line 5/);
        assert.doesNotMatch(script, /Line 6/);
        assert.match(script, /Show all/);
    });

    it('links the IDs of a finding to the object browser, but not those of missing objects (#3842)', () => {
        assert.equal(
            objectRoute('shelly.0.SHEM#98CDAC1F4F40#1.Emeter0.Total'),
            '#tab-objects/select/shelly.0.SHEM%2398CDAC1F4F40%231.Emeter0.Total',
        );
        for (const check of [
            'customMissingInstance',
            'invalidIds',
            'namespaceNoAdapter',
            'orphanObjects',
            'stateWithChildren',
            'unconfirmed',
            'unreachable',
            'unusedState',
        ]) {
            assert.equal(hasExistingObjects(check), true, check);
        }
        for (const check of [
            'aliasMissingTarget',
            'enumMissingMember',
            'missingParents',
            'missingUsage',
            'sceneMissingMember',
            'stateNoObject',
            'iot:licenseExpires',
            'checkOfTheFuture',
        ]) {
            assert.equal(hasExistingObjects(check), false, check);
        }
    });

    it('knows the instance whose link it is', () => {
        const usage = findingItem(
            {
                id: 'missingUsage/vis-2.0/main › view',
                check: 'missingUsage',
                lens: 'config',
                severity: 'warning',
                subject: 'main › view',
                value: 'vis-2.0',
                ids: ['hue.0.lamp'],
                link: '%web_protocol%://%ip%:%web_port%/vis-2/edit.html?main',
            },
            {},
            t,
        );
        assert.equal(usage.source, 'vis-2.0');
        const own = findingItem(
            {
                id: 'iot.0/license',
                check: 'iot:license',
                lens: 'config',
                severity: 'warning',
                subject: 'iot.0',
                instance: 'iot.0',
                message: 'The license expires',
                link: '#tab-instances/config/system.adapter.iot.0',
            },
            {},
            t,
        );
        assert.equal(own.source, 'iot.0');
    });
});
