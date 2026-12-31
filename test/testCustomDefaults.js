const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');

/** Load the editor without the GUI libraries: only its static helpers are tested */
async function loadEditor() {
    const result = await build({
        entryPoints: [path.join(__dirname, '../src-admin/src/components/Object/ObjectCustomEditor.tsx')],
        bundle: true,
        write: false,
        format: 'cjs',
        plugins: [
            {
                name: 'stub-imports',
                setup(pluginBuild) {
                    pluginBuild.onResolve({ filter: /.*/ }, args =>
                        args.kind === 'entry-point' ? undefined : { path: args.path, namespace: 'stub' },
                    );
                    pluginBuild.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
                        contents: 'module.exports = Object.create(new Proxy({}, { get: () => class {} }));',
                    }));
                },
            },
        ],
    });
    const module = { exports: {} };
    new Function('module', 'exports', result.outputFiles[0].text)(module, module.exports);
    return module.exports.default;
}

describe('Defaults of the custom settings', () => {
    let ObjectCustomEditor;

    before(async () => {
        ObjectCustomEditor = await loadEditor();
    });

    it('collects the settings of nested panels', () => {
        const items = {
            enabled: { type: 'checkbox' },
            panel: { type: 'panel', items: { inner: { type: 'panel', items: { deep: { type: 'text' } } } } },
        };
        assert.deepEqual(Object.keys(ObjectCustomEditor.flattenItems(items)), ['enabled', 'deep']);
    });

    it('does not take the columns of a table or an accordion for settings', () => {
        const columns = [
            { attr: 'name', type: 'text', default: '' },
            { attr: 'value', type: 'text', default: '' },
        ];
        const items = {
            aliasId: { type: 'text', default: '' },
            customTags: { type: 'table', default: [], items: columns },
            panel: { type: 'panel', items: { rules: { type: 'accordion', items: columns } } },
        };
        assert.deepEqual(Object.keys(ObjectCustomEditor.flattenItems(items)), ['aliasId']);
    });
});
