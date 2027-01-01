/**
 * The text of an adapter diagnostic for an issue in the repository of the adapter (#3896): in English, with the IDs
 * and the versions that the developer asks for first.
 */
import type { AdminConnection } from '@iobroker/gui-components';
import dictionary from '../../i18n/en.json';
import { checkTitle, findingItem, type Item, type Translate } from './messages';

/** How many IDs the text names */
const MAX_IDS = 50;

/** The versions in the text, each only if it is known */
export interface IssueVersions {
    adapter?: string;
    controller?: string;
    node?: string;
    platform?: string;
    admin?: string;
}

/** What the dialog shows */
export interface IssueInfo {
    text: string;
    /** The issues of the adapter on GitHub, if its repository is known */
    issues?: string;
}

/**
 * The text of the issue in Markdown
 *
 * @param item the finding, its message may be in any language
 * @param versions the versions that are known
 */
export function buildIssueText(item: Item, versions: IssueVersions): string {
    const t: Translate = (key, ...args) =>
        args.reduce((text, arg) => text.replace('%s', () => arg), (dictionary as Record<string, string>)[key] || key);
    // no names: the message of a diagnostic is about an instance
    const { message } = findingItem(item, {}, t);
    const ids = item.ids || [];
    const lines = [`### ${t(checkTitle(item.check))}`, '', message];
    if (ids.length) {
        lines.push('', '```', ...ids.slice(0, MAX_IDS));
        if (ids.length > MAX_IDS) {
            lines.push(`... and ${ids.length - MAX_IDS} more`);
        }
        lines.push('```');
    }
    lines.push('');
    const list: [string, string | undefined][] = [
        [`Adapter ${item.subject.split('.')[0]}`, versions.adapter],
        ['js-controller', versions.controller],
        ['Node.js', versions.node],
        ['Platform', versions.platform],
        ['admin', versions.admin],
    ];
    for (const [name, version] of list) {
        if (version) {
            lines.push(`- ${name}: ${version}`);
        }
    }
    lines.push('', 'Found by the system health check of ioBroker.admin.');
    return lines.join('\n');
}

/** The issues of the repository that an adapter names as its readme, e.g. `https://github.com/ioBroker/ioBroker.hue/issues` */
export function issuesUrl(readme: unknown): string | undefined {
    const match =
        typeof readme === 'string' &&
        /^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/([\w.-]+)\/([\w.-]+)\//.exec(readme);
    return match ? `https://github.com/${match[1]}/${match[2]}/issues` : undefined;
}

/**
 * Read the versions and make the text. What cannot be read is left out
 *
 * @param socket connection to the backend
 * @param item the adapter diagnostic, its subject is the instance
 */
export async function readIssueInfo(socket: AdminConnection, item: Item): Promise<IssueInfo> {
    const read = (id: string): Promise<ioBroker.Object | null | undefined> =>
        Promise.resolve(socket.getObject(id)).catch((): null => null);
    const [instance, admin] = await Promise.all([
        read(`system.adapter.${item.subject}`),
        socket
            .getCurrentInstance()
            .then(id => read(`system.adapter.${id}`))
            .catch((): null => null),
    ]);
    const common = instance?.common as ioBroker.InstanceCommon | undefined;
    const host = common?.host ? await read(`system.host.${common.host}`) : null;
    const native = host?.native as
        { process?: { versions?: { node?: string } }; os?: { platform?: string } } | undefined;
    return {
        text: buildIssueText(item, {
            adapter: common?.version,
            controller: (host?.common as ioBroker.HostCommon | undefined)?.installedVersion,
            node: native?.process?.versions?.node,
            platform: native?.os?.platform,
            admin: (admin?.common as ioBroker.InstanceCommon | undefined)?.version,
        }),
        issues: issuesUrl(common?.readme),
    };
}
