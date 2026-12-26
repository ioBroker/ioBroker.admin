const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { runsOnlyAsWebExtension } = requireTs('../src-admin/src/helpers/webExtension.ts', __filename);

/** An instance object with a web extension */
function instance(common, native) {
    return {
        _id: 'system.adapter.blink.0',
        type: 'instance',
        common: { name: 'blink', mode: 'daemon', enabled: true, webExtension: 'lib/web.js', ...common },
        native: { webInstance: 'web.0', ...native },
    };
}

describe('Instances with a web extension', () => {
    it('run only inside the web instance, unless they report a process of their own (#3838)', () => {
        assert.equal(runsOnlyAsWebExtension(instance(), undefined), true, 'no state info.extension');
        assert.equal(runsOnlyAsWebExtension(instance(), { val: true, ack: true }), true);
        assert.equal(runsOnlyAsWebExtension(instance(), { val: null, ack: true }), true);
        // a daemon with its own process besides the extension: its alive counts, a crash is red
        assert.equal(runsOnlyAsWebExtension(instance(), { val: false, ack: true }), false);
    });

    it('do not run inside web without a web instance or a web extension', () => {
        assert.equal(runsOnlyAsWebExtension(instance({}, { webInstance: '' }), undefined), false);
        assert.equal(runsOnlyAsWebExtension(instance({ webExtension: undefined }), undefined), false);
        assert.equal(runsOnlyAsWebExtension(null, undefined), false);
    });
});
