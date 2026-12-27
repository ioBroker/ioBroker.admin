/**
 * The way to the system health in the admin adapter: the report in the state `admin.X.health.report`, and the message
 * `admin:health` for everything the page needs, a new deep check and the settings.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminConnection } from '@iobroker/gui-components';
import { sendPushRequest } from '@/helpers/pushRequest';
import type { House } from './house';
import {
    DEFAULT_BATTERY,
    DEFAULT_VOICE,
    type HealthDetails,
    type HealthReport,
    type HealthSettings,
    type Issue,
    type SettingsChange,
} from './types';

export type HealthRequest =
    { cmd: 'get' } | { cmd: 'check' } | { cmd: 'settings'; change: SettingsChange } | { cmd: 'house' };

/** The deep check of a large system takes a while: the instances are asked for their usages too */
const CHECK_TIMEOUT = 5 * 60_000;
const GET_TIMEOUT = 30_000;

/** A deep check at most this old is shown when the page opens, an older one is done again */
const FRESH = 5 * 60_000;

/** The names of the notification categories in the language of the user */
function localize(issues: Issue[], lang: ioBroker.Languages): Issue[] {
    return issues.map(issue =>
        issue.kind === 'notification' && issue.title
            ? {
                  ...issue,
                  subject:
                      (typeof issue.title === 'object' ? issue.title[lang] || issue.title.en : issue.title) ||
                      issue.subject,
              }
            : issue,
    );
}

/** Ask the admin adapter */
export async function requestHealth(
    socket: AdminConnection,
    request: HealthRequest,
    lang: ioBroker.Languages,
): Promise<HealthDetails> {
    const instance = await socket.getCurrentInstance();
    const answer = await sendPushRequest<HealthDetails | { error?: string } | null>(
        socket,
        instance,
        'admin:health',
        request,
        request.cmd === 'check' ? CHECK_TIMEOUT : GET_TIMEOUT,
    );
    if (!answer || !('report' in answer)) {
        throw new Error(answer?.error || 'No answer from admin');
    }
    return {
        ...answer,
        issues: localize(answer.issues, lang),
        report: { ...answer.report, issues: localize(answer.report.issues, lang) },
    };
}

/** The house: the rooms with the devices that have a radio or a problem, see `src/lib/health/house.ts` */
export async function requestHouse(socket: AdminConnection): Promise<House> {
    const instance = await socket.getCurrentInstance();
    const answer = await sendPushRequest<{ house?: House; error?: string } | null>(
        socket,
        instance,
        'admin:health',
        { cmd: 'house' },
        GET_TIMEOUT,
    );
    if (!answer?.house) {
        throw new Error(answer?.error || 'No answer from admin');
    }
    return answer.house;
}

/** The settings after a change, as the admin adapter will store them: shown before it answers */
export function applyChange(settings: HealthSettings, change: SettingsChange): HealthSettings {
    const changed = [...(change.report || []), ...(change.ignore || []), ...(change.untilBack || [])];
    const ignored = settings.ignored.filter(id => !changed.includes(id));
    return {
        every: change.every ?? settings.every,
        notify: change.notify ?? settings.notify,
        checksOff: change.checksOff ?? settings.checksOff,
        ignored: [...ignored, ...(change.ignore || []), ...(change.untilBack || [])],
        untilBack: [...(settings.untilBack || []).filter(id => !changed.includes(id)), ...(change.untilBack || [])],
        exceptions: change.exceptions ?? settings.exceptions,
        voice: change.voice ? { ...DEFAULT_VOICE, ...settings.voice, ...change.voice } : settings.voice,
        battery: change.battery ? { ...DEFAULT_BATTERY, ...settings.battery, ...change.battery } : settings.battery,
    };
}

/** What counts now, from the state `admin.X.health.report`: the same in every component, updated when it changes */
export function useHealthReport(
    socket: AdminConnection,
    enabled: boolean,
    lang: ioBroker.Languages,
): HealthReport | null {
    const [report, setReport] = useState<HealthReport | null>(null);

    useEffect(() => {
        setReport(null);
        if (!enabled) {
            return;
        }
        let disposed = false;
        let id = '';
        const onState: ioBroker.StateChangeHandler = (_id, state) => {
            if (disposed) {
                return;
            }
            try {
                const parsed = JSON.parse(
                    typeof state?.val === 'string' && state.val ? state.val : 'null',
                ) as HealthReport | null;
                setReport(
                    parsed && Array.isArray(parsed.issues)
                        ? { ...parsed, issues: localize(parsed.issues, lang) }
                        : null,
                );
            } catch {
                setReport(null);
            }
        };
        socket
            .getCurrentInstance()
            .then(instance => {
                if (!disposed) {
                    id = `${instance}.health.report`;
                    return socket.subscribeState(id, onState);
                }
            })
            .catch(() => {
                // an admin adapter without the system health: nothing to show
            });
        return () => {
            disposed = true;
            if (id) {
                socket.unsubscribeState(id, onState);
            }
        };
    }, [socket, enabled, lang]);

    return report;
}

/**
 * Everything the page needs, read again whenever the report changes. A deep check older than a few minutes is done
 * again when the page opens.
 */
export function useHealthDetails(
    socket: AdminConnection,
    lang: ioBroker.Languages,
): {
    details: HealthDetails | null;
    error: string;
    /** This page asked for a deep check */
    checking: boolean;
    check: () => void;
    change: (change: SettingsChange) => void;
} {
    const report = useHealthReport(socket, true, lang);
    const [details, setDetails] = useState<HealthDetails | null>(null);
    const [error, setError] = useState('');
    const [checking, setChecking] = useState(false);
    const request = useRef(0);

    const load = useCallback(
        (what: HealthRequest): Promise<void> => {
            const current = ++request.current;
            return requestHealth(socket, what, lang).then(result => {
                // an answer to an older request would undo a newer one
                if (current === request.current) {
                    setDetails(result);
                    setError('');
                }
            });
        },
        [socket, lang],
    );

    const check = useCallback(() => {
        setChecking(true);
        setError('');
        load({ cmd: 'check' })
            .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
            .finally(() => setChecking(false));
    }, [load]);

    const change = useCallback(
        (what: SettingsChange) => {
            setDetails(prev => prev && { ...prev, settings: applyChange(prev.settings, what) });
            load({ cmd: 'settings', change: what }).catch((e: unknown) => {
                setError(e instanceof Error ? e.message : String(e));
                // what the admin adapter has
                void load({ cmd: 'get' }).catch(() => {});
            });
        },
        [load],
    );

    useEffect(() => {
        load({ cmd: 'get' }).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    }, [load, report]);

    // when the page opens, a deep check that is missing or old is done again
    const first = useRef(true);
    useEffect(() => {
        if (details && first.current) {
            first.current = false;
            const fresh = !!details.audit && !details.audit.restored && Date.now() - details.audit.checkedAt < FRESH;
            if (!fresh && !details.running) {
                check();
            }
        }
    }, [details, check]);

    useEffect(
        () => () => {
            // answers that arrive after the page was left are not used
            request.current++;
        },
        [],
    );

    return { details, error, checking: checking || !!details?.running, check, change };
}
