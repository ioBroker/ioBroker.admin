const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const {
    parseOsPackageLine,
    parseOsPackageUpdates,
    parseOsUpgradeStatus,
    parseStringList,
    sendToHostAsync,
    hostSupportsFeature,
    ignoreOsUpdates,
    notIgnoredOsUpdates,
} = requireTs('../src-admin/src/helpers/osUpdates.ts', __filename);

describe('Updates of the operating system', () => {
    describe('the lines of the packet manager', () => {
        it('reads a line of apt', () => {
            assert.deepEqual(
                parseOsPackageLine('libc6/stable-security 2.36-9+deb12u10 amd64 [upgradable from: 2.36-9+deb12u9]'),
                { name: 'libc6', version: '2.36-9+deb12u10', from: '2.36-9+deb12u9' },
            );
        });

        it('reads a line of apt in another language', () => {
            assert.deepEqual(
                parseOsPackageLine(
                    'nodejs/nodistro 22.12.0-1nodesource1 arm64 [aktualisierbar von: 22.11.0-1nodesource1]',
                ),
                { name: 'nodejs', version: '22.12.0-1nodesource1', from: '22.11.0-1nodesource1' },
            );
        });

        it('reads a line of apt without the installed version', () => {
            assert.deepEqual(parseOsPackageLine('curl/stable 7.88.1-10+deb12u8 amd64'), {
                name: 'curl',
                version: '7.88.1-10+deb12u8',
                from: '',
            });
        });

        it('reads a line of yum without the architecture', () => {
            assert.deepEqual(parseOsPackageLine('kernel.x86_64    4.18.0-513.el8    baseos'), {
                name: 'kernel',
                version: '4.18.0-513.el8',
                from: '',
            });
        });

        it('skips empty lines and lines that name no package', () => {
            assert.equal(parseOsPackageLine('   '), null);
            assert.equal(parseOsPackageLine('[upgradable: x]'), null);
        });
    });

    describe('the states of the host', () => {
        it('reads the packages from the JSON of osPackageUpdates', () => {
            const val = JSON.stringify([
                'libc6/stable-security 2.36-9+deb12u10 amd64 [upgradable from: 2.36-9+deb12u9]',
                '',
                'curl/stable 7.88.1-10+deb12u8 amd64 [upgradable from: 7.88.1-10+deb12u7]',
            ]);
            assert.deepEqual(
                parseOsPackageUpdates(val).map(p => p.name),
                ['libc6', 'curl'],
            );
        });

        it('takes no packages from an empty or broken value', () => {
            assert.deepEqual(parseOsPackageUpdates(null), []);
            assert.deepEqual(parseOsPackageUpdates(''), []);
            assert.deepEqual(parseOsPackageUpdates('[broken'), []);
            assert.deepEqual(parseOsPackageUpdates('{"a":1}'), []);
        });

        it('reads a list of texts', () => {
            assert.deepEqual(parseStringList('["libc6","kernel 6.1.0-29-amd64",3,""]'), [
                'libc6',
                'kernel 6.1.0-29-amd64',
            ]);
            assert.deepEqual(parseStringList(['a']), ['a']);
            assert.deepEqual(parseStringList(undefined), []);
        });

        it('reads the status of the upgrade', () => {
            const status = parseOsUpgradeStatus(
                JSON.stringify({ status: 'done', full: true, start: 1, end: 2, packages: ['libc6', 4], output: 'x' }),
            );
            assert.deepEqual(status, {
                status: 'done',
                full: true,
                start: 1,
                end: 2,
                packages: ['libc6'],
                error: undefined,
                output: 'x',
            });
        });

        it('takes no status from an unknown or broken value', () => {
            assert.equal(parseOsUpgradeStatus(null), null);
            assert.equal(parseOsUpgradeStatus('{'), null);
            assert.equal(parseOsUpgradeStatus('{"status":"unknown"}'), null);
            assert.equal(parseOsUpgradeStatus('null'), null);
        });
    });

    describe('ignored updates', () => {
        const pack = (name, version) => ({ name, version, from: '1' });
        const names = list => list.map(({ name }) => name);

        it('hides the ignored versions and shows a newer one again', () => {
            const ignored = ignoreOsUpdates([pack('chromium', '149:1~deb13u1'), pack('curl', '8')]);
            assert.equal(ignored, 'chromium=149:1~deb13u1 curl=8');
            assert.deepEqual(notIgnoredOsUpdates([pack('chromium', '149:1~deb13u1'), pack('curl', '8')], ignored), []);
            assert.deepEqual(
                names(notIgnoredOsUpdates([pack('chromium', '150'), pack('curl', '8'), pack('libcurl', '8')], ignored)),
                ['chromium', 'libcurl'],
            );
        });

        it('shows all without ignored ones, and never ignores an update without a version', () => {
            const list = [pack('curl', '8'), pack('kernel', '')];
            assert.deepEqual(notIgnoredOsUpdates(list, undefined), list);
            assert.deepEqual(notIgnoredOsUpdates(list, ''), list);
            assert.deepEqual(names(notIgnoredOsUpdates(list, ignoreOsUpdates(list))), ['kernel']);
        });
    });

    describe('the host commands', () => {
        it('sends a command and resolves with the answer', async () => {
            const sent = [];
            const socket = {
                getRawSocket: () => ({
                    emit: (...args) => {
                        sent.push(args.slice(0, 4));
                        args[4]({ success: true });
                    },
                }),
            };
            const answer = await sendToHostAsync(socket, 'system.host.pi', 'upgradeOs', { full: true });
            assert.deepEqual(answer, { success: true });
            assert.deepEqual(sent, [['sendToHost', 'system.host.pi', 'upgradeOs', { full: true }]]);
        });

        it('rejects when the host does not answer in time', async () => {
            const socket = { getRawSocket: () => ({ emit: () => {} }) };
            await assert.rejects(sendToHostAsync(socket, 'system.host.pi', 'rebootSystem', null, 20), /timeout/);
        });

        it('takes a feature as missing when the host does not answer in time or fails', async () => {
            const never = { checkFeatureSupportedByHost: () => new Promise(() => {}) };
            assert.equal(await hostSupportsFeature(never, 'system.host.pi', 'CONTROLLER_OS_REBOOT', 20), false);
            const failing = { checkFeatureSupportedByHost: () => Promise.reject(new Error('no')) };
            assert.equal(await hostSupportsFeature(failing, 'system.host.pi', 'CONTROLLER_OS_REBOOT', 20), false);
            const yes = { checkFeatureSupportedByHost: () => Promise.resolve(true) };
            assert.equal(await hostSupportsFeature(yes, 'system.host.pi', 'CONTROLLER_OS_REBOOT', 20), true);
        });
    });
});
