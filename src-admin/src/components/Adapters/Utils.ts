export interface RepoInfo {
    stable?: boolean;
    name?: ioBroker.Translated;
    repoTime: string;
    recommendedVersions?: {
        nodeJsAccepted: number[];
        nodeJsRecommended: number;
        npmRecommended: number;
    };
}

export interface RepoAdapterObject extends ioBroker.AdapterCommon {
    versionDate: string;
    published?: string;
    controller?: boolean;
    stat?: number;
    node?: string;
    allowAdapterInstall?: boolean;
    allowAdapterUpdate?: boolean;
    allowAdapterDelete?: boolean;
    allowAdapterReadme?: boolean;
    allowAdapterRating?: boolean;
    stable?: string;
    latestVersion?: string;
}

/** Link for the license icon: the page with the license information (prices, where to buy), else the license text */
export function extractUrlLink(adapterRepo: RepoAdapterObject): string {
    return adapterRepo?.licenseInformation?.link || extractLicenseTextUrl(adapterRepo);
}

/**
 * URL of the license text that the license dialog loads.
 *
 * Not `licenseInformation.link`: that one names the page with the license information - prices, where to buy - which is
 * often an HTML page that the browser may not read from another origin (CORS). The license text itself comes from the
 * repository of the adapter, like for an adapter without `licenseInformation`.
 */
export function extractLicenseTextUrl(adapterRepo: RepoAdapterObject): string {
    if (!adapterRepo) {
        return '';
    }

    // Check for deprecated licenseUrl
    // @ts-expect-error licenseUrl is deprecated
    let url = adapterRepo.licenseUrl;

    if (!url || !url.includes('/LICENSE') || !url.includes('raw.githubusercontent.com')) {
        url = adapterRepo.extIcon;
        if (!url) {
            url = adapterRepo.readme;
            if (!url) {
                console.error(`No extIcon for ${adapterRepo.name || JSON.stringify(adapterRepo)}`);
                return '';
            }
            url = url.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/');
            if (url.includes('/main')) {
                url = `${url.split('/main')[0]}/main/LICENSE`;
            } else if (url.includes('/master')) {
                url = `${url.split('/master')[0]}/master/LICENSE`;
            }
        }
        if (url.includes('/main')) {
            url = `${url.split('/main')[0]}/main/LICENSE`;
        } else if (url.includes('/master')) {
            url = `${url.split('/master')[0]}/master/LICENSE`;
        } else {
            return '';
        }
    }

    return url;
}

/**
 * Extract the pure adapter name from an installation source.
 *
 * The js-controller accepts very different sources for the `url` command, so the adapter name must be
 * guessed to be able to create an instance afterwards:
 * `xyz`, `iobroker.xyz`, `iobroker.xyz@1.2.3`, `Author/ioBroker.xyz`,
 * `https://github.com/Author/ioBroker.xyz/tarball/main`, `/opt/iobroker/ioBroker.xyz-1.2.3.tgz`
 *
 * @param source URL, npm package name or file path the adapter was installed from
 * @returns the adapter name in lower case or null if it cannot be determined
 */
export function extractAdapterName(source: string): string | null {
    if (!source) {
        return null;
    }

    // cut off the query string and the anchor, like in `.../ioBroker.xyz/tarball/main?token=1`
    const url = source.trim().split('?')[0].split('#')[0];

    // packed adapter, like `/opt/iobroker/ioBroker.spotify-premium-1.6.0.tgz`
    const packed = url.match(/iobroker\.([a-z\d][a-z\d_-]*?)-\d+\.\d+\.\d+[^/\\]*\.tgz$/i);
    if (packed) {
        return packed[1].toLowerCase();
    }

    const named = url.match(/iobroker\.([a-z\d][a-z\d_-]*)/i);
    if (named) {
        return named[1].toLowerCase();
    }

    // the pure adapter name, as it can be entered in the "Custom" tab
    if (/^[a-z\d][a-z\d_-]*$/i.test(url)) {
        return url.toLowerCase();
    }

    return null;
}

/** `[git+][https://][www.]github.com/<owner>/<repo>...` or `raw.githubusercontent.com/<owner>/<repo>...` */
const GITHUB_LINK_REGEX =
    /^(?:git\+)?(?:https?:\/\/)?(?:www\.)?(?:github\.com|raw\.githubusercontent\.com)\/([^/\s]+)\/([^/\s?#]+)/i;

/**
 * Extract `owner/repo` from a GitHub link like `https://github.com/Author/ioBroker.xyz/blob/main/README.md`
 * or `https://raw.githubusercontent.com/Author/ioBroker.xyz/main/admin/xyz.png`
 */
function extractGitHubOwnerRepo(link: string | undefined): string | null {
    if (!link || typeof link !== 'string') {
        return null;
    }
    const match = link.trim().match(GITHUB_LINK_REGEX);
    if (!match) {
        return null;
    }
    return `${match[1]}/${match[2].replace(/\.git$/i, '')}`.toLowerCase();
}

/**
 * The GitHub repository of an adapter as it is listed in the repository (sources-dist.json).
 *
 * @param adapter the adapter object of the repository
 * @returns `owner/ioBroker.name` in lower case or null if it cannot be determined
 */
export function getOfficialGitHubRepo(adapter: RepoAdapterObject): string | null {
    if (!adapter) {
        return null;
    }
    // meta is not in the type
    const links = [(adapter as { meta?: string }).meta, adapter.readme, adapter.extIcon];
    for (const link of links) {
        const repo = extractGitHubOwnerRepo(link);
        if (repo) {
            return repo;
        }
    }
    return null;
}

/**
 * The GitHub repository of an installation source of the "Custom" tab.
 *
 * Recognized: `https://github.com/Author/ioBroker.xyz[/tree|tarball/...]`, `github.com/Author/ioBroker.xyz`,
 * `git+https://github.com/Author/ioBroker.xyz.git` and `Author/ioBroker.xyz`.
 * npm names, versions and paths to `.tgz` files are no GitHub sources.
 *
 * @param url the installation source
 * @returns `owner/repo` in lower case or null if it is not a GitHub source
 */
export function parseGitHubSource(url: string): string | null {
    if (!url || typeof url !== 'string') {
        return null;
    }
    const source = url.trim();
    if (/\.tgz$/i.test(source.split('?')[0].split('#')[0])) {
        return null;
    }
    const repo = extractGitHubOwnerRepo(source);
    if (repo) {
        return repo;
    }
    // short form of the js-controller: `Author/ioBroker.xyz`
    const short = source.match(/^([a-z\d][a-z\d_.-]*)\/(iobroker\.[a-z\d][a-z\d_-]*)(?:[#@].*)?$/i);
    if (short) {
        return `${short[1]}/${short[2]}`.toLowerCase();
    }
    return null;
}
