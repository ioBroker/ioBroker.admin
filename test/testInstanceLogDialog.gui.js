const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Log of an instance (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let errors;

    before(async () => {
        const modules = path.join(__dirname, '../src-admin/node_modules');
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/instanceLogDialog.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            platform: 'browser',
            format: 'esm',
            jsx: 'automatic',
            nodePaths: [modules],
            // one React and one MUI: those of the GUI, not those of the adapter
            alias: {
                '@/helpers/pushRequest': path.join(__dirname, 'fixtures/pushRequestStub.js'),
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
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.evaluate(() => localStorage.clear());
        await page.waitForFunction(() => window.openLog);
    });

    afterEach(async () => {
        await page.close();
        assert.deepEqual(errors, []);
    });

    after(async () => {
        await browser?.close();
        server?.close();
    });

    /** The messages in the order they are shown */
    const messages = () =>
        page.$$eval('.MuiDialogContent-root > div', rows => rows.map(row => row.lastElementChild.textContent));
    const scroll = () =>
        page.$eval('.MuiDialogContent-root', el => ({
            top: el.scrollTop,
            bottom: el.scrollHeight - el.clientHeight - el.scrollTop,
        }));
    const open = async count => {
        await page.evaluate(number => window.openLog(number), count);
        await page.waitForFunction(() => window.answer && document.querySelector('.MuiLinearProgress-root'));
    };
    const load = async count => {
        await page.evaluate(() => window.answer());
        await page.waitForFunction(
            number => document.querySelectorAll('.MuiDialogContent-root > div').length === number + 1,
            {},
            count,
        );
        await page.waitForFunction(() => !document.querySelector('.MuiLinearProgress-root'));
    };
    const reverse = () => page.click('button[aria-label="Reverse output direction"]');

    it('shows the newest entry on top, also those that come in', async () => {
        await open(3);
        await load(3);
        const old = ['entry 3', 'entry 2', 'entry 1', 'host.nucinstance system.adapter.demo.0 started with pid 12'];
        assert.deepEqual(
            (await messages()).map(text => text.replace('host.nuc host.nuc ', 'host.nuc')),
            old,
        );
        await page.evaluate(() => window.log('new one'));
        await page.waitForFunction(() =>
            document.querySelector('.MuiDialogContent-root').textContent.includes('new one'),
        );
        assert.equal((await messages())[0], 'new one');
    });

    it('turns the direction like the log tab and stays at the newest entry', async () => {
        await open(200);
        await load(200);
        assert.equal((await scroll()).top, 0);
        await reverse();
        assert.equal(await page.evaluate(() => localStorage.getItem('Log.reverse')), 'true');
        assert.equal((await messages()).at(-1), 'entry 200');
        assert.ok((await scroll()).bottom < 2, 'scrolled to the newest entry at the end');
        await page.evaluate(() => window.log('new one'));
        await page.waitForFunction(() =>
            document.querySelector('.MuiDialogContent-root').textContent.includes('new one'),
        );
        assert.ok((await scroll()).bottom < 2, 'follows the new entry');
        await reverse();
        assert.equal((await messages())[0], 'new one');
        assert.equal((await scroll()).top, 0);
    });

    it('lines the entries up with the title, and they do not move when the files are read', async () => {
        await open(3);
        await page.evaluate(() => window.log('live'));
        await page.waitForFunction(() => document.querySelector('.MuiDialogContent-root > div'));
        const place = () =>
            page.evaluate(() => {
                const left = selector => Math.round(document.querySelector(selector).getBoundingClientRect().left);
                return {
                    title: left('.MuiDialogTitle-root > span'),
                    entry: left('.MuiDialogContent-root > div > span'),
                    button: left('.MuiDialogActions-root > button'),
                    top: document.querySelector('.MuiDialogContent-root').getBoundingClientRect().top,
                };
            });
        const before = await place();
        assert.equal(before.entry, before.title);
        assert.equal(before.button, before.title);
        await load(4);
        assert.equal((await place()).top, before.top);
    });
});
