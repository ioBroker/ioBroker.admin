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

    it('reloads the page after admin was updated by a command', async function () {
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

        await gPage.evaluate(() => {
            window.oldPage = true;
            // the dialog with the running command, as "Install from custom URL" opens it
            const root = document.getElementById('root');
            let fiber = root[Object.keys(root).find(key => key.startsWith('__reactContainer$'))];
            while (!fiber.stateNode?.executeCommand) {
                fiber = fiber.child;
            }
            fiber.stateNode.executeCommand('url iobroker.admin@latest --host test', 'test');
        });
        await gPage.waitForSelector('.MuiDialog-root');
        await gPage.evaluate(() => window.simulateAdminUpdate());
        await gPage.waitForFunction(() => !window.oldPage, { timeout: 40_000 });
    });

    after(async function () {
        this.timeout(30_000);
        await guiHelper.stopBrowser();
        console.log('BROWSER stopped');
        await engineHelper.stopIoBrokerAdapters();
        console.log('ioBroker stopped');
    });
});
