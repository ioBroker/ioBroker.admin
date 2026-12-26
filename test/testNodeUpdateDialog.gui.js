const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure, but never starts or connects to ioBroker.
describe('Node.js update dialog (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let errors;

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/nodeUpdateDialog.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            platform: 'browser',
            format: 'esm',
            jsx: 'automatic',
            nodePaths: [path.join(__dirname, '../src-admin/node_modules')],
            alias: { '@': path.join(__dirname, '../src-admin/src') },
            loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.gif': 'dataurl', '.css': 'empty' },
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
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    });

    beforeEach(async () => {
        errors = [];
        page = await browser.newPage();
        page.on('pageerror', error => errors.push(error.message));
        // a phone: the text has the most lines there
        await page.setViewport({ width: 360, height: 640 });
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForSelector('#host svg');
        await page.click('#host svg');
        await page.waitForSelector('.MuiDialogContent-root');
    });

    afterEach(() => page?.close());

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    const dialogText = () => page.$eval('.MuiDialogContent-root', content => content.textContent);

    it('says that Node.js stays in the installed major version and where the upgrade to a new one is described (#2553)', async () => {
        assert.match(await dialogText(), /within the installed major version 22, not to a new major version\./);
        assert.equal(
            await page.$eval('.MuiDialogContent-root a', link => link.href),
            'https://www.iobroker.com/docs/install/updatenode.md',
        );
    });

    it('shows the whole text on a phone, also while the update runs', async () => {
        await page.click('.MuiDialogActions-root button');
        await page.waitForSelector('.MuiCircularProgress-root');
        // for half a second, because the turning progress must not show a scrollbar either
        const hidden = await page.$eval('.MuiDialogContent-root', async content => {
            const result = { width: 0, height: 0 };
            const end = performance.now() + 500;
            while (performance.now() < end) {
                result.width = Math.max(result.width, content.scrollWidth - content.clientWidth);
                result.height = Math.max(result.height, content.scrollHeight - content.clientHeight);
                await new Promise(resolve => requestAnimationFrame(resolve));
            }
            return result;
        });
        assert.deepEqual(hidden, { width: 0, height: 0 });
    });

    it('can be scrolled if the window is too low for the text', async () => {
        await page.setViewport({ width: 568, height: 240 });
        await page.hover('.MuiDialogContent-root');
        await page.mouse.wheel({ deltaY: 500 });
        await page.waitForFunction(() => document.querySelector('.MuiDialogContent-root').scrollTop > 0);
    });

    it('keeps the installed major version when the host goes offline', async () => {
        await page.evaluate(() => window.hostGoesOffline());
        await page.waitForFunction(() => document.body.textContent.includes('Offline'));
        assert.match(await dialogText(), /installed major version 22/);
        assert.deepEqual(errors, []);
    });

    it('opens if the host goes offline before its symbol is gone', async () => {
        await page.reload();
        await page.waitForSelector('#host svg');
        await page.evaluate(() => {
            const symbol = document.querySelector('#host svg');
            window.hostGoesOffline();
            symbol.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await page.waitForSelector('.MuiDialogContent-root');
        assert.match(await dialogText(), /installed major version 22/);
        assert.deepEqual(errors, []);
    });
});
