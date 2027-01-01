import { useSyncExternalStore } from 'react';
import type { Connection } from '@iobroker/socket-client';

/**
 * Switches of the admin GUI that apply to every browser and every user of this ioBroker. They are kept in
 * `system.config.common.admin`, so that a browser that deletes its data when it is closed does not lose them.
 */
export interface AdminGuiSettings {
    /** What Mio does while admin is open; each switch is on unless it is `false` */
    health?: {
        /** Mio watches the system: the number of problems on the menu entry and the pop-ups */
        watch?: boolean;
        /** Mio pops up with the first problem; the number on the menu entry stays without it */
        popup?: boolean;
        /** Mio, or the figure in `figure`, is there at all: without, a help symbol and plain words */
        mio?: boolean;
        /** Who shows the system status in the place of Mio */
        figure?: 'mio' | 'iobi';
        /** Mio sits on the overview when all is well */
        cat?: boolean;
        /** Mio walks across the screen now and then */
        stroll?: boolean;
    };
    /** The Christmas season (the year of its December) in which the decoration was hidden, 0 if it is shown */
    christmasOff?: number;
    /**
     * Names and colors of the compact groups, by host name and number of the group (0 is the process of
     * js-controller). `null` stands for a group whose name and color were removed again.
     */
    compactGroups?: Record<string, Record<string, CompactGroupSettings | null>>;
    /**
     * Updates of the operating system the user does not want to see, by host name. One text (see `ignoreOsUpdates` in
     * `helpers/osUpdates.ts`) and no list, because `extendObject` would mix the old list with the new one.
     */
    ignoredOsUpdates?: Record<string, string>;
}

/** What the user gave a compact group: both are shown in the list of instances */
export interface CompactGroupSettings {
    name?: string;
    /** A CSS color, e.g. `#ff9800` */
    color?: string;
}

export type HealthSwitch = Exclude<keyof NonNullable<AdminGuiSettings['health']>, 'figure'>;

/**
 * Who shows the system status: the cat Mio, Iobix (the power button of the ioBroker logo) or nobody. The value of
 * Iobix stays `'iobi'`, his name in the forum at first: settings already saved keep their figure
 */
export type HealthFigure = 'mio' | 'iobi' | 'none';

const ID = 'system.config';

let socket: Connection | null = null;
let settings: AdminGuiSettings = {};
/** Set once the settings were read: before, every switch is on */
let loaded = false;
const listeners = new Set<() => void>();

function update(next: AdminGuiSettings): void {
    if (JSON.stringify(next) !== JSON.stringify(settings)) {
        settings = next;
        listeners.forEach(listener => listener());
    }
}

function adminOf(obj: ioBroker.Object | null | undefined): AdminGuiSettings {
    return (obj as ioBroker.SystemConfigObject | null | undefined)?.common?.admin || {};
}

function merge(base: AdminGuiSettings, change: AdminGuiSettings): AdminGuiSettings {
    const merged: AdminGuiSettings = { ...base, ...change };
    if (base.health || change.health) {
        merged.health = { ...base.health, ...change.health };
    }
    return merged;
}

/** Another browser, or this one, changed `system.config` */
function onSystemConfig(id: string, obj: ioBroker.Object | null | undefined): void {
    if (id === ID && obj) {
        update(adminOf(obj));
    }
}

/**
 * Reads the settings and follows their changes. Admin calls it once it is connected.
 *
 * @param connection the connection to admin
 */
export async function connectAdminSettings(connection: Connection): Promise<void> {
    if (socket !== connection) {
        if (socket) {
            void socket.unsubscribeObject(ID, onSystemConfig).catch(() => {});
        }
        socket = connection;
        // the socket subscribes again by itself after a reconnect
        await connection.subscribeObject(ID, onSystemConfig).catch(() => {});
    }
    try {
        update(adminOf(await connection.getObject(ID)));
        loaded = true;
    } catch (e) {
        console.warn(`Cannot read ${ID}: ${(e as Error).message}`);
    }
}

/** The settings right now */
export function adminSettingsNow(): AdminGuiSettings {
    return settings;
}

/** May the user change the settings: only who may change objects. The server checks it again */
export function adminSettingsWritable(): boolean {
    return !socket || socket.hasPermission('object', 'write');
}

/** Whether the settings were read from `system.config` */
export function adminSettingsLoaded(): boolean {
    return loaded;
}

/**
 * Calls the listener when the settings change
 *
 * @param listener called after a change
 * @returns the function that stops it
 */
export function subscribeAdminSettings(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/**
 * Changes the settings: at once on this page, and in `system.config` for every browser. Only a user who may change
 * objects can store them; if `system.config` cannot be written, the switch goes back.
 *
 * @param change the switches to change, the others stay
 */
export async function changeAdminSettings(change: AdminGuiSettings): Promise<void> {
    const before = settings;
    update(merge(settings, change));
    if (!socket) {
        // not connected, e.g. in a test: only for this page
        return;
    }
    try {
        // another browser may have changed another switch in the meantime
        const admin = merge(adminOf(await socket.getObject(ID)), change);
        await socket.extendObject(ID, { common: { admin } });
    } catch (e) {
        update(before);
        throw e;
    }
}

/**
 * The name and the color of a compact group
 *
 * @param host the name of the host, without `system.host.`
 * @param group the number of the group, 0 for the process of js-controller
 */
export function compactGroupSettings(host: string, group: number | string): CompactGroupSettings | null {
    const value = settings.compactGroups?.[host]?.[group.toString()];
    return value && (value.name || value.color) ? value : null;
}

/**
 * Gives a compact group a name and a color, for every browser. Only a user who may change objects can store it.
 *
 * @param host the name of the host, without `system.host.`
 * @param group the number of the group, 0 for the process of js-controller
 * @param value the name and the color; without both, the group has neither again
 */
export async function changeCompactGroupSettings(
    host: string,
    group: number,
    value: CompactGroupSettings | null,
): Promise<void> {
    const name = value?.name?.trim() || '';
    const color = value?.color || '';
    const entry: CompactGroupSettings | null = name || color ? { name, color } : null;
    await applyAdminSettings(base => ({
        ...base,
        compactGroups: {
            ...base.compactGroups,
            [host]: { ...base.compactGroups?.[host], [group.toString()]: entry },
        },
    }));
}

/**
 * Stores which updates of the operating system of a host are not shown any more, for every browser. Only a user who
 * may change objects can store it.
 *
 * @param host the name of the host, without `system.host.`
 * @param ignored text of `ignoreOsUpdates`, empty to show all again
 */
export async function changeIgnoredOsUpdates(host: string, ignored: string): Promise<void> {
    await applyAdminSettings(base => ({
        ...base,
        ignoredOsUpdates: { ...base.ignoredOsUpdates, [host]: ignored },
    }));
}

/**
 * Changes a part of the settings at once on this page, and in `system.config` for every browser
 *
 * @param apply makes the new settings from the present ones
 */
async function applyAdminSettings(apply: (base: AdminGuiSettings) => AdminGuiSettings): Promise<void> {
    const before = settings;
    update(apply(settings));
    if (!socket) {
        return;
    }
    try {
        // another browser may have changed another part in the meantime
        const admin = apply(adminOf(await socket.getObject(ID)));
        await socket.extendObject(ID, { common: { admin } });
    } catch (e) {
        update(before);
        throw e;
    }
}

/** The settings, and the component renders again when they change */
export function useAdminSettings(): AdminGuiSettings {
    return useSyncExternalStore(subscribeAdminSettings, adminSettingsNow);
}

function saveHealth(health: AdminGuiSettings['health']): void {
    void changeAdminSettings({ health }).catch(e => console.warn(`Cannot save ${ID}: ${(e as Error).message}`));
}

/**
 * Who shows the system status: Mio, unless another figure or none was chosen
 *
 * @returns the figure and the function that changes it
 */
export function useHealthFigure(): [HealthFigure, (figure: HealthFigure) => void] {
    const health = useAdminSettings().health;
    return [
        health?.mio === false ? 'none' : health?.figure === 'iobi' ? 'iobi' : 'mio',
        // without a figure, the one that was there before is kept
        figure => saveHealth(figure === 'none' ? { mio: false } : { mio: true, figure }),
    ];
}

/**
 * One switch of Mio: on unless it was switched off
 *
 * @param name the switch
 * @returns the value and the function that changes it
 */
export function useHealthSwitch(name: HealthSwitch): [boolean, (on: boolean) => void] {
    const on = useAdminSettings().health?.[name] !== false;
    return [on, (value: boolean) => saveHealth({ [name]: value })];
}
