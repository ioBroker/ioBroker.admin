const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('QR code for the app on the tab "Intro" (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let errors;

    before(async () => {
        const modules = path.join(__dirname, '../src-admin/node_modules');
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/visuApp.jsx')],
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
        await page.waitForFunction(() => window.openIntro);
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

    const CARD = 'a[role="button"]';
    const CODE = '#visu-app-code svg';
    const PASSWORD = 'input[name="password"]';
    const text = () => page.$eval('[role="dialog"]', el => el.textContent);
    const open = async (webs, withAccount) => {
        await page.evaluate((_webs, _account) => window.openIntro(_webs, _account), webs, withAccount);
        await page.waitForSelector(CARD);
        await page.click(CARD);
        await page.waitForSelector('[role="dialog"]');
    };
    const gone = selector => page.waitForFunction(_selector => !document.querySelector(_selector), {}, selector);
    const skip = seconds =>
        page.evaluate(_seconds => {
            const now = Date.now.bind(Date);
            Date.now = () => now() + _seconds * 1_000;
        }, seconds);

    it('shows the code with one click, and hides it with the password of the account after 20 seconds', async () => {
        await open([{}], true);
        await page.waitForSelector(CODE);
        assert.match(await text(), /http:\/\/192\.168\.1\.10:8082/);
        assert.match(await text(), /user@example\.com \(iot\.0\)/);
        assert.match(await text(), /disappears in (20|19) s/);
        assert.doesNotMatch(await text(), /cloudSecret/);
        await skip(17);
        await new Promise(resolve => setTimeout(resolve, 600));
        assert.ok(await page.$(CODE));
        await skip(3);
        await gone(CODE);
        // and shows it again
        await page.click('[role="dialog"] button[type="submit"]');
        await page.waitForSelector(CODE);
    });

    it('asks for the password if the web instance has a login, and again after the code is hidden', async () => {
        await open([{ auth: true }], false);
        await page.waitForSelector(PASSWORD);
        assert.equal(await page.$(CODE), null);
        await page.waitForFunction(() => document.querySelector('input[name="username"]').value === 'admin');
        assert.equal(await page.$eval('button[type="submit"]', el => el.disabled), true);
        await page.type(PASSWORD, 'localSecret');
        await page.keyboard.press('Enter');
        await page.waitForSelector(CODE);
        assert.equal(await page.$(PASSWORD), null);
        await skip(21);
        await gone(CODE);
        assert.equal(await page.$eval(PASSWORD, el => el.value), '');
    });

    it('does not hide a code without a password', async () => {
        await open([{}], false);
        await page.waitForSelector(CODE);
        assert.doesNotMatch(await text(), /disappears/);
        assert.match(await text(), /No account of iobroker\.pro/);
        await skip(60);
        await new Promise(resolve => setTimeout(resolve, 600));
        assert.ok(await page.$(CODE));
    });

    it('lets choose between several web instances', async () => {
        await open([{}, { auth: true }], false);
        await page.waitForSelector('[role="dialog"] [role="combobox"]');
        assert.equal(await page.$(PASSWORD), null);
        await page.click('[role="dialog"] [role="combobox"]');
        await page.waitForSelector('[role="option"]:nth-child(2)');
        await page.click('[role="option"]:nth-child(2)');
        await page.waitForSelector(PASSWORD);
    });

    it('is not shown without a web instance and an account', async () => {
        await page.evaluate(() => window.openIntro([], false));
        await page.waitForSelector('.MuiFab-root');
        assert.equal(await page.$(CARD), null);
    });

    it('can be switched off like the other cards', async () => {
        await page.evaluate(() => window.openIntro([{}], false));
        await page.waitForSelector(CARD);
        await page.click('.MuiFab-root');
        await page.waitForSelector('.MuiCard-root .MuiIconButton-root');
        await page.click('.MuiCard-root .MuiIconButton-root');
        await page.waitForSelector('.MuiFab-root:nth-of-type(2):not([disabled])');
        await page.$$eval('.MuiFab-root', buttons => buttons[1].click());
        await page.waitForFunction(() => window.saved);
        assert.deepEqual(await page.evaluate(() => window.saved.common.intro), ['visuApp_']);

        await page.evaluate(() => window.openIntro([{}], false, ['visuApp_']));
        await page.waitForFunction(() => document.querySelectorAll('.MuiFab-root').length === 1);
        assert.equal(await page.$(CARD), null);
    });
});
