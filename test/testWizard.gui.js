const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Wizard of the first start (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    const errors = [];

    const click = async label =>
        (await page.waitForSelector(`xpath/.//button[normalize-space(.)="${label}" and not(@disabled)]`)).click();

    /** Go through the wizard up to the step with the authentication */
    const openAuthentication = async options => {
        await page.evaluate(_options => window.openWizard(_options), options);
        await click('Start wizard');
        if (!options.licenseConfirmed) {
            await (await page.waitForSelector('input[type="checkbox"]')).click();
            await click('Agree');
        }
        await page.waitForFunction(() => document.querySelectorAll('input[type="password"]').length === 2);
        for (const input of await page.$$('input[type="password"]')) {
            await input.type('Test-pass-1');
        }
        await click('Set administrator password');
        await page.waitForSelector('input[role="switch"], .MuiSwitch-input');
    };
    const isOn = () => page.$eval('.MuiSwitch-input', input => input.checked);

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/wizard.jsx')],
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
        page = await browser.newPage();
        page.setDefaultTimeout(6000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setViewport({ width: 1200, height: 900 });
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => window.openWizard);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
        assert.deepEqual(errors, []);
    });

    it('proposes the authentication at the first setup, and it can be turned off', async () => {
        await openAuthentication({ auth: false, licenseConfirmed: false });
        assert.equal(await isOn(), true);

        await (await page.$('.MuiSwitch-input')).click();
        assert.equal(await isOn(), false);
        // the decision stays when the step is visited again
        await click('Next');
        await page.waitForFunction(() => !document.querySelector('.MuiSwitch-input'));
        await click('Back');
        await page.waitForSelector('.MuiSwitch-input');
        assert.equal(await isOn(), false);
    });

    for (const auth of [false, true]) {
        it(`shows the setting of the instance if the setup was done already: ${auth}`, async () => {
            await openAuthentication({ auth, licenseConfirmed: true });
            assert.equal(await isOn(), auth);
        });
    }
});
