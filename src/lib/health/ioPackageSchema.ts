/**
 * The check of the io-package.json of the installed adapters against the current schema of js-controller (#3847).
 * The schema is read from js-controller master, not from a copy in admin: a key that a newer js-controller knows,
 * e.g. `usedResources`, is no fault. It is downloaded at most once a day and kept as a file in the data directory of
 * the instance, so that the check also works offline; it is held in memory only while the check runs. Without the
 * schema, nothing is reported.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import axios from 'axios';
import { Ajv, type AnySchema, type ErrorObject, type ValidateFunction } from 'ajv';
import { Ajv2020 } from 'ajv/dist/2020';
import type { Finding, Objects } from './audit';

export const SCHEMA_URL =
    'https://raw.githubusercontent.com/ioBroker/ioBroker.js-controller/master/schemas/io-package.json';

/** The cached schema and what is known about its download, in the data directory of the instance */
const SCHEMA_FILE = 'ioPackageSchema.json';
const META_FILE = 'ioPackageSchema.meta.json';

/** The schema is downloaded at most this often */
const DOWNLOAD_EVERY = 24 * 3_600_000;

const DOWNLOAD_TIMEOUT = 10_000;

/** The longest etag or last-modified that is kept */
const MAX_HEADER = 200;

/** What is known about the cached schema, for the conditional download */
interface CacheMeta {
    etag?: string;
    lastModified?: string;
    /** When the schema was downloaded, or found unchanged, last */
    downloadedAt: number;
}

/** One installed adapter, as {@link checkIoPackages} needs it */
export interface IoPackageInfo {
    name: string;
    version: string;
    ioPackage: unknown;
    /** Where its faults are reported, e.g. `https://github.com/ioBroker/ioBroker.hue/issues` */
    bugsUrl?: string;
}

function readText(file: string): string | null {
    try {
        return readFileSync(file, 'utf8');
    } catch {
        return null;
    }
}

/** A header of the download for the meta file: only a string of limited length, else nothing */
function headerText(value: unknown): string | undefined {
    return typeof value === 'string' && value.length <= MAX_HEADER ? value : undefined;
}

/**
 * The validator of the schema, or null if it cannot be compiled. Formats are only checked when ajv-formats is
 * installed: admin does not bring it along.
 */
async function compile(schema: unknown): Promise<ValidateFunction | null> {
    if (!schema || typeof schema !== 'object') {
        return null;
    }
    const declared = (schema as { $schema?: unknown }).$schema;
    const draft = typeof declared === 'string' ? declared : '';
    let formats: ((ajv: unknown) => unknown) | null = null;
    if (JSON.stringify(schema).includes('"format"')) {
        try {
            // a variable, so that TypeScript does not look for the package
            const name = 'ajv-formats';
            const plugin = (await import(name)) as { default?: (ajv: unknown) => unknown };
            formats = typeof plugin.default === 'function' ? plugin.default : null;
        } catch {
            // not installed
        }
    }
    try {
        const options = { strict: false, allErrors: true, validateFormats: !!formats };
        const ajv = draft.includes('2020-12') ? new Ajv2020(options) : new Ajv(options);
        formats?.(ajv);
        return ajv.compile(schema as AnySchema);
    } catch {
        return null;
    }
}

/**
 * The validator of the current schema of io-package.json: downloaded from js-controller master at most once a day,
 * else from the cache. A download replaces the cache only if it is JSON and compiles. Null if there is no schema,
 * then the check is skipped without a message.
 *
 * @param adapter the admin instance, for its data directory and the log
 * @param now the clock
 */
export async function loadSchema(adapter: ioBroker.Adapter, now = Date.now()): Promise<ValidateFunction | null> {
    // loaded here: the pure functions of this file are tested without js-controller
    const { getAbsoluteInstanceDataDir } = await import('@iobroker/adapter-core');
    const dir = getAbsoluteInstanceDataDir(adapter);
    const schemaFile = join(dir, SCHEMA_FILE);
    const metaFile = join(dir, META_FILE);
    const cached = readText(schemaFile);
    let meta: CacheMeta | null = null;
    try {
        meta = JSON.parse(readText(metaFile) || 'null') as CacheMeta | null;
    } catch {
        // downloaded again
    }

    if (cached === null || !meta?.downloadedAt || now - meta.downloadedAt >= DOWNLOAD_EVERY) {
        try {
            const headers: Record<string, string> = {};
            if (cached !== null && meta?.etag) {
                headers['If-None-Match'] = meta.etag;
            }
            if (cached !== null && meta?.lastModified) {
                headers['If-Modified-Since'] = meta.lastModified;
            }
            const response = await axios.get<string>(SCHEMA_URL, {
                timeout: DOWNLOAD_TIMEOUT,
                headers,
                responseType: 'text',
                // the text is parsed here
                transformResponse: (data: string) => data,
                validateStatus: status => status === 200 || (status === 304 && cached !== null),
            });
            if (response.status === 304) {
                writeFileSync(metaFile, JSON.stringify({ ...meta, downloadedAt: now }));
            } else {
                const parsed: unknown = JSON.parse(String(response.data));
                const validate = await compile(parsed);
                if (validate) {
                    try {
                        // the parsed schema is cached, not the text of the response
                        if (!parsed || typeof parsed !== 'object') {
                            throw new Error('the schema is no object');
                        }
                        mkdirSync(dir, { recursive: true });
                        writeFileSync(schemaFile, JSON.stringify(parsed));
                        const etag = headerText(response.headers.etag);
                        const lastModified = headerText(response.headers['last-modified']);
                        writeFileSync(
                            metaFile,
                            JSON.stringify({ etag, lastModified, downloadedAt: now } satisfies CacheMeta),
                        );
                    } catch (error) {
                        adapter.log.debug(`Cannot cache the schema of io-package.json: ${String(error)}`);
                    }
                    return validate;
                }
                adapter.log.debug('The downloaded schema of io-package.json cannot be compiled');
            }
        } catch (error) {
            adapter.log.debug(
                `Cannot download the schema of io-package.json: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    if (cached === null) {
        return null;
    }
    try {
        return await compile(JSON.parse(cached));
    } catch {
        return null;
    }
}

/** A compiled schema, as {@link checkIoPackages} uses it */
type Validator = ((data: unknown) => boolean) & { errors?: ErrorObject[] | null };

/** One line of a fault: where and what, with the key that is not allowed */
function errorText(error: ErrorObject): string {
    const extra = (error.params as { additionalProperty?: unknown } | undefined)?.additionalProperty;
    return `${error.instancePath || '/'} : ${error.message || error.keyword}${extra !== undefined ? ` "${String(extra)}"` : ''}`;
}

/**
 * The adapters whose io-package.json does not match the schema, one finding each. The version is in the ID, so that
 * an update that still does not match is reported again.
 *
 * @param validate the validator of the schema, null if there is none
 * @param packages the installed adapters
 */
export function checkIoPackages(validate: Validator | null, packages: IoPackageInfo[]): Finding[] {
    const findings: Finding[] = [];
    if (!validate) {
        return findings;
    }
    for (const pack of packages) {
        if (validate(pack.ioPackage)) {
            continue;
        }
        const errors = validate.errors || [];
        if (!errors.length) {
            continue;
        }
        findings.push({
            id: `ioPackageSchema/${pack.name}/${pack.version}`,
            check: 'ioPackageSchema',
            lens: 'config',
            severity: 'info',
            subject: pack.name,
            value: String(errors.length),
            ids: errors.map(errorText),
            link: pack.bugsUrl,
        });
    }
    return findings;
}

/** The URL of a repository on GitHub, e.g. from `git+https://github.com/owner/repo.git` */
function gitHubIssues(url: unknown): string | undefined {
    const match = typeof url === 'string' ? url.match(/github\.com[/:]([^/]+)\/([^/#?]+)/) : null;
    return match ? `https://github.com/${match[1]}/${match[2].replace(/\.git$/, '')}/issues` : undefined;
}

/**
 * Where the faults of an adapter are reported: `bugs.url` of its package.json, else the issues on GitHub of its
 * repository or readme
 *
 * @param pack the package.json
 * @param ioPackage the io-package.json
 */
export function issuesUrl(pack: unknown, ioPackage: unknown): string | undefined {
    const { bugs, repository } = (pack || {}) as { bugs?: unknown; repository?: unknown };
    const bugsUrl = typeof bugs === 'string' ? bugs : (bugs as { url?: unknown } | undefined)?.url;
    if (typeof bugsUrl === 'string' && /^https?:\/\//.test(bugsUrl)) {
        return bugsUrl;
    }
    const repositoryUrl =
        typeof repository === 'string' ? repository : (repository as { url?: unknown } | undefined)?.url;
    return (
        gitHubIssues(repositoryUrl) ||
        gitHubIssues((ioPackage as { common?: { readme?: unknown } } | undefined)?.common?.readme)
    );
}

/**
 * The adapters installed on this host: of every adapter object, those whose package is found here, and
 * js-controller. The others are skipped.
 *
 * @param objects all objects
 */
export function readIoPackages(objects: Objects): IoPackageInfo[] {
    const names = new Set(['js-controller']);
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type === 'adapter' && /^system\.adapter\.[^.]+$/.test(id)) {
            names.add(id.substring('system.adapter.'.length));
        }
    }
    const packages: IoPackageInfo[] = [];
    for (const name of names) {
        try {
            const file = require.resolve(`iobroker.${name}/io-package.json`);
            const ioPackage = JSON.parse(readFileSync(file, 'utf8')) as { common?: { version?: unknown } };
            let pack: { version?: unknown } | null = null;
            try {
                pack = JSON.parse(readFileSync(join(dirname(file), 'package.json'), 'utf8')) as { version?: unknown };
            } catch {
                // the link comes from io-package.json then
            }
            packages.push({
                name,
                version: String(pack?.version || ioPackage.common?.version || ''),
                ioPackage,
                bugsUrl: issuesUrl(pack, ioPackage),
            });
        } catch {
            // not installed on this host
        }
    }
    return packages;
}

/**
 * The deep check of the io-package.json of the adapters on this host. Null if there is no schema: then nothing is
 * reported, only logged at debug.
 *
 * @param adapter the admin instance
 * @param objects all objects
 */
export async function checkInstalledIoPackages(
    adapter: ioBroker.Adapter,
    objects: Objects,
): Promise<Finding[] | null> {
    try {
        const validate = await loadSchema(adapter);
        if (!validate) {
            adapter.log.debug('No schema of io-package.json: the io-package.json of the adapters is not checked');
            return null;
        }
        return checkIoPackages(validate, readIoPackages(objects));
    } catch (error) {
        adapter.log.debug(`Cannot check the io-package.json of the adapters: ${String(error)}`);
        return null;
    }
}
