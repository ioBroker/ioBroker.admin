const assert = require('node:assert/strict');
const net = require('node:net');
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
 * The speech recognition of the browser in the window of the microphone: it "hears" a question. Headless Chrome has
 * no microphone
 */
function fakeRecognition() {
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
        start() {
            setTimeout(() => {
                const result = [{ transcript: 'Wie geht es Mio?' }];
                result.isFinal = true;
                this.onresult({ resultIndex: 0, results: [result] });
                this.onend();
            }, 100);
        }
        stop() {}
    };
}

describe('Talking with Mio when admin runs over HTTP (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let page;
    let voice;
    let port;
    const errors = [];

    before(async () => {
        const adapter = {
            config: { bind: '127.0.0.1' },
            log: { debug() {}, info() {}, warn() {}, error() {} },
            getCertificatesAsync: async () => [makeCertificate(), false],
        };
        voice = new VoiceServer(adapter);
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
            ],
        });
        // the window of the microphone gets the fake speech recognition before its page loads
        browser.on('targetcreated', async target => {
            if (target.type() === 'page' && target.opener()) {
                const popup = await target.page();
                await popup.evaluateOnNewDocument(fakeRecognition);
                popup.on('pageerror', error => errors.push(`popup: ${error.message}`));
                await page.evaluate(() => (window.popupPrepared = true));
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
        assert.deepEqual(errors, []);
    });

    it('opens the HTTPS page of admin for the microphone and answers what it heard', async () => {
        assert.equal(await page.evaluate(() => window.isSecureContext), false);
        await page.evaluate(serverPort => {
            window.spoken = [];
            Object.defineProperty(window, 'speechSynthesis', {
                configurable: true,
                value: { speak: utterance => window.spoken.push(utterance.text), cancel() {}, getVoices: () => [] },
            });
            window.backend.mio = async message => {
                if (message.cmd === 'server') {
                    // as the admin adapter needs a moment to start the server, the window is open meanwhile: the
                    // test gives it the fake speech recognition then
                    while (!window.popupPrepared) {
                        await new Promise(resolve => setTimeout(resolve, 50));
                    }
                    return { port: serverPort };
                }
                return { answer: 'Mir geht es gut, danke!', fixes: [] };
            };
        }, port);
        await page.waitForSelector('button[aria-label="Mit Mio sprechen"]');
        await page.click('button[aria-label="Mit Mio sprechen"]');

        // the window of the microphone heard the question, the page asked Mio
        await page.waitForFunction(() => window.backend.mioSent.some(message => message.cmd === 'ask'));
        const sent = await page.evaluate(() => window.backend.mioSent);
        assert.deepEqual(
            sent.map(message => message.cmd),
            ['server', 'ask'],
        );
        assert.equal(sent[1].text, 'Wie geht es Mio?');
        await page.waitForFunction(() => document.body.textContent.includes('Mir geht es gut, danke!'));
        assert.ok(await page.evaluate(() => document.body.textContent.includes('Du: Wie geht es Mio?')));
        assert.deepEqual(await page.evaluate(() => window.spoken), ['Mir geht es gut, danke!']);

        // the window is the HTTPS page, a secure context, and shows the answer too
        const target = await browser.waitForTarget(t => t.url().includes('/mio-voice'));
        const popup = await target.page();
        assert.equal(new URL(popup.url()).port, String(port));
        assert.equal(await popup.evaluate(() => window.isSecureContext), true);
        await popup.waitForFunction(() => document.getElementById('answer').textContent === 'Mir geht es gut, danke!');
        assert.equal(await popup.evaluate(() => document.title), 'Mit Mio sprechen');

        // ending the conversation closes the window
        await page.click('button[aria-label="Gespräch beenden"]');
        await page.waitForFunction(() => !document.querySelector('input[aria-label="Frag Mio..."]'));
        await new Promise(resolve => setTimeout(resolve, 300));
        assert.equal(popup.isClosed(), true);
    });

    it('refuses to work for a page of another host', async () => {
        const other = await browser.newPage();
        await other.goto(
            `https://mio.test:${port}/mio-voice?origin=${encodeURIComponent('http://evil.example')}&lang=de`,
        );
        assert.match(await other.evaluate(() => document.getElementById('status').textContent), /system status/);
        assert.equal(await other.evaluate(() => document.getElementById('talk').disabled), true);
        await other.close();
    });
});
