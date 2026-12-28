const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure without starting or changing a js-controller installation
describe('Color picker of the user dialog (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;

    /** Drag the pointer over an area of the picker, and return the crash and the color the parent got */
    const drag = async (color, area, late) => {
        await page.evaluate((_color, _late) => window.openUser(_color, _late), color, late);
        // the bar with the color next to the text field opens the picker
        await page.waitForSelector('[role="dialog"]');
        await page.evaluate(() => {
            const bars = [...document.querySelectorAll('[role="dialog"] div')].filter(
                el =>
                    el.firstElementChild &&
                    getComputedStyle(el).cursor === 'pointer' &&
                    getComputedStyle(el.firstElementChild).height === '14px',
            );
            bars.pop().click();
        });
        const element = await page.waitForSelector(`.react-colorful__${area}`);
        // the popup grows while it opens
        await new Promise(resolve => setTimeout(resolve, 400));
        const box = await element.boundingBox();
        await page.mouse.move(box.x + 5, box.y + box.height / 2);
        await page.mouse.down();
        for (let i = 0; i < 40; i++) {
            await page.mouse.move(
                box.x + 5 + (box.width - 10) * Math.abs(Math.sin(i / 9)),
                box.y + 5 + (box.height - 10) * Math.abs(Math.cos(i / 7)),
            );
        }
        await page.mouse.up();
        await new Promise(resolve => setTimeout(resolve, 100));
        return page.evaluate(() => ({ crash: window.crash, color: window.color }));
    };

    before(async () => {
        const modules = path.join(__dirname, '../src-admin/node_modules');
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/colorPicker.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            platform: 'browser',
            format: 'esm',
            jsx: 'automatic',
            nodePaths: [modules],
            // one React and one MUI: those of the GUI, not those of the adapter
            alias: {
                '@': path.join(__dirname, '../src-admin/src'),
                ...Object.fromEntries(
                    ['react', 'react-dom', '@mui/material', '@mui/icons-material'].map(name => [
                        name,
                        path.join(modules, name),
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
        await page.setViewport({ width: 1200, height: 900 });
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => window.openUser);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    for (const [color, area, late] of [
        ['', 'saturation', false],
        ['#ff0000', 'saturation', false],
        ['#ff0000', 'hue', false],
        ['#ff0000', 'saturation', true],
    ]) {
        it(`reports the color while "${area}" is dragged from "${color}"${late ? ', also to a slow parent' : ''}`, async () => {
            const result = await drag(color, area, late);
            assert.equal(result.crash, null);
            assert.match(result.color, color ? /^#[0-9a-f]{6}$/ : /^rgb\(/);
            assert.notEqual(result.color, color);
        });
    }
});
