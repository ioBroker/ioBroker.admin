/**
 * The diagram of a device in the documentation (#3886): what uses the device, over which alias. As Mermaid, which many
 * viewers of Markdown draw.
 *
 * A diagram is only made if it helps: one place of use needs none, and many places are readable only in the table.
 */

/** How one script, view, scene, ... uses the device, all its lines or widgets together */
export interface DiagramUse {
    /** The instance */
    source: string;
    /** Different for different places, also if they have the same name */
    key: string;
    /** The name of the place */
    place: string;
    /** The alias over which the device is used */
    alias?: string;
    /** E.g. `reads, writes` */
    label: string;
    /** Not sure or not active: a dashed arrow */
    dashed: boolean;
}

export const MIN_PLACES_OF_DIAGRAM = 2;
export const MAX_PLACES_OF_DIAGRAM = 12;
/** Places and aliases together. If there are more, the aliases are left out */
const MAX_NODES = 16;
const MAX_ARROWS = 20;

const escapeChar = (char: string): string => `#${char.charCodeAt(0)};`;

/**
 * A text for a label in quotes: nothing in it ends the label or is taken as Mermaid, Markdown or HTML. Mermaid writes a
 * character as `#35;`.
 */
export function diagramText(text: string): string {
    return (
        text
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/[!-'*+;-@[-^`{-~]/g, escapeChar)
            // inside of a word it is no formatting, and IDs stay readable in the file
            .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, escapeChar)
            .replace(/:(?=\/\/)/g, escapeChar)
            .replace(/\bwww\./gi, match => `${match.slice(0, -1)}#46;`)
            .replace(/^-/, escapeChar)
            .replace(/^(\d+)([.)])(?=\s|$)/, (_match, digits: string, char: string) => digits + escapeChar(char))
    );
}

/**
 * The lines of the diagram, with the fence around them, or `null` if the device needs none
 *
 * @param name the name of the device
 * @param uses all uses of the device; two uses with the same key and the same alias are drawn as two arrows
 * @param compare the order of texts
 */
export function buildDiagram(
    name: string,
    uses: DiagramUse[],
    compare: (a: string, b: string) => number,
): string[] | null {
    const places = new Map<string, DiagramUse>();
    uses.forEach(use => places.set(JSON.stringify([use.source, use.key]), use));
    if (places.size < MIN_PLACES_OF_DIAGRAM || places.size > MAX_PLACES_OF_DIAGRAM) {
        return null;
    }
    let aliases = [...new Set(uses.map(use => use.alias).filter((id): id is string => !!id))].sort(compare);
    if (places.size + aliases.length > MAX_NODES || uses.length + aliases.length > MAX_ARROWS) {
        aliases = [];
    }

    const lines = ['```mermaid', 'flowchart LR'];
    const nodes = new Map<string, string>();
    const sorted = [...places].sort(
        ([keyA, a], [keyB, b]) => compare(a.source, b.source) || compare(a.place, b.place) || compare(keyA, keyB),
    );
    const sources = [...new Set(sorted.map(([, use]) => use.source))];
    sources.forEach((source, i) => {
        lines.push(`    subgraph s${i}["${diagramText(source)}"]`);
        for (const [key, use] of sorted) {
            if (use.source === source) {
                const node = `p${nodes.size}`;
                nodes.set(key, node);
                lines.push(`        ${node}["${diagramText(use.place)}"]`);
            }
        }
        lines.push('    end');
    });
    aliases.forEach((alias, i) => lines.push(`    a${i}(["${diagramText(alias)}"])`));
    lines.push(`    d[["${diagramText(name)}"]]`);

    const arrows = new Set<string>();
    for (const [key] of sorted) {
        const ofPlace = uses
            .filter(use => JSON.stringify([use.source, use.key]) === key)
            .sort((a, b) => compare(a.alias || '', b.alias || '') || compare(a.label, b.label));
        for (const use of ofPlace) {
            const index = use.alias ? aliases.indexOf(use.alias) : -1;
            const target = index === -1 ? 'd' : `a${index}`;
            arrows.add(`    ${nodes.get(key)} ${use.dashed ? '-.->' : '-->'}|"${diagramText(use.label)}"| ${target}`);
        }
    }
    lines.push(...arrows);
    aliases.forEach((_alias, i) => lines.push(`    a${i} --> d`));
    lines.push('```');
    return lines;
}
