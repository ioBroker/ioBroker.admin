import type { SocketSettings } from '@iobroker/socket-classes';

/**
 * Settings of the socket of admin, from the configuration of the instance
 *
 * @param config configuration of the admin instance
 * @param secret secret of the sessions
 */
export function getSocketSettings(config: ioBroker.AdapterConfig, secret: string): SocketSettings {
    return {
        language: config.language,
        defaultUser: config.defaultUser,
        ttl: config.ttl,
        secure: config.secure,
        auth: config.auth,
        port: config.port,
        secret,
        // the socket reads the option here: in the options of `start()` it only reaches passport, which is not used
        noBasicAuth: config.noBasicAuth,
    };
}

/**
 * Origins of web pages that may open a web socket to admin besides the pages from its own host name, or undefined if
 * every page may.
 *
 * Without the login, everybody who reaches admin is an administrator - so would be every web page that somebody in the
 * network opens, as a browser does not apply the same-origin rule to web sockets. With the login, such a page has no
 * access: the browser does not send it the cookie (`SameSite`).
 *
 * @param config configuration of the admin instance
 */
export function getAllowedOrigins(
    config: Pick<ioBroker.AdapterConfig, 'auth' | 'allowedOrigins'>,
): string[] | undefined {
    return config.auth ? undefined : (config.allowedOrigins || '').split(/[\s,;]+/).filter(origin => origin);
}
