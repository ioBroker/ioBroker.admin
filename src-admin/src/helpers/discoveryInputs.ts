import type { DiscoveryInstanceComment, DiscoveryInstanceCommentInput } from '../dialogs/GenerateInputsModal';

/** A value of the inputs dialog */
export type InputValue = string | number | boolean;

/**
 * The lines that say what a proposal covers. Most modules of the discovery adapter deliver a list, some a bare text.
 *
 * @param comment comment of the proposal
 */
export function commentLines(comment: DiscoveryInstanceComment | undefined): string[] {
    const add = comment?.add;
    if (Array.isArray(add)) {
        return add.map(line => String(line));
    }
    return typeof add === 'string' || typeof add === 'number' ? [String(add)] : [];
}

/**
 * The value an input shows before the user enters something.
 *
 * A password starts empty: its field shows only dots, so nobody could see what was proposed.
 *
 * @param input input of the proposal
 * @returns undefined for an input that only shows something, like a link
 */
export function initialInputValue(input: DiscoveryInstanceCommentInput): InputValue | undefined {
    switch (input.type) {
        case 'link':
        case 'comment':
        case 'name':
        case 'title':
            return undefined;
        case 'checkbox':
            return input.def === true || input.def === 'true';
        case 'password':
            return '';
        default:
            return input.def ?? '';
    }
}

/**
 * Copies the values of the inputs dialog into the native part of an instance. Nested values like
 * `native.devices.0.pin` must not replace the whole `devices` array, so objects are merged and not replaced.
 *
 * @param target native part of the instance
 * @param source values of the inputs dialog
 */
export function mergeInputs(target: Record<string, any>, source: Record<string, any>): void {
    for (const key of Object.keys(source)) {
        // the names of the inputs come from the proposal and must not reach the prototype of all objects
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
            continue;
        }
        const value = source[key];
        if (value && typeof value === 'object' && target[key] && typeof target[key] === 'object') {
            mergeInputs(target[key], value);
        } else {
            target[key] = value;
        }
    }
}

/**
 * Encrypts the values of the inputs dialog that the adapter keeps encrypted. js-controller decrypts every attribute of
 * `encryptedNative` when the instance starts, so a plain text would reach the adapter as garbage.
 *
 * An entry like `devices.pin` means the `pin` of every row of `devices`, the input names one row: `devices.0.pin`.
 *
 * A row that says `pinNotEncrypted: true` beside its `pin` is left alone: the adapter (mydlink) takes this one as
 * plain text and encrypts it itself.
 *
 * @param inputs values of the inputs dialog, not changed
 * @param native native part of the instance, as proposed
 * @param encryptedNative attributes that the adapter keeps encrypted
 * @param encrypt encrypts one value with the secret of the system
 * @returns copy of the inputs, ready for {@link mergeInputs}
 */
export async function encryptInputs(
    inputs: Record<string, any>,
    native: Record<string, any> | undefined,
    encryptedNative: string[] | undefined,
    encrypt: (text: string) => Promise<string>,
): Promise<Record<string, any>> {
    async function walk(
        source: Record<string, any>,
        target: Record<string, any> | undefined,
        path: string[],
    ): Promise<Record<string, any>> {
        const result: Record<string, any> = {};
        for (const [key, value] of Object.entries(source)) {
            // the index of a row is not a part of the entry in `encryptedNative`
            const attrPath = /^\d+$/.test(key) ? path : [...path, key];
            if (value && typeof value === 'object') {
                result[key] = await walk(value, target?.[key], attrPath);
            } else if (
                typeof value === 'string' &&
                value &&
                encryptedNative?.includes(attrPath.join('.')) &&
                target?.[`${key}NotEncrypted`] !== true
            ) {
                result[key] = await encrypt(value);
            } else {
                result[key] = value;
            }
        }
        return result;
    }

    return walk(inputs, native, []);
}
