const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// The Christmas decoration in an isolated browser, at a date that the test sets
describe('Christmas decoration (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let url;
    const errors = [];

    /**
     * Opens the fixture with the clock of the page at the given local date
     *
     * @param {number} year the year
     * @param {number} month the month, 1 - 12
     * @param {number} day the day
     * @param {number} [stored] the season in which the decoration is hidden, in `system.config`
     * @param {string} [local] the same, as admin 8.4.1 kept it in the browser
     */
    async function openAt(year, month, day, stored, local) {
        page = await browser.newPage();
        page.setDefaultTimeout(6000);
        page.on('pageerror', error => errors.push(error.message));
        await page.evaluateOnNewDocument(
            (date, value, old) => {
                const RealDate = Date;
                const fixed = new RealDate(...date).getTime();
                class FakeDate extends RealDate {
                    constructor(...args) {
                        super(...(args.length ? args : [fixed]));
                    }
                    static now() {
                        return fixed;
                    }
                }
                window.Date = FakeDate;
                window.storedAdmin = value === undefined ? undefined : { christmasOff: value };
                if (old !== undefined) {
                    window.localStorage.setItem('App.christmasOff', old);
                } else {
                    window.localStorage.removeItem('App.christmasOff');
                }
            },
            [year, month - 1, day, 12],
            stored,
            local,
        );
        await page.goto(url);
        await page.waitForSelector('[data-pose="sitting"] svg');
    }

    const shown = () =>
        page.evaluate(() => ({
            hat: !!document.querySelector('[data-testid="christmas-hat"]'),
            mio: document.querySelectorAll('.mio-hat').length,
            toggle: document.querySelector('button[aria-label]')?.getAttribute('aria-label') || null,
        }));

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/christmas.jsx')],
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
        url = `http://127.0.0.1:${server.address().port}`;
        const { default: puppeteer } = await import('puppeteer');
        // like the other GUI tests: the runners of GitHub (Ubuntu 24.04) allow no sandbox of Chrome
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    });

    afterEach(async () => {
        await page?.close();
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
        assert.deepEqual(errors, []);
    });

    it('decorates admin at Christmas, and the switch hides it for this ioBroker until next December', async () => {
        await openAt(2026, 12, 24);
        // Mio wears the hat in every pose, the scarf only while sitting
        assert.deepEqual(await shown(), {
            hat: true,
            mio: 5,
            toggle: 'Hide the Christmas decoration',
        });

        await page.click('button[aria-label="Hide the Christmas decoration"]');
        await page.waitForSelector('button[aria-label="Show the Christmas decoration"]');
        assert.deepEqual(await shown(), {
            hat: false,
            mio: 0,
            toggle: 'Show the Christmas decoration',
        });
        // in `system.config`, for every browser
        assert.equal(await page.evaluate(() => window.systemConfig.common.admin.christmasOff), 2026);

        await page.click('button[aria-label="Show the Christmas decoration"]');
        await page.waitForSelector('[data-testid="christmas-hat"]');
        assert.equal(await page.evaluate(() => window.systemConfig.common.admin.christmasOff), 0);
    });

    it('takes the switch that admin 8.4.1 kept in the browser to system.config', async () => {
        await openAt(2026, 12, 24, undefined, '2026');
        assert.equal((await shown()).toggle, 'Show the Christmas decoration');
        assert.equal(await page.evaluate(() => window.systemConfig.common.admin.christmasOff), 2026);
        assert.equal(await page.evaluate(() => window.localStorage.getItem('App.christmasOff')), null);
        await page.close();

        // hidden in the browser last season: only forgotten
        await openAt(2026, 12, 24, undefined, '2025');
        assert.equal((await shown()).hat, true);
        assert.equal(await page.evaluate(() => window.systemConfig.common.admin), undefined);
        assert.equal(await page.evaluate(() => window.localStorage.getItem('App.christmasOff')), null);
    });

    it('stays hidden in January of the same season, and comes back next December', async () => {
        await openAt(2027, 1, 3, 2026);
        assert.deepEqual(await shown(), {
            hat: false,
            mio: 0,
            toggle: 'Show the Christmas decoration',
        });
        await page.close();

        await openAt(2027, 12, 1, 2026);
        assert.equal((await shown()).hat, true);
    });

    it('is gone on the 6th of January, without a switch', async () => {
        await openAt(2027, 1, 6);
        assert.deepEqual(await shown(), { hat: false, mio: 0, toggle: null });
    });
});
