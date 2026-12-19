/**
 * Push a message to a GUI client with `sendToUI` of the adapter.
 *
 * The js-controller throws at once - not in the returned promise - if the client is no longer registered, e.g. the
 * tab was closed in the meantime. The throw and a rejection both go to `onError`, so a closed tab cannot stop the
 * adapter.
 *
 * @param adapter the adapter
 * @param options the client and the data
 * @param onError called if the message cannot be delivered
 */
export function pushToUI(
    adapter: Pick<ioBroker.Adapter, 'sendToUI'>,
    options: Parameters<ioBroker.Adapter['sendToUI']>[0],
    onError: (error: unknown) => void,
): void {
    try {
        adapter.sendToUI(options).catch(onError);
    } catch (error) {
        onError(error);
    }
}
