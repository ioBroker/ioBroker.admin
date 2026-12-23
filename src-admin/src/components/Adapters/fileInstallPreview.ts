import semver from 'semver';

export interface AdapterArchiveInfo {
    name: string;
    version: string;
}

const MAX_ARCHIVE_BYTES = 600 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 1024 * 1024 * 1024;
const MAX_METADATA_BYTES = 1024 * 1024;
const MAX_ENTRIES = 100_000;
const BLOCK_SIZE = 512;
const decoder = new TextDecoder('utf-8', { fatal: true });

/** Read bounded pieces of the decompressed archive without storing its contents on disk or in memory. */
class ArchiveReader {
    private chunk: Uint8Array = new Uint8Array(0);
    private offset = 0;
    private total = 0;

    constructor(private readonly reader: ReadableStreamDefaultReader<Uint8Array>) {}

    private async fill(): Promise<boolean> {
        while (this.offset === this.chunk.length) {
            const { done, value } = await this.reader.read();
            if (done) {
                return false;
            }
            this.total += value.length;
            if (this.total > MAX_EXPANDED_BYTES) {
                throw new Error('Archive too large');
            }
            this.chunk = value;
            this.offset = 0;
        }
        return true;
    }

    async bytes(length: number, save: boolean): Promise<Uint8Array> {
        const result = new Uint8Array(save ? length : 0);
        let count = 0;
        while (count < length) {
            if (!(await this.fill())) {
                throw new Error('Truncated archive');
            }
            const size = Math.min(length - count, this.chunk.length - this.offset);
            if (save) {
                result.set(this.chunk.subarray(this.offset, this.offset + size), count);
            }
            count += size;
            this.offset += size;
        }
        return result;
    }

    async finish(): Promise<void> {
        // A tar ends in two zero blocks and optionally further zero padding. Read to the end of gzip
        // to catch corruption and prevent a later, different manifest being hidden after the end.
        while (await this.fill()) {
            if (this.chunk.subarray(this.offset).some(byte => byte !== 0)) {
                throw new Error('Data after archive end');
            }
            this.offset = this.chunk.length;
        }
    }
}

function tarString(bytes: Uint8Array): string {
    const zero = bytes.indexOf(0);
    return decoder.decode(zero === -1 ? bytes : bytes.subarray(0, zero));
}

function tarNumber(bytes: Uint8Array): number {
    // POSIX tar uses octal ASCII; large GNU binary numeric fields are not needed for this limited preview.
    const value = new TextDecoder().decode(bytes).replace(/\0/g, '').trim();
    if (!/^[0-7]+$/.test(value)) {
        throw new Error('Invalid archive number');
    }
    return Number.parseInt(value, 8);
}

/** Recognize local POSIX PAX metadata, including a long path overriding the next header. */
function paxFields(bytes: Uint8Array): Record<string, string> {
    const fields: Record<string, string> = Object.create(null);
    let offset = 0;
    while (offset < bytes.length) {
        const space = bytes.indexOf(32, offset);
        const lengthText = space > offset ? decoder.decode(bytes.subarray(offset, space)) : '';
        if (!/^[1-9][0-9]*$/.test(lengthText)) {
            throw new Error('Invalid PAX record');
        }
        const end = offset + Number(lengthText);
        if (end > bytes.length || end <= space + 2 || bytes[end - 1] !== 10) {
            throw new Error('Invalid PAX record');
        }
        const entry = decoder.decode(bytes.subarray(space + 1, end - 1));
        const equal = entry.indexOf('=');
        if (equal < 1) {
            throw new Error('Invalid PAX field');
        }
        const key = entry.slice(0, equal);
        if (Object.prototype.hasOwnProperty.call(fields, key)) {
            throw new Error('Duplicate PAX field');
        }
        fields[key] = entry.slice(equal + 1);
        offset = end;
    }
    return fields;
}

/** Read the real npm and ioBroker manifests of an npm tarball. Never use its filename as its identity. */
export async function inspectAdapterArchive(file: Blob, signal?: AbortSignal): Promise<AdapterArchiveInfo> {
    if (!file.size || file.size > MAX_ARCHIVE_BYTES) {
        throw new Error('Archive too large or empty');
    }
    signal?.throwIfAborted();
    const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const cancel = (): void => {
        void reader.cancel().catch(() => undefined);
    };
    signal?.addEventListener('abort', cancel, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        cancel();
    }, 30_000);
    try {
        const archive = new ArchiveReader(reader);
        let packageManifest: unknown;
        let adapterManifest: unknown;
        let nextPax: Record<string, string> | undefined;
        let nextLongPath: string | undefined;
        let ended = false;
        for (let count = 0; count < MAX_ENTRIES; count++) {
            signal?.throwIfAborted();
            const header = await archive.bytes(BLOCK_SIZE, true);
            if (header.every(byte => byte === 0)) {
                if (!(await archive.bytes(BLOCK_SIZE, true)).every(byte => byte === 0) || nextPax || nextLongPath) {
                    throw new Error('Invalid archive end');
                }
                await archive.finish();
                ended = true;
                break;
            }
            const checksum = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
            if (checksum !== tarNumber(header.subarray(148, 156))) {
                throw new Error('Invalid archive checksum');
            }
            const type = header[156];
            const headerSize = tarNumber(header.subarray(124, 136));
            if (headerSize > MAX_EXPANDED_BYTES || !Number.isSafeInteger(headerSize)) {
                throw new Error('Invalid archive entry size');
            }
            if (type === 120 || type === 76) {
                // POSIX local PAX / GNU long name
                if (nextPax || nextLongPath || headerSize > MAX_METADATA_BYTES) {
                    throw new Error('Archive metadata too large');
                }
                const bytes = await archive.bytes(headerSize, true);
                if (type === 120) {
                    nextPax = paxFields(bytes);
                    if (Object.keys(nextPax).some(key => key.startsWith('GNU.sparse'))) {
                        throw new Error('Unsupported sparse archive entry');
                    }
                } else {
                    nextLongPath = tarString(bytes);
                }
                await archive.bytes((BLOCK_SIZE - (headerSize % BLOCK_SIZE)) % BLOCK_SIZE, false);
                continue;
            }
            // Global PAX and GNU sparse metadata may redefine the size/path of later entries.
            if (type === 103 || type === 83) {
                throw new Error('Unsupported archive metadata');
            }
            const prefix = tarString(header.subarray(345, 500));
            const name = tarString(header.subarray(0, 100));
            const path = (nextPax?.path || nextLongPath || (prefix ? `${prefix}/${name}` : name)).replace(/^\.\//, '');
            // npm pack emits package-relative, canonical paths and no symlinks/hardlinks. Reject alternate spellings
            // and special entries so an extractor cannot later replace one of the manifests via path aliases or links.
            const canonicalPath = type === 53 ? path.replace(/\/$/, '') : path;
            if (
                (type !== 0 && type !== 48 && type !== 53) ||
                !canonicalPath ||
                canonicalPath.includes('\\') ||
                (!canonicalPath.startsWith('package/') && canonicalPath !== 'package') ||
                canonicalPath.split('/').some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part))
            ) {
                throw new Error('Unsupported or ambiguous archive path');
            }
            const sizeText = nextPax?.size;
            const size = sizeText === undefined ? headerSize : Number(sizeText);
            if (
                (sizeText !== undefined && !/^\d+$/.test(sizeText)) ||
                !Number.isSafeInteger(size) ||
                size > MAX_EXPANDED_BYTES ||
                size !== headerSize
            ) {
                throw new Error('Invalid archive entry size');
            }
            nextPax = undefined;
            nextLongPath = undefined;
            const npm = canonicalPath === 'package/package.json';
            const adapter = canonicalPath === 'package/io-package.json';
            if (
                (!npm && canonicalPath.toLowerCase() === 'package/package.json') ||
                (!adapter && canonicalPath.toLowerCase() === 'package/io-package.json')
            ) {
                throw new Error('Ambiguous adapter manifest');
            }
            if ((npm || adapter) && (size > MAX_METADATA_BYTES || (type !== 0 && type !== 48))) {
                throw new Error('Invalid adapter manifest');
            }
            const bytes = await archive.bytes(size, npm || adapter);
            if (npm) {
                if (packageManifest !== undefined) {
                    throw new Error('Duplicate npm manifest');
                }
                packageManifest = JSON.parse(decoder.decode(bytes));
            } else if (adapter) {
                if (adapterManifest !== undefined) {
                    throw new Error('Duplicate ioBroker manifest');
                }
                adapterManifest = JSON.parse(decoder.decode(bytes));
            }
            await archive.bytes((BLOCK_SIZE - (size % BLOCK_SIZE)) % BLOCK_SIZE, false);
        }
        if (timedOut) {
            throw new Error('Archive inspection timed out');
        }
        if (!ended) {
            throw new Error('Archive has too many entries');
        }
        signal?.throwIfAborted();
        const pkg = packageManifest as { name?: unknown; version?: unknown } | undefined;
        const common = (adapterManifest as { common?: { name?: unknown; version?: unknown } } | undefined)?.common;
        if (
            typeof pkg?.name !== 'string' ||
            typeof pkg.version !== 'string' ||
            !semver.valid(pkg.version) ||
            typeof common?.name !== 'string' ||
            typeof common.version !== 'string' ||
            !semver.valid(common.version)
        ) {
            throw new Error('Missing or invalid adapter manifests');
        }
        const match = /^iobroker\.([a-z0-9][a-z0-9_-]*)$/i.exec(pkg.name);
        if (
            !match ||
            match[1].toLowerCase() !== common.name.toLowerCase() ||
            pkg.version !== common.version ||
            common.name !== common.name.toLowerCase()
        ) {
            throw new Error('Adapter manifests disagree');
        }
        return { name: common.name, version: pkg.version };
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        cancel();
    }
}

export interface FileInstallHost {
    id: string;
    name: string;
    status: 'installed' | 'absent' | 'offline' | 'unknown';
    version?: string;
    /** Only true if the host explicitly reported it runs, even if its version query failed. */
    alive: boolean;
}

interface HostReader {
    getCompactHosts(update?: boolean): Promise<{ _id: string; common: { name: string } }[]>;
    getState(id: string): Promise<{ val: unknown } | null | undefined>;
    getCompactInstalled(
        host: string,
        update?: boolean,
        cmdTimeout?: number,
    ): Promise<Record<string, { version: string }>>;
}

async function timeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<T>((_resolve, reject) => {
                timer = setTimeout(() => reject(new Error('Host query timed out')), ms);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

/** Read actual per-host installed packages, not instance objects or shared metadata. */
export async function inspectFileInstallHost(
    socket: Pick<HostReader, 'getState' | 'getCompactInstalled'>,
    host: Pick<FileInstallHost, 'id' | 'name'>,
    adapterName: string,
    signal?: AbortSignal,
    timeoutMs = 8000,
): Promise<FileInstallHost> {
    const result: FileInstallHost = { id: host.id, name: host.name, status: 'unknown', alive: false };
    try {
        signal?.throwIfAborted();
        const alive = await timeout(socket.getState(`${host.id}.alive`), timeoutMs);
        signal?.throwIfAborted();
        if (alive?.val !== true) {
            result.status = alive?.val === false ? 'offline' : 'unknown';
            return result;
        }
        result.alive = true;
        const installed = await timeout(socket.getCompactInstalled(host.id, true, timeoutMs), timeoutMs);
        if (!installed || typeof installed !== 'object' || Array.isArray(installed) || 'error' in installed) {
            return result;
        }
        if (!Object.prototype.hasOwnProperty.call(installed, adapterName)) {
            result.status = 'absent';
        } else if (
            typeof installed[adapterName]?.version === 'string' &&
            semver.valid(installed[adapterName].version)
        ) {
            result.status = 'installed';
            result.version = installed[adapterName].version;
        }
    } catch {
        // An error or timeout is not evidence that the adapter is absent.
    }
    signal?.throwIfAborted();
    return result;
}

/** A changed or unavailable target requires the user to review its status again. */
export function sameFileInstallStatus(previous: FileInstallHost, current: FileInstallHost): boolean {
    return (
        previous.id === current.id &&
        current.alive &&
        (current.status === 'installed' || current.status === 'absent') &&
        previous.status === current.status &&
        previous.version === current.version
    );
}

export async function inspectFileInstallHosts(
    socket: HostReader,
    adapterName: string,
    signal?: AbortSignal,
    timeoutMs = 8000,
): Promise<FileInstallHost[]> {
    signal?.throwIfAborted();
    const hosts = await timeout(socket.getCompactHosts(true), timeoutMs);
    signal?.throwIfAborted();
    return Promise.all(
        hosts.map(host =>
            inspectFileInstallHost(
                socket,
                {
                    id: host._id,
                    name: host.common.name || host._id.replace(/^system\.host\./, ''),
                },
                adapterName,
                signal,
                timeoutMs,
            ),
        ),
    );
}

/** Do not retarget a user choice, even when another host has the adapter. */
export function preferredFileInstallHost(
    hosts: FileInstallHost[],
    currentHost: string,
    manuallySelected: boolean,
): string {
    if (manuallySelected) {
        return currentHost;
    }
    const installed = hosts.filter(host => host.status === 'installed' && host.alive);
    return installed.length === 1 ? installed[0].id : currentHost;
}

export function fileInstallOperation(
    host: FileInstallHost,
    targetVersion: string,
): 'update' | 'downgrade' | 'reinstall' | 'install' | 'unknown' {
    if (host.status === 'absent') {
        return 'install';
    }
    if (host.status !== 'installed' || !host.version || !semver.valid(host.version) || !semver.valid(targetVersion)) {
        return 'unknown';
    }
    const order = semver.compare(targetVersion, host.version);
    return order > 0 ? 'update' : order < 0 ? 'downgrade' : 'reinstall';
}
