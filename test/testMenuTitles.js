const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const SRC = join(__dirname, '../src-admin/src');

describe('Titles of the menu', () => {
    // the keys are built from the names of the tabs, so a search for unused translations does not find them
    it('has a translation for every built-in tab in every language', () => {
        const source = readFileSync(join(SRC, 'components/Drawer.tsx'), 'utf8');
        const block = (start, end) => {
            const from = source.indexOf(start);
            assert.ok(from >= 0, start);
            return source.substring(from, source.indexOf(end, from));
        };
        const titles = Object.fromEntries(
            [...block('const TAB_TITLES', '};').matchAll(/'(tab-[^']+)': '([^']+)'/g)].map(match => [
                match[1],
                match[2],
            ]),
        );
        const names = [
            ...block('const READY_TO_USE', '];').matchAll(/'(tab-[^']+)'/g),
            ...source.matchAll(/READY_TO_USE\.push\('(tab-[^']+)'\)/g),
        ].map(match => match[1]);
        assert.ok(names.includes('tab-enums') && names.includes('tab-health'), names.join());

        for (const file of readdirSync(join(SRC, 'i18n')).filter(name => name.endsWith('.json'))) {
            const words = JSON.parse(readFileSync(join(SRC, 'i18n', file), 'utf8'));
            for (const name of names) {
                const word = name.replace('tab-', '');
                const key = titles[name] || word[0].toUpperCase() + word.substring(1);
                assert.ok(words[key], `${file}: no translation for "${key}" of ${name}`);
            }
        }
    });
});
