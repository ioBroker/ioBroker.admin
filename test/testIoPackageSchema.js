const assert = require('node:assert/strict');
const { Ajv } = require('ajv');
const { require: requireTs } = require('tsx/cjs/api');
const { checkIoPackages, issuesUrl } = requireTs('../src/lib/health/ioPackageSchema.ts', __filename);

/** A small part of the schema of js-controller: `common` allows only known keys */
const SCHEMA = {
    type: 'object',
    required: ['common'],
    properties: {
        common: {
            type: 'object',
            required: ['name'],
            additionalProperties: false,
            properties: {
                name: { type: 'string' },
                version: { type: 'string' },
                usedResources: { type: 'boolean' },
            },
        },
        native: { type: 'object' },
    },
};

const validate = new Ajv({ strict: false, allErrors: true }).compile(SCHEMA);

const pack = (name, common, version = '1.0.0') => ({
    name,
    version,
    ioPackage: { common: { name, version, ...common }, native: {} },
    bugsUrl: `https://github.com/ioBroker/ioBroker.${name}/issues`,
});

describe('System health: io-package.json against the schema', () => {
    it('reports nothing for a valid io-package.json', () => {
        assert.deepEqual(checkIoPackages(validate, [pack('hue', { usedResources: true })]), []);
    });

    it('reports a key that the schema does not allow, with its path', () => {
        const findings = checkIoPackages(validate, [pack('hue', {}), pack('old', { oldKey: 1 }, '0.1.2')]);
        assert.equal(findings.length, 1);
        const [finding] = findings;
        assert.equal(finding.check, 'ioPackageSchema');
        assert.equal(finding.lens, 'config');
        assert.equal(finding.severity, 'info');
        assert.equal(finding.subject, 'old');
        assert.equal(finding.value, '1');
        assert.deepEqual(finding.ids, ['/common : must NOT have additional properties "oldKey"']);
        assert.equal(finding.link, 'https://github.com/ioBroker/ioBroker.old/issues');
        assert.equal(finding.fix, undefined);
    });

    it('reports again after an update: the version is in the ID', () => {
        const [before] = checkIoPackages(validate, [pack('old', { oldKey: 1 }, '0.1.2')]);
        const [after] = checkIoPackages(validate, [pack('old', { oldKey: 1 }, '0.1.3')]);
        assert.equal(before.id, 'ioPackageSchema/old/0.1.2');
        assert.equal(after.id, 'ioPackageSchema/old/0.1.3');
    });

    it('lists every fault and names the root as /', () => {
        const [finding] = checkIoPackages(validate, [
            { name: 'broken', version: '1.0.0', ioPackage: { native: {} } },
        ]);
        assert.deepEqual(finding.ids, ["/ : must have required property 'common'"]);
        assert.equal(finding.link, undefined);
    });

    it('reports nothing without a schema', () => {
        assert.deepEqual(checkIoPackages(null, [pack('old', { oldKey: 1 })]), []);
    });

    it('finds the issues of the adapter', () => {
        assert.equal(
            issuesUrl({ bugs: { url: 'https://github.com/me/ioBroker.x/issues' } }, {}),
            'https://github.com/me/ioBroker.x/issues',
        );
        assert.equal(
            issuesUrl({ repository: { url: 'git+https://github.com/me/ioBroker.y.git' } }, {}),
            'https://github.com/me/ioBroker.y/issues',
        );
        assert.equal(
            issuesUrl(null, { common: { readme: 'https://github.com/me/ioBroker.z/blob/main/README.md' } }),
            'https://github.com/me/ioBroker.z/issues',
        );
        assert.equal(issuesUrl(null, { common: {} }), undefined);
    });
});
