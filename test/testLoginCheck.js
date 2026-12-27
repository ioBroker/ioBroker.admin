const assert = require('node:assert/strict');
const net = require('node:net');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { require: requireTs } = require('tsx/cjs/api');
const { default: Web } = requireTs('../src/lib/web.ts', __filename);
const { compareNumber } = requireTs('../src/lib/compareNumber.ts', __filename);
const { compareNumber: compareNumberGui } = requireTs('../src-admin/src/helpers/compareNumber.ts', __filename);

const SECRET = 'content-only-for-users';

/** Send the address as it is: fetch and the browsers clean it before */
function raw(port, target, method = 'GET', headers = '') {
    return new Promise((resolve, reject) => {
        const socket = net.connect(port, '127.0.0.1', () =>
            socket.write(
                `${method} ${target} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n${headers}\r\n`,
            ),
        );
        let data = '';
        socket.on('data', chunk => (data += chunk.toString()));
        socket.on('end', () => resolve({ status: parseInt(data.split(' ')[1], 10), body: data }));
        socket.on('error', reject);
    });
}

/** Files that the handlers of `/files/` and `/adapter/` have asked for */
const read = [];

/** Start the web server of admin on a free port, with a folder of log files */
async function start(auth) {
    let folder;
    let port;
    let server;
    {
        folder = mkdtempSync(join(tmpdir(), 'iob-login-'));
        mkdirSync(join(folder, 'log'));
        mkdirSync(join(folder, 'log2'));
        writeFileSync(join(folder, 'log', 'iobroker.log'), SECRET);
        writeFileSync(join(folder, 'log2', 'other.log'), SECRET);

        port = await new Promise(resolve => {
            const probe = net.createServer().listen(0, '127.0.0.1', () => {
                const free = probe.address().port;
                probe.close(() => resolve(free));
            });
        });

        const noop = () => {};
        const adapter = {
            name: 'admin',
            namespace: 'admin.0',
            host: 'test',
            version: '0.0.0',
            common: {},
            config: { doNotCheckPublicIP: true },
            log: { silly: noop, debug: noop, info: noop, warn: noop, error: noop, level: 'info' },
            systemConfig: {
                log: { transport: { file1: { type: 'file', filename: join(folder, 'log', 'iobroker') } } },
            },
            on: noop,
            setState: async () => {},
            setTimeout: (...args) => setTimeout(...args),
            clearTimeout: id => clearTimeout(id),
            setInterval: (...args) => setInterval(...args),
            clearInterval: id => clearInterval(id),
            getPort: (wanted, _bind, cb) => cb(wanted),
            getSession: (_id, cb) => cb(null),
            setSession: (_id, _ttl, _data, cb) => cb?.(),
            destroySession: (_id, cb) => cb?.(),
            getForeignObject: (_id, cb) => cb(null, null),
            getForeignObjectAsync: async () => null,
            getForeignStateAsync: async () => null,
            getObjectViewAsync: async () => ({ rows: [] }),
            subscribeForeignObjects: noop,
            subscribeForeignObjectsAsync: async () => {},
            subscribeForeignStates: noop,
            fileExists: async () => true,
            readFileAsync: async (id, file) => {
                read.push(`${id}/${file}`);
                return { mimeType: 'text/plain', file: Buffer.from(SECRET) };
            },
            readFile: (id, file, _options, cb) => {
                read.push(`${id}/${file}`);
                cb(null, Buffer.from(SECRET), 'text/plain');
            },
        };
        server = await new Promise(resolve => {
            const web = new Web(
                { port, bind: '127.0.0.1', auth, secure: false, disableMcp: true, ttl: 3600, defaultUser: 'admin' },
                adapter,
                () => resolve(web),
                { systemLanguage: 'en', systemConfig: { common: {}, native: {} } },
            );
        });
    }
    return {
        port,
        stop: () => {
            server.close();
            rmSync(folder, { recursive: true, force: true });
        },
    };
}

describe('Login check of the web server', function () {
    this.timeout(30_000);
    let port;
    let stop;

    before(async () => ({ port, stop } = await start(true)));
    after(() => stop?.());

    beforeEach(() => read.splice(0));

    for (const target of [
        '/files/0_userdata.0/secret.json',
        '/files/0_userdata.0/secret.json#.ico',
        '/files/0_userdata.0/secret.json%3F.ico',
        '/files/0_userdata.0/secret.json%3Fmanifest.json',
        '/files/0_userdata.0/x.ico',
        '/files/0_userdata.0/manifest.json',
        '/adapter/hue/secret.json#.ico',
        '/adapter/hue/secret.json%3F.ico',
        '/log/file1/iobroker.log',
        '/log/file1/iobroker.log#x.ico',
        '/log/file1/x.ico?/../iobroker.log',
        '/log/file1/iobroker.log%3F.ico',
        '/login/../files/0_userdata.0/secret.json',
        '/assets/../files/0_userdata.0/secret.json',
        'http://127.0.0.1/files/0_userdata.0/secret.json?/x.ico',
    ]) {
        it(`does not answer ${target} without a login`, async () => {
            const { status, body } = await raw(port, target);
            assert.ok(status === 302 || status === 400 || status === 404, `status ${status}`);
            assert.ok(!body.includes(SECRET));
            assert.deepEqual(read, []);
        });
    }

    for (const target of ['/upload-adapter', '/upload-adapter#.ico', '/upload-adapter?x.ico']) {
        it(`takes no upload at ${target} without a login`, async () => {
            const { status } = await raw(port, target, 'POST', 'Content-Length: 0\r\n');
            assert.ok(status === 302 || status === 400, `status ${status}`);
            // the handler of the upload answers 400 with this text
            const { body } = await raw(port, target, 'POST', 'Content-Length: 0\r\n');
            assert.ok(!body.includes('No files were uploaded'));
        });
    }

    it('shows the login page and what belongs to it', async () => {
        for (const target of ['/favicon.ico', '/auth', '/version']) {
            assert.equal((await raw(port, target)).status, 200, target);
        }
    });
});

describe('Addresses of files', function () {
    this.timeout(30_000);
    let port;
    let stop;

    before(async () => ({ port, stop } = await start(false)));
    after(() => stop?.());
    beforeEach(() => read.splice(0));

    it('takes the query for no part of the path', async () => {
        await raw(port, '/files/0_userdata.0/a.txt?0&x=/../b.txt');
        await raw(port, '/files/0_userdata.0/a%3Fb.txt');
        await raw(port, '/adapter/hue/index.html?0');
        await raw(port, '/adapter/hue/?0');
        assert.deepEqual(read, [
            '0_userdata.0/a.txt',
            '0_userdata.0/a?b.txt',
            'hue.admin/index.html',
            'hue.admin/index.html',
        ]);
    });

    it('delivers a log file, but no file of another folder', async () => {
        assert.ok((await raw(port, '/log/file1/iobroker.log')).body.includes(SECRET));
        for (const target of [
            '/log/file1/x.ico?/../iobroker.log',
            '/log/file1/..%2Flog2/other.log',
            '/log/file1/../log2/other.log',
        ]) {
            const { status, body } = await raw(port, target);
            assert.equal(status, 404, target);
            assert.ok(!body.includes(SECRET), target);
        }
    });
});

describe('Condition of the news', () => {
    for (const [name, compare] of Object.entries({ backend: compareNumber, gui: compareNumberGui })) {
        it(`is compared in the ${name}`, () => {
            assert.equal(compare(30001, '>30000'), true);
            assert.equal(compare(30000, '>30000'), false);
            assert.equal(compare(5, '<= 5'), true);
            assert.equal(compare(5, '>=6'), false);
            assert.equal(compare(4, '<5'), true);
            assert.equal(compare(5, '== 5'), true);
            assert.equal(compare(5, '!== 5'), false);
        });

        it(`is never executed in the ${name}`, () => {
            global.newsExecuted = false;
            for (const condition of [
                '> 0 && (global.newsExecuted = true)',
                '; global.newsExecuted = true',
                '',
                '30000',
            ]) {
                assert.equal(compare(1, condition), false);
            }
            assert.equal(global.newsExecuted, false);
            delete global.newsExecuted;
        });
    }
});
