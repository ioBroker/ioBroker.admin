const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const path = require('node:path');
const { build } = require('esbuild');

// Uses the existing Mocha/Puppeteer infrastructure, but never starts or connects to ioBroker.
describe('Instance title width (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let server;
    let page;
    let url;
    const separator = '[role="separator"]';
    const summary = '.MuiAccordionSummary-root';

    before(async () => {
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/instanceTitleWidth.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            platform: 'browser',
            format: 'esm',
            jsx: 'automatic',
            nodePaths: [path.join(__dirname, '../src-admin/node_modules')],
            alias: { '@': path.join(__dirname, '../src-admin/src') },
            loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.gif': 'dataurl', '.css': 'empty' },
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
        page = await browser.newPage();
        page.on('pageerror', error => console.error('Browser fixture:', error.message));
        await page.setViewport({ width: 1920, height: 900 });
        await page.goto(url);
        await page.waitForSelector(separator);
    });

    after(async () => {
        await browser?.close();
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    beforeEach(async () => {
        await page.setViewport({ width: 1920, height: 900 });
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        await page.waitForSelector(separator);
    });

    async function widths() {
        return page.$$eval(separator, nodes =>
            nodes.map(node => ({
                value: Number(node.getAttribute('aria-valuenow')),
                actual: Math.round(node.parentElement.parentElement.getBoundingClientRect().width),
            })),
        );
    }

    it('defaults all title containers to 200 pixels', async () => {
        assert.deepEqual(await widths(), [
            { value: 200, actual: 200 },
            { value: 200, actual: 200 },
        ]);
    });

    it('has one keyboard tab stop, a 24px hit area and a translated default width', async () => {
        const handles = await page.$$eval(separator, nodes =>
            nodes.map(node => ({
                tabIndex: node.tabIndex,
                width: node.getBoundingClientRect().width,
                height: node.getBoundingClientRect().height,
                label: node.getAttribute('aria-label'),
            })),
        );
        assert.deepEqual(
            handles.map(handle => handle.tabIndex),
            [0, -1],
        );
        for (const handle of handles) {
            assert.ok(handle.width >= 24 && handle.height >= 24);
            assert.ok(handle.label.includes('200 pixels'));
            assert.ok(!handle.label.includes('%s'));
        }
        // Handles outside the tab order still accept mouse input.
        await page.click(`${separator}[tabindex="-1"]`, { count: 2 });
        assert.equal(await page.$eval(`${separator}[tabindex="-1"]`, node => node === document.activeElement), true);
    });

    it('batches pointer moves and flushes the final width on release', async () => {
        await page.evaluate(() => (document.body.style.userSelect = 'text'));
        const box = await (await page.$(separator)).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        const result = await page.$eval(separator, node => {
            const start = node.getBoundingClientRect();
            const pointer = { bubbles: true, pointerId: 1, isPrimary: true, button: 0 };
            const duringDrag = document.body.style.userSelect;
            window.titleWidthChanges = 0;
            for (let delta = 1; delta <= 200; delta++) {
                node.dispatchEvent(
                    new PointerEvent('pointermove', { ...pointer, clientX: start.x + start.width / 2 + delta }),
                );
            }
            const beforeRelease = window.titleWidthChanges;
            node.dispatchEvent(new PointerEvent('pointerup', { ...pointer, clientX: start.x + 200 }));
            return {
                duringDrag,
                afterDrag: document.body.style.userSelect,
                beforeRelease,
                afterRelease: window.titleWidthChanges,
            };
        });
        await page.mouse.up();
        assert.deepEqual(result, { duringDrag: 'none', afterDrag: 'text', beforeRelease: 0, afterRelease: 1 });
        assert.equal((await widths())[0].value, 400);
        assert.equal(await page.evaluate(() => localStorage.getItem('Instances.titleWidth')), '400');
    });

    it('updates live at most once per animation frame', async () => {
        const box = await (await page.$(separator)).boundingBox();
        const x = box.x + box.width / 2;
        await page.mouse.move(x, box.y + box.height / 2);
        await page.mouse.down();
        const changes = await page.$eval(
            separator,
            async (node, x) => {
                window.titleWidthChanges = 0;
                for (let delta = 1; delta <= 200; delta++) {
                    node.dispatchEvent(
                        new PointerEvent('pointermove', {
                            bubbles: true,
                            pointerId: 1,
                            isPrimary: true,
                            clientX: x + delta,
                        }),
                    );
                }
                await new Promise(resolve => requestAnimationFrame(resolve));
                return window.titleWidthChanges;
            },
            x,
        );
        assert.equal(changes, 1);
        await page.waitForFunction(
            () => document.querySelector('[role="separator"]').getAttribute('aria-valuenow') === '400',
        );
        await page.mouse.up();
        assert.equal((await widths())[1].value, 400);
    });

    it('restores text selection after pointer cancellation, capture loss and unmount', async () => {
        for (const end of ['pointercancel', 'lostpointercapture', 'unmount']) {
            await page.reload();
            await page.waitForSelector(separator);
            await page.evaluate(() => (document.body.style.userSelect = 'text'));
            const box = await (await page.$(separator)).boundingBox();
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.down();
            const restored = await page.$eval(
                separator,
                (node, end) => {
                    const pointer = { bubbles: true, pointerId: 1, isPrimary: true, button: 0 };
                    node.dispatchEvent(new PointerEvent('pointermove', { ...pointer, clientX: 50 }));
                    if (end === 'unmount') {
                        window.unmountFixture();
                    } else {
                        node.dispatchEvent(new PointerEvent(end, pointer));
                    }
                    return document.body.style.userSelect;
                },
                end,
            );
            await page.mouse.up();
            assert.equal(restored, 'text', end);
        }
    });

    it('drags all rows to 400 pixels, persists after reload, and leaves accordions closed', async () => {
        const handle = await page.$(separator);
        const box = await handle.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 10 });
        await page.mouse.up();
        // A slow runner (Windows on GitHub) may deliver the last move after `up()` resolved: wait for it
        await page.waitForFunction(
            selector =>
                [...document.querySelectorAll(selector)].every(node => node.getAttribute('aria-valuenow') === '400'),
            { timeout: 5000 },
            separator,
        );
        assert.deepEqual(await widths(), [
            { value: 400, actual: 400 },
            { value: 400, actual: 400 },
        ]);
        assert.deepEqual(await page.$$eval(summary, nodes => nodes.map(node => node.getAttribute('aria-expanded'))), [
            'false',
            'false',
        ]);
        assert.equal(await page.$('[role="dialog"]'), null);
        await page.reload();
        await page.waitForSelector(separator);
        assert.deepEqual(await widths(), [
            { value: 400, actual: 400 },
            { value: 400, actual: 400 },
        ]);
    });

    it('supports arrow keys, larger steps, boundaries and Home/Enter reset without toggling', async () => {
        await page.focus(separator);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.down('Shift');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.up('Shift');
        assert.equal((await widths())[0].value, 260);
        await page.keyboard.press('End');
        await page.keyboard.press('ArrowRight');
        assert.equal((await widths())[0].value, 600);
        await page.keyboard.down('Shift');
        for (let i = 0; i < 12; i++) {
            await page.keyboard.press('ArrowLeft');
        }
        await page.keyboard.up('Shift');
        assert.equal((await widths())[0].value, 100);
        await page.keyboard.press('Home');
        assert.equal((await widths())[0].value, 200);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Space');
        assert.equal((await widths())[0].value, 200);
        assert.equal(await page.evaluate(() => localStorage.getItem('Instances.titleWidth')), null);
        assert.equal(await page.$eval(summary, node => node.getAttribute('aria-expanded')), 'false');
    });

    it('resets by double-clicking the handle', async () => {
        await page.focus(separator);
        await page.keyboard.press('End');
        await page.waitForFunction(
            () => document.querySelector('[role="separator"]').getAttribute('aria-valuenow') === '600',
        );
        await page.click(separator, { count: 2 });
        await page.waitForFunction(
            () => document.querySelector('[role="separator"]').getAttribute('aria-valuenow') === '200',
        );
        assert.equal((await widths())[0].value, 200);
        await page.reload();
        await page.waitForSelector(separator);
        assert.equal((await widths())[0].value, 200);
    });

    it('falls back to 200 for an invalid stored width', async () => {
        await page.evaluate(() => localStorage.setItem('Instances.titleWidth', 'not-a-width'));
        await page.reload();
        await page.waitForSelector(separator);
        assert.equal((await widths())[0].value, 200);
    });

    it('still opens the accordion and the title editor normally', async () => {
        await page.click(summary);
        await page.waitForSelector('[data-testid="details"]');
        assert.equal(await page.$eval(summary, node => node.getAttribute('aria-expanded')), 'true');
        await page.click(summary);
        await page.click('.admin-edit-button');
        await page.waitForSelector('[role="dialog"]');
        assert.equal(await page.$eval(summary, node => node.getAttribute('aria-expanded')), 'false');
    });

    it('keeps the responsive title visibility and controls accessible in narrow windows', async () => {
        await page.focus(separator);
        await page.keyboard.press('End');
        for (const width of [1920, 1000, 801, 600, 360]) {
            await page.setViewport({ width, height: 900 });
            const clippedButtons = await page.$eval(summary, node => {
                const bounds = node.getBoundingClientRect();
                return [...node.querySelectorAll('button')]
                    .filter(button => {
                        const rect = button.getBoundingClientRect();
                        return rect.width > 0 && (rect.left < bounds.left || rect.right > bounds.right);
                    })
                    .map(button => button.outerHTML);
            });
            assert.deepEqual(clippedButtons, [], `Clipped controls at ${width}px`);
        }
        await page.setViewport({ width: 600, height: 900 });
        assert.equal(await page.$eval(separator, node => node.getBoundingClientRect().width), 0);
        await page.click(summary);
        await page.waitForSelector('[data-testid="details"]');
        assert.equal(await page.$eval(summary, node => node.getAttribute('aria-expanded')), 'true');
        await page.setViewport({ width: 1920, height: 900 });
        assert.equal((await widths())[0].value, 600);
    });
});
