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
