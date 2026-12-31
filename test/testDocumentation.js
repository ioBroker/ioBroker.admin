const assert = require('node:assert');

const { buildDocumentation, codeCell, escapeText } = require('../build/lib/documentation');
const { buildDiagram, diagramText } = require('../build/lib/documentationDiagram');

const CONTACT = 'zigbee.0.00158d0001';
const ALIAS = 'alias.0.Bedroom.Window.opened';

/** An installation with a window contact that is used only over its alias */
function createObjects() {
    const list = [
        { _id: 'system.host.pi', type: 'host', common: { installedVersion: '8.0.1', platform: 'Javascript/Node.js' } },
        ...['javascript.0', 'vis-2.0', 'scenes.0', 'zigbee.0'].map(id => ({
            _id: `system.adapter.${id}`,
            type: 'instance',
            common: { name: id.split('.')[0], version: '1.2.3', host: 'pi', enabled: id !== 'scenes.0' },
            native: { password: 'TopSecret' },
        })),
        { _id: CONTACT, type: 'device', common: { name: 'Window contact' }, native: { serial: 'SN-4711' } },
        { _id: `${CONTACT}.opened`, type: 'state', common: { name: 'Opened' } },
        { _id: `${CONTACT}.battery`, type: 'state', common: { name: 'Battery' } },
        { _id: 'zigbee.0.00158d0002', type: 'device', common: { name: 'Unused | plug' } },
        { _id: 'alias.0.Bedroom.Window', type: 'channel', common: { name: 'Bedroom window' } },
        { _id: ALIAS, type: 'state', common: { name: 'Opened', alias: { id: `${CONTACT}.opened` } } },
        { _id: 'alias.0.Broken', type: 'state', common: { name: 'Broken', alias: { id: 'gone.0.state' } } },
        { _id: '0_userdata.0.night', type: 'state', common: { name: 'Night' } },
        { _id: 'enum.rooms', type: 'enum', common: { name: 'Rooms', members: [] } },
        {
            _id: 'enum.rooms.bedroom',
            type: 'enum',
            common: { name: { en: 'Bedroom', de: 'Schlafzimmer' }, members: ['alias.0.Bedroom.Window'] },
        },
        { _id: 'enum.functions.security', type: 'enum', common: { name: 'Security', members: [CONTACT] } },
        { _id: 'script.js.Alarm', type: 'script', common: { name: 'Alarm', source: 'const password = "TopSecret"' } },
    ];
    return Object.fromEntries(list.map(obj => [obj._id, obj]));
}

function createUsages() {
    return {
        asked: ['javascript.0', 'vis-2.0', 'scenes.0'],
        sources: {
            'javascript.0': {
                usages: [
                    { id: ALIAS, access: ['trigger'], where: ['Alarm'], objectId: 'script.js.Alarm' },
                    {
                        id: '0_userdata.0.night',
                        access: ['read', 'write'],
                        where: ['Alarm'],
                        objectId: 'script.js.Alarm',
                    },
                    { id: ALIAS, access: ['read'], where: ['Heating'], active: false },
                ],
            },
            'vis-2.0': { usages: [{ id: ALIAS, access: ['read'], where: ['Project main', 'View Home', 'Widget w1'] }] },
            'scenes.0': { usages: [], notRunning: true },
            system: { usages: [{ id: `${CONTACT}.opened`, where: ['Alias', ALIAS], objectId: ALIAS }] },
        },
    };
}

const build = (objects, usages, options) =>
    buildDocumentation(objects, usages, {
        lang: 'en',
        translate: text => text,
        created: new Date(2026, 11, 26, 14, 5),
        ...options,
    });

/** The lines from the heading with this text to the next one of the same or a higher level */
function section(markdown, title) {
    const lines = markdown.split('\n');
    const start = lines.findIndex(line => /^#+ /.test(line) && line.replace(/^#+ /, '') === title);
    assert.notStrictEqual(start, -1, `No heading "${title}"`);
    const level = lines[start].indexOf(' ');
    const length = lines.slice(start + 1).findIndex(line => /^#+ /.test(line) && line.indexOf(' ') <= level);
    return lines.slice(start, length === -1 ? undefined : start + 1 + length).join('\n');
}

describe('documentation: buildDocumentation', () => {
    it('shows a contact with its alias, two scripts and a widget', async () => {
        const text = section(await build(createObjects(), createUsages()), 'Window contact');
        assert.match(text, new RegExp(`Aliases: \`${ALIAS}\``));
        assert.match(text, /Rooms: Bedroom/);
        assert.match(text, /\| `javascript\.0` \| Alarm \| reacts to \|/);
        assert.match(text, /\| `javascript\.0` \| Heating \| reads, disabled \|/);
        assert.match(text, /\| `vis-2\.0` \| Project main › View Home › Widget w1 \| reads \|/);
    });

    it('puts a device into the room of its alias', async () => {
        const text = section(await build(createObjects(), createUsages()), 'Bedroom');
        assert.match(text, new RegExp(`Window contact.*Security.*\`${CONTACT}\``));
    });

    it('names a stopped instance, a broken alias and the instances that cannot tell their uses as gaps', async () => {
        const text = section(await build(createObjects(), createUsages()), 'Gaps');
        assert.match(text, /\| `scenes\.0` \| The instance does not run/);
        assert.match(text, /\| `alias\.0\.Broken` \| .*`gone\.0\.state`/);
        assert.match(text, /These instances cannot tell .*: `zigbee\.0`$/m);
    });

    it('names an instance that did not answer or reported an error', async () => {
        const usages = createUsages();
        usages.sources['javascript.0'] = { usages: [], timeout: true };
        usages.sources['vis-2.0'] = { usages: [], error: 'Cannot read *main*' };
        const text = section(await build(createObjects(), usages), 'Gaps');
        assert.match(text, /\| `javascript\.0` \| The instance did not answer in time/);
        assert.match(text, /\| `vis-2\.0` \| .*Cannot read \\\*main\\\*/);
    });

    it('lists a used data point without a device, also one that does not exist', async () => {
        const usages = createUsages();
        usages.sources['javascript.0'].usages.push({ id: 'old.0.x', access: ['read'], where: ['Alarm'] });
        const text = section(await build(createObjects(), usages), 'Other used data points');
        assert.match(text, /\| `0_userdata\.0\.night` \| Night \| `javascript\.0` \| Alarm \| reads, writes \|/);
        assert.match(text, /\| `old\.0\.x` \| does not exist \|/);
    });

    it('lists what a script uses', async () => {
        const text = section(await build(createObjects(), createUsages()), 'javascript.0');
        assert.match(text, /\| Alarm \| enabled \| .*Window contact.*`0_userdata\.0\.night`/);
        assert.match(text, /\| Heating \| disabled \|/);
    });

    it('keeps two scripts with the same name apart', async () => {
        const objects = createObjects();
        objects['script.js.b.Alarm'] = { ...objects['script.js.Alarm'], _id: 'script.js.b.Alarm' };
        const usages = createUsages();
        usages.sources['javascript.0'].usages.push({ id: ALIAS, where: ['Alarm'], objectId: 'script.js.b.Alarm' });
        const text = section(await build(objects, usages), 'javascript.0');
        assert.strictEqual(text.split('\n').filter(line => line.startsWith('| Alarm |')).length, 2);
    });

    it('lists a script or a view once, whatever lines or widgets use something', async () => {
        const usages = createUsages();
        const alarm = { access: ['read'], objectId: 'script.js.Alarm' };
        usages.sources['javascript.0'].usages = [
            { ...alarm, id: ALIAS, where: ['House', 'Security', 'Alarm', 'Line 3'] },
            { ...alarm, id: '0_userdata.0.night', where: ['House', 'Security', 'Alarm', 'Lines 4, 5'] },
        ];
        usages.sources['vis-2.0'].usages.push({
            id: '0_userdata.0.night',
            where: ['Project main', 'View Home', 'Widget w2'],
        });
        const text = await build(createObjects(), usages);
        const rows = title =>
            section(text, title)
                .split('\n')
                .filter(line => line.startsWith('| '))
                .slice(1);
        assert.strictEqual(rows('javascript.0').length, 1);
        assert.match(rows('javascript.0')[0], /^\| House › Security › Alarm \| enabled \| .*contact.*night/);
        assert.strictEqual(rows('vis-2.0').length, 1);
        assert.match(rows('vis-2.0')[0], /^\| Project main › View Home \|/);
        assert.match(section(text, 'Window contact'), /House › Security › Alarm › Line 3/);
    });

    it('contains no settings, serial numbers and source code', async () => {
        const text = await build(createObjects(), createUsages());
        assert.doesNotMatch(text, /TopSecret|SN-4711/);
    });

    it('differs only in the time if nothing changed, whatever the order of the objects', async () => {
        const objects = createObjects();
        const reversed = Object.fromEntries(Object.entries(objects).reverse());
        const usages = createUsages();
        const usagesReversed = {
            asked: [...usages.asked].reverse(),
            sources: Object.fromEntries(
                Object.entries(usages.sources)
                    .reverse()
                    .map(([source, data]) => [source, { ...data, usages: [...data.usages].reverse() }]),
            ),
        };
        const first = (await build(objects, usages, { diagrams: true })).split('\n');
        const second = (await build(reversed, usagesReversed, { created: new Date(2027, 0, 1), diagrams: true })).split(
            '\n',
        );
        assert.strictEqual(first.length, second.length);
        assert.deepStrictEqual(
            first.filter((line, i) => line !== second[i]),
            ['Created: 2026-12-26 14:05'],
        );
    });

    it('lists a pattern at the devices only if it matches few of them', async () => {
        const objects = createObjects();
        for (let i = 0; i < 30; i++) {
            objects[`hue.0.lamp${i}`] = { _id: `hue.0.lamp${i}`, type: 'device', common: { name: `Lamp ${i}` } };
            objects[`hue.0.lamp${i}.on`] = { _id: `hue.0.lamp${i}.on`, type: 'state', common: { name: 'On' } };
        }
        const usages = createUsages();
        usages.sources['javascript.0'].usages.push(
            { id: 'hue.0.*.on', pattern: true, access: ['trigger'], where: ['Count lamps'] },
            { id: '/^zigbee\\.0\\..*\\.battery$/', pattern: true, access: ['trigger'], where: ['Batteries'] },
            { id: '/(/', pattern: true, where: ['Wrong'] },
        );
        const text = await build(objects, usages);
        assert.match(section(text, 'Patterns'), /\| `hue\.0\.\*\.on` \| `javascript\.0` \| Count lamps \| 30 \|/);
        assert.match(section(text, 'Patterns'), /\| `\/\(\/` \| `javascript\.0` \| Wrong \| 0 \|/);
        assert.match(section(text, 'Window contact'), /\| Batteries \| reacts to, by a pattern \|/);
        assert.doesNotMatch(section(text, 'What depends on a device'), /Count lamps/);
    });

    it('takes an alias device without a physical device as the device', async () => {
        const objects = createObjects();
        objects['alias.0.Night'] = { _id: 'alias.0.Night', type: 'channel', common: { name: 'Night mode' } };
        objects['alias.0.Night.on'] = {
            _id: 'alias.0.Night.on',
            type: 'state',
            common: { name: 'On', alias: { id: '0_userdata.0.night' } },
        };
        const usages = createUsages();
        usages.sources['javascript.0'].usages.push({ id: 'alias.0.Night.on', access: ['read'], where: ['Light'] });
        assert.match(
            section(await build(objects, usages), 'Night mode'),
            /\| Light \| reads \| `alias\.0\.Night\.on` \|/,
        );
    });

    it('counts what is in a room as a device, even without an object of the type device', async () => {
        const objects = createObjects();
        objects['mqtt.0.lamp'] = { _id: 'mqtt.0.lamp', type: 'state', common: { name: 'Lamp' } };
        objects['enum.rooms.bedroom'].common.members.push('mqtt.0.lamp', 'not.0.there');
        const text = await build(objects, createUsages());
        assert.match(section(text, 'Bedroom'), /\| Lamp \|/);
        assert.doesNotMatch(text, /not\.0\.there/);
    });

    it('has a target for every link and the same number of cells in every row of a table', async () => {
        const objects = createObjects();
        objects[CONTACT].common.name = 'Contact \\| [x](http://evil.example) <img src=x>';
        const usages = createUsages();
        usages.sources['javascript.0'].usages.push({ id: '/(opened|a\\|b)$/', pattern: true, where: ['A \\| B'] });
        const text = await build(objects, usages);
        const anchors = new Set([...text.matchAll(/<a id="([^"]+)">/g)].map(match => match[1]));
        const links = [...text.matchAll(/\]\(#([^)]+)\)/g)].map(match => match[1]);
        assert.ok(links.length > 8);
        assert.deepStrictEqual(
            links.filter(link => !anchors.has(link)),
            [],
        );
        assert.doesNotMatch(text, /(?<!\\)<img|(?<!\\)\]\(http/);
        let cells = 0;
        for (const line of text.split('\n')) {
            const count = line.startsWith('|') ? line.replace(/\\./g, '').split('|').length : 0;
            assert.ok(!cells || !count || count === cells, line);
            cells = count;
        }
    });

    it('works with an empty installation', async () => {
        const text = await build({}, { asked: [], sources: {} });
        assert.match(text, /There are no rooms\./);
    });
});

describe('documentation: diagrams', () => {
    const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const use = (key, other) => ({
        source: 'javascript.0',
        key,
        place: `Script ${key}`,
        label: 'reads',
        dashed: false,
        ...other,
    });
    const diagram = text =>
        /```mermaid\n([^]*?)\n```/
            .exec(text)?.[1]
            .split('\n')
            .map(line => line.trim());

    it('shows a contact with its alias, two scripts and a view', async () => {
        const text = await build(createObjects(), createUsages(), { diagrams: true });
        assert.deepStrictEqual(diagram(section(text, 'Window contact')), [
            'flowchart LR',
            'subgraph s0["javascript.0"]',
            'p0["Alarm"]',
            'p1["Heating"]',
            'end',
            'subgraph s1["vis-2.0"]',
            'p2["Project main › View Home"]',
            'end',
            `a0(["${ALIAS}"])`,
            'd[["Window contact"]]',
            'p0 -->|"reacts to"| a0',
            'p1 -.->|"reads, disabled"| a0',
            'p2 -->|"reads"| a0',
            'a0 --> d',
        ]);
    });

    it('is left out if it is not wanted', async () => {
        const text = await build(createObjects(), createUsages());
        assert.doesNotMatch(text, /mermaid/i);
    });

    it('draws a script or a view once, whatever lines or widgets use the device', async () => {
        const usages = createUsages();
        usages.sources['vis-2.0'].usages.push({
            id: ALIAS,
            access: ['write'],
            where: ['Project main', 'View Home', 'Widget w2'],
        });
        const lines = diagram(section(await build(createObjects(), usages, { diagrams: true }), 'Window contact'));
        assert.strictEqual(lines.filter(line => line.includes('View Home')).length, 1);
        assert.ok(lines.includes('p2 -->|"reads, writes"| a0'));
    });

    it('draws a use without the alias and a use by a pattern to the device', async () => {
        const usages = createUsages();
        usages.sources['javascript.0'].usages.push(
            { id: `${CONTACT}.battery`, access: ['read'], where: ['Batteries'] },
            { id: 'zigbee.0.*.battery', pattern: true, access: ['trigger'], where: ['Watch'] },
        );
        const lines = diagram(section(await build(createObjects(), usages, { diagrams: true }), 'Window contact'));
        assert.ok(lines.includes('p1 -->|"reads"| d'));
        assert.ok(lines.includes('p3 -.->|"reacts to, by a pattern"| d'));
    });

    it('exists only for a device with a few places', () => {
        const uses = count => Array.from({ length: count }, (_, i) => use(`${i}`));
        assert.strictEqual(buildDiagram('Lamp', uses(0), compare), null);
        assert.strictEqual(buildDiagram('Lamp', uses(1), compare), null);
        assert.ok(buildDiagram('Lamp', uses(2), compare));
        assert.ok(buildDiagram('Lamp', uses(12), compare));
        assert.strictEqual(buildDiagram('Lamp', uses(13), compare), null);
        // two aliases in one script are one place
        assert.strictEqual(buildDiagram('Lamp', [use('1', { alias: 'a.0.x' }), use('1')], compare), null);
    });

    it('leaves the aliases out if there are too many', () => {
        const uses = Array.from({ length: 30 }, (_, i) => use(`${i % 2}`, { alias: `alias.0.lamp.s${i}` }));
        const lines = buildDiagram('Lamp', uses, compare).map(line => line.trim());
        assert.deepStrictEqual(
            lines.filter(line => line.includes('>')),
            ['p0 -->|"reads"| d', 'p1 -->|"reads"| d'],
        );
        assert.ok(!lines.some(line => line.includes('alias')));
    });

    it('escapes texts', () => {
        assert.strictEqual(
            diagramText('alias.0.Living_room.lamp-1 (old), 50/60'),
            'alias.0.Living_room.lamp-1 (old), 50/60',
        );
        assert.strictEqual(diagramText('a"]\n%%{init}'), 'a#34;#93; #37;#37;#123;init#125;');
        assert.strictEqual(diagramText('<b>#1;`x`'), '#60;b#62;#35;1#59;#96;x#96;');
        assert.strictEqual(diagramText('1. Floor'), '1#46; Floor');
        assert.strictEqual(diagramText('- _a_ *b*'), '#45; #95;a#95; #42;b#42;');
        assert.strictEqual(diagramText('http://www.x.y'), 'http#58;//www#46;x.y');
        assert.strictEqual(diagramText('Küche › Ofen'), 'Küche › Ofen');
    });
});

describe('documentation: Markdown', () => {
    it('escapes texts', () => {
        assert.strictEqual(escapeText('a_b *c*\n| <d> [e] `f` #1'), 'a\\_b \\*c\\* \\| \\<d\\> \\[e\\] \\`f\\` \\#1');
        assert.strictEqual(escapeText('http://x.y www.z.de me@z.de'), 'http\\://x.y www\\.z.de me\\@z.de');
        assert.strictEqual(escapeText('- 1'), '\\- 1');
        assert.strictEqual(escapeText('1. Floor'), '1\\. Floor');
        assert.strictEqual(escapeText('8.0.2'), '8.0.2');
    });

    it('writes IDs as code', () => {
        assert.strictEqual(codeCell('a.0.b_c'), '`a.0.b_c`');
        assert.strictEqual(codeCell('a.0|b'), '<code>a.0&#124;b</code>');
        assert.strictEqual(codeCell('/a\\|<b>/'), '<code>/a&#92;&#124;&#60;b&#62;/</code>');
        assert.strictEqual(codeCell('a`b'), '`` a`b ``');
    });

    it('has every text in all languages', () => {
        const source = require('node:fs').readFileSync(`${__dirname}/../src/lib/documentation.ts`, 'utf8');
        const en = Object.keys(require('../src/i18n/en.json'));
        const texts = [...source.matchAll(/\bt\(\s*'([^']+)'/g)].map(match => match[1]);
        assert.ok(texts.length > 20);
        for (const lang of ['de', 'ru', 'pt', 'nl', 'fr', 'it', 'es', 'pl', 'uk', 'zh-cn']) {
            const words = require(`../src/i18n/${lang}.json`);
            assert.deepStrictEqual(
                texts.filter(text => !en.includes(text) || !words[text]),
                [],
                lang,
            );
        }
    });
});
