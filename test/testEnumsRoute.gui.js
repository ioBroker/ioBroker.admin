const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Routes of the enums tab (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    const errors = [];

    const OFFICE = 'enum.rooms.upstairs.büro/süd';

    const row = id => `[id="enum-row-${id}"]`;
    const clickRow = async id => (await page.waitForSelector(row(id))).click();
    const clickTab = async label =>
        (await page.waitForSelector(`xpath/.//*[@role="tab"][contains(normalize-space(.), "${label}")]`)).click();
    const route = () => page.evaluate(() => decodeURIComponent(window.location.hash));
    /** Wait until the address is the expected one and stays so */
    const expectRoute = async expected => {
        await page
            .waitForFunction(hash => decodeURIComponent(window.location.hash) === hash, {}, expected)
            .catch(async () => assert.equal(await route(), expected));
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.equal(await route(), expected);
    };
    const hasDialog = () => page.evaluate(() => !!document.querySelector('[role="dialog"]'));
    const waitDialog = open =>
        page.waitForFunction(_open => !!document.querySelector('[role="dialog"]') === _open, {}, open);
    /** Open the tab as with a link to it in a new window */
    const open = async (hash, width = 1200) => {
        await page.setViewport({ width, height: 900 });
        await page.evaluate(() => {
            window.closeEnums();
            window.localStorage.clear();
            window.location.hash = '#tab-overview';
        });
        await page.waitForFunction(() => !document.getElementById('root').childElementCount);
        await page.evaluate(_hash => {
            window.location.hash = _hash;
            window.openEnums();
        }, hash);
        await page.waitForSelector('[role="tab"], .MuiToggleButton-root');
    };
    const back = () => page.evaluate(() => window.history.back());
    const forward = () => page.evaluate(() => window.history.forward());

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/enumsRoute.jsx')],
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
        await page.waitForFunction(() => window.openEnums);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
        assert.deepEqual(errors, []);
    });

    it('writes the first enum into the address, and "back" leaves the tab', async () => {
        await open('#tab-enums');
        await expectRoute('#tab-enums/select/enum.rooms.bath');
        await back();
        await expectRoute('#tab-overview');
    });

    it('follows the selection, also with "back" and "forward"', async () => {
        await open('#tab-enums');
        await clickRow('enum.rooms.upstairs');
        await expectRoute('#tab-enums/select/enum.rooms.upstairs');
        await clickRow(OFFICE);
        await expectRoute(`#tab-enums/select/${OFFICE}`);
        await clickTab('Functions');
        await expectRoute('#tab-enums/select/enum.functions.light');

        await back();
        await expectRoute(`#tab-enums/select/${OFFICE}`);
        await page.waitForSelector(row(OFFICE));
        await back();
        await expectRoute('#tab-enums/select/enum.rooms.upstairs');
        await forward();
        await forward();
        await expectRoute('#tab-enums/select/enum.functions.light');
        await page.waitForSelector(row('enum.functions.light'));
    });

    it('opens the enum of a link, also one with a slash in its ID', async () => {
        await open(`#tab-enums/select/${encodeURIComponent(OFFICE)}`);
        await expectRoute(`#tab-enums/select/${OFFICE}`);
        await page.waitForFunction(name => document.body.innerText.includes(name), {}, OFFICE);

        await open('#tab-enums/select/enum.functions.light');
        await expectRoute('#tab-enums/select/enum.functions.light');
        await page.waitForSelector(row('enum.functions.light'));
    });

    it('replaces the address of an enum that does not exist', async () => {
        await open('#tab-enums/select/enum.functions.unknown');
        await expectRoute('#tab-enums/select/enum.functions.light');
        await back();
        await expectRoute('#tab-overview');
    });

    it('replaces the address if the selected enum is deleted', async () => {
        await open('#tab-enums/select/enum.rooms.upstairs');
        await expectRoute('#tab-enums/select/enum.rooms.upstairs');
        await page.evaluate(id => {
            window.deleteEnum(id);
            window.deleteEnum('enum.rooms.upstairs');
        }, OFFICE);
        await expectRoute('#tab-enums/select/enum.rooms.bath');
    });

    it('opens the edit dialog with its address and closes it with "back"', async () => {
        await open('#tab-enums/edit/enum.rooms.bath');
        await waitDialog(true);
        await expectRoute('#tab-enums/edit/enum.rooms.bath');

        await open('#tab-enums/select/enum.rooms.bath');
        await expectRoute('#tab-enums/select/enum.rooms.bath');
        await page.evaluate(() => {
            window.location.hash = '#tab-enums/edit/enum.rooms.bath';
        });
        await waitDialog(true);
        await back();
        await waitDialog(false);
        await expectRoute('#tab-enums/select/enum.rooms.bath');
    });

    it('keeps the edit dialog with changes on "back"', async () => {
        await open('#tab-enums/select/enum.rooms.bath');
        await expectRoute('#tab-enums/select/enum.rooms.bath');
        await page.evaluate(() => {
            window.location.hash = '#tab-enums/edit/enum.rooms.bath';
        });
        await waitDialog(true);
        await (await page.waitForSelector('[role="dialog"] input[type="text"]')).type('x');
        await back();
        await expectRoute('#tab-enums/edit/enum.rooms.bath');
        assert.equal(await hasDialog(), true);
    });

    it('has an address for the assignment', async () => {
        await open('#tab-enums/select/enum.functions.light');
        await (await page.waitForSelector('button[value="assignment"]')).click();
        await expectRoute('#tab-enums/assignment');
        await back();
        await expectRoute('#tab-enums/select/enum.functions.light');
        await page.waitForSelector(row('enum.functions.light'));
    });

    it('leaves the address to the dialogs of the app', async () => {
        await open('#tab-enums/select/enum.functions.light');
        await expectRoute('#tab-enums/select/enum.functions.light');
        await page.evaluate(() => {
            window.location.hash = '#tab-enums/system';
        });
        await expectRoute('#tab-enums/system');
        await page.evaluate(() => {
            window.location.hash = '#tab-enums';
        });
        await expectRoute('#tab-enums/select/enum.functions.light');
    });

    it('goes back from the details to the list on narrow screens', async () => {
        await open('#tab-enums', 600);
        await expectRoute('#tab-enums/category/enum.rooms');
        await clickRow('enum.rooms.upstairs');
        await expectRoute('#tab-enums/select/enum.rooms.upstairs');
        await page.waitForFunction(selector => !document.querySelector(selector), {}, row('enum.rooms.bath'));
        await back();
        await expectRoute('#tab-enums/category/enum.rooms');
        await page.waitForSelector(row('enum.rooms.bath'));
    });
});
