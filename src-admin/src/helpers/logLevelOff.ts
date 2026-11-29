import semver from 'semver';

/**
 * First js-controller that knows the log level `off`. Older ones ignore it when it is set on the fly
 * and would pass it to the logger unchecked from the object, so admin does not offer it there.
 * The pre-releases of 8.0.0 count too: `off` came with js-controller#3627, before 8.0.0-beta.0.
 */
const LOG_LEVEL_OFF_CONTROLLER = '8.0.0-0';

/**
 * The js-controller of a host knows the log level `off` for instances
 *
 * @param version installed version of js-controller on the host (`common.installedVersion` of `system.host.<name>`)
 */
export function controllerKnowsLogLevelOff(version: string | null | undefined): boolean {
    const valid = semver.valid(version);
    return !!valid && semver.gte(valid, LOG_LEVEL_OFF_CONTROLLER);
}
