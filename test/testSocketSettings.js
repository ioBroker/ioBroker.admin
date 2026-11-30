const assert = require('node:assert');
const { SocketAdmin } = require('@iobroker/socket-classes');

const { getSocketSettings } = require('../build/lib/socketSettings');

/**
 * The parts of the adapter that the socket uses for a login with user name and password
 *
 * @returns {{ adapter: object, checked: string[] }} the adapter and the users whose password was checked
 */
function createAdapter() {
    const checked = [];
    const log = { silly() {}, debug() {}, info() {}, warn() {}, error() {} };
    const adapter = {
        namespace: 'admin.0',
        config: {},
        log,
        checkPassword(user, pass, callback) {
            checked.push(user);
            // a wrong password: nothing after the check is needed
            callback(false);
        },
    };
    return { adapter, checked };
}

/**
 * Ask the socket for the user of a connection
 *
 * @param {object} config configuration of the admin instance
 * @param {{ headers?: object, query?: object }} request what the client sends
 * @returns {Promise<{ error: string | null, checked: string[] }>} the answer and the users whose password was checked
 */
function getUser(config, request) {
    const { adapter, checked } = createAdapter();
    const socket = new SocketAdmin(getSocketSettings(config, 'secret'), adapter, {});
    const client = {
        conn: { request: { headers: request.headers || {}, query: {} } },
        query: request.query || {},
    };
    return new Promise(resolve => socket.__getUserFromSocket(client, error => resolve({ error, checked })));
}

const BASIC = { headers: { authorization: `Basic ${Buffer.from('admin:wrong').toString('base64')}` } };
const QUERY = { query: { user: 'admin', pass: 'wrong' } };

describe('Socket settings', () => {
    it('Passes the option "Disable basic authentication" to the socket', () => {
        assert.strictEqual(getSocketSettings({ noBasicAuth: true }, 'secret').noBasicAuth, true);
        assert.strictEqual(getSocketSettings({ noBasicAuth: false }, 'secret').noBasicAuth, false);
    });

    it('Checks the password of a basic authentication if it is allowed', async () => {
        const { error, checked } = await getUser({ auth: true, noBasicAuth: false }, BASIC);
        assert.deepStrictEqual(checked, ['admin']);
        assert.ok(error);
    });

    it('Checks the password given in the URL if basic authentication is allowed', async () => {
        const { checked } = await getUser({ auth: true, noBasicAuth: false }, QUERY);
        assert.deepStrictEqual(checked, ['admin']);
    });

    it('Ignores a basic authentication if it is disabled', async () => {
        const { error, checked } = await getUser({ auth: true, noBasicAuth: true }, BASIC);
        assert.deepStrictEqual(checked, []);
        assert.strictEqual(error, 'Cannot detect user');
    });

    it('Ignores the password given in the URL if basic authentication is disabled', async () => {
        const { error, checked } = await getUser({ auth: true, noBasicAuth: true }, QUERY);
        assert.deepStrictEqual(checked, []);
        assert.strictEqual(error, 'Cannot detect user');
    });
});
