const assert = require('node:assert/strict');
const http = require('node:http');
const { SocketIO } = require('@iobroker/ws-server');
const { require: requireTs } = require('tsx/cjs/api');
const { getAllowedOrigins } = requireTs('../src/lib/socketSettings.ts', __filename);
const { InstanceProxy } = requireTs('../src/lib/instanceProxy.ts', __filename);

/** Listen on a free port of this computer */
async function listen(server) {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return server.address().port;
}

/** Ask for a web socket like a browser, and answer the HTTP status */
function connect(port, path, headers) {
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: '127.0.0.1',
            port,
            path,
            headers: {
                Connection: 'Upgrade',
                Upgrade: 'websocket',
                'Sec-WebSocket-Version': '13',
                'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
                ...headers,
            },
        });
        req.on('upgrade', (res, socket) => {
            socket.destroy();
            resolve(res.statusCode);
        });
        req.on('response', res => {
            res.resume();
            resolve(res.statusCode);
        });
        req.on('error', reject);
        req.end();
    });
}

describe('Web pages of other hosts', () => {
    const servers = [];
    const FOREIGN = { Origin: 'http://evil.example' };

    afterEach(() => {
        for (const server of servers.splice(0)) {
            server.closeAllConnections();
            server.close();
        }
    });

    /** Web server of admin with its web socket server and the proxy to an instance with an own web socket server */
    async function start(config) {
        const target = http.createServer();
        servers.push(target);
        new SocketIO(target);
        const targetPort = await listen(target);

        const log = { debug() {}, info() {}, warn() {}, error() {} };
        const adapter = {
            host: 'pi',
            log,
            config: { defaultUser: 'system.user.admin', secure: false, ...config },
            getForeignObjectAsync: id =>
                Promise.resolve(
                    id === 'system.group.administrator'
                        ? { common: { members: ['system.user.admin'] } }
                        : {
                              type: 'instance',
                              common: { host: 'pi', adminTab: { proxy: true } },
                              native: { port: targetPort },
                          },
                ),
        };
        const server = http.createServer();
        servers.push(server);
        new InstanceProxy(adapter, '/', () => Promise.resolve(null)).attach(server);
        new SocketIO(server, { checkOrigin: getAllowedOrigins(adapter.config) });
        return listen(server);
    }

    it('are checked only without the login', () => {
        assert.deepEqual(getAllowedOrigins({ auth: false }), []);
        assert.deepEqual(getAllowedOrigins({ auth: false, allowedOrigins: ' https://a.b, c.d;e ' }), [
            'https://a.b',
            'c.d',
            'e',
        ]);
        assert.equal(getAllowedOrigins({ auth: true, allowedOrigins: 'c.d' }), undefined);
    });

    for (const [name, path] of [
        ['admin', '/?sid=1'],
        ['an instance behind the proxy', '/proxy/xterm.0/?sid=1'],
    ]) {
        it(`cannot connect to ${name} without the login`, async () => {
            const port = await start({ auth: false });
            assert.equal(await connect(port, path, FOREIGN), 403);
            assert.equal(await connect(port, path, { Origin: `http://127.0.0.1:${port}` }), 101, 'page of admin');
            assert.equal(await connect(port, path, { Origin: 'http://127.0.0.1:8082' }), 101, 'other port');
            assert.equal(await connect(port, path, {}), 101, 'no browser');
        });

        it(`can connect to ${name} if they are in the settings`, async () => {
            const port = await start({ auth: false, allowedOrigins: 'http://evil.example' });
            assert.equal(await connect(port, path, FOREIGN), 101);
        });
    }

    it('are left to the login if there is one', async () => {
        const port = await start({ auth: true });
        assert.equal(await connect(port, '/?sid=1', FOREIGN), 101, 'the socket itself asks for the login');
        assert.equal(await connect(port, '/proxy/xterm.0/?sid=1', FOREIGN), 401);
    });
});
