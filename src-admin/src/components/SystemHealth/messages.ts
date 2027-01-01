import type { Fix, Finding, Issue, Lens, Severity, UsageLocation, UsageReason } from './types';
import { setLocationHash } from '../../helpers/locationHash';
import { christmasNow } from '../Christmas/useChristmas';
import { periodText } from './batteries';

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
    usageLocations?: UsageLocation[];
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
    /** The icon of the device or category it is about, as the object browser shows it */
    objectIcon?: string;
    /** About the objects that an adapter maintains: shown apart, not counted in the score */
    diagnostic?: boolean;
    /** For the states without an object: when each ID was written last, and why some are kept */
    written?: Record<string, number>;
    usedBy?: Record<string, UsageReason>;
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

/** The kinds of findings whose IDs are existing objects. The others list objects that are missing, or are not known */
const CHECKS_WITH_OBJECTS = [
    'customMissingInstance',
    'invalidIds',
    'namespaceNoAdapter',
    'orphanObjects',
    'stateWithChildren',
    'unconfirmed',
    'unreachable',
    'unusedState',
];

/** Whether the IDs of a kind of finding can be opened in the object browser */
export function hasExistingObjects(check: string): boolean {
    return CHECKS_WITH_OBJECTS.includes(check);
}

/** The route to an object in the object browser, as `objectLink` of the deep check makes it */
export function objectRoute(id: string): string {
    return `#tab-objects/select/${encodeURIComponent(id)}`;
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

/** The period from the value of `batterySoon`: level|from|to */
export function batteryPeriod(value: string | undefined, t: Translate): string {
    const [, from, to] = (value || '').split('|').map(Number);
    return from && to ? periodText(from, to, t) : '';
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
                  '%s has not confirmed a command for %s, but has reported other values since: the adapter does not set ack for this state, or the state is not available in the current mode of the device',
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

/** Old values of `iobroker update` at the wrong place (js-controller#3566), as `UPDATE_STATE` of the deep check */
export const UPDATE_STATE = /^system\.adapter\.admin\.\d+\.info\.(updatesNumber|updatesList)$/;

/**
 * States without an object: the value is `count|deleted|from`, `deleted` when their instance is deleted. For another
 * one, it tells also why Mio does not offer to delete some of them: `count||from|recent,root,system,used`. Those that
 * the adapter itself writes are a finding of their own (`diagnostic`): there is nothing to delete
 */
function stateNoObjectMessage(finding: Finding, t: Translate): string {
    const [count, deleted, from, reasons = ''] = (finding.value || '').split('|');
    if (deleted) {
        return count === '1'
            ? t('One state of the deleted instance %s has no object', finding.subject)
            : t('%s states of the deleted instance %s have no object', count, finding.subject);
    }
    const text =
        count === '1'
            ? t('One state in %s has no object', finding.subject)
            : t('%s states in %s have no object', count, finding.subject);
    // a report restored after a restart has no IDs
    const ids = finding.ids || [];
    const updates = ids.filter(id => UPDATE_STATE.test(id));
    const updateHint = updates.length
        ? t(
              'Old values of "iobroker update" (%s): fixed in js-controller, no issue is needed. They can be deleted when nobody has written them for 30 days',
              updates.join(', '),
          )
        : '';
    if (finding.diagnostic) {
        return [
            text,
            ids.length > updates.length
                ? t('The adapter itself writes values here without creating an object for them')
                : '',
            updateHint,
        ]
            .filter(Boolean)
            .join('. ');
    }
    // a host runs no scripts or views
    const writer = from?.startsWith('system.host.')
        ? t('last written by %s', from)
        : t('last written by %s: probably a script or view still uses it', from);
    // written lately by someone else than the instance itself or one of its plugins (`esphome.0.plugins.docker`): it
    // would come back
    const by =
        reasons.includes('recent') && from && from !== finding.subject && !from.startsWith(`${finding.subject}.`)
            ? ` (${writer})`
            : '';
    // the exceptions of the user are taken out of both
    const all = ids.length;
    const kept = all - (finding.fix?.type === 'deleteStates' ? finding.fix.ids.length : 0);
    if (!reasons || kept <= 0) {
        return [`${text}${by}`, updateHint].filter(Boolean).join('. ');
    }
    const why = [
        reasons.includes('recent') ? t('written in the last 30 days (would come back)') : '',
        reasons.includes('root') ? t('the value of the instance itself, of unknown origin') : '',
        reasons.includes('system') ? t('belongs to the system') : '',
        reasons.includes('used') ? t('named in a script or a setting') : '',
    ]
        .filter(Boolean)
        .join(', ');
    return [
        `${text}${by}`,
        kept === all
            ? t('Not offered for deletion: %s', why)
            : t('%s of them not offered for deletion: %s', String(kept), why),
        reasons.includes('used')
            ? t(
                  'Check the place where a state is named, and remove the reference if the state is not needed there any more: after the next check it can be offered for deletion',
              )
            : '',
        updateHint,
    ]
        .filter(Boolean)
        .join('. ');
}

/**
 * Why an old state without an object is kept, for the list of its IDs: where it or its folder is named, e.g.
 * "kept: its folder hm-rpc.0.ABC.2 is named in script.js.Heating"
 *
 * @param reason what the deep check found
 * @param id the state
 * @param t translate
 */
export function usedByText(reason: UsageReason, id: string, t: Translate): string {
    const object = reason.objectId?.startsWith('system.adapter.')
        ? t('the settings of %s', reason.objectId.slice('system.adapter.'.length))
        : reason.objectId || t('a script or a setting');
    const place =
        [reason.source && reason.source !== 'system' ? reason.source : '', ...(reason.where || [])]
            .filter(Boolean)
            .join(' › ') || object;
    const folder = reason.id && reason.id !== id ? reason.id : '';
    switch (reason.kind) {
        case 'usage':
            if (folder && /[*/]/.test(folder)) {
                return t('kept: matches %s, used in %s', folder, place);
            }
            return folder ? t('kept: its folder %s is used in %s', folder, place) : t('kept: used in %s', place);
        case 'mention':
            return folder ? t('kept: its folder %s is named in %s', folder, object) : t('kept: named in %s', object);
        default:
            return t('kept: named in a script or a setting');
    }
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
        case 'wrongUsageType':
            return t('%s uses objects of the wrong type', name);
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
            if (value === 'legacy') {
                return t(
                    'The object "%s" was left behind by an old version of an adapter. Nothing uses it any more.',
                    finding.subject,
                );
            }
            return value === '1'
                ? t('One object begins with "%s", but no adapter of this name is installed', finding.subject)
                : t('%s objects begin with "%s", but no adapter of this name is installed', value, finding.subject);
        case 'obsoleteTab':
            return value === 'link'
                ? t(
                      'The installed version of the adapter no longer defines the menu entry of %s. Check whether it still opens.',
                      finding.subject,
                  )
                : t(
                      'The menu entry of %s opens an error page: the installed version of the adapter no longer has this page.',
                      finding.subject,
                  );
        case 'adapterNoInstance':
            return t('%s is installed on host %s, but has no instance there', finding.subject, value);
        case 'missingParents':
            return value === '1'
                ? t('One folder, channel or device above the objects of %s is missing', finding.subject)
                : t('%s folders, channels or devices above the objects of %s are missing', value, finding.subject);
        case 'stateNoObject':
            return stateNoObjectMessage(finding, t);
        case 'legacyInstanceState':
            return t(
                '%s: old value written by js-controller before 7.2.3 directly on the instance namespace instead of info.connection. It is not used and will not be written again. Deleting removes only this value, not the instance or its objects.',
                finding.subject,
            );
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
        case 'defaultHistoryMissing':
            return t(
                'The default history in the system settings is %s, which does not exist: charts that ask it stay empty',
                finding.subject,
            );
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
        case 'batterySoon':
            return t('The battery of %s will probably be almost empty soon: %s', name, batteryPeriod(value, t));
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
        usageLocations: finding.usageLocations,
        objectIcon: icons[finding.subject],
        link: finding.link,
        // a script or view that uses missing objects: the link comes from the instance that reported the usage
        source: finding.check === 'missingUsage' || finding.check === 'wrongUsageType' ? finding.value : undefined,
        fix: finding.fix,
        diagnostic: finding.diagnostic,
        written: finding.written,
        usedBy: finding.usedBy,
    };
}

/** Exact locations grouped in the same order as the affected IDs, including IDs without locations. */
export function usageLocationsById(item: Item): { id: string; locations: UsageLocation[] }[] {
    const byId = new Map<string, UsageLocation[]>();
    for (const location of item.usageLocations || []) {
        const locations = byId.get(location.id);
        if (locations) {
            locations.push(location);
        } else {
            byId.set(location.id, [location]);
        }
    }
    return (item.ids || []).map(id => ({ id, locations: byId.get(id) || [] }));
}

/** Avoid repeating the project and view and hide the internal VIS-2 template type, not a quoted widget name. */
export function usageLocationLabel(item: Item, location: UsageLocation): { label: string; fullPath: string } {
    const where = item.source?.startsWith('vis-2.')
        ? location.where.map((part, index) => (index >= 2 ? part.replace(/(\b[wg]\d+) \([^()]*\)$/i, '$1') : part))
        : location.where;
    const fullPath = where.join(' › ');
    const grouped = where.length > 2 && where.slice(0, 2).join(' › ') === item.subject;
    return {
        label: grouped ? where.slice(2).join(' › ') : fullPath,
        fullPath,
    };
}

/** IDs as an array for a script, e.g. `['hue.0.lamp', 'hue.0.lamp.on']` */
export function idsAsArray(ids: string[]): string {
    const quoted = ids.map(id => `'${JSON.stringify(id).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`);
    const line = `[${quoted.join(', ')}]`;
    return line.length <= 100 ? line : `[\n${quoted.map(id => `    ${id},\n`).join('')}]`;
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
            if (common.defaultHistory) {
                return t('Set the default history to %s', common.defaultHistory);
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
        case 'deleteStates':
            if (fix.legacy) {
                return t('Delete the old value of js-controller on %s', fix.ids.join(', '));
            }
            if (fix.before) {
                return fix.ids.length === 1
                    ? t('Delete one state without an object of %s that nobody wrote for 30 days', fix.instance)
                    : t(
                          'Delete %s states without an object of %s that nobody wrote for 30 days',
                          String(fix.ids.length),
                          fix.instance,
                      );
            }
            return fix.ids.length === 1
                ? t('Delete one state without an object of %s', fix.instance)
                : t('Delete %s states without an object of %s', String(fix.ids.length), fix.instance);
        case 'uninstall':
            return t('Uninstall %s from host %s', fix.adapter, fix.host);
        case 'removeTab':
            return t('Remove the menu entry of %s. The settings of the instance stay.', item.subject);
    }
}

/** What the user can do about a finding that Mio cannot repair (#3924), empty if there is nothing to add */
export function checkHint(item: Item, t: Translate): string {
    return item.check === 'namespaceNoAdapter' && !item.fix && item.value !== 'legacy'
        ? t(
              'Usually an adapter that was removed, or an old version of one, left this behind. If you do not need it any more, open it and delete it in the object list.',
          )
        : '';
}

/** What Mio says about the most important finding */
export function quip(lens: Lens | null, t: Translate): string {
    switch (lens) {
        case 'running':
            return t('Someone is taking a nap. That is actually my job.');
        case 'config':
            return t('Something points into the void. I chased it, there was nothing.');
        case 'devices':
            return t('A device does not answer. I already meowed.');
        case 'security':
            return t('The door is open. Not even I would leave it like that.');
        case 'recovery':
            return t('I have nine lives. Your ioBroker has only one.');
        case 'tidy':
            return t('Leftovers everywhere. I can tidy up if you let me.');
        default: {
            const christmas = christmasNow();
            if (christmas.active) {
                return christmas.newYear
                    ? t('All is well. Happy New Year!')
                    : t('All is well. I am guarding the presents.');
            }
            return t('All is well. I will lie down again.');
        }
    }
}

/** What Mio says about a kind of finding */
export function checkQuip(check: string, t: Translate): string {
    switch (check) {
        case 'offline':
            return t('Even with cat eyes I see nothing over there.');
        case 'stopped':
            return t('Fast asleep. Wake it up, or I will sit on its keyboard.');
        case 'controller':
            return t('The line to the controller is cut. I did not chew on it, promise.');
        case 'device':
            return t('No answer from the device. I meowed twice.');
        case 'mode':
            return t('It runs in a mode the adapter does not know. Like a cat that barks.');
        case 'debugLog':
            return t('Chatty as a bird. The log grows and grows.');
        case 'notification':
            return t('The host has something to say. Listen to it.');
        case 'aliasNoTarget':
            return t('An alias that points at nothing. Not even I chase that.');
        case 'aliasMissingTarget':
            return t('This alias chases a ghost.');
        case 'missingUsage':
            return t('Somebody talks to ghosts here.');
        case 'sceneMissingMember':
            return t('Some actors have left the scene.');
        case 'instanceNoAdapter':
            return t('A puzzle with a missing piece.');
        case 'instanceUnknownHost':
            return t('It wants to live in a house that does not exist.');
        case 'scriptUnknownEngine':
            return t('A script without an engine goes nowhere.');
        case 'defaultHistoryMissing':
            return t('Asking someone who moved out. I could wait at that door all day.');
        case 'portConflict':
            return t('Two want the same seat. Like me and the dog on the sofa.');
        case 'invalidIds':
            return t('Odd characters in the name. Even I do not walk on the keyboard like that.');
        case 'stateWithChildren':
            return t('A leaf that grows branches. Even my scratching post is built better.');
        case 'unreachable':
            return t('Out of reach, like the top shelf.');
        case 'lowBattery':
            return t('Hungry batteries. Feed them before they faint.');
        case 'batterySoon':
            return t('The bowl is getting empty. I notice such things early.');
        case 'silent':
            return t('Quiet as a mouse. Suspicious.');
        case 'unconfirmed':
            return t('It heard you, but does not nod. Fine for a cat, odd for a switch.');
        case 'weakSignal':
            return t('It whispers from far away. Even my ears hardly catch it.');
        case 'noAuth':
            return t('The door is wide open. Even the cat from next door could walk in.');
        case 'nodeOld':
            return t('Old cats are cute. Old Node.js is not.');
        case 'certificateExpiring':
            return t('Its best-before date is near. I can smell it already.');
        case 'certificateExpired':
            return t('Past its best-before date. Even I would not eat that.');
        case 'noHttps':
            return t('Passwords on a postcard. The postman reads along.');
        case 'databaseOpen':
            return t('The fridge is open. Everybody helps themselves.');
        case 'defaultPassword':
            return t('The key is under the doormat. Every burglar looks there first.');
        case 'noBackup':
            return t('The box is empty, only a moth flies out.');
        case 'oldBackup':
            return t('The backup is so old that a spider lives in it.');
        case 'failedBackup':
            return t('The last backup fell off the table. Not my fault this time.');
        case 'enumMissingMember':
            return t('The list counts ghosts.');
        case 'enumEmpty':
            return t('Empty. Only tumbleweed rolls through.');
        case 'orphanObjects':
            return t('Leftovers of a deleted instance. Only the bones are left.');
        case 'customMissingInstance':
            return t('Notes for someone who has moved out.');
        case 'namespaceNoAdapter':
            return t('Boxes with a name on them that nobody here has.');
        case 'obsoleteTab':
            return t('A door that is only painted on the wall. I bumped into it.');
        case 'adapterNoInstance':
            return t('A toy that nobody plays with. Not even me.');
        case 'missingParents':
            return t('Steps are missing on the stairs. I jump, the others stumble.');
        case 'stateNoObject':
            return t('Values without a name. Ghosts that still leave footprints.');
        case 'unusedState':
            return t('Boxes in the attic that nobody opened for a year. Not even me.');
        case 'bigValue':
            return t('That is not a value, that is a whole hairball.');
        case 'plainSecret':
            return t('A secret on a sticky note on the fridge. Even I can read it.');
        default:
            // what an adapter reports about itself: `<adapter>:<kind>`
            return check.includes(':')
                ? t('%s reported this itself. I only carried it in, like a mouse.', check.split(':')[0])
                : '';
    }
}

export function mood(score: number, t: Translate): string {
    if (score >= 100) {
        return t('Mio purrs: everything is fine');
    }
    if (score >= 90) {
        return t('Mio is relaxed');
    }
    if (score >= 75) {
        return t('Mio keeps an eye on it');
    }
    if (score >= 50) {
        return t('Mio is restless');
    }
    return t("Mio's fur is standing on end");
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
    { check: 'wrongUsageType', lens: 'config', title: 'References to objects of the wrong type' },
    { check: 'sceneMissingMember', lens: 'config', title: 'Scenes with objects that do not exist' },
    { check: 'instanceNoAdapter', lens: 'config', title: 'Instances whose adapter is not installed' },
    { check: 'instanceUnknownHost', lens: 'config', title: 'Instances on a host that does not exist' },
    { check: 'scriptUnknownEngine', lens: 'config', title: 'Scripts in a javascript instance that does not exist' },
    { check: 'defaultHistoryMissing', lens: 'config', title: 'Default history is an instance that does not exist' },
    { check: 'portConflict', lens: 'config', title: 'Servers on the same port' },
    { check: 'invalidIds', lens: 'config', title: 'IDs with characters that are not allowed' },
    { check: 'stateWithChildren', lens: 'config', title: 'Data points with objects below them' },
    { check: 'unreachable', lens: 'devices', title: 'Devices that cannot be reached' },
    { check: 'lowBattery', lens: 'devices', title: 'Almost empty batteries' },
    { check: 'batterySoon', lens: 'devices', title: 'Batteries that will be almost empty soon' },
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
    { check: 'obsoleteTab', lens: 'tidy', title: 'Menu entries that the adapter no longer has' },
    { check: 'adapterNoInstance', lens: 'tidy', title: 'Adapters without an instance' },
    { check: 'missingParents', lens: 'tidy', title: 'Missing folders and channels above objects' },
    { check: 'stateNoObject', lens: 'tidy', title: 'States without an object' },
    { check: 'legacyInstanceState', lens: 'tidy', title: 'Old values of js-controller on instances' },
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
