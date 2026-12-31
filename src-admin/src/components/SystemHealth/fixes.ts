/**
 * The repairs of Mio. Each one runs only after the user allowed it, with the rights of the user, and reads every
 * object again just before it changes it: the report may be some minutes old.
 */
import type { AdminConnection } from '@iobroker/gui-components';
import { askAdapterUsage } from '../../helpers/adapterCleanup';
import { UPDATE_STATE, type Translate } from './messages';
import type { Fix } from './types';

/** How many objects are deleted or written at the same time */
const PARALLEL = 10;

/** How long `iobroker del` may take on a host: npm uninstalls the package there */
const UNINSTALL_TIMEOUT = 5 * 60_000;

async function inSlices<T>(list: T[], task: (item: T) => Promise<void>): Promise<void> {
    for (let i = 0; i < list.length; i += PARALLEL) {
        await Promise.all(list.slice(i, i + PARALLEL).map(task));
    }
}

/** The number of objects that a repair changes or deletes, for the question to the user */
export function fixSize(fix: Fix): number {
    switch (fix.type) {
        case 'customs':
        case 'delete':
        case 'deleteStates':
            return fix.ids.length;
        default:
            return 1;
    }
}

/**
 * Run a command of the CLI on a host and wait for its end. The socket has one handler for the output of all commands:
 * Mio takes it while his command runs.
 *
 * @param socket connection to the backend
 * @param host ID of the host, e.g. `system.host.raspi`
 * @param cmd the command without `iobroker`, e.g. `del hue`
 * @param timeout how long the command may take
 * @param timeoutText the error when it takes longer
 */
function runCommand(
    socket: AdminConnection,
    host: string,
    cmd: string,
    timeout: number,
    timeoutText: string,
): Promise<{ exitCode: number; lines: string[] }> {
    return new Promise((resolve, reject) => {
        const cmdId = Math.floor(Math.random() * 0xffffffe) + 1;
        const lines: string[] = [];
        // the socket types the ID of the command as string, but it sends back the number given to `cmdExec`
        const onOutput = (id: string, text: string): void => {
            if (Number(id) === cmdId) {
                lines.push(text);
            }
        };
        const unregister = (): void => {
            socket.unregisterCmdStdoutHandler();
            socket.unregisterCmdStderrHandler();
            socket.unregisterCmdExitHandler();
        };
        const timer = setTimeout(() => {
            unregister();
            reject(new Error(timeoutText));
        }, timeout);
        socket.registerCmdStdoutHandler(onOutput);
        socket.registerCmdStderrHandler(onOutput);
        socket.registerCmdExitHandler((id, exitCode) => {
            if (Number(id) === cmdId) {
                clearTimeout(timer);
                unregister();
                resolve({ exitCode, lines });
            }
        });
        socket.cmdExec(host, cmd, cmdId).catch((error: unknown) => {
            clearTimeout(timer);
            unregister();
            reject(error instanceof Error ? error : new Error(String(error)));
        });
    });
}

/**
 * Uninstall an adapter from one host. The report may be some minutes old, so Mio looks again first: an instance on
 * that host, one without a host, or a web server there that loads the adapter as web extension keeps it.
 */
async function uninstall(socket: AdminConnection, fix: { host: string; adapter: string }, t: Translate): Promise<void> {
    const hostId = `system.host.${fix.host}`;
    const alive = await socket.getState(`${hostId}.alive`);
    if (!alive?.val) {
        throw new Error(t('Host %s is offline', fix.host));
    }
    const instances = await socket.getAdapterInstances(fix.adapter, true);
    // js-controller 8 tells it itself, an older one does not answer
    const usage = await askAdapterUsage(socket, hostId, fix.adapter);
    if (
        instances.some(instance => !instance.common.host || instance.common.host === fix.host) ||
        (usage && !usage.error && usage.needed)
    ) {
        throw new Error(t('%s is still needed on host %s', fix.adapter, fix.host));
    }
    if (usage && !usage.error && !usage.installedVersion) {
        // uninstalled already
        return;
    }
    const { exitCode, lines } = await runCommand(
        socket,
        hostId,
        `del ${fix.adapter}`,
        UNINSTALL_TIMEOUT,
        t('No answer within %s s', String(UNINSTALL_TIMEOUT / 1000)),
    );
    if (exitCode) {
        throw new Error([t('Process exited with code %s', String(exitCode)), ...lines.slice(-3)].join('\n'));
    }
}

/**
 * Delete one state with the rights of the user. `socket.getRawSocket()` on purpose: `AdminConnection` has no wrapper
 * for the command `delState` of the backend.
 */
function delState(socket: AdminConnection, id: string): Promise<void> {
    return new Promise((resolve, reject) => {
        socket.getRawSocket().emit('delState', id, (error?: Error | string | null) => {
            if (error) {
                reject(error instanceof Error ? error : new Error(String(error)));
            } else {
                resolve();
            }
        });
    });
}

/**
 * Delete states that have no object. The report may be some minutes old, so Mio looks again first: an instance that
 * was created again keeps all of them, and a state that has an object again keeps it. With `before`, a state that was
 * written since then stays too, and of the states of the system only those of `iobroker update` are deleted
 * ({@link UPDATE_STATE}, #3911). With `legacy`, only the old value of js-controller on an instance itself is deleted,
 * and only while it still looks like one: `false`, confirmed, from a host (#3860).
 */
async function deleteStates(
    socket: AdminConnection,
    fix: { instance: string; ids: string[]; before?: number; legacy?: boolean },
    t: Translate,
): Promise<void> {
    const { before, legacy } = fix;
    if (!before && (await socket.getObject(`system.adapter.${fix.instance}`))) {
        throw new Error(t('Instance %s exists again', fix.instance));
    }
    await inSlices(fix.ids, async id => {
        // never anything below the instance or in `system.adapter.*`
        if (legacy && (!before || !/^[^.]+\.\d+$/.test(id) || id.startsWith('system.'))) {
            return;
        }
        if (before && id.startsWith('system.') && !UPDATE_STATE.test(id)) {
            return;
        }
        if (await socket.getObject(id)) {
            return;
        }
        if (before) {
            const state = await socket.getState(id);
            if (!state?.ts || state.ts >= before) {
                return;
            }
            if (
                legacy &&
                (state.val !== false || state.ack !== true || !String(state.from || '').startsWith('system.host.'))
            ) {
                return;
            }
        }
        await delState(socket, id);
    });
}

/** Apply one repair */
export async function applyFix(socket: AdminConnection, fix: Fix, t: Translate): Promise<void> {
    switch (fix.type) {
        case 'extend':
            await socket.extendObject(fix.id, fix.patch);
            return;

        case 'enumMembers': {
            const obj = await socket.getObject(fix.id);
            const common = obj?.common as ioBroker.EnumCommon | undefined;
            if (!obj || !common?.members) {
                return;
            }
            common.members = common.members.filter(member => !fix.remove.includes(member));
            await socket.setObject(fix.id, obj);
            return;
        }

        case 'sceneMembers': {
            const obj = await socket.getObject(fix.id);
            const native = obj?.native as { members?: { id?: string }[] } | undefined;
            if (!obj || !native?.members) {
                return;
            }
            native.members = native.members.filter(member => !member?.id || !fix.remove.includes(member.id));
            await socket.setObject(fix.id, obj);
            return;
        }

        case 'customs':
            await inSlices(fix.ids, async id => {
                const obj = await socket.getObject(id);
                const custom = obj?.common?.custom as Record<string, unknown> | undefined;
                if (!obj || !custom || !custom[fix.instance]) {
                    return;
                }
                // js-controller removes the settings of an instance only when they are null: a missing entry is
                // taken back from the stored object. It removes `common.custom` too when nothing is left in it
                custom[fix.instance] = null;
                await socket.setObject(id, obj);
            });
            return;

        case 'delete':
            await inSlices(fix.ids, id => socket.delObjects(id, false));
            return;

        case 'deleteStates':
            await deleteStates(socket, fix, t);
            return;

        case 'uninstall':
            await uninstall(socket, fix, t);
            return;

        case 'removeTab': {
            const obj = await socket.getObject(fix.id);
            const adapter = await socket.getObject(fix.id.replace(/\.\d+$/, ''));
            // the adapter may have been updated meanwhile and have a tab again
            if (!obj?.common || !('adminTab' in obj.common) || (adapter?.common as ioBroker.AdapterCommon)?.adminTab) {
                return;
            }
            delete obj.common.adminTab;
            await socket.setObject(fix.id, obj);
            return;
        }
    }
}
