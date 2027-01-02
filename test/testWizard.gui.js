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

    for (const auth of [false, true]) {
        it(`shows the setting of the instance if the setup was done already: ${auth}`, async () => {
            await openAuthentication({ auth, licenseConfirmed: true });
            assert.equal(await isOn(), auth);
        });
    }

    describe('adapters', () => {
        /** Open the wizard at the step with the adapters */
        const openAdapters = async options => {
            await page.evaluate(_options => window.openWizard(_options), {
                auth: true,
                licenseConfirmed: true,
                ...options,
            });
            await page.waitForFunction(
                () => window.wizard?.adminInstance && !window.wizard.state.steps.includes('license'),
            );
            await page.evaluate(() =>
                window.wizard.setState(({ steps }) => ({ activeStep: steps.indexOf('adapters') })),
            );
            await page.waitForSelector('#devices-header');
        };
        const checked = () =>
            page.$$eval('.MuiAccordion-root', items =>
                Object.fromEntries(
                    items.map(item => {
                        const input = item.querySelector('input');
                        return [
                            item.querySelector('[id$="-header"]').id.replace('-header', ''),
                            `${input.checked}${input.disabled ? ' fixed' : ''}`,
                        ];
                    }),
                ),
            );
        const commands = () => page.evaluate(() => window.commands.map(({ cmd }) => cmd));
        const end = exitCode => page.evaluate(code => window.commands[window.commands.length - 1].done(code), exitCode);
        const waitForText = text => page.waitForFunction(_text => document.body.innerText.includes(_text), {}, text);
        const finishIsLocked = () =>
            page.$$eval('button', buttons => buttons.find(button => button.innerText === 'FINISH').disabled);
        const web = {
            _id: 'system.adapter.web.0',
            common: { name: 'web', enabled: true },
            native: { auth: false },
        };

        it('recommends "devices", and the last step waits until everything is installed', async () => {
            await openAdapters({ instances: [web] });
            assert.deepEqual([(await checked()).devices, (await checked())['vis-2']], ['true', 'false']);
            await (await page.$('#vis-2-header input')).click();
            await click('Install selected adapters (2)');

            await waitForText('Do not wait'.toUpperCase());
            assert.deepEqual(await commands(), ['add devices']);
            assert.equal(await finishIsLocked(), true);

            await end(0);
            await page.waitForFunction(() => window.commands.length === 2);
            assert.equal(await finishIsLocked(), true);
            await end(0);
            await page.waitForFunction(() => !document.querySelector('.MuiLinearProgress-indeterminate'));
            assert.equal(await finishIsLocked(), false);
            assert.deepEqual(await commands(), ['add devices', 'add vis-2']);
            // admin has a login, but web does not
            await waitForText('wizard web without login');

            await click('Finish');
            await page.waitForFunction(() => window.closedWith.length === 1);
        });

        it('names an adapter that could not be installed', async () => {
            await openAdapters();
            await click('Install selected adapters (1)');
            await waitForText('Do not wait'.toUpperCase());
            await end(25);
            await waitForText('wizard installation failed');
            assert.equal(await finishIsLocked(), false);
        });

        it('can be finished without waiting, then nothing more is installed', async () => {
            await openAdapters();
            await (await page.$('#vis-2-header input')).click();
            await click('Install selected adapters (2)');
            await click('Do not wait');
            await waitForText('wizard installation skipped');
            assert.equal(await finishIsLocked(), false);
            await end(0);
            assert.deepEqual(await commands(), ['add devices']);
        });

        it('does not install again what has an instance already', async () => {
            const devices = { _id: 'system.adapter.devices.0', common: { name: 'devices', enabled: true }, native: {} };
            await openAdapters({ instances: [devices, web] });
            assert.equal((await checked()).devices, 'true fixed');
            await click('Next');
            await page.waitForFunction(() => !document.querySelector('#devices-header'));
            assert.deepEqual(await commands(), []);
        });

        it('installs nothing if the user does not want it', async () => {
            await openAdapters();
            await (await page.$('#devices-header input')).click();
            await click('Next');
            await page.waitForFunction(() => !document.querySelector('#devices-header'));
            assert.deepEqual([await commands(), await finishIsLocked()], [[], false]);
        });
    });
});
