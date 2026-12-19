const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { toolKind, ADMIN_LOCAL_TOOL_DEFS, NAVIGATION_TOOL_DEFS } = requireTs('../src/lib/chat/adminLocalTools.ts', __filename);
const { ChatOrchestrator, buildSystemPromptMessage } = requireTs('../src/lib/chat/chatOrchestrator.ts', __filename);

function def(name) {
    return { type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } };
}

/** McpClientManager with one reading (list_devices) and one writing tool (clear_notifications) */
function stubMcp(calls) {
    return {
        getToolsWithKinds: async () => ({
            tools: [def('list_devices'), def('clear_notifications')],
            readOnly: new Set(['list_devices']),
        }),
        callTool: async name => {
            calls.push(name);
            return { text: '{"ok":true}', isError: false };
        },
    };
}

describe('Tools of the assistant', () => {
    describe('toolKind', () => {
        const readOnly = new Set(['list_devices', 'get_states']);

        it('counts an MCP tool with readOnlyHint as reading', () => {
            assert.equal(toolKind('list_devices', readOnly), 'read');
        });

        it('counts an MCP tool without readOnlyHint as writing', () => {
            assert.equal(toolKind('clear_notifications', readOnly), 'write');
            assert.equal(toolKind('start_backup', readOnly), 'write');
            assert.equal(toolKind('write_log', readOnly), 'write');
        });

        it('counts every MCP tool as writing without the read-only list', () => {
            assert.equal(toolKind('list_devices'), 'write');
        });

        it('always counts set_state and set_states as writing', () => {
            assert.equal(toolKind('set_state', new Set(['set_state', 'set_states'])), 'write');
            assert.equal(toolKind('set_states', new Set(['set_state', 'set_states'])), 'write');
        });

        it('keeps the admin-local tools', () => {
            assert.equal(toolKind('navigate_admin_ui', readOnly), 'action');
            assert.equal(toolKind('install_adapter', readOnly), 'action');
            assert.equal(toolKind('create_user_state', readOnly), 'write');
        });
    });

    describe('the orchestrator', () => {
        it('offers only reading MCP tools in read mode', async () => {
            const orchestrator = new ChatOrchestrator(stubMcp([]), {});
            const { tools } = await orchestrator.buildTools('read');
            const names = tools.map(tool => tool.function.name);
            assert.ok(names.includes('list_devices'));
            assert.ok(names.includes('navigate_admin_ui'));
            assert.ok(!names.includes('clear_notifications'));
        });

        it('refuses a writing MCP tool in read mode', async () => {
            const calls = [];
            const orchestrator = new ChatOrchestrator(stubMcp(calls), {});
            const { readOnly } = await orchestrator.buildTools('read');
            const toolCall = { id: 'c1', type: 'function', function: { name: 'clear_notifications', arguments: '{}' } };
            const { step } = await orchestrator.executeToolCall(toolCall, 'read', {}, readOnly);
            assert.equal(step.ok, false);
            assert.deepEqual(calls, []);
        });

        it('asks for confirmation of a writing MCP tool in act mode', async () => {
            const calls = [];
            const orchestrator = new ChatOrchestrator(stubMcp(calls), {});
            const toolCall = { id: 'c1', type: 'function', function: { name: 'clear_notifications', arguments: '{}' } };
            const result = await orchestrator.run({
                provider: 'openai',
                model: 'test',
                apiKey: 'test',
                mode: 'act',
                messages: [
                    { role: 'user', content: 'Clear the notifications' },
                    { role: 'assistant', content: '', tool_calls: [toolCall] },
                ],
                proposedActions: new Map([['c1', { tool: 'clear_notifications', args: '{}' }]]),
            });
            assert.equal(result.status, 'confirm');
            assert.deepEqual(
                result.pendingActions.map(action => [action.tool, action.kind]),
                [['clear_notifications', 'write']],
            );
            assert.deepEqual(calls, []);
        });
    });

    describe('the prompt for external clients', () => {
        it('leaves out the admin-local tools and the confirmation', () => {
            for (const mode of ['read', 'act']) {
                const prompt = buildSystemPromptMessage('en', mode, undefined, { external: true }).content;
                assert.ok(!prompt.includes('KEY CAPABILITY'));
                assert.ok(!prompt.includes('Prefer these links over the navigate_admin_ui tool'));
                assert.ok(!prompt.includes('create_user_state only works'));
                assert.ok(!prompt.includes('explicit confirmation'));
                assert.ok(prompt.includes('#tab-hosts/base-settings/system.host.MSI'));
            }
        });

        it('leaves out the admin-local tools in the knowledge', () => {
            const names = [...ADMIN_LOCAL_TOOL_DEFS, ...NAVIGATION_TOOL_DEFS].map(tool => tool.function.name);
            for (const mode of ['read', 'act']) {
                const prompt = buildSystemPromptMessage('en', mode, undefined, { external: true }).content;
                for (const name of names) {
                    assert.ok(!prompt.includes(name), `${name} is in the ${mode} prompt`);
                }
                assert.ok(!prompt.includes('confirmed by the user'));
                assert.ok(!prompt.includes('Each run is confirmed'));
            }
        });

        it('keeps them in the prompt of the admin', () => {
            const prompt = buildSystemPromptMessage('en', 'act').content;
            assert.ok(prompt.includes('KEY CAPABILITY'));
            assert.ok(prompt.includes('explicit confirmation'));
            assert.ok(prompt.includes('run via the run_command tool'));
            assert.ok(prompt.includes('(run_node_script)'));
        });
    });
});
