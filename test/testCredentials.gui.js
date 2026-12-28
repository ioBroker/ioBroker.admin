const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Credentials with a multiline key (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    const errors = [];

    const ID = 'system.credentials.google-service-account';
    const PLACEHOLDER = '__SOME_PASSWORD__';
    const KEY = '-----BEGIN PRIVATE KEY-----\nAAAA\nBBBB\n-----END PRIVATE KEY-----\n';
    const EMAIL = '#credential_clientEmail';
    const PRIVATE_KEY = 'textarea#credential_privateKey';

    const stored = () => ({
        _id: ID,
        type: 'config',
        common: { name: 'google' },
        native: {
            type: 'google',
            form: 'googleServiceAccount',
            version: 1,
            encryptedFields: ['privateKey'],
            clientEmail: 'test@example.iam.gserviceaccount.com',
            privateKey: PLACEHOLDER,
        },
    });
    const button = label => `xpath/.//button[contains(., "${label}") and not(@disabled)]`;
    const native = () => page.evaluate(() => window.credentials[0].native);
    const isMasked = () => page.$eval(PRIVATE_KEY, element => getComputedStyle(element).webkitTextSecurity === 'disc');
    const paste = text =>
        page.$eval(
            PRIVATE_KEY,
            (element, _text) => {
                element.focus();
                element.select();
                document.execCommand('insertText', false, _text);
            },
            text,
        );
    const dialogClosed = () => page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    const openStored = async () => {
        await page.evaluate(credentials => window.openCredentials(credentials), [stored()]);
        await (await page.waitForSelector('tbody button')).click();
        await page.waitForSelector(PRIVATE_KEY);
    };

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/credentials.jsx')],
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
        await page.waitForFunction(() => window.openCredentials);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
        assert.deepEqual(errors, []);
    });

    it('creates a Google service account and keeps the line breaks of the key', async () => {
        await page.evaluate(() => window.openCredentials([]));
        await (await page.waitForSelector('button[aria-label="add"]')).click();
        await (await page.waitForSelector('[role="dialog"] [role="combobox"]')).click();
        await (await page.waitForSelector('xpath/.//li[contains(., "Google Service Account")]')).click();
        await page.waitForFunction(() => !document.querySelector('[role="listbox"]'));
        await (await page.waitForSelector(button('Create'))).click();

        await page.waitForSelector(PRIVATE_KEY);
        await page.type(EMAIL, 'test@example.iam.gserviceaccount.com');
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'credential_privateKey');

        // Enter starts a new line, it neither closes the dialog nor gets lost
        await page.keyboard.type('first');
        await page.keyboard.press('Enter');
        await page.keyboard.type('second');
        assert.equal((await native()).privateKey, 'first\nsecond');

        await paste(KEY);
        const { type, form, encryptedFields, clientEmail, privateKey } = await native();
        assert.deepEqual(
            { type, form, encryptedFields, clientEmail, privateKey },
            {
                type: 'google',
                form: 'googleServiceAccount',
                encryptedFields: ['privateKey'],
                clientEmail: 'test@example.iam.gserviceaccount.com',
                privateKey: KEY,
            },
        );
    });

    it('turns the escaped line breaks of a JSON key file into real ones', async () => {
        await openStored();
        await paste(JSON.stringify(KEY).slice(1, -1));
        assert.equal((await native()).privateKey, KEY);
    });

    it('masks the key until the eye is clicked', async () => {
        await openStored();
        await paste(KEY);
        assert.equal(await isMasked(), true);
        await (await page.waitForSelector('button[aria-label="Show password"]')).click();
        await page.waitForSelector('button[aria-label="Hide password"]');
        assert.equal(await isMasked(), false);
    });

    it('does not overwrite a stored key by Enter', async () => {
        await openStored();
        await page.focus(PRIVATE_KEY);
        await page.keyboard.press('Enter');
        await dialogClosed();
        assert.equal((await native()).privateKey, PLACEHOLDER);
    });
});
