const assert = require('node:assert');
const zlib = require('node:zlib');

const {
    REPOSITORY_FILES_ID,
    getRepoInfo,
    isRepositoryRead,
    readRepositoryContent,
} = require('../build/lib/repositories');

const REPO_INFO = { stable: true, name: { en: 'Stable' }, repoTime: '2026-12-01T00:00:00.000Z' };
// not Latin-1, so a file taken for text would not survive
const CONTENT = { _repoInfo: REPO_INFO, alexa2: { version: '3.26.5', desc: { ru: 'Управление Alexa' } } };

/**
 * Reads the files of the given meta object, like `adapter.readFileAsync`
 *
 * @param {Record<string, Buffer>} files the files by name
 * @returns {{ readFile: Function, reads: string[] }} the function and the files it read
 */
function filesOf(files) {
    const reads = [];
    return {
        reads,
        readFile: async (id, name) => {
            reads.push(`${id}/${name}`);
            if (!files[name]) {
                throw new Error('Not exists');
            }
            return { file: files[name], mimeType: 'application/octet-stream' };
        },
    };
}

describe('repositories of js-controller 7 and 8', () => {
    const v7 = { link: 'http://download.iobroker.net/sources-dist.json', json: CONTENT, hash: 'h1' };
    const v8 = {
        link: 'http://download.iobroker.net/sources-dist.json',
        json: null,
        hash: 'h1',
        file: 'stable.json.gz',
        repoInfo: { ...REPO_INFO, repoReadTime: '2026-12-02T10:00:00.000Z' },
        adapterCount: 1,
    };

    it('knows whether the host read a repository', () => {
        assert.strictEqual(isRepositoryRead(v7), true);
        assert.strictEqual(isRepositoryRead(v8), true);
        assert.strictEqual(isRepositoryRead({ link: 'x', json: null }), false);
        assert.strictEqual(isRepositoryRead('http://download.iobroker.net/sources-dist.json'), false);
        assert.strictEqual(isRepositoryRead(undefined), false);
    });

    it('takes _repoInfo from the entry of js-controller 8 and from the content of js-controller 7', () => {
        assert.deepStrictEqual(getRepoInfo(v7), REPO_INFO);
        assert.strictEqual(getRepoInfo(v8).repoReadTime, '2026-12-02T10:00:00.000Z');
        assert.strictEqual(getRepoInfo({ link: 'x', json: null }), undefined);
        assert.strictEqual(getRepoInfo(null), undefined);
    });

    it('reads the content from the gzipped file of js-controller 8', async () => {
        const { readFile, reads } = filesOf({ 'stable.json.gz': zlib.gzipSync(JSON.stringify(CONTENT)) });
        assert.deepStrictEqual(await readRepositoryContent(readFile, v8), CONTENT);
        assert.deepStrictEqual(reads, [`${REPOSITORY_FILES_ID}/stable.json.gz`]);
    });

    it('takes the content of js-controller 7 from the entry without reading a file', async () => {
        const { readFile, reads } = filesOf({});
        assert.deepStrictEqual(await readRepositoryContent(readFile, v7), CONTENT);
        assert.deepStrictEqual(reads, []);
    });

    it('answers null for a repository that was not read yet, and fails for a missing file', async () => {
        const { readFile } = filesOf({});
        assert.strictEqual(await readRepositoryContent(readFile, { link: 'x', json: null }), null);
        assert.strictEqual(await readRepositoryContent(readFile, 'x'), null);
        await assert.rejects(readRepositoryContent(readFile, v8), /Not exists/);
    });

    it('fails for a content that was stored as a text, because the downloaded JSON was damaged', async () => {
        const damaged = '{"_repoInfo":{},"admin":{"version":"1';
        const { readFile } = filesOf({ 'stable.json.gz': zlib.gzipSync(JSON.stringify(damaged)) });
        await assert.rejects(readRepositoryContent(readFile, v8), /damaged/);
        await assert.rejects(readRepositoryContent(readFile, { ...v7, json: damaged }), /damaged/);
        await assert.rejects(readRepositoryContent(readFile, { ...v7, json: [] }), /damaged/);
    });
});
