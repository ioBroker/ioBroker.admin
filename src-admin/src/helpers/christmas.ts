/**
 * When admin is decorated for Christmas: from the 1st of December to the 5th of January, by the clock of the
 * browser. On the 6th of January everything is gone again, and next December it comes back by itself.
 */

/** The last day in January that is still decorated */
const LAST_JANUARY_DAY = 5;

/** Whether `now` falls into the Christmas time */
export function isChristmasTime(now: Date): boolean {
    const month = now.getMonth();
    return month === 11 || (month === 0 && now.getDate() <= LAST_JANUARY_DAY);
}

/** From New Year's Eve on, Mio wishes a happy new year instead of a merry Christmas */
export function isNewYearTime(now: Date): boolean {
    return (
        (now.getMonth() === 11 && now.getDate() === 31) || (now.getMonth() === 0 && now.getDate() <= LAST_JANUARY_DAY)
    );
}

/**
 * The year in which the Christmas time of `now` began. A switch that hides the decoration remembers it, so that
 * the decoration comes back next December.
 */
export function christmasSeason(now: Date): number {
    return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

/** Milliseconds until the next local midnight, when the decoration may come or go */
export function msUntilMidnight(now: Date): number {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return midnight.getTime() - now.getTime();
}
