const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure, but never starts or connects to ioBroker.
describe('Save the cards of the tab "Intro" (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/intro.jsx')],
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
                    : '<!doctype html><html><body><script type="module" src="/fixture.js"></script></body></html>',
            );
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const { default: puppeteer } = await import('puppeteer');
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        page = await browser.newPage();
        page.on('pageerror', error => console.error('Browser fixture:', error.message));
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => window.saveCards);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    const save = (systemConfig, state) => page.evaluate((c, s) => window.saveCards(c, s), systemConfig, state);
    const link = { link: 'http://nas.local', name: 'NAS', enabled: true };

    it('keeps a new link when the shown instances changed too (#3899)', async () => {
        const written = await save(
            { common: { intro: [] }, native: { introLinks: [] } },
            { deactivated: ['admin.0'], introLinks: [link] },
        );
        assert.deepEqual(written, { common: { intro: ['admin.0'] }, native: { introLinks: [link] } });
    });

    it('writes nothing when nothing changed', async () => {
        const config = { common: { intro: ['admin.0'] }, native: { introLinks: [link] } };
        assert.equal(await save(config, { deactivated: ['admin.0'], introLinks: [link] }), null);
    });
});
