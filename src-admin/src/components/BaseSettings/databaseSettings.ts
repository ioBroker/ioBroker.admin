/**
 * The host and the port of a database in `iobroker.json` can be lists: js-controller connects to a Redis Sentinel only
 * if the host is a list, and each Sentinel may have its own port. The form edits a list as text, divided by comma.
 */

/** The text of the form for a host or a port. A list with one entry ends with a comma: a single Sentinel, not the Redis itself */
export function listToText(value: string | number | (string | number)[]): string {
    if (!Array.isArray(value)) {
        return String(value);
    }
    return value.length === 1 ? `${value[0]},` : value.join(',');
}

function split(text: string): string[] {
    return text
        .split(',')
        .map(item => item.trim())
        .filter(item => item);
}

/** The host as js-controller expects it: with a comma it is a list, but only a Redis can have one */
export function textToHost(text: string, type: string): string | string[] {
    const hosts = split(text);
    return type === 'redis' && text.includes(',') && hosts.length ? hosts : hosts.join(',');
}

/** The port or, if there is more than one, the list of the ports */
export function textToPort(text: string): number | number[] {
    const ports = split(text).map(port => parseInt(port, 10));
    return ports.length > 1 ? ports : (ports[0] ?? NaN);
}
