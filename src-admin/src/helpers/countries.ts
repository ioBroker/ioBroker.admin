import { I18n, type Translate } from '@iobroker/gui-components';

import countries from '../assets/json/countries.json';

/** Countries, which are shown at the top of the country lists */
const TOP_COUNTRIES: string[] = ['Germany', 'Austria', 'Switzerland'];

/** Not selectable entry between the top countries and all others */
export const COUNTRY_SEPARATOR = '---------';

/** Old names, which can still be stored in the system configuration, and the names used now */
const RENAMED_COUNTRIES: Record<string, string> = {
    "Korea, Democratic People'S Republic of": "Korea, Democratic People's Republic of",
    "Lao People'S Democratic Republic": "Lao People's Democratic Republic",
    'Libyan Arab Jamahiriya': 'Libya',
    'Macedonia, The Former Yugoslav Republic of': 'North Macedonia',
    RWANDA: 'Rwanda',
    Swaziland: 'Eswatini',
};

/** The list is sorted only once per language */
let cache: { lang: string; names: string[] } | null = null;

/**
 * Current name of a stored country. Names that were not changed are returned as they are
 *
 * @param name English name of the country as it is stored in the system configuration
 */
export function normalizeCountry(name: string | undefined): string {
    return name ? RENAMED_COUNTRIES[name] || name : '';
}

/**
 * English names of the countries in the order they are shown: the top countries, the separator
 * and then all other countries sorted by their name in the current language
 *
 * @param t translate function
 * @param current the selected country. If it does not exist anymore, it is added to the end, so it stays visible
 */
export function getCountryList(t: Translate, current?: string): string[] {
    const lang = I18n.getLanguage();
    if (cache?.lang !== lang) {
        const collator = new Intl.Collator(lang);
        const others = countries
            .map(country => country.name)
            .filter(name => !TOP_COUNTRIES.includes(name))
            .sort((a, b) => collator.compare(t(a), t(b)));
        cache = { lang, names: [...TOP_COUNTRIES, COUNTRY_SEPARATOR, ...others] };
    }
    return current && !cache.names.includes(current) ? [...cache.names, current] : cache.names;
}
