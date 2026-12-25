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
                '@/helpers/pushRequest': path.join(__dirname, 'fixtures/pushRequestStub.js'),
                'node:crypto': path.join(__dirname, 'fixtures/cryptoStub.js'),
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
    /** Switches Mio for the whole system, as another browser does in `system.config` */
    const setSwitch = (name, on) => page.evaluate((n, o) => window.setSwitch(n, o), name, on);

    /** A change of the settings of the system health in the admin adapter */
    const change = what => page.evaluate(w => window.backend.monitor.change(w), what);
    const clickText = text =>
        page.evaluate(
            label => [...document.querySelectorAll('button')].find(el => el.textContent === label).click(),
            text,
        );
    const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].map(el => el.textContent));

    it('reacts to keyboard input, tracks live failures and respects per-issue mute and ignore', async () => {
        const device = 'system.host.home/device/hue.0';
        await page.waitForSelector(pet);
        await count(0, false);
        await page.evaluate(() => window.visMode('daemon'));
        await page.waitForSelector('.mio-alert');
        const text = await page.evaluate(() => document.querySelector('[role=status]').textContent);
        assert.match(text, /vis\.0.*daemon.*once/);
        assert.match(text, /home/, 'the host of the problem');
        assert.doesNotMatch(text, /läuft aber nicht/);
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
            return window.running(false);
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

        // an adapter whose device is off for good: not reported any more, for the whole system, until it is wanted back
        await page.evaluate(() => window.setValue('hue.0.info.connection', false));
        await page.waitForSelector('.mio-alert');
        await clickText('Nicht mehr melden');
        await page.waitForSelector('.mio-alert', { hidden: true });
        await page.waitForSelector('.mio-sitting');
        await count(0, false);
        assert.deepEqual(await page.evaluate(() => window.backend.monitor.details(true).settings.ignored), [device]);
        await change({ report: [device] });
        await page.waitForSelector('.mio-alert');
        await count(1, false);

        // a check switched off on the health page is not reported here either, and back on it is again
        await change({ checksOff: ['device'] });
        await page.waitForSelector('.mio-alert', { hidden: true });
        await count(0, false);
        await change({ checksOff: [] });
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
        await page.waitForFunction(() => window.notificationsShown === 'system.host.home');
        await page.waitForSelector('.mio-alert', { hidden: true });
        // "notify" only informs: listed on the page, but neither a pop-up nor a number
        await page.evaluate(() => window.notify('notify'));
        await page.waitForSelector('.mio-sitting');
        await count(0, false);
        await page.evaluate(() => window.notify(null));

        // the idle cat can be hidden on the health page, also from another browser
        await setSwitch('cat', false);
        await page.waitForSelector('.mio-figure', { hidden: true });
        await setSwitch('cat', true);
        await page.waitForSelector('.mio-sitting');

        // switched off for the whole system: Mio stops listening and counts nothing
        await page.evaluate(() => window.running(false));
        await count(1, true);
        await setSwitch('watch', false);
        await page.waitForFunction(() => !window.listening());
        await count(0, false);
        assert.ok(await page.evaluate(() => !document.querySelector('.mio-figure')));
        await setSwitch('watch', true);
        await page.waitForFunction(() => window.listening());
        await count(1, true);
        await page.evaluate(() => window.unmount());
        assert.ok(
            await page.evaluate(
                () => !window.listening() && !document.querySelector('.mio-figure') && window.count === 0,
            ),
        );
        await page.evaluate(() => window.running(true));
    });

    it('counts what the deep check of the admin adapter finds, without a pop-up', async () => {
        await page.evaluate(() => window.draw('light'));
        await page.evaluate(() => window.backend.monitor.check());
        // an alias without a target and no backup
        await count(2, false);
        await page.waitForSelector('.mio-sitting');
        assert.ok(await page.evaluate(() => !document.querySelector('.mio-alert')));

        // what is not reported any more, or not checked, does not count
        await change({ ignore: ['noBackup'] });
        await count(1, false);
        await change({ checksOff: ['aliasNoTarget'] });
        await count(0, false);
        await change({ checksOff: [], report: ['noBackup'] });
        await count(2, false);
        await page.evaluate(() => window.unmount());
    });

    it('takes what Admin 8.3.30 kept in the browser to the admin adapter, and the switches to system.config', async () => {
        await page.evaluate(async () => {
            // nobody set the switches for the whole system yet
            await window.backend.socket.setObject('system.config', {
                _id: 'system.config',
                type: 'config',
                common: {},
                native: {},
            });
            // until admin 8.4.1, the switches were kept in the browser: only what is off counts
            localStorage.setItem('SystemHealth.tester.stroll', 'false');
            localStorage.setItem('SystemHealth.tester.popup', 'true');
            localStorage.setItem('SystemHealth.tester.system.host.home.ignored', '["noBackup"]');
            localStorage.setItem('SystemHealth.tester.checksOff', '["silent"]');
            localStorage.setItem('SystemHealth.tester.auditEvery', '60');
            localStorage.setItem('SystemHealth.tester.system.host.home.audit', '{"at":1,"findings":[]}');
            localStorage.setItem(
                'SystemHealth.tester.system.host.home.muted',
                JSON.stringify({ 'system.host.home/stopped/hue.0': Date.now() + 3_600_000 }),
            );
            window.draw('light');
        });
        await count(1, false);
        const settings = await page.evaluate(() => window.backend.monitor.details(true).settings);
        assert.deepEqual(settings.ignored, ['noBackup']);
        assert.deepEqual(settings.checksOff, ['silent']);
        await page.waitForFunction(() => !localStorage.getItem('SystemHealth.tester.checksOff'));
        assert.deepEqual(
            await page.evaluate(() =>
                Object.keys(localStorage)
                    .filter(key => key.startsWith('SystemHealth.'))
                    .sort(),
            ),
            ['SystemHealth.tester.muted'],
        );
        assert.deepEqual(
            await page.evaluate(async () => (await window.backend.socket.getObject('system.config')).common.admin),
            { health: { stroll: false } },
        );
        // muted stays muted
        await page.evaluate(() => window.running(false));
        await count(2, true);
        assert.ok(await page.evaluate(() => !document.querySelector('.mio-alert')));
        await page.evaluate(() => {
            localStorage.removeItem('SystemHealth.tester.muted');
            window.unmount();
        });
        await change({ report: ['noBackup'], checksOff: [] });
        await setSwitch('stroll', true);
    });

    it('offers "Don\'t report again" only to administrators', async () => {
        await page.evaluate(() => {
            window.backend.canChange = false;
            window.draw('light');
        });
        await page.waitForSelector('.mio-alert');
        assert.ok((await buttons()).includes('24 Stunden stummschalten'));
        assert.ok(!(await buttons()).includes('Nicht mehr melden'));
        await page.evaluate(() => {
            window.unmount();
            window.backend.canChange = true;
            return window.running(true);
        });
    });

    it('lets Mio walk across the screen, talk and open the health page', async () => {
        await page.setViewport({ width: 800, height: 600 });
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
        // Mio talks for 2 s: on a slow runner (macOS) a shorter time ended before the checks below had run
        const talk = 2000;
        await page.evaluate(talk => window.drawStroll({ fromLeft: false, speed: 1500, talk }), talk);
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
        await new Promise(resolve => setTimeout(resolve, talk + 500));
        assert.ok(await page.evaluate(() => !!document.querySelector('.mio-bubble')));
        await page.click('.mio-bubble');
        await page.waitForFunction(() => window.opened === true);
        await page.mouse.move(0, 0);
        await page.waitForSelector('.mio-bubble', { hidden: true });
        await page.waitForFunction(() => window.strollDone === true);
        assert.ok(await page.evaluate(() => !document.querySelector('.mio-stroll')));
    });
});
