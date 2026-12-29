const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { buildVisuAppCode, getLocalAddresses, getWebInstances, hasVisuAppData, toBase64 } = requireTs(
    '../src-admin/src/helpers/visuApp.ts',
    __filename,
);

const instance = (id, native, common) => ({
    _id: `system.adapter.${id}`,
    type: 'instance',
    common: { enabled: true, host: 'server', ...common },
    native,
});
const web = (native, common, id = 'web.0') =>
    instance(id, { port: 8082, bind: '0.0.0.0', auth: false, secure: false, ...native }, common);
const admin = instance('admin.0', { port: 8081 });
const iot = instance('iot.0', { login: 'user@example.com', pass: 'enc:cloud ä|1' });
const ip = (address, netmask = '255.255.255.0', internal = false) => ({ family: 'IPv4', address, netmask, internal });

const makeSocket = (interfaces, more) => ({
    getObject: id =>
        Promise.resolve(
            id === 'system.host.server' ? { native: { hardware: { networkInterfaces: interfaces } } } : null,
        ),
    getState: () => Promise.resolve({ val: true }),
    decrypt: text => Promise.resolve(text.replace('enc:', '')),
    sendTo: () => Promise.reject(new Error('not expected')),
    ...more,
});
const LAN = { lo: [ip('127.0.0.1', '255.0.0.0', true)], eth0: [ip('192.168.1.10')] };
const decode = code => Buffer.from(code, 'base64').toString('utf8');

/** How the app reads the text, see `parseQRCode` (Android) and `QRConnection.parse` (iPhone) */
const parse = code => {
    const [head, ...parts] = decode(code).split('|');
    assert.equal(head, 'iotConfig');
    return Object.fromEntries(parts.map(part => [part.split(':')[0], part.substring(part.indexOf(':') + 1)]));
};
const build = (instances, options, socket = makeSocket(LAN)) =>
    buildVisuAppCode(socket, {
        instances: [admin, ...instances],
        web: getWebInstances(instances)[0] || null,
        adminInstance: 'admin.0',
        hostname: 'iobroker',
        ...options,
    });

describe('QR code for the app "ioBroker Visu"', () => {
    it('has the format of the iot and web adapter', async () => {
        const account = instance('iot.0', { login: 'user@example.com', pass: 'enc:secret' });
        const result = await build([web(), account]);
        assert.equal(
            decode(result.code),
            'iotConfig|port:8082|ips:192.168.1.10/255.255.255.0|cu:user@example.com|cp:secret|https:false|auth:false',
        );
        assert.deepEqual(result.localUrls, ['http://192.168.1.10:8082']);
        assert.deepEqual(result.account, { login: 'user@example.com', source: 'iot.0' });
        assert.equal(result.hasPassword, true);
    });

    it('takes the login of the web instance with any characters', async () => {
        const result = await build([web({ auth: true, secure: true })], { user: 'jörg', password: 'a|b:c%ü' });
        const parts = parse(result.code);
        assert.equal(parts.auth, 'true');
        assert.equal(parts.https, 'true');
        assert.equal(decodeURIComponent(parts.lu), 'jörg');
        assert.equal(decodeURIComponent(parts.lp), 'a|b:c%ü');
        assert.equal(result.hasPassword, true);
    });

    it('does not take a login if the web instance asks for none', async () => {
        const result = await build([web()], { user: 'admin', password: 'secret' });
        assert.doesNotMatch(decode(result.code), /secret|\|lu:|\|lp:/);
        assert.equal(result.hasPassword, false);
        assert.equal(result.account, null);
    });

    it('works without a web instance, and says if there is nothing to tell', async () => {
        const result = await build([iot]);
        assert.equal(parse(result.code).ips, '');
        assert.deepEqual(result.localUrls, []);
        assert.equal(hasVisuAppData([admin, iot]), true);
        assert.equal(hasVisuAppData([admin, web()]), true);
        assert.equal(hasVisuAppData([admin, web({}, { enabled: false })]), false);
        assert.equal(hasVisuAppData([admin, instance('iot.0', { login: 'email.com', pass: '' })]), false);
    });

    it('uses only a cloud account of iobroker.pro', () => {
        const cloud = native => hasVisuAppData([instance('cloud.0', { login: 'a', pass: 'b', ...native })]);
        assert.equal(cloud({}), true);
        assert.equal(cloud({ server: 'iobroker.pro', useCredentials: true }), true);
        assert.equal(cloud({ server: 'iobroker.net', useCredentials: true }), false);
        assert.equal(cloud({ useCredentials: false }), false);
        assert.equal(cloud({ credentialType: 'manager', pass: '', credentialId: '' }), false);
    });

    it('asks the cloud instance for a password of the credential manager', async () => {
        const cloud = instance('cloud.0', { credentialType: 'manager', credentialId: 'system.credentials.my' });
        const requests = [];
        const socket = makeSocket(LAN, {
            sendTo: (id, command, data) => {
                requests.push([id, command, data.instance, data.credentialId]);
                // cloud writes the text as Latin-1
                const text = 'iotConfig|port:1|ips:1.2.3.4|cu:me@example.com|cp:pässwort|https:false|auth:false';
                return Promise.resolve(Buffer.from(text, 'latin1').toString('base64'));
            },
        });
        const result = await build([web({ auth: true, secure: true }), web({}, {}, 'web.1'), cloud], {}, socket);
        assert.deepEqual(requests, [['cloud.0', 'qrCode', 'web.1', 'system.credentials.my']]);
        const parts = parse(result.code);
        assert.equal(parts.cp, 'pässwort');
        assert.equal(parts.port, '8082');
    });

    it('takes the next account if a password cannot be read, and names the unreadable ones', async () => {
        const cloud = instance('cloud.0', { login: 'other@example.com', pass: 'enc:other' });
        const socket = makeSocket(LAN, {
            decrypt: text => (text === iot.native.pass ? Promise.reject(new Error('no')) : Promise.resolve('other')),
        });
        const result = await build([web(), iot, cloud], {}, socket);
        assert.equal(result.account.source, 'cloud.0');
        const none = await build([web(), iot], {}, socket);
        assert.equal(none.account, null);
        assert.deepEqual(none.unreadable, ['iot.0']);
        assert.equal(none.hasPassword, false);
    });

    describe('addresses', () => {
        const addresses = (interfaces, native, hostname = 'iobroker', adminHost = 'server') => {
            const server = web(native);
            return getLocalAddresses(makeSocket(interfaces), {
                web: server,
                instances: [instance('admin.0', {}, { host: adminHost }), server],
                adminInstance: 'admin.0',
                hostname,
            });
        };
        const many = {
            docker0: [ip('172.17.0.1', '255.255.0.0')],
            'br-1234': [ip('172.18.0.1', '255.255.0.0')],
            eth9: [ip('169.254.3.4', '255.255.0.0')],
            wan: [ip('8.8.4.4')],
            eth0: [ip('192.168.1.10'), { ...ip('fe80::1'), family: 'IPv6' }],
            br0: [ip('10.0.0.5')],
        };

        it('leaves out the networks inside of the computer and starts with the private ones', async () => {
            assert.deepEqual(await addresses(many), [
                '192.168.1.10/255.255.255.0',
                '10.0.0.5/255.255.255.0',
                '8.8.4.4/255.255.255.0',
            ]);
            assert.deepEqual(await addresses({ docker0: many.docker0 }), ['172.17.0.1/255.255.0.0']);
        });

        it('starts with the address of this browser, if web runs on the same host as admin', async () => {
            assert.equal((await addresses(many, {}, '10.0.0.5'))[0], '10.0.0.5/255.255.255.0');
            // in a container
            assert.deepEqual(await addresses({ eth0: many.docker0 }, {}, '192.168.1.20'), [
                '192.168.1.20',
                '172.17.0.1/255.255.0.0',
            ]);
            assert.equal((await addresses(many, {}, '10.0.0.9', 'other'))[0], '192.168.1.10/255.255.255.0');
            assert.equal((await addresses(many, {}, '127.0.0.1'))[0], '192.168.1.10/255.255.255.0');
        });

        it('takes the address the instance listens on', async () => {
            assert.deepEqual(await addresses(many, { bind: '10.0.0.5' }, '192.168.1.10'), ['10.0.0.5']);
            assert.deepEqual(await addresses(many, { bind: '127.0.0.1' }), []);
            assert.equal((await addresses(many, { bind: '::' })).length, 3);
        });
    });

    it('encodes any text', () => assert.equal(decode(toBase64('ä€😀')), 'ä€😀'));
});
