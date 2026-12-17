const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { DOCKER_AGENT_STALE_MS, imageVersionText, isDockerUpdateRunning, parseDockerAgent, parseDockerUpdateStatus } =
    requireTs('../src-admin/src/helpers/dockerUpdate.ts', __filename);

const NOW = 1_800_000_000_000;

function agentJson(over = {}) {
    return JSON.stringify({
        protocol: 1,
        agent: 'iob-docker-agent',
        version: '0.1.0',
        seen: NOW - 60_000,
        commands: ['update', 'check'],
        container: {
            id: 'c1',
            name: 'iobroker',
            image: { ref: 'iobroker/iobroker:latest', id: 'sha256:0123456789abcdef', version: 'v10.0.0' },
        },
        update: { checked: NOW - 120_000, available: true, digest: 'sha256:fedcba9876543210' },
        ...over,
    });
}

describe('Update of the Docker container', () => {
    describe('the agent of the host', () => {
        it('reads dockerAgent', () => {
            const agent = parseDockerAgent(agentJson(), NOW);
            assert.equal(agent.version, '0.1.0');
            assert.equal(agent.container.name, 'iobroker');
            assert.equal(agent.container.image.ref, 'iobroker/iobroker:latest');
            assert.deepEqual(agent.update, {
                checked: NOW - 120_000,
                available: true,
                digest: 'sha256:fedcba9876543210',
                error: undefined,
            });
        });

        it('has no agent if the state is empty, invalid or the agent did not write for two hours', () => {
            assert.equal(parseDockerAgent('', NOW), null);
            assert.equal(parseDockerAgent(null, NOW), null);
            assert.equal(parseDockerAgent('{', NOW), null);
            assert.equal(parseDockerAgent(agentJson({ seen: NOW - DOCKER_AGENT_STALE_MS - 1 }), NOW), null);
        });

        it('has no agent if it cannot update', () => {
            assert.equal(parseDockerAgent(agentJson({ commands: ['check'] }), NOW), null);
        });

        it('takes an agent that did not check yet', () => {
            const agent = parseDockerAgent(agentJson({ update: undefined }), NOW);
            assert.equal(agent.update, undefined);
        });
    });

    describe('the status of the update', () => {
        it('reads dockerUpdateStatus and says whether an update runs', () => {
            const running = parseDockerUpdateStatus(
                JSON.stringify({
                    protocol: 1,
                    requestId: 'r1',
                    command: 'update',
                    state: 'pulling',
                    start: NOW,
                    log: [],
                }),
            );
            assert.equal(running.state, 'pulling');
            assert.equal(isDockerUpdateRunning(running), true);

            const done = parseDockerUpdateStatus(
                JSON.stringify({
                    protocol: 1,
                    requestId: 'r1',
                    command: 'update',
                    state: 'done',
                    start: NOW,
                    end: NOW + 60_000,
                    to: { ref: 'iobroker/iobroker:latest', id: 'sha256:1', version: 'v10.1.0' },
                    log: ['Pulling', 42, 'Updated'],
                }),
            );
            assert.equal(isDockerUpdateRunning(done), false);
            assert.equal(done.to.version, 'v10.1.0');
            assert.deepEqual(done.log, ['Pulling', 'Updated']);
        });

        it('a check is no running update, and an unknown state no status', () => {
            const check = parseDockerUpdateStatus(
                JSON.stringify({ requestId: 'r2', command: 'check', state: 'checked', start: NOW, log: [] }),
            );
            assert.equal(isDockerUpdateRunning(check), false);
            assert.equal(isDockerUpdateRunning(null), false);
            assert.equal(
                parseDockerUpdateStatus(JSON.stringify({ requestId: 'r3', state: 'exploded', start: NOW })),
                null,
            );
        });
    });

    it('shows the version of an image, else the start of its digest or ID', () => {
        assert.equal(imageVersionText({ ref: 'x', id: 'sha256:0123456789abcdef', version: 'v10' }), 'v10');
        assert.equal(
            imageVersionText({ ref: 'x', id: 'sha256:0123456789abcdef', digest: 'sha256:aaaabbbbccccdddd' }),
            'aaaabbbbcccc',
        );
        assert.equal(imageVersionText({ ref: 'x', id: 'sha256:0123456789abcdef' }), '0123456789ab');
        assert.equal(imageVersionText(undefined), '');
    });
});
