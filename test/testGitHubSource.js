const assert = require('node:assert');

// Utils.ts of the frontend has no runtime imports, so Node can load it directly by stripping the types
describe('Test GitHub sources of an adapter (#3774)', function () {
    let parseGitHubSource;
    let getOfficialGitHubRepo;

    before(async function () {
        if (!process.features.typescript) {
            this.skip();
        }
        ({ parseGitHubSource, getOfficialGitHubRepo } = await import('../src-admin/src/components/Adapters/Utils.ts'));
    });

    it('should recognize GitHub URLs', function () {
        assert.strictEqual(parseGitHubSource('https://github.com/ioBroker/ioBroker.admin'), 'iobroker/iobroker.admin');
        assert.strictEqual(
            parseGitHubSource('https://github.com/SomeOne/ioBroker.admin/tree/fix-branch'),
            'someone/iobroker.admin',
        );
        assert.strictEqual(
            parseGitHubSource('https://github.com/someone/ioBroker.admin/tarball/main'),
            'someone/iobroker.admin',
        );
        assert.strictEqual(parseGitHubSource('github.com/someone/ioBroker.admin'), 'someone/iobroker.admin');
        assert.strictEqual(
            parseGitHubSource('git+https://github.com/someone/ioBroker.admin.git'),
            'someone/iobroker.admin',
        );
        assert.strictEqual(parseGitHubSource('someone/ioBroker.admin'), 'someone/iobroker.admin');
    });

    it('should not recognize npm names, versions and files as GitHub sources', function () {
        assert.strictEqual(parseGitHubSource(''), null);
        assert.strictEqual(parseGitHubSource('admin'), null);
        assert.strictEqual(parseGitHubSource('iobroker.admin'), null);
        assert.strictEqual(parseGitHubSource('iobroker.admin@1.2.3'), null);
        assert.strictEqual(parseGitHubSource('iobroker.admin@next'), null);
        assert.strictEqual(parseGitHubSource('/opt/iobroker/ioBroker.admin-1.2.3.tgz'), null);
        assert.strictEqual(parseGitHubSource('https://example.com/ioBroker.admin-1.2.3.tgz'), null);
    });

    it('should read the official repository from meta, readme or extIcon', function () {
        assert.strictEqual(
            getOfficialGitHubRepo({
                meta: 'https://raw.githubusercontent.com/ioBroker/ioBroker.admin/master/io-package.json',
            }),
            'iobroker/iobroker.admin',
        );
        assert.strictEqual(
            getOfficialGitHubRepo({ readme: 'https://github.com/ioBroker/ioBroker.admin/blob/master/README.md' }),
            'iobroker/iobroker.admin',
        );
        assert.strictEqual(
            getOfficialGitHubRepo({
                extIcon: 'https://raw.githubusercontent.com/ioBroker/ioBroker.admin/master/admin/admin.svg',
            }),
            'iobroker/iobroker.admin',
        );
    });

    it('should return null if the official repository is unknown', function () {
        assert.strictEqual(getOfficialGitHubRepo(undefined), null);
        assert.strictEqual(getOfficialGitHubRepo({}), null);
        assert.strictEqual(getOfficialGitHubRepo({ extIcon: 'https://example.com/x.png' }), null);
    });
});
