/**
 * The texts and the order of the batteries with their forecasts, see `src/lib/health/battery.ts`. Without React, so
 * that the tests can read it.
 */
import type { Translate } from './messages';
import type { BatteryState } from './types';

const DAY = 86_400_000;

const day = (ts: number, lang?: string): string =>
    new Date(ts).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });

/** The period in which a battery will be almost empty */
export function periodText(from: number, to: number, t: Translate, lang?: string): string {
    return t('%s to %s', day(from, lang), day(to, lang));
}

/** The first line: when the battery will be almost empty, or why there is no date */
export function forecastText(battery: BatteryState, t: Translate, lang: string): string {
    const { result, from, to } = battery.forecast;
    switch (result) {
        case 'date':
            return from && to ? t('Almost empty: %s', periodText(from, to, t, lang)) : '';
        case 'low':
            return t('Almost empty now');
        case 'old':
            return t('No forecast: the last value is too old');
        case 'collecting':
            return t('No forecast yet: not enough values');
        case 'steady':
            return t('No forecast: the level hardly falls');
        case 'unsteady':
            return t('No forecast: the level falls unevenly');
        case 'rechargeable':
            return t('No forecast: the battery is charged again and again');
        default:
            // of a newer admin adapter
            return '';
    }
}

/** The second line: what the forecast is based on */
export function basisText(battery: BatteryState, t: Translate, lang: string): string {
    const { days, since, changedAt } = battery.forecast;
    return [
        t('Last value: %s', day(battery.ts, lang)),
        since && days ? t('Days with a value since %s: %s', day(since, lang), String(days)) : '',
        changedAt ? t('Probably changed on %s', day(changedAt, lang)) : '',
    ]
        .filter(Boolean)
        .join(' · ');
}

/** What needs attention first: almost empty, then by date, then by level */
export function sortBatteries(batteries: BatteryState[]): BatteryState[] {
    const rank = ({ forecast }: BatteryState): number =>
        forecast.result === 'low' ? 0 : forecast.result === 'date' ? (forecast.from || 0) / DAY : Infinity;
    return [...batteries].sort((a, b) => {
        const [first, second] = [rank(a), rank(b)];
        return first === second ? a.level - b.level || a.id.localeCompare(b.id) : first - second;
    });
}
