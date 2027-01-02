const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { getAdaptersWithInstance, getDashboardUrl, getOpenWebInstances } = requireTs(
    '../src-admin/src/helpers/dashboard.ts',
    __filename,
);

const instance = (id, native, common) => ({
    _id: `system.adapter.${id}`,
    type: 'instance',
    common: { name: id.replace(/\.\d+$/, ''), enabled: true, host: 'server', ...common },
    native: native || {},
});
const web = (native, id = 'web.0') =>
    instance(id, { port: 8082, bind: '0.0.0.0', auth: false, secure: false, ...native });
const devices = instance('devices.0');
const admin = instance('admin.0', { port: 8081 });

const socketWith = instances => ({
    getCurrentInstance: async () => 'admin.0',
    getObjectViewSystem: async type =>
        type === 'instance' ? Object.fromEntries(instances.map(obj => [obj._id, obj])) : {},
});

describe('Dashboard of the adapter devices', () => {
    before(() => (globalThis.window = { location: { hostname: '192.168.1.10', protocol: 'http:', port: '8081' } }));
    after(() => delete globalThis.window);

    it('is opened with the address of admin and the port of web', async () => {
        assert.equal(
            await getDashboardUrl(socketWith([admin, devices, web()])),
            'http://192.168.1.10:8082/devices/index.html',
        );
        assert.equal(
            await getDashboardUrl(socketWith([admin, devices, web({ secure: true, port: 8443 })])),
            'https://192.168.1.10:8443/devices/index.html',
        );
    });

    it('is not offered if nobody serves it', async () => {
        const disabled = obj => ({ ...obj, common: { ...obj.common, enabled: false } });
        assert.equal(await getDashboardUrl(socketWith([admin, devices])), '');
        assert.equal(await getDashboardUrl(socketWith([admin, web()])), '');
        assert.equal(await getDashboardUrl(socketWith([admin, devices, disabled(web())])), '');
        assert.equal(await getDashboardUrl(socketWith([admin, disabled(devices), web()])), '');
    });

    it('knows the web instances without a login', async () => {
        assert.deepEqual(await getOpenWebInstances(socketWith([admin, web(), web({ auth: true }, 'web.1')])), [
            'web.0',
        ]);
    });

    it('knows which adapters have an instance', async () => {
        assert.deepEqual(await getAdaptersWithInstance(socketWith([admin, web(), web({}, 'web.1')])), ['admin', 'web']);
    });
});
