const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure, but never starts or connects to ioBroker.
describe('Node.js update button of a host (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/nodeUpdateButton.jsx')],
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
            loader: { '.svg': 'dataurl', '.png': 'dataurl', '.css': 'empty' },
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
        page = await browser.newPage();
        page.on('pageerror', error => console.error('Browser fixture:', error.message));
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => window.showHost);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    /** Shows a host and returns whether the text with the new versions has the update button */
    async function hasButton(installed, newest, newestNext, text) {
        await page.evaluate(hostData => window.showHost(hostData), {
            'Node.js': installed,
            _nodeNewest: newest,
            _nodeNewestNext: newestNext,
        });
        await page.waitForFunction(content => document.body.textContent.includes(content), {}, `${installed}${text}`);
        return page.evaluate(() => !!document.querySelector('svg'));
    }

    it('is shown for an update within the installed major version', async () => {
        assert.equal(await hasButton('v22.10.0', '22.21.1', '22.21.1', '(22.21.1)'), true);
        assert.equal(await hasButton('v20.10.0', '20.19.5', '22.21.1', '(20.19.5 / 22.21.1)'), true);
        // the host has the new major already, but the newest version of its major is not read yet
        assert.equal(await hasButton('v22.10.0', '20.19.5', '22.21.1', '(22.21.1)'), true);
    });

    it('is not shown if only another major version is newer (#3152)', async () => {
        assert.equal(await hasButton('v20.19.5', '20.19.5', '22.21.1', '(22.21.1)'), false);
        // the host went back to the old major, but the newest version of its major is not read yet
        assert.equal(await hasButton('v20.10.0', '22.21.1', '22.21.1', '(22.21.1)'), false);
    });
});
