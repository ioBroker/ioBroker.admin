const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

// The wrapper and footer match the DOM produced by adapter-settings.js. Use the actual shared
// styles delivered to legacy adapters, not a copy of the responsive rules.
describe('Legacy adapter settings scrolling (isolated browser)', function () {
    this.timeout(30_000);
    let browser;
    let page;
    const publicDir = path.join(__dirname, '../src-admin/public');
    const css = ['css/adapter.css', 'lib/css/materialize.css']
        .map(file => readFileSync(path.join(publicDir, file), 'utf8'))
        .join('\n');

    before(async () => {
        const { default: puppeteer } = await import('puppeteer');
        browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        page = await browser.newPage();
        await page.setViewport({ width: 1400, height: 800 });
    });

    after(async () => {
        await browser?.close();
    });

    async function openFixture(width, quirks = false) {
        const rows = Array.from(
            { length: 20 },
            (_, i) =>
                `<tr><td data-title="Device">Device ${i}</td><td data-title="Value"><input id="value-${i}" value="${i}"></td></tr>`,
        ).join('');
        // A wide child also checks the intended horizontal clipping at narrow widths.
        const fixture = `${quirks ? '' : '<!doctype html>'}<html style="height:100%"><head><style>${css}</style></head>
            <body><div class="adapter-body"><div class="m"><div style="width:1100px">Wide content</div>
            <table class="table-values"><thead><tr><th>Device</th><th>Value</th></tr></thead><tbody>${rows}</tbody></table>
            <input id="last-setting" aria-label="Last setting"></div></div>
            <div class="m"><nav class="dialog-config-buttons nav-wrapper footer">
            <a class="btn btn-save" onclick="this.dataset.clicked='true'">Save</a>
            <a class="btn btn-cancel">Close</a></nav></div></body></html>`;
        await page.setContent(`<iframe id="settings" style="border:0;width:${width}px;height:420px"></iframe>`);
        await page.$eval(
            '#settings',
            (iframe, html) => {
                iframe.srcdoc = html;
            },
            fixture,
        );
        const frame = await (await page.$('#settings')).contentFrame();
        await frame.waitForSelector('#last-setting');
        return frame;
    }

    for (const width of [375, 600, 768, 769, 1100]) {
        it(`keeps the form reachable and footer usable at ${width}px`, async () => {
            const frame = await openFixture(width, width === 600);
            const measure = () =>
                frame.evaluate(() => {
                    const body = document.querySelector('.adapter-body');
                    const footer = document.querySelector('.dialog-config-buttons');
                    const last = document.querySelector('#last-setting');
                    const style = getComputedStyle(body);
                    return {
                        overflowX: style.overflowX,
                        overflowY: style.overflowY,
                        scrollTop: body.scrollTop,
                        scrollHeight: body.scrollHeight,
                        clientHeight: body.clientHeight,
                        footerTop: footer.getBoundingClientRect().top,
                        lastBottom: last.getBoundingClientRect().bottom,
                        cellDisplay: getComputedStyle(document.querySelector('tbody td')).display,
                        narrow: matchMedia('(max-width: 768px)').matches,
                    };
                });
            const before = await measure();
            assert.equal(before.narrow, width <= 768);
            assert.equal(before.overflowY, 'auto');
            assert.equal(before.overflowX, width <= 768 ? 'hidden' : 'auto');
            assert.equal(before.cellDisplay, width <= 768 ? 'block' : 'table-cell');
            assert.ok(before.scrollHeight > before.clientHeight, 'fixture must overflow vertically');
            const iframe = await (await page.$('#settings')).boundingBox();
            await page.mouse.move(iframe.x + width / 2, iframe.y + 100);
            await page.mouse.wheel({ deltaY: before.scrollHeight });
            await frame.waitForFunction(() => {
                const body = document.querySelector('.adapter-body');
                return body.scrollTop >= body.scrollHeight - body.clientHeight - 1;
            });
            const after = await measure();
            assert.ok(after.scrollTop > 0);
            assert.equal(after.footerTop, before.footerTop, 'footer stays in place');
            assert.ok(after.lastBottom <= after.footerTop + 1, 'last input is visible above the footer');
            await frame.click('.btn-save');
            assert.equal(await frame.$eval('.btn-save', el => el.dataset.clicked), 'true');
        });
    }
});
