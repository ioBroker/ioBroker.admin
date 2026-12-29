/** Key of the card in `system.config.common.intro`, the list of the switched-off cards */
export const VISU_APP_CARD_ID = 'visuApp';

/** The code with passwords is shown so long */
export const VISU_APP_CODE_SECONDS = 20;

/** The parts of an AdminConnection this module uses, so it can be tested with a stub */
export interface VisuAppSocket {
    getObject: (id: string) => Promise<ioBroker.Object | null | undefined>;
    getState: (id: string) => Promise<ioBroker.State | null | undefined>;
    decrypt: (value: string) => Promise<string>;
    sendTo: (instance: string, command: string, data: any) => Promise<any>;
}

export interface VisuAppAccount {
    login: string;
    password: string;
    /** Instance the credentials come from, like `iot.0` */
    source: string;
}

export interface VisuAppOptions {
    /** All instances of the installation */
    instances: ioBroker.InstanceObject[];
    /** The web instance the app opens in the local network, null if there is none */
    web: ioBroker.InstanceObject | null;
    /** Instance of this admin, like `admin.0` */
    adminInstance: string;
    /** The address this admin was opened with */
    hostname: string;
    /** ioBroker user for the web instance, if it asks for a login */
    user?: string;
    password?: string;
}

export interface VisuAppCode {
    /** The text of the QR code */
    code: string;
    /** Local address for the user, like `http://192.168.1.10:8082` */
    localUrls: string[];
    /** The account for the access from outside, without its password. Null if there is none. */
    account: Omit<VisuAppAccount, 'password'> | null;
    /** Instances with an account whose password could not be read, like `cloud.0` */
    unreadable: string[];
    /** The code must not stay on the screen */
    hasPassword: boolean;
}

interface NetworkInterface {
    family: string | number;
    internal: boolean;
    address: string;
    netmask: string;
}

const IPV4 = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const PRIVATE_IPV4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
/** Networks that exist only inside the computer: containers and virtual machines */
const INTERNAL_NETWORK = /^(docker|br-|veth|virbr|vmnet|vboxnet|cni|flannel)|vEthernet|VirtualBox|VMware/i;

const shortId = (instance: ioBroker.InstanceObject): string => instance._id.replace('system.adapter.', '');

const isEnabled = (instance: ioBroker.InstanceObject, name: string): boolean =>
    !!instance?.common?.enabled && instance._id.startsWith(`system.adapter.${name}.`);

/** Web instances the app can open in the local network */
export function getWebInstances(instances: ioBroker.InstanceObject[]): ioBroker.InstanceObject[] {
    return instances
        .filter(instance => isEnabled(instance, 'web'))
        .sort((a, b) => a._id.localeCompare(b._id, undefined, { numeric: true }));
}

/** Instances with an account of iobroker.pro */
function getAccountInstances(instances: ioBroker.InstanceObject[]): ioBroker.InstanceObject[] {
    return ['iot', 'cloud'].flatMap(name =>
        instances.filter(instance => {
            if (!isEnabled(instance, name) || !instance.native) {
                return false;
            }
            const { useCredentials, server, credentialType, credentialId, login, pass } = instance.native;
            if (name === 'cloud') {
                // the app knows only iobroker.pro and signs in with login and password, not with the key
                if (useCredentials === false || (server && server !== 'iobroker.pro')) {
                    return false;
                }
                if (credentialType === 'manager') {
                    return !!credentialId;
                }
            }
            return !!login && !!pass;
        }),
    );
}

/** Whether there is anything to tell the app */
export function hasVisuAppData(instances: ioBroker.InstanceObject[]): boolean {
    return !!getWebInstances(instances).length || !!getAccountInstances(instances).length;
}

/** Base64 of a text with any characters: `btoa` alone throws on those beyond Latin-1 */
export function toBase64(text: string): string {
    let binary = '';
    new TextEncoder().encode(text).forEach(byte => (binary += String.fromCharCode(byte)));
    return btoa(binary);
}

/** The text of a code from the cloud adapter, which writes it as Latin-1. The app reads it in the same way. */
function fromBase64(base64: string): string {
    const binary = atob(base64);
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
    } catch {
        return binary;
    }
}

/**
 * Addresses of the web instance as `<ip>/<netmask>`. The iPhone app takes the first one, the Android app the first one
 * in its own network, so the most probable address must be the first.
 */
export async function getLocalAddresses(
    socket: VisuAppSocket,
    options: Pick<VisuAppOptions, 'web' | 'instances' | 'adminInstance' | 'hostname'>,
): Promise<string[]> {
    const { web, instances, adminInstance, hostname } = options;
    if (!web) {
        return [];
    }
    const bind: string = web.native.bind || '0.0.0.0';
    if (bind !== '0.0.0.0' && bind !== '::') {
        return bind === '127.0.0.1' || bind === '::1' || bind === 'localhost' ? [] : [bind];
    }

    const host = await socket.getObject(`system.host.${web.common.host}`);
    const interfaces: Record<string, NetworkInterface[]> = host?.native?.hardware?.networkInterfaces || {};
    const all = Object.keys(interfaces).flatMap(name =>
        (interfaces[name] || [])
            .filter(({ family, internal }) => (family === 'IPv4' || family === 4) && !internal)
            .map(({ address, netmask }) => ({ name, address, text: netmask ? `${address}/${netmask}` : address })),
    );
    let useful = all.filter(({ name, address }) => !INTERNAL_NETWORK.test(name) && !address.startsWith('169.254.'));
    useful = useful.length ? useful : all;
    // sort() keeps the order of the equal ones
    useful.sort((a, b) => Number(PRIVATE_IPV4.test(b.address)) - Number(PRIVATE_IPV4.test(a.address)));

    // This browser has reached the host with this address. In a container the host does not even know it.
    const admin = instances.find(({ _id }) => _id === `system.adapter.${adminInstance}`);
    if (IPV4.test(hostname) && PRIVATE_IPV4.test(hostname) && admin?.common.host === web.common.host) {
        const known = useful.find(({ address }) => address === hostname);
        useful = [
            known || { name: '', address: hostname, text: hostname },
            ...useful.filter(({ address }) => address !== hostname),
        ];
    }
    return useful.map(({ text }) => text);
}

/**
 * The account of the first iot or cloud instance whose password can be read
 *
 * @param socket connection to the admin
 * @param instances all instances
 */
async function readAccount(
    socket: VisuAppSocket,
    instances: ioBroker.InstanceObject[],
): Promise<{ account: VisuAppAccount | null; unreadable: string[] }> {
    const unreadable: string[] = [];
    // the cloud adapter refuses to make a code for a web instance with both login and https
    const web = getWebInstances(instances).find(({ native }) => !native.auth || !native.secure);
    for (const instance of getAccountInstances(instances)) {
        const source = shortId(instance);
        const native = instance.native;
        try {
            if (native.credentialType === 'manager') {
                // Only the instance may read the credential, and it answers with a whole code
                if ((await socket.getState(`system.adapter.${source}.alive`))?.val) {
                    const code = await socket.sendTo(source, 'qrCode', {
                        instance: web ? shortId(web) : '',
                        credentialType: 'manager',
                        credentialId: native.credentialId,
                    });
                    const parts =
                        typeof code === 'string' &&
                        /\|cu:(.*)\|cp:(.*)\|https:(?:true|false)\|/s.exec(fromBase64(code));
                    if (parts && parts[1] && parts[2]) {
                        return { account: { login: parts[1], password: parts[2], source }, unreadable };
                    }
                }
            } else {
                const password = await socket.decrypt(native.pass);
                if (password) {
                    return { account: { login: native.login, password, source }, unreadable };
                }
            }
        } catch (e) {
            console.warn(`Cannot read the password of ${source}: ${e as Error}`);
        }
        unreadable.push(source);
    }
    return { account: null, unreadable };
}

/**
 * Everything the app "ioBroker Visu" needs to reach this installation: the addresses in the local network and the
 * account of iobroker.pro for the access from outside.
 *
 * It is the format of the adapters iot, cloud and web. `lu` and `lp` (user and password of the web instance, encoded as
 * in a URL) are new: an app that does not know them ignores them and asks for the login.
 */
export async function buildVisuAppCode(socket: VisuAppSocket, options: VisuAppOptions): Promise<VisuAppCode> {
    const { web, instances, user, password } = options;
    const [addresses, { account, unreadable }] = await Promise.all([
        getLocalAddresses(socket, options),
        readAccount(socket, instances),
    ]);
    const secure = !!web?.native.secure;
    const auth = !!web?.native.auth;
    const port = web?.native.port || '';

    let text =
        `iotConfig|port:${port}|ips:${addresses.join(',')}|cu:${account?.login || ''}` +
        `|cp:${account?.password || ''}|https:${secure}|auth:${auth}`;
    const withLogin = auth && !!user && !!password;
    if (withLogin) {
        text += `|lu:${encodeURIComponent(user)}|lp:${encodeURIComponent(password)}`;
    }

    return {
        code: toBase64(text),
        localUrls: addresses.map(address => `http${secure ? 's' : ''}://${address.split('/')[0]}:${port}`),
        account: account ? { login: account.login, source: account.source } : null,
        unreadable,
        hasPassword: !!account || withLogin,
    };
}
