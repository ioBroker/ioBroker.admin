const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { readAdapterFindings, collectAdapterHealth, MAX_ADAPTER_FINDINGS } = requireTs(
    '../src/lib/health/adapters.ts',
    __filename,
);
const { runAudit } = requireTs('../src/lib/health/audit.ts', __filename);
const { activeFindings, buildReport, notificationText, readSettings } = requireTs(
    '../src/lib/health/report.ts',
    __filename,
);
const { fakeAdapter } = require('./fixtures/fakeAdapter');

const license = {
    check: 'licenseExpires',
    severity: 'warning',
    lens: 'config',
    title: { en: 'Licenses that expire soon', de: 'Lizenzen, die bald ablaufen' },
    message: { en: 'The Pro license expires on 2027-01-03', de: 'Die Pro-Lizenz läuft am 03.01.2027 ab' },
    link: 'https://iobroker.pro/accountLicenses',
};

describe('Findings that adapters report about themselves', () => {
    it('takes what is a finding and leaves out the rest', () => {
        const findings = readAdapterFindings('iot.0', 'adapter/iot/iot.png', [
            license,
            // no title, a check that is not a name, nothing at all
            { check: 'x', severity: 'error', message: 'text' },
            { check: 'two words', severity: 'error', title: 't', message: 'm' },
            null,
            // the defaults: the area config, an unknown severity is a warning, the instance as subject, its settings
            { check: 'tokenRejected', severity: 'fatal', lens: 'nowhere', title: 'Token', message: 'Rejected' },
            // a link that is no route and no web page is not taken
            { check: 'bad', severity: 'info', title: 'T', message: 'M', link: 'javascript:alert(1)' },
            // the same finding twice
            license,
        ]);
        assert.deepEqual(
            findings.map(f => [f.id, f.check, f.lens, f.severity, f.subject, f.link]),
            [
                [
                    'adapter:iot.0/licenseExpires/iot.0',
                    'iot:licenseExpires',
                    'config',
                    'warning',
                    'iot.0',
                    'https://iobroker.pro/accountLicenses',
                ],
                [
                    'adapter:iot.0/tokenRejected/iot.0',
                    'iot:tokenRejected',
                    'config',
                    'warning',
                    'iot.0',
                    '#tab-instances/config/system.adapter.iot.0',
                ],
                ['adapter:iot.0/bad/iot.0', 'iot:bad', 'config', 'info', 'iot.0', '#tab-instances/config/system.adapter.iot.0'],
            ],
        );
        assert.deepEqual(findings[0].title, license.title);
        assert.equal(findings[0].instance, 'iot.0');
        assert.equal(findings[0].icon, 'adapter/iot/iot.png');
    });

    it('takes at most a few findings of one instance and cuts long texts', () => {
        const many = Array.from({ length: 50 }, (_, i) => ({
            check: 'scriptError',
            severity: 'error',
            subject: `script.js.s${i}`,
            title: 'Scripts with errors',
            message: 'x'.repeat(2000),
        }));
        const findings = readAdapterFindings('javascript.0', undefined, { findings: many });
        assert.equal(findings.length, MAX_ADAPTER_FINDINGS);
        assert.equal(findings[0].subject, 'script.js.s0');
        assert.equal(findings[0].message.length, 500);
        assert.deepEqual(readAdapterFindings('javascript.0', undefined, 'nonsense'), []);
    });

    it('asks the enabled instances that run and support it', async () => {
        const instance = (id, common = {}) => ({
            _id: `system.adapter.${id}`,
            type: 'instance',
            common: {
                name: id.replace(/\.\d+$/, ''),
                enabled: true,
                icon: 'icon.png',
                supportedMessages: { health: true },
                ...common,
            },
        });
        const objects = {
            'system.adapter.iot.0': instance('iot.0'),
            'system.adapter.iot.1': instance('iot.1'),
            'system.adapter.iot.2': instance('iot.2', { enabled: false }),
            'system.adapter.javascript.0': instance('javascript.0'),
            'system.adapter.hue.0': instance('hue.0', { supportedMessages: {} }),
            'system.adapter.vis-2.0': instance('vis-2.0'),
        };
        const states = {
            'system.adapter.iot.0.alive': { val: true },
            'system.adapter.iot.1.alive': { val: false },
            'system.adapter.javascript.0.alive': { val: true },
            'system.adapter.hue.0.alive': { val: true },
            'system.adapter.vis-2.0.alive': { val: true },
        };
        const adapter = fakeAdapter(objects, states);
        adapter.instanceAnswers['iot.0'] = (command, message) =>
            command === 'getHealth' && message.lang === 'de' ? [license] : null;
        adapter.instanceAnswers['javascript.0'] = { error: 'Not ready' };
        adapter.instanceAnswers['vis-2.0'] = { findings: [] };

        let result = await collectAdapterHealth(adapter, 'de', []);
        assert.deepEqual(
            adapter.sent.map(([instance, command]) => `${instance} ${command}`),
            ['iot.0 getHealth', 'javascript.0 getHealth', 'vis-2.0 getHealth'],
        );
        assert.deepEqual(
            result.sources.map(source => [source.instance, source.count, !!source.notRunning, source.error]),
            [
                ['iot.0', 1, false, undefined],
                ['iot.1', 0, true, undefined],
                ['javascript.0', 0, false, 'Not ready'],
                ['vis-2.0', 0, false, undefined],
            ],
        );
        assert.equal(result.sources[0].icon, 'adapter/iot/icon.png');
        assert.deepEqual(
            result.findings.map(f => f.id),
            ['adapter:iot.0/licenseExpires/iot.0'],
        );

        // an adapter whose findings are switched off is not asked
        adapter.sent.length = 0;
        result = await collectAdapterHealth(adapter, 'de', ['adapter:iot']);
        assert.deepEqual(
            adapter.sent.map(([instance]) => instance),
            ['javascript.0', 'vis-2.0'],
        );
        // but listed, so that it can be switched on again
        assert.deepEqual(
            result.sources.filter(source => source.skipped).map(source => source.instance),
            ['iot.0', 'iot.1'],
        );
    });

    it('counts them in the score and tells them in the notification', async () => {
        const audit = await runAudit(
            {
                getObjects: async () => ({}),
                getStates: async () => ({}),
                getUsages: async () => ({ sources: {} }),
                getAdapterHealth: async () => ({
                    findings: readAdapterFindings('iot.0', undefined, [{ ...license, severity: 'error' }]),
                    sources: [{ instance: 'iot.0', adapter: 'iot', count: 1 }],
                }),
            },
            [],
            () => 1000,
        );
        assert.equal(audit.adapters[0].instance, 'iot.0');
        const live = { issues: [], incomplete: false, pending: false, startingUntil: 0 };
        const report = buildReport(live, audit, readSettings({}), new Set());
        // without objects there is no backup either
        assert.deepEqual(
            audit.findings.map(f => f.check),
            ['noBackup', 'iot:licenseExpires'],
        );
        assert.ok(report.score < 80);
        assert.ok(report.gains['iot:licenseExpires'] > 0);
        // the texts stay in the report: after a restart of admin, only the report is left
        const summary = report.findings.find(f => f.check === 'iot:licenseExpires');
        assert.deepEqual(summary.title, license.title);
        assert.equal(summary.instance, 'iot.0');
        assert.equal(report.findings.find(f => f.check === 'noBackup').title, undefined);

        const text = notificationText(
            [{ id: 'x', check: 'iot:licenseExpires', subject: 'iot.0', title: license.title }],
            {},
            'de',
            t => t,
        );
        assert.equal(text, 'Lizenzen, die bald ablaufen: iot.0');

        // switched off after the deep check
        const adapterFindings = audit.findings.filter(f => f.instance);
        assert.equal(activeFindings(adapterFindings, readSettings({ checksOff: ['adapter:iot'] }), false).length, 0);
        assert.equal(activeFindings(adapterFindings, readSettings({ checksOff: ['adapter:io'] }), false).length, 1);
    });
});
