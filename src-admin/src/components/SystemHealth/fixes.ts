/**
 * The repairs of Mio. Each one runs only after the user allowed it, with the rights of the user, and reads every
 * object again just before it changes it: the report may be some minutes old.
 */
import type { AdminConnection } from '@iobroker/gui-components';
import type { Fix } from './types';

/** How many objects are deleted or written at the same time */
const PARALLEL = 10;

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
            return fix.ids.length;
        default:
            return 1;
    }
}

/** Apply one repair */
export async function applyFix(socket: AdminConnection, fix: Fix): Promise<void> {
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
    }
}
