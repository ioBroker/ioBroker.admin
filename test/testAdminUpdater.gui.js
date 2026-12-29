const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Reload after the update of admin (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;

    before(async () => {
        const modules = path.join(__dirname, '../src-admin/node_modules');
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/adminUpdater.jsx')],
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
            if (req.url === '/favicon.ico') {
                res.statusCode = 404;
                res.end();
                return;
            }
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

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    /** Open the dialog in a browser with its own storage. `loads` counts how often the page was loaded. */
    const open = async () => {
        const context = await browser.createBrowserContext();
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        page.loads = 0;
        page.on('load', () => page.loads++);
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForSelector('.MuiDialogActions-root input[type="checkbox"]');
        return page;
    };
    const click = page => page.click('.MuiDialogActions-root input[type="checkbox"]');
    const checked = page => page.$eval('.MuiDialogActions-root input[type="checkbox"]', el => el.checked);
    const button = page => page.$eval('.MuiDialogActions-root button', el => el.textContent);
    const answer = (page, name) => page.evaluate(_name => (window.server = _name), name);
    const waitForButton = (page, text) =>
        page.waitForFunction(
            _text => document.querySelector('.MuiDialogActions-root button').textContent === _text,
            { polling: 50 },
            text,
        );
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    /** The update is finished and admin runs again */
    const update = async page => {
        await answer(page, 'success');
        await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('done'));
        await answer(page, 'admin');
    };

    it('counts down and reloads the page, and remembers the option', async () => {
        const page = await open();
        assert.equal(await checked(page), false);
        await click(page);
        await update(page);
        const start = Date.now();
        for (let i = 5; i > 0; i--) {
            await waitForButton(page, `Reload (${i})`);
        }
        await page.waitForNavigation();
        assert.ok(Date.now() - start > 4_000);
        await page.waitForSelector('.MuiDialogActions-root input[type="checkbox"]');
        assert.equal(page.loads, 2);
        assert.equal(await checked(page), true);
    });

    it('waits for the click without the option', async () => {
        const page = await open();
        await update(page);
        await waitForButton(page, 'Reload');
        await wait(7_000);
        assert.equal(await button(page), 'Reload');
        assert.equal(page.loads, 1);
    });

    it('stops the countdown if the option is switched off, and starts it again', async () => {
        const page = await open();
        await click(page);
        await update(page);
        await waitForButton(page, 'Reload (3)');
        await click(page);
        await waitForButton(page, 'Reload');
        await wait(4_000);
        assert.equal(page.loads, 1);
        await click(page);
        await waitForButton(page, 'Reload (5)');
    });

    it('does not reload after a failed update', async () => {
        const page = await open();
        await click(page);
        await answer(page, 'failed');
        await waitForButton(page, 'close');
        await answer(page, 'admin');
        await wait(7_000);
        assert.equal(await button(page), 'close');
        assert.equal(page.loads, 1);
    });

    it('does not count down until admin itself answers', async () => {
        const page = await open();
        await click(page);
        await answer(page, 'success');
        await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('done'));
        await wait(2_500);
        assert.equal(await button(page), '');
        await answer(page, 'proxy');
        await wait(2_500);
        assert.equal(await button(page), '');
        await answer(page, 'admin');
        await waitForButton(page, 'Reload (5)');
    });
});
