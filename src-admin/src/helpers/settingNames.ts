/**
 * The settings of an instance with the names the user knows from its settings page. Only for adapters with a JSON config
 */

/** The part of the connection that is needed here */
interface FileSocket {
    readFile(adapter: string, fileName: string): Promise<unknown>;
}

/** A text of the JSON config: with `i18n` it is translated by a file of the adapter */
type ConfigText = string | Partial<Record<ioBroker.Languages, string>>;

/** An element of the JSON config */
interface ConfigItem {
    label?: ConfigText;
    /** The elements of a panel or tab */
    items?: Record<string, ConfigItem>;
    i18n?: boolean | string | Record<string, ConfigText>;
}

const cache = new Map<string, Promise<Record<string, string>>>();

async function readJson(socket: FileSocket, adapter: string, fileName: string): Promise<unknown> {
    const answer = await socket.readFile(`${adapter}.admin`, fileName);
    const text = (answer as { file?: unknown } | null)?.file ?? answer;
    return JSON.parse(String(text));
}

/**
 * Get the names of all settings
 *
 * @param config the JSON config
 * @param translate translates a text
 */
function collectNames(config: ConfigItem, translate: (text: ConfigText) => string): Record<string, string> {
    const names: Record<string, string> = {};
    for (const [key, item] of Object.entries(config.items ?? {})) {
        if (item.items) {
            Object.assign(names, collectNames(item, translate));
        } else if (item.label && !names[key]) {
            names[key] = translate(item.label).replace(/\s*:\s*$/, '');
        }
    }
    return names;
}

async function readNames(
    socket: FileSocket,
    adapter: string,
    lang: ioBroker.Languages,
): Promise<Record<string, string>> {
    const config = (await readJson(socket, adapter, 'jsonConfig.json')) as ConfigItem;
    let words: Record<string, ConfigText> = {};
    if (config.i18n && typeof config.i18n === 'object') {
        words = config.i18n;
    } else if (config.i18n) {
        const dir = typeof config.i18n === 'string' ? config.i18n : 'i18n';
        words = (await readJson(socket, adapter, `${dir}/${lang}.json`)
            .catch(() => readJson(socket, adapter, `${dir}/${lang}/translations.json`))
            .catch(() => ({}))) as Record<string, string>;
    }
    const getText = (text: ConfigText): string => (typeof text === 'string' ? text : text[lang] || text.en || '');
    return collectNames(config, text => getText(typeof text === 'string' ? (words[text] ?? text) : text));
}

/**
 * Get the names of the settings of an adapter as its settings page shows them
 *
 * @param socket the connection
 * @param adapter name of the adapter
 * @param lang the language
 * @returns name per attribute of `native`, empty if they are not known
 */
export function getSettingNames(
    socket: FileSocket,
    adapter: string,
    lang: ioBroker.Languages,
): Promise<Record<string, string>> {
    const key = `${adapter}/${lang}`;
    const known = cache.get(key) ?? readNames(socket, adapter, lang).catch(() => ({}));
    cache.set(key, known);
    return known;
}
