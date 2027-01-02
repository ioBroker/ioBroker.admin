import type { AdminConnection } from '@iobroker/gui-components';

import { resolveLink } from './resolveLink';
import { getWebInstances } from './visuApp';

type Instances = Record<string, ioBroker.InstanceObject>;

const readInstances = (socket: AdminConnection): Promise<Instances> =>
    socket.getObjectViewSystem('instance', 'system.adapter.', 'system.adapter.\u9999');

/** The names of all adapters that have an instance */
export async function getAdaptersWithInstance(socket: AdminConnection): Promise<string[]> {
    const instances = await readInstances(socket);
    return [...new Set(Object.values(instances || {}).map(({ common }) => common.name))];
}

/** Web instances that let everybody in the network in, like `web.0` */
export async function getOpenWebInstances(socket: AdminConnection): Promise<string[]> {
    const instances = await readInstances(socket);
    return getWebInstances(Object.values(instances || {}))
        .filter(({ native }) => !native.auth)
        .map(({ _id }) => _id.replace('system.adapter.', ''));
}

/**
 * Address of the GUI that the adapter `devices` brings. It shows the devices without having to build anything.
 *
 * @param socket the admin connection
 * @returns the URL, or an empty string if there is no such instance, or no web instance that serves it
 */
export async function getDashboardUrl(socket: AdminConnection): Promise<string> {
    const instances = Object.values((await readInstances(socket)) || {});
    const devices = instances.find(({ common }) => common.name === 'devices' && common.enabled);
    if (!devices || !getWebInstances(instances).length) {
        return '';
    }
    const url = await resolveLink(
        socket,
        devices._id.replace('system.adapter.', ''),
        '%web_protocol%://%web_bind%:%web_port%/devices/index.html',
    );
    return url || '';
}
