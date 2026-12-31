const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');

describe('Usages of a state (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let page;
    const errors = [];

    before(async () => {
        const modules = path.join(__dirname, '../src-admin/node_modules');
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/stateUsages.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            platform: 'browser',
            jsx: 'automatic',
            nodePaths: [modules],
            alias: {
                '@': path.join(__dirname, '../src-admin/src'),
                ...Object.fromEntries(
                    ['react', 'react-dom', '@mui/material', '@mui/icons-material'].map(name => [
                        name,
                        path.join(modules, name),
                    ]),
                ),
            },
            // an alias cannot replace the relative import of the helper
            plugins: [
                {
                    name: 'pushRequestStub',
                    setup: pluginBuild =>
                        pluginBuild.onResolve({ filter: /\/pushRequest$/ }, () => ({
                            path: path.join(__dirname, 'fixtures/pushRequestStub.js'),
                        })),
                },
            ],
            loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.css': 'empty' },
            define: { 'process.env.NODE_ENV': '"production"' },
        });
        const { default: puppeteer } = await import('puppeteer');
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        page = await browser.newPage();
        page.setDefaultTimeout(10_000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setContent('<!doctype html><html><body><div id="root"></div></body></html>');
        await page.addScriptTag({ content: result.outputFiles.find(file => file.path.endsWith('.js')).text });
    });

    after(async () => {
        await browser?.close();
        assert.deepEqual(errors, []);
    });

    const show = async (usages, compact) => {
        await page.evaluate((answer, small) => window.showUsages(answer, small), usages, compact);
        await page.waitForFunction(() => /Nicht verwendet|Nirgends|verwendet/i.test(document.body.innerText));
        return page.evaluate(() => document.body.innerText);
    };
    const nothing = { sources: { system: { usages: [] } }, asked: ['javascript.0'] };
    nothing.sources['javascript.0'] = { usages: [] };
    const outdated = [{ instance: 'scenes.0', version: '5.6.1' }];
    const hint = /Nicht geprüft, Adapter ist zu alt: scenes\.0 \(< 5\.6\.1\)/;

    for (const compact of [false, true]) {
        const place = compact ? 'delete dialog' : 'object dialog';
        it(`names the adapters that are too old to tell their usages in the ${place}`, async () => {
            assert.match(await show({ ...nothing, outdated }, compact), hint);
            const used = {
                ...nothing,
                sources: {
                    ...nothing.sources,
                    'javascript.0': { usages: [{ id: 'hue.0.lamp.on', where: ['Licht'] }] },
                },
            };
            assert.match(await show({ ...used, outdated }, compact), hint);
            // nothing is too old, or an older backend does not tell it
            assert.doesNotMatch(await show({ ...nothing, outdated: [] }, compact), /zu alt/);
            assert.doesNotMatch(await show(nothing, compact), /zu alt/);
        });
    }
});
