import { useSyncExternalStore } from 'react';

import {
    adminSettingsLoaded,
    adminSettingsNow,
    changeAdminSettings,
    subscribeAdminSettings,
} from '../../helpers/adminSettings';
import { christmasSeason, isChristmasTime, isNewYearTime, msUntilMidnight } from '../../helpers/christmas';

/** Until admin 8.4.1, the Christmas season in which the decoration was hidden in this browser */
const LOCAL_KEY = 'App.christmasOff';

export interface ChristmasState {
    /** It is Christmas time: the switch to hide the decoration is offered */
    time: boolean;
    /** The decoration is shown: Christmas time, and not hidden for this ioBroker */
    active: boolean;
    /** New Year's Eve or later: Mio wishes a happy new year */
    newYear: boolean;
}

/** For every browser and user: in `system.config`, so that a browser that deletes its data does not forget it */
function hiddenIn(season: number): boolean {
    return adminSettingsNow().christmasOff === season;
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

let unsubscribeSettings: (() => void) | null = null;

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
        // another browser, or this one, switched the decoration
        unsubscribeSettings = subscribeAdminSettings(refresh);
        document.addEventListener('visibilitychange', onVisible);
    }
    return () => {
        listeners.delete(listener);
        if (!listeners.size) {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            unsubscribeSettings?.();
            unsubscribeSettings = null;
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

/** Hides the decoration for this ioBroker until next December, or shows it again */
export function setChristmasHidden(hidden: boolean): void {
    changeAdminSettings({ christmasOff: hidden ? christmasSeason(new Date()) : 0 }).catch(e =>
        console.warn(`Cannot save system.config: ${(e as Error).message}`),
    );
}

/**
 * Until admin 8.4.1 the decoration was hidden in the browser. If it was hidden there in this season, and nobody
 * switched it for the whole system yet, it goes to `system.config` once; then the browser forgets it.
 */
export async function moveLocalChristmasSwitch(): Promise<void> {
    let stored: string | null = null;
    try {
        stored = window.localStorage.getItem(LOCAL_KEY);
    } catch {
        return;
    }
    if (stored === null || !adminSettingsLoaded()) {
        return;
    }
    const season = christmasSeason(new Date());
    if (stored === String(season) && adminSettingsNow().christmasOff === undefined) {
        // without the right to change `system.config` it stays and is tried again the next time
        await changeAdminSettings({ christmasOff: season });
    }
    window.localStorage.removeItem(LOCAL_KEY);
}
