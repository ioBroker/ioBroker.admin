const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Host base settings (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    const errors = [];

    const database = (options = {}) => ({
        type: 'redis',
        host: ['10.0.0.1', '10.0.0.2', '10.0.0.3'],
        port: [26379, 26380, 26381],
        sentinelName: 'iobroker',
        connectTimeout: 5000,
        writeFileInterval: 5000,
        dataDir: '',
        options: {
            auth_pass: 'secret',
            retry_max_delay: 5000,
            retry_max_count: 19,
            db: 0,
            family: 0,
            sentinelPassword: 'guard',
        },
        backup: { disabled: false, files: 24, hours: 48, period: 120, path: '', '// files': 'a comment' },
        jsonlOptions: {
            autoCompress: { sizeFactor: 2, sizeFactorMinimumSize: 25000 },
            ignoreReadErrors: false,
            throttleFS: { intervalMs: 60000, maxBufferedCommands: 100 },
        },
        noFileCache: false,
        ...options,
    });
    const settings = () => ({
        system: {
            memoryLimitMB: 0,
            hostname: 'test',
            statisticsInterval: 15000,
            checkDiskInterval: 300000,
            instanceStartInterval: 2000,
            compact: false,
            allowShellCommands: false,
            memLimitWarn: 100,
            memLimitError: 50,
            noChmod: false,
            fence: true,
            dbLossTimeout: 30000,
        },
        multihostService: { enabled: true, secure: true, password: 'encrypted:pw', persist: true, pairing: true },
        objects: database(),
        states: database({ maxQueue: 500 }),
        log: { level: 'info', maxDays: 7, noStdout: true, transport: {}, colorize: false },
        plugins: {},
        dnsResolution: 'verbatim',
        dataDir: '../../iobroker-data/',
    });

    const button = label => `xpath/.//button[contains(., "${label}") and not(@disabled)]`;
    /** The field of the open tab with this label */
    const field = label =>
        `xpath/.//div[contains(@class, "MuiFormControl-root")][label[contains(., "${label}")]]//input`;
    const checkbox = label => `xpath/.//label[contains(., "${label}")]//input[@type="checkbox"]`;
    const open = async (config, tab) => {
        await page.evaluate(_config => {
            window.written = null;
            window.openDialog(_config);
        }, config);
        await (await page.waitForSelector(`#${tab}-tab`)).click();
    };
    const replace = async (label, text) => {
        const input = await page.waitForSelector(field(label));
        await input.focus();
        await page.keyboard.down('Control');
        await page.keyboard.press('KeyA');
        await page.keyboard.up('Control');
        await page.keyboard.type(text);
    };
    const selectType = async type => {
        const select = `xpath/.//div[contains(@class, "MuiFormControl-root")][label[text()="Type"]]//*[@role="combobox"]`;
        await (await page.waitForSelector(select)).click();
        await (await page.waitForSelector(`xpath/.//li[@role="option"][text()="${type}"]`)).click();
        await page.waitForFunction(() => !document.querySelector('[role="listbox"]'));
    };
    const valueOf = async label => (await page.waitForSelector(field(label))).evaluate(input => input.value);
    const save = async () => {
        await (await page.waitForSelector(button('Save'))).click();
        await page.waitForFunction(() => window.written);
        const written = await page.evaluate(() => window.written);
        // the question whether to restart the controller: the dialog closes then
        await (await page.waitForSelector(button('No restart'))).click();
        await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
        return written;
    };

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/baseSettings.jsx')],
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
        page.setDefaultTimeout(6000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setViewport({ width: 1200, height: 900 });
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => window.openDialog);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
        assert.deepEqual(errors, []);
    });

    for (const name of ['objects', 'states']) {
        it(`keeps the Sentinels and what the dialog does not show: ${name}`, async () => {
            const config = settings();
            await open(config, name);
            assert.equal(await valueOf('Bind IP address'), '10.0.0.1,10.0.0.2,10.0.0.3');
            assert.equal(await valueOf('Port'), '26379,26380,26381');
            await replace('password', 'changed');
            config[name].options.auth_pass = 'changed';
            assert.deepEqual(await save(), config);
        });

        it(`stores the hosts of a Redis as a list when several are typed: ${name}`, async () => {
            const config = settings();
            config[name].host = '10.0.0.9';
            config[name].port = 26379;
            await open(config, name);
            await replace('Bind IP address', '10.0.0.7, 10.0.0.8');
            assert.equal(await valueOf('Bind IP address'), '10.0.0.7, 10.0.0.8', 'the text stays as it is typed');
            config[name].host = ['10.0.0.7', '10.0.0.8'];
            assert.deepEqual(await save(), config);
        });
    }

    for (const name of ['objects', 'states']) {
        it(`returns to the Sentinels when another type was selected by mistake: ${name}`, async () => {
            const config = settings();
            await open(config, name);
            await selectType('JSON Lines');
            await (await page.waitForSelector(button('Ok'))).click();
            await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length === 1);
            // the tab is built again from what was changed
            await (await page.waitForSelector('#system-tab')).click();
            await (await page.waitForSelector(`#${name}-tab`)).click();
            await selectType('Redis');
            assert.equal(await valueOf('Port'), '26379,26380,26381');
            await replace('password', 'changed');
            config[name].options.auth_pass = 'changed';
            assert.deepEqual(await save(), config);
        });
    }

    it('takes over what does not depend on the type of the database', async () => {
        const config = settings();
        config.states.host = '10.0.0.9';
        await open(config, 'states');
        await selectType('JSON Lines');
        await (await page.waitForSelector(button('Ok'))).click();
        await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length === 1);
        const { states } = await save();
        assert.equal(states.type, 'jsonl');
        assert.equal(states.port, 9000);
        assert.equal(states.maxQueue, 500);
        assert.ok(!('sentinelPassword' in states.options), 'it belongs to the connection to Redis');
    });

    it('changes a single Sentinel to a Redis: the comma tells them apart', async () => {
        const config = settings();
        config.objects.host = ['10.0.0.9'];
        config.objects.port = 26379;
        await open(config, 'objects');
        assert.equal(await valueOf('Bind IP address'), '10.0.0.9,');
        await replace('password', 'changed');
        config.objects.options.auth_pass = 'changed';
        assert.deepEqual(await save(), config);

        await open(config, 'objects');
        await replace('Bind IP address', '10.0.0.8');
        config.objects.host = '10.0.0.8';
        assert.deepEqual(await save(), config);
    });

    it('keeps the settings of the log that the dialog does not show', async () => {
        const config = settings();
        await open(config, 'log');
        await (await page.waitForSelector(checkbox('No output to stdout'))).click();
        config.log.noStdout = false;
        assert.deepEqual(await save(), config);
    });

    it('keeps a unix socket: its port is 0', async () => {
        const config = settings();
        config.objects.host = '/var/run/redis.sock';
        config.objects.port = 0;
        await open(config, 'objects');
        await replace('password', 'changed');
        config.objects.options.auth_pass = 'changed';
        assert.deepEqual(await save(), config);
    });

    it('takes an old password over into the options, so that it can be changed', async () => {
        const config = settings();
        delete config.objects.options.auth_pass;
        config.objects.pass = 'old';
        await open(config, 'objects');
        await replace('password', 'new');
        const { objects } = await save();
        assert.equal(objects.options.auth_pass, 'new');
        assert.ok(!('pass' in objects), 'js-controller would still take it for an empty password');
    });

    it('keeps the settings of the system that the dialog does not show', async () => {
        const config = settings();
        await open(config, 'system');
        await (await page.waitForSelector(checkbox('Compact mode'))).click();
        config.system.compact = true;
        assert.deepEqual(await save(), config);
    });

    it('keeps the settings of the multi-host service that the dialog does not show', async () => {
        const config = settings();
        await open(config, 'multihost');
        await page.waitForFunction(() => document.querySelector('input[type="password"]')?.value === 'pw');
        await (await page.waitForSelector(checkbox('Allow slave connections'))).click();
        config.multihostService.enabled = false;
        assert.deepEqual(await save(), config);
    });
});
