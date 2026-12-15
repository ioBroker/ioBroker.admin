import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminConnection } from '@iobroker/gui-components';
import { loadStateUsages } from '@/helpers/stateUsages';
import {
    auditDue,
    auditObjects,
    backupStateIds,
    checkBackup,
    checkDevices,
    deviceStateIds,
    type Finding,
    type Objects,
} from './audit';
import { auditKey, checksOffKey, readAudit, readList, writeAudit, type AuditSummary } from './storage';

export interface Audit {
    findings: Finding[];
    /** When the check finished */
    checkedAt: number;
    /** Why the scripts and views could not be asked, if so */
    usagesError?: string;
    /** The names of the enums, for the messages */
    names: Record<string, string>;
    /** The checks that were switched off, so their data was not read: switched on again, they need a new check */
    skipped: string[];
}

/** Checks that need data of their own: switched off, it is not read */
const COSTLY_CHECKS = ['missingUsage', 'lowBattery', 'unreachable', 'silent'];

function nameOf(obj: ioBroker.Object | undefined, lang: ioBroker.Languages): string {
    const name = obj?.common?.name;
    return (typeof name === 'object' ? name[lang] || name.en : name) || '';
}

/** Reads the states in parts: a large system has thousands of sensor states. A part that fails is left out. */
async function readStates(socket: AdminConnection, ids: string[]): Promise<Record<string, ioBroker.State>> {
    const parts: string[][] = [];
    for (let i = 0; i < ids.length; i += 1000) {
        parts.push(ids.slice(i, i + 1000));
    }
    const results = await Promise.all(
        parts.map(part => socket.getForeignStates(part).catch((): Record<string, ioBroker.State> => ({}))),
    );
    return Object.assign({}, ...results) as Record<string, ioBroker.State>;
}

/**
 * The deep check: all objects, the usages that the instances report and the states of batteries and backups. What
 * the checks in `off` would need is not read.
 */
export async function runAudit(
    socket: AdminConnection,
    host: string,
    lang: ioBroker.Languages,
    off: string[] = [],
): Promise<Audit> {
    const objects = (await socket.getObjects(true, true)) as Objects;
    const devices = ['lowBattery', 'unreachable', 'silent'].some(check => !off.includes(check));
    const stateIds = [...(devices ? deviceStateIds(objects, !off.includes('silent')) : []), ...backupStateIds(objects)];
    let usagesError: string | undefined;
    const [usages, states] = await Promise.all([
        off.includes('missingUsage')
            ? null
            : loadStateUsages(socket, undefined, lang).catch((error: unknown): null => {
                  usagesError = error instanceof Error ? error.message : String(error);
                  return null;
              }),
        readStates(socket, stateIds),
    ]);
    const now = Date.now();
    const findings = [
        ...auditObjects(objects, usages, host, now),
        ...checkDevices(objects, states, lang, now),
        ...checkBackup(objects, states, now),
    ];
    const names: Record<string, string> = {};
    for (const finding of findings) {
        const name = nameOf(objects[finding.subject], lang);
        if (name) {
            names[finding.subject] = name;
        }
    }
    return {
        // the page leaves out the findings of the checks that are switched off
        findings,
        checkedAt: now,
        usagesError,
        names,
        skipped: COSTLY_CHECKS.filter(check => off.includes(check)),
    };
}

/** What the menu entry "Health" and Mio on his walk need of a deep check */
export function summarize(audit: Audit): AuditSummary {
    return {
        at: audit.checkedAt,
        findings: audit.findings.map(({ id, check, lens, severity }) => ({ id, check, lens, severity })),
    };
}

/** The first deep check in the background waits at least this long after Admin was opened: Admin loads much then */
const FIRST_AUDIT = 60_000;
/** After a deep check in the background failed, e.g. without a connection, it is tried again after this time */
const AUDIT_RETRY = 5 * 60_000;

/**
 * Runs the deep check every `minutes` while Admin is open, and keeps what it found for the menu entry "Health". Two
 * windows of Admin share the result and do not check at the same time. `ready` is false while the host starts: its
 * devices may not be reachable yet.
 */
export function useBackgroundAudit(
    socket: AdminConnection,
    host: string,
    user: string,
    lang: ioBroker.Languages,
    minutes: number,
    ready: boolean,
): void {
    useEffect(() => {
        if (!minutes || !ready) {
            return;
        }
        const key = auditKey(user, host);
        const lock = `${key}.running`;
        let disposed = false;
        let timer: ReturnType<typeof setTimeout>;
        const due = (min: number): number =>
            auditDue(readAudit(key)?.at || 0, minutes, Number(window.localStorage.getItem(lock)) || 0, Date.now(), min);
        const wait = (min: number): void => {
            if (!disposed) {
                timer = setTimeout(run, due(min));
            }
        };
        function run(): void {
            // another window may have checked in the meantime
            if (due(0) > 0) {
                wait(0);
                return;
            }
            window.localStorage.setItem(lock, String(Date.now()));
            runAudit(socket, host, lang, readList(checksOffKey(user)))
                .then(
                    audit => {
                        writeAudit(key, summarize(audit));
                        // also if the result could not be stored
                        return minutes * 60_000;
                    },
                    () => AUDIT_RETRY,
                )
                .then(min => {
                    window.localStorage.removeItem(lock);
                    wait(min);
                })
                .catch(() => {
                    // nothing left to do
                });
        }
        wait(FIRST_AUDIT);
        return () => {
            disposed = true;
            clearTimeout(timer);
        };
    }, [socket, host, user, lang, minutes, ready]);
}

/**
 * Runs the deep check when the page opens and again on request. A change of `off` alone does not start a new check:
 * the page leaves the findings out, and checks again when a skipped check is switched on.
 */
export function useAudit(
    socket: AdminConnection,
    host: string,
    lang: ioBroker.Languages,
    off: string[],
): { audit: Audit | null; running: boolean; error: string; refresh: () => void } {
    const [audit, setAudit] = useState<Audit | null>(null);
    const [running, setRunning] = useState(false);
    const [error, setError] = useState('');
    const request = useRef(0);
    const checksOff = useRef(off);
    checksOff.current = off;

    const refresh = useCallback(() => {
        const current = ++request.current;
        setRunning(true);
        setError('');
        runAudit(socket, host, lang, checksOff.current)
            .then(result => current === request.current && setAudit(result))
            .catch((e: unknown) => current === request.current && setError(e instanceof Error ? e.message : String(e)))
            .finally(() => current === request.current && setRunning(false));
    }, [socket, host, lang]);

    useEffect(() => {
        refresh();
        const requests = request;
        return () => {
            // an answer that arrives after the page was left is not used
            requests.current++;
        };
    }, [refresh]);

    return { audit, running, error, refresh };
}
