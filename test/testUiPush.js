const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { pushToUI } = requireTs('../src/lib/uiPush.ts', __filename);

describe('Pushed answers', () => {
    it('sends the data to the client', () => {
        const sent = [];
        const adapter = { sendToUI: async options => sent.push(options) };
        pushToUI(adapter, { clientId: 'tab', data: { requestId: '1' } }, assert.fail);
        assert.deepEqual(sent, [{ clientId: 'tab', data: { requestId: '1' } }]);
    });

    it('reports a client that is no longer registered instead of throwing', () => {
        // the js-controller throws this before it returns a promise
        const adapter = {
            sendToUI({ clientId }) {
                throw new Error(`Client "${clientId}" is not registered`);
            },
        };
        const errors = [];
        pushToUI(adapter, { clientId: 'closed-tab', data: {} }, error => errors.push(error.message));
        assert.deepEqual(errors, ['Client "closed-tab" is not registered']);
    });

    it('reports a message that could not be delivered', async () => {
        const adapter = {
            sendToUI: async () => {
                throw new Error('No connection to the states database');
            },
        };
        const errors = [];
        pushToUI(adapter, { clientId: 'tab', data: {} }, error => errors.push(error.message));
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(errors, ['No connection to the states database']);
    });
});
