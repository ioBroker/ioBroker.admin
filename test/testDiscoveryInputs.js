const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { commentLines, encryptInputs, initialInputValue, mergeInputs } = requireTs(
    '../src-admin/src/helpers/discoveryInputs.ts',
    __filename,
);

const encrypt = text => Promise.resolve(`encrypted(${text})`);

describe('Inputs of a discovered instance', () => {
    describe('what the dialog shows first', () => {
        it('shows the proposed value of a text and of a number', () => {
            assert.equal(initialInputValue({ type: 'text', def: 'root' }), 'root');
            assert.equal(initialInputValue({ type: 'number', def: 1883 }), 1883);
            assert.equal(initialInputValue({ type: 'number', def: 0 }), 0);
            assert.equal(initialInputValue({ type: 'text' }), '');
        });

        it('starts a password empty, nobody could read the proposed one', () => {
            assert.equal(initialInputValue({ type: 'password', def: 'admin' }), '');
        });

        it('takes a checkbox as checked only if it is proposed so', () => {
            assert.equal(initialInputValue({ type: 'checkbox', def: '' }), false);
            assert.equal(initialInputValue({ type: 'checkbox', def: true }), true);
        });

        it('has no value for an input that only shows something', () => {
            for (const type of ['link', 'comment', 'name', 'title']) {
                assert.equal(initialInputValue({ type, def: 'https://www.iobroker.net' }), undefined, type);
            }
        });

        it('reads the lines of a list, of a bare text and of nothing', () => {
            assert.deepEqual(commentLines({ add: ['Enigma2', '192.168.1.5'] }), ['Enigma2', '192.168.1.5']);
            assert.deepEqual(commentLines({ add: 'Mi Home' }), ['Mi Home']);
            assert.deepEqual(commentLines({ add: true }), []);
            assert.deepEqual(commentLines(undefined), []);
        });
    });

    describe('what is stored', () => {
        it('encrypts exactly the attributes that the adapter keeps encrypted', async () => {
            const inputs = { user_name: 'pi', password: 'secret', path: '/etc/vcontrold' };
            assert.deepEqual(await encryptInputs(inputs, {}, ['password', 'user_name'], encrypt), {
                user_name: 'encrypted(pi)',
                password: 'encrypted(secret)',
                path: '/etc/vcontrold',
            });
            // the values of the dialog stay as they are
            assert.equal(inputs.password, 'secret');
        });

        it('leaves everything as it is for an adapter without encrypted attributes', async () => {
            assert.deepEqual(await encryptInputs({ psk: '1234' }, {}, undefined, encrypt), { psk: '1234' });
        });

        it('does not encrypt an empty value, a number or a checkbox', async () => {
            const inputs = { password: '', port: 1883, active: true };
            assert.deepEqual(await encryptInputs(inputs, {}, ['password', 'port', 'active'], encrypt), inputs);
        });

        it('finds the attribute of a row', async () => {
            const native = { devices: [{ ip: '192.168.1.5' }, { ip: '192.168.1.6' }] };
            const inputs = await encryptInputs({ devices: { 1: { pin: '1234' } } }, native, ['devices.pin'], encrypt);
            mergeInputs(native, inputs);
            assert.deepEqual(native, {
                devices: [{ ip: '192.168.1.5' }, { ip: '192.168.1.6', pin: 'encrypted(1234)' }],
            });
        });

        it('does not let the name of an input change the prototype of all objects', () => {
            const native = {};
            mergeInputs(
                native,
                JSON.parse('{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"ip":"1"}'),
            );
            assert.equal({}.polluted, undefined);
            assert.deepEqual(native, { ip: '1' });
        });

        it('leaves a row alone that the adapter takes as plain text (mydlink)', async () => {
            const native = { devices: [{ pinNotEncrypted: true }] };
            assert.deepEqual(
                await encryptInputs({ devices: { 0: { pin: '1234' } } }, native, ['devices.pin'], encrypt),
                { devices: { 0: { pin: '1234' } } },
            );
        });
    });
});
