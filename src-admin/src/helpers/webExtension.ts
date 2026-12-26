/**
 * Whether an instance that is set to run inside a web instance (`common.webExtension` and `native.webInstance`) runs
 * only there, without a process of its own: then its `alive` stays false while it runs. An adapter that has a process
 * of its own besides, e.g. for a connection to a cloud, reports `info.extension = false`: its `alive` counts as for any
 * other instance, so a crash shows red and not green (#3838).
 *
 * @param obj the object `system.adapter.<adapter>.<instance>`
 * @param extension the state `<adapter>.<instance>.info.extension`, if the adapter has it
 */
export function runsOnlyAsWebExtension(
    obj: ioBroker.InstanceObject | null | undefined,
    extension: ioBroker.State | null | undefined,
): boolean {
    return !!obj?.common?.webExtension && !!obj.native?.webInstance && extension?.val !== false;
}
