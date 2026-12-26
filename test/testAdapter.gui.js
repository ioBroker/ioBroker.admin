const assert = require('node:assert/strict');
const engineHelper = require('@iobroker/legacy-testing/engineHelper');
const guiHelper = require('@iobroker/legacy-testing/guiHelper');

let gPage;

describe('admin-gui', () => {
    before(async function () {
        this.timeout(240_000);

        // install js-controller and admin
        await engineHelper.startIoBrokerAdapters();
        const { page } = await guiHelper.startBrowser('admin', `${__dirname}/..`, process.env.CI === 'true', '/');
        gPage = page;
    });

    it('Check GUI', async function () {
        this.timeout(120_000);
        // the link is relative since the reverse-proxy sub-path support, so match the suffix only
        await gPage.waitForSelector('a[href$="#easy"]', { timeout: 120_000 });
        await guiHelper.screenshot(`${__dirname}/..`, gPage, '00_started');
    });

    it('reloads the page if admin has another version after a reconnect', async function () {
        this.timeout(120_000);
        // the socket of the page can be closed, and the server seems to have a newer version from then on
        await gPage.evaluateOnNewDocument(() => {
            const sockets = [];
            let updated = false;
            window.WebSocket = class extends window.WebSocket {
                constructor(...args) {
                    super(...args);
                    sockets.push(this);
                }

                set onmessage(handler) {
                    super.onmessage = event =>
                        handler(
                            updated && event.data.includes('"getVersion"')
                                ? { data: event.data.replace(/"\d+\.\d+\.\d+[^"]*"/, '"999.0.0"') }
                                : event,
                        );
                }
            };
            window.simulateAdminUpdate = () => {
                updated = true;
                sockets.forEach(socket => socket.close());
            };
        });
        await gPage.reload();
        await gPage.waitForSelector('a[href$="#easy"]', { timeout: 60_000 });

        const message = new Promise(resolve =>
            gPage.once('dialog', dialog => {
                resolve(dialog.message());
                void dialog.accept();
            }),
        );
        await gPage.evaluate(() => {
            window.oldPage = true;
            window.simulateAdminUpdate();
        });
        assert.match(await message, /New adapter version detected/);
        await gPage.waitForFunction(() => !window.oldPage, { timeout: 40_000 });
    });

    after(async function () {
        this.timeout(5_000);
        await guiHelper.stopBrowser();
        console.log('BROWSER stopped');
        await engineHelper.stopIoBrokerAdapters();
        console.log('ioBroker stopped');
    });
});
