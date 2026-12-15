import { useEffect, useMemo, useState } from 'react';
import type { AdminConnection } from '@iobroker/gui-components';
import type { InstancesWorker } from '@/Workers/InstancesWorker';
import type { AdaptersWorker } from '@/Workers/AdaptersWorker';
import type { NotificationAnswer } from '@/Workers/HostsWorker';
import {
    checkHealth,
    inspectInstances,
    notificationIssues,
    stateIds,
    withNotifications,
    type Inspection,
    type Report,
    type SystemNotifications,
    type Values,
} from './checks';

/** The part of the HostsWorker used here */
export interface NotificationSource {
    getNotifications(hostId?: string): Promise<Record<string, NotificationAnswer | null>>;
    registerNotificationHandler(cb: (notifications: Record<string, NotificationAnswer>) => void): void;
    unregisterNotificationHandler(cb: (notifications: Record<string, NotificationAnswer>) => void): void;
}

export function useHealth(
    socket: AdminConnection,
    worker: InstancesWorker,
    adaptersWorker: AdaptersWorker,
    hostsWorker: NotificationSource | null | undefined,
    host: string,
    lang: ioBroker.Languages,
    enabled: boolean,
): Report | null {
    const [instances, setInstances] = useState<Inspection | null>(null);
    const [report, setReport] = useState<Report | null>(null);
    const [notifications, setNotifications] = useState<SystemNotifications | null>(null);

    useEffect(() => {
        setNotifications(null);
        if (!enabled || !hostsWorker) {
            return;
        }
        let disposed = false;
        // called with the answer of the host whose notifications changed
        const onNotifications = (answers: Record<string, NotificationAnswer | null>): void => {
            if (!disposed && host in answers) {
                setNotifications((answers[host]?.result as SystemNotifications | undefined) || null);
            }
        };
        hostsWorker.registerNotificationHandler(onNotifications);
        hostsWorker
            .getNotifications(host)
            .then(onNotifications)
            .catch(() => {
                // the host may be offline: that is reported by its alive state
            });
        return () => {
            disposed = true;
            hostsWorker.unregisterNotificationHandler(onNotifications);
        };
    }, [hostsWorker, host, enabled]);

    const notes = useMemo(() => notificationIssues(host, notifications, lang), [host, notifications, lang]);

    useEffect(() => {
        if (!enabled) {
            setInstances(null);
            setReport(null);
            return;
        }

        let revision = 0;
        let timer: ReturnType<typeof setTimeout>;
        const update = async (): Promise<void> => {
            const request = ++revision;
            const [objects, adapters] = await Promise.all([
                worker.getObjects(false, true),
                adaptersWorker.getObjects(false, true),
            ]);
            if (request !== revision) {
                return;
            }
            if (!objects || !adapters) {
                setInstances(null);
                setReport({ issues: [], incomplete: true });
                timer = setTimeout(() => void update(), 60_000);
                return;
            }
            const next = inspectInstances(host, objects, adapters);
            setInstances(prev => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
        };
        const changed = (): void => {
            clearTimeout(timer);
            timer = setTimeout(() => void update(), 300);
        };
        worker.registerHandler(changed, true);
        adaptersWorker.registerHandler(changed, true);
        void update();
        return () => {
            revision++;
            clearTimeout(timer);
            worker.unregisterHandler(changed);
            adaptersWorker.unregisterHandler(changed);
        };
    }, [worker, adaptersWorker, enabled, host]);

    useEffect(() => {
        if (!enabled || !instances) {
            return;
        }

        let disposed = false;
        let ready = false;
        let pending = false;
        let timer: ReturnType<typeof setTimeout>;
        const values: Values = new Map();
        const ids = stateIds(host, instances.daemons);
        // changes every few seconds and is only needed with the others: it does not start a check
        const uptime = `${host}.uptime`;
        const run = (): void => {
            pending = false;
            const now = Date.now();
            const result = checkHealth(host, instances.daemons, values, now, instances.modeIssues);
            setReport(result);
            if (result.retryAt) {
                timer = setTimeout(run, result.retryAt - now);
            }
        };
        const onState: ioBroker.StateChangeHandler = (id, state) => {
            if (disposed || values.get(id)?.val === state?.val) {
                return;
            }
            if (state) {
                values.set(id, state);
            } else {
                values.delete(id);
            }
            if (ready && !pending && id !== uptime) {
                pending = true;
                clearTimeout(timer);
                timer = setTimeout(run, 150);
            }
        };

        // subscribeState delivers the initial values in one batch before its promise resolves.
        void socket
            .subscribeState(ids, onState)
            .then(() => {
                if (!disposed) {
                    ready = true;
                    run();
                }
            })
            .catch(() => {
                if (!disposed) {
                    setReport({ issues: [], incomplete: true });
                }
            });
        return () => {
            disposed = true;
            clearTimeout(timer);
            socket.unsubscribeState(ids, onState);
        };
    }, [socket, host, instances, enabled]);

    return useMemo(() => (enabled ? withNotifications(report, notes) : null), [enabled, report, notes]);
}
