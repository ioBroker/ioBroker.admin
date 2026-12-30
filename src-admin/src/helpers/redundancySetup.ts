/**
 * Setup of a redundant pair
 *
 * js-controller (feature `CONTROLLER_REDUNDANCY`) tells with `redundancySetupInfo` what a host has for it, checks with
 * `redundancyCheckAddresses` who answers, and writes the settings with `redundancySetup`. The service that moves the
 * shared address needs the rights of root, so the user has to install it with a command.
 */

/** Feature of js-controller: the host commands for the setup */
export const FEATURE_REDUNDANCY = 'CONTROLLER_REDUNDANCY';

/** A network card of the host */
export interface NetworkCard {
    /** Name of the interface, e.g. `eth0` */
    name: string;
    kind: 'ethernet' | 'usb' | 'wifi' | 'thunderbolt' | 'virtual';
    /** Whether a cable is plugged in and the other end works, null if this is not known */
    isConnected: boolean | null;
    /** Mbit/s, null if it is not known */
    speed: number | null;
    /** Its IPv4 addresses. `isDynamic`: it is from the router, so it could change */
    addresses: { address: string; prefixLength: number; isDynamic: boolean }[];
    /** It leads to the router */
    isDefault: boolean;
}

/** A serial port of the host */
export interface SerialPort {
    port: string;
    /** Name of the device if the path is a link to it, e.g. `ttyAMA0` */
    device: string;
    /** Linux writes its messages to it, so it cannot be used */
    isConsole: boolean;
    /** Whether it is the one on the pins 8 and 10 of a Raspberry Pi */
    isOnPins: boolean;
    /** The instances that use it already, e.g. `zigbee.0` */
    usedBy: string[];
}

/** Settings of a pair on one of its hosts */
export interface PairSettings {
    sharedAddress: string;
    router: string;
    main: { address: string; partner: string };
    direct?: { address: string; partner: string };
    serial?: { port: string };
}

/** Answer of `redundancySetupInfo` */
export interface SetupInfo {
    hostname: string;
    /** Why the host cannot belong to a pair yet */
    problems: { type: 'platform' | 'systemd' | 'programs' | 'database'; text: string }[];
    cards: NetworkCard[];
    router: string | null;
    /** What sets up the network */
    networkManager: 'NetworkManager' | 'netplan' | 'systemd-networkd' | 'dhcpcd' | 'ifupdown' | null;
    /** Whether the service is installed */
    service: 'missing' | 'outdated' | 'installed';
    /** The pair the host belongs to */
    pair: PairSettings | null;
    /** The pair the host has belonged to, if the user has ended it and this host goes on with the shared address */
    endedPair?: PairSettings | null;
    serialPorts: SerialPort[];
}

/** Answer of `redundancySetup` */
export interface SetupResult {
    commands: string[];
    /** The command for the other host, null on the host that joins */
    joinCommand: string | null;
}

/** The second connection */
export type LineType = 'network' | 'serial' | 'none';

/** What the user has entered */
export interface SetupValues {
    /** This host gets the data of the other one */
    join: boolean;
    /** The devices use this address */
    shared: string;
    /** Address of this host in the main network */
    address: string;
    /** Address of the other host in the main network */
    partner: string;
    router: string;
    line: LineType;
    /** The network card for the second connection */
    directCard: string;
    /** Address of this host on it */
    direct: string;
    directPartner: string;
    serial: string;
    /** Only to join: name and key of the other host */
    hostname: string;
    key: string;
}

/** What is wrong with a field: the text to translate and its arguments */
export type SetupError = [text: string, ...args: string[]];

/** Length of the network prefix for the second connection */
const DIRECT_PREFIX = 24;
/** Networks for the second connection. The second one if the main network already is the first one */
const DIRECT_NETWORKS = ['10.10.10.', '172.31.255.'];

/**
 * Get the four bytes of an address
 *
 * @param address the address
 * @returns null if it is not an IPv4 address
 */
function parseAddress(address: string): number[] | null {
    const parts = address.split('.');
    const bytes = parts.map(Number);
    const isValid =
        parts.length === 4 && parts.every(part => /^\d{1,3}$/.test(part)) && bytes.every(byte => byte < 256);
    return isValid ? bytes : null;
}

/**
 * Whether a text is an IPv4 address
 *
 * @param text the text
 */
export function isAddress(text: string): boolean {
    return !!parseAddress(text);
}

/**
 * Whether an address is in the network of another one
 *
 * @param address the address
 * @param network the other address
 * @param prefixLength length of its network prefix
 */
export function isInNetwork(address: string, network: string, prefixLength: number): boolean {
    const [own, other] = [address, network].map(text =>
        parseAddress(text)
            ?.map(byte => byte.toString(2).padStart(8, '0'))
            .join(''),
    );
    return !!own && !!other && own.slice(0, prefixLength) === other.slice(0, prefixLength);
}

/**
 * Get the shared address this host has already. It can also be from a pair that has ended
 *
 * @param info what the host has
 */
function getHeldAddress(info: SetupInfo): string | undefined {
    return (info.pair ?? info.endedPair)?.sharedAddress.split('/')[0];
}

/** All addresses this host can use in the main network, with the card they belong to */
export function getMainAddresses(
    info: SetupInfo,
): { card: NetworkCard; address: string; prefixLength: number; isDynamic: boolean }[] {
    const shared = getHeldAddress(info);
    return info.cards.flatMap(card =>
        card.addresses.filter(({ address }) => address !== shared).map(entry => ({ card, ...entry })),
    );
}

/**
 * Get the network cards that can be used for the second connection
 *
 * @param info what the host has
 * @param values what the user has entered
 * @param values.address address of this host in the main network
 */
export function getDirectCards(info: SetupInfo, { address }: Pick<SetupValues, 'address'>): NetworkCard[] {
    return info.cards.filter(
        ({ kind, addresses }) => kind !== 'virtual' && !addresses.some(entry => entry.address === address),
    );
}

/**
 * Propose addresses for the second connection
 *
 * @param info what the host has
 * @param values what the user has entered
 * @param values.address address of this host in the main network
 * @param values.directPartner address of the other host on the second connection
 * @param card the network card
 */
export function proposeDirect(
    info: SetupInfo,
    { address, directPartner }: Pick<SetupValues, 'address' | 'directPartner'>,
    card: NetworkCard | undefined,
): Pick<SetupValues, 'direct' | 'directPartner'> {
    const main = getMainAddresses(info).find(entry => entry.address === address);
    const isFree = (other: string): boolean => !main || !isInNetwork(other, main.address, main.prefixLength);
    const own = card?.addresses.find(entry => isFree(entry.address));
    if (own) {
        const [, start, end] = /^(.*\.)(\d+)$/.exec(own.address)!;
        return { direct: own.address, directPartner: directPartner || `${start}${end === '1' ? 2 : 1}` };
    }
    const network = DIRECT_NETWORKS.find(start => isFree(`${start}1`)) ?? DIRECT_NETWORKS[0];
    return { direct: `${network}1`, directPartner: `${network}2` };
}

/**
 * Get what the fields show at the start
 *
 * @param info what the host has
 */
export function getInitialValues(info: SetupInfo): SetupValues {
    const pair = info.pair ?? info.endedPair;
    const addresses = getMainAddresses(info);
    const values: SetupValues = {
        join: false,
        shared: '',
        address: (addresses.find(({ card }) => card.isDefault) ?? addresses[0])?.address ?? '',
        partner: '',
        router: info.router ?? '',
        line: 'network',
        directCard: '',
        direct: '',
        directPartner: '',
        serial: '',
        hostname: '',
        key: '',
    };
    if (pair) {
        const { main, direct, serial } = pair;
        const directCard = info.cards.find(card => card.addresses.some(({ address }) => address === direct?.address));
        return {
            ...values,
            shared: pair.sharedAddress.split('/')[0],
            address: main.address,
            partner: main.partner,
            router: pair.router,
            line: serial ? 'serial' : direct ? 'network' : 'none',
            directCard: directCard?.name ?? '',
            direct: direct?.address ?? '',
            directPartner: direct?.partner ?? '',
            serial: serial?.port ?? '',
        };
    }
    const card = proposeCard(getDirectCards(info, values));
    return { ...values, directCard: card?.name ?? '', ...proposeDirect(info, values, card) };
}

/**
 * Propose a network card for the second connection
 *
 * @param cards the ones that can be used
 */
function proposeCard(cards: NetworkCard[]): NetworkCard | undefined {
    // the one with a cable is most likely the right one, a WLAN is not
    const wired = cards.filter(({ kind }) => kind !== 'wifi');
    return wired.find(({ isConnected }) => isConnected) ?? wired[0];
}

/**
 * Get the serial port on the pins of a Raspberry Pi. Another one is not proposed, as it can be the stick of an adapter
 *
 * @param info what the host has
 */
export function getPinsPort(info: SetupInfo): string | undefined {
    return info.serialPorts.find(({ isOnPins }) => isOnPins)?.port;
}

/**
 * Get why a serial port cannot be used
 *
 * @param port the port
 * @returns null if it can be used
 */
export function getPortProblem(port: SerialPort): SetupError | null {
    if (port.isConsole) {
        return ['Linux uses the serial port %s for a login. Switch this off first', port.port];
    }
    return port.usedBy.length ? ['%s already uses the serial port %s', port.usedBy.join(', '), port.port] : null;
}

/**
 * Choose what was plugged in after the dialog was opened, and forget a card that is gone
 *
 * @param info what the host has now
 * @param values what the user has entered
 */
export function updateValues(info: SetupInfo, values: SetupValues): SetupValues {
    const next = { ...values };
    if (values.line === 'serial' && !values.serial) {
        next.serial = getPinsPort(info) ?? '';
    }
    const cards = getDirectCards(info, values);
    if (!cards.some(({ name }) => name === values.directCard)) {
        const card = proposeCard(cards);
        next.directCard = card?.name ?? '';
        // the addresses of a second host are in the command of the first one
        if (card?.addresses.length && !values.join) {
            Object.assign(next, proposeDirect(info, { ...values, directPartner: '' }, card));
        }
    }
    return next;
}

/**
 * Read the command the first host has shown for this one
 *
 * @param text what the user has pasted
 * @param info what this host has
 * @returns null if it is not such a command
 */
export function parseJoinCommand(text: string, info: SetupInfo): SetupValues | null {
    const options = Object.fromEntries(
        [...text.matchAll(/--([a-z-]+)[=\s]+([^-\s]\S*)/g)].map(([, name, value]) => [name, value]),
    ) as Record<string, string | undefined>;
    const { shared, address, partner, router, direct, serial, hostname, key } = options;
    if (!/\s--join(\s|$)/.test(text) || !shared || !address || !partner || !router || !hostname || !key) {
        return null;
    }
    const directCard = info.cards.find(card => card.addresses.some(entry => entry.address === direct));
    return {
        join: true,
        shared,
        address,
        partner,
        router,
        line: serial ? 'serial' : direct ? 'network' : 'none',
        directCard: (directCard ?? proposeCard(getDirectCards(info, { address })))?.name ?? '',
        direct: direct ?? '',
        directPartner: options['direct-partner'] ?? '',
        // the port can have another name here
        serial:
            serial && !info.serialPorts.some(({ port }) => port === serial)
                ? (getPinsPort(info) ?? serial)
                : (serial ?? ''),
        hostname,
        key,
    };
}

/**
 * Check the addresses in the main network
 *
 * @param info what the host has
 * @param values what the user has entered
 * @returns what is wrong, per field
 */
export function checkMain(info: SetupInfo, values: SetupValues): Partial<Record<keyof SetupValues, SetupError>> {
    const { partner, router } = values;
    const [shared] = values.shared.split('/');
    const errors: Partial<Record<keyof SetupValues, SetupError>> = {};
    const own = getMainAddresses(info).find(({ address }) => address === values.address);
    if (!own) {
        errors.address = values.address
            ? ['This host does not have the address %s', values.address]
            : ['This host has no address in the network'];
        return errors;
    }
    const network = `${own.address}/${own.prefixLength}`;
    for (const [name, address] of Object.entries({ shared, partner, router }) as [keyof SetupValues, string][]) {
        if (!isAddress(address)) {
            errors[name] = address ? ['This is not an IPv4 address'] : ['Please enter an address'];
        } else if (!isInNetwork(address, own.address, own.prefixLength)) {
            errors[name] = ['It has to be in the network of %s', network];
        } else if (address === own.address) {
            errors[name] = ['This host has this address already'];
        }
    }
    if (!errors.shared && !errors.partner && shared === partner) {
        errors.shared = ['It has to be another address than the ones of the hosts'];
    }
    if (!errors.router && (router === shared || router === partner)) {
        errors.router = ['It has to be another address than the ones of the hosts'];
    }
    return errors;
}

/**
 * Check the second connection
 *
 * @param info what the host has
 * @param values what the user has entered
 * @returns what is wrong, per field
 */
export function checkLine(info: SetupInfo, values: SetupValues): Partial<Record<keyof SetupValues, SetupError>> {
    const { line, direct, directPartner, serial, address } = values;
    const errors: Partial<Record<keyof SetupValues, SetupError>> = {};
    if (line === 'serial') {
        if (!serial.startsWith('/dev/')) {
            errors.serial = ['Please choose a port'];
        }
        return errors;
    }
    if (line === 'none') {
        return errors;
    }
    const own = getMainAddresses(info).find(entry => entry.address === address);
    for (const [name, value] of [
        ['direct', direct],
        ['directPartner', directPartner],
    ] as const) {
        if (!isAddress(value)) {
            errors[name] = value ? ['This is not an IPv4 address'] : ['Please enter an address'];
        } else if (own && isInNetwork(value, own.address, own.prefixLength)) {
            // Linux would send everything through one of both cards
            errors[name] = ['It has to be in another network than %s', `${own.address}/${own.prefixLength}`];
        }
    }
    if (!errors.direct && !errors.directPartner) {
        if (direct === directPartner) {
            errors.directPartner = ['Both hosts need different addresses'];
        } else if (!isInNetwork(directPartner, direct, DIRECT_PREFIX)) {
            errors.directPartner = ['It has to be in the network of %s', `${direct}/${DIRECT_PREFIX}`];
        }
    }
    return errors;
}

/**
 * Whether this host already has its address for the second connection
 *
 * @param info what the host has
 * @param values what the user has entered
 * @param values.direct address of this host on the second connection
 */
export function hasDirectAddress(info: SetupInfo, { direct }: Pick<SetupValues, 'direct'>): boolean {
    return info.cards.some(({ addresses }) => addresses.some(({ address }) => address === direct));
}

/**
 * Get the commands that give a network card its address for the second connection, so that it stays after a restart
 *
 * @param manager what sets up the network of the host
 * @param card name of the card
 * @param address the address
 * @returns the commands. If it is not known what sets up the network, the address is gone after a restart
 */
export function getAddressCommands(manager: SetupInfo['networkManager'], card: string, address: string): string[] {
    const full = `${address}/${DIRECT_PREFIX}`;
    const write = (file: string, lines: string[], options = ''): string =>
        `printf '${lines.join('\\n')}\\n' | sudo tee ${options}${file}`;
    switch (manager) {
        case 'NetworkManager':
            return [
                `sudo nmcli connection add type ethernet ifname ${card} con-name iobroker-direct ipv4.method manual ipv4.addresses ${full} ipv6.method disabled`,
                'sudo nmcli connection up iobroker-direct',
            ];
        case 'netplan': {
            const file = '/etc/netplan/90-iobroker-direct.yaml';
            const lines = [
                'network:',
                '  version: 2',
                '  ethernets:',
                `    ${card}:`,
                '      optional: true',
                `      addresses: [${full}]`,
            ];
            return [write(file, lines), `sudo chmod 600 ${file}`, 'sudo netplan apply'];
        }
        case 'systemd-networkd':
            return [
                write('/etc/systemd/network/10-iobroker-direct.network', [
                    '[Match]',
                    `Name=${card}`,
                    '',
                    '[Network]',
                    `Address=${full}`,
                ]),
                'sudo networkctl reload',
            ];
        case 'dhcpcd':
            return [
                write('/etc/dhcpcd.conf', ['', `interface ${card}`, `static ip_address=${full}`, 'nogateway'], '-a '),
                'sudo systemctl restart dhcpcd',
            ];
        case 'ifupdown':
            return [
                write('/etc/network/interfaces.d/iobroker-direct', [
                    `allow-hotplug ${card}`,
                    `iface ${card} inet static`,
                    `    address ${full}`,
                ]),
                `sudo ifup ${card}`,
            ];
        default:
            return [`sudo ip address add ${full} dev ${card}`, `sudo ip link set ${card} up`];
    }
}

/**
 * Get the addresses to look for before the setup
 *
 * @param values what the user has entered
 */
export function getAddressesToCheck(values: SetupValues): string[] {
    return [
        values.router,
        values.address,
        values.partner,
        values.shared.split('/')[0],
        ...(values.line === 'network' ? [values.directPartner] : []),
    ];
}

/** Answer of `redundancyCheckAddresses` */
export interface AddressCheck {
    /** Which addresses answer */
    answers: Record<string, boolean>;
    /**
     * Hardware addresses of the devices that share an address: the other ones for an address of this host, otherwise all.
     * Empty without a conflict, and missing if this host could not find it out or js-controller is older
     */
    conflicts?: Record<string, string[]>;
}

/** Result of a check: `error` has to be repaired first */
export interface SetupCheck {
    severity: 'success' | 'warning' | 'error';
    /** The text to translate and its arguments */
    text: SetupError;
}

/**
 * Say what the check has found
 *
 * @param info what the host has
 * @param values what the user has entered
 * @param found what js-controller has found out about the addresses
 */
export function getChecks(info: SetupInfo, values: SetupValues, found: AddressCheck): SetupCheck[] {
    const { address, partner, router, line, directPartner, serial } = values;
    const { answers, conflicts = {} } = found;
    const [shared] = values.shared.split('/');
    const checks: SetupCheck[] = [
        answers[router]
            ? { severity: 'success', text: ['The router %s answers', router] }
            : { severity: 'error', text: ['The router %s does not answer. Without it no host can take over', router] },
        answers[partner]
            ? { severity: 'success', text: ['The other host %s answers', partner] }
            : { severity: 'warning', text: ['The other host %s does not answer yet', partner] },
    ];
    // missing if this host could not find it out
    if (conflicts[address]) {
        checks.push(
            conflicts[address].length
                ? {
                      severity: 'warning',
                      text: [
                          'Another device uses the address %s of this host too: %s. Give that device another address, otherwise the hosts do not find each other reliably.',
                          address,
                          conflicts[address].join(', '),
                      ],
                  }
                : { severity: 'success', text: ['No other device uses the address %s of this host', address] },
        );
    }
    if (conflicts[partner]?.length) {
        checks.push({
            severity: 'warning',
            text: [
                'Two devices use the address %s of the other host: %s. Give the wrong one another address, otherwise the hosts do not find each other reliably.',
                partner,
                conflicts[partner].join(', '),
            ],
        });
    }
    const isOwnPair = getHeldAddress(info) === shared;
    if (values.join) {
        // the first host may work with it already
        checks.push(
            answers[shared]
                ? { severity: 'success', text: ['The first host uses the shared address %s', shared] }
                : {
                      severity: 'warning',
                      text: ['Nobody uses the shared address %s yet. Set up the first host first', shared],
                  },
        );
    } else if (!isOwnPair) {
        checks.push(
            answers[shared]
                ? { severity: 'error', text: ['Another device already uses the shared address %s', shared] }
                : { severity: 'success', text: ['The shared address %s is free', shared] },
        );
    }
    if (line === 'none') {
        checks.push({
            severity: 'warning',
            text: ['There is no second connection, so a broken switch looks like a failed host'],
        });
    } else if (line === 'serial') {
        const port = info.serialPorts.find(entry => entry.port === serial);
        const problem = port && getPortProblem(port);
        checks.push(
            !port
                ? { severity: 'warning', text: ['This host does not have the serial port %s yet', serial] }
                : problem
                  ? { severity: 'error', text: problem }
                  : { severity: 'success', text: ['The serial port %s can be used', serial] },
        );
    } else if (!hasDirectAddress(info, values)) {
        checks.push({ severity: 'warning', text: ['This host does not have the address %s yet', values.direct] });
    } else {
        checks.push(
            answers[directPartner]
                ? { severity: 'success', text: ['The second connection to %s works', directPartner] }
                : {
                      severity: 'warning',
                      text: ['The other host does not answer on the second connection yet: %s', directPartner],
                  },
        );
    }
    return checks;
}

/**
 * Get the message for `redundancySetup`
 *
 * @param values what the user has entered
 */
export function getSetupMessage(values: SetupValues): Record<string, string | boolean> {
    const { join, shared, address, partner, router, line, direct, directPartner, serial, hostname, key } = values;
    return {
        shared,
        address,
        partner,
        router,
        ...(line === 'network' && { direct, directPartner }),
        ...(line === 'serial' && { serial }),
        ...(join && { join, hostname, key }),
    };
}
