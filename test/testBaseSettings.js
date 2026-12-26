const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { listToText, textToHost, textToPort } = requireTs(
    '../src-admin/src/components/BaseSettings/databaseSettings.ts',
    __filename,
);

describe('Base settings of the databases', () => {
    it('shows a list as text and stores the text as a list again', () => {
        const hosts = ['10.0.0.1', '10.0.0.2', 'fd00::3'];
        assert.equal(listToText(hosts), '10.0.0.1,10.0.0.2,fd00::3');
        assert.deepEqual(textToHost(listToText(hosts), 'redis'), hosts);
        const ports = [26379, 26380, 26381];
        assert.equal(listToText(ports), '26379,26380,26381');
        assert.deepEqual(textToPort(listToText(ports)), ports);
    });

    it('makes a list of hosts only for Redis, js-controller connects to the Sentinels then', () => {
        assert.deepEqual(textToHost(' a, b ,', 'redis'), ['a', 'b']);
        assert.equal(textToHost('127.0.0.1', 'redis'), '127.0.0.1');
        assert.equal(textToHost('/var/run/redis.sock', 'redis'), '/var/run/redis.sock');
        assert.equal(textToHost('a,b', 'jsonl'), 'a,b');
        assert.equal(textToHost(',', 'redis'), '');
    });

    it('tells a single Sentinel from the Redis itself by the comma', () => {
        assert.equal(listToText(['sentinel']), 'sentinel,');
        assert.deepEqual(textToHost('sentinel,', 'redis'), ['sentinel']);
        assert.equal(textToHost('sentinel', 'redis'), 'sentinel');
        assert.equal(textToHost('sentinel,', 'jsonl'), 'sentinel');
    });

    it('stores one port as a number', () => {
        assert.equal(listToText(0), '0');
        assert.equal(textToPort('0'), 0);
        assert.equal(textToPort('26379'), 26379);
        assert.equal(textToPort('26379,'), 26379);
        assert.equal(textToPort(',26380'), 26380);
        assert.ok(Number.isNaN(textToPort('')));
    });
});
