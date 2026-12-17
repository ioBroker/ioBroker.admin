import { commonTools, EXIT_CODES, I18n } from '@iobroker/adapter-core';
import { checkPublicIP, WebServer, createOAuth2Server, type OAuth2Model, type OidcConfig } from '@iobroker/webserver';
import express from 'express';
import type { Express, Response, Request, NextFunction } from 'express';
import type { Server } from 'node:http';
import { readFileSync, existsSync, createReadStream, readdirSync, lstatSync } from 'node:fs';
import { join, normalize, parse, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import compression from 'compression';
import { lookup as getMimeType } from 'mime-types';
import { gunzipSync } from 'node:zlib';
import axios from 'axios';
import { Ajv, type ValidateFunction } from 'ajv';
import { parse as JSON5 } from 'json5';
import fileUpload from 'express-fileupload';
import type { Store } from 'express-session';
import * as session from 'express-session';
import * as bodyParser from 'body-parser';
import cookieParser from 'cookie-parser';
import { McpServer, type McpConfig } from '@iobroker/mcp-server';

import type { AdminAdapterConfig } from '../types';
import { getAdminPublicPath } from './utils';
import { InstanceProxy } from './instanceProxy';

let AdapterStore;
/** Content of a socket-io file */
let socketIoFile: false | string;
/** UUID of the installation */
let uuid: string;
const page404 = readFileSync(`${__dirname}/../../public/404.html`).toString('utf8');
const logTemplate = readFileSync(`${__dirname}/../../public/logTemplate.html`).toString('utf8');

/**
 * The only endpoints a browser on another origin may call.
 *
 * A page served by another adapter - or an MCP client - has to fetch a token from admin before it
 * can talk to it at all, and the OAuth2 endpoints are built for exactly that. Everything else stays
 * same-origin only.
 */
const CORS_ENABLED_PATHS = [
    '/.well-known/oauth-authorization-server',
    '/.well-known/oauth-protected-resource',
    '/oauth/token',
    '/oauth/register',
    '/oauth/revoke',
];
// const FORBIDDEN_CHARS = /[\]\[*,;'"`<>\\\s?]/g; // with space

/**
 * Vite names every chunk `<name>-<hash>.<ext>` below `assets/`, and the hash changes with the content. A name like
 * `material-icons-outlined.woff2` has the same shape, so the hash must also hold a digit or an upper-case letter: a
 * real hash without one only loses the long caching, a wrong match would pin a file that changes with the next update.
 */
const HASHED_ASSET = /(^|[\\/])assets[\\/][^\\/]+-(?=[\w-]*[0-9A-Z])[\w-]{8}\.[a-z0-9]+$/;

/**
 * Cache-Control for a file of the admin GUI or of the admin pages of an adapter.
 *
 * A chunk with a content hash in its name never changes, so the browser keeps it for a year without asking again.
 * Everything else - `index.html`, but also `mf-manifest.json`, `remoteEntry.js` or `lib/js/*`, which belong to the
 * current version - is asked for on every load and answered with 304 while it is unchanged. So the admin loads from
 * the cache, and a new version is visible at once.
 *
 * @param path URL or file system path of the file
 */
function getCacheControl(path: string): string {
    return HASHED_ASSET.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache';
}

// copied from here: https://github.com/component/escape-html/blob/master/index.js
const matchHtmlRegExp = /["'&<>]/;
function escapeHtml(string: string): string {
    const str = `${string}`;
    const match = matchHtmlRegExp.exec(str);

    if (!match) {
        return str;
    }

    let escape;
    let html = '';
    let index;
    let lastIndex = 0;

    for (index = match.index; index < str.length; index++) {
        switch (str.charCodeAt(index)) {
            case 34: // "
                escape = '&quot;';
                break;
            case 38: // &
                escape = '&amp;';
                break;
            case 39: // '
                escape = '&#39;';
                break;
            case 60: // <
                escape = '&lt;';
                break;
            case 62: // >
                escape = '&gt;';
                break;
            default:
                continue;
        }

        if (lastIndex !== index) {
            html += str.substring(lastIndex, index);
        }

        lastIndex = index + 1;
        html += escape;
    }

    return lastIndex !== index ? html + str.substring(lastIndex, index) : html;
}

/**
 * Read folder recursive
 *
 * @param adapter the adapter instance
 * @param adapterName name of the adapter or dir
 * @param url url of the specific file or directory
 */
async function readFolderRecursive(
    adapter: AdminAdapter,
    adapterName: string,
    url: string,
): Promise<{ name: string; file: Buffer }[]> {
    const filesOfDir = [];
    const fileMetas = await adapter.readDirAsync(adapterName, url);
    for (const fileMeta of fileMetas) {
        if (!fileMeta.isDir) {
            const file = await adapter.readFileAsync(adapterName, `${url}/${fileMeta.file}`);

            if (file.file instanceof Buffer) {
                filesOfDir.push({ name: url ? `${url}/${fileMeta.file}` : fileMeta.file, file: file.file });
            } else if (file.file) {
                filesOfDir.push({
                    name: url ? `${url}/${fileMeta.file}` : fileMeta.file,
                    file: Buffer.from(file.file?.toString(), 'utf-8'),
                });
            }
        } else {
            filesOfDir.push(...(await readFolderRecursive(adapter, adapterName, `${url}/${fileMeta.file}`)));
        }
    }

    return filesOfDir;
}

/**
 * A JSON tab (`common.adminTab.link`) has the same format as `jsonConfig.json`, with two differences:
 * its root may have a `command` (message that is sent to the instance when the tab is opened),
 * and its root `type` may be omitted, because it defaults to `panel`.
 *
 * @param schema the jsonConfig schema. It will be modified in place
 */
function adaptSchemaForTab(schema: Record<string, any>): void {
    // The root of the schema is an "if type === 'tabs' then ... else ..." construction
    const roots: Record<string, any>[] = [schema.then, schema.else].filter(root => !!root);
    if (!roots.length) {
        roots.push(schema);
    }

    for (const root of roots) {
        root.properties ||= {};
        root.properties.command = {
            description: 'Message that is sent to the instance as the tab is opened',
            type: 'string',
        };
        if (Array.isArray(root.required)) {
            root.required = root.required.filter((name: string) => name !== 'type');
        }
    }
}

interface WebOptions {
    systemLanguage: ioBroker.Languages;
}

interface AdminAdapter extends ioBroker.Adapter {
    secret: string;
    config: AdminAdapterConfig;
}

/** Webserver class */
export default class Web {
    server: {
        app: null | Express;
        server: null | (Server & { __server: { app: null | Express; server: null | Server } });
    } = {
        app: null,
        server: null,
    };

    /**
     * Configured public mount (`/` or `/admin/`), like web `rootPath`.
     * Incoming `/admin/…` is stripped so `:8081/admin/` and the proxy share one path.
     */
    private readonly publicPath: string;

    /** Login URL as the browser must see it. */
    private get loginPage(): string {
        return `${this.publicPath}index.html?login`;
    }

    /** URL to the JSON config schema */
    private readonly JSON_CONFIG_SCHEMA_URL =
        // 'https://raw.githubusercontent.com/ioBroker/ioBroker.admin/master/packages/jsonConfig/schemas/jsonConfig.json';
        'https://raw.githubusercontent.com/ioBroker/json-config/main/schemas/jsonConfig.json';

    /** Compiled JSON schemas for `jsonConfig.json` and for the JSON tabs */
    private readonly jsonValidators: { config?: ValidateFunction; tab?: ValidateFunction } = {};

    private store: Store | null = null;
    private indexHTML = '';
    baseDir = join(__dirname, '..', '..');
    dirName = normalize(`${this.baseDir}/admin/`.replace(/\\/g, '/')).replace(/\\/g, '/');
    private unprotectedFiles: { name: string; isDir: boolean }[] | null = null;
    systemConfig: Partial<ioBroker.SystemConfigObject> = {};

    // todo delete after React will be main
    wwwDir = join(this.baseDir, 'adminWww');

    private settings: AdminAdapterConfig;
    private readonly adapter: AdminAdapter;
    private options: WebOptions;
    private readonly onReady: (
        server: Server & { __server: { app: null | Express; server: null | Server } },
        /** the session store only exists if authentication is enabled */
        store: Store | null,
        adapter: AdminAdapter,
    ) => void;
    private systemLanguage: ioBroker.Languages;
    private checkTimeout: ioBroker.Timeout | undefined;
    private oauth2Model: OAuth2Model | null = null;
    private mcpServer: McpServer | null = null;
    /** Passes `/proxy/<instance>/` on to the own web server of an instance, e.g., of xterm */
    private instanceProxy: InstanceProxy;

    /**
     * Create a new instance of Web
     *
     * @param settings settings of the adapter
     * @param adapter instance of the adapter
     * @param onReady callback when the server is ready
     * @param options options for the webserver
     */
    constructor(
        settings: AdminAdapterConfig,
        adapter: AdminAdapter,
        onReady: (
            server: Server & { __server: { app: null | Express; server: null | Server } },
            store: Store | null,
            adapter: AdminAdapter,
        ) => void,
        options: WebOptions,
    ) {
        this.settings = settings;
        this.adapter = adapter;
        this.onReady = onReady;
        this.options = options;

        this.systemLanguage = this.options?.systemLanguage || 'en';
        this.publicPath = getAdminPublicPath(this.settings.reverseProxy, this.adapter.namespace);
        this.instanceProxy = new InstanceProxy(this.adapter, this.publicPath);

        void this.#init();
    }

    decorateLogFile(fileName: string, text?: string): string {
        const log = text || readFileSync(fileName).toString();
        return logTemplate.replace('@@title@@', parse(fileName).name).replace('@@body@@', log);
    }

    setLanguage(lang: ioBroker.Languages): void {
        this.systemLanguage = lang;
    }

    /**
     * Text of the 404 page in the language of admin; English as long as there is no translation
     *
     * @param key English text from `src/i18n`, may contain one `%s`
     * @param html HTML for `%s`
     */
    private translate404(key: string, html?: string): string {
        let text = key;
        try {
            // Without a value for `%s`, getTranslatedObject() returns no language at all. It gets `%s` itself,
            // as it would take `$&` and the like in a real value for replacement patterns.
            const translated = I18n.getTranslatedObject(key, '%s');
            text = translated[this.systemLanguage] || translated.en || key;
        } catch {
            // I18n is not initialized yet
        }
        return html === undefined ? text : text.replace('%s', () => html);
    }

    /**
     * Render the 404 page in the language of admin. The page picks the theme of admin itself.
     *
     * @param detail English text from `src/i18n` saying what was not found, may contain one `%s`
     * @param value value for `%s`, e.g., the requested path. It is escaped here.
     */
    private get404Page(detail?: string, value?: string): string {
        const values: Record<string, string> = {
            LANGUAGE: this.systemLanguage,
            TITLE: this.translate404('Page not found'),
            MESSAGE: this.translate404('The page you are looking for does not exist or has been moved.'),
            DETAIL: detail
                ? this.translate404(detail, value === undefined ? undefined : `<code>${escapeHtml(value)}</code>`)
                : '',
            HOME: escapeHtml(this.publicPath),
            BACK: this.translate404('Back to start page'),
        };
        // In one pass: a value - like the requested path - must never be searched for placeholders itself
        return page404.replace(/%(LANGUAGE|TITLE|MESSAGE|DETAIL|HOME|BACK)%/g, (_match, name: string) => values[name]);
    }

    close(): void {
        if (this.checkTimeout) {
            this.adapter.clearTimeout(this.checkTimeout);
            this.checkTimeout = undefined;
        }

        this.mcpServer?.unload();

        void this.adapter.setState('info.connection', false, true);
        this.server.server?.close();
    }

    processMessage(msg: ioBroker.Message): boolean {
        return this.oauth2Model?.processMessage(msg) ?? false;
    }

    /**
     * Configuration of the identity provider for the single sign-on.
     *
     * Only a complete configuration is handed over. Without it, the webserver does not register the
     * SSO routes at all, and the login page does not offer the button.
     */
    getOidcConfig(): OidcConfig | undefined {
        if (!this.adapter.config.ssoActive) {
            return undefined;
        }

        const issuer = (this.adapter.config.oidcIssuer || '').trim();
        const clientId = (this.adapter.config.oidcClientId || '').trim();

        if (!issuer || !clientId) {
            this.adapter.log.warn(
                'Single sign-on is switched on, but the issuer or the client ID of the identity provider is missing. SSO stays off.',
            );
            return undefined;
        }

        return {
            issuer,
            clientId,
            clientSecret: this.adapter.config.oidcClientSecret || undefined,
            scope: (this.adapter.config.oidcScope || '').trim() || undefined,
        };
    }

    /**
     * External address of admin, from which the single sign-on builds the redirect URI for the identity provider.
     *
     * Behind a TLS-terminating reverse proxy the request arrives as `http`, so the redirect URI would not match
     * the `https` one registered at the identity provider. Without a configured address, the protocol the proxy
     * reports in `X-Forwarded-Proto` is used. A forged header only changes the redirect URI of the own login,
     * which the identity provider then refuses.
     *
     * @param req the request that starts the login
     */
    getSsoBaseUrl(req: Request): string {
        const configured = (this.adapter.config.ssoExternalUrl || '').trim();
        if (configured) {
            return configured;
        }

        const forwarded = String(req.headers['x-forwarded-proto'] || '')
            .split(',')[0]
            .trim()
            .toLowerCase();
        const protocol = forwarded === 'https' || forwarded === 'http' ? forwarded : req.protocol;

        return `${protocol}://${req.get('host') || 'localhost'}`;
    }

    async prepareIndex(index: string): Promise<string> {
        let template = readFileSync(join(this.wwwDir, index)).toString('utf8');
        const m = template.match(/(["']?@@\w+@@["']?)/g) || [];
        for (let pattern of m) {
            pattern = pattern.replace(/@/g, '').replace(/'/g, '').replace(/"/g, '');
            if (pattern === 'ssoActive') {
                // The button on the login page may only appear if the SSO really works
                template = template.replace('@@ssoActive@@', this.getOidcConfig() ? 'true' : 'false');
            } else if (pattern === 'disableDataReporting') {
                // read sentry state
                const state = await this.adapter.getForeignStateAsync(
                    `system.adapter.${this.adapter.namespace}.plugins.sentry.enabled`,
                );
                template = template.replace(/['"]@@disableDataReporting@@["']/g, state?.val ? 'false' : 'true');
            } else if (pattern === 'loginBackgroundImage') {
                if (this.adapter.config.loginBackgroundImage) {
                    template = template.replace(
                        '@@loginBackgroundImage@@',
                        `files/${this.adapter.namespace}/login-bg.png`,
                    );
                } else {
                    template = template.replace('@@loginBackgroundImage@@', '');
                }
            } else if (pattern === 'loginBackgroundColor') {
                template = template.replace(
                    '@@loginBackgroundColor@@',
                    this.adapter.config.loginBackgroundColor || 'inherit',
                );
            } else if (pattern === 'loadingBackgroundImage') {
                if (this.adapter.config.loadingBackgroundImage) {
                    template = template.replace(
                        '@@loadingBackgroundImage@@',
                        `files/${this.adapter.namespace}/loading-bg.png`,
                    );
                } else {
                    template = template.replace('@@loadingBackgroundImage@@', '');
                }
            } else if (pattern === 'loadingBackgroundColor') {
                template = template.replace(
                    '@@loadingBackgroundColor@@',
                    this.adapter.config.loadingBackgroundColor || '',
                );
            } else if (pattern === 'vendorPrefix') {
                template = template.replace(
                    `@@vendorPrefix@@`,
                    this.systemConfig.native?.vendor.uuidPrefix || (uuid.length > 36 ? uuid.substring(0, 2) : ''),
                );
            } else if (pattern === 'loginMotto') {
                template = template.replace(
                    `@@loginMotto@@`,
                    this.systemConfig.native?.vendor.admin.login.motto || this.adapter.config.loginMotto || '',
                );
            } else if (pattern === 'loginLogo') {
                template = template.replace(`@@loginLogo@@`, this.systemConfig.native?.vendor.icon || '');
            } else if (pattern === 'loginLink') {
                template = template.replace(`@@loginLink@@`, this.systemConfig.native?.vendor.admin.login.link || '');
            } else if (pattern === 'loginTitle') {
                template = template.replace(`@@loginTitle@@`, this.systemConfig.native?.vendor.admin.login.title || '');
            } else if (pattern === 'socketPath') {
                // Same as web `rootPath`: WS URL only. Empty when admin is at `/`.
                template = template.replace(/@@socketPath@@/g, this.publicPath === '/' ? '' : this.publicPath);
            } else {
                template = template.replace(
                    `@@${pattern}@@`,
                    (this.adapter.config as Record<string, any>)[pattern] !== undefined
                        ? (this.adapter.config as Record<string, any>)[pattern]
                        : '',
                );
            }
        }

        return template;
    }

    getInfoJs(): string {
        const result = [`window.sysLang = "${this.systemLanguage}";`];
        if (this.publicPath && this.publicPath !== '/') {
            result.push(`window.socketPath = ${JSON.stringify(this.publicPath)};`);
        }
        if (uuid?.length === 38) {
            result.push(`window.vendorPrefix = "${uuid.substring(0, 2)}";`);
        }
        if (this.adapter.config.loadingBackgroundColor) {
            result.push(`window.loadingBackgroundColor = "${this.adapter.config.loadingBackgroundColor}";`);
        }

        if (this.adapter.config.loadingBackgroundImage) {
            result.push(`window.loadingBackgroundImage = "${this.adapter.config.loadingBackgroundImage}";`);
        }

        return result.join('\n');
    }

    /*
        force load _socket/info.js so window.socketPath is set for adapters that do not load info.js themselves.
        (typically tab.html and index.html (admin instance settings page) for non json-config adapters)
     */
    private withInfoJs(url: string, body: Buffer | string): Buffer | string {
        if (this.publicPath === '/' || !/\.html?$/i.test(url.split('?')[0])) {
            return body;
        }
        let html = typeof body === 'string' ? body : body.toString('utf8');
        if (html.includes('_socket/info.js') || html.includes('window.socketPath')) {
            return body;
        }
        const script = `<script src="${this.publicPath}_socket/info.js"></script>`;
        html = /<head>/i.test(html) ? html.replace(/<head>/i, match => `${match}${script}`) : script + html;
        return html;
    }

    getErrorRedirect(origin: string): string {
        // LOGIN_PAGE /index.html?login
        // origin can be "?login&href=" -
        // or "/?login&href=" -
        //
        if (origin) {
            const parts = origin.split('&');
            if (!parts.includes('error')) {
                parts.splice(1, 0, 'error');
                origin = parts.join('&');
            }
            if (origin.startsWith('?login')) {
                return this.loginPage + origin.substring(6);
            }
            if (origin.startsWith('/?login')) {
                return this.loginPage + origin.substring(7);
            }
            if (origin.startsWith(this.loginPage)) {
                return origin;
            }
            return this.loginPage + origin;
        }
        return `${this.loginPage}?error`;
    }

    /**
     * Compile the JSON schema for `jsonConfig.json` or for a JSON tab and cache the result,
     * as the schema is quite big and it is used with every opened config page or tab
     *
     * @param type `config` for `admin/jsonConfig.json(5)`, `tab` for the JSON file of an admin tab
     */
    async getJsonValidator(type: 'config' | 'tab'): Promise<ValidateFunction | null> {
        if (this.jsonValidators[type]) {
            return this.jsonValidators[type];
        }

        let schema: Record<string, any>;
        try {
            this.adapter.log.debug(`retrieving json schema from ${this.JSON_CONFIG_SCHEMA_URL}`);
            const schemaRes = await axios.get(this.JSON_CONFIG_SCHEMA_URL);
            schema = schemaRes.data as Record<string, any>;
        } catch (e) {
            this.adapter.log.debug(`Could not get jsonConfig schema: ${(e as Error).message}`);
            return null;
        }

        if (type === 'tab') {
            adaptSchemaForTab(schema);
        }

        try {
            const ajv = new Ajv({
                allErrors: false,
                strict: 'log',
            });

            this.jsonValidators[type] = ajv.compile(schema);
            return this.jsonValidators[type];
        } catch (e) {
            this.adapter.log.debug(`Could not compile jsonConfig schema: ${(e as Error).message}`);
            return null;
        }
    }

    /**
     * Read one of the given files from the `admin` folder of an adapter.
     * The files are read from the objects DB first, so that adapters on other hosts are covered too,
     * and only if they were never uploaded, from the local installation.
     *
     * @param adapterName name of the adapter
     * @param fileNames possible file names. The first existing file is returned
     */
    async readAdminFile(adapterName: string, fileNames: string[]): Promise<{ fileName: string; text: string } | null> {
        for (const fileName of fileNames) {
            try {
                // this.adapter.readFile is sanitized
                if (await this.adapter.fileExists(`${adapterName}.admin`, fileName)) {
                    const { file } = await this.adapter.readFileAsync(`${adapterName}.admin`, fileName);
                    if (file) {
                        return { fileName, text: file.toString() };
                    }
                }
            } catch {
                // try the next file or the local installation
            }
        }

        try {
            const adapterPath = dirname(require.resolve(`iobroker.${adapterName}/package.json`));
            for (const fileName of fileNames) {
                const filePath = join(adapterPath, 'admin', fileName);
                if (existsSync(filePath)) {
                    return { fileName, text: readFileSync(filePath, { encoding: 'utf-8' }) };
                }
            }
        } catch {
            // the adapter is not installed on this host
        }

        return null;
    }

    /**
     * Validate the JSON configuration or the JSON tab of an adapter against the current schema
     *
     * @param adapterName name of the adapter
     * @param type `config` for `admin/jsonConfig.json(5)`, `tab` for the JSON file of an admin tab
     */
    async validateJsonConfig(adapterName: string, type: 'config' | 'tab' = 'config'): Promise<void> {
        const res: ioBroker.AdapterObject | null | undefined =
            await this.adapter.getForeignObjectAsync<`system.adapter.${string}`>(`system.adapter.${adapterName}`);
        if (!res) {
            return;
        }

        let fileNames: string[];
        if (type === 'tab') {
            // Like the front-end (see `CustomTab`), a tab is a JSON config if its link points to a JSON file.
            // The name is free and relative to the `admin` folder. Every other link is a page or an external URL.
            const link = (res.common.adminTab?.link || '').split('?')[0];
            if (
                (!link.endsWith('.json') && !link.endsWith('.json5')) ||
                link.includes('..') ||
                link.includes('://') ||
                link.includes('%')
            ) {
                return;
            }
            fileNames = [link];
        } else {
            if (res.common.adminUI?.config !== 'json') {
                return;
            }
            fileNames = ['jsonConfig.json', 'jsonConfig.json5'];
        }

        const validate = await this.getJsonValidator(type);
        if (!validate) {
            return;
        }

        try {
            const jsonConf = await this.readAdminFile(adapterName, fileNames);
            if (!jsonConf) {
                this.adapter.log.debug(`Cannot find ${fileNames.join(' or ')} of ${adapterName}`);
                return;
            }

            if (!validate(JSON5(jsonConf.text))) {
                this.adapter.log.warn(
                    `${adapterName} has an invalid ${type === 'tab' ? jsonConf.fileName : 'jsonConfig'}: ${JSON.stringify(validate.errors)}`,
                );
            }
        } catch (e) {
            this.adapter.log.debug(`Error validating schema of ${adapterName}: ${(e as Error).message}`);
        }
    }

    /** Buffers sent via sendTo arrive serialized as `{ type: 'Buffer', data: number[] }` */
    static toBuffer(data: Buffer | string | { type: 'Buffer'; data: number[] }): Buffer {
        if (Buffer.isBuffer(data)) {
            return data;
        }
        if (typeof data === 'object' && data?.type === 'Buffer' && Array.isArray(data.data)) {
            return Buffer.from(data.data);
        }
        return Buffer.from(data as string, 'utf8');
    }

    unzipFile(fileName: string, data: Buffer, res: Response): void {
        // extract the file
        try {
            const text = gunzipSync(data).toString('utf8');
            if (text.length > 2 * 1024 * 1024) {
                res.header('Content-Type', 'text/plain');
                res.send(text);
            } else {
                res.header('Content-Type', 'text/html');
                res.send(this.decorateLogFile(fileName, text));
            }
        } catch (e) {
            res.header('Content-Type', 'application/gzip');
            res.send(data);
            this.adapter.log.error(`Cannot extract file ${fileName}: ${(e as Error).toString()}`);
        }
    }

    resetIndexHtml(): void {
        this.indexHTML = '';
    }

    /**
     * Initialize the server
     */
    async #init(): Promise<void> {
        if (this.settings.port) {
            this.server.app = express();
            // A proxied answer is passed on as the instance sends it: compressed, if the instance compresses, and
            // without the buffering of compression, which would hold back a stream like server-sent events
            this.server.app.use(
                compression({
                    filter: (req, res) => !this.instanceProxy.matches(req.url) && compression.filter(req, res),
                }),
            );

            this.settings.ttl = Math.round(this.settings.ttl) || 3_600;
            // Days a login is renewed without a password, i.e. the lifetime of the refresh token
            this.settings.refreshTokenTtlDays = Math.round(this.settings.refreshTokenTtlDays) || 7;
            this.settings.accessAllowedConfigs ||= [];
            this.settings.accessAllowedTabs ||= [];

            this.server.app.disable('x-powered-by');

            // Strip the configured sub-path, so that `ip:8081/admin/x`, `ip:8081/x` and a reverse proxy that
            // does not remove the prefix itself all end on the same routes.
            // Only a real prefix may be removed: `/adapter/admin/admin.svg` contains "/admin/" too.
            if (this.publicPath !== '/') {
                // '/admin/' => '/admin'
                const prefix = this.publicPath.substring(0, this.publicPath.length - 1);
                this.server.app.use((req: Request, _res: Response, next: NextFunction): void => {
                    if (req.url === prefix) {
                        req.url = '/';
                    } else if (req.url.startsWith(`${prefix}/`)) {
                        req.url = req.url.substring(prefix.length);
                    } else if (req.url.startsWith(`${prefix}?`)) {
                        req.url = `/${req.url.substring(prefix.length)}`;
                    }
                    next();
                });
            }

            // In front of every route below: an Express middleware only ever sees a request that the
            // routes registered before it passed on, and the OAuth2 routes answer without calling
            // next(). Registered further down, this would leave `/oauth/token` - the one endpoint a
            // cross-origin client has to reach before it owns a token - without a single CORS header,
            // and the browser rejects the answer with `No Access-Control-Allow-Origin header is present`.
            //
            // `*` rather than the reflected origin, and no `Access-Control-Allow-Credentials`: these
            // endpoints authenticate through the request body and the `Authorization` header, never
            // through the `access_token` cookie. Reflecting the origin *and* allowing credentials is
            // what would hand every website a logged-in admin session.
            this.server.app.use((req: Request, res: Response, next: NextFunction): void => {
                if (!CORS_ENABLED_PATHS.includes(req.url.split('?')[0])) {
                    next();
                    return;
                }

                res.header('Access-Control-Allow-Origin', '*');
                res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
                res.header('Access-Control-Allow-Headers', 'Authorization, Content-Type');
                res.header('Access-Control-Max-Age', '86400');

                if (req.method === 'OPTIONS') {
                    // The routes below answer GET and POST only, so nobody would answer the preflight.
                    res.status(204).end();
                } else {
                    next();
                }
            });

            // enable use of i-frames together with HTTPS
            this.server.app.get('/*any', (_req: Request, res: Response, next: NextFunction): void => {
                res.header('X-Frame-Options', 'SAMEORIGIN');
                next(); // http://expressjs.com/guide.html#passing-route control
            });

            // ONLY for DEBUG
            /*server.app.use((req: Request, res: Response, next: NextFunction): void => {
                res.header('Access-Control-Allow-Origin', '*');
                res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
                next();
            });*/

            this.server.app.get('/version', (_req: Request, res: Response): void => {
                res.status(200).send(this.adapter.version);
            });

            // replace socket.io
            this.server.app.use((req: Request, res: Response, next: NextFunction): void => {
                const url = req.url.split('?')[0];
                // return favicon always
                if (url === '/auth') {
                    // User can ask server if authentication enabled
                    res.setHeader('Content-Type', 'application/json');
                    res.json({ auth: this.settings.auth });
                } else if (url === '/favicon.ico') {
                    res.set('Content-Type', 'image/x-icon');
                    if (this.systemConfig.native?.vendor.ico) {
                        // convert base64 to ico
                        const text = this.systemConfig.native.vendor.ico.split(',')[1];
                        res.send(Buffer.from(text, 'base64'));
                        return;
                    }

                    res.send(readFileSync(join(this.wwwDir, 'favicon.ico')));
                    return;
                } else if (socketIoFile !== false && url.includes('socket.io.js')) {
                    if (socketIoFile) {
                        res.contentType('text/javascript');
                        res.status(200).send(socketIoFile);
                        return;
                    }
                    socketIoFile = readFileSync(join(this.wwwDir, 'lib', 'js', 'socket.io.js'), {
                        encoding: 'utf-8',
                    });
                    if (socketIoFile) {
                        res.contentType('text/javascript');
                        res.status(200).send(socketIoFile);
                        return;
                    }
                    socketIoFile = false;
                    res.status(404).send(this.get404Page());
                    return;
                }
                next();
            });

            this.server.app.get(/.*\/_socket\/info\.js/, (_req: Request, res: Response): void => {
                res.set('Content-Type', 'application/javascript');
                res.status(200).send(this.getInfoJs());
            });

            if (this.settings.auth) {
                AdapterStore = commonTools.session(session, this.settings.ttl);
                this.store = new AdapterStore({ adapter: this.adapter });

                this.server.app.use(cookieParser());
                // The body of a proxied request belongs to the instance and must reach it unread
                const urlencodedParser = bodyParser.urlencoded({ extended: true });
                const jsonParser = bodyParser.json();
                this.server.app.use((req: Request, res: Response, next: NextFunction): void =>
                    this.instanceProxy.matches(req.url) ? next() : urlencodedParser(req, res, next),
                );
                this.server.app.use((req: Request, res: Response, next: NextFunction): void =>
                    this.instanceProxy.matches(req.url) ? next() : jsonParser(req, res, next),
                );
                // In front of the OAuth2 routes, which register the login check of admin
                this.server.app.use(this.instanceProxy.hideAuthorization);

                this.oauth2Model = createOAuth2Server(this.adapter, {
                    app: this.server.app,
                    oidc: this.getOidcConfig(),
                    // Only a one-time code goes into the URL after a single sign-on, not the tokens
                    ssoHandoff: 'code',
                    baseUrl: (req: Request): string => this.getSsoBaseUrl(req),
                    secure: this.settings.secure,
                    accessLifetime: this.settings.ttl,
                    refreshLifetime: this.settings.refreshTokenTtlDays * 24 * 60 * 60,
                    noBasicAuth: this.settings.noBasicAuth,
                    loginPage: (req: Request): string => {
                        const isDev = req.url.includes('?dev');
                        let origin = req.url.split('origin=')[1];
                        if (origin) {
                            const pos = origin.lastIndexOf('/');
                            if (pos !== -1) {
                                origin = origin.substring(0, pos);
                            }
                        }

                        if (isDev) {
                            return 'http://127.0.0.1:3000/index.html?login';
                        }

                        return origin ? `${origin}/index.html?login` : this.loginPage;
                    },
                });

                this.server.app.get('/session', (req: Request, res: Response): void => {
                    let accessToken = req.headers.cookie
                        ?.split(';')
                        .find(c => c.trim().startsWith('access_token='))
                        ?.split('=')[1];
                    if (!accessToken && req.headers.authorization?.startsWith('Bearer ')) {
                        accessToken = req.headers.authorization.split(' ')[1];
                    } else if (!accessToken && req.query?.token) {
                        accessToken = req.query.token as string;
                    }

                    if (accessToken) {
                        void this.adapter.getSession(`a:${accessToken}`, (token: ioBroker.Session | null): void => {
                            if (!token?.user) {
                                res.json({ expireInSec: 0 });
                            } else {
                                res.json({ expireInSec: Math.round((token.aExp - Date.now()) / 1000) });
                            }
                        });
                        return;
                    }

                    res.json({ error: 'Cannot find session' });
                });

                this.server.app.get('/logout', (req: Request, res: Response): void => {
                    const isDev = req.url.includes('?dev');
                    let origin = req.url.split('origin=')[1];
                    if (origin) {
                        const pos = origin.lastIndexOf('/');
                        if (pos !== -1) {
                            origin = origin.substring(0, pos);
                        }
                    }

                    if (isDev) {
                        res.redirect('http://127.0.0.1:3000/index.html?login');
                    } else {
                        res.redirect(origin ? `${origin}/index.html?login` : this.loginPage);
                    }
                });

                // route middleware to make sure a user is logged in
                this.server.app.use((req: Request, res: Response, next: NextFunction): void => {
                    // return favicon always
                    if (req.url === '/favicon.ico') {
                        res.set('Content-Type', 'image/x-icon');
                        if (this.systemConfig.native?.vendor.ico) {
                            // convert base64 to ico
                            const text = this.systemConfig.native.vendor.ico.split(',')[1];
                            res.send(Buffer.from(text, 'base64'));
                            return;
                        }
                        res.send(readFileSync(join(this.wwwDir, 'favicon.ico')));
                        return;
                    }
                    if (/admin\.\d+\/login-bg\.png(\?.*)?$/.test(req.originalUrl)) {
                        // Read the names of files for gong
                        this.adapter.readFile(this.adapter.namespace, 'login-bg.png', null, (err, file): void => {
                            if (!err && file) {
                                res.set('Content-Type', 'image/png');
                                res.status(200).send(file);
                            } else {
                                res.status(404).send(this.get404Page());
                            }
                        });
                        return;
                    }
                    if ((req.isAuthenticated && !req.isAuthenticated()) || (!req.isAuthenticated && !req.user)) {
                        const pathName = req.url.split('?')[0];
                        if (
                            pathName.startsWith('/login/') ||
                            // An OAuth redirect target is reached by a cross-site top-level navigation
                            // from the authorization server. The session cookie is `SameSite=Strict`, so
                            // the browser never sends it here and even a logged-in user would be bounced
                            // to the login page. The route only forwards the query to the addressed
                            // instance; deciding whether the callback belongs to a login it started is
                            // the adapter's job, which is what the OAuth `state` parameter is for.
                            pathName.startsWith('/oauth2_callbacks/') ||
                            pathName.endsWith('.ico') ||
                            pathName.endsWith('manifest.json')
                        ) {
                            return next();
                        }
                        // protect all paths except
                        this.unprotectedFiles ||= readdirSync(this.wwwDir).map(file => {
                            const stat = lstatSync(join(this.wwwDir, file));
                            return { name: file, isDir: stat.isDirectory() };
                        });
                        if (
                            pathName &&
                            pathName !== '/' &&
                            !this.unprotectedFiles.find(file =>
                                file.isDir ? pathName.startsWith(`/${file.name}/`) : `/${file.name}` === pathName,
                            )
                        ) {
                            res.redirect(
                                `${this.loginPage}&href=${encodeURIComponent(this.publicPath + req.url.replace(/^\//, ''))}`,
                            );
                        } else {
                            next();
                            return;
                        }
                    } else {
                        next();
                        return;
                    }
                });
            } else {
                this.server.app.get('/logout', (_req: Request, res: Response): void => res.redirect(this.publicPath));
            }

            // Behind the login and in front of all other routes, so nothing of admin answers for a proxied path
            this.server.app.use(this.instanceProxy.handleRequest);

            this.server.app.get('/iobroker_check.html', (_req: Request, res: Response): void => {
                res.status(200).send('ioBroker');
            });

            this.server.app.get('/validate_config/*any', async (req: Request, res: Response): Promise<void> => {
                const adapterName = req.url.split('?')[0].split('/').pop() || '';

                await this.validateJsonConfig(adapterName.toLowerCase(), 'config');

                res.status(200).send('validated');
            });

            // Called by the admin UI as a JSON tab (`common.adminTab.link`) is opened
            this.server.app.get('/validate_tab/*any', async (req: Request, res: Response): Promise<void> => {
                const adapterName = req.url.split('?')[0].split('/').pop() || '';

                await this.validateJsonConfig(adapterName.toLowerCase(), 'tab');

                res.status(200).send('validated');
            });

            // send log files
            this.server.app.get('/log/*any', (req: Request, res: Response): void => {
                let parts = decodeURIComponent(req.url).split('/');
                if (parts.length === 5) {
                    // remove first "/"
                    parts.shift();
                    // remove "log"
                    parts.shift();
                    const [host, transport] = parts;
                    parts = parts.splice(2);
                    const fileName = parts.join('/');
                    if (fileName.includes('..')) {
                        res.status(404).send(
                            this.get404Page('File %s not found. Do not use relative paths!', fileName),
                        );
                        return;
                    }

                    this.adapter.sendToHost(
                        `system.host.${host}`,
                        'getLogFile',
                        { filename: fileName, transport },
                        result => {
                            const _result = result as {
                                error?: string;
                                data?: Buffer | string | { type: 'Buffer'; data: number[] };
                                size?: number;
                                gz?: boolean;
                            };
                            if (!_result || _result.error) {
                                if (_result.error) {
                                    this.adapter.log.warn(`Cannot read log file ${fileName}: ${_result.error}`);
                                }
                                res.status(404).send(this.get404Page('File %s not found', fileName));
                            } else {
                                if (_result.data === undefined || _result.data === null) {
                                    res.status(404).send(this.get404Page('File %s not found', fileName));
                                } else if (_result.gz) {
                                    const data = Web.toBuffer(_result.data);
                                    if ((_result.size || 0) > 1024 * 1024) {
                                        res.header('Content-Type', 'application/gzip');
                                        res.send(data);
                                    } else {
                                        try {
                                            this.unzipFile(fileName, data, res);
                                        } catch (e) {
                                            res.header('Content-Type', 'application/gzip');
                                            res.send(data);
                                            this.adapter.log.error(
                                                `Cannot extract file ${fileName}: ${(e as Error).toString()}`,
                                            );
                                        }
                                    }
                                } else if ((_result.size || 0) > 2 * 1024 * 1024) {
                                    res.header('Content-Type', 'text/plain');
                                    res.send(Web.toBuffer(_result.data).toString('utf8'));
                                } else {
                                    res.header('Content-Type', 'text/html');
                                    res.send(
                                        this.decorateLogFile(fileName, Web.toBuffer(_result.data).toString('utf8')),
                                    );
                                }
                            }
                        },
                    );
                } else {
                    parts = parts.splice(2);
                    const transport = parts.shift();
                    let fileName = parts.join('/');
                    const config = this.adapter.systemConfig;

                    // detect file log
                    if (transport && config?.log?.transport) {
                        if (transport in config.log.transport && config.log.transport[transport].type === 'file') {
                            let logFolder;
                            if (config.log.transport[transport].filename) {
                                parts = config.log.transport[transport].filename.replace(/\\/g, '/').split('/');
                                parts.pop();
                                logFolder = normalize(parts.join('/'));
                            } else {
                                logFolder = join(process.cwd(), 'log');
                            }

                            if (logFolder[0] !== '/' && logFolder[0] !== '\\' && !logFolder.match(/^[a-zA-Z]:/)) {
                                const _logFolder = normalize(
                                    join(`${this.baseDir}/../../`, logFolder).replace(/\\/g, '/'),
                                ).replace(/\\/g, '/');
                                if (!existsSync(_logFolder)) {
                                    logFolder = normalize(
                                        join(`${this.baseDir}/../`, logFolder).replace(/\\/g, '/'),
                                    ).replace(/\\/g, '/');
                                } else {
                                    logFolder = _logFolder;
                                }
                            }

                            fileName = normalize(join(logFolder, fileName).replace(/\\/g, '/')).replace(/\\/g, '/');

                            if (fileName.startsWith(logFolder) && existsSync(fileName)) {
                                const stat = lstatSync(fileName);
                                // if a file is an archive
                                if (fileName.toLowerCase().endsWith('.gz')) {
                                    // try to not process to big files
                                    if (stat.size > 1024 * 1024 /* || !existsSync('/dev/null')*/) {
                                        res.header('Content-Type', 'application/gzip');
                                        res.sendFile(fileName);
                                    } else {
                                        try {
                                            this.unzipFile(fileName, readFileSync(fileName), res);
                                        } catch (e) {
                                            res.header('Content-Type', 'application/gzip');
                                            res.sendFile(fileName);
                                            this.adapter.log.error(
                                                `Cannot extract file ${fileName}: ${(e as Error).toString()}`,
                                            );
                                        }
                                    }
                                } else if (stat.size > 2 * 1024 * 1024) {
                                    res.header('Content-Type', 'text/plain');
                                    res.sendFile(fileName);
                                } else {
                                    res.header('Content-Type', 'text/html');
                                    res.send(this.decorateLogFile(fileName));
                                }

                                return;
                            }
                        }
                    }

                    res.status(404).send(this.get404Page('File %s not found', fileName));
                }
            });

            if (this.settings.tmpPathAllow && this.settings.tmpPath) {
                this.server.app.use('/tmp/', express.static(this.settings.tmpPath, { maxAge: 0 }));
                this.server.app.use(
                    fileUpload({
                        useTempFiles: true,
                        tempFileDir: this.settings.tmpPath,
                    }),
                );
                this.server.app.post('/upload', (req: Request, res: Response): void => {
                    if (!req.files) {
                        res.status(400).send('No files were uploaded.');
                        return;
                    }

                    // The name of the input field (i.e. "sampleFile") is used to retrieve the uploaded file
                    let myFile: fileUpload.UploadedFile | undefined;
                    // take the first non-empty file
                    for (const file of Object.values(req.files)) {
                        if (file) {
                            myFile = file as fileUpload.UploadedFile;
                            break;
                        }
                    }

                    if (myFile) {
                        if (myFile.data && myFile.data.length > 600 * 1024 * 1024) {
                            res.header('Content-Type', 'text/plain');
                            res.status(500).send('File is too big. (Max 600MB)');
                            return;
                        }
                        // Use the mv() method to place the file somewhere on your server
                        myFile.mv(`${this.settings.tmpPath}/restore.iob`, err => {
                            if (err) {
                                res.status(500).send(escapeHtml(typeof err === 'string' ? err : JSON.stringify(err)));
                            } else {
                                res.header('Content-Type', 'text/plain');
                                res.status(200).send('File uploaded!');
                            }
                        });
                    } else {
                        res.header('Content-Type', 'text/plain');
                        res.status(500).send('File not uploaded');
                    }
                });
            }

            // Endpoint to upload adapter .tgz files for installation
            const adapterUploadTmpDir = this.settings.tmpPath || tmpdir();
            this.server.app.post(
                '/upload-adapter',
                fileUpload({ useTempFiles: true, tempFileDir: adapterUploadTmpDir }) as any,
                (req: Request, res: Response): void => {
                    if (!req.files) {
                        res.status(400).json({ error: 'No files were uploaded.' });
                        return;
                    }

                    let myFile: fileUpload.UploadedFile | undefined;
                    for (const file of Object.values(req.files)) {
                        if (file) {
                            myFile = file as fileUpload.UploadedFile;
                            break;
                        }
                    }

                    if (!myFile) {
                        res.status(400).json({ error: 'File not uploaded' });
                        return;
                    }

                    if (myFile.data && myFile.data.length > 600 * 1024 * 1024) {
                        res.status(413).json({ error: 'File is too big. (Max 600MB)' });
                        return;
                    }

                    const originalName = myFile.name || 'adapter.tgz';
                    if (!originalName.toLowerCase().endsWith('.tgz')) {
                        res.status(400).json({ error: 'Only .tgz files are allowed' });
                        return;
                    }

                    // Sanitize filename to prevent path traversal
                    const sanitizedName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
                    const targetPath = `${adapterUploadTmpDir}/${sanitizedName}`;

                    myFile.mv(targetPath, err => {
                        if (err) {
                            res.status(500).json({
                                error: escapeHtml(typeof err === 'string' ? err : JSON.stringify(err)),
                            });
                        } else {
                            res.json({ filePath: targetPath, fileName: sanitizedName });
                        }
                    });
                },
            );

            if (!existsSync(this.wwwDir)) {
                this.server.app.use('/', (_req: Request, res: Response): void => {
                    res.header('Content-Type', 'text/plain');
                    res.status(404).send(
                        'This adapter cannot be installed directly from GitHub.<br>You must install it from npm.<br>Write for that <i>"npm install iobroker.admin"</i> in according directory.',
                    );
                });
            } else {
                this.server.app.get('/empty.html', (_req: Request, res: Response): void => {
                    res.status(200).send('');
                });

                this.server.app.get('/index.html', async (_req: Request, res: Response): Promise<void> => {
                    this.indexHTML ||= await this.prepareIndex('/index.html');
                    res.header('Content-Type', 'text/html');
                    res.header('Cache-Control', 'no-cache');
                    res.status(200).send(this.indexHTML);
                });

                this.server.app.get('/', async (_req: Request, res: Response): Promise<void> => {
                    this.indexHTML ||= await this.prepareIndex('/index.html');
                    res.header('Content-Type', 'text/html');
                    res.header('Cache-Control', 'no-cache');
                    res.status(200).send(this.indexHTML);
                });

                this.server.app.use(
                    '/',
                    express.static(this.wwwDir, {
                        setHeaders: (res, filePath): void => {
                            res.setHeader('Cache-Control', getCacheControl(filePath));
                        },
                    }),
                );
            }

            // reverse proxy with url rewrite for couchdb attachments in <adapter-name>.admin
            this.server.app.use('/adapter/', (req: Request, res: Response): void => {
                // Example: /example/?0&attr=1
                let url: string;
                try {
                    url = decodeURIComponent(req.url);
                } catch {
                    // ignore
                    url = req.url;
                }

                // sanitize url

                // add index.html
                url = url.replace(/\/($|\?|#)/, '/index.html$1');

                // Read config files for admin from /adapters/admin/admin/...
                if (url.startsWith(`/${this.adapter.name}/`)) {
                    url = url.replace(`/${this.adapter.name}/`, this.dirName);
                    // important: Linux does not normalize "\" but readFile accepts it as '/'
                    url = normalize(url.replace(/\?.*/, '').replace(/\\/g, '/')).replace(/\\/g, '/');

                    if (url.startsWith(this.dirName)) {
                        try {
                            if (existsSync(url)) {
                                res.contentType(getMimeType(url) || 'text/javascript');
                                createReadStream(url)
                                    .on('error', () => {
                                        // e.g. a directory (EISDIR): without a listener this would crash the adapter
                                        if (res.headersSent) {
                                            res.end();
                                        } else {
                                            res.status(404).send(this.get404Page('File not found'));
                                        }
                                    })
                                    .pipe(res);
                            } else {
                                res.status(404).send(this.get404Page('File not found'));
                            }
                        } catch (e) {
                            res.status(404).send(this.get404Page('File not found: %s', JSON.stringify(e)));
                        }
                    } else {
                        res.status(404).send(this.get404Page('File %s not found', url));
                    }
                    return;
                }

                const parts = url.split('/');
                // Skip first /
                parts.shift();
                // Get ID
                const adapterName = parts.shift();
                const id = `${adapterName}.admin`;
                url = parts.join('/');
                const pos = url.indexOf('?');
                let _instance = 0;
                if (pos !== -1) {
                    _instance = parseInt(url.substring(pos + 1), 10) || 0;
                    url = url.substring(0, pos);
                }

                if (this.settings.accessLimit) {
                    if (url === 'index.html' || url === 'index_m.html') {
                        const anyConfig = this.settings.accessAllowedConfigs.includes(`${adapterName}.${_instance}`);
                        if (!anyConfig) {
                            res.contentType('text/html');
                            res.status(403).send('You are not allowed to access this page');
                            return;
                        }
                    }
                    if (url === 'tab.html' || url === 'tab_m.html') {
                        const anyTabs = this.settings.accessAllowedTabs.includes(`${adapterName}.${_instance}`);
                        if (!anyTabs) {
                            res.contentType('text/html');
                            res.status(403).send('You are not allowed to access this page');
                            return;
                        }
                    }
                }

                // this.adapter.readFile is sanitized
                this.adapter.readFile(id, url, null, (err, buffer, mimeType): void => {
                    if (!buffer || err) {
                        res.contentType('text/html');
                        res.status(404).send(this.get404Page('File %s not found', url));
                    } else {
                        if (mimeType) {
                            res.contentType(mimeType);
                        } else {
                            try {
                                const _mimeType = getMimeType(url);
                                res.contentType(_mimeType || 'text/javascript');
                            } catch {
                                res.contentType('text/javascript');
                            }
                        }
                        res.set('Cache-Control', getCacheControl(url));
                        res.send(this.withInfoJs(url, buffer));
                    }
                });
            });

            // reverse proxy with url rewrite for couchdb attachments in <adapter-name>
            this.server.app.use('/files/', async (req: Request, res: Response): Promise<void> => {
                // Example: /vis.0/main/img/image.png
                let url: string;
                try {
                    url = decodeURIComponent(req.url);
                } catch {
                    // ignore
                    url = req.url;
                }

                // add index.html
                url = url.replace(/\/($|\?|#)/, '/index.html$1');

                const parts = url.split('/');
                // Skip first /files
                parts.shift();
                // Get ID
                const adapterName = parts.shift() || '';
                url = parts.join('/');
                const pos = url.indexOf('?');
                let _instance = 0;
                if (pos !== -1) {
                    _instance = parseInt(url.substring(pos + 1), 10) || 0;
                    url = url.substring(0, pos);
                }

                if (this.settings.accessLimit) {
                    if (url === 'index.html' || url === 'index_m.html') {
                        const anyConfig = this.settings.accessAllowedConfigs.includes(`${adapterName}.${_instance}`);
                        if (!anyConfig) {
                            res.contentType('text/html');
                            res.status(403).send('You are not allowed to access this page');
                            return;
                        }
                    }
                    if (url === 'tab.html' || url === 'tab_m.html') {
                        const anyTabs = this.settings.accessAllowedTabs.includes(`${adapterName}.${_instance}`);
                        if (!anyTabs) {
                            res.contentType('text/html');
                            res.status(403).send('You are not allowed to access this page');
                            return;
                        }
                    }
                }

                try {
                    if (await this.adapter.fileExists(adapterName, url)) {
                        const { mimeType, file } = await this.adapter.readFileAsync(adapterName, url);

                        // special case for svg stored into logo.png
                        if (url.endsWith('.png') && file && file.length < 30000) {
                            const str = file.toString('utf8');
                            if (str.startsWith('<svg') || str.startsWith('<xml') || str.startsWith('<?xml')) {
                                // it is svg
                                res.contentType('image/svg+xml');
                                res.send(str);
                                return;
                            }
                            res.contentType('image/png');
                        } else {
                            res.contentType(mimeType || 'text/javascript');
                        }

                        if (adapterName === this.adapter.namespace && url.startsWith('zip/')) {
                            // special files, that can be read-only one time
                            this.adapter.unlink(adapterName, url, (): void => {});
                        }

                        res.send(file);
                    } else {
                        const filesOfDir = await readFolderRecursive(this.adapter, adapterName, url);

                        // archiver 8 is ESM-only, so it cannot be `require`d from this CommonJS
                        // build; it also replaced the former `archiver('zip')` factory with classes.
                        const { ZipArchive } = await import('archiver');
                        const archive = new ZipArchive({
                            zlib: { level: 9 },
                        });

                        for (const file of filesOfDir) {
                            archive.append(file.file, { name: file.name });
                        }

                        const zip: Buffer[] = [];

                        archive.on('data', chunk => zip.push(chunk));

                        await archive.finalize();

                        res.contentType('application/zip');
                        res.send(Buffer.concat(zip));
                    }
                } catch (e) {
                    this.adapter.log.warn(`Cannot read file ("${adapterName}"/"${url}"): ${(e as Error).message}`);
                    res.contentType('text/html');
                    res.status(404).send(this.get404Page('File %s not found', url));
                }
            });

            // handler for oauth2 redirects
            this.server.app.use('/oauth2_callbacks/', (req: Request, res: Response): void => {
                // extract instance from "http://localhost:8081/oauth2_callbacks/netatmo.0/?state=ABC&code=CDE"
                const [_instance, params] = req.url.split('?');
                const instance = _instance.replace(/^\//, '').replace(/\/$/, ''); // remove last and first "/" in "/netatmo.0/"

                // The route is reachable without a login, so only well-formed "<adapter>.<instance>"
                // targets are addressed instead of forwarding whatever stands in the path.
                if (!/^[a-z0-9][a-z0-9\-_]*\.\d+$/.test(instance)) {
                    res.status(404).send(this.get404Page('Invalid instance %s', instance));
                    return;
                }

                const query: Record<string, string | boolean | number> = {};
                // a callback without any parameter is not useful, but it must not throw either
                (params || '').split('&').forEach(param => {
                    if (!param) {
                        return;
                    }
                    const [key, value] = param.split('=');
                    query[key] = value === undefined ? true : value;
                    if (Number.isFinite(query[key])) {
                        query[key] = parseFloat(query[key] as string);
                    } else if (query[key] === 'true') {
                        query[key] = true;
                    } else if (query[key] === 'false') {
                        query[key] = false;
                    }
                });

                if ((query.timeout as number) > 30_000) {
                    query.timeout = 30_000;
                }

                let timeout: ioBroker.Timeout | undefined = this.adapter.setTimeout(
                    (): void => {
                        if (timeout) {
                            timeout = undefined;
                            let text = readFileSync(`${this.baseDir}/public/oauthError.html`).toString('utf8');
                            text = text.replace('%LANGUAGE%', this.systemLanguage);
                            text = text.replace('%ERROR%', 'TIMEOUT');
                            res.setHeader('Content-Type', 'text/html');
                            res.status(408).send(text);
                        }
                    },
                    (query.timeout as number) || 5_000,
                );

                this.adapter.sendTo(instance, 'oauth2Callback', query, result => {
                    const _result = result as { error?: string; result?: string };
                    if (timeout) {
                        this.adapter.clearTimeout(timeout);
                        timeout = undefined;
                        if (_result?.error) {
                            let text = readFileSync(`${this.baseDir}/public/oauthError.html`).toString('utf8');
                            text = text.replace('%LANGUAGE%', this.systemLanguage);
                            text = text.replace('%ERROR%', _result.error);
                            res.setHeader('Content-Type', 'text/html');
                            res.status(500).send(text);
                        } else {
                            let text = readFileSync(`${this.baseDir}/public/oauthSuccess.html`).toString('utf8');
                            text = text.replace('%LANGUAGE%', this.systemLanguage);
                            text = text.replace('%MESSAGE%', _result?.result || '');
                            res.setHeader('Content-Type', 'text/html');
                            res.status(200).send(text);
                        }
                    }
                });
            });

            try {
                const webserver = new WebServer({
                    app: this.server.app,
                    adapter: this.adapter,
                    secure: this.settings.secure,
                    acmeChallenge: this.settings.acmeChallenge,
                    http2: this.settings.http2 !== false,
                });
                // @ts-expect-error tbd
                this.server.server = await webserver.init();
            } catch (err) {
                this.adapter.log.error(`Cannot create web-server: ${(err as Error).toString()}`);
                this.adapter.terminate(EXIT_CODES.ADAPTER_REQUESTED_TERMINATION);
                return;
            }
            if (!this.server.server) {
                this.adapter.log.error(`Cannot create web-server`);
                this.adapter.terminate(EXIT_CODES.ADAPTER_REQUESTED_TERMINATION);
                return;
            }

            this.server.server.__server = this.server;
            this.instanceProxy.attach(this.server.server);
        } else {
            this.adapter.log.error('port missing');
            this.adapter.terminate('port missing', EXIT_CODES.ADAPTER_REQUESTED_TERMINATION);
            return;
        }

        const systemConfig = await this.adapter.getForeignObjectAsync('system.config');
        this.systemConfig = systemConfig || {};
        this.systemConfig.native ||= {};
        this.systemConfig.native.vendor ||= {};
        this.systemConfig.native.vendor.admin ||= {};
        this.systemConfig.native.vendor.admin.login ||= {};

        const uuidObj = await this.adapter.getForeignObjectAsync('system.meta.uuid');
        if (uuidObj?.native) {
            uuid = uuidObj.native.uuid;
        }

        if (this.server.server) {
            // keep a local reference, so the callbacks below do not have to re-check `this.server.server`
            const server = this.server.server;
            let serverListening = false;
            let serverPort: number;
            server.on('error', e => {
                if (e.toString().includes('EACCES') && serverPort <= 1024) {
                    this.adapter.log.error(
                        `node.js process has no rights to start server on the port ${serverPort}.\n` +
                            `Do you know that on linux you need special permissions for ports under 1024?\n` +
                            `You can call in shell following scrip to allow it for node.js: "iobroker fix"`,
                    );
                } else {
                    this.adapter.log.error(
                        `Cannot start server on ${this.settings.bind || '0.0.0.0'}:${serverPort}: ${e.toString()}`,
                    );
                }

                if (!serverListening) {
                    if (this.adapter.terminate) {
                        this.adapter.terminate(EXIT_CODES.ADAPTER_REQUESTED_TERMINATION);
                    } else {
                        process.exit(EXIT_CODES.ADAPTER_REQUESTED_TERMINATION);
                    }
                }
            });

            this.settings.port = parseInt(this.settings.port as unknown as string, 10) || 8081;
            serverPort = this.settings.port;

            if (!this.settings.disableMcp) {
                // Start MCP server
                this.mcpServer = new McpServer(
                    this.server.server,
                    {
                        defaultUser: this.settings.defaultUser,
                        auth: false,
                        language: systemConfig?.common.language,
                        // Open sessions and last access, shown in the GUI while an AI client uses ioBroker
                        activityStates: `${this.adapter.namespace}.info.mcp`,
                    },
                    this.adapter,
                    // Run as a web extension on admin's own web server: a minimal instance object puts
                    // the MCP routes under `/mcp/` and feeds the config via `native` (see McpServer).
                    {
                        _id: 'system.adapter.mcp',
                        native: {
                            defaultUser: this.settings.defaultUser,
                            auth: false,
                            language: systemConfig?.common.language,
                        } as unknown as McpConfig,
                    } as unknown as ioBroker.InstanceObject,
                    this.server.app,
                );
            }

            // 404 handler. Registered only here, after the MCP routes: Express tries the routes in the order
            // they were added, and a catch-all in front of them made `/mcp` unreachable.
            this.server.app?.use((req: Request, res: Response): void => {
                res.status(404).send(this.get404Page('File %s not found', req.url));
            });

            this.adapter.getPort(
                this.settings.port,
                !this.settings.bind || this.settings.bind === '0.0.0.0' ? undefined : this.settings.bind || undefined,
                port => {
                    serverPort = port;

                    // Start the web server
                    server.listen(
                        port,
                        !this.settings.bind || this.settings.bind === '0.0.0.0'
                            ? undefined
                            : this.settings.bind || undefined,
                        (): void => {
                            void this.adapter.setState('info.connection', true, true);

                            serverListening = true;
                            this.adapter.log.info(
                                `http${this.settings.secure ? 's' : ''} server listening on port ${port}`,
                            );
                            this.adapter.log.info(
                                `Use link "http${this.settings.secure ? 's' : ''}://127.0.0.1:${port}" to configure.`,
                            );

                            if (!this.adapter.config.doNotCheckPublicIP && !this.adapter.config.auth) {
                                this.checkTimeout = this.adapter.setTimeout(async (): Promise<void> => {
                                    this.checkTimeout = undefined;
                                    try {
                                        await checkPublicIP(this.settings.port, 'ioBroker', '/iobroker_check.html');
                                    } catch (e) {
                                        // this supported first from js-controller 5.0.
                                        this.adapter.sendToHost(
                                            `system.host.${this.adapter.host}`,
                                            'addNotification',
                                            {
                                                scope: 'system',
                                                category: 'securityIssues',
                                                message:
                                                    'Your admin instance is accessible from the internet without any protection. ' +
                                                    'Please enable authentication or disable the access from the internet.',
                                                instance: `system.adapter.${this.adapter.namespace}`,
                                            },
                                            (/* result */): void => {
                                                /* ignore */
                                            },
                                        );

                                        this.adapter.log.error((e as Error).toString());
                                    }
                                }, 1000);
                            }
                        },
                    );

                    if (typeof this.onReady === 'function') {
                        this.onReady(server, this.store, this.adapter);
                    }
                },
            );
        }
    }
}
