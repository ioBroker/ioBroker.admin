/**
 * The diary of the battery levels, in the state `admin.X.health.batteries`: one level per day and battery, from the
 * states that the deep check reads anyway. What a history adapter has recorded before is taken over once, in the
 * background: a deep check does not wait for it.
 */
import type { BatteryNow } from './audit';
import {
    dayOf,
    forecastBattery,
    isLevel,
    lastDayLevel,
    medianLevel,
    mergeRecords,
    parseDiary,
    pruneDiary,
    setDayLevel,
    DIARY_DAYS,
    type BatteryDiary as Diary,
    type BatteryForecast,
} from './battery';

const DAY = 86_400_000;

/** How long a history adapter may take for one battery */
const HISTORY_TIMEOUT = 15_000;

/** On the same day the diary is written at most this often: some levels change with every report */
const WRITE_EVERY = 6 * 3_600_000;

interface HistoryAnswer {
    result?: { ts?: number; val?: unknown }[];
    error?: unknown;
}

export class BatteryDiary {
    private diary: Diary | null = null;
    /** The levels of today by the ID of the state; after a restart of admin only their median is left */
    private readonly today = new Map<string, { day: number; ts: number; levels: number[] }>();
    private written = '';
    private writtenAt = 0;
    private importing: Promise<void> | null = null;
    private stopped = false;

    /**
     * @param adapter the admin adapter
     * @param stateId the state with the diary, below the namespace of the instance
     */
    constructor(
        private readonly adapter: ioBroker.Adapter,
        private readonly stateId: string,
    ) {}

    stop(): void {
        this.stopped = true;
    }

    /** Keep the levels and tell when the batteries will be almost empty, by the ID of the state */
    async update(batteries: BatteryNow[], now: number, level: number): Promise<Record<string, BatteryForecast>> {
        if (!this.diary) {
            const state = await this.adapter.getStateAsync(this.stateId);
            this.written = typeof state?.val === 'string' ? state.val : '';
            this.diary = parseDiary(this.written);
        }
        const diary = this.diary;
        for (const battery of batteries) {
            this.keep(diary, battery, now);
        }
        pruneDiary(diary, dayOf(now));
        await this.write(now);
        this.importRecords(batteries, now);
        return Object.fromEntries(
            batteries.map(({ id }) => [id, forecastBattery(diary.levels[id] || [], now, { level })]),
        );
    }

    /** Wait until the records of the history adapters are taken over, for the tests */
    async imported(): Promise<void> {
        await this.importing;
    }

    private keep(diary: Diary, { id, level, ts }: BatteryNow, now: number): void {
        // a clock that was wrong would block the days until then
        if (!isLevel(level) || !ts || ts > now + DAY) {
            return;
        }
        const day = dayOf(ts);
        let today = this.today.get(id);
        if (today?.day !== day) {
            const known = lastDayLevel(diary.levels[id], day);
            today = { day, ts: 0, levels: known === undefined ? [] : [known] };
            this.today.set(id, today);
        }
        // the same report as at the last check
        if (ts <= today.ts) {
            return;
        }
        today.ts = ts;
        today.levels.push(level);
        diary.levels[id] ||= [];
        setDayLevel(diary.levels[id], day, medianLevel(today.levels));
    }

    private async write(now: number, force = false): Promise<void> {
        if (!force && this.writtenAt && now - this.writtenAt < WRITE_EVERY && dayOf(now) === dayOf(this.writtenAt)) {
            return;
        }
        const text = JSON.stringify(this.diary);
        if (text !== this.written) {
            await this.adapter.setStateAsync(this.stateId, text, true);
            this.written = text;
            this.writtenAt = now;
        }
    }

    /** Ask the history adapters for the batteries that they record and that were not asked for yet */
    private importRecords(batteries: BatteryNow[], now: number): void {
        const missing = batteries.filter(({ id, history }) => history && this.diary?.imported[id] !== history.instance);
        if (this.importing || !missing.length) {
            return;
        }
        this.importing = (async () => {
            const silent = new Set<string>();
            let changed = false;
            for (const { id, history } of missing) {
                if (this.stopped) {
                    return;
                }
                if (!history || silent.has(history.instance)) {
                    continue;
                }
                const records = await this.readHistory(history.instance, id, now);
                if (!records) {
                    // it does not run or cannot answer: asked again after the next check
                    silent.add(history.instance);
                    continue;
                }
                const diary = this.diary!;
                const levels = mergeRecords(diary.levels[id] || [], records, history.changesOnly);
                if (levels.length) {
                    diary.levels[id] = levels;
                }
                diary.imported[id] = history.instance;
                changed = true;
            }
            if (changed && !this.stopped) {
                await this.write(now, true);
            }
        })()
            .catch((error: unknown) => this.adapter.log.debug(`Cannot read the battery levels: ${String(error)}`))
            .finally(() => (this.importing = null));
    }

    private readHistory(instance: string, id: string, now: number): Promise<HistoryAnswer['result'] | null> {
        return new Promise(resolve => {
            const timer = setTimeout(() => resolve(null), HISTORY_TIMEOUT);
            this.adapter.sendTo(
                instance,
                'getHistory',
                {
                    id,
                    options: {
                        start: now - DIARY_DAYS * DAY,
                        end: now,
                        aggregate: 'average',
                        step: DAY,
                        count: DIARY_DAYS,
                        limit: DIARY_DAYS,
                        ignoreNull: true,
                        removeBorderValues: true,
                    },
                },
                answer => {
                    clearTimeout(timer);
                    const { result, error } = (answer || {}) as HistoryAnswer;
                    resolve(!error && Array.isArray(result) ? result : null);
                },
            );
        });
    }
}
