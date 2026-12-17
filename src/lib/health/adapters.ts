/**
 * What adapters report about themselves: what only the adapter knows, e.g. that its license expires, that a token
 * is no longer accepted or that a script was stopped because of errors.
 *
 * During the deep check every running instance with `common.supportedMessages.health` is asked with the message
 * `getHealth` (`{ lang }`). It answers with a list of findings, see {@link AdapterHealthFinding}: what is wrong right
 * now, not what happened. A finding that is no longer reported is gone, so the adapter does not need to clear it.
 * The answer is checked here: the system health trusts no adapter with more than a few findings, nor with texts that
 * are too long.
 */
import { LENSES, type Finding, type Lens, type Severity } from './audit';

/** How long an instance has to answer */
export const ADAPTER_HEALTH_TIMEOUT_MS = 10_000;

/** At most this many findings of one instance are taken: the score must not depend on how many an adapter reports */
export const MAX_ADAPTER_FINDINGS = 20;

/** Texts are cut here */
const MAX_TITLE = 120;
const MAX_MESSAGE = 500;

/** The prefix of the setting that switches off the findings of an adapter: `adapter:iot` */
export const ADAPTER_CHECK_PREFIX = 'adapter:';

const SEVERITIES: Severity[] = ['error', 'warning', 'info'];

/** One finding as an adapter reports it, in the answer to `getHealth` */
export interface AdapterHealthFinding {
    /** The kind of finding, e.g. `licenseExpires`: findings of one kind are shown together. Letters, digits, `_` and `-` */
    check: string;
    /** `error` - something does not work, `warning` - it will not work soon or works badly, `info` - good to know */
    severity: Severity;
    /** The area of the score, `config` if not set */
    lens?: Lens;
    /** What it is about, e.g. an object ID like `script.js.Heating`; findings of one kind need different subjects */
    subject?: string;
    /** The heading of the findings of this kind, e.g. "Licenses that expire soon", in all languages or in the asked one */
    title: ioBroker.StringOrTranslated;
    /** What is wrong, e.g. "The license expires on 3 January" */
    message: ioBroker.StringOrTranslated;
    /**
     * Where it is repaired: a route inside admin (`#tab-instances/config/system.adapter.iot.0`) or a URL (`https://`),
     * also with the placeholders of `common.localLinks` (`%web_protocol%://%ip%:%web_port%/vis-2/edit.html`)
     */
    link?: string;
}

/** What was asked, for the page */
export interface AdapterHealthSource {
    /** e.g. `iot.0` */
    instance: string;
    /** e.g. `iot` */
    adapter: string;
    /** The icon of the adapter, a path below admin, e.g. `adapter/iot/iot.png` */
    icon?: string;
    /** How many findings it reported */
    count: number;
    /** The findings of the adapter are switched off, so it was not asked */
    skipped?: boolean;
    /** The instance does not run, so it was not asked */
    notRunning?: boolean;
    /** The instance did not answer in time */
    timeout?: boolean;
    /** The answer was not a list of findings, or the instance failed */
    error?: string;
}

/** The result of asking all instances */
export interface AdapterHealth {
    findings: Finding[];
    sources: AdapterHealthSource[];
}

function cut(text: string, max: number): string {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** A text in one or all languages, cut; `null` if it is none */
function readText(value: unknown, max: number): ioBroker.StringOrTranslated | null {
    if (typeof value === 'string') {
        return value.trim() ? cut(value.trim(), max) : null;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const result: Record<string, string> = {};
        for (const [lang, text] of Object.entries(value as Record<string, unknown>)) {
            if (/^[a-z]{2}(-[a-z]{2})?$/.test(lang) && typeof text === 'string' && text.trim()) {
                result[lang] = cut(text.trim(), max);
            }
        }
        return Object.keys(result).length ? (result as ioBroker.Translated) : null;
    }
    return null;
}

/**
 * The findings of one instance, as the system health keeps them. What is not a finding is left out.
 *
 * @param instance the instance, e.g. `iot.0`
 * @param icon the icon of the adapter, a path below admin
 * @param answer what the instance answered: a list of findings, or `{ findings: [...] }`
 */
export function readAdapterFindings(instance: string, icon: string | undefined, answer: unknown): Finding[] {
    const list: unknown = Array.isArray(answer) ? answer : (answer as { findings?: unknown } | null)?.findings;
    if (!Array.isArray(list)) {
        return [];
    }
    const adapter = instance.replace(/\.\d+$/, '');
    const findings: Finding[] = [];
    const seen = new Set<string>();
    for (const entry of list as Partial<Record<keyof AdapterHealthFinding, unknown>>[]) {
        if (findings.length >= MAX_ADAPTER_FINDINGS) {
            break;
        }
        if (!entry || typeof entry !== 'object' || typeof entry.check !== 'string') {
            continue;
        }
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(entry.check)) {
            continue;
        }
        const title = readText(entry.title, MAX_TITLE);
        const message = readText(entry.message, MAX_MESSAGE);
        if (!title || !message) {
            continue;
        }
        const subject =
            typeof entry.subject === 'string' && entry.subject.trim() ? cut(entry.subject.trim(), 200) : instance;
        const id = `${ADAPTER_CHECK_PREFIX}${instance}/${entry.check}/${subject}`;
        if (seen.has(id)) {
            continue;
        }
        seen.add(id);
        const link =
            typeof entry.link === 'string' && /^(#|https?:\/\/|%\w+%:\/\/)/.test(entry.link)
                ? entry.link
                : `#tab-instances/config/system.adapter.${instance}`;
        findings.push({
            id,
            // the same kind of two instances of one adapter is shown together
            check: `${adapter}:${entry.check}`,
            lens: LENSES.includes(entry.lens as Lens) ? (entry.lens as Lens) : 'config',
            severity: SEVERITIES.includes(entry.severity as Severity) ? (entry.severity as Severity) : 'warning',
            subject,
            link,
            instance,
            title,
            message,
            icon,
        });
    }
    return findings;
}

/**
 * Asks one instance, never fails: a timeout or an error is told in the result
 *
 * @param adapter this admin instance
 * @param instance e.g. `iot.0`
 * @param lang the language of the system: an adapter that answers in one language only uses it
 */
function askInstance(
    adapter: ioBroker.Adapter,
    instance: string,
    lang: ioBroker.Languages,
): Promise<{ answer?: unknown; timeout?: boolean; error?: string }> {
    return new Promise(resolve => {
        const timer = setTimeout(() => resolve({ timeout: true }), ADAPTER_HEALTH_TIMEOUT_MS);
        try {
            adapter.sendTo(instance, 'getHealth', { lang }, (answer: unknown) => {
                clearTimeout(timer);
                const error = (answer as { error?: unknown } | null)?.error;
                resolve(typeof error === 'string' && error ? { error } : { answer });
            });
        } catch (error) {
            clearTimeout(timer);
            resolve({ error: error instanceof Error ? error.message : String(error) });
        }
    });
}

/**
 * Asks every enabled instance that supports `getHealth`. Instances of the adapters in `off` (`adapter:<name>`) are
 * not asked.
 *
 * @param adapter this admin instance
 * @param lang the language of the system
 * @param off the checks that are switched off
 */
export async function collectAdapterHealth(
    adapter: ioBroker.Adapter,
    lang: ioBroker.Languages,
    off: string[],
): Promise<AdapterHealth> {
    const view = await adapter.getObjectViewAsync('system', 'instance', {
        startkey: 'system.adapter.',
        endkey: 'system.adapter.香',
    });
    const sources = await Promise.all(
        (view?.rows || [])
            .filter(row => {
                const common = row.value?.common as
                    (ioBroker.InstanceCommon & { supportedMessages?: { health?: boolean } }) | undefined;
                return !!common?.enabled && common.supportedMessages?.health === true;
            })
            .map(async (row): Promise<{ source: AdapterHealthSource; findings: Finding[] }> => {
                const common = row.value.common;
                const instance = row.id.replace(/^system\.adapter\./, '');
                const source: AdapterHealthSource = {
                    instance,
                    adapter: common.name,
                    icon: common.icon ? `adapter/${common.name}/${common.icon}` : undefined,
                    count: 0,
                };
                // listed anyway, so that it can be switched on again
                if (off.includes(`${ADAPTER_CHECK_PREFIX}${common.name}`)) {
                    return { source: { ...source, skipped: true }, findings: [] };
                }
                const alive = await adapter.getForeignStateAsync(`system.adapter.${instance}.alive`).catch(() => null);
                if (!alive?.val) {
                    // the system health reports the instance itself
                    return { source: { ...source, notRunning: true }, findings: [] };
                }
                const result = await askInstance(adapter, instance, lang);
                if (result.timeout || result.error) {
                    return { source: { ...source, timeout: result.timeout, error: result.error }, findings: [] };
                }
                const answer = result.answer as { findings?: unknown } | null;
                const valid = Array.isArray(answer) || Array.isArray(answer?.findings);
                const findings = readAdapterFindings(instance, source.icon, answer);
                return {
                    source: { ...source, count: findings.length, error: valid ? undefined : 'Not a list of findings' },
                    findings,
                };
            }),
    );
    return {
        findings: sources.flatMap(item => item.findings),
        sources: sources.map(item => item.source).sort((a, b) => a.instance.localeCompare(b.instance)),
    };
}
