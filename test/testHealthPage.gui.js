const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');

describe('Health page with Mio (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let page;
    const errors = [];
    const score = () => page.evaluate(() => Number(document.querySelector('[aria-label^="Gesundheit"]')?.textContent));
    const text = () => page.evaluate(() => document.body.textContent);
    const click = async label => {
        const [button] = await page.$$(`xpath/.//button[contains(., "${label}")]`);
        assert.ok(button, `button "${label}"`);
        await button.click();
    };

    before(async () => {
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
        const css = bundle.outputFiles.find(file => file.path.endsWith('.css'));
        if (css) {
            await page.addStyleTag({ content: css.text });
        }
        await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
    });
    after(async () => {
        await browser?.close();
        assert.deepEqual(errors, []);
    });

    it('shows the score and the findings, and repairs what the user allows', async () => {
        // the button appears with the first findings, the score only when the deep check is done
        await page.waitForFunction(
            () =>
                /Mio kann \d+ davon beheben/.test(document.body.textContent) &&
                /^\d+$/.test(document.querySelector('[aria-label^="Gesundheit"]')?.textContent || ''),
        );
        const before = await score();
        assert.ok(before < 80, `an error keeps the score below 80, got ${before}`);
        // what the page found counts on the menu entry "Health" at once
        const summary = JSON.parse(
            await page.evaluate(() => localStorage.getItem('SystemHealth.tester.system.host.home.audit')),
        );
        assert.ok(summary.findings.some(finding => finding.id === 'aliasMissingTarget/alias.0.light'));
        assert.ok(summary.findings.every(finding => !finding.fix && !finding.ids));
        const report = await text();
        assert.match(report, /vis\.0 ist „once“/);
        assert.match(report, /Alias alias\.0\.light zeigt auf ein Objekt, das es nicht gibt/);
        assert.match(report, /Rollladen \(javascript\.0\) benutzt Objekte, die es nicht gibt/);
        assert.match(report, /2 Objekte der gelöschten Instanz zigbee\.1 sind übrig/);
        assert.match(report, /Bewegungsmelder Flur hat sich seit 3 Tagen nicht gemeldet/);

        await click('Mio kann');
        await page.waitForSelector('[aria-labelledby="mio-fix-title"]');
        const question = await page.evaluate(
            () => document.querySelector('[aria-labelledby="mio-fix-title"]').textContent,
        );
        assert.match(question, /Modus von vis\.0 auf „none“ setzen/);
        assert.match(question, /Log-Stufe von hue\.0 auf „info“ setzen/);
        assert.match(question, /Gelöschte Objekte lassen sich nur aus einem Backup wiederherstellen/);
        await click('Erlauben');
        await page.waitForFunction(() => /Mio hat 6 Probleme behoben/.test(document.body.textContent));

        const objects = await page.evaluate(() => window.objects);
        assert.equal(objects['system.adapter.vis.0'].common.mode, 'none');
        assert.equal(objects['system.adapter.hue.0'].common.loglevel, 'info');
        assert.deepEqual(objects['enum.rooms.kitchen'].common.members, ['hue.0.lamp.on']);
        assert.equal(objects['enum.rooms.attic'], undefined);
        assert.equal(objects['zigbee.1.plug.on'], undefined);
        assert.equal(objects['hue.0.lamp.on'].common.custom, undefined);
        // what Mio cannot know stays: the target of the alias and the ID in the script
        await page.waitForFunction(() => !/Mio kann \d+ davon beheben/.test(document.body.textContent));
        assert.ok((await score()) > before);
        assert.match(await text(), /Alias alias\.0\.light/);
    });

    it('does not count a finding that is not reported again, until it is reported again', async () => {
        const before = await score();
        // the card in the list: the speech bubble of Mio shows the same message, without this button
        const [ignore] = await page.$$(
            'xpath/.//div[contains(@class, "MuiPaper-outlined")][.//p[contains(., "Alias alias.0.light")]]//button[contains(., "Nicht mehr melden")]',
        );
        // the message about the repairs may cover the button
        await ignore.evaluate(button => button.click());
        await page.waitForFunction(() => /Nicht gemeldet: 1/.test(document.body.textContent));
        assert.ok((await score()) > before);
        assert.deepEqual(
            JSON.parse(await page.evaluate(() => localStorage.getItem('SystemHealth.tester.system.host.home.ignored'))),
            ['aliasMissingTarget/alias.0.light'],
        );
        const [again] = await page.$$('xpath/.//button[contains(., "Wieder melden")]');
        await again.evaluate(button => button.click());
        await page.waitForFunction(() => !/Nicht gemeldet/.test(document.body.textContent));
        assert.equal(await score(), before);
    });

    it('shows the findings of one kind in one card and lets the user switch the check off', async () => {
        const title = 'Sensoren, die sich seit über einem Tag nicht gemeldet haben';
        const has = pattern => page.waitForFunction(p => new RegExp(p).test(document.body.textContent), {}, pattern);
        const report = await text();
        assert.ok(report.includes(title), 'one card for both silent sensors');
        assert.match(report, /Bewegungsmelder Flur hat sich seit 3 Tagen nicht gemeldet/);
        assert.match(report, /Fenster Bad hat sich seit 2 Tagen nicht gemeldet/);
        // a battery that the adapter gives only the role `value`
        assert.match(report, /Die Batterie von Fenster Bad ist fast leer \(10 %\)/);
        const before = await score();

        const card = `xpath/.//div[contains(@class, "MuiPaper-outlined")][.//p[contains(., "${title}")]]`;
        const [hide] = await page.$$(`${card}//button[contains(., "Diese nicht mehr melden")]`);
        await hide.evaluate(button => button.click());
        await has('Nicht gemeldet: 2');
        assert.deepEqual(
            JSON.parse(
                await page.evaluate(() => localStorage.getItem('SystemHealth.tester.system.host.home.ignored')),
            ).sort(),
            ['silent/hue.0.motion', 'silent/hue.0.window'],
        );
        assert.ok((await score()) >= before);
        const [again] = await page.$$('xpath/.//button[contains(., "Diese wieder melden")]');
        await again.evaluate(button => button.click());
        await page.waitForFunction(() => !/Nicht gemeldet/.test(document.body.textContent));

        // switched off in the settings, the check does not count and is not listed
        await click('Was Mio prüft');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        // Mio in the background is switched here as well: without it, the cat on the overview cannot be shown
        const [watch] = await page.$$('xpath/.//label[contains(., "Systemzustand überwachen")]//input');
        await watch.click();
        await page.waitForFunction(() => localStorage.getItem('SystemHealth.tester') === 'false');
        await page.waitForSelector('xpath/.//label[contains(., "Katze Mio")]//input[@disabled]');
        await watch.click();
        await page.waitForFunction(() => localStorage.getItem('SystemHealth.tester') === 'true');
        await page.waitForSelector('xpath/.//label[contains(., "Katze Mio")]//input[not(@disabled)]');
        // the deep check in the background: every hour unless the user chooses otherwise
        const every = '[aria-labelledby="mio-checks-title"] [role="combobox"]';
        assert.equal(await page.$eval(every, element => element.textContent), 'Jede Stunde');
        await page.click(every);
        await page.click('xpath/.//li[@role="option"][contains(., "Alle 3 Stunden")]');
        await page.waitForFunction(() => localStorage.getItem('SystemHealth.tester.auditEvery') === '180');
        await page.waitForSelector('[role="option"]', { hidden: true });
        const [toggle] = await page.$$(`xpath/.//label[contains(., "${title}")]//input`);
        await toggle.click();
        await page.waitForFunction(
            () => localStorage.getItem('SystemHealth.tester.checksOff') === JSON.stringify(['silent']),
        );
        const [close] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await close.click();
        await page.waitForFunction(t => !document.body.textContent.includes(t), {}, title);
        await has('Nicht geprüft: 1');
        assert.ok((await score()) >= before);

        // and back on: the findings are there again, without a new check
        await click('Nicht geprüft: 1');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        await click('Alles prüfen');
        const [done] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await done.click();
        await has(title);
        assert.equal(await page.evaluate(() => localStorage.getItem('SystemHealth.tester.checksOff')), '[]');
    });
});
