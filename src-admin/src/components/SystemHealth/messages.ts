import type { Fix, Finding, Issue, Lens, Severity } from './types';
import { setLocationHash } from '../../helpers/locationHash';
import { christmasNow } from '../Christmas/useChristmas';

export type Translate = (key: string, ...args: string[]) => string;

/** A finding of the report or of the deep check, as the health page shows it */
export interface Item {
    id: string;
    lens: Lens;
    severity: Severity;
    check: string;
    /** What the finding is about, e.g. the instance */
    subject: string;
    /** The name of the subject, e.g. of the device, else the subject */
    name: string;
    /** A second value, e.g. the level of the battery or the hours since a sensor reported */
    value?: string;
    message: string;
    ids?: string[];
    link?: string;
    /** The instance that gave the link: its placeholders (`%web_port%`, ...) are resolved for it */
    source?: string;
    fix?: Fix;
    /** The finding is a system notification of the host, acknowledged in its dialog */
    notification?: boolean;
    /** The host of a problem of a host or an instance */
    host?: string;
    /** The heading of the findings of this kind, for the findings that adapters report about themselves */
    title?: string;
    /** The icon of the adapter that reported it, a path below admin */
    icon?: string;
    /** The icon of the device it is about, as the object browser shows it */
    objectIcon?: string;
}

/** A text of an adapter in the language, else in English, else in any */
export function textOf(value: ioBroker.StringOrTranslated | undefined, lang: string): string {
    if (!value || typeof value === 'string') {
        return value || '';
    }
    return (value as Record<string, string>)[lang] || value.en || Object.values(value)[0] || '';
}

/**
 * Whether a kind of finding is switched off: by itself, or for a finding that an adapter reports (`<adapter>:<kind>`)
 * with all findings of the adapter (`adapter:<adapter>`)
 */
export function isCheckOff(check: string, checksOff: string[]): boolean {
    if (checksOff.includes(check)) {
        return true;
    }
    const pos = check.indexOf(':');
    return pos > 0 && checksOff.includes(`adapter:${check.substring(0, pos)}`);
}

/**
 * Opens the link of a finding: a route inside admin, or the page of an adapter in a new window.
 * Anything else, e.g. a link whose placeholders could not be resolved, is not opened.
 *
 * @param link the route (`#...`) or the URL
 * @returns whether it was opened
 */
export function openLink(link: string): boolean {
    if (/^https?:\/\//.test(link)) {
        window.open(link, '_blank', 'noopener');
        return true;
    }
    if (link.startsWith('#')) {
        setLocationHash(link);
        return true;
    }
    return false;
}

/** Mio repairs an unsupported mode by taking the mode of the adapter */
export function modeFix(issue: Issue): Fix | undefined {
    return issue.kind === 'mode'
        ? { type: 'extend', id: `system.adapter.${issue.subject}`, patch: { common: { mode: issue.expected } } }
        : undefined;
}

export function issueMessage(issue: Issue, t: Translate): string {
    switch (issue.kind) {
        case 'offline':
            return t('Host %s is offline', issue.subject);
        case 'notification':
            return issue.subject;
        case 'mode':
            return t(
                '%s has an unsupported mode "%s". The adapter specifies "%s".',
                issue.subject,
                issue.actual,
                issue.expected,
            );
        case 'stopped':
            return t('%s is enabled, but not running', issue.subject);
        case 'controller':
            return t('%s lost its connection to the controller', issue.subject);
        case 'device':
            return t('%s lost its connection to the device or service', issue.subject);
    }
}

export function issueItem(issue: Issue, t: Translate): Item {
    return {
        id: issue.id,
        lens: 'running',
        severity: issue.severity,
        check: issue.kind,
        subject: issue.subject,
        name: issue.subject,
        message: issueMessage(issue, t),
        link: issue.tab === 'tab-hosts' ? '#tab-hosts' : `#tab-instances/instance/${issue.subject}`,
        fix: modeFix(issue),
        notification: issue.kind === 'notification',
        host: issue.host,
    };
}

/** How long something has waited, from minutes: in minutes up to two hours, then in hours up to two days */
export function sinceText(minutes: number, t: Translate): string {
    if (minutes < 120) {
        return t('%s minutes', String(minutes));
    }
    const hours = Math.floor(minutes / 60);
    return hours < 48 ? t('%s hours', String(hours)) : t('%s days', String(Math.floor(hours / 24)));
}

/** How long the oldest command has waited, from the value of `unconfirmed` or `unreachable`, e.g. `360|off` */
const waitedFor = (value: string, t: Translate): string => sinceText(parseInt(value, 10) || 0, t);

/** What waits for how long, short for a small card: e.g. "Switching off waits for 6 hours" */
export function commandWaits(value: string | undefined, t: Translate): string {
    if (!value) {
        return '';
    }
    const parts = value.split('|');
    // `unreachable`: minutes|action, `unconfirmed`: minutes|kind|action|from
    const action = parts.length > 2 ? parts[2] : parts[1];
    const since = waitedFor(value, t);
    if (action === 'on') {
        return t('On, open for %s', since);
    }
    return action === 'off' ? t('Off, open for %s', since) : t('Open for %s', since);
}

/**
 * A command that the device has not confirmed: the device reports otherwise (`part`), it reports nothing since
 * (`device`), or the adapter confirms no command at all (`adapter`, with the number of devices)
 */
function unconfirmedMessage(finding: Finding, name: string, t: Translate): string {
    const [, kind, actionOrCount, from] = (finding.value || '').split('|');
    const since = waitedFor(finding.value || '', t);
    if (kind === 'adapter') {
        return t(
            '%s has not confirmed its commands to %s devices for %s: it does not set ack, or does not reach the devices',
            finding.subject,
            actionOrCount,
            since,
        );
    }
    const text =
        kind === 'part'
            ? t(
                  '%s has not confirmed a command for %s, but reports otherwise: this part may not exist in its current mode',
                  name,
                  since,
              )
            : t(
                  '%s has not confirmed a command for %s and has reported nothing since, though it counts as reachable',
                  name,
                  since,
              );
    return from ? `${text} (${t('sent by %s', from)})` : text;
}

/** A size of a value, e.g. "312 KB" or "1.4 MB" */
export function sizeText(characters: number): string {
    return characters >= 1_000_000
        ? `${(characters / 1_000_000).toFixed(1)} MB`
        : `${Math.round(characters / 1000)} KB`;
}

/** States of the user that nothing uses, in one folder: the value is `count` or `count|instances that do not tell` */
function unusedMessage(finding: Finding, t: Translate): string {
    const [count, blind] = (finding.value || '').split('|');
    const text =
        count === '1'
            ? t('One data point in %s was not written for over a year, and nothing uses it', finding.subject)
            : t('%s data points in %s were not written for over a year, and nothing uses them', count, finding.subject);
    return blind ? `${text} (${t('%s does not tell what it uses: look there before deleting', blind)})` : text;
}

/** A password or key in a state: the value is `key` or `password`, and the instance that made the state */
function secretMessage(finding: Finding, t: Translate): string {
    const [kind, madeBy] = (finding.value || '').split('|');
    const text =
        kind === 'key'
            ? t(
                  '%s holds a private key in plain text: whoever may read data points sees it, and so does every backup',
                  finding.subject,
              )
            : t(
                  '%s looks like a password or token in plain text: whoever may read data points sees it, and so does every backup',
                  finding.subject,
              );
    return madeBy ? `${text} (${t('made by %s', madeBy)})` : text;
}

export function findingMessage(finding: Finding, names: Record<string, string>, t: Translate): string {
    const name = names[finding.subject] || finding.subject;
    const value = finding.value || '';
    switch (finding.check) {
        case 'aliasNoTarget':
            return t('Alias %s has no target', finding.subject);
        case 'aliasMissingTarget':
            return t('Alias %s points to an object that does not exist', finding.subject);
        case 'missingUsage':
            return t('%s (%s) uses objects that do not exist', name, value);
        case 'sceneMissingMember':
            return t('Scene %s contains objects that do not exist', name);
        case 'enumMissingMember':
            return t('"%s" lists objects that do not exist', name);
        case 'enumEmpty':
            return t('"%s" is empty', name);
        case 'orphanObjects':
            return value === '1'
                ? t('One object of the deleted instance %s is left', finding.subject)
                : t('%s objects of the deleted instance %s are left', value, finding.subject);
        case 'customMissingInstance':
            return value === '1'
                ? t('One object still has settings for the deleted instance %s', finding.subject)
                : t('%s objects still have settings for the deleted instance %s', value, finding.subject);
        case 'namespaceNoAdapter':
            return value === '1'
                ? t('One object in %s belongs to no installed adapter', finding.subject)
                : t('%s objects in %s belong to no installed adapter', value, finding.subject);
        case 'adapterNoInstance':
            return t('%s is installed on host %s, but has no instance there', finding.subject, value);
        case 'missingParents':
            return value === '1'
                ? t('One folder, channel or device above the objects of %s is missing', finding.subject)
                : t('%s folders, channels or devices above the objects of %s are missing', value, finding.subject);
        case 'stateWithChildren':
            return value === '1'
                ? t('One data point in %s has objects below it: a data point must not have children', finding.subject)
                : t(
                      '%s data points in %s have objects below them: a data point must not have children',
                      value,
                      finding.subject,
                  );
        case 'unusedState':
            return unusedMessage(finding, t);
        case 'bigValue':
            return t(
                '%s holds a value of %s: every change sends all of it to everyone who listens',
                finding.subject,
                sizeText(Number(value)),
            );
        case 'plainSecret':
            return secretMessage(finding, t);
        case 'instanceNoAdapter':
            return t('The adapter of instance %s is not installed', finding.subject);
        case 'instanceUnknownHost':
            return t('Instance %s should run on host "%s", which does not exist', finding.subject, value);
        case 'scriptUnknownEngine':
            return t('Script %s should run in %s, which does not exist', finding.subject, value);
        case 'debugLog':
            return t('%s logs at level "%s": this fills the log and the disk', finding.subject, value);
        case 'portConflict':
            return t('%s use the same port %s', finding.subject, value);
        case 'noAuth':
            return t('%s can be opened in the network without a password (port %s)', finding.subject, value);
        case 'nodeOld':
            return t('Node.js %s on %s no longer gets security updates', value, finding.subject);
        case 'invalidIds':
            return finding.subject === '1'
                ? t('One object has characters in its ID that are not allowed')
                : t('%s objects have characters in their ID that are not allowed', finding.subject);
        case 'lowBattery':
            return value
                ? t('The battery of %s is almost empty (%s)', name, value)
                : t('The battery of %s is almost empty', name);
        case 'unreachable':
            // with the oldest command that waits for the device
            return value
                ? t('%s cannot be reached: a command has been waiting for it for %s', name, waitedFor(value, t))
                : t('%s cannot be reached', name);
        case 'unconfirmed':
            return unconfirmedMessage(finding, name, t);
        case 'weakSignal':
            return t('%s has a weak radio signal (%s)', name, value);
        case 'silent': {
            // reported after 25 hours at the earliest, so the numbers are always plural
            const hours = parseInt(value, 10) || 0;
            return hours < 48
                ? t('%s has not reported for %s hours', name, String(hours))
                : t('%s has not reported for %s days', name, String(Math.floor(hours / 24)));
        }
        case 'certificateExpiring':
        case 'certificateExpired':
            return certificateMessage(finding, t);
        case 'noHttps':
            return t('%s asks for a password, but sends it without HTTPS (port %s)', finding.subject, value);
        case 'databaseOpen':
            return databaseMessage(finding, t);
        case 'defaultPassword':
            return t('The user admin still has the default password of ioBroker');
        case 'noBackup':
            return t('There is no backup of ioBroker');
        case 'oldBackup':
            return t('The last backup is %s days old', value);
        case 'failedBackup':
            return t('The last backup failed');
        default:
            // a check of a newer admin adapter
            return `${finding.check}: ${name}`;
    }
}

/** Which database of which host is open, and for the one of js-controller, what multihost needs */
function databaseMessage(finding: Finding, t: Translate): string {
    const host = finding.subject.replace(/^system\.host\./, '');
    const [kind, type, port] = (finding.value || '').split('|');
    if (type === 'redis') {
        return kind === 'states'
            ? t('%s uses a Redis database for the states without a password (port %s)', host, port)
            : t('%s uses a Redis database for the objects without a password (port %s)', host, port);
    }
    const text =
        kind === 'states'
            ? t(
                  'Everyone in the network can read and change the states of %s: their database has no password (port %s)',
                  host,
                  port,
              )
            : t(
                  'Everyone in the network can read and change the objects of %s: their database has no password (port %s)',
                  host,
                  port,
              );
    // with multihost the other hosts need the port
    return finding.severity === 'warning'
        ? `${text}. ${t('Multihost needs it: only the other hosts should reach the port (firewall).')}`
        : text;
}

/** When the certificate of the finding ends, which instances use it, and for the default one how it is renewed */
function certificateMessage(finding: Finding, t: Translate): string {
    // noon, so that no time zone moves the day
    const day = finding.value ? new Date(`${finding.value}T12:00:00`).toLocaleDateString() : '';
    const users = finding.ids?.join(', ');
    const ended = finding.check === 'certificateExpired';
    let text: string;
    if (users) {
        text = ended
            ? t('The certificate %s of %s ended on %s', finding.subject, users, day)
            : t('The certificate %s of %s ends on %s', finding.subject, users, day);
    } else {
        // a report from before a restart of admin has no IDs
        text = ended
            ? t('The certificate %s ended on %s', finding.subject, day)
            : t('The certificate %s ends on %s', finding.subject, day);
    }
    if (finding.subject === 'defaultPublic') {
        text += `. ${t('Renew it in the shell with "iobroker cert create" and restart the instances that use it.')}`;
    }
    return text;
}

export function findingItem(
    finding: Finding,
    names: Record<string, string>,
    t: Translate,
    lang = 'en',
    icons: Record<string, string> = {},
): Item {
    // only the adapter knows the texts of what it reports
    if (finding.instance && finding.message) {
        return {
            id: finding.id,
            lens: finding.lens,
            severity: finding.severity,
            check: finding.check,
            subject: finding.subject,
            name: names[finding.subject] || finding.subject,
            message: textOf(finding.message, lang),
            title: textOf(finding.title, lang) || finding.check,
            icon: finding.icon,
            link: finding.link,
            source: finding.instance,
        };
    }
    return {
        id: finding.id,
        lens: finding.lens,
        severity: finding.severity,
        check: finding.check,
        subject: finding.subject,
        name: names[finding.subject] || finding.subject,
        value: finding.value,
        message: findingMessage(finding, names, t),
        // the instances that use a certificate are named in the message
        ids: finding.check.startsWith('certificate') ? undefined : finding.ids,
        objectIcon: icons[finding.subject],
        link: finding.link,
        // a script or view that uses missing objects: the link comes from the instance that reported the usage
        source: finding.check === 'missingUsage' ? finding.value : undefined,
        fix: finding.fix,
    };
}

/** What Mio is going to do, in one sentence for the question to the user */
export function fixText(item: Item, t: Translate): string {
    const fix = item.fix;
    if (!fix) {
        return '';
    }
    switch (fix.type) {
        case 'extend': {
            const common = (fix.patch.common || {}) as Record<string, string | undefined>;
            const id = fix.id.replace(/^system\.adapter\./, '').replace(/^script\.js\./, '');
            if (common.mode) {
                return t('Set the mode of %s to "%s"', id, common.mode);
            }
            if (common.host) {
                return t('Move %s to host %s', id, common.host);
            }
            if (common.loglevel) {
                return t('Set the log level of %s to "%s"', id, common.loglevel);
            }
            if (common.engine) {
                return t('Run script %s in %s', id, common.engine.replace(/^system\.adapter\./, ''));
            }
            return t('Change %s', fix.id);
        }
        case 'enumMembers':
        case 'sceneMembers':
            return t('Remove the objects that do not exist from %s', fix.id);
        case 'customs':
            return fix.ids.length === 1
                ? t('Remove the settings of %s from one object', fix.instance)
                : t('Remove the settings of %s from %s objects', fix.instance, String(fix.ids.length));
        case 'delete': {
            if (item.check === 'enumEmpty') {
                return t('Delete %s', fix.ids[0]);
            }
            const count = item.ids?.length || fix.ids.length;
            return count === 1
                ? t('Delete one object of %s with its value', item.subject)
                : t('Delete %s objects of %s with their values', String(count), item.subject);
        }
        case 'uninstall':
            return t('Uninstall %s from host %s', fix.adapter, fix.host);
    }
}

/** Kurzer Hinweis von Mio zum wichtigsten Befund: ruhig, in der Ich-Form, ohne Katzenwitz */
export function quip(lens: Lens | null, t: Translate): string {
    switch (lens) {
        case 'running':
            return t('I see a host or instance that is not running.');
        case 'config':
            return t('I found a reference to an object that is missing.');
        case 'devices':
            return t('I do not get an answer from a device.');
        case 'security':
            return t('I see a security setting that is too open.');
        case 'recovery':
            return t('I do not see a recent usable backup.');
        case 'tidy':
            return t('I can clean up leftover objects if you allow it.');
        default: {
            const christmas = christmasNow();
            if (christmas.active) {
                return christmas.newYear
                    ? t('All is well. Happy New Year!')
                    : t('All is well. I am guarding the presents.');
            }
            return t('I see no problems.');
        }
    }
}

/** Kurzer Hinweis von Mio zu einer Befundart: nicht derselbe Satz wie der Befund selbst */
export function checkQuip(check: string, t: Translate): string {
    switch (check) {
        case 'offline':
            return t('I cannot reach this host.');
        case 'stopped':
            return t('I can start it again if you want.');
        case 'controller':
            return t('I lost the connection to the controller.');
        case 'device':
            return t('I get no answer from the device or service.');
        case 'mode':
            return t('I see a mode that this adapter does not support.');
        case 'debugLog':
            return t('I see a very detailed log. That fills the disk quickly.');
        case 'notification':
            return t('I see a system notification from the host.');
        case 'aliasNoTarget':
            return t('I see an alias without a target.');
        case 'aliasMissingTarget':
            return t('I see an alias that points to a missing object.');
        case 'missingUsage':
            return t('I see a script or view that uses a missing object.');
        case 'sceneMissingMember':
            return t('I see a scene that refers to a missing object.');
        case 'instanceNoAdapter':
            return t('I see an instance whose adapter is not installed.');
        case 'instanceUnknownHost':
            return t('I see an instance on a host that does not exist.');
        case 'scriptUnknownEngine':
            return t('I see a script that needs an adapter that is not installed.');
        case 'portConflict':
            return t('I see two instances on the same port.');
        case 'invalidIds':
            return t('I see an object ID with characters that cause problems.');
        case 'stateWithChildren':
            return t('I see a data point with objects below it.');
        case 'unreachable':
            return t('I cannot reach this device.');
        case 'lowBattery':
            return t('I see a battery that is almost empty.');
        case 'silent':
            return t('I have not heard from this device for a long time.');
        case 'unconfirmed':
            return t('I have not seen a confirmation of the last command.');
        case 'weakSignal':
            return t('I see a weak radio signal.');
        case 'noAuth':
            return t('I see a server that asks for no password.');
        case 'nodeOld':
            return t('I see a Node.js version without security updates.');
        case 'certificateExpiring':
            return t('I see a certificate that expires soon.');
        case 'certificateExpired':
            return t('I see a certificate that has expired.');
        case 'noHttps':
            return t('I see a password that is sent without HTTPS.');
        case 'databaseOpen':
            return t('I see a database that is open in the network without a password.');
        case 'defaultPassword':
            return t('I see that admin still has the default password.');
        case 'noBackup':
            return t('I do not find a backup.');
        case 'oldBackup':
            return t('I see that the last backup is too old.');
        case 'failedBackup':
            return t('I see that the last backup failed.');
        case 'enumMissingMember':
            return t('I see a list with an object that does not exist.');
        case 'enumEmpty':
            return t('I see an empty list.');
        case 'orphanObjects':
            return t('I see objects of a deleted instance.');
        case 'customMissingInstance':
            return t('I see settings of an instance that no longer exists.');
        case 'namespaceNoAdapter':
            return t('I see objects of an adapter that is not installed.');
        case 'adapterNoInstance':
            return t('I see an adapter without an instance on this host.');
        case 'missingParents':
            return t('I see missing folders or channels above these objects.');
        case 'unusedState':
            return t('I have not seen this data point used for a long time.');
        case 'bigValue':
            return t('I see a stored value that is unusually large.');
        case 'plainSecret':
            return t('I see a password or key in plain text.');
        default:
            // what an adapter reports about itself: `<adapter>:<kind>`
            return check.includes(':') ? t('%s reported this. I am passing it on.', check.split(':')[0]) : '';
    }
}

/** Bewertung mit Mio als Sprecher, ohne Schnurren oder Fell */
export function mood(score: number, t: Translate): string {
    if (score >= 100) {
        return t('Mio sees: everything is fine');
    }
    if (score >= 90) {
        return t('Mio sees: almost everything is fine');
    }
    if (score >= 75) {
        return t('Mio sees: some things need attention');
    }
    if (score >= 50) {
        return t('Mio sees: several problems need attention');
    }
    return t('Mio sees: serious problems');
}

/**
 * Every kind of finding, by area, with its title: the heading of the findings of one kind, and the switch in the
 * settings. A host that is offline is always reported: without it, nothing else can be checked.
 */
export const CHECKS: { check: string; lens: Lens; title: string }[] = [
    { check: 'stopped', lens: 'running', title: 'Enabled instances that are not running' },
    { check: 'controller', lens: 'running', title: 'Instances without a connection to the controller' },
    { check: 'device', lens: 'running', title: 'Instances without a connection to their device or service' },
    { check: 'mode', lens: 'running', title: 'Instances with an unsupported mode' },
    { check: 'debugLog', lens: 'running', title: 'Instances that log at level debug' },
    { check: 'notification', lens: 'running', title: 'System notifications of the host' },
    { check: 'aliasNoTarget', lens: 'config', title: 'Aliases without a target' },
    { check: 'aliasMissingTarget', lens: 'config', title: 'Aliases that point to objects that do not exist' },
    { check: 'missingUsage', lens: 'config', title: 'Scripts and views that use objects that do not exist' },
    { check: 'sceneMissingMember', lens: 'config', title: 'Scenes with objects that do not exist' },
    { check: 'instanceNoAdapter', lens: 'config', title: 'Instances whose adapter is not installed' },
    { check: 'instanceUnknownHost', lens: 'config', title: 'Instances on a host that does not exist' },
    { check: 'scriptUnknownEngine', lens: 'config', title: 'Scripts in a javascript instance that does not exist' },
    { check: 'portConflict', lens: 'config', title: 'Servers on the same port' },
    { check: 'invalidIds', lens: 'config', title: 'IDs with characters that are not allowed' },
    { check: 'stateWithChildren', lens: 'config', title: 'Data points with objects below them' },
    { check: 'unreachable', lens: 'devices', title: 'Devices that cannot be reached' },
    { check: 'lowBattery', lens: 'devices', title: 'Almost empty batteries' },
    { check: 'silent', lens: 'devices', title: 'Sensors that have not reported for more than a day' },
    { check: 'unconfirmed', lens: 'devices', title: 'Commands that the device has not confirmed' },
    { check: 'weakSignal', lens: 'devices', title: 'Devices with a weak radio signal' },
    { check: 'noAuth', lens: 'security', title: 'Access in the network without a password' },
    { check: 'nodeOld', lens: 'security', title: 'Node.js without security updates' },
    { check: 'certificateExpiring', lens: 'security', title: 'Certificates that end soon' },
    { check: 'certificateExpired', lens: 'security', title: 'Certificates that have ended' },
    { check: 'noHttps', lens: 'security', title: 'Logins without HTTPS' },
    { check: 'databaseOpen', lens: 'security', title: 'Databases open in the network' },
    { check: 'defaultPassword', lens: 'security', title: 'The default password of the user admin' },
    { check: 'plainSecret', lens: 'security', title: 'Passwords and keys in plain text in data points' },
    { check: 'noBackup', lens: 'recovery', title: 'No backup' },
    { check: 'oldBackup', lens: 'recovery', title: 'Old backup' },
    { check: 'failedBackup', lens: 'recovery', title: 'Failed backup' },
    { check: 'enumMissingMember', lens: 'tidy', title: 'Enums with objects that do not exist' },
    { check: 'enumEmpty', lens: 'tidy', title: 'Empty rooms and functions' },
    { check: 'orphanObjects', lens: 'tidy', title: 'Objects of deleted instances' },
    { check: 'customMissingInstance', lens: 'tidy', title: 'Settings of deleted instances in objects' },
    { check: 'namespaceNoAdapter', lens: 'tidy', title: 'Objects of adapters that are not installed' },
    { check: 'adapterNoInstance', lens: 'tidy', title: 'Adapters without an instance' },
    { check: 'missingParents', lens: 'tidy', title: 'Missing folders and channels above objects' },
    { check: 'unusedState', lens: 'tidy', title: 'Own data points that nothing uses' },
    { check: 'bigValue', lens: 'tidy', title: 'Data points with very big values' },
];

export const checkTitle = (check: string): string => CHECKS.find(item => item.check === check)?.title || check;

export const LENS_TITLES: Record<Lens, string> = {
    running: 'Operation',
    config: 'Configuration',
    devices: 'Devices',
    security: 'Security',
    recovery: 'Backup',
    tidy: 'Tidiness',
};
