const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Icons of hosts, categories, users and groups (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let errors;

    before(async () => {
        const modules = path.join(__dirname, '../src-admin/node_modules');
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/entityIcons.jsx')],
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
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => window.showHosts);
    });

    afterEach(async () => {
        await page.close();
        assert.deepEqual(errors, []);
    });

    after(async () => {
        await browser?.close();
        server?.close();
    });

    /** The pictures in an element by their color (an SVG is drawn inline), `fallback` for the general icon */
    const pictures = selector =>
        page.$$eval(`${selector} [data-entity-icon]`, icons =>
            icons.map(icon =>
                icon.querySelector('.MuiSvgIcon-root')
                    ? 'fallback'
                    : icon.querySelector('rect')?.getAttribute('fill') || icon.innerHTML,
            ),
        );

    it('shows the picture of a host, else the general icon', async () => {
        await page.evaluate(() => window.showHosts());
        await page.waitForSelector('#id rect');
        await page.waitForFunction(() => window.brokenShown && document.querySelector('#broken .MuiSvgIcon-root'));
        assert.deepEqual(await pictures('#id'), ['red']);
        assert.deepEqual(await pictures('#broken'), ['fallback'], 'a picture that cannot be loaded');
        assert.deepEqual(await pictures('#offline'), ['fallback'], 'the hosts cannot be read');
        assert.deepEqual(await pictures('#noEnumPicture'), ['fallback']);
    });

    it('puts the hosts with their pictures at the place in the translated text', async () => {
        await page.evaluate(() => window.showHosts());
        await page.waitForSelector('#list rect');
        assert.equal(await page.$eval('#list', el => el.textContent), 'Is updated on: nuc (1.2.3), pi now');
        assert.deepEqual(await pictures('#list'), ['red', 'fallback']);
    });

    for (const [type, color] of Object.entries({ user: 'green', group: 'blue', enum: 'teal' })) {
        it(`shows what is deleted with its picture: ${type}`, async () => {
            await page.evaluate(name => window.showDelete(name), type);
            await page.waitForSelector('.MuiDialog-root [data-entity-icon]');
            assert.deepEqual(await pictures('.MuiDialog-root'), [color]);
        });
    }
});
