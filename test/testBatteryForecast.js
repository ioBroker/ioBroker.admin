const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const battery = requireTs('../src/lib/health/battery.ts', __filename);
const { batteryLevels, checkBatteryForecasts, runAudit } = requireTs('../src/lib/health/audit.ts', __filename);
const { BatteryDiary } = requireTs('../src/lib/health/batteryDiary.ts', __filename);
const { readSettings, changeSettings } = requireTs('../src/lib/health/report.ts', __filename);
const { fakeAdapter } = require('./fixtures/fakeAdapter');

const DAY = 86_400_000;
const TODAY = 20_000;
const NOW = TODAY * DAY + DAY / 2;

/** The levels of the last days, the last one is today; null is a day without a report */
const runs = levels =>
    battery.runsOf(
        levels
            .map((level, i) => ({ day: TODAY - levels.length + 1 + i, level }))
            .filter(item => item.level !== null),
    );
const forecast = (levels, options) => battery.forecastBattery(runs(levels), NOW, options);
const range = (count, fn) => Array.from({ length: count }, (_, i) => fn(i));
/** The days from today to the middle of the period */
const middle = result => ((result.from + result.to) / 2 - TODAY * DAY) / DAY;
/** The same noise in every run */
const noise = seed => {
    let value = seed;
    return () => {
        value = (value * 16807) % 2147483647;
        return value / 2147483647 - 0.5;
    };
};

describe('Battery forecast', () => {
    it('tells about 20 more days until 20 % after a fall from 60 % to 40 % in 20 days', () => {
        const result = forecast(
            range(21, i => 60 - i),
            { level: 20 },
        );
        assert.equal(result.result, 'date');
        assert.ok(Math.abs(middle(result) - 20) <= 1, `${middle(result)} days`);
        assert.ok(result.to - result.from <= 6 * DAY);
        assert.equal(result.days, 21);
    });

    it('uses the level at which a battery is reported', () => {
        const levels = range(21, i => 60 - i);
        assert.ok(Math.abs(middle(forecast(levels)) - 25) <= 1);
        assert.ok(Math.abs(middle(forecast(levels, { level: 30 })) - 10) <= 1);
    });

    it('gives no date for a battery that stays at 100 %', () => {
        assert.equal(forecast(range(300, () => 100)).result, 'steady');
        // ... or that goes up and down a little
        const random = noise(5);
        assert.equal(forecast(range(300, () => Math.round(98 + random() * 4))).result, 'steady');
    });

    it('does not count the time at the first level', () => {
        const result = forecast([...range(200, () => 100), ...range(30, i => 99 - i)]);
        assert.equal(result.result, 'date');
        assert.ok(Math.abs(middle(result) - 55) <= 3, `${middle(result)} days`);
        // the level has just begun to fall
        assert.equal(forecast([...range(200, () => 100), ...range(8, i => 98 - 2 * i)]).result, 'collecting');
    });

    it('starts again after a change of the battery', () => {
        const old = range(60, i => 70 - i);
        const changed = forecast([...old, ...range(40, i => 100 - i)]);
        assert.equal(changed.result, 'date');
        assert.ok(Math.abs(middle(changed) - 46) <= 2, `${middle(changed)} days`);
        assert.equal(changed.changedAt, (TODAY - 39) * DAY);
        assert.equal(changed.days, 40);
        // the old levels tell nothing about the new battery
        const fresh = forecast([...old, ...range(5, () => 100)]);
        assert.equal(fresh.result, 'collecting');
        assert.equal(fresh.days, 5);
        // since yesterday: not sure yet, but the old date is not true any more
        assert.equal(forecast([...old, 100]).from, undefined);
        assert.equal(forecast([...old, 100, 100]).from, undefined);
    });

    it('is not misled by a single wrong level', () => {
        const levels = range(40, i => 90 - i);
        for (const [day, level] of [
            [10, 0],
            [20, 100],
            [30, 5],
        ]) {
            levels[day] = level;
        }
        const result = forecast(levels);
        assert.equal(result.changedAt, undefined);
        assert.equal(result.result, 'date');
        // the period may get longer, but it still has the right day, in 36 days
        const right = (TODAY + 36) * DAY;
        assert.ok(result.from <= right && right <= result.to, `${middle(result)} days`);
        assert.ok(result.to - result.from <= 16 * DAY);
    });

    it('works with levels in coarse steps', () => {
        // 1 % per day, but told only in steps of 10 %
        const result = forecast(range(61, i => Math.ceil((100 - i) / 10) * 10));
        assert.equal(result.result, 'date');
        assert.ok(Math.abs(middle(result) - 27) <= 8, `${middle(result)} days`);
        // two levels are no trend
        assert.notEqual(forecast(range(60, i => (i < 30 ? 100 : 75))).result, 'date');
    });

    it('works with days without a report', () => {
        const result = forecast(range(60, i => (i % 3 && !(i > 20 && i < 35) ? 95 - i : i === 59 ? 36 : null)));
        assert.equal(result.result, 'date');
        assert.ok(Math.abs(middle(result) - 21) <= 3, `${middle(result)} days`);
        // a device that reports only changes: every fifth day
        const changes = forecast(range(61, i => (i % 5 ? null : 95 - i)));
        assert.equal(changes.result, 'date');
        assert.ok(Math.abs(middle(changes) - 20) <= 3, `${middle(changes)} days`);
        // too few levels, although they are far apart
        assert.equal(forecast(range(61, i => (i % 20 ? null : 95 - i))).result, 'collecting');
    });

    it('gives no date while a battery is only cold, and no new battery when it is warm again', () => {
        const summer = range(60, () => 90);
        // -25 % in five days, then it stays there
        const winter = range(16, i => Math.max(65, 85 - 5 * i));
        const cold = forecast([...summer, ...winter]);
        assert.notEqual(cold.result, 'date');
        const warm = forecast([...summer, ...winter, ...range(20, () => 89)]);
        assert.equal(warm.changedAt, undefined);
        assert.notEqual(warm.result, 'date');
    });

    it('gives no date when the last days tell something else than the whole time', () => {
        // it fell, but not any more
        assert.notEqual(forecast([...range(40, i => 100 - i), ...range(40, () => 60)]).result, 'date');
        // it fell slowly, now fast
        assert.equal(
            forecast([...range(120, i => 100 - i / 10), ...range(12, i => 85 - 3 * i)]).result,
            'unsteady',
        );
    });

    it('tells an almost empty, a silent and a rechargeable battery', () => {
        assert.equal(forecast(range(30, i => 40 - i)).result, 'low');
        assert.equal(forecast([...range(30, i => 90 - i), ...range(15, () => null)]).result, 'old');
        assert.equal(forecast(range(80, i => 100 - (i % 10) * 8)).result, 'rechargeable');
        assert.deepEqual(battery.forecastBattery([], NOW), { result: 'collecting', days: 0 });
    });

    it('gives no date that is years away', () => {
        // 1 % per month
        assert.equal(forecast(range(360, i => 100 - Math.floor(i / 30))).result, 'steady');
    });

    it('is right most of the time for batteries with noise, and tells no date rather than a wrong one', () => {
        let dates = 0;
        let hits = 0;
        const total = 200;
        for (let i = 1; i <= total; i++) {
            const random = noise(i * 7919);
            const perDay = 0.2 + (random() + 0.5) * 0.8;
            const length = 30 + Math.round((random() + 0.5) * 60);
            const first = Math.min(100, 20 + perDay * length + (random() + 0.5) * 40);
            const result = forecast(range(length, d => Math.max(0, Math.round(first - perDay * d + random() * 3))));
            const left = (first - perDay * (length - 1) - 15) / perDay;
            if (result.result === 'date') {
                dates++;
                const tolerance = Math.max(5, left * 0.15) * DAY;
                const empty = (TODAY + left) * DAY;
                if (empty >= result.from - tolerance && empty <= result.to + tolerance) {
                    hits++;
                }
            }
        }
        assert.ok(dates >= total * 0.7, `${dates} dates`);
        assert.ok(hits >= dates * 0.95, `${hits} of ${dates}`);
    });

    it('is fast enough for a big system', () => {
        const random = noise(11);
        const levels = runs(range(730, i => Math.round(100 - i / 10 + random() * 4)));
        const start = Date.now();
        for (let i = 0; i < 200; i++) {
            battery.forecastBattery(levels, NOW);
        }
        assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`);
    });

    describe('diary', () => {
        it('keeps days in a row with the same level together', () => {
            const list = [];
            assert.equal(battery.setDayLevel(list, 10, 90), true);
            assert.equal(battery.setDayLevel(list, 10, 90), false);
            battery.setDayLevel(list, 11, 90);
            assert.deepEqual(list, [[10, 11, 90]]);
            // the median of today changes
            battery.setDayLevel(list, 11, 89);
            assert.deepEqual(list, [
                [10, 10, 90],
                [11, 11, 89],
            ]);
            battery.setDayLevel(list, 11, 90);
            assert.deepEqual(list, [[10, 11, 90]]);
            // a gap stays a gap, and an old report changes nothing
            battery.setDayLevel(list, 14, 90);
            assert.equal(battery.setDayLevel(list, 12, 50), false);
            assert.deepEqual(list, [
                [10, 11, 90],
                [14, 14, 90],
            ]);
            assert.equal(battery.daysOf(list).length, 3);
        });

        it('takes over the records of a history adapter, but its own levels count', () => {
            const at = (day, val) => ({ ts: day * DAY + 1000, val });
            const records = [at(3, 80), at(1, 90), at(1, 92), at(1, 20), at(5, 'x'), at(6, 70), at(7, 101)];
            assert.deepEqual(battery.mergeRecords([[6, 7, 60]], records, false), [
                [1, 1, 90],
                [3, 3, 80],
                [6, 7, 60],
            ]);
            // only changes were recorded: the level stayed in between
            assert.deepEqual(battery.mergeRecords([], records, true), [
                [1, 2, 90],
                [3, 5, 80],
                [6, 6, 70],
            ]);
        });

        it('forgets old levels and survives broken JSON', () => {
            const diary = battery.parseDiary(
                JSON.stringify({
                    levels: { a: [[1, 1000, 50], 'x', [5, 3, 1], [900, 1000, 70]], b: [[1, 2, 30]], c: 5 },
                    imported: { a: 'history.0', b: 'history.0', c: 1 },
                }),
            );
            assert.deepEqual(diary, {
                levels: { a: [[900, 1000, 70]], b: [[1, 2, 30]] },
                imported: { a: 'history.0', b: 'history.0' },
            });
            battery.pruneDiary(diary, 950 + battery.DIARY_DAYS);
            assert.deepEqual(diary, { levels: { a: [[950, 1000, 70]] }, imported: { a: 'history.0' } });
            assert.deepEqual(battery.parseDiary('{'), { levels: {}, imported: {} });
            assert.deepEqual(battery.parseDiary(null), { levels: {}, imported: {} });
        });
    });

    describe('in the deep check', () => {
        const instance = (id, common = {}) => ({
            _id: `system.adapter.${id}`,
            type: 'instance',
            common: { name: id.split('.')[0], enabled: true, host: 'home', mode: 'daemon', ...common },
            native: {},
        });
        const LEVEL = 'zigbee.0.valve.battery';
        const DIARY = 'admin.0.health.batteries';
        let objects;
        let states;
        let adapter;
        let custom;

        beforeEach(() => {
            custom = {};
            const list = [
                instance('zigbee.0'),
                instance('off.0', { enabled: false }),
                instance('history.0', { getHistory: true }),
                { _id: 'zigbee.0.valve', type: 'device', common: { name: 'Valve' } },
                ...['zigbee.0.valve', 'off.0.old'].map(device => ({
                    _id: `${device}.battery`,
                    type: 'state',
                    common: { role: 'value.battery', type: 'number', unit: '%', custom },
                })),
                {
                    _id: 'zigbee.0.valve.voltage',
                    type: 'state',
                    common: { role: 'value.voltage', type: 'number', unit: 'V' },
                },
            ];
            objects = Object.fromEntries(list.map(obj => [obj._id, obj]));
            states = { [LEVEL]: { val: 40, ack: true, ts: NOW } };
            adapter = fakeAdapter(objects, states);
        });
        const levels = () => batteryLevels(objects, states);
        const saved = () => JSON.parse(states[DIARY].val);

        it('reads only the levels in percent of enabled instances', () => {
            states['zigbee.0.valve.voltage'] = { val: 3, ack: true, ts: NOW };
            states['off.0.old.battery'] = { val: 50, ack: true, ts: NOW };
            assert.deepEqual(levels(), [{ id: LEVEL, device: 'zigbee.0.valve', level: 40, ts: NOW }]);
            custom['history.0'] = { enabled: true, changesOnly: true };
            assert.deepEqual(levels()[0].history, { instance: 'history.0', changesOnly: true });
            // a recorder that does not run cannot be asked
            objects['system.adapter.history.0'].common.enabled = false;
            assert.equal(levels()[0].history, undefined);
            states[LEVEL] = { val: 140, ack: true, ts: NOW };
            assert.deepEqual(levels(), []);
        });

        it('keeps one level per day, and tells the date after some weeks, also after a restart', async () => {
            let diary = new BatteryDiary(adapter, 'health.batteries');
            let result;
            for (let i = 20; i >= 0; i--) {
                if (i === 10) {
                    diary = new BatteryDiary(adapter, 'health.batteries');
                }
                states[LEVEL] = { val: 40 + i, ack: true, ts: NOW - i * DAY };
                result = await diary.update(levels(), NOW - i * DAY, 20);
                // the same report again
                await diary.update(levels(), NOW - i * DAY + 3_600_000, 20);
            }
            assert.equal(result[LEVEL].result, 'date');
            assert.ok(Math.abs(middle(result[LEVEL]) - 20) <= 1);
            assert.equal(saved().levels[LEVEL].length, 21);
        });

        it('takes over what a history adapter recorded, once', async () => {
            custom['history.0'] = { enabled: true };
            adapter.instanceAnswers['history.0'] = (_command, message) => ({
                result: range(21, i => ({ ts: message.options.end - (20 - i) * DAY, val: 60 - i })),
            });
            const diary = new BatteryDiary(adapter, 'health.batteries');
            assert.equal((await diary.update(levels(), NOW, 20))[LEVEL].result, 'collecting');
            await diary.imported();
            assert.equal((await diary.update(levels(), NOW + 1000, 20))[LEVEL].result, 'date');
            await diary.imported();
            assert.deepEqual(
                adapter.sent.map(([to, command, message]) => [to, command, message.id]),
                [['history.0', 'getHistory', LEVEL]],
            );
            assert.deepEqual(saved().imported, { [LEVEL]: 'history.0' });
        });

        it('asks the history adapter again if it could not answer', async () => {
            custom['history.0'] = { enabled: true };
            adapter.instanceAnswers['history.0'] = { error: 'No connection' };
            const diary = new BatteryDiary(adapter, 'health.batteries');
            await diary.update(levels(), NOW, 20);
            await diary.imported();
            assert.deepEqual(saved().imported, {});
            await diary.update(levels(), NOW, 20);
            await diary.imported();
            assert.equal(adapter.sent.length, 2);
        });

        const audit = (forecast, off = [], limits) =>
            runAudit(
                {
                    getObjects: async () => objects,
                    getStates: async ids => Object.fromEntries(ids.map(id => [id, states[id]])),
                    getUsages: async () => ({ sources: {} }),
                    getForecasts: async list => Object.fromEntries(list.map(({ id }) => [id, forecast])),
                },
                off,
                () => NOW,
                {},
                limits,
            );
        const inDays = days => ({ result: 'date', from: NOW + days * DAY, to: NOW + (days + 5) * DAY, days: 40 });
        const soon = result => result.findings.filter(finding => finding.check === 'batterySoon');

        it('reports a battery only when it will be almost empty soon, as a note', async () => {
            const near = await audit(inDays(20));
            assert.deepEqual(
                soon(near).map(({ id, severity, subject, value }) => ({ id, severity, subject, value })),
                [
                    {
                        id: 'batterySoon/zigbee.0.valve',
                        severity: 'info',
                        subject: 'zigbee.0.valve',
                        value: `40|${NOW + 20 * DAY}|${NOW + 25 * DAY}`,
                    },
                ],
            );
            const far = await audit(inDays(40));
            assert.deepEqual(soon(far), []);
            // but it is listed, with its name
            assert.equal(far.batteries[0].forecast.result, 'date');
            assert.equal(far.names['zigbee.0.valve'], 'Valve');
            assert.equal(soon(await audit(inDays(40), [], { level: 15, days: 60 })).length, 1);
            assert.deepEqual(soon(await audit({ result: 'steady', days: 100 })), []);
        });

        it('reports an almost empty battery once, and nothing when it is switched off', async () => {
            const low = (await audit(inDays(1), [], { level: 50, days: 30 })).findings;
            assert.deepEqual(
                low.filter(finding => /batter/i.test(finding.check)).map(finding => finding.check),
                ['lowBattery'],
            );
            assert.equal((await audit(inDays(20), ['batterySoon'])).batteries, undefined);
        });

        it('takes the first battery of a device with several', () => {
            const two = ['a', 'b'].map(id => ({ id, device: 'zigbee.0.valve', level: 40, ts: NOW }));
            const found = checkBatteryForecasts(two, { a: inDays(20), b: inDays(10) }, NOW, { level: 15, days: 30 });
            assert.equal(found.length, 1);
            assert.ok(found[0].link.includes('b'));
        });

        it('keeps only limits that make sense', () => {
            const settings = readSettings({ battery: { level: 0, days: 'x' } });
            assert.deepEqual(settings.battery, { level: 15, days: 30 });
            const changed = changeSettings(settings, { battery: { level: 20 } });
            assert.deepEqual(changed.battery, { level: 20, days: 30 });
            assert.deepEqual(changeSettings(changed, { every: 30 }).battery, { level: 20, days: 30 });
        });
    });
});
