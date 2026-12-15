import { useCallback, useEffect, useState } from 'react';
import type { Finding } from './audit';

/** Tells the pop-up and the page in the same window that a value changed: `storage` fires only in other windows */
const EVENT = 'SystemHealth.list';

function changed(key: string): void {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
}

/** The checks that the user switched off, for all hosts: the pop-up and the page leave them out */
export const checksOffKey = (user: string): string => `SystemHealth.${user}.checksOff`;

/** Mio watches the host in the background while Admin is open: the number on the menu entry and the pop-ups */
export const watchKey = (user: string): string => `SystemHealth.${user}`;

/** Mio sits on the overview when all is well */
export const catKey = (user: string): string => `SystemHealth.${user}.cat`;

/** Mio walks across the screen now and then */
export const strollKey = (user: string): string => `SystemHealth.${user}.stroll`;

/** The minutes between two deep checks in the background while Admin is open, 0 for never */
export const auditEveryKey = (user: string): string => `SystemHealth.${user}.auditEvery`;

export const AUDIT_EVERY = [0, 15, 30, 60, 180, 360, 1440];

const DEFAULT_EVERY = 60;

function readEvery(key: string): number {
    const saved = window.localStorage.getItem(key);
    return saved !== null && AUDIT_EVERY.includes(Number(saved)) ? Number(saved) : DEFAULT_EVERY;
}

function writeEvery(key: string, minutes: number): void {
    window.localStorage.setItem(key, String(minutes));
    changed(key);
}

/** What the last deep check of a host found, on the page or in the background: enough to count and to score it */
export interface AuditSummary {
    at: number;
    findings: Pick<Finding, 'id' | 'check' | 'lens' | 'severity'>[];
}

export const auditKey = (user: string, host: string): string => `SystemHealth.${user}.${host}.audit`;

export function readAudit(key: string): AuditSummary | null {
    try {
        const saved = JSON.parse(window.localStorage.getItem(key) || 'null');
        return typeof saved?.at === 'number' && Array.isArray(saved.findings) ? (saved as AuditSummary) : null;
    } catch {
        return null;
    }
}

export function writeAudit(key: string, summary: AuditSummary | null): void {
    try {
        window.localStorage.setItem(key, JSON.stringify(summary));
    } catch {
        // the storage is full: the number on the menu waits for the next check
        return;
    }
    changed(key);
}

export function readList(key: string): string[] {
    try {
        const saved = JSON.parse(window.localStorage.getItem(key) || '[]');
        return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
    } catch {
        return [];
    }
}

export function writeList(key: string, list: string[]): void {
    window.localStorage.setItem(key, JSON.stringify(list));
    changed(key);
}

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

/** A list of IDs in the browser storage, the same in every component that uses the key */
export function useStoredList(key: string): [string[], (list: string[]) => void] {
    return useStored(key, readList, writeList);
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

/** The minutes between two deep checks in the background, every hour by default */
export function useStoredEvery(key: string): [number, (minutes: number) => void] {
    return useStored(key, readEvery, writeEvery);
}

/** The result of the last deep check of a host, the same in every window */
export function useStoredAudit(key: string): AuditSummary | null {
    return useStored(key, readAudit, writeAudit)[0];
}
