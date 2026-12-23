const assert = require('node:assert/strict');
const { gzipSync } = require('node:zlib');
const { require: requireTs } = require('tsx/cjs/api');
const {
    inspectAdapterArchive,
    inspectFileInstallHosts,
    inspectFileInstallHost,
    preferredFileInstallHost,
    sameFileInstallStatus,
    fileInstallOperation,
} = requireTs('../src-admin/src/components/Adapters/fileInstallPreview.ts', __filename);

function entry(path, contents, type = '0') {
    const body = Buffer.from(typeof contents === 'string' ? contents : JSON.stringify(contents));
    const h = Buffer.alloc(512);
    h.write(path, 0, 'utf8');
    h.write('0000644\0', 100);
    h.write('0000000\0', 108);
    h.write('0000000\0', 116);
    h.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
    h.fill(32, 148, 156);
    h.write(type, 156);
    h.write('ustar\0', 257);
    h.write('00', 263);
    h.write(
        `${h
            .reduce((a, b) => a + b, 0)
            .toString(8)
            .padStart(6, '0')}\0 `,
        148,
    );
    return Buffer.concat([h, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
}
const pkg = (name = 'iobroker.example', version = '2.0.0') => entry('package/package.json', { name, version });
const io = (name = 'example', version = '2.0.0') => entry('package/io-package.json', { common: { name, version } });
const tarball = (...entries) => new Blob([gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]))]);

const host = (id, status, version, alive = true) => ({ id: `system.host.${id}`, name: id, status, version, alive });
function reader(overrides = {}) {
    const hosts = ['a', 'b', 'c', 'd', 'e'].map(name => ({ _id: `system.host.${name}`, common: { name } }));
    const asked = [];
    return {
        asked,
        socket: {
            getCompactHosts: async () => hosts,
            getState: async id => ({ val: id !== 'system.host.c.alive' }),
            getCompactInstalled: async (id, update) => {
                assert.equal(update, true);
                asked.push(id);
                if (id.endsWith('.d')) throw new Error('timeout');
                if (id.endsWith('.e')) return { error: 'permissionError' };
                return id.endsWith('.a') ? { example: { version: '1.0.0' } } : {};
            },
            ...overrides,
        },
    };
}

describe('TGZ installation preview', () => {
    it('inspects actual manifests independently of the supplied filename and supports prereleases', async () => {
        const blob = tarball(
            entry('package/build/main.js', 'test'),
            io('example', '2.0.0-rc.2'),
            pkg('ioBroker.example', '2.0.0-rc.2'),
        );
        const file = new File([blob], 'renamed.tgz');
        assert.deepEqual(await inspectAdapterArchive(file), { name: 'example', version: '2.0.0-rc.2' });
    });

    it('rejects missing, inconsistent, repeated or ambiguous manifests and links', async () => {
        for (const archive of [
            tarball(pkg()),
            tarball(pkg(), io('other')),
            tarball(pkg(), io('example', '1.0.0')),
            tarball(pkg(), io(), pkg()),
            tarball(pkg(), io(), entry('package/./package.json', '{}')),
            tarball(pkg(), io(), entry('package//package.json', '{}')),
            tarball(pkg(), io(), entry('package/sub/../io-package.json', '{}')),
            tarball(pkg(), io(), entry('package/Package.json', '{}')),
            tarball(pkg(), io(), entry('package/package.json.', '{}')),
            tarball(pkg(), io(), entry('package/other', '', '2')),
            tarball(pkg('not-an-adapter'), io()),
        ]) {
            await assert.rejects(inspectAdapterArchive(archive));
        }
    });

    it('rejects invalid compression, malformed checksum, truncated tar and oversized manifests', async () => {
        await assert.rejects(inspectAdapterArchive(new Blob(['not gzip'])));
        const invalidHeader = pkg();
        invalidHeader[0] = 88;
        await assert.rejects(inspectAdapterArchive(tarball(invalidHeader, io())));
        await assert.rejects(inspectAdapterArchive(new Blob([gzipSync(Buffer.concat([pkg(), io()]))])));
        await assert.rejects(
            inspectAdapterArchive(tarball(pkg(), entry('package/io-package.json', 'x'.repeat(1024 * 1024 + 1)))),
        );
    });

    it('rejects an archive inspection aborted before completion', async () => {
        const controller = new AbortController();
        const pending = inspectAdapterArchive(tarball(pkg(), io()), controller.signal);
        controller.abort();
        await assert.rejects(pending);
    });

    it('distinguishes actual per-host installations from absent, offline, timeout and permission errors', async () => {
        const { socket, asked } = reader();
        const hosts = await inspectFileInstallHosts(socket, 'example');
        assert.deepEqual(
            hosts.map(({ id, status, version, alive }) => [id, status, version, alive]),
            [
                ['system.host.a', 'installed', '1.0.0', true],
                ['system.host.b', 'absent', undefined, true],
                ['system.host.c', 'offline', undefined, false],
                ['system.host.d', 'unknown', undefined, true],
                ['system.host.e', 'unknown', undefined, true],
            ],
        );
        assert(!asked.includes('system.host.c'));
    });

    it('bounds hanging socket calls; does not report unknown hosts as absent', async () => {
        const { socket } = reader({ getCompactInstalled: () => new Promise(() => {}) });
        const result = await inspectFileInstallHost(socket, host('a', 'installed', '1.0.0'), 'example', undefined, 10);
        assert.equal(result.status, 'unknown');
    });

    it('discards late host results after the file selection is aborted', async () => {
        const controller = new AbortController();
        let settle;
        let asked;
        const started = new Promise(resolve => {
            asked = resolve;
        });
        const { socket } = reader({
            getCompactHosts: async () => [{ _id: 'system.host.a', common: { name: 'a' } }],
            getCompactInstalled: () => {
                asked();
                return new Promise(resolve => {
                    settle = resolve;
                });
            },
        });
        const pending = inspectFileInstallHosts(socket, 'example', controller.signal);
        await started;
        controller.abort();
        settle({ example: { version: '1.0.0' } });
        await assert.rejects(pending);
    });

    it('only preselects a unique known installation and never overrides a manual selection', () => {
        const a = host('a', 'installed', '1.0.0');
        const b = host('b', 'absent');
        assert.equal(preferredFileInstallHost([a, b], b.id, false), a.id);
        assert.equal(preferredFileInstallHost([a, b], b.id, true), b.id);
        assert.equal(preferredFileInstallHost([a, { ...b, status: 'installed', version: '2.0.0' }], b.id, false), b.id);
        assert.equal(preferredFileInstallHost([b], b.id, false), b.id);
        assert.equal(preferredFileInstallHost([a, { ...b, status: 'offline', alive: false }], b.id, false), a.id);
    });

    it('classifies reinstall, update, downgrade and new installation correctly, including prerelease SemVer', () => {
        const a = host('a', 'installed', '2.0.0');
        assert.equal(fileInstallOperation(a, '2.0.0'), 'reinstall');
        assert.equal(fileInstallOperation(a, '2.0.1'), 'update');
        assert.equal(fileInstallOperation(a, '2.0.0-rc.1'), 'downgrade');
        assert.equal(fileInstallOperation(host('b', 'absent'), '2.0.0'), 'install');
        assert.equal(fileInstallOperation(host('b', 'unknown'), '2.0.0'), 'unknown');
    });

    it('requires renewed review if the original target changes availability or installation version', () => {
        const a = host('a', 'installed', '1.0.0');
        assert(sameFileInstallStatus(a, { ...a }));
        assert(!sameFileInstallStatus(a, { ...a, version: '2.0.0' }));
        assert(!sameFileInstallStatus(a, host('a', 'absent')));
        assert(!sameFileInstallStatus(a, host('a', 'unknown')));
        assert(!sameFileInstallStatus(a, host('a', 'offline', undefined, false)));
        assert(!sameFileInstallStatus(a, host('b', 'installed', '1.0.0')));
    });
});
