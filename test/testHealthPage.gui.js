const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');

/** A picture of 1 x 1 pixel, for the icons of the adapters */
const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
);

describe('Health page with Mio (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let page;
    const errors = [];
    const score = () => page.evaluate(() => Number(document.querySelector('[aria-label^="Gesundheit"]')?.textContent));
    const text = () => page.evaluate(() => document.body.textContent);
    /** A setting of the system health in the admin adapter */
    const settings = key => page.evaluate(k => window.backend.monitor.details(true).settings[k], key);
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
                '@/helpers/pushRequest': path.join(__dirname, 'fixtures/pushRequestStub.js'),
                'node:crypto': path.join(__dirname, 'fixtures/cryptoStub.js'),
            },
            define: { 'process.env.NODE_ENV': '"production"' },
            minify: true,
        });
        const { default: puppeteer } = await import('puppeteer');
        browser = await puppeteer.launch({
            headless: true,
            // a microphone for the level of the voice mode
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--use-fake-ui-for-media-stream',
                '--use-fake-device-for-media-stream',
            ],
        });
        page = await browser.newPage();
        page.setDefaultTimeout(6000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setRequestInterception(true);
        page.on('request', request =>
            request.respond(
                // the icons of the adapters are pictures: HTML would show the paw instead
                request.url().endsWith('.png')
                    ? { status: 200, contentType: 'image/png', body: PNG }
                    : {
                          status: 200,
                          contentType: 'text/html',
                          body: '<!doctype html><html><body><div id="root"></div></body></html>',
                      },
            ),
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
        // the admin adapter checked: what counts is in its state, for the menu entry "Health", scripts and views
        const summary = JSON.parse(await page.evaluate(() => window.states['admin.0.health.report'].val));
        assert.ok(summary.findings.some(finding => finding.id === 'aliasMissingTarget/alias.0.light'));
        assert.ok(summary.findings.every(finding => !finding.fix && !finding.ids));
        assert.equal(summary.score, before);
        const report = await text();
        assert.match(report, /vis\.0 ist „once“/);
        assert.match(report, /Alias alias\.0\.light zeigt auf ein Objekt, das es nicht gibt/);
        assert.match(report, /Rollladen \(javascript\.0\) benutzt Objekte, die es nicht gibt/);
        assert.match(report, /2 Objekte der gelöschten Instanz zigbee\.1 sind übrig/);
        // the silent sensors are small cards: the name and the days, the whole sentence on hover
        assert.ok(await page.$('[title="Bewegungsmelder Flur hat sich seit 3 Tagen nicht gemeldet"]'));
        // every finding has its picture, and Mio tells how many points a repair brings
        assert.match(report, /Für vis\.0 ist „once“ eingestellt\..*\+8/);
        assert.ok((await page.$$('svg.mio-icon')).length >= 10);
        // the object with settings of a deleted instance opens in the object browser, a missing one cannot (#3842)
        assert.ok(await page.$('a[href="#tab-objects/select/hue.0.lamp.on"]'));
        assert.match(report, /hue\.0\.lamp\.old/);
        assert.equal(await page.$('a[href="#tab-objects/select/hue.0.lamp.old"]'), null);
        assert.equal(await page.$('button a'), null);

        await click('Mio kann');
        await page.waitForSelector('[aria-labelledby="mio-fix-title"]');
        const question = await page.evaluate(
            () => document.querySelector('[aria-labelledby="mio-fix-title"]').textContent,
        );
        assert.match(question, /Modus von vis\.0 auf „none“ setzen/);
        assert.match(question, /Log-Stufe von hue\.0 auf „info“ setzen/);
        assert.match(question, /Gelöschte Objekte lassen sich nur aus einer Sicherung wiederherstellen/);
        // what is deleted or changed, by ID
        const listed = await page.$$eval('[aria-labelledby="mio-fix-title"] li', items =>
            items.map(li => li.textContent),
        );
        for (const id of ['zigbee.1.plug', 'zigbee.1.plug.on', 'zigbee.0.plug', 'hue.0.lamp.on']) {
            assert.ok(listed.includes(id), `${id} is listed`);
        }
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
        // Mio was happy about the repair: once that is over, there is still only one Mio, not the happy one as well
        await new Promise(resolve => setTimeout(resolve, 1300));
        assert.equal(await page.$$eval('[aria-label="Mio streicheln"] .mio-figure', cats => cats.length), 1);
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
        // for the whole system, in the admin adapter
        assert.deepEqual(await settings('ignored'), ['aliasMissingTarget/alias.0.light']);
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
        assert.match(report, /Bewegungsmelder Flur3 Tagehue\.0\.motion/);
        assert.match(report, /Fenster Bad2 Tagehue\.0\.window/);
        assert.ok(await page.$('[title="Fenster Bad hat sich seit 2 Tagen nicht gemeldet"]'));
        // a device with an icon shows it, with what is wrong as a badge; one without shows the picture of Mio
        const tile = name => `[title="${name} hat sich seit ${name === 'Fenster Bad' ? 2 : 3} Tagen nicht gemeldet"]`;
        assert.ok(await page.$(`${tile('Bewegungsmelder Flur')} img[src="adapter/hue/icons/motion.png"]`));
        assert.equal(await page.$(`${tile('Fenster Bad')} img`), null);
        // a battery that the adapter gives only the role `value`
        assert.match(report, /Die Batterie von Fenster Bad ist fast leer \(10 %\)/);
        // names need not be unique: the ID stands under the message
        assert.match(report, /Die Batterie von Fenster Bad ist fast leer \(10 %\)hue\.0\.window/);
        const before = await score();

        const card = `xpath/.//div[contains(@class, "MuiPaper-outlined")][.//p[contains(., "${title}")]]`;
        const [hide] = await page.$$(`${card}//button[contains(., "Diese nicht mehr melden")]`);
        await hide.evaluate(button => button.click());
        await has('Nicht gemeldet: 2');
        assert.deepEqual((await settings('ignored')).sort(), ['silent/hue.0.motion', 'silent/hue.0.window']);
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
        // for the whole system, in `system.config`
        await page.waitForFunction(() => window.objects['system.config']?.common.admin?.health?.watch === false);
        await page.waitForSelector('xpath/.//label[contains(., "Kater Mio bei")]//input[@disabled]');
        await watch.click();
        await page.waitForFunction(() => window.objects['system.config']?.common.admin?.health?.watch === true);
        await page.waitForSelector('xpath/.//label[contains(., "Kater Mio bei")]//input[not(@disabled)]');
        // the deep check in the background: every hour unless the user chooses otherwise
        const every = '[aria-labelledby="mio-checks-title"] [role="combobox"]';
        assert.equal(await page.$eval(every, element => element.textContent), 'Jede Stunde');
        await page.click(every);
        await page.click('xpath/.//li[@role="option"][contains(., "Alle 3 Stunden")]');
        await page.waitForFunction(() => window.backend.monitor.details(true).settings.every === 180);
        await page.waitForSelector('[role="option"]', { hidden: true });
        const [toggle] = await page.$$(`xpath/.//label[contains(., "${title}")]//input`);
        await toggle.click();
        await page.waitForFunction(
            () => JSON.stringify(window.backend.monitor.details(true).settings.checksOff) === '["silent"]',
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
        assert.deepEqual(await settings('checksOff'), []);
    });

    it('hides an instance with everything that is reported about it, and shows it again', async () => {
        const title = 'Sensoren, die sich seit über einem Tag nicht gemeldet haben';
        await page.waitForFunction(t => document.body.textContent.includes(t), {}, title);
        await click('Was Mio prüft');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        const input = 'input[aria-label="Instanz ausblenden"]';
        // the instances of all hosts, with their icons
        await page.type(input, 'backi');
        await page.waitForSelector('xpath/.//li[@role="option"][contains(., "backitup.0")]');
        assert.equal(
            await page.$eval('li[role="option"] img', img => img.getAttribute('src')),
            '/adapter/backitup/backitup.png',
        );
        await page.$eval(input, element => element.select());
        await page.keyboard.press('Backspace');
        await page.type(input, 'hue');
        await page.click('xpath/.//li[@role="option"][contains(., "hue.0")]');
        await page.waitForFunction(
            () => JSON.stringify(window.backend.monitor.details(true).settings.exceptions) === '["hue.0"]',
        );
        await page.waitForSelector(
            'xpath/.//div[@role="dialog"]//div[contains(@class, "MuiChip")][contains(., "hue.0")]',
        );
        assert.equal(await page.$eval(input, element => element.value), '', 'the field is empty again');
        const [close] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await close.click();
        await page.waitForFunction(t => !document.body.textContent.includes(t), {}, title);
        assert.ok(!(await text()).includes('hue.0'), 'nothing about hue.0 is reported');

        // shown again: the findings are there without a new check
        await click('Was Mio prüft');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        await page.click(
            'xpath/.//div[@role="dialog"]//div[contains(@class, "MuiChip")][contains(., "hue.0")]//*[contains(@class, "MuiChip-deleteIcon")]',
        );
        await page.waitForFunction(
            () => JSON.stringify(window.backend.monitor.details(true).settings.exceptions) === '[]',
        );
        const [done] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await done.click();
        await page.waitForFunction(t => document.body.textContent.includes(t), {}, title);
    });

    it('lets only administrators change what Mio checks and reports', async () => {
        await page.evaluate(() => {
            window.backend.canChange = false;
            // the page reads again when the report changes
            void window.backend.monitor.change({ checksOff: ['silent'] });
        });
        await page.waitForFunction(() => !/Nicht mehr melden/.test(document.body.textContent));
        assert.match(await text(), /Alias alias\.0\.light/);
        await click('Was Mio prüft');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        assert.match(await text(), /Nur Administratoren dürfen das ändern/);
        // the switches of Mio are in `system.config`, for the whole system too
        await page.waitForSelector('xpath/.//label[contains(., "Systemzustand überwachen")]//input[@disabled]');
        await page.waitForSelector(
            'xpath/.//label[contains(., "Neue Fehler als Benachrichtigung melden")]//input[@disabled]',
        );
        const [close] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await close.click();
        await page.evaluate(() => {
            window.backend.canChange = true;
            void window.backend.monitor.change({ checksOff: [] });
        });
        await page.waitForFunction(() => /Nicht mehr melden/.test(document.body.textContent));
    });

    it('shows what an adapter reports about itself, and lets the user switch it off', async () => {
        await page.evaluate(() => {
            window.objects['system.adapter.iot.0'] = {
                _id: 'system.adapter.iot.0',
                type: 'instance',
                common: {
                    name: 'iot',
                    enabled: true,
                    host: 'home',
                    mode: 'daemon',
                    icon: 'iot.png',
                    supportedMessages: { health: true },
                },
                native: {},
            };
            window.states['system.adapter.iot.0.alive'] = { val: true, lc: 1 };
            window.states['system.adapter.iot.0.connected'] = { val: true, lc: 1 };
            window.backend.adapter.instanceAnswers['iot.0'] = [
                {
                    check: 'licenseExpires',
                    severity: 'warning',
                    title: { en: 'Licenses that expire soon', de: 'Lizenzen, die bald ablaufen' },
                    message: { en: 'The Pro license expires in 5 days', de: 'Die Pro-Lizenz läuft in 5 Tagen ab' },
                    link: 'https://iobroker.pro/accountLicenses',
                },
            ];
            window.opened = [];
            window.open = url => window.opened.push(url);
            return window.backend.monitor.handle({ cmd: 'check' }, true);
        });
        const message = 'Die Pro-Lizenz läuft in 5 Tagen ab';
        await page.waitForFunction(m => document.body.textContent.includes(m), {}, message);
        // the icon of the adapter instead of a picture of Mio, and a line of Mio
        await page.waitForSelector('img[src="adapter/iot/iot.png"]');
        assert.ok(await page.$eval('img[src="adapter/iot/iot.png"]', img => img.complete && img.naturalWidth > 0));
        assert.match(await text(), /Das meldet iot selbst/);
        // the link of the adapter opens its page in a new window
        const card = `xpath/.//div[contains(@class, "MuiPaper-outlined")][.//p[contains(., "${message}")]]`;
        const [open] = await page.$$(`${card}//button[contains(., "Öffnen")]`);
        await open.evaluate(button => button.click());
        assert.deepEqual(await page.evaluate(() => window.opened), ['https://iobroker.pro/accountLicenses']);

        // the settings list the adapter, how it answered and what it reported
        await click('Was Mio prüft');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        const dialog = await page.$eval('[aria-labelledby="mio-checks-title"]', element => element.textContent);
        assert.match(dialog, /Was Adapter über sich selbst melden/);
        assert.match(dialog, /iot\.0: 1 Befund/);
        assert.match(dialog, /Lizenzen, die bald ablaufen/);
        const [toggle] = await page.$$('xpath/.//label[contains(., "iot.0: 1 Befund")]//input');
        await toggle.click();
        await page.waitForFunction(
            () => JSON.stringify(window.backend.monitor.details(true).settings.checksOff) === '["adapter:iot"]',
        );
        const [close] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await close.click();
        await page.waitForFunction(m => !document.body.textContent.includes(m), {}, message);
        // the next deep check does not ask it
        await page.evaluate(() => {
            window.backend.adapter.sent.length = 0;
            return window.backend.monitor.handle({ cmd: 'check' }, true);
        });
        assert.deepEqual(await page.evaluate(() => window.backend.adapter.sent), []);
        await page.evaluate(() => window.backend.monitor.handle({ cmd: 'settings', change: { checksOff: [] } }, true));
    });

    it('talks with Mio, who proposes a repair and opens it after a yes', async () => {
        // something Mio can repair: the repairs before left nothing
        await page.evaluate(() => {
            window.objects['system.adapter.hue.0'].common.loglevel = 'debug';
            return window.backend.monitor.handle({ cmd: 'check' }, true);
        });
        await page.waitForFunction(() => /Mio kann \d+ davon beheben/.test(document.body.textContent));
        await page.evaluate(() => {
            window.backend.mioSent.length = 0;
            window.backend.mio = async message => {
                const line = message.context.split('\n').find(row => row.includes('repair: yes'));
                return {
                    answer: 'Das kann ich **reparieren**. Soll ich?',
                    fixes: [line.match(/id=(\S+)/)[1], 'unknown'],
                };
            };
        });
        await page.click('button[aria-label="An Mio schreiben"]');
        await page.type('input[aria-label="Frag Mio..."]', 'Was soll ich tun?');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.body.textContent.includes('Das kann ich **reparieren**. Soll ich?'));
        assert.ok((await text()).includes('Du: Was soll ich tun?'));
        const [sent] = await page.evaluate(() => window.backend.mioSent);
        assert.equal(sent.cmd, 'ask');
        assert.equal(sent.text, 'Was soll ich tun?');
        assert.equal(sent.lang, 'de');
        assert.deepEqual(sent.history, []);
        assert.match(sent.context, /^Score \d+ of 100/);
        assert.match(sent.context, /repair: yes/);
        // only the finding that the page can repair is proposed
        assert.ok(await page.$('xpath/.//button[contains(., "Ja, beheben")]'));

        // a yes, typed or said, opens the repair: Mio is not asked again
        await page.type('input[aria-label="Frag Mio..."]', 'Ja, bitte');
        await page.keyboard.press('Enter');
        await page.waitForSelector('[role="dialog"]');
        assert.equal(await page.evaluate(() => window.backend.mioSent.length), 1);
        await click('Abbrechen');
        await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));

        // the next question goes with the conversation so far
        await page.type('input[aria-label="Frag Mio..."]', 'Und sonst?');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => window.backend.mioSent.length === 2);
        assert.deepEqual(await page.evaluate(() => window.backend.mioSent[1].history), [
            { role: 'user', content: 'Was soll ich tun?' },
            { role: 'assistant', content: 'Das kann ich **reparieren**. Soll ich?' },
        ]);
        await page.waitForSelector('xpath/.//button[contains(., "Ja, beheben")]');
        await click('Nein');
        assert.equal(await page.$('xpath/.//button[contains(., "Ja, beheben")]'), null);

        await page.click('button[aria-label="Gespräch beenden"]');
        await page.waitForFunction(() => !document.querySelector('input[aria-label="Frag Mio..."]'));
        await page.evaluate(() => {
            window.objects['system.adapter.hue.0'].common.loglevel = 'info';
            return window.backend.monitor.handle({ cmd: 'check' }, true);
        });
        await page.waitForFunction(() => !/Mio kann \d+ davon beheben/.test(document.body.textContent));
    });

    it('talks with Mio by voice above admin, who repairs after a spoken yes', async () => {
        await page.evaluate(() => {
            window.objects['system.adapter.hue.0'].common.loglevel = 'debug';
            return window.backend.monitor.handle({ cmd: 'check' }, true);
        });
        await page.waitForFunction(() => /Mio kann \d+ davon beheben/.test(document.body.textContent));
        await page.evaluate(() => {
            // what the voice mode showed: it goes on fast
            window.seen = new Set();
            new MutationObserver(() => {
                for (const node of document.querySelectorAll('.mio-vm-answer, .mio-vm-proposals')) {
                    window.seen.add(node.textContent);
                }
            }).observe(document.body, { childList: true, subtree: true, characterData: true });
            // what the user says, one after another: then silence
            window.phrases = ['Was ist los?', 'Ja, mach das'];
            window.listened = 0;
            window.SpeechRecognition = window.webkitSpeechRecognition = class {
                start() {
                    window.listened++;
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
            // the voice of the browser: says the text in a moment
            window.spoken = [];
            Object.defineProperty(window, 'speechSynthesis', {
                configurable: true,
                value: {
                    speak: utterance => {
                        window.spoken.push(utterance.text);
                        setTimeout(() => utterance.onend(), 50);
                    },
                    cancel() {},
                    getVoices: () => [],
                },
            });
            window.backend.mioSent.length = 0;
            window.backend.mio = async message => {
                const line = message.context.split('\n').find(row => row.includes('id=debugLog/hue.0'));
                return {
                    answer: 'Das **Log** von hue ist zu laut. Soll ich es leiser stellen?',
                    fixes: [line.match(/id=(\S+)/)[1]],
                };
            };
        });
        // a click on the microphone opens the voice mode, Mio listens at once
        await page.click('button[aria-label="Mit Mio sprechen"]');
        await page.waitForSelector('.mio-vm[role="dialog"]');
        await page.waitForFunction(() => window.backend.mioSent.length === 1);
        const [sent] = await page.evaluate(() => window.backend.mioSent);
        assert.equal(sent.cmd, 'ask');
        assert.equal(sent.text, 'Was ist los?');
        assert.deepEqual(sent.history, []);

        // the spoken yes repairs it without a dialog, Mio tells it and listens again
        await page.waitForFunction(() => window.objects['system.adapter.hue.0'].common.loglevel === 'info', {
            timeout: 10_000,
        });
        await page.waitForFunction(() => window.spoken.includes('Erledigt, ich habe 1 behoben.'));
        // the answer was said and shown, with the repair that Mio proposed
        assert.deepEqual(await page.evaluate(() => window.spoken), [
            'Das Log von hue ist zu laut. Soll ich es leiser stellen?',
            'Erledigt, ich habe 1 behoben.',
        ]);
        const seen = await page.evaluate(() => [...window.seen]);
        assert.ok(
            seen.some(shown => shown.includes('Soll ich es leiser stellen?')),
            'the answer',
        );
        assert.ok(
            seen.some(
                shown => shown.includes('Log-Stufe von hue.0 auf „info“ setzen') && shown.includes('Ja, beheben'),
            ),
            'the proposed repair',
        );
        assert.equal(await page.evaluate(() => window.backend.mioSent.length), 1, 'the yes is not asked');
        assert.equal(await page.$('.mio-vm-proposals'), null);

        // nobody speaks any more: Mio stops listening after a few rounds and waits for a tap
        await page.waitForSelector('.mio-vm-mio.mio-vm-idle', { timeout: 10_000 });
        const listened = await page.evaluate(() => window.listened);
        assert.equal(listened, 2 + 3, 'two phrases, then three rounds of silence');

        // a typed message goes the same way
        await page.type('.mio-vm input[aria-label="Nachricht eingeben"]', 'Danke');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => window.backend.mioSent.length === 2);
        assert.deepEqual(await page.evaluate(() => window.backend.mioSent[1].history), [
            { role: 'user', content: 'Was ist los?' },
            { role: 'assistant', content: 'Das **Log** von hue ist zu laut. Soll ich es leiser stellen?' },
            { role: 'user', content: 'Ja, mach das' },
            { role: 'assistant', content: 'Erledigt, ich habe 1 behoben.' },
        ]);

        // the microphone can be switched off, and the X ends the conversation
        await page.click('.mio-vm button[aria-label="Mikrofon ausschalten"]');
        await page.waitForSelector('.mio-vm button[aria-label="Mikrofon einschalten"]');
        await page.click('.mio-vm button[aria-label="Gespräch beenden"]');
        await page.waitForFunction(() => !document.querySelector('.mio-vm'));
        await page.evaluate(() => {
            delete window.SpeechRecognition;
            delete window.webkitSpeechRecognition;
        });
    });

    it('lets the AI sum up the state after a check, and asks Mio about a finding', async () => {
        await page.evaluate(() => {
            window.backend.summarySent.length = 0;
            window.backend.mioSent.length = 0;
            window.backend.summary = async () => ({ summary: 'Zwei Dinge sind wichtig: zuerst hue.0.' });
            window.backend.mio = async () => ({ answer: 'Halb so wild, ich erkläre es dir.', fixes: [] });
            // a state that was not there before (a summary that failed is not asked again for the same state): the
            // page asks for its summary when it stays the same for a moment
            window.objects['system.adapter.hue.0'].common.loglevel = 'silly';
            return window.backend.monitor.handle({ cmd: 'check' }, true);
        });
        // the check, then 2 seconds without a change
        await page.waitForFunction(() => document.body.textContent.includes('Zwei Dinge sind wichtig: zuerst hue.0.'), {
            timeout: 20_000,
        });
        const asked = await page.evaluate(() => window.backend.summarySent);
        const [summary] = asked.slice(-1);
        assert.equal(summary.cmd, 'summary');
        assert.equal(summary.lang, 'de');
        assert.match(summary.context, /^Score \d+ of 100/);
        assert.match(summary.context, /hue\.0/);
        // the same state is not asked again
        assert.equal(new Set(asked.map(message => message.context)).size, asked.length);
        assert.ok(await page.$('svg title'), 'the picture of the summary');

        // a finding: Mio answers in his speech bubble
        const [ask] = await page.$$('xpath/.//button[contains(., "Mio fragen")]');
        assert.ok(ask, 'button "Mio fragen"');
        await ask.evaluate(button => button.click());
        await page.waitForFunction(() => document.body.textContent.includes('Halb so wild, ich erkläre es dir.'));
        const [question] = await page.evaluate(() => window.backend.mioSent);
        assert.equal(question.cmd, 'ask');
        assert.match(question.text, /^Was (bedeutet das|bedeuten diese Funde) und was kann ich tun\? \S/);
        assert.ok(await page.$('input[aria-label="Frag Mio..."]'), 'the conversation is open');
        await page.click('button[aria-label="Gespräch beenden"]');
        // after the conversation, the summary is there again
        await page.waitForFunction(() => document.body.textContent.includes('Zwei Dinge sind wichtig: zuerst hue.0.'));

        await page.evaluate(() => {
            window.objects['system.adapter.hue.0'].common.loglevel = 'info';
            return window.backend.monitor.handle({ cmd: 'check' }, true);
        });
        await page.waitForFunction(() => !/Mio kann \d+ davon beheben/.test(document.body.textContent));
    });

    it('shows and changes how Mio talks', async () => {
        // two assistants: 1.20.0 does not know the message "transcribe" yet
        await page.evaluate(() => {
            for (const [n, version] of [
                [0, '1.20.0'],
                [1, '1.21.0'],
            ]) {
                window.objects[`system.adapter.assistant.${n}`] = {
                    _id: `system.adapter.assistant.${n}`,
                    type: 'instance',
                    common: { name: 'assistant', version, enabled: false, mode: 'daemon' },
                    native: {},
                };
            }
            return window.backend.monitor.handle({ cmd: 'settings', change: { voice: { stt: 'assistant.0' } } }, true);
        });
        // the page reads the settings with the next report
        await page.evaluate(() => window.backend.monitor.handle({ cmd: 'check' }, true));
        await page.click('button[aria-label="An Mio schreiben"]');
        await page.click('button[aria-label="Wie Mio spricht"]');
        await page.waitForFunction(() => document.body.textContent.includes('Port für das Mikrofon (HTTPS)'));
        await page.waitForFunction(() =>
            document.body.textContent.includes(
                'assistant.0 1.20.0 kann die Sprache noch nicht in Text umwandeln: Dafür braucht es eine Version von assistant neuer als 1.20.0.',
            ),
        );
        const [recognition] = await page.$$(
            'xpath/.//*[@role="combobox"][@aria-labelledby = //*[normalize-space(.)="Wer die Sprache versteht"]/@id]',
        );
        assert.ok(recognition, 'the choice of the speech recognition');
        await recognition.click();
        await page.waitForSelector('[role="option"]');
        const options = await page.$$eval('[role="option"]', items =>
            items.map(item => [item.textContent, item.getAttribute('aria-disabled') === 'true']),
        );
        assert.deepEqual(
            options.filter(([label]) => label.includes('assistant')),
            [
                ['ioBroker.assistant (assistant.0): braucht eine Version neuer als 1.20.0', true],
                ['ioBroker.assistant (assistant.1)', false],
            ],
        );
        const [browserOption] = await page.$$(
            'xpath/.//*[@role="option"][contains(., "Die Spracherkennung des Browsers")]',
        );
        await browserOption.click();
        await page.waitForFunction(() => !document.body.textContent.includes('kann die Sprache noch nicht'));
        // the list closes with a transition: until then, it covers the page
        await page.waitForSelector('[role="option"]', { hidden: true });
        const port = await page.$('xpath/.//label[contains(., "Port für das Mikrofon")]/following-sibling::div//input');
        // a triple click selects the whole value on every system (Control+A does not on macOS)
        await port.click({ count: 3 });
        await port.type('9443');
        // no summary by the AI any more
        const [summary] = await page.$$('xpath/.//label[contains(., "fasst die KI zusammen")]');
        assert.ok(summary, 'the switch of the summary');
        await summary.click();
        await click('Schließen');
        await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
        assert.deepEqual(await settings('voice'), {
            brain: 'admin',
            stt: 'browser',
            sttModel: '',
            port: 9443,
            summary: false,
        });
        await page.click('button[aria-label="Gespräch beenden"]');
        await page.waitForSelector('button[aria-label="An Mio schreiben"]');
        assert.ok(!(await text()).includes('Zwei Dinge sind wichtig'), 'no summary when it is switched off');
        await page.evaluate(() => {
            for (const n of [0, 1]) {
                Reflect.deleteProperty(window.objects, `system.adapter.assistant.${n}`);
            }
        });
    });

    it('does without Mio: a help symbol that does not move and plain words', async () => {
        const choice = name => page.$(`[aria-labelledby="mio-figure-label"] button[value="${name}"]`);
        await click('Was Mio prüft');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        await (await choice('none')).click();
        await page.waitForFunction(() => window.objects['system.config']?.common.admin?.health?.mio === false);
        // without him, he neither sits on the overview nor walks across the screen
        await page.waitForSelector('xpath/.//label[contains(., "Kater Mio bei")]//input[@disabled]');
        await page.waitForFunction(
            () => document.getElementById('mio-checks-title').textContent === 'Was geprüft wird',
        );
        const [close] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await close.click();
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]', { hidden: true });

        assert.equal(await page.$('.mio-figure'), null, 'no cat');
        assert.ok(await page.$('.mio-help svg'), 'the help symbol');
        const words = await text();
        assert.doesNotMatch(words, /Mio/);
        assert.match(words, /Was geprüft wird/);
        assert.match(words, /Was zuerst Aufmerksamkeit braucht:/);
        // and no jokes about the findings
        assert.doesNotMatch(words, /still wie eine Maus/i);

        // back on: Mio is there again
        await click('Was geprüft wird');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        await (await choice('mio')).click();
        await page.waitForFunction(() => window.objects['system.config']?.common.admin?.health?.mio === true);
        const [done] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await done.click();
        await page.waitForSelector('.mio-figure');
        assert.match(await text(), /Was Mio prüft/);
    });

    it('lists the batteries with their forecasts and changes the limits', async () => {
        await click('Batterien');
        await page.waitForSelector('#health-batteries-title');
        const rows = await page.$$eval('[role="dialog"] li', items => items.map(item => item.textContent));
        // the almost empty one first
        assert.equal(rows.length, 2);
        assert.ok(rows[0].includes('10 %') && rows[0].includes('Fenster Bad') && rows[0].includes('Jetzt fast leer'));
        assert.ok(rows[1].includes('80 %') && rows[1].includes('Noch keine Prognose'), rows[1]);
        assert.ok(rows[1].includes('Letzter Wert'));
        const [level] = await page.$$('[role="dialog"] [role="combobox"]');
        await level.click();
        const [choice] = await page.$$('xpath/.//li[@role="option" and .="20 %"]');
        await choice.click();
        await page.waitForFunction(() => window.backend.monitor.details(true).settings.battery.level === 20);
        await page.evaluate(() => window.backend.monitor.change({ battery: { level: 15 } }));
        // the menu fades out above the button
        await page.waitForFunction(() => !document.querySelector('[role="listbox"]'));
        const [close] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await close.click();
        await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    });

    it('shows Iobix instead of Mio for those who choose him', async () => {
        const settings = () => page.evaluate(() => window.objects['system.config']?.common.admin?.health);
        const choice = name => page.$(`[aria-labelledby="mio-figure-label"] button[value="${name}"]`);
        const close = async () => {
            const [button] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
            await button.click();
            await page.waitForSelector('[aria-labelledby="mio-checks-title"]', { hidden: true });
        };
        await click('Was Mio prüft');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        assert.equal(await (await choice('mio')).evaluate(button => button.getAttribute('aria-pressed')), 'true');
        await (await choice('iobi')).click();
        await page.waitForFunction(() => document.getElementById('mio-checks-title').textContent === 'Was Iobix prüft');
        const { figure, mio } = await settings();
        assert.deepEqual({ figure, mio }, { figure: 'iobi', mio: true });
        // he has the switches of Mio
        await page.waitForSelector('xpath/.//label[contains(., "Iobix auf der Übersicht")]//input[not(@disabled)]');
        await close();

        assert.ok(await page.$('.mio-figure.iobi'), 'Iobix');
        assert.equal(await page.$('.mio-figure:not(.iobi)'), null, 'no cat');
        const words = await text();
        assert.doesNotMatch(words, /Mio/);
        assert.match(words, /Was Iobix prüft/);
        assert.doesNotMatch(words, /Katze|Kater|miaut|schnurrt|Fell/);

        // the AI speaks as him, for a question as in the voice mode
        await page.evaluate(() => {
            window.backend.mioSent.length = 0;
            window.backend.mio = async () => ({ answer: 'Hier spricht Iobix.', fixes: [] });
        });
        await page.click('button[aria-label="An Iobix schreiben"]');
        await page.type('input[aria-label="Iobix fragen..."]', 'Wer bist du?');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.body.textContent.includes('Hier spricht Iobix.'));
        const [question] = await page.evaluate(() => window.backend.mioSent);
        assert.equal(question.figure, 'iobi');
        assert.equal(question.plain, false);
        await page.click('button[aria-label="Gespräch beenden"]');

        // nobody, and then Mio again
        await click('Was Iobix prüft');
        await page.waitForSelector('[aria-labelledby="mio-checks-title"]');
        await (await choice('none')).click();
        await page.waitForFunction(() => window.objects['system.config'].common.admin.health.mio === false);
        await (await choice('mio')).click();
        await page.waitForFunction(() => window.objects['system.config'].common.admin.health.figure === 'mio');
        await close();
        await page.waitForSelector('.mio-figure:not(.iobi)');
        assert.equal(await page.$('.mio-figure.iobi'), null);
    });

    it('wakes up an instance that is not running', async () => {
        await page.evaluate(() => {
            window.woken = [];
            const socket = window.backend.socket;
            const extend = socket.extendObject.bind(socket);
            socket.extendObject = (id, patch) => {
                window.woken.push([id, JSON.stringify(patch)]);
                return extend(id, patch);
            };
            // stopped long ago: reported at once
            window.states['system.adapter.javascript.0.alive'] = { val: false, lc: 1 };
            return window.backend.tick();
        });
        await page.waitForFunction(() =>
            /javascript\.0 ist aktiviert, läuft aber nicht/.test(document.body.textContent),
        );
        // the card has the picture of the sleeping instance
        const card =
            'xpath/.//div[contains(@class, "MuiPaper-outlined")][.//p[contains(., "javascript.0 ist aktiviert, läuft aber nicht")]]';
        const [wake] = await page.$$(`${card}//button[contains(., "Wecken")]`);
        assert.ok(wake, 'button "Wecken"');
        await wake.evaluate(button => button.click());
        // restarted as the list of instances does it: the object is written unchanged
        await page.waitForFunction(() => /Mio weckt javascript\.0 auf/.test(document.body.textContent));
        assert.deepEqual(await page.evaluate(() => window.woken), [['system.adapter.javascript.0', '{}']]);
        assert.ok(await page.$(`${card}//button[contains(., "Wecken")][@disabled]`));
        await page.evaluate(() => {
            window.states['system.adapter.javascript.0.alive'] = { val: true, lc: Date.now() };
            return window.backend.tick();
        });
        await page.waitForFunction(
            () => !/javascript\.0 ist aktiviert, läuft aber nicht/.test(document.body.textContent),
        );
    });

    it('hides an instance that is offline until it is online again (#3929)', async () => {
        const offline = lc =>
            page.evaluate(time => {
                window.states['hue.0.info.connection'] = { val: false, lc: time };
                return window.backend.tick();
            }, lc);
        const message = 'hue.0 hat die Verbindung zum Gerät oder Dienst verloren';
        const shows = (what, there) =>
            page.waitForFunction((t, e) => document.body.textContent.includes(t) === e, {}, what, there);
        const id = 'system.host.home/device/hue.0';
        const ignoredBefore = await settings('ignored');
        await offline(1);
        await shows(message, true);
        const [wait] = await page.$$(
            `xpath/.//div[contains(@class, "MuiPaper-outlined")][.//p[contains(., "${message}")]]//button[contains(., "Nicht melden, bis sie wieder online ist")]`,
        );
        assert.ok(wait, 'button "Nicht melden, bis sie wieder online ist"');
        await wait.evaluate(button => button.click());
        await shows('bis wieder online', true);
        assert.deepEqual(await settings('untilBack'), [id]);
        const active = () =>
            page.evaluate(() => JSON.parse(window.states['admin.0.health.report'].val).issues.map(issue => issue.id));
        assert.ok(!(await active()).includes(id));

        // online for more than a minute: from now on it is reported again
        await page.evaluate(() => {
            window.states['hue.0.info.connection'] = { val: true, lc: Date.now() - 120_000 };
            return window.backend.tick();
        });
        assert.deepEqual([await settings('untilBack'), await settings('ignored')], [[], ignoredBefore]);
        await offline(1);
        assert.ok((await active()).includes(id));
        // the page moved it from "not reported" back to the list
        await shows('bis wieder online', false);
        await shows(message, true);
        await page.evaluate(() => {
            delete window.states['hue.0.info.connection'];
            return window.backend.tick();
        });
        await shows(message, false);
    });

    it('deletes the old states without an object, keeps the new ones and copies their IDs', async () => {
        await page.evaluate(() => {
            const day = 86_400_000;
            const orphans = { 'admin.0.fresh': { val: 1, ts: Date.now() - day, from: 'system.adapter.web.0' } };
            for (let i = 10; i < 35; i++) {
                orphans[`admin.0.0_userdata.0.old.${i}`] = {
                    val: i,
                    ts: Date.now() - 400 * day,
                    from: 'system.adapter.javascript.0',
                };
            }
            Object.assign(window.states, orphans);
            // the fake adapter knows no patterns: js-controller reads the IDs of all states with them
            const adapter = window.backend.adapter;
            window.readStates = adapter.getForeignStatesAsync;
            adapter.getForeignStatesAsync = async ids =>
                typeof ids === 'string'
                    ? Object.fromEntries(
                          Object.keys(orphans)
                              .filter(id => id.startsWith(ids[0]) && window.states[id])
                              .map(id => [id, window.states[id]]),
                      )
                    : window.readStates.call(adapter, ids);
            document.execCommand = () => {
                window.copied = document.getSelection().toString();
                return true;
            };
        });
        await click('Erneut prüfen');
        await page.waitForFunction(() => /26 Zustände in admin\.0 haben kein Objekt/.test(document.body.textContent));
        assert.match(
            await text(),
            /\(zuletzt geschrieben von web\.0: [^)]+\)\. 1 davon nicht zum Löschen angeboten: in den letzten 30 Tagen geschrieben/,
        );
        const card =
            'xpath/.//div[contains(@class, "MuiPaper-outlined")][.//p[contains(., "26 Zustände in admin.0 haben kein Objekt")]]';
        const [copy] = await page.$$(`${card}//button[@aria-label="IDs als Array für ein Skript kopieren"]`);
        await copy.evaluate(button => button.click());
        await page.waitForFunction(() => /Kopiert/.test(document.body.textContent));
        const copied = new Function(`return ${await page.evaluate(() => window.copied)}`)();
        assert.equal(copied.length, 26);
        assert.ok(copied.includes('admin.0.fresh'));

        // the object browser does not show these states: a click on an ID shows what is in it
        assert.ok(await page.$(`${card}//span[contains(., "Zustands-IDs:")]`));
        const [stateId] = await page.$$(`${card}//li//button[. = "admin.0.0_userdata.0.old.10"]`);
        await stateId.evaluate(button => button.click());
        const dialog = '[aria-labelledby="mio-state-title"]';
        await page.waitForSelector(`${dialog} dl`);
        const shown = await page.$eval(dialog, element => element.textContent);
        assert.match(shown, /admin\.0\.0_userdata\.0\.old\.10/);
        assert.match(shown, /Wert10Typnumber/);
        assert.match(shown, /system\.adapter\.javascript\.0/);
        const [close] = await page.$$('xpath/.//div[@role="dialog"]//button[contains(., "Schließen")]');
        await close.click();
        await page.waitForSelector(dialog, { hidden: true });

        const [fix] = await page.$$(`${card}//button[contains(., "Mio beheben lassen")]`);
        await fix.evaluate(button => button.click());
        await page.waitForSelector('[aria-labelledby="mio-fix-title"]');
        await click('Alle anzeigen (25)');
        const listed = await page.$$eval('[aria-labelledby="mio-fix-title"] li', items =>
            items.map(li => li.textContent),
        );
        assert.equal(listed.length, 25);
        assert.ok(!listed.some(id => id.startsWith('admin.0.fresh')));
        // each ID with the day it was written last, and why the pause is no proof
        assert.ok(
            listed.every(id => / · |zuletzt geschrieben am /.test(id)),
            listed[0],
        );
        assert.match(await text(), /Angeboten werden nur Zustände, die 30 Tage lang niemand geschrieben hat/);
        assert.match(
            await text(),
            /25 Zustände ohne Objekt von admin\.0 löschen, die seit 30 Tagen niemand geschrieben hat/,
        );
        // written again meanwhile: this one stays, too
        await page.evaluate(() => {
            window.states['admin.0.0_userdata.0.old.12'].ts = Date.now() - 2 * 3_600_000;
        });
        await click('Erlauben');
        await page.waitForFunction(() => /2 Zustände in admin\.0 haben kein Objekt/.test(document.body.textContent));
        const left = await page.evaluate(() => Object.keys(window.states).filter(id => id.startsWith('admin.0.')));
        assert.deepEqual(left.filter(id => !id.startsWith('admin.0.health')).sort(), [
            'admin.0.0_userdata.0.old.12',
            'admin.0.fresh',
        ]);
        await page.evaluate(() => {
            window.backend.adapter.getForeignStatesAsync = window.readStates;
            delete window.states['admin.0.0_userdata.0.old.12'];
            delete window.states['admin.0.fresh'];
        });
    });

    it('tells where a kept state without an object is named, also in a group and in its dialog (#3911)', async () => {
        const ids = ['admin.0.devices.phone', 'hue.0.devices.phone'];
        const script = 'script.js.common.Presence';
        await page.evaluate(
            (orphans, scriptId) => {
                for (const id of orphans) {
                    window.states[id] = {
                        val: true,
                        ts: Date.now() - 400 * 86_400_000,
                        from: 'system.adapter.javascript.0',
                    };
                }
                // the script names the folder of one state and the other state itself
                window.objects[scriptId] = {
                    _id: scriptId,
                    type: 'script',
                    common: {
                        name: 'Presence',
                        engine: 'system.adapter.javascript.0',
                        source: "const folder = 'hue.0.devices'; getState('admin.0.devices.phone');",
                    },
                    native: {},
                };
                const adapter = window.backend.adapter;
                window.readStates = adapter.getForeignStatesAsync;
                adapter.getForeignStatesAsync = async pattern =>
                    typeof pattern === 'string'
                        ? Object.fromEntries(
                              orphans.filter(id => id.startsWith(pattern[0])).map(id => [id, window.states[id]]),
                          )
                        : window.readStates.call(adapter, pattern);
            },
            ids,
            script,
        );
        const [again] = await page.$$('xpath/.//button[contains(., "Erneut prüfen")]');
        await again.evaluate(button => button.click());
        // two instances: one card with a line for each (the card of the test before has two IDs, too)
        await page.waitForFunction(() => document.querySelectorAll('li li [data-id-note]').length === 2);
        const notes = await page.$$eval('li li [data-id-note]', items => items.map(item => item.textContent));
        assert.equal(notes.length, 2);
        assert.ok(
            notes.some(note => note.endsWith(`geschützt: genannt in ${script}`)),
            notes.join('\n'),
        );
        assert.ok(
            notes.some(note => note.endsWith(`geschützt: sein Ordner hue.0.devices wird in ${script} genannt`)),
            notes.join('\n'),
        );
        // the place opens from the list
        const route = `#tab-javascript/script/${script}`;
        await page.$eval('li li [data-id-note] button', button => button.click());
        await page.waitForFunction(hash => window.location.hash === hash, {}, route);
        await page.evaluate(() => (window.location.hash = ''));

        // and from the dialog of the state
        const [stateId] = await page.$$('xpath/.//li//button[. = "hue.0.devices.phone"]');
        await stateId.evaluate(button => button.click());
        const place = '[aria-labelledby="mio-state-title"] [data-used-by]';
        await page.waitForSelector(place);
        assert.match(
            await page.$eval(place, element => element.textContent),
            /sein Ordner hue\.0\.devices wird in script\.js\.common\.Presence genannt/,
        );
        await page.$eval(`${place} button`, button => button.click());
        await page.waitForSelector('[aria-labelledby="mio-state-title"]', { hidden: true });
        await page.waitForFunction(hash => window.location.hash === hash, {}, route);

        await page.evaluate(
            (orphans, scriptId) => {
                window.location.hash = '';
                window.backend.adapter.getForeignStatesAsync = window.readStates;
                orphans.forEach(id => delete window.states[id]);
                delete window.objects[scriptId];
            },
            ids,
            script,
        );
    });

    it('shows what an adapter has to repair in its own objects apart, without counting it (#3854)', async () => {
        // a click by script: a closing dialog of the test before may still lie over the page
        const press = async label => {
            const [button] = await page.$$(`xpath/.//button[contains(., "${label}")]`);
            assert.ok(button, `button "${label}"`);
            await button.evaluate(b => b.click());
        };
        // only what is shown: the texts of the bundle and the closed sections are left out
        const shows = re => page.evaluate(source => new RegExp(source, 'i').test(document.body.innerText), re.source);
        const waitShown = (re, not) =>
            page.waitForFunction(
                (source, without) => new RegExp(source, 'i').test(document.body.innerText) !== without,
                {},
                re.source,
                !!not,
            );
        /** Check again and wait for the new report: its score and the number of adapter diagnostics */
        const check = async () => {
            const last = await page.evaluate(() => window.backend.monitor.details(true).report.checkedAt);
            await waitShown(/Erneut prüfen/);
            await press('Erneut prüfen');
            await page.waitForFunction(
                old => {
                    const details = window.backend.monitor.details(true);
                    return !details.running && details.report.checkedAt > old;
                },
                {},
                last,
            );
            await waitShown(/Erneut prüfen/);
            return page.evaluate(() => {
                const { report } = window.backend.monitor.details(true);
                return { score: report.score, diagnostics: report.findings.filter(f => f.diagnostic).length };
            });
        };
        const missing = /2 Ordner, Kanäle oder Geräte über den Objekten von hue\.0 fehlen/;
        const extra = 'hue.0.extra.deep.on';
        const before = await check();
        await page.evaluate(id => {
            window.objects[id] = {
                _id: id,
                type: 'state',
                common: { name: 'on', type: 'boolean', role: 'switch', read: true, write: true },
                native: {},
            };
        }, extra);
        const after = await check();
        assert.deepEqual(after, { score: before.score, diagnostics: before.diagnostics + 1 }, 'the score stays');
        const button = `Adapter-Diagnose: ${after.diagnostics}`;
        await waitShown(new RegExp(button));
        assert.equal(await shows(missing), false, 'not in the list of findings');
        await press(button);
        await waitShown(missing);
        assert.ok(
            await shows(/Um diese Objekte und Zustände kümmert sich der Adapter: Normalerweise ist nichts zu tun/),
        );
        assert.ok(await shows(/Diese zählen nicht zur Punktzahl/));

        // the text for an issue of the adapter (#3896)
        await page.evaluate(() => (window.objects['system.adapter.hue.0'].common.version = '3.17.0'));
        const label = 'Text für ein GitHub-Issue';
        await page.waitForFunction(
            (name, about) =>
                // the line of a group, or the card of a single finding
                [...document.querySelectorAll('.mio-live li, .mio-live:not(:has(li))')]
                    .filter(card => new RegExp(about).test(card.innerText))
                    .flatMap(card => [...card.querySelectorAll('button')])
                    .some(button => {
                        const found = button.title === name || button.innerText.trim() === name;
                        if (found) {
                            button.click();
                        }
                        return found;
                    }),
            {},
            label,
            missing.source,
        );
        const field = await page.waitForSelector(`textarea[aria-label="${label}"]`);
        const issue = await field.evaluate(element => element.value);
        assert.match(issue, /^### Missing folders and channels above objects/);
        assert.match(issue, /hue\.0\.extra\n/);
        assert.match(issue, /- Adapter hue: 3\.17\.0\n- Node\.js: 22\.12\.0/);
        await page.keyboard.press('Escape');
        await page.waitForFunction(name => !document.querySelector(`textarea[aria-label="${name}"]`), {}, label);

        await page.evaluate(id => Reflect.deleteProperty(window.objects, id), extra);
        assert.deepEqual(await check(), before);
        assert.equal(await shows(missing), false);
    });

    it('frees up disk space: deletes what the user chose and offers the commands for root', async () => {
        await page.evaluate(() => {
            const GB = 1024 ** 3;
            const backup = (day, keep) => ({
                id: `/opt/iobroker/backups/iobroker_2026_12_0${day}-02_00_00_backupiobroker.tar.gz`,
                name: `iobroker_2026_12_0${day}-02_00_00_backupiobroker.tar.gz`,
                size: 0.4 * GB,
                mtime: Date.UTC(2026, 11, day),
                ...(keep ? { keep: true } : {}),
            });
            const report = after => ({
                host: 'home',
                scanned: true,
                platform: 'linux',
                docker: false,
                disk: { size: 32 * GB, free: after ? 2.6 * GB : 1.4 * GB },
                checkedAt: Date.now(),
                look: ["df -h '/opt/iobroker'"],
                categories: [
                    {
                        key: 'backups',
                        paths: ['/opt/iobroker/backups'],
                        size: after ? 0 : 0.8 * GB,
                        canDelete: true,
                        items: after
                            ? [backup(5, true), backup(4, true), backup(3, true)]
                            : [backup(5, true), backup(4, true), backup(3, true), backup(2), backup(1)],
                        commands: ['sudo -H -u iobroker rm -- ...'],
                    },
                    ...(after
                        ? []
                        : [
                              {
                                  key: 'logs',
                                  paths: ['/opt/iobroker/log'],
                                  size: 0.1 * GB,
                                  canDelete: true,
                                  items: [
                                      {
                                          id: '/opt/iobroker/log/iobroker.2026-12-01.log',
                                          name: 'iobroker.2026-12-01.log',
                                          size: 0.1 * GB,
                                          mtime: Date.UTC(2026, 11, 1),
                                      },
                                  ],
                                  commands: ['sudo -H -u iobroker find ...'],
                              },
                              // on Windows the owner of a file is unknown: listed, but not proposed
                              {
                                  key: 'systemTmp',
                                  paths: ['C:\\Windows\\TEMP'],
                                  size: 0.5 * GB,
                                  canDelete: true,
                                  optIn: true,
                                  items: [
                                      {
                                          id: 'C:\\Windows\\TEMP\\other.tmp',
                                          name: 'C:\\Windows\\TEMP\\other.tmp',
                                          size: 0.5 * GB,
                                          mtime: Date.UTC(2026, 11, 1),
                                      },
                                  ],
                                  commands: [],
                              },
                          ]),
                    {
                        key: 'aptCache',
                        paths: ['/var/cache/apt/archives'],
                        size: 0.3 * GB,
                        canDelete: false,
                        root: true,
                        commands: ['sudo apt-get clean'],
                    },
                ],
            });
            window.backend.disk = message =>
                message.cmd === 'scan'
                    ? report(false)
                    : { freed: 0.8 * GB, deleted: 2, errors: [], report: report(true) };
        });
        await click('Speicherplatz freigeben');
        // what admin deletes itself and what only root may delete, without the temporary folder of the system
        await page.waitForFunction(() => /1\.2 GB können auf home freigegeben werden/.test(document.body.textContent));
        assert.equal(
            await page.evaluate(
                () => document.querySelector('input[aria-label="Temporärer Ordner des Systems"]').checked,
            ),
            false,
        );
        assert.match(await text(), /Dateien aller Programme/);
        assert.match(await text(), /1\.4 GB von 32\.0 GB frei/);
        assert.match(await text(), /Nur root darf das löschen/);
        assert.match(await text(), /sudo apt-get clean/);
        // the newest backups stay: proposed are the two old ones
        await click('5 Einträge');
        await page.waitForFunction(
            () => document.querySelectorAll('[data-category="backups"] input:checked').length === 3,
        );
        // without the log files
        await page.click('input[aria-label="Alte Logdateien"]');
        await click('819.2 MB löschen');
        // the question stands in place of the buttons: always in sight, also below a long list
        await page.waitForFunction(() =>
            /819\.2 MB endgültig löschen\?/.test(document.querySelector('.MuiDialogActions-root')?.textContent || ''),
        );
        await click('Ja, löschen');
        await page.waitForFunction(() =>
            /819\.2 MB freigegeben: 2 Dateien und Ordner gelöscht/.test(document.body.textContent),
        );
        const sent = await page.evaluate(() => window.backend.diskSent);
        assert.deepEqual(sent[0], { cmd: 'scan' });
        assert.deepEqual(sent[1], {
            cmd: 'clean',
            host: 'home',
            selection: {
                backups: [
                    '/opt/iobroker/backups/iobroker_2026_12_02-02_00_00_backupiobroker.tar.gz',
                    '/opt/iobroker/backups/iobroker_2026_12_01-02_00_00_backupiobroker.tar.gz',
                ],
                logs: [],
            },
        });
        // the report after it: nothing more to delete by admin
        assert.match(await text(), /2\.6 GB von 32\.0 GB frei/);
        await click('Schließen');
        await page.waitForFunction(() => !document.querySelector('[aria-labelledby="mio-disk-title"]'));
    });

    it('expands usage previews for VIS-2 and scripts and copies every missing ID even when collapsed', async () => {
        const copyLabel = 'IDs als Array für ein Skript kopieren';
        const configure = sources =>
            page.evaluate(async list => {
                window.usages = { sources: {} };
                for (const source of list) {
                    const vis = source === 'vis-2.0';
                    const prefix = vis ? 'preview.0.vis' : 'preview.0.script';
                    window.usages.sources[source] = {
                        usages: Array.from({ length: 7 }, (_, index) => ({
                            id: `${prefix}.${index + 1}`,
                            where: vis
                                ? ['Preview', 'View', `Widget w000${index + 1}`]
                                : ['PreviewScript', `Line ${index + 1}`],
                            ...(vis ? {} : { objectId: 'script.js.PreviewScript' }),
                            link: `#preview${index + 1}`,
                        })),
                    };
                }
                await window.backend.monitor.handle({ cmd: 'check' }, true);
            }, sources);
        await page.evaluate(() => {
            document.execCommand = command => {
                if (command === 'copy') {
                    window.copiedUsage = window.getSelection().toString();
                    return true;
                }
                return false;
            };
        });
        try {
            for (const sources of [['vis-2.0'], ['javascript.0'], ['vis-2.0', 'javascript.0']]) {
                await configure(sources);
                for (const source of sources) {
                    const prefix = source === 'vis-2.0' ? 'preview.0.vis' : 'preview.0.script';
                    await page.waitForFunction(p => document.body.textContent.includes(`${p}.5`), {}, prefix);
                    // A standalone card and a member in a grouped card both put copy beside the finding heading.
                    const copy = await page.evaluateHandle(
                        (label, p) =>
                            [...document.querySelectorAll('button')].find(
                                button =>
                                    button.getAttribute('aria-label') === label &&
                                    button.parentElement.parentElement.textContent.includes(`${p}.1`),
                            ),
                        copyLabel,
                        prefix,
                    );
                    const copyButton = copy.asElement();
                    assert.ok(copyButton, `copy button for ${source}`);
                    const panel = await copyButton.evaluateHandle(button => button.parentElement.parentElement);
                    const panelText = () => panel.evaluate(element => element.textContent);
                    assert.match(await panelText(), new RegExp(`${prefix.replaceAll('.', '\\.')}\\.5`));
                    assert.ok(!(await panelText()).includes(`${prefix}.6`));
                    await copyButton.evaluate(button => button.click());
                    const copied = await page.evaluate(() => window.copiedUsage);
                    assert.equal(
                        copied,
                        `[\n${Array.from({ length: 7 }, (_, index) => `    '${prefix}.${index + 1}',\n`).join('')}]`,
                    );
                    await panel.evaluate(element => element.querySelector('button[aria-expanded="false"]').click());
                    await page.waitForFunction(p => document.body.textContent.includes(`${p}.7`), {}, prefix);
                    assert.ok((await panelText()).includes(`${prefix}.7`));
                    await panel.evaluate(element => element.querySelector('button[aria-expanded="true"]').click());
                    await page.waitForFunction(p => !document.body.textContent.includes(`${p}.7`), {}, prefix);
                    await panel.dispose();
                    await copy.dispose();
                }
            }
        } finally {
            await page.evaluate(() => {
                delete document.execCommand;
            });
        }
    });

    it('repairs aliases directly from Health', async () => {
        await page.evaluate(async () => {
            window.objects['alias.0.light'] = {
                _id: 'alias.0.light',
                type: 'state',
                common: { alias: { id: 'hue.0.lamp.old', read: '!val' } },
                native: {},
            };
            await window.backend.monitor.handle({ cmd: 'check' }, true);
        });
        const openAlias = async () => {
            await page.waitForFunction(() =>
                [...document.querySelectorAll('button')].some(
                    button =>
                        button.getAttribute('aria-label') === 'Alias reparieren' ||
                        button.textContent === 'Alias reparieren',
                ),
            );
            // The action belongs to the actual alias finding, not the general Mio bulk repair.
            await page.evaluate(() =>
                [...document.querySelectorAll('button')]
                    .find(
                        button =>
                            (button.getAttribute('aria-label') === 'Alias reparieren' ||
                                button.textContent === 'Alias reparieren') &&
                            button.parentElement.parentElement.textContent.includes('alias.0.light'),
                    )
                    .click(),
            );
            await page.waitForSelector('[aria-labelledby="health-alias-title"] input');
        };
        await openAlias();
        const originalViewport = page.viewport();
        try {
            for (const width of [1280, 390, 320]) {
                await page.setViewport({ ...originalViewport, width });
                await page.waitForFunction(() => {
                    const dialog = document.querySelector('[aria-labelledby="health-alias-title"]');
                    const button = [...dialog.querySelectorAll('button')].find(
                        el => el.textContent.trim() === 'ID auswählen',
                    );
                    if (!button) {
                        return false;
                    }
                    const range = document.createRange();
                    range.selectNodeContents(button);
                    const text = range.getBoundingClientRect();
                    const bounds = button.getBoundingClientRect();
                    const dialogBounds = dialog.getBoundingClientRect();
                    return (
                        getComputedStyle(button).whiteSpace === 'nowrap' &&
                        text.width <= bounds.width &&
                        bounds.right <= dialogBounds.right + 1
                    );
                });
            }
        } finally {
            await page.setViewport(originalViewport);
        }
        const field = '[aria-labelledby="health-alias-title"] input';
        await page.$eval(field, el => el.focus());
        await page.$eval(field, el => el.select());
        await page.type(field, 'hue.0.lamp');
        await click('Speichern');
        await page.waitForFunction(() =>
            document
                .querySelector('[aria-labelledby="health-alias-title"]')
                .textContent.includes('Bitte einen vorhandenen Zustand'),
        );
        assert.equal(await page.evaluate(() => window.objects['alias.0.light'].common.alias.id), 'hue.0.lamp.old');
        await page.$eval(field, el => el.select());
        await page.type(field, 'hue.0.lamp.on');
        await click('Speichern');
        await page.waitForFunction(() => !document.querySelector('[aria-labelledby="health-alias-title"]'));
        assert.deepEqual(await page.evaluate(() => window.objects['alias.0.light'].common.alias), {
            id: 'hue.0.lamp.on',
            read: '!val',
        });
    });
});
