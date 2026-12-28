/*
 * The content of the adapter repositories in `system.repositories`, as js-controller 7 and 8 keep it.
 *
 * js-controller 7 keeps the content of a repository - the catalogue of all adapters, 17 MB with the beta
 * repository - in `json` of its entry. js-controller 8 keeps it as a gzipped JSON file of the meta object
 * `system.repositories.files`, named in `file` of the entry; `json` stays `null` there, and the entry keeps
 * `_repoInfo` of the content as `repoInfo`, with `repoReadTime` that the host sets itself.
 */
import { promisify } from 'node:util';
import { gunzip as gunzipCallback } from 'node:zlib';

const gunzip = promisify(gunzipCallback);

/** The meta object whose files hold the content of the repositories, since js-controller 8 */
export const REPOSITORY_FILES_ID = 'system.repositories.files';

/** An entry of `native.repositories` of `system.repositories`, of js-controller 7 or 8 */
export type RepositoryEntry = ioBroker.RepositoryInformation & {
    /** Name of the file of `system.repositories.files` with the gzipped content (js-controller 8) */
    file?: string;
    /** `_repoInfo` of the content, with the time the host read the repository the last time (js-controller 8) */
    repoInfo?: ioBroker.RepoInfo;
};

/** Reads a file of a meta object, like `adapter.readFileAsync` */
export type ReadFile = (id: string, name: string) => Promise<{ file: Buffer | string | null }>;

/**
 * The entry as an object, or undefined for a missing one and for a plain link of a very old installation
 *
 * @param entry an entry of `native.repositories`
 */
function asEntry(entry: unknown): RepositoryEntry | undefined {
    return entry && typeof entry === 'object' ? (entry as RepositoryEntry) : undefined;
}

/**
 * Whether the host has read the repository: js-controller 8 names the file of the content, 7 has the content itself
 *
 * @param entry an entry of `native.repositories`
 */
export function isRepositoryRead(entry: unknown): boolean {
    const repo = asEntry(entry);
    return !!(repo?.json || repo?.file);
}

/**
 * `_repoInfo` of a repository: name, time of generation, whether it is stable, and when it was read
 *
 * @param entry an entry of `native.repositories`
 */
export function getRepoInfo(entry: unknown): ioBroker.RepoInfo | undefined {
    const repo = asEntry(entry);
    return repo?.repoInfo || repo?.json?._repoInfo;
}

/**
 * Checks that the content of a repository is the catalogue of the adapters
 *
 * js-controller keeps what it downloaded, and that is a plain text if the JSON was damaged. Every character of such a
 * text would be taken for an adapter.
 *
 * @param content the content as it is stored
 */
function checkContent(content: unknown): ioBroker.RepositoryJson {
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
        throw new Error('the stored content is damaged, the repository must be read again');
    }
    return content as ioBroker.RepositoryJson;
}

/**
 * The content of a repository, from its file (js-controller 8) or from the entry itself (js-controller 7)
 *
 * @param readFile reads a file of a meta object
 * @param entry an entry of `native.repositories`
 * @returns the content, or null if the host did not read the repository yet
 * @throws {Error} if the file cannot be read or the content is damaged
 */
export async function readRepositoryContent(
    readFile: ReadFile,
    entry: unknown,
): Promise<ioBroker.RepositoryJson | null> {
    const repo = asEntry(entry);
    if (repo?.json) {
        return checkContent(repo.json);
    }
    if (!repo?.file) {
        return null;
    }
    const { file } = await readFile(REPOSITORY_FILES_ID, repo.file);
    if (!file) {
        return null;
    }
    const buffer = typeof file === 'string' ? Buffer.from(file, 'binary') : file;
    return checkContent(JSON.parse((await gunzip(buffer)).toString('utf8')));
}
