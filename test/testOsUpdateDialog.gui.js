const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Ignore the updates of the operating system (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let errors;

    before(async () => {
        const modules = path.join(__dirname, '../src-admin/node_modules');
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/osUpdateDialog.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            platform: 'browser',
            format: 'esm',
            jsx: 'automatic',
            nodePaths: [modules],
            // one React and one MUI: those of the GUI, not those of the adapter
            alias: {
                '@': path.join(__dirname, '../src-admin/src'),
                ...Object.fromEntries(
                    ['react', 'react-dom', '@mui/material', '@mui/icons-material'].map(name => [
                        name,
                        path.join(modules, name),
                    ]),
                ),
            },
            loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.css': 'empty' },
            define: { 'process.env.NODE_ENV': '"production"' },
        });
        const script = result.outputFiles.find(file => file.path.endsWith('.js')).text;
        server = createServer((req, res) => {
            res.setHeader('Content-Type', req.url === '/fixture.js' ? 'text/javascript' : 'text/html');
            res.end(
                req.url === '/fixture.js'
                    ? script
                    : '<!doctype html><html><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>',
            );
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const { default: puppeteer } = await import('puppeteer');
        // like the other GUI tests: the runners of GitHub (Ubuntu 24.04) allow no sandbox of Chrome
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    });

    beforeEach(async () => {
        errors = [];
        page = await browser.newPage();
        page.setDefaultTimeout(10_000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setViewport({ width: 1200, height: 900 });
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => window.openHost);
    });

    afterEach(async () => {
        await page.close();
        assert.deepEqual(errors, []);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    const shot = async name => {
        if (process.env.SHOTS) {
            await new Promise(resolve => setTimeout(resolve, 500));
            await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
        }
    };
    const DIALOG = '[role="dialog"]';
    const IGNORE = `${DIALOG} input[value="ignore"]`;
    const OLD = ['chromium/stable 156 amd64 [upgradable from: 149]', 'curl/stable 8.2 amd64 [upgradable from: 8.1]'];
    const start = async (writable = true) => {
        await page.evaluate((lines, _writable) => window.openHost(lines, _writable), OLD, writable);
        await page.waitForSelector('button');
    };
    const badge = () => page.$eval('.MuiBadge-badge', el => (el.className.includes('invisible') ? '' : el.textContent));
    const clickPrimary = () => page.click(`${DIALOG} .MuiDialogActions-root button`);
    const text = () => page.$eval(DIALOG, el => el.textContent);
    const closed = () => page.waitForFunction(() => !document.querySelector('[role="dialog"]'));

    it('ignores the listed versions, reports a newer one and shows them again', async () => {
        await start();
        assert.equal(await badge(), '2');
        await page.click('button');
        await page.waitForSelector(IGNORE);
        await page.click(IGNORE);
        await shot('os-ignore');
        await clickPrimary();
        await closed();
        assert.deepEqual(await page.evaluate(() => window.calls), [['clear', 'system.host.pi', 'packageUpdates']]);
        assert.deepEqual(await page.evaluate(() => window.config.common), {
            admin: { christmasOff: 2026, ignoredOsUpdates: { pi: 'chromium=156 curl=8.2' } },
        });
        assert.equal(await badge(), '');
        await shot('os-ignored-host');

        // a newer version of one of them
        await page.evaluate(line => window.setPackages(line), [OLD[0], OLD[1].replace('8.2', '8.3')]);
        await page.waitForFunction(() => document.querySelector('.MuiBadge-badge').textContent === '1');
        await page.click('button');
        await page.waitForSelector(IGNORE);
        assert.match(await text(), /chromium \(ignored\)/);
        assert.doesNotMatch(await text(), /curl \(ignored\)/);
        await page.click(IGNORE);
        await clickPrimary();
        await closed();
        assert.equal(await badge(), '');

        await page.click('button');
        await page.waitForSelector(IGNORE);
        assert.match(await text(), /No longer ignore these updates/);
        await shot('os-ignored');
        await page.click(IGNORE);
        await clickPrimary();
        await page.waitForFunction(() => document.querySelector('.MuiBadge-badge').textContent === '2');
        assert.equal(await page.evaluate(() => window.config.common.admin.ignoredOsUpdates.pi), '');
        assert.doesNotMatch(await text(), /\(ignored\)/);
    });

    it('still upgrades, also ignored updates', async () => {
        await start();
        await page.click('button');
        await page.waitForSelector(IGNORE);
        await clickPrimary();
        await page.waitForFunction(() => window.calls.length);
        assert.deepEqual(await page.evaluate(() => window.calls), [['upgradeOs', { full: false }]]);
    });

    it('is not offered to a user who may not change objects', async () => {
        await start(false);
        await page.click('button');
        await page.waitForSelector(`${DIALOG} input[value="full"]`);
        assert.equal(await page.$(IGNORE), null);
    });
});
