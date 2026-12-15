const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');

describe('System health in Admin (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let page;
    const pet = 'button[aria-label="Mio streicheln"]';
    const errors = [];

    before(async () => {
        const bundle = await build({
            entryPoints: [path.join(__dirname, 'fixtures/systemHealth.jsx')],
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
                '@/helpers/stateUsages': path.join(__dirname, 'fixtures/stateUsagesStub.js'),
            },
            define: { 'process.env.NODE_ENV': '"production"' },
            minify: true,
        });
        const { default: puppeteer } = await import('puppeteer');
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        page = await browser.newPage();
        page.setDefaultTimeout(6000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setRequestInterception(true);
        page.on('request', request =>
            request.respond({
                status: 200,
                contentType: 'text/html',
                body: '<!doctype html><html><body><div id="root"></div></body></html>',
            }),
        );
        await page.goto('http://localhost/');
        await page.addStyleTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.css')).text });
        await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
    });
    after(async () => {
        await browser?.close();
        assert.deepEqual(errors, []);
    });

    /** Waits for the number on the menu entry "Health" */
    const count = (value, error) =>
        page.waitForFunction((c, e) => window.count === c && window.error === e, {}, value, error);
    /** Changes a value as the health page does */
    const store = (key, value) =>
        page.evaluate(
            (k, v) => {
                localStorage.setItem(k, v);
                window.dispatchEvent(new CustomEvent('SystemHealth.list', { detail: k }));
            },
            key,
            value,
        );

    it('reacts to keyboard input, tracks live failures and respects per-issue mute and ignore', async () => {
        const clickText = text =>
            page.evaluate(
                label => [...document.querySelectorAll('button')].find(el => el.textContent === label).click(),
                text,
            );

        await page.waitForSelector(pet);
        await count(0, false);
        await page.evaluate(() => window.visMode('daemon'));
        await page.waitForSelector('.mio-alert');
        const text = await page.evaluate(() => document.querySelector('[role=status]').textContent);
        assert.match(text, /vis\.0.*daemon.*once/);
        assert.doesNotMatch(text, /läuft nicht/);
        // the number on the menu entry "Health"
        await count(1, true);
        await page.evaluate(() => window.visMode('once'));
        await page.waitForSelector('.mio-sitting');
        await count(0, false);
        await page.focus(pet);
        await page.keyboard.press('Enter');
        await page.waitForSelector('.mio-happy');
        await page.waitForSelector('.mio-sitting');
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.setViewport({ width: 320, height: 560 });
        await page.evaluate(() => {
            window.draw('dark');
            window.running(false);
        });
        await page.waitForSelector('.mio-alert');
        assert.equal(
            await page.evaluate(() => document.getAnimations().filter(a => a.animationName?.startsWith('mio-')).length),
            0,
        );
        assert.ok(await page.evaluate(() => document.querySelector('[role=status]').textContent.includes('hue.0')));
        assert.ok(
            await page.evaluate(() =>
                [...document.querySelectorAll('button')].every(button => {
                    const rect = button.getBoundingClientRect();
                    return rect.left >= 0 && rect.right <= window.innerWidth;
                }),
            ),
        );
        // the instance opens and the pop-up is closed for this visit, but the problem still counts
        await clickText('Instanzen');
        await page.waitForFunction(() => window.tab === 'tab-instances/instance/hue.0');
        await page.waitForSelector('.mio-alert', { hidden: true });
        await count(1, true);
        await page.evaluate(() => window.running(true));
        await page.waitForSelector('.mio-sitting');
        await count(0, false);

        // muted for 24 hours: no pop-up, but it still counts
        await page.evaluate(() => window.running(false));
        await page.waitForSelector('.mio-alert');
        await clickText('24 Stunden stummschalten');
        await page.waitForSelector('.mio-alert', { hidden: true });
        await count(1, true);
        await page.evaluate(() => window.running(true));
        await page.waitForSelector('.mio-sitting');

        // an adapter whose device is off for good: not reported any more, until the user wants it back on the page
        await page.evaluate(() => window.setValue('hue.0.info.connection', false));
        await page.waitForSelector('.mio-alert');
        await clickText('Nicht mehr melden');
        await page.waitForSelector('.mio-alert', { hidden: true });
        await page.waitForSelector('.mio-sitting');
        await count(0, false);
        const ignored = 'SystemHealth.tester.system.host.home.ignored';
        assert.ok((await page.evaluate(key => localStorage.getItem(key), ignored)).includes('hue.0'));
        await store(ignored, '[]');
        await page.waitForSelector('.mio-alert');
        await count(1, false);

        // a check switched off on the health page is not reported here either, and back on it is again
        await store('SystemHealth.tester.checksOff', '["device"]');
        await page.waitForSelector('.mio-alert', { hidden: true });
        await count(0, false);
        await store('SystemHealth.tester.checksOff', '[]');
        await page.waitForSelector('.mio-alert');

        await page.evaluate(() => window.setValue('hue.0.info.connection', true));
        await page.waitForSelector('.mio-alert', { hidden: true });

        // the system notifications of the host: an alert pops up and opens the dialog of the host
        await page.evaluate(() => window.notify('alert'));
        await page.waitForSelector('.mio-alert');
        assert.ok(
            await page.evaluate(() =>
                document.querySelector('[role=status]').textContent.includes('Wenig Speicherplatz'),
            ),
        );
        await count(1, true);
        await clickText('Benachrichtigungen');
        await page.waitForFunction(() => window.notificationsShown === true);
        await page.waitForSelector('.mio-alert', { hidden: true });
        // "notify" only informs: listed on the page, but neither a pop-up nor a number
        await page.evaluate(() => window.notify('notify'));
        await page.waitForSelector('.mio-sitting');
        await count(0, false);
        await page.evaluate(() => window.notify(null));

        // the idle cat can be hidden on the health page
        await store('SystemHealth.tester.cat', 'false');
        await page.waitForSelector('.mio-figure', { hidden: true });
        await store('SystemHealth.tester.cat', 'true');
        await page.waitForSelector('.mio-sitting');

        // monitoring switched off on the health page: Mio stops listening and counts nothing
        await page.evaluate(() => window.running(false));
        await count(1, true);
        await store('SystemHealth.tester', 'false');
        await page.waitForFunction(() => !window.listener && !window.handler);
        await count(0, false);
        assert.ok(await page.evaluate(() => !document.querySelector('.mio-figure')));
        await store('SystemHealth.tester', 'true');
        await page.waitForFunction(() => !!window.listener);
        await count(1, true);
        await page.evaluate(() => window.unmount());
        assert.ok(
            await page.evaluate(
                () =>
                    !window.listener &&
                    !window.handler &&
                    !window.adapterHandler &&
                    !window.notificationHandlers.length &&
                    !document.querySelector('.mio-figure') &&
                    window.count === 0,
            ),
        );
    });

    it('runs the deep check in the background and counts what it finds, without a pop-up', async () => {
        const summary = 'SystemHealth.tester.system.host.home.audit';
        const ignored = 'SystemHealth.tester.system.host.home.ignored';
        // the first check waits a minute after Admin was opened: here only a moment
        await page.evaluate(() => {
            const original = window.setTimeout;
            window.originalSetTimeout = original;
            window.setTimeout = (fn, ms, ...args) => original(fn, ms === 60_000 ? 20 : ms, ...args);
        });
        await store('SystemHealth.tester.auditEvery', '60');
        await page.evaluate(() => window.draw('light'));
        await page.waitForFunction(() => !!window.listener);
        await page.evaluate(() => window.running(true));
        // an alias without a target and no backup
        await count(2, false);
        const saved = JSON.parse(await page.evaluate(key => localStorage.getItem(key), summary));
        assert.deepEqual(saved.findings.map(finding => finding.check).sort(), ['aliasNoTarget', 'noBackup']);
        assert.equal(await page.evaluate(key => localStorage.getItem(key), `${summary}.running`), null);
        await page.waitForSelector('.mio-sitting');
        assert.ok(await page.evaluate(() => !document.querySelector('.mio-alert')));

        // what the user does not want to hear about any more, or does not check, does not count
        await store(ignored, '["noBackup"]');
        await count(1, false);
        await store('SystemHealth.tester.checksOff', '["aliasNoTarget"]');
        await count(0, false);
        await store('SystemHealth.tester.checksOff', '[]');
        await count(1, false);
        // without checks in the background, what the page found once does not count
        await store('SystemHealth.tester.auditEvery', '0');
        await count(0, false);
        await store('SystemHealth.tester.auditEvery', '60');
        await count(1, false);
        // what the page finds counts at once, and the fresh result is not checked again
        await store(
            summary,
            JSON.stringify({
                at: Date.now(),
                findings: [{ id: 'portConflict/home:80', check: 'portConflict', lens: 'config', severity: 'error' }],
            }),
        );
        await count(1, true);
        await new Promise(resolve => setTimeout(resolve, 300));
        assert.equal(JSON.parse(await page.evaluate(key => localStorage.getItem(key), summary)).findings.length, 1);

        await page.evaluate(() => {
            window.setTimeout = window.originalSetTimeout;
            window.unmount();
        });
        await store(ignored, '[]');
    });

    it('lets Mio walk across the screen, talk and open the health page', async () => {
        await page.setViewport({ width: 800, height: 600 });
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
        await page.evaluate(() => window.drawStroll({ fromLeft: false, speed: 1500, talk: 300 }));
        await page.waitForSelector('.mio-stroll .mio-walking');
        // from the right to the left: the walking cat looks to the left
        assert.equal(
            await page.evaluate(() => getComputedStyle(document.querySelector('.mio-stroll svg')).scale),
            '-1 1',
        );
        await page.waitForSelector('.mio-bubble');
        assert.ok(await page.evaluate(() => !!document.querySelector('.mio-stroll .mio-sitting')));
        assert.equal(
            await page.evaluate(() => document.querySelector('.mio-stroll [role=status]').textContent),
            'Alles ruhig',
        );
        assert.ok(
            await page.evaluate(() => {
                const rect = document.querySelector('.mio-bubble').getBoundingClientRect();
                return rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0;
            }),
        );
        // the bubble stays while the pointer is on it, and a click opens the health page
        await page.hover('.mio-bubble');
        await new Promise(resolve => setTimeout(resolve, 700));
        assert.ok(await page.evaluate(() => !!document.querySelector('.mio-bubble')));
        await page.click('.mio-bubble');
        await page.waitForFunction(() => window.opened === true);
        await page.mouse.move(0, 0);
        await page.waitForSelector('.mio-bubble', { hidden: true });
        await page.waitForFunction(() => window.strollDone === true);
        assert.ok(await page.evaluate(() => !document.querySelector('.mio-stroll')));
    });
});
