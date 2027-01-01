const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

describe('Inputs of a discovered instance (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let url;
    const errors = [];
    const text = () => page.evaluate(() => document.body.textContent);

    const open = async name => {
        // another hash alone would not load the page again
        await page.goto('about:blank');
        await page.goto(`${url}#${name}`);
        await page.waitForSelector('#inputs-modal-dialog-apply');
        await page.waitForSelector('input');
    };
    const apply = async () => {
        await page.click('#inputs-modal-dialog-apply');
        await page.waitForFunction(() => window.results.length === 1);
        return page.evaluate(() => window.results[0]);
    };

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/discoveryInputs.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            platform: 'browser',
            format: 'esm',
            jsx: 'automatic',
            nodePaths: [path.join(__dirname, '../src-admin/node_modules')],
            // one React and one MUI: those of the GUI, not those of the adapter
            alias: {
                '@': path.join(__dirname, '../src-admin/src'),
                ...Object.fromEntries(
                    ['react', 'react-dom', '@mui/material', '@mui/icons-material'].map(name => [
                        name,
                        path.join(__dirname, '../src-admin/node_modules', name),
                    ]),
                ),
            },
            loader: { '.svg': 'dataurl', '.png': 'dataurl', '.css': 'empty', '.ttf': 'empty' },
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
        url = `http://127.0.0.1:${server.address().port}`;
        const { default: puppeteer } = await import('puppeteer');
        // like the other GUI tests: the runners of GitHub (Ubuntu 24.04) allow no sandbox of Chrome
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        page = await browser.newPage();
        // the bundle with all controls of json-config takes some seconds to load, longer on a busy machine
        page.setDefaultTimeout(30_000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setViewport({ width: 1000, height: 900 });
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
        assert.deepEqual(errors, []);
    });

    it('shows every line and every input, and keeps the proposed values', async () => {
        await open('enigma2');
        const content = await text();
        for (const part of ['Enigma2 / OpenWebif', '192.168.1.5', 'Username', 'MQTT broker port', 'Only a hint']) {
            assert.ok(content.includes(part), part);
        }
        // user name, password and its repetition, port
        assert.deepEqual(await page.$$eval('input', nodes => nodes.map(node => node.value)), ['root', '', '', '1883']);
        assert.deepEqual(await apply(), { native: { Username: 'root', Password: '', mqttPort: 1883 } });
    });

    it('hands over what was entered', async () => {
        await open('enigma2');
        const [password, repetition] = await page.$$('input[type="password"]');
        await password.type('secret');
        await repetition.type('secret');
        assert.deepEqual(await apply(), { native: { Username: 'root', Password: 'secret', mqttPort: 1883 } });
    });

    it('asks also if the proposal has a bare text instead of a list', async () => {
        await open('mihome');
        assert.ok((await text()).includes('Xiaomi Mi Home'));
        await page.type('input', 'abc');
        assert.deepEqual(await apply(), { native: { key: 'abc' } });
    });
});
