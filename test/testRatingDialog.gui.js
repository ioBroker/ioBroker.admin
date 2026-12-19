const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure, but sends no rating: the fixture fakes the rating server
describe('Rating dialog (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let url;
    const errors = [];
    const comment = 'input[maxlength="200"]';
    const text = () => page.evaluate(() => document.body.textContent);
    const votes = () => page.evaluate(() => window.votes);
    const click = async label => {
        const [button] = await page.$$(`xpath/.//*[self::button or self::a][contains(., "${label}")]`);
        assert.ok(button, `button "${label}"`);
        await button.click();
    };

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/ratingDialog.jsx')],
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
        url = `http://127.0.0.1:${server.address().port}`;
        const { default: puppeteer } = await import('puppeteer');
        // like the other GUI tests: the runners of GitHub (Ubuntu 24.04) allow no sandbox of Chrome
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        page = await browser.newPage();
        page.setDefaultTimeout(6000);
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

    beforeEach(async () => {
        await page.goto(url);
        await page.waitForSelector(comment);
        // four stars; the button "Rate" waits for the ratings of the server
        await page.evaluate(() => document.querySelector('input[name="hue"][value="4"]').click());
        await page.waitForSelector('xpath/.//button[contains(., "Rate") and not(@disabled)]');
    });

    it('sends a comment that is no question at once', async () => {
        await page.type(comment, 'Works fine with two bridges');
        assert.ok(!(await text()).includes('This looks like a question'));
        await click('Rate');
        await page.waitForFunction(() => window.dialogClosed === 1);
        assert.deepEqual(
            (await votes()).map(vote => [vote.adapter, vote.version, vote.rating, vote.comment]),
            [['hue', '3.9.0', 4, 'Works fine with two bridges']],
        );
    });

    it('points to the forum and the issues before a question is sent, and sends it only when asked to', async () => {
        await page.type(comment, 'How do I add a second bridge?');
        await page.waitForFunction(() => document.body.textContent.includes('This looks like a question'));
        assert.ok((await text()).includes('Better report a problem on GitHub'));
        const links = await page.$$eval('a', nodes => nodes.map(node => [node.textContent, node.href]));
        assert.deepEqual(links, [
            ['Ask in the forum', 'https://forum.iobroker.net/'],
            ['Open an issue', 'https://github.com/iobroker-community-adapters/iobroker.hue/issues'],
        ]);

        // the question first, nothing is sent
        await click('Rate');
        await page.waitForFunction(() => document.body.textContent.includes('A question in a rating?'));
        const askText = await page.$$eval('[role="dialog"]', nodes =>
            nodes.map(node => node.textContent).find(content => content.includes('A question in a rating?')),
        );
        assert.ok(askText.includes('Better report a problem on GitHub'));
        assert.deepEqual(await votes(), []);
        await click('Back');
        await page.waitForFunction(() => !document.body.textContent.includes('A question in a rating?'));
        assert.deepEqual(await votes(), []);

        await click('Rate');
        await click('Send the rating anyway');
        await page.waitForFunction(() => window.dialogClosed === 1);
        assert.deepEqual(
            (await votes()).map(vote => vote.comment),
            ['How do I add a second bridge?'],
        );
    });
});
