/**
 * Changing the route of admin without loading the page again (#3819).
 *
 * The route is in the hash of the address (`#tab-objects/select/<id>`). Setting `location.hash` - or following a link
 * `#tab-...` - is a navigation, even if the page stays the same. Safari 27 runs a page that comes over plain HTTP from
 * a LAN address (e.g. `http://192.168.1.10:8081`) in a separate "EnhancedSecurity" process, and every navigation of
 * such a page loads the whole page again. `history.pushState` is no navigation, and going back or forward between its
 * entries is none either. It sends no `hashchange`, so that is sent here, as a task, like the browser sends it after
 * setting `location.hash`. `Router.doNavigate` of gui-components does the same with `Router.setHash`.
 */

/** What of `window` is needed to change the hash, so that it can be tested without a browser */
export interface HashWindow {
    location: { href: string; hash: string };
    history: { state: unknown; pushState(data: unknown, unused: string, url?: string | null): void };
    dispatchEvent(event: Event): boolean;
}

function hashChangeEvent(oldURL: string, newURL: string): Event {
    if (typeof HashChangeEvent === 'function') {
        return new HashChangeEvent('hashchange', { oldURL, newURL });
    }
    return Object.assign(new Event('hashchange'), { oldURL, newURL });
}

/**
 * Shows another route in the address without a navigation
 *
 * @param hash the new hash, with or without "#", e.g. `#tab-objects/select/hue.0`
 * @param win the window, `window` if not given
 */
export function setLocationHash(hash: string, win: HashWindow = window): void {
    const target = `#${hash.replace(/^#/, '')}`;
    // an empty hash is "" in `location.hash`
    if ((win.location.hash || '#') === target) {
        return;
    }
    const oldURL = win.location.href;
    // compared as addresses: "#Büro" and "#B%C3%BCro" are the same
    const newURL = new URL(target, oldURL).href;
    if (newURL === oldURL) {
        return;
    }
    try {
        win.history.pushState(win.history.state, '', newURL);
    } catch (e) {
        // a sandboxed frame may not change the history
        console.warn(`Cannot change the address without a navigation: ${e as Error}`);
        win.location.hash = target;
        return;
    }
    setTimeout(() => win.dispatchEvent(hashChangeEvent(oldURL, newURL)), 0);
}

/**
 * The hash a link goes to, if it leads to this page with another hash only - else null
 *
 * @param linkHref the whole address of the link (`anchor.href`)
 * @param pageHref the address of the page
 */
export function hashOfPageLink(linkHref: string, pageHref: string): string | null {
    let link: URL;
    let page: URL;
    try {
        link = new URL(linkHref, pageHref);
        page = new URL(pageHref);
    } catch {
        return null;
    }
    if (
        !link.hash ||
        link.hash === page.hash ||
        link.origin !== page.origin ||
        link.pathname !== page.pathname ||
        link.search !== page.search
    ) {
        return null;
    }
    return link.hash;
}

/** The routes of admin: a tab (`#tab-objects/...`, also the tab of an adapter) or the easy mode */
const ROUTE = /^#(tab-[^/]*|easy)(\/|$)/;

/**
 * Whether the hash is a route of admin, not a place on the page, e.g. `#installation` in a readme
 *
 * @param hash the hash with its "#"
 */
export function isRoute(hash: string): boolean {
    return ROUTE.test(hash);
}

/**
 * A click on a link to another route of admin, e.g. `<a href="#tab-adapters">`, changes the route without a
 * navigation. Links that open a new window, download something or are clicked with a modifier key stay with the
 * browser, and so do a click that was handled already and a link to a place on the page.
 *
 * @param event the click anywhere on the page
 */
export function onRouteLinkClick(event: MouseEvent): void {
    if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
    ) {
        return;
    }
    const anchor = (event.target as Element | null)?.closest?.('a[href]');
    if (
        !(anchor instanceof HTMLAnchorElement) ||
        (anchor.target && anchor.target !== '_self') ||
        anchor.hasAttribute('download')
    ) {
        return;
    }
    const hash = hashOfPageLink(anchor.href, window.location.href);
    if (hash && isRoute(hash)) {
        event.preventDefault();
        setLocationHash(hash);
    }
}
