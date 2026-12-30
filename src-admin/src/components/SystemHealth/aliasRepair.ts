/** Repair of alias objects: the user chooses the targets, never Mio. */
import type { AdminConnection } from '@iobroker/gui-components';
import type { Translate } from './messages';

export type AliasTargets = string | { read: string; write: string };

/** Only an alias state itself can be repaired, never its target or a parent folder. */
export function isAliasState(id: string, object: ioBroker.Object | null | undefined): object is ioBroker.StateObject {
    return id.startsWith('alias.0.') && object?._id === id && object.type === 'state';
}

export async function readAlias(socket: AdminConnection, id: string, t: Translate): Promise<ioBroker.StateObject> {
    const object = await socket.getObject(id);
    if (!isAliasState(id, object)) {
        throw new Error(t('Object does not exist any more'));
    }
    return object;
}

/** Preserve the split read/write mapping even if one of its IDs is missing. */
export function currentTargets(object: ioBroker.StateObject): AliasTargets {
    const id = object.common.alias?.id;
    return id && typeof id === 'object'
        ? { read: id.read || '', write: id.write || '' }
        : typeof id === 'string'
          ? id
          : '';
}

async function validTarget(socket: AdminConnection, id: string): Promise<boolean> {
    if (!id || id.startsWith('alias.')) {
        return false;
    }
    const object = await socket.getObject(id);
    return object?._id === id && object.type === 'state';
}

/** Preserve an originally empty direction if the alias explicitly disables that operation. */
export function targetIds(alias: ioBroker.StateObject, targets: AliasTargets): string[] {
    if (typeof targets === 'string') {
        return [targets];
    }
    const original = currentTargets(alias);
    const ids = (['read', 'write'] as const)
        .filter(
            direction =>
                targets[direction] ||
                alias.common[direction] !== false ||
                typeof original === 'string' ||
                original[direction],
        )
        .map(direction => targets[direction]);
    // No target at all is still broken (and must not be saved as a repair).
    return ids.length ? ids : [''];
}

async function ensureBroken(socket: AdminConnection, alias: ioBroker.StateObject, t: Translate): Promise<void> {
    const ids = targetIds(alias, currentTargets(alias));
    if ((await Promise.all(ids.map(id => validTarget(socket, id)))).every(Boolean)) {
        throw new Error(t('The alias has a valid target again. Check again.'));
    }
}

async function ensureUnchanged(socket: AdminConnection, before: ioBroker.StateObject, t: Translate): Promise<void> {
    const current = await readAlias(socket, before._id, t);
    if (JSON.stringify(current) !== JSON.stringify(before)) {
        throw new Error(t('The alias has changed. Close this dialog and check again.'));
    }
}

/** Re-read the chosen states and the alias immediately before saving; leave the formulas, ACL and metadata intact. */
export async function repairAlias(
    socket: AdminConnection,
    before: ioBroker.StateObject,
    targets: AliasTargets,
    t: Translate,
): Promise<void> {
    if ((typeof currentTargets(before) === 'string') !== (typeof targets === 'string')) {
        throw new Error(t('The alias has changed. Close this dialog and check again.'));
    }
    const ids = targetIds(before, targets);
    for (const id of new Set(ids)) {
        if (!(await validTarget(socket, id))) {
            throw new Error(t('Select an existing state outside alias.0: %s', id));
        }
    }
    await ensureBroken(socket, before, t);
    await ensureUnchanged(socket, before, t);
    await socket.setObject(before._id, {
        ...before,
        common: { ...before.common, alias: { ...before.common.alias, id: targets } },
    });
}
