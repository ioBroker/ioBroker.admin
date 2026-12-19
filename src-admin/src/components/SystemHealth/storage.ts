import { useCallback, useEffect, useState } from 'react';
import type { AdminConnection } from '@iobroker/gui-components';
import { requestHealth } from './api';

/**
 * What each user decides for the browser: whether Mio pops up and counts on the menu entry, sits on the overview and
 * walks across the screen. What Mio checks and reports is set for the whole system, in the admin adapter.
 */

/** Tells the other components in the same window that a value changed: `storage` fires only in other windows */
const EVENT = 'SystemHealth.list';

function changed(key: string): void {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
}

/** Mio pops up with problems and gives their number to the menu entry while Admin is open */
export const watchKey = (user: string): string => `SystemHealth.${user}`;

/** Mio pops up with the first problem; the number on the menu entry stays without it */
export const popupKey = (user: string): string => `SystemHealth.${user}.popup`;

/** Mio is there at all: without him, a help symbol and plain words (see `plain.tsx`) */
export const mioKey = (user: string): string => `SystemHealth.${user}.mio`;

/** Mio sits on the overview when all is well */
export const catKey = (user: string): string => `SystemHealth.${user}.cat`;

/** Mio walks across the screen now and then */
export const strollKey = (user: string): string => `SystemHealth.${user}.stroll`;

/** The problems that the user muted for a day, with the time until when */
export const muteKey = (user: string): string => `SystemHealth.${user}.muted`;

/** A value in the browser storage, the same in every component that uses the key */
function useStored<T>(
    key: string,
    read: (key: string) => T,
    write: (key: string, value: T) => void,
): [T, (value: T) => void] {
    const [value, setValue] = useState(() => read(key));

    useEffect(() => {
        setValue(read(key));
        const onChange = (event: Event): void => {
            const changed = event instanceof CustomEvent ? event.detail : (event as StorageEvent).key;
            if (changed === key) {
                setValue(read(key));
            }
        };
        window.addEventListener(EVENT, onChange);
        window.addEventListener('storage', onChange);
        return () => {
            window.removeEventListener(EVENT, onChange);
            window.removeEventListener('storage', onChange);
        };
    }, [key, read]);

    const update = useCallback((updated: T) => write(key, updated), [key, write]);
    return [value, update];
}

/** A switch that is on unless the user switched it off */
function readFlag(key: string): boolean {
    return window.localStorage.getItem(key) !== 'false';
}

function writeFlag(key: string, on: boolean): void {
    window.localStorage.setItem(key, String(on));
    changed(key);
}

/** A switch in the browser storage, on by default, the same in every component that uses the key */
export function useStoredFlag(key: string): [boolean, (on: boolean) => void] {
    return useStored(key, readFlag, writeFlag);
}

/**
 * Ob der Nutzer schon gewählt hat, ob Mio erscheint.
 * Fehlt der Schlüssel, gilt bisher „an“ – die Wahl soll aber einmal bewusst fallen, ohne den Standard still umzudrehen.
 */
export function useMioChosen(user: string): boolean {
    const key = mioKey(user);
    const [chosen, setChosen] = useState(() => window.localStorage.getItem(key) !== null);

    useEffect(() => {
        const read = (): void => setChosen(window.localStorage.getItem(key) !== null);
        const onChange = (event: Event): void => {
            const changedKey = event instanceof CustomEvent ? event.detail : (event as StorageEvent).key;
            if (changedKey === key) {
                read();
            }
        };
        window.addEventListener(EVENT, onChange);
        window.addEventListener('storage', onChange);
        return () => {
            window.removeEventListener(EVENT, onChange);
            window.removeEventListener('storage', onChange);
        };
    }, [key]);

    return chosen;
}

export function readMuted(key: string): Record<string, number> {
    try {
        const saved = JSON.parse(window.localStorage.getItem(key) || '{}');
        return Object.fromEntries(
            Object.entries(saved).filter(([, until]) => typeof until === 'number' && until > Date.now()),
        ) as Record<string, number>;
    } catch {
        return {};
    }
}

function readList(key: string): string[] {
    try {
        const saved = JSON.parse(window.localStorage.getItem(key) || '[]');
        return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
    } catch {
        return [];
    }
}

/**
 * Admin 8.3.30 kept what Mio checks and what he does not report again in the browser: an administrator takes it to
 * the admin adapter once. The lists and the results that the browser kept are removed then.
 *
 * @param socket the connection
 * @param user the ID of the user
 * @param lang the language of the user
 */
export async function moveLocalSettings(
    socket: AdminConnection,
    user: string,
    lang: ioBroker.Languages,
): Promise<void> {
    const prefix = `SystemHealth.${user}.`;
    const keys = Object.keys(window.localStorage).filter(
        key =>
            key.startsWith(prefix) &&
            (key === `${prefix}checksOff` ||
                key === `${prefix}auditEvery` ||
                /\.(ignored|audit|audit\.running|score|muted)$/.test(key.slice(prefix.length - 1))),
    );
    // the muted problems of the user stay, also in the new place
    const oldMuted = keys.filter(key => key !== muteKey(user) && key.endsWith('.muted'));
    if (!keys.some(key => key !== muteKey(user))) {
        return;
    }
    const checksOff = readList(`${prefix}checksOff`);
    const ignored = keys.filter(key => key.endsWith('.ignored')).flatMap(readList);
    if (checksOff.length || ignored.length) {
        const details = await requestHealth(socket, { cmd: 'get' }, lang);
        if (details.canChange) {
            await requestHealth(
                socket,
                {
                    cmd: 'settings',
                    change: {
                        ignore: ignored,
                        checksOff: [...new Set([...details.settings.checksOff, ...checksOff])],
                    },
                },
                lang,
            );
        }
    }
    const muted = Object.assign(readMuted(muteKey(user)), ...oldMuted.map(readMuted)) as Record<string, number>;
    if (Object.keys(muted).length) {
        window.localStorage.setItem(muteKey(user), JSON.stringify(muted));
    }
    keys.filter(key => key !== muteKey(user)).forEach(key => window.localStorage.removeItem(key));
}
