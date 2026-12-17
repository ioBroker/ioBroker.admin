const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { setLocationHash, hashOfPageLink, isRoute } = requireTs('../src-admin/src/helpers/locationHash.ts', __filename);

/** A window that records what changes its address */
function fakeWindow(href, pushState) {
    const win = {
        pushed: [],
        events: [],
        assigned: [],
        location: {
            href,
            get hash() {
                const at = win.location.href.indexOf('#');
                return at < 0 || at === win.location.href.length - 1 ? '' : win.location.href.substring(at);
            },
            set hash(value) {
                win.assigned.push(value);
            },
        },
        history: {
            state: { key: 1 },
            pushState:
                pushState ||
                ((state, _unused, url) => {
                    win.pushed.push([state, url]);
                    win.location.href = url;
                }),
        },
        dispatchEvent: event => {
            win.events.push(event);
            return true;
        },
    };
    return win;
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('Route in the hash without a navigation (Safari over plain HTTP, #3819)', () => {
    it('changes the hash with pushState and sends hashchange afterwards, as the browser does', async () => {
        const win = fakeWindow('http://192.168.1.10:8081/#tab-objects');
        setLocationHash('#tab-objects/select/hue.0.lamp', win);
        assert.deepEqual(win.pushed, [[{ key: 1 }, 'http://192.168.1.10:8081/#tab-objects/select/hue.0.lamp']]);
        assert.deepEqual(win.assigned, [], 'no navigation');
        // as a task, like the browser: not before the caller goes on
        assert.equal(win.events.length, 0);
        await tick();
        assert.equal(win.events.length, 1);
        assert.equal(win.events[0].type, 'hashchange');
        assert.equal(win.events[0].oldURL, 'http://192.168.1.10:8081/#tab-objects');
        assert.equal(win.events[0].newURL, 'http://192.168.1.10:8081/#tab-objects/select/hue.0.lamp');
    });

    it('takes a hash without "#" and does nothing when it stays the same', async () => {
        const win = fakeWindow('http://192.168.1.10:8081/#tab-objects');
        setLocationHash('tab-objects', win);
        setLocationHash('#tab-objects', win);
        // "#Büro" is "#B%C3%BCro" in the address
        const encoded = fakeWindow('http://192.168.1.10:8081/#tab-enums/B%C3%BCro');
        setLocationHash('#tab-enums/Büro', encoded);
        // no hash at all is the same as an empty one
        const empty = fakeWindow('http://192.168.1.10:8081/');
        setLocationHash('', empty);
        await tick();
        for (const w of [win, encoded, empty]) {
            assert.deepEqual([w.pushed, w.events, w.assigned], [[], [], []]);
        }
    });

    it('sets the hash as before where the history may not be changed', async () => {
        const win = fakeWindow('http://192.168.1.10:8081/#tab-objects', () => {
            throw new Error('SecurityError');
        });
        const warn = console.warn;
        console.warn = () => {};
        try {
            setLocationHash('tab-adapters', win);
        } finally {
            console.warn = warn;
        }
        await tick();
        assert.deepEqual(win.assigned, ['#tab-adapters']);
        assert.equal(win.events.length, 0, 'the browser sends hashchange itself then');
    });

    it('knows the links to another route of this admin', () => {
        const page = 'http://192.168.1.10:8081/#tab-objects';
        assert.equal(hashOfPageLink('http://192.168.1.10:8081/#tab-adapters', page), '#tab-adapters');
        assert.equal(hashOfPageLink('#tab-intro/system/tabAi', page), '#tab-intro/system/tabAi');
        // the same route, another page, another server or no hash: the browser handles them
        assert.equal(hashOfPageLink('#tab-objects', page), null);
        assert.equal(hashOfPageLink('http://192.168.1.10:8081/logout#tab-adapters', page), null);
        assert.equal(hashOfPageLink('http://192.168.1.11:8081/#tab-adapters', page), null);
        assert.equal(hashOfPageLink('http://192.168.1.10:8081/?x=1#tab-adapters', page), null);
        assert.equal(hashOfPageLink('https://github.com/ioBroker', page), null);
        // admin behind a reverse proxy, under a path
        assert.equal(hashOfPageLink('/admin/#tab-logs', 'https://home.example/admin/#tab-objects'), '#tab-logs');

        assert.ok(isRoute('#tab-adapters'));
        assert.ok(isRoute('#tab-objects/select/hue.0.lamp'));
        assert.ok(isRoute('#tab-zigbee-0'));
        assert.ok(isRoute('#easy'));
        // a place on the page, e.g. a heading of a readme
        assert.ok(!isRoute('#installation'));
        assert.ok(!isRoute('#tab'));
        assert.ok(!isRoute('#easy-setup'));
    });
});
