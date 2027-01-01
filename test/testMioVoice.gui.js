const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { build } = require('esbuild');
const { require: requireTs } = require('tsx/cjs/api');
const { VoiceServer } = requireTs('../src/lib/health/voiceServer.ts', __filename);

/** A self-signed certificate for the HTTPS page, made by node-forge (it comes with adapter-core) */
function makeCertificate() {
    const forge = require('node-forge');
    const keys = forge.pki.rsa.generateKeyPair(2048);
    const cert = forge.pki.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = '01';
    cert.validity.notBefore = new Date(Date.now() - 60_000);
    cert.validity.notAfter = new Date(Date.now() + 86_400_000);
    const attrs = [{ name: 'commonName', value: 'mio.test' }];
    cert.setSubject(attrs);
    cert.setIssuer(attrs);
    cert.sign(keys.privateKey, forge.md.sha256.create());
    return { key: forge.pki.privateKeyToPem(keys.privateKey), cert: forge.pki.certificateToPem(cert) };
}

function freePort() {
    return new Promise(resolve => {
        const server = net.createServer().listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

/**
 * The tab of Mio before its page loads: the speech recognition "hears" what the test says, one phrase after another,
 * then silence, and the voice says the text in a moment. Headless Chrome has no microphone
 */
function fakeVoice() {
    window.phrases = ['Wie geht es Mio?'];
    window.spoken = [];
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
        start() {
            setTimeout(() => {
                const phrase = window.phrases.shift();
                if (phrase) {
                    const result = [{ transcript: phrase }];
                    result.isFinal = true;
                    this.onresult({ resultIndex: 0, results: [result] });
                } else {
                    this.onerror({ error: 'no-speech' });
                }
                this.onend();
            }, 100);
        }
        stop() {}
    };
    Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
            speak: utterance => {
                window.spoken.push(utterance.text);
                // `holdSpeech`: it talks until it is stopped
                if (window.holdSpeech) {
                    window.held = utterance;
                } else {
                    setTimeout(() => utterance.onend(), 50);
                }
            },
            cancel() {
                const utterance = window.held;
                window.held = null;
                utterance?.onerror({ error: 'interrupted' });
            },
            getVoices: () => [],
        },
    });
}

describe('Talking with Mio when admin runs over HTTP (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let page;
    let voice;
    let port;
    let files;
    const errors = [];
    const click = async (where, label) => {
        const [button] = await where.$$(`xpath/.//button[contains(., "${label}")]`);
        assert.ok(button, `button "${label}"`);
        await button.click();
    };

    before(async () => {
        // the page of Mio, as the build makes it
        files = fs.mkdtempSync(path.join(os.tmpdir(), 'mio-voice-'));
        await build({
            entryPoints: { voice: path.join(__dirname, '../src-admin/src/components/SystemHealth/voiceMode/page.tsx') },
            bundle: true,
            minify: true,
            format: 'iife',
            outdir: files,
            define: { 'process.env.NODE_ENV': '"production"' },
            logLevel: 'warning',
        });
        const adapter = {
            config: { bind: '127.0.0.1' },
            log: { debug() {}, info() {}, warn() {}, error() {} },
            getCertificatesAsync: async () => [makeCertificate(), false],
        };
        voice = new VoiceServer(adapter, files);
        port = await voice.start(await freePort());

        const bundle = await build({
            entryPoints: [path.join(__dirname, 'fixtures/healthPage.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            alias: {
                ...Object.fromEntries(
                    ['react', 'react-dom', '@mui/material'].map(name => [
                        name,
                        path.join(__dirname, '../src-admin/node_modules', name),
                    ]),
                ),
                '@/helpers/pushRequest': path.join(__dirname, 'fixtures/pushRequestStub.js'),
                'node:crypto': path.join(__dirname, 'fixtures/cryptoStub.js'),
            },
            define: { 'process.env.NODE_ENV': '"production"' },
            minify: true,
        });
        const { default: puppeteer } = await import('puppeteer');
        browser = await puppeteer.launch({
            headless: true,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                // admin over plain HTTP on a host name: not a secure context, unlike localhost
                '--host-resolver-rules=MAP mio.test 127.0.0.1',
                // the self-signed certificate of the test, as the user accepts the one of ioBroker
                '--ignore-certificate-errors',
                // a microphone for the level of the voice mode
                '--use-fake-ui-for-media-stream',
                '--use-fake-device-for-media-stream',
            ],
        });
        // the tab of Mio gets the fake voice before its page loads
        browser.on('targetcreated', async target => {
            if (target.type() === 'page' && target.opener()) {
                const tab = await target.page();
                await tab.evaluateOnNewDocument(fakeVoice);
                tab.on('pageerror', error => errors.push(`tab: ${error.message}`));
                await page.evaluate(() => (window.tabPrepared = true));
            }
        });
        page = await browser.newPage();
        page.setDefaultTimeout(10_000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setRequestInterception(true);
        page.on('request', request =>
            request.url().startsWith('http://mio.test/')
                ? request.respond({
                      status: 200,
                      contentType: 'text/html',
                      body: '<!doctype html><html><body><div id="root"></div></body></html>',
                  })
                : request.continue(),
        );
        await page.goto('http://mio.test/');
        const css = bundle.outputFiles.find(file => file.path.endsWith('.css'));
        if (css) {
            await page.addStyleTag({ content: css.text });
        }
        await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
    });

    after(async () => {
        await browser?.close();
        voice?.stop();
        if (files) {
            fs.rmSync(files, { recursive: true, force: true });
        }
        assert.deepEqual(errors, []);
    });

    it('offers the HTTPS page of Mio, which talks through admin', async () => {
        assert.equal(await page.evaluate(() => window.isSecureContext), false);
        await page.evaluate(serverPort => {
            window.backend.mio = async message => {
                if (message.cmd === 'server') {
                    // the admin adapter needs a moment to start the server, the tab is open meanwhile: the test
                    // gives it the fake voice then
                    while (!window.tabPrepared) {
                        await new Promise(resolve => setTimeout(resolve, 50));
                    }
                    return { port: serverPort };
                }
                return { answer: 'Mir geht es **gut**, danke!', fixes: [] };
            };
        }, port);
        // the microphone at Mio: admin may not use it, Mio offers his page
        await page.waitForSelector('button[aria-label="Mit Mio sprechen"]');
        await page.click('button[aria-label="Mit Mio sprechen"]');
        await page.waitForFunction(() => document.body.textContent.includes('ohne HTTPS'));
        assert.equal(await page.$('.mio-vm'), null, 'no voice mode above admin');
        assert.deepEqual(await page.evaluate(() => window.backend.mioSent), [], 'no server before the click');
        await click(page, 'Mio mit HTTPS öffnen');

        // the tab is the HTTPS page of Mio, a secure context
        const target = await browser.waitForTarget(t => t.url().includes('/mio-voice'));
        const tab = await target.page();
        tab.setDefaultTimeout(10_000);
        assert.equal(new URL(tab.url()).port, String(port));
        await tab.waitForSelector('.mio-vm-mio');
        assert.equal(await tab.evaluate(() => window.isSecureContext), true);
        assert.equal(await tab.evaluate(() => document.title), 'Mit Mio sprechen');
        assert.equal(await tab.evaluate(() => document.documentElement.lang), 'de');
        // admin tells that Mio talks there
        await page.waitForFunction(
            () => document.body.textContent.includes('Das Gespräch mit Mio findet auf seiner eigenen Seite statt.'),
            { polling: 100 },
        );

        // a tap on Mio: he listens, asks through admin and says the answer
        await tab.click('.mio-vm-mio');
        // admin is in the background now: its page gets no animation frames, the waits there poll
        await page.waitForFunction(() => window.backend.mioSent.some(message => message.cmd === 'ask'), {
            polling: 100,
        });
        const sent = await page.evaluate(() => window.backend.mioSent);
        assert.deepEqual(
            sent.map(message => message.cmd),
            ['server', 'ask'],
        );
        assert.equal(sent[1].text, 'Wie geht es Mio?');
        assert.equal(sent[1].lang, 'de');
        assert.match(sent[1].context, /^Score \d+ of 100/);
        await tab.waitForFunction(() => window.spoken.includes('Mir geht es gut, danke!'));
        assert.equal(
            await tab.evaluate(() => document.querySelector('.mio-vm-answer').textContent),
            'Mir geht es gut, danke!',
        );
        // then it listens on, hears nothing and waits for a tap
        await tab.waitForSelector('.mio-vm-mio.mio-vm-idle');

        // a long answer: Mio reads only its beginning, the captions show all, and the stop button ends it at once
        await page.evaluate(() => {
            const sentence = 'Das ist ein Satz einer langen Antwort, die viel zu lang zum Vorlesen ist. ';
            window.backend.mio = async () => ({ answer: sentence.repeat(15), fixes: [] });
        });
        await tab.evaluate(() => {
            window.holdSpeech = true;
            window.phrases = ['Erzähl mir alles'];
        });
        await tab.click('.mio-vm-mio');
        await tab.waitForSelector('button.mio-vm-stop[aria-label="Sprechen anhalten"]');
        const said = await tab.evaluate(() => window.spoken.at(-1));
        assert.ok(said.length <= 350 && said.endsWith('.'), said);
        assert.ok((await tab.$eval('.mio-vm-answer', el => el.textContent.length)) > 1000, 'all in the captions');
        await tab.click('button.mio-vm-stop');
        await tab.waitForSelector('.mio-vm-mio.mio-vm-idle');
        assert.equal(await tab.$('button.mio-vm-stop'), null);
        assert.equal(await tab.evaluate(() => window.held), null, 'the voice is quiet');

        // back in admin: ending the conversation there closes the tab
        await page.bringToFront();
        await click(page, 'Gespräch beenden');
        await page.waitForFunction(() => !document.body.textContent.includes('Das Gespräch mit Mio'), { polling: 100 });
        await new Promise(resolve => setTimeout(resolve, 300));
        assert.equal(tab.isClosed(), true);
    });

    it('refuses to work for a page of another host, or without admin', async () => {
        // the text is in the language of the browser
        for (const [origin, language, text, lang] of [
            ['http://evil.example', 'en-US', /Health page of admin/, 'en'],
            ['http://mio.test', 'en-US', /Health page of admin/, 'en'],
            ['http://mio.test', 'de-AT', /„Gesundheit“ von admin/, 'de'],
            ['http://mio.test', 'zh-TW', /“健康”页面/, 'zh-cn'],
            ['http://mio.test', 'sv', /Health page of admin/, 'en'],
        ]) {
            const other = await browser.newPage();
            await other.evaluateOnNewDocument(value => {
                Object.defineProperty(navigator, 'language', { get: () => value });
            }, language);
            await other.goto(`https://mio.test:${port}/mio-voice?origin=${encodeURIComponent(origin)}`);
            await other.waitForSelector('.mio-vm-status');
            assert.match(await other.evaluate(() => document.body.textContent), text);
            assert.equal(await other.evaluate(() => document.documentElement.lang), lang);
            assert.equal(await other.$('.mio-vm-mio'), null);
            await other.close();
        }
    });
});
