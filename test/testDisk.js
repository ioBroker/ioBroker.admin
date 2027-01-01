const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const {
    chmodSync,
    existsSync,
    lutimesSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    rmSync,
    statSync,
    symlinkSync,
    utimesSync,
    writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { require: requireTs } = require('tsx/cjs/api');
const { askApt, backupKind, cleanDisk, remoteContext, remoteDiskReport, scanDisk, shellQuote } = requireTs(
    '../src/lib/health/disk.ts',
    __filename,
);

const NOW = Date.now();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MB = 1024 * 1024;

/** A file of `size` bytes, last changed `age` ms ago */
function file(path, size, age = 0) {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, Buffer.alloc(size));
    const time = new Date(NOW - age);
    utimesSync(path, time, time);
}

function folder(path, age) {
    mkdirSync(path, { recursive: true });
    const time = new Date(NOW - age);
    utimesSync(path, time, time);
}

describe('Free up disk space', () => {
    let root;
    let context;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'iob-disk-'));
        const rootDir = join(root, 'opt', 'iobroker');
        const dataDir = join(rootDir, 'iobroker-data');
        mkdirSync(dataDir, { recursive: true });
        context = {
            host: 'raspi',
            platform: 'linux',
            docker: false,
            rootDir,
            dataDir,
            controllerDir: join(rootDir, 'node_modules', 'iobroker.js-controller'),
            log: { directory: join(rootDir, 'log'), prefix: 'iobroker' },
            homeDir: join(root, 'home', 'iobroker'),
            user: 'iobroker',
            tmpDir: join(root, 'tmp'),
            system: {
                aptArchives: join(root, 'var', 'cache', 'apt', 'archives'),
                varLog: join(root, 'var', 'log'),
            },
            now: NOW,
        };
        // backups of BackItUp: the newest 3 of each kind stay
        for (let day = 1; day <= 5; day++) {
            file(
                join(rootDir, 'backups', `iobroker_2026_12_0${day}-02_00_00_backupiobroker.tar.gz`),
                1000,
                (10 - day) * DAY,
            );
        }
        file(join(rootDir, 'backups', 'javascripts_2026_12_01-02_00_00_backupiobroker.tar.gz'), 50, 9 * DAY);
        file(join(rootDir, 'backups', 'javascripts_2026_12_02-02_00_00_backupiobroker.tar.gz'), 50, 8 * DAY);
        // backups of the databases
        for (let hour = 1; hour <= 4; hour++) {
            file(join(dataDir, 'backup-objects', `2026-12-19_0${hour}-00_objects.jsonl.gz`), 200, (10 - hour) * HOUR);
            file(join(dataDir, 'backup-objects', `2026-12-19_0${hour}-00_states.jsonl.gz`), 100, (10 - hour) * HOUR);
        }
        // log files: the one of today is written now
        file(join(rootDir, 'log', 'iobroker.2026-12-10.log'), 3000, 9 * DAY);
        file(join(rootDir, 'log', 'iobroker.2026-12-11.log.gz'), 500, 8 * DAY);
        file(join(rootDir, 'log', 'iobroker.2026-12-19.log'), 700, 0);
        file(join(rootDir, 'log', '.c1a2-audit.json'), 10, 9 * DAY);
        // temporary files
        file(join(context.controllerDir, 'tmp', 'backup', 'objects.json'), 400, 2 * HOUR);
        utimesSync(join(context.controllerDir, 'tmp', 'backup'), new Date(NOW - 2 * HOUR), new Date(NOW - 2 * HOUR));
        file(join(context.controllerDir, 'tmp', 'running.zip'), 999, 0);
        file(join(context.tmpDir, 'iobroker-cmd-abc', 'out.txt'), 60, 3 * DAY);
        utimesSync(join(context.tmpDir, 'iobroker-cmd-abc'), new Date(NOW - 3 * DAY), new Date(NOW - 3 * DAY));
        file(join(context.tmpDir, 'fresh.txt'), 60, HOUR);
        // what npm left behind, and what is not a leftover
        file(join(rootDir, 'node_modules', '.iobroker.hue-AbCd1234', 'package.json'), 300, 3 * HOUR);
        folder(join(rootDir, 'node_modules', '.iobroker.hue-AbCd1234'), 3 * HOUR);
        file(join(rootDir, 'node_modules', '@iobroker', '.socket-classes-Xy98Zq76', 'index.js'), 200, 3 * HOUR);
        folder(join(rootDir, 'node_modules', '@iobroker', '.socket-classes-Xy98Zq76'), 3 * HOUR);
        file(join(rootDir, 'node_modules', '.bin', 'iobroker'), 10, 3 * DAY);
        file(join(rootDir, 'node_modules', 'iobroker.hue', 'package.json'), 10, 3 * DAY);
        // npm cache
        file(join(context.homeDir, '.npm', '_cacache', 'content-v2', 'sha512', 'ab'), 5000, DAY);
        // the system: apt and rotated logs
        file(join(context.system.aptArchives, 'nodejs_22.deb'), 2 * MB, DAY);
        file(join(context.system.varLog, 'syslog.1'), MB, DAY);
        file(join(context.system.varLog, 'apt', 'history.log.2.gz'), 200, DAY);
        file(join(context.system.varLog, 'syslog'), 900, 0);
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('finds what can go, and keeps the newest backups of each kind', async () => {
        const report = await scanDisk({ ...context, autoremovable: async () => ['linux-image-6.1.0-old'] });
        assert.equal(report.scanned, true);
        const byKey = Object.fromEntries(report.categories.map(category => [category.key, category]));
        assert.deepEqual(Object.keys(byKey), [
            'backups',
            'dbBackups',
            'logs',
            'tmp',
            'systemTmp',
            'npmLeftovers',
            'npmCache',
            'aptCache',
            'systemLogs',
            'autoremove',
        ]);

        const backups = byKey.backups;
        assert.equal(backups.items.length, 7);
        assert.deepEqual(
            backups.items.filter(item => !item.keep).map(item => item.name),
            [
                'iobroker_2026_12_02-02_00_00_backupiobroker.tar.gz',
                'iobroker_2026_12_01-02_00_00_backupiobroker.tar.gz',
            ],
        );
        assert.equal(backups.size, 2000);
        assert.equal(backups.canDelete, true);
        assert.match(
            backups.commands[0],
            /^sudo -H -u iobroker rm -- '.*iobroker_2026_12_02-02_00_00_backupiobroker\.tar\.gz' /,
        );

        assert.equal(byKey.dbBackups.size, 300);
        assert.deepEqual(
            byKey.logs.items.map(item => item.name),
            ['iobroker.2026-12-11.log.gz', 'iobroker.2026-12-10.log'],
        );
        assert.equal(byKey.logs.size, 3500);
        assert.deepEqual(
            byKey.tmp.items.map(item => item.size),
            [400],
        );
        // without the user ID (Windows) the owner is unknown: everything old is listed, but not proposed
        assert.deepEqual(
            byKey.systemTmp.items.map(item => item.size),
            [60],
        );
        assert.equal(byKey.systemTmp.optIn, true);
        assert.deepEqual(byKey.npmLeftovers.items.map(item => item.name.replace(/\\/g, '/')).sort(), [
            '.iobroker.hue-AbCd1234',
            '@iobroker/.socket-classes-Xy98Zq76',
        ]);
        assert.equal(byKey.npmLeftovers.size, 500);
        assert.equal(byKey.npmCache.size, 5000);
        assert.deepEqual(byKey.npmCache.commands, [
            'sudo -H -u iobroker npm cache clean --force',
            'sudo -H npm cache clean --force',
        ]);

        // what needs root: only commands for the shell
        assert.equal(byKey.aptCache.size, 2 * MB);
        assert.equal(byKey.aptCache.canDelete, false);
        assert.deepEqual(byKey.aptCache.commands, ['sudo apt-get clean']);
        assert.equal(byKey.systemLogs.size, MB + 200);
        assert.equal(byKey.systemLogs.root, true);
        assert.deepEqual(byKey.autoremove.packages, ['linux-image-6.1.0-old']);
        assert.deepEqual(byKey.autoremove.commands, ['sudo apt-get autoremove --purge']);
        assert.ok(report.look.some(line => line.startsWith('df -h ')));
    });

    it('lists and proposes only the own entries of the temporary folder of the system when the owner is known', async () => {
        const own = statSync(join(context.tmpDir, 'iobroker-cmd-abc')).uid;
        const mine = await scanDisk({ ...context, uid: own });
        const systemTmp = mine.categories.find(category => category.key === 'systemTmp');
        assert.deepEqual(
            systemTmp.items.map(item => item.size),
            [60],
        );
        assert.equal(systemTmp.optIn, undefined);
        assert.match(systemTmp.commands[0], / -user iobroker -mtime \+0 /);
        // the entries of another user are not even listed
        const other = await scanDisk({ ...context, uid: own + 1 });
        assert.ok(!other.categories.some(category => category.key === 'systemTmp'));
    });

    it('keeps the newest backups of each instance and each host', async () => {
        const names = ['zigbee.0', 'zigbee.1', 'zigbee.2', 'zigbee.3', 'zigbee.4']
            .map(instance => `${instance}_2026_12_18-02_00_00_backupiobroker.tar.gz`)
            .concat(
                ['pi1', 'pi2', 'pi3', 'pi4'].map(suffix => `redis_2026_12_18-02_00_00_${suffix}_backupiobroker.tar.gz`),
            );
        names.forEach(name => file(join(context.rootDir, 'backups', name), 10, DAY));
        const report = await scanDisk(context);
        const { items } = report.categories.find(category => category.key === 'backups');
        assert.deepEqual(
            items
                .filter(item => item.keep && names.includes(item.name))
                .map(item => item.name)
                .sort(),
            names.sort(),
        );
    });

    it('the command for too many backups keeps the same files as admin', async function () {
        if (!String(spawnSync('xargs', ['--version']).stdout).includes('GNU')) {
            // others do not know `xargs -d` and `find -printf`
            this.skip();
        }
        const directory = join(context.rootDir, 'backups');
        for (let i = 1; i <= 110; i++) {
            const date = new Date(NOW - i * HOUR).toISOString().slice(0, 19).replace(/[-:]/g, '_').replace('T', '-');
            file(join(directory, `iobroker_${date}_backupiobroker.tar.gz`), 10, i * HOUR);
        }
        file(join(directory, 'zigbee.0_2026_11_01-02_00_00_backupiobroker.tar.gz'), 10, 48 * DAY);
        file(join(directory, 'zigbee.1_2026_11_01-02_00_00_backupiobroker.tar.gz'), 10, 48 * DAY);
        // an executable file, e.g. on a share, is a backup too
        chmodSync(join(directory, 'zigbee.1_2026_11_01-02_00_00_backupiobroker.tar.gz'), 0o755);
        // newer links and folders are no backups, and what is in a folder is not touched, wherever the shell is
        const others = [];
        for (let i = 1; i <= 4; i++) {
            others.push(`iobroker_2099_01_0${i}-02_00_00_backupiobroker.tar.gz`, `influxDB_2099_01_0${i}-02_00_00`);
            symlinkSync(join(context.dataDir, 'linked'), join(directory, others.at(-2)));
            lutimesSync(join(directory, others.at(-2)), new Date(NOW), new Date(NOW));
            file(join(directory, others.at(-1), `inner${i}`), 10);
        }
        const cwd = join(root, 'cwd');
        for (let i = 1; i <= 4; i++) {
            file(join(cwd, `inner${i}`), 10);
        }
        // without sudo
        const report = await scanDisk({ ...context, docker: true });
        const backups = report.categories.find(category => category.key === 'backups');
        assert.equal(backups.commands.length, 1);
        execFileSync('sh', ['-c', backups.commands[0]], { cwd });
        assert.equal(readdirSync(cwd).length, 4);
        assert.deepEqual(
            readdirSync(directory)
                .filter(name => !others.includes(name))
                .sort(),
            backups.items
                .filter(item => item.keep)
                .map(item => item.name)
                .sort(),
        );
        assert.equal(readdirSync(directory).length, 7 + others.length);
    });

    it('asks apt in English, whatever the language of the system is', async function () {
        if (process.platform === 'win32') {
            this.skip();
        }
        // stands for apt-get: it answers in the language of its environment, and needs the rest of it too
        const apt = join(root, 'apt-get');
        writeFileSync(
            apt,
            `#!/bin/sh
[ "$LC_ALL" = C ] && [ "$LANG" = C ] && [ -n "$PATH" ] && [ "$HOME" = "${root}" ] || { echo "Entf old"; exit; }
echo "Reading package lists..."
echo "Remv linux-image-6.1.0-old [6.1.0] $*"
echo "Remv libold1"
`,
        );
        chmodSync(apt, 0o755);
        const { HOME, LANG } = process.env;
        try {
            process.env.HOME = root;
            process.env.LANG = 'de_DE.UTF-8';
            assert.deepEqual(await askApt(apt)(), ['linux-image-6.1.0-old', 'libold1']);
        } finally {
            for (const [name, value] of Object.entries({ HOME, LANG })) {
                if (value === undefined) {
                    delete process.env[name];
                } else {
                    process.env[name] = value;
                }
            }
        }
        writeFileSync(apt, '#!/bin/sh\necho "Remv half"\nexit 100\n');
        assert.equal(await askApt(apt)(), null, 'apt failed');
        assert.equal(await askApt(join(root, 'none'))(), null, 'no apt');
    });

    it('deletes only what it found itself, also a kept backup when the user chose it', async () => {
        const report = await scanDisk(context);
        const backups = report.categories.find(category => category.key === 'backups');
        const newest = backups.items[0];
        const old = backups.items.filter(item => !item.keep).map(item => item.id);
        const foreign = join(context.dataDir, 'objects.jsonl');
        file(foreign, 100);
        const npmCache = report.categories.find(category => category.key === 'npmCache').items[0].id;
        const freshLog = join(context.log.directory, 'iobroker.2026-12-19.log');

        const result = await cleanDisk(context, {
            backups: [...old, newest.id, foreign],
            logs: [freshLog],
            npmCache: [npmCache],
            aptCache: [join(context.system.aptArchives, 'nodejs_22.deb')],
        });
        assert.deepEqual(result.errors, []);
        assert.equal(result.deleted, 4);
        assert.equal(result.freed, 2000 + newest.size + 5000);
        for (const id of [...old, newest.id, npmCache]) {
            assert.equal(existsSync(id), false, id);
        }
        // not found by admin itself, written now, or only for root: stays
        assert.equal(existsSync(foreign), true);
        assert.equal(existsSync(freshLog), true);
        assert.equal(existsSync(join(context.system.aptArchives, 'nodejs_22.deb')), true);
    });

    it('leaves out what only root can delete when it is less than 1 MB', async () => {
        file(join(context.system.aptArchives, 'nodejs_22.deb'), 7000, DAY);
        file(join(context.system.varLog, 'syslog.1'), 800, DAY);
        const report = await scanDisk(context);
        const keys = report.categories.map(category => category.key);
        assert.ok(!keys.includes('aptCache'));
        assert.ok(!keys.includes('systemLogs'));
    });

    it('in a container: no sudo, no apt and no logs of the system', async () => {
        const report = await scanDisk({ ...context, docker: true, autoremovable: async () => ['x'] });
        const keys = report.categories.map(category => category.key);
        assert.deepEqual(keys, ['backups', 'dbBackups', 'logs', 'tmp', 'systemTmp', 'npmLeftovers', 'npmCache']);
        assert.ok(report.categories.every(category => category.commands.every(line => !line.includes('sudo'))));
    });

    it('offers the commands for another host, with the folders of its object', () => {
        const context = remoteContext('frigate', {
            type: 'host',
            common: { cmd: '/usr/bin/node  /srv/iob/node_modules/iobroker.js-controller/controller.js' },
            native: {
                process: { env: { HOME: '/home/iob', USER: 'iob' } },
                os: { platform: 'linux', tmpdir: '/tmp' },
            },
        });
        assert.equal(context.rootDir, '/srv/iob');
        assert.equal(context.dataDir, '/srv/iob/iobroker-data');
        const report = remoteDiskReport(context, { size: 100, free: 10 });
        assert.equal(report.scanned, false);
        assert.ok(report.categories.every(category => category.size === null && !category.canDelete));
        const backups = report.categories.find(category => category.key === 'backups');
        assert.equal(
            backups.commands[0],
            `find '/srv/iob/backups/' -maxdepth 1 -type f -name '*' -printf '%T@ %p\\n' 2>/dev/null | sort -rn | awk '{ sub(/^[^ ]+ /, ""); kind = $0; sub(/.*\\//, "", kind); sub(/[0-9][0-9][0-9][0-9][-_][0-9][0-9][-_][0-9][0-9][-_][0-9][0-9][-_][0-9][0-9]([-_][0-9][0-9])?/, "#", kind) } ++count[kind] > 3' | sudo -H -u iob xargs -r -d '\\n' rm --`,
        );
        // the temporary folders of ioBroker may not be there
        const tmp = report.categories.find(category => category.key === 'tmp');
        assert.equal(
            tmp.commands[0],
            "[ -d '/srv/iob/node_modules/iobroker.js-controller/tmp' ] && sudo -H -u iob find '/srv/iob/node_modules/iobroker.js-controller/tmp' -mindepth 1 -maxdepth 1 -mmin +60 -exec rm -rf -- {} +",
        );
        const logs = report.categories.find(category => category.key === 'logs');
        assert.equal(
            logs.commands[0],
            "sudo -H -u iob find '/srv/iob/log' -maxdepth 1 -type f -name 'iobroker.*' -mtime +0 -delete",
        );
        assert.ok(report.categories.some(category => category.key === 'aptCache'));

        const windows = remoteDiskReport(
            remoteContext('win', { type: 'host', common: {}, native: { os: { platform: 'win32' } } }),
            null,
        );
        assert.deepEqual(windows.categories, []);
        assert.deepEqual(windows.look, []);
    });

    it('groups backups by their names without the date, and quotes paths for the shell', () => {
        assert.equal(
            backupKind('iobroker_2026_12_01-02_00_00_backupiobroker.tar.gz'),
            backupKind('iobroker_2026_12_19-03_10_05_backupiobroker.tar.gz'),
        );
        assert.notEqual(
            backupKind('iobroker_2026_12_01-02_00_00_backupiobroker.tar.gz'),
            backupKind('javascripts_2026_12_01-02_00_00_backupiobroker.tar.gz'),
        );
        // only the date goes: the number of the instance, the suffix of the host and the version of a CCU stay
        assert.equal(
            backupKind('zigbee.1_2026_12_01-02_00_00_backupiobroker.tar.gz'),
            'zigbee.1_#_backupiobroker.tar.gz',
        );
        assert.equal(
            backupKind('iobroker_2026_12_01-02_00_00_pi2_backupiobroker.tar.gz'),
            'iobroker_#_pi2_backupiobroker.tar.gz',
        );
        assert.equal(backupKind('2026-12-19_01-00_objects.jsonl.gz'), '#_objects.jsonl.gz');
        assert.equal(backupKind('2026_12_01-02_00_00_backupiobroker.tar.gz'), '#_backupiobroker.tar.gz');
        assert.equal(shellQuote("/opt/it's here"), "'/opt/it'\\''s here'");
    });
});
