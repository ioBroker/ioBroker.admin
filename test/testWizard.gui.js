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

    /** Press "Finish" with these settings: what was written, where the wizard goes, and what is still chosen */
    const finish = async (options, settings) => {
        await page.evaluate(_options => window.openWizard(_options), {
            auth: true,
            licenseConfirmed: true,
            ...options,
        });
        // the new wizard has read the instance and taken over its settings: only then the steps have no license any more
        await page.waitForFunction(
            () => window.wizard?.adminInstance && !window.wizard.state.steps.includes('license'),
        );
        return page.evaluate(async _settings => {
            await new Promise(resolve => window.wizard.setState(_settings, resolve));
            await window.wizard.onClose();
            await new Promise(resolve => setTimeout(resolve, 50));
            const { secure, errorText } = window.wizard.state;
            return { written: window.written, closed: window.closedWith, secure, errorText };
        }, settings);
    };
    const own = { certPublic: 'ownPublic', certPrivate: 'ownPrivate' };
    const certificates = [
        { name: 'defaultPrivate', type: 'private' },
        { name: 'defaultPublic', type: 'public' },
    ];

    it('switches HTTPS on with the certificates that the instance already has (#3940)', async () => {
        const result = await finish({ native: own, certificates }, { secure: true });
        assert.equal(result.errorText, '');
        assert.deepEqual(result.written, [{ auth: true, secure: true, ...own }]);
        assert.match(result.closed[0], /^https:/);
    });

    it('keeps HTTPS when only the authentication is changed (#3940)', async () => {
        const result = await finish({ native: { ...own, secure: true } }, { auth: false });
        assert.equal(result.secure, true);
        assert.deepEqual(result.written, [{ auth: false, secure: true, ...own }]);
    });

    it('takes the certificates of the system if the instance has none', async () => {
        const result = await finish({ native: { certPublic: '', certPrivate: '' }, certificates }, { secure: true });
        assert.deepEqual(result.written, [
            { auth: true, secure: true, certPublic: 'defaultPublic', certPrivate: 'defaultPrivate' },
        ]);
    });

    it('switches HTTPS off only if there are no certificates at all', async () => {
        const result = await finish({ native: { certPublic: '', certPrivate: '' } }, { secure: true });
        assert.deepEqual([result.written, result.closed, result.secure], [[], [], false]);
        assert.ok(result.errorText);
    });

    /** Open the step with the adapters, and wait until they are shown */
    const openAdapters = async options => {
        await page.evaluate(_options => window.openWizard(_options), { auth: true, licenseConfirmed: true, ...options });
        await page.waitForFunction(
            () => window.wizard?.adminInstance && !window.wizard.state.steps.includes('license'),
        );
        await page.evaluate(() => window.wizard.setState({ activeStep: window.wizard.state.steps.indexOf('adapters') }));
        await page.waitForSelector('input[aria-label="Title of vis-2"]');
    };

    it('offers the adapter devices if it has no instance, and installs it', async () => {
        await openAdapters({ instances: ['web.0'] });
        await (await page.waitForSelector('input[aria-label="Title of devices"]')).click();
        await click('Install selected adapters (1)');
        await page.waitForFunction(() => window.commands.length);
        assert.deepEqual(await page.evaluate(() => window.commands), ['add devices']);
    });

    it('does not offer the adapter devices if the installer has added it', async () => {
        await openAdapters({ instances: ['web.0', 'devices.0'] });
        assert.equal(await page.$('input[aria-label="Title of devices"]'), null);
    });

    for (const auth of [false, true]) {
        it(`shows the setting of the instance if the setup was done already: ${auth}`, async () => {
            await openAuthentication({ auth, licenseConfirmed: true });
            assert.equal(await isOn(), auth);
        });
    }
});
