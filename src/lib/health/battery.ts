/**
 * The forecast when a battery has to be changed. Most systems do not record the levels of their batteries, so the
 * monitor keeps one level per day and battery itself (the diary), and takes over what a history adapter has recorded.
 * Everything here is a pure function of these levels, so it can be tested without a database.
 *
 * A date is given only if the levels tell one: a battery that stays at 100 % for a year and is empty a week later
 * cannot be predicted, and then the reason is shown instead.
 */

const DAY = 86_400_000;

/** The number of the day of a time, in UTC: only the distance between days counts */
export const dayOf = (ts: number): number => Math.floor(ts / DAY);

/** Days in a row with the same level: the first day, the last day and the level in percent */
export type LevelRun = [first: number, last: number, level: number];

/** The levels of all batteries, by the ID of the state */
export interface BatteryDiary {
    levels: Record<string, LevelRun[]>;
    /** The history instance whose records were taken over, by the ID of the state */
    imported: Record<string, string>;
}

/** The level of one day */
export interface DayLevel {
    day: number;
    level: number;
}

/** Older levels are forgotten */
export const DIARY_DAYS = 400;

/** What a forecast needs */
export interface ForecastOptions {
    /** The level at which the battery is reported as almost empty, in percent */
    level: number;
    /** At least so many days between the first and the last level */
    minDays: number;
    /** At least so many days with a level: many devices report their battery only when it changes */
    minReports: number;
    /** At least so many different levels */
    minLevels: number;
    /** The battery must have lost at least so many percent */
    minDrop: number;
    /** A rise of so many percent that lasts is a new battery */
    jump: number;
    /** Without a report for so many days, the levels tell nothing about now */
    oldAfter: number;
    /** A date that is further away than so many days is not told */
    maxDays: number;
}

export const FORECAST_DEFAULTS: ForecastOptions = {
    level: 15,
    minDays: 14,
    minReports: 5,
    minLevels: 3,
    minDrop: 5,
    jump: 20,
    oldAfter: 14,
    maxDays: 730,
};

/** Why there is a date or not */
export type ForecastResult =
    /** `from` and `to` tell when the battery will be almost empty */
    | 'date'
    /** It is almost empty now */
    | 'low'
    /** The last report is too old */
    | 'old'
    /** Not enough days since the first level, since the last change or since the level began to fall */
    | 'collecting'
    /** The level does not fall, or so slowly that a date would tell nothing */
    | 'steady'
    /** The level falls, but the days before tell different dates */
    | 'unsteady'
    /** The level rises again and again: the battery is charged */
    | 'rechargeable';

export interface BatteryForecast {
    result: ForecastResult;
    /** The period in which the battery will be almost empty */
    from?: number;
    to?: number;
    /** The number of days with a level that count: since the last change of the battery */
    days: number;
    /** The first of these days */
    since?: number;
    /** The battery was probably changed on this day */
    changedAt?: number;
}

const median = (values: number[]): number => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = sorted.length >> 1;
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const quantile = (sorted: number[], part: number): number => sorted[Math.round((sorted.length - 1) * part)];

/** In whole percent: the diary would grow with every tenth of a percent */
export const medianLevel = (values: number[]): number => Math.round(median(values));

/** Is this value the level of a battery in percent? */
export const isLevel = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;

/**
 * Sets the level of a day. A day before the last one is not changed any more.
 *
 * @param runs the levels of the battery, they are changed
 * @param day the number of the day
 * @param level the level in percent
 * @returns whether something changed
 */
export function setDayLevel(runs: LevelRun[], day: number, level: number): boolean {
    const last = runs[runs.length - 1];
    if (last && (day < last[1] || (day === last[1] && level === last[2]))) {
        return false;
    }
    if (last && day === last[1]) {
        if (last[0] === day) {
            runs.pop();
        } else {
            last[1] = day - 1;
        }
    }
    const before = runs[runs.length - 1];
    if (before && before[2] === level && before[1] === day - 1) {
        before[1] = day;
    } else {
        runs.push([day, day, level]);
    }
    return true;
}

/** The level of a day, if it is the last one */
export function lastDayLevel(runs: LevelRun[] | undefined, day: number): number | undefined {
    const last = runs?.[runs.length - 1];
    return last && last[1] === day ? last[2] : undefined;
}

/** One entry per day with a level */
export function daysOf(runs: LevelRun[]): DayLevel[] {
    const days: DayLevel[] = [];
    for (const [first, last, level] of runs) {
        for (let day = first; day <= last; day++) {
            days.push({ day, level });
        }
    }
    return days;
}

export function runsOf(days: DayLevel[]): LevelRun[] {
    const runs: LevelRun[] = [];
    for (const { day, level } of [...days].sort((a, b) => a.day - b.day)) {
        setDayLevel(runs, day, level);
    }
    return runs;
}

/**
 * Takes over the records of a history adapter: they fill the days that the diary does not know
 *
 * @param runs the levels of the diary
 * @param records the records, in any order
 * @param changesOnly only changes were recorded: between two records the level stayed the same
 */
export function mergeRecords(
    runs: LevelRun[],
    records: { ts?: number; val?: unknown }[],
    changesOnly: boolean,
): LevelRun[] {
    const byDay = new Map<number, number[]>();
    for (const { ts, val } of records) {
        if (typeof ts === 'number' && isLevel(val)) {
            const day = dayOf(ts);
            byDay.set(day, [...(byDay.get(day) || []), val]);
        }
    }
    const recorded = [...byDay]
        .map(([day, values]): DayLevel => ({ day, level: medianLevel(values) }))
        .sort((a, b) => a.day - b.day);
    const levels = new Map<number, number>();
    recorded.forEach(({ day, level }, i) => {
        const next = recorded[i + 1]?.day ?? day + 1;
        for (let d = day; d < (changesOnly ? next : day + 1); d++) {
            levels.set(d, level);
        }
    });
    for (const { day, level } of daysOf(runs)) {
        levels.set(day, level);
    }
    return runsOf([...levels].map(([day, level]) => ({ day, level })));
}

/** Forget the levels that are too old, and the batteries that do not exist any more and have no levels left */
export function pruneDiary(diary: BatteryDiary, today: number): void {
    const oldest = today - DIARY_DAYS;
    for (const [id, runs] of Object.entries(diary.levels)) {
        const kept = runs
            .filter(run => run[1] >= oldest)
            .map(([first, last, level]): LevelRun => [Math.max(first, oldest), last, level]);
        if (kept.length) {
            diary.levels[id] = kept;
        } else {
            delete diary.levels[id];
            delete diary.imported[id];
        }
    }
}

/** The diary from its JSON; what is not a diary is left out */
export function parseDiary(text: unknown): BatteryDiary {
    const diary: BatteryDiary = { levels: {}, imported: {} };
    let saved: Partial<BatteryDiary> | null = null;
    try {
        saved = JSON.parse(typeof text === 'string' && text ? text : 'null') as Partial<BatteryDiary> | null;
    } catch {
        // start again
    }
    for (const [id, runs] of Object.entries(saved?.levels || {})) {
        if (Array.isArray(runs)) {
            const valid = runs.filter(
                run =>
                    Array.isArray(run) &&
                    Number.isInteger(run[0]) &&
                    Number.isInteger(run[1]) &&
                    run[0] <= run[1] &&
                    run[1] - run[0] <= DIARY_DAYS &&
                    isLevel(run[2]),
            );
            if (valid.length) {
                diary.levels[id] = valid;
            }
        }
    }
    for (const [id, instance] of Object.entries(saved?.imported || {})) {
        if (typeof instance === 'string') {
            diary.imported[id] = instance;
        }
    }
    return diary;
}

/** The levels without the outliers of a single day */
function smooth(days: DayLevel[]): DayLevel[] {
    return days.map(({ day, level }, i) => {
        if (i > 0 && i < days.length - 1) {
            return { day, level: median([days[i - 1].level, level, days[i + 1].level]) };
        }
        return { day, level };
    });
}

/**
 * The indexes of the days on which the level rises and stays there: `rises` has all of them, `changes` those with a
 * new battery
 */
function findChanges(days: DayLevel[], jump: number): { rises: number[]; changes: number[] } {
    const rises: number[] = [];
    const changes: number[] = [];
    for (let i = 1; i + 2 < days.length; i++) {
        const before = median(days.slice(Math.max(0, i - 3), i).map(item => item.level));
        const after = median(days.slice(i, i + 3).map(item => item.level));
        if (after - before < jump || days[i].level - days[i - 1].level < jump / 2) {
            continue;
        }
        rises.push(i);
        // as high as shortly before: the battery was only cold
        const recovered = days.slice(0, i).filter(item => item.day >= days[i].day - 28 && item.level >= after - 5);
        if (recovered.length < 2) {
            changes.push(i);
        }
    }
    return { rises, changes };
}

/** More points than this do not make the trend better, only slower */
const MAX_POINTS = 90;

interface Trend {
    /** Percent per day: the median, and the quarters below (falls faster) and above it */
    slope: number;
    fast: number;
    slow: number;
    /** The level on the last day, by the trend */
    level: number;
}

/** The median of the slopes between all pairs of days that are far enough apart: single wrong levels do not count */
function trendOf(days: DayLevel[]): Trend {
    const size = Math.ceil(days.length / MAX_POINTS);
    const points: DayLevel[] = [];
    for (let i = 0; i < days.length; i += size) {
        const part = days.slice(i, i + size);
        points.push({ day: median(part.map(item => item.day)), level: median(part.map(item => item.level)) });
    }
    // levels come in steps: between days close to each other the slope is mostly zero
    const distance = (points[points.length - 1].day - points[0].day) / 3;
    const slopes: number[] = [];
    for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
            if (points[j].day - points[i].day >= distance) {
                slopes.push((points[j].level - points[i].level) / (points[j].day - points[i].day));
            }
        }
    }
    slopes.sort((a, b) => a - b);
    const slope = median(slopes);
    const end = days[days.length - 1].day;
    return {
        slope,
        fast: quantile(slopes, 0.25),
        slow: quantile(slopes, 0.75),
        level: median(points.map(point => point.level + slope * (end - point.day))),
    };
}

/**
 * When will this battery be almost empty?
 *
 * @param runs its levels
 * @param now the clock
 * @param options other limits
 */
export function forecastBattery(
    runs: LevelRun[],
    now: number,
    options: Partial<ForecastOptions> = {},
): BatteryForecast {
    const limits = { ...FORECAST_DEFAULTS, ...options };
    const all = daysOf(runs);
    if (!all.length) {
        return { result: 'collecting', days: 0 };
    }
    const smoothed = smooth(all);
    const { rises, changes } = findChanges(smoothed, limits.jump);
    const start = changes[changes.length - 1] ?? 0;
    const cycle = smoothed.slice(start);
    const last = all[all.length - 1];
    const answer = (result: ForecastResult): BatteryForecast => ({
        result,
        days: cycle.length,
        since: cycle[0].day * DAY,
        ...(changes.length ? { changedAt: cycle[0].day * DAY } : {}),
    });
    if (dayOf(now) - last.day > limits.oldAfter) {
        return answer('old');
    }
    if (last.level < limits.level) {
        return answer('low');
    }
    if (rises.filter(i => smoothed[i].day >= last.day - 90).length > 2) {
        return answer('rechargeable');
    }
    if (last.day - cycle[0].day < limits.minDays - 1 || cycle.length < limits.minReports) {
        return answer('collecting');
    }
    // a new battery stays at its first level for a long time: only what comes after it tells how fast it falls
    const peak = Math.max(...cycle.map(item => item.level));
    let top = 0;
    cycle.forEach((item, i) => {
        if (item.level >= peak) {
            top = i;
        }
    });
    const falling = cycle.slice(top);
    const levels = [...new Set(falling.map(item => Math.round(item.level)))].sort((a, b) => a - b);
    const lost = peak - median(falling.slice(-3).map(item => item.level));
    if (lost < limits.minDrop || levels.length < limits.minLevels) {
        return answer('steady');
    }
    const span = last.day - falling[0].day;
    if (span < limits.minDays - 1 || falling.length < limits.minReports) {
        return answer('collecting');
    }
    const whole = trendOf(falling);
    if (whole.slope >= 0) {
        return answer('steady');
    }
    // the last days may tell something else than the whole time, e.g. since it is cold
    const step = median(levels.slice(1).map((level, i) => level - levels[i]));
    const trends = [whole];
    for (const part of [span / 2, span / 4]) {
        const recent = falling.filter(item => item.day >= last.day - part);
        // in a short time the level would not have changed anyway
        if (part >= 7 && recent.length >= 6 && -whole.slope * part >= 2 * step) {
            trends.push(trendOf(recent));
        }
    }
    // the level right now does not fit to the trend, e.g. a new battery since yesterday
    if (trends.some(trend => trend.slope >= 0) || Math.abs(last.level - whole.level) > limits.jump / 2) {
        return answer('unsteady');
    }
    const daysLeft = (trend: Trend, slope: number): number =>
        slope < 0 ? Math.max(0, trend.level - limits.level) / -slope : Infinity;
    const earliest = Math.min(...trends.map(trend => daysLeft(trend, trend.fast)));
    const latest = Math.max(...trends.map(trend => daysLeft(trend, trend.slow)));
    if (earliest > limits.maxDays) {
        return answer('steady');
    }
    if (latest > earliest * 2.5 && latest - earliest > 21) {
        return answer('unsteady');
    }
    // a trend that fits perfectly is no promise either
    const reserve = Math.max(2, ((earliest + latest) / 2) * 0.1);
    const today = dayOf(now);
    return {
        ...answer('date'),
        from: Math.max(today, Math.floor(last.day + earliest - reserve)) * DAY,
        to: Math.max(today + 1, Math.ceil(last.day + latest + reserve)) * DAY,
    };
}
