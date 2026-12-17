/**
 * Links with the placeholders of `common.localLinks`, as adapters give them in their usages and findings
 */
import type { AdminConnection } from '@iobroker/gui-components';

import { replaceLink } from './utils';

/**
 * A link with the placeholders of `common.localLinks` (`%web_protocol%://%ip%:%web_port%/...`), resolved for the
 * instance that gave it, as the intro page does it. A route inside admin (`#...`) and a link without placeholders
 * stay as they are.
 *
 * @param socket the admin connection
 * @param source the instance that gave the link, e.g. `vis-2.0`
 * @param link the link
 * @returns the URL, or `null` if it cannot be resolved
 */
export async function resolveLink(socket: AdminConnection, source: string, link: string): Promise<string | null> {
    // a placeholder is a word like `%ip%`, not an encoded byte like `%C3%`
    if (link.startsWith('#') || !/%(?![0-9a-f]{2}%)[a-z_]+%/i.test(link)) {
        return link;
    }
    if (!/^[\w-]+\.\d+$/.test(source)) {
        return null;
    }
    const [adapter, instance] = [source.replace(/\.\d+$/, ''), parseInt(source.split('.').pop() || '0', 10)];
    const [instances, hosts, adminInstance] = await Promise.all([
        socket.getObjectViewSystem('instance', 'system.adapter.', 'system.adapter.\u9999'),
        socket.getObjectViewSystem('host', 'system.host.', 'system.host.\u9999'),
        socket.getCurrentInstance(),
    ]);
    // the address of admin in the browser, as the intro page has it: `%ip%` of the host of admin becomes this
    const hostname = window.location.hostname;
    const url = replaceLink(link, adapter, instance, { instances, hosts, hostname, adminInstance })[0]?.url;
    if (!url || url.startsWith('%')) {
        return null;
    }
    // a host or port that could not be resolved, e.g. of a web instance that does not exist
    const host = /^[a-z][\w+.-]*:\/\/([^/?#]*)/i.exec(url)?.[1];
    return host === undefined || (host && !host.startsWith(':') && !host.includes('%')) ? url : null;
}
