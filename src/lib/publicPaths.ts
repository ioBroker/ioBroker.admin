import { normalize } from 'node:path';

/** File or folder in the folder of the GUI */
export interface WwwEntry {
    name: string;
    isDir: boolean;
}

/**
 * Whether the address of a request can only be meant one way.
 *
 * A browser never sends the fragment (`#...`), and it always sends the path only. An address with one of them is read
 * differently by the router than by code that looks at `req.url`, so a check on the one would not hold for the other.
 *
 * @param url `req.url`
 */
export function isPlainUrl(url: string): boolean {
    return url.startsWith('/') && !url.includes('#');
}

/**
 * Whether a path is answered without a login: the GUI itself, which shows the login page, and the OAuth2 callbacks.
 *
 * Only whole paths and folders, never the end of a name: the files of all adapters are served by the same server.
 *
 * @param path path of the request as the router sees it, without the query
 * @param wwwEntries content of the folder of the GUI
 */
export function isPublicPath(path: string, wwwEntries: WwwEntry[]): boolean {
    return (
        path === '/' ||
        path.startsWith('/login/') ||
        // An OAuth redirect target is reached by a cross-site top-level navigation
        // from the authorization server. The session cookie is `SameSite=Strict`, so
        // the browser never sends it here and even a logged-in user would be bounced
        // to the login page. The route only forwards the query to the addressed
        // instance; deciding whether the callback belongs to a login it started is
        // the adapter's job, which is what the OAuth `state` parameter is for.
        path.startsWith('/oauth2_callbacks/') ||
        wwwEntries.some(entry => (entry.isDir ? path.startsWith(`/${entry.name}/`) : path === `/${entry.name}`))
    );
}

/**
 * Decoded path and query of an address.
 *
 * The query is cut off first: an encoded `?` belongs to the name of the file, and a `/../` in the query is no path.
 *
 * @param url `req.url`
 */
export function splitUrl(url: string): { path: string; query: string } {
    const pos = url.indexOf('?');
    let path = pos === -1 ? url : url.substring(0, pos);
    try {
        path = decodeURIComponent(path);
    } catch {
        // leave the path as it is
    }
    return { path, query: pos === -1 ? '' : url.substring(pos + 1) };
}

/**
 * Whether a file lies in a folder. Both may still hold `..`.
 *
 * @param folder absolute path of the folder
 * @param file absolute path of the file
 */
export function isInFolder(folder: string, file: string): boolean {
    const base = normalize(folder).replace(/\\/g, '/').replace(/\/+$/, '');
    return normalize(file).replace(/\\/g, '/').startsWith(`${base}/`);
}
