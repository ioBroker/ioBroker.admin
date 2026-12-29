/**
 * Admin was opened at the address of one host of a redundant pair, and the other one is the master now. Then js-controller
 * answers here instead of admin, and says in its headers where admin is
 */

/** js-controller sets it in every answer at the port of admin */
const URL_HEADER = 'x-iobroker-redundancy-url';

/**
 * Ask who answers at the address of admin
 *
 * @param address address of this page
 * @param get replaces `fetch` in tests
 * @returns where admin is now, with the opened tab. Null if there is no other host with admin
 */
export async function findMovedAdmin(
    address: string,
    get: (url: string, options: RequestInit) => Promise<Pick<Response, 'headers'>> = fetch,
): Promise<string | null> {
    const { origin, pathname, hash } = new URL(address);
    try {
        const { headers } = await get(`${origin}${pathname}`, { cache: 'no-store', redirect: 'manual' });
        const url = new URL(headers.get(URL_HEADER) ?? '');
        if (!['http:', 'https:'].includes(url.protocol)) {
            return null;
        }
        url.hash = hash;
        return url.href;
    } catch {
        // nobody answers, or someone who does not know it
        return null;
    }
}
