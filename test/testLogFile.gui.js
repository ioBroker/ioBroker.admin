const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const Module = require('node:module');
const { require: requireTs } = require('tsx/cjs/api');

/** `web.ts` without js-controller: on GitHub it is not installed yet when mocha loads this file */
function loadWeb() {
    const load = Module._load;
    Module._load = function (request, ...args) {
        return request === '@iobroker/adapter-core'
            ? { commonTools: {}, EXIT_CODES: {}, I18n: {} }
            : load.call(this, request, ...args);
    };
    try {
        return requireTs('../src/lib/web.ts', __filename).default;
    } finally {
        Module._load = load;
    }
}

const Web = loadWeb();

const PREFIX = '2026-12-27 10:00:00.000  - \x1B[33mwarn\x1B[39m: admin.0 (1) Invalid password for ';
const USERS = [
    '<img src=x onerror="window.hacked=1">',
    '<script>window.hacked=1</script>',
    '</td></tr></table></body><svg onload="window.hacked=1">',
    '&lt;img src=x onerror="window.hacked=1"&gt;',
    // the script of the page replaces the color codes by tags
    '\x1B[33m<img src=x \x1B[39monerror="window.hacked=1">\x1B[39m',
];

// The page of a log file in a browser: its script builds the table from the text. No ioBroker is needed.
describe('Page of a log file (isolated browser)', function () {
    this.timeout(60_000);
    let browser;
    let server;
    let page;
    const requests = [];

    before(async () => {
        const html = Web.prototype.decorateLogFile.call(
            {},
            'iobroker.2026-12-27.log',
            USERS.map(user => PREFIX + user).join('\n'),
        );
        server = createServer((req, res) => {
            requests.push(req.url);
            res.setHeader('Content-Type', 'text/html');
            res.end(req.url === '/log' ? html : '');
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const { default: puppeteer } = await import('puppeteer');
        // like the other GUI tests: the runners of GitHub (Ubuntu 24.04) allow no sandbox of Chrome
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/log`, { waitUntil: 'networkidle0' });
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    it('runs nothing that stands in the log', async () => {
        assert.equal(await page.evaluate(() => window.hacked), undefined);
        assert.equal(await page.evaluate(() => document.body.querySelectorAll('img, script, svg').length), 0);
        assert.ok(!requests.includes('/x'), 'an image from the log was loaded');
    });

    it('shows every line as it was written, with the color of its level', async () => {
        const rows = await page.evaluate(() =>
            [...document.querySelectorAll('tr')].map(row => ({ text: row.textContent, level: row.className })),
        );
        assert.deepEqual(
            rows,
            USERS.map(user => ({ text: (PREFIX + user).replace(/\x1B\[\d+m/g, ''), level: 'warn' })),
        );
        assert.equal(await page.evaluate(() => document.querySelector('.type').textContent), 'warn');
    });
});
