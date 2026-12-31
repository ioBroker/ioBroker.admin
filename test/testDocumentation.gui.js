const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');
const { require: requireTs } = require('tsx/cjs/api');

const { buildDocumentation } = requireTs('../src/lib/documentation.ts', __filename);

/** A room with a device whose name is HTML, and a script with a pattern that contains a pipe */
const objects = Object.fromEntries(
    [
        { _id: 'system.host.pi', type: 'host', common: { installedVersion: '8.0.3' } },
        {
            _id: 'system.adapter.javascript.0',
            type: 'instance',
            common: { name: 'javascript', version: '9.0.0', host: 'pi', enabled: true },
        },
        { _id: 'hue.0.lamp', type: 'device', common: { name: '<img src=x onerror="window.hacked=1"> Lamp' } },
        { _id: 'hue.0.lamp.on', type: 'state', common: { name: 'On' } },
        { _id: 'alias.0.lamp', type: 'state', common: { name: 'Lamp', alias: { id: 'hue.0.lamp.on' } } },
        { _id: 'enum.rooms.hall', type: 'enum', common: { name: 'Hall', members: ['hue.0.lamp'] } },
        { _id: 'script.js.Light', type: 'script', common: { name: 'Light' } },
    ].map(obj => [obj._id, obj]),
);
const usages = {
    asked: ['javascript.0'],
    outdated: [],
    sources: {
        'javascript.0': {
            usages: [
                { id: 'hue.0.lamp.on', access: ['write'], where: ['Light'], objectId: 'script.js.Light' },
                { id: 'alias.0.lamp', access: ['trigger', 'read'], where: ['Watch "it" | #1; <b>'], active: false },
                { id: '/^hue\\.0\\.(lamp|plug)/', where: ['Light'], objectId: 'script.js.Light', pattern: true },
            ],
        },
    },
};

describe('Documentation of the installation (isolated browser)', function () {
    this.timeout(120_000);
    let browser;
    let page;
    let markdown;
    const errors = [];

    before(async () => {
        markdown = await buildDocumentation(objects, usages, {
            lang: 'en',
            translate: text => text,
            created: new Date(2026, 11, 31, 12, 0),
            diagrams: true,
        });
        const modules = path.join(__dirname, '../src-admin/node_modules');
        const result = await build({
            entryPoints: [path.join(__dirname, 'fixtures/documentation.jsx')],
            bundle: true,
            write: false,
            outdir: 'out',
            jsx: 'automatic',
            nodePaths: [modules],
            alias: {
                '@/helpers/pushRequest': path.join(__dirname, 'fixtures/pushRequestStub.js'),
                ...Object.fromEntries(['react', 'react-dom'].map(name => [name, path.join(modules, name)])),
            },
            define: { 'process.env.NODE_ENV': '"production"' },
        });
        const { default: puppeteer } = await import('puppeteer');
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        page = await browser.newPage();
        page.setDefaultTimeout(10_000);
        page.on('pageerror', error => errors.push(error.message));
        await page.setContent('<!doctype html><html><body><div id="root"></div></body></html>');
        await page.addScriptTag({ content: result.outputFiles[0].text });
    });

    after(async () => {
        await browser?.close();
        assert.deepEqual(errors, []);
    });

    /** Create the file in a format and return it */
    const create = async (format, withoutDiagrams) => {
        const count = await page.evaluate(() => window.files.length);
        await page.evaluate(text => window.showDialog(text), markdown);
        await (await page.waitForSelector(`input[value="${format}"]`)).click();
        if (withoutDiagrams) {
            await (await page.waitForSelector('input[type="checkbox"]')).click();
        }
        await (await page.waitForSelector('xpath/.//button[contains(., "Datei erstellen")]')).click();
        await page.waitForFunction(number => window.files.length > number, {}, count);
        return page.evaluate(() => window.files.at(-1));
    };

    it('exports the Markdown of the backend unchanged', async () => {
        const file = await create('markdown');
        assert.match(file.name, /^iobroker-documentation-\d{4}-\d\d-\d\d\.md$/);
        assert.match(file.type, /^text\/markdown/);
        assert.equal(file.text, markdown);
    });

    it('asks for the diagrams unless they are switched off (#3886)', async () => {
        await create('html');
        await create('html', true);
        const requests = await page.evaluate(() => window.requests.slice(-2).map(({ diagrams }) => diagrams));
        assert.deepEqual(requests, [true, false]);
    });

    it('draws a diagram in the HTML file, in which names stay text (#3886)', async () => {
        assert.match(markdown, /```mermaid/);
        const file = await create('html');
        const viewer = await browser.newPage();
        await viewer.setContent(file.text);
        const found = await viewer.evaluate(() => ({
            // where a text is broken into lines depends on the fonts of the computer
            texts: [...document.querySelectorAll('svg text')].map(text =>
                [...text.querySelectorAll('tspan')].map(line => line.textContent).join(' '),
            ),
            boxes: document.querySelectorAll('svg rect').length,
            dashed: document.querySelectorAll('svg path[stroke-dasharray]').length,
            outside: [...document.querySelectorAll('svg text')].filter(text => {
                const inner = text.getBoundingClientRect();
                const outer = text.closest('svg').getBoundingClientRect();
                return inner.left < outer.left || inner.right > outer.right || inner.bottom > outer.bottom + 1;
            }).length,
            blocks: document.querySelectorAll('pre').length,
        }));
        await viewer.close();
        assert.ok(found.texts.includes('javascript.0'), found.texts.join('\n'));
        assert.ok(found.texts.includes('Light'), found.texts.join('\n'));
        assert.ok(found.texts.includes('alias.0.lamp'), found.texts.join('\n'));
        assert.ok(found.texts.includes('Watch "it" | #1; <b>'), found.texts.join('\n'));
        assert.ok(found.texts.includes('reacts to, reads, disabled'), found.texts.join('\n'));
        // the frame of the instance, two scripts, the alias and the device
        assert.equal(found.boxes, 5);
        assert.equal(found.dashed, 1);
        assert.equal(found.outside, 0);
        assert.equal(found.blocks, 0);
    });

    it('exports one HTML file with tables and working links, in which names stay text (#3923)', async () => {
        const file = await create('html');
        assert.match(file.name, /^iobroker-documentation-\d{4}-\d\d-\d\d\.html$/);
        assert.match(file.type, /^text\/html/);
        assert.match(file.text, /^<!DOCTYPE html>\n<html lang="de">/);

        const viewer = await browser.newPage();
        const requests = [];
        viewer.on('request', request => requests.push(request.url()));
        await viewer.setContent(file.text);
        const found = await viewer.evaluate(() => {
            const links = [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href').slice(1));
            return {
                title: document.title,
                heading: document.querySelector('h1').textContent,
                tables: document.querySelectorAll('table').length,
                links: links.length,
                dead: links.filter(id => !document.getElementById(id)),
                images: document.images.length,
                hacked: window.hacked,
                codes: [...document.querySelectorAll('td code')].map(code => code.textContent),
                text: document.body.innerText,
            };
        });
        assert.equal(found.title, 'Documentation of the ioBroker installation');
        assert.equal(found.heading, found.title);
        assert.ok(found.tables >= 3, `${found.tables} tables`);
        assert.ok(found.links >= 8, `${found.links} links`);
        assert.deepEqual(found.dead, []);
        assert.equal(found.images, 0);
        assert.equal(found.hacked, undefined);
        assert.match(found.text, /<img src=x onerror="window\.hacked=1"> Lamp/);
        assert.ok(found.codes.includes('/^hue\\.0\\.(lamp|plug)/'), found.codes.join('\n'));
        assert.doesNotMatch(found.text, /<\/?(a|code)\b/);
        assert.deepEqual(
            requests.filter(url => !/^(about|data):/.test(url)),
            [],
        );
        await viewer.close();
    });
});
