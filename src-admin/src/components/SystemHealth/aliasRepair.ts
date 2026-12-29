/** Repairs and deletion of alias objects: the user chooses the targets, never Mio. */
import type { AdminConnection } from '@iobroker/gui-components';
import { loadStateUsages, patternToRegExp } from '../../helpers/stateUsages';
import type { Translate } from './messages';

export type AliasTargets = string | { read: string; write: string };

/** Only an alias state itself can be repaired/deleted, never its target or a parent folder. */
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

// Like the unused-state audit, consider file-based adapters without collectors invisible. Also include the
// configuration sources for which a missing usage collector is a known gap. A stopped collector is checked below.
const REFERENCE_ADAPTERS = new Set([
    'vis',
    'vis-2',
    'node-red',
    'lovelace',
    'jarvis',
    'javascript',
    'scenes',
    'scheduler',
    'text2command',
    'matter',
    'iot',
    'yahka',
    'iqontrol',
    'aura',
    'echarts',
]);

export interface AliasDeletionReview {
    references: string[];
    incomplete: string[];
}

/**
 * Use the same collectors as "Used in", plus a conservative stored object/configuration mention check. A
 * reference in an inactive script still matters. A matching wildcard may be a usage. Neither scan can prove
 * that dynamic or externally stored IDs are unused, so the dialog explains that limitation.
 */
export async function reviewAliasDeletion(
    socket: AdminConnection,
    alias: ioBroker.StateObject,
    lang: ioBroker.Languages,
): Promise<AliasDeletionReview> {
    const id = alias._id;
    const [collected, objects] = await Promise.all([
        loadStateUsages(socket, undefined, lang),
        socket.getObjects(true, true),
    ]);
    const references = new Set<string>();
    const incomplete = new Set<string>();
    if (!Array.isArray(collected.asked)) {
        // An older/incomplete response cannot establish which collectors were asked.
        incomplete.add(id);
    }
    const asked = new Set(collected.asked || []);
    for (const source of asked) {
        const data = collected.sources[source];
        if (!data || data.notRunning || data.timeout || data.error) {
            incomplete.add(source);
        }
    }
    for (const [source, data] of Object.entries(collected.sources)) {
        if (data.notRunning || data.timeout || data.error) {
            incomplete.add(source);
        }
        for (const usage of data.usages) {
            const pattern = usage.pattern ? patternToRegExp(usage.id) : null;
            if (usage.pattern && !pattern) {
                incomplete.add(source);
            }
            if (usage.id === id || pattern?.test(id)) {
                references.add([source, ...usage.where, usage.objectId || ''].filter(Boolean).join(' › '));
            }
        }
    }
    if (!objects[id] || Object.keys(objects).length > 100_000) {
        incomplete.add(id);
    } else {
        const common = objects[id].common as ioBroker.StateCommon;
        // A voice assistant or history/custom configuration belongs to this alias itself.
        // The global usage service may not expose all of these directly.
        if (common.smartName || Object.values(common.custom || {}).some(Boolean)) {
            references.add(id);
        }
        for (const [objectId, object] of Object.entries(objects)) {
            if (objectId === id || !object) {
                continue;
            }
            if (objectId.startsWith(`${id}.`)) {
                references.add(objectId);
            }
            if (
                object.type === 'instance' &&
                REFERENCE_ADAPTERS.has(objectId.split('.')[2]) &&
                !asked.has(objectId.replace(/^system\.adapter\./, ''))
            ) {
                incomplete.add(objectId);
            }
            // Conservative: even a script comment or config field containing the ID keeps the alias. Never return
            // the configuration values themselves, which can include secrets.
            if (JSON.stringify([object.common, object.native]).includes(id)) {
                references.add(objectId);
            }
        }
    }
    return { references: [...references].sort(), incomplete: [...incomplete].sort() };
}

/** A single-object Admin import/export map, not the target state or a full system backup. */
export function aliasBackup(alias: ioBroker.StateObject): string {
    return JSON.stringify({ [alias._id]: alias }, null, 2);
}

/** Delete only after the user downloaded the snapshot and approved the reviewed absence of known references. */
export async function deleteAlias(
    socket: AdminConnection,
    before: ioBroker.StateObject,
    reviewed: AliasDeletionReview,
    lang: ioBroker.Languages,
    t: Translate,
): Promise<void> {
    const current = await reviewAliasDeletion(socket, before, lang);
    if (JSON.stringify(current) !== JSON.stringify(reviewed)) {
        throw new Error(t('Alias references have changed. Close this dialog and check again.'));
    }
    if (current.references.length || current.incomplete.length) {
        throw new Error(t('Cannot safely delete this alias.'));
    }
    await ensureBroken(socket, before, t);
    await ensureUnchanged(socket, before, t);
    // delObject (not delObjects) deletes just the alias's own object, never its target or descendants.
    await socket.delObject(before._id);
}
