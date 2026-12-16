/**
 * The HTTPS server for the microphone of Mio. A browser gives the microphone only to a page of a secure origin: when
 * admin runs over plain HTTP, the health page asks for this server and opens its page (`voicePage.ts`) in a window of
 * its own. The server serves only that page, with the certificates of admin (the self-signed one of ioBroker if none
 * is chosen), and stops when nobody used it for a while.
 */
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { trackUsedPort } from '@iobroker/webserver';
import { voicePage } from './voicePage';

/** The server stops this long after the last request; an open page asks every minute */
export const VOICE_IDLE_MS = 15 * 60_000;

/** Where the page is */
export const VOICE_PATH = '/mio-voice';

interface VoiceConfig {
    bind?: string;
    certPublic?: string;
    certPrivate?: string;
    certChained?: string;
}

export class VoiceServer {
    private server: Server | null = null;
    private port = 0;
    private starting: Promise<number> | null = null;
    private idleTimer: NodeJS.Timeout | null = null;
    private stopTracking: (() => void) | null = null;

    constructor(private readonly adapter: ioBroker.Adapter) {}

    /**
     * Start the server on this port, if it does not run there already
     *
     * @param port the port from the settings of Mio
     * @returns the port it listens on
     */
    start(port: number): Promise<number> {
        if (this.server && this.port === port) {
            this.touch();
            return Promise.resolve(port);
        }
        if (this.starting) {
            return this.starting.then(running => (running === port ? running : this.start(port)));
        }
        this.starting = this.listen(port).finally(() => {
            this.starting = null;
        });
        return this.starting;
    }

    /** Stop the server */
    stop(): void {
        if (this.idleTimer) {
            clearTimeout(this.idleTimer);
            this.idleTimer = null;
        }
        if (this.server) {
            this.adapter.log.info(`Mio: the HTTPS page for the microphone on port ${this.port} stops`);
            this.server.close();
            this.server.closeAllConnections?.();
            this.server = null;
        }
        this.stopTracking?.();
        this.stopTracking = null;
        this.port = 0;
    }

    private async listen(port: number): Promise<number> {
        this.stop();
        const config = this.adapter.config as VoiceConfig;
        const [certificates] = await this.adapter.getCertificatesAsync(
            config.certPublic || 'defaultPublic',
            config.certPrivate || 'defaultPrivate',
            config.certChained || '',
        );
        if (!certificates?.key || !certificates.cert) {
            throw new Error('No certificate for HTTPS: check the certificates in the system settings');
        }
        const server = createServer(
            { key: certificates.key, cert: certificates.cert, ca: certificates.ca || undefined },
            (req, res) => this.handle(req, res),
        );
        await new Promise<void>((resolve, reject) => {
            server.once('error', (error: NodeJS.ErrnoException) =>
                reject(
                    new Error(
                        error.code === 'EADDRINUSE'
                            ? `Port ${port} is in use: choose another port for the microphone in the settings of Mio`
                            : error.message,
                    ),
                ),
            );
            server.listen(port, config.bind && config.bind !== '0.0.0.0' ? config.bind : undefined, () => resolve());
        });
        server.on('error', error => this.adapter.log.warn(`Mio: HTTPS page for the microphone: ${error.message}`));
        this.server = server;
        this.port = port;
        this.stopTracking = trackUsedPort(this.adapter, server);
        this.adapter.log.info(`Mio: the HTTPS page for the microphone listens on port ${port}`);
        this.touch();
        return port;
    }

    /** Somebody uses the server: it stops later */
    private touch(): void {
        if (this.idleTimer) {
            clearTimeout(this.idleTimer);
        }
        this.idleTimer = setTimeout(() => this.stop(), VOICE_IDLE_MS);
    }

    private handle(req: IncomingMessage, res: ServerResponse): void {
        const path = (req.url || '/').split('?')[0];
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { Allow: 'GET, HEAD' }).end();
            return;
        }
        this.touch();
        if (path === '/ping') {
            res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
            return;
        }
        if (path !== VOICE_PATH) {
            res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
            return;
        }
        const nonce = randomBytes(16).toString('base64');
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
            'Permissions-Policy': 'microphone=(self)',
            'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff',
        });
        res.end(req.method === 'HEAD' ? undefined : voicePage(nonce));
    }
}
