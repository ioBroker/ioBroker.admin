import { useSyncExternalStore } from 'react';

import { christmasSeason, isChristmasTime, isNewYearTime, msUntilMidnight } from '../../helpers/christmas';

/** Holds the Christmas season in which the decoration was hidden in this browser */
export const CHRISTMAS_STORAGE_KEY = 'App.christmasOff';

export interface ChristmasState {
    /** It is Christmas time: the switch to hide the decoration is offered */
    time: boolean;
    /** The decoration is shown: Christmas time, and not hidden in this browser */
    active: boolean;
    /** New Year's Eve or later: Mio wishes a happy new year */
    newYear: boolean;
}

/** Only if the browser has no storage: the switch lasts until the page is loaded again */
let hiddenWithoutStorage: string | null = null;

/**
 * Per browser on purpose: not `window._localStorage`, which the synchronized admin settings share with every
 * browser of this ioBroker
 */
function hiddenIn(season: number): boolean {
    try {
        return window.localStorage.getItem(CHRISTMAS_STORAGE_KEY) === String(season);
    } catch {
        return hiddenWithoutStorage === String(season);
    }
}

function compute(now = new Date()): ChristmasState {
    const time = isChristmasTime(now);
    return { time, active: time && !hiddenIn(christmasSeason(now)), newYear: time && isNewYearTime(now) };
}

let snapshot = compute();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function refresh(): void {
    const next = compute();
    if (next.time !== snapshot.time || next.active !== snapshot.active || next.newYear !== snapshot.newYear) {
        snapshot = next;
        listeners.forEach(listener => listener());
    }
}

/** At midnight the decoration may come or go. A second later, so that the clock has surely passed it */
function schedule(): void {
    timer = setTimeout(
        () => {
            refresh();
            schedule();
        },
        msUntilMidnight(new Date()) + 1000,
    );
}

/** Another tab of this browser switched the decoration */
function onStorage(event: StorageEvent): void {
    if (event.key === CHRISTMAS_STORAGE_KEY) {
        refresh();
    }
}

/** A timer may fire late in a sleeping tab or computer: check again when the page is seen again */
function onVisible(): void {
    if (document.visibilityState === 'visible') {
        refresh();
    }
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    if (listeners.size === 1) {
        refresh();
        schedule();
        window.addEventListener('storage', onStorage);
        document.addEventListener('visibilitychange', onVisible);
    }
    return () => {
        listeners.delete(listener);
        if (!listeners.size) {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            window.removeEventListener('storage', onStorage);
            document.removeEventListener('visibilitychange', onVisible);
        }
    };
}

/** Whether admin is decorated for Christmas now. Changes at midnight and when the switch is used */
export function useChristmas(): ChristmasState {
    return useSyncExternalStore(subscribe, () => snapshot);
}

/** The state right now, for texts that are not rendered by a component that subscribes */
export function christmasNow(): ChristmasState {
    return compute();
}

/** Hides the decoration in this browser until next December, or shows it again */
export function setChristmasHidden(hidden: boolean): void {
    hiddenWithoutStorage = hidden ? String(christmasSeason(new Date())) : null;
    try {
        if (hidden) {
            window.localStorage.setItem(CHRISTMAS_STORAGE_KEY, String(christmasSeason(new Date())));
        } else {
            window.localStorage.removeItem(CHRISTMAS_STORAGE_KEY);
        }
    } catch {
        // no storage: the switch cannot be remembered
    }
    refresh();
}
