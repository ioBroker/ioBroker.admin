import type { AdminConnection } from '@iobroker/gui-components';
import {
    adminSettingsLoaded,
    adminSettingsNow,
    changeAdminSettings,
    type HealthSwitch,
} from '../../helpers/adminSettings';
import { requestHealth } from './api';

/**
 * What each user kept in the browser before. Whether Mio pops up, sits on the overview and walks is now set for the
 * whole system in `system.config` (see `helpers/adminSettings.ts`), and what he checks in the admin adapter. Only the
 * problems that the user muted for a day stay in the browser.
 */

/** Until admin 8.4.1, the switches of Mio in the browser, by user: "false" if switched off */
const SWITCH_KEYS: Record<HealthSwitch, (user: string) => string> = {
    watch: user => `SystemHealth.${user}`,
    popup: user => `SystemHealth.${user}.popup`,
    mio: user => `SystemHealth.${user}.mio`,
    cat: user => `SystemHealth.${user}.cat`,
    stroll: user => `SystemHealth.${user}.stroll`,
};

/** The problems that the user muted for a day, with the time until when */
export const muteKey = (user: string): string => `SystemHealth.${user}.muted`;

export function readMuted(key: string): Record<string, number> {
    try {
        const saved = JSON.parse(window.localStorage.getItem(key) || '{}');
        return Object.fromEntries(
            Object.entries(saved).filter(([, until]) => typeof until === 'number' && until > Date.now()),
        ) as Record<string, number>;
    } catch {
        return {};
    }
}

function readList(key: string): string[] {
    try {
        const saved = JSON.parse(window.localStorage.getItem(key) || '[]');
        return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
    } catch {
        return [];
    }
}

/**
 * Admin 8.3.30 kept what Mio checks and what he does not report again in the browser: an administrator takes it to
 * the admin adapter once. The lists and the results that the browser kept are removed then.
 *
 * @param socket the connection
 * @param user the ID of the user
 * @param lang the language of the user
 */
export async function moveLocalSettings(
    socket: AdminConnection,
    user: string,
    lang: ioBroker.Languages,
): Promise<void> {
    await moveLocalSwitches(user).catch(() => {
        // e.g. without the right to change `system.config`: tried again the next time
    });
    const prefix = `SystemHealth.${user}.`;
    const keys = Object.keys(window.localStorage).filter(
        key =>
            key.startsWith(prefix) &&
            (key === `${prefix}checksOff` ||
                key === `${prefix}auditEvery` ||
                /\.(ignored|audit|audit\.running|score|muted)$/.test(key.slice(prefix.length - 1))),
    );
    // the muted problems of the user stay, also in the new place
    const oldMuted = keys.filter(key => key !== muteKey(user) && key.endsWith('.muted'));
    if (!keys.some(key => key !== muteKey(user))) {
        return;
    }
    const checksOff = readList(`${prefix}checksOff`);
    const ignored = keys.filter(key => key.endsWith('.ignored')).flatMap(readList);
    if (checksOff.length || ignored.length) {
        const details = await requestHealth(socket, { cmd: 'get' }, lang);
        if (details.canChange) {
            await requestHealth(
                socket,
                {
                    cmd: 'settings',
                    change: {
                        ignore: ignored,
                        checksOff: [...new Set([...details.settings.checksOff, ...checksOff])],
                    },
                },
                lang,
            );
        }
    }
    const muted = Object.assign(readMuted(muteKey(user)), ...oldMuted.map(readMuted)) as Record<string, number>;
    if (Object.keys(muted).length) {
        window.localStorage.setItem(muteKey(user), JSON.stringify(muted));
    }
    keys.filter(key => key !== muteKey(user)).forEach(key => window.localStorage.removeItem(key));
}

/**
 * Until admin 8.4.1 the switches of Mio were kept in the browser. What was switched off there goes to `system.config`
 * once, if nobody set the switches for the whole system yet; then the browser forgets them. If `system.config` cannot
 * be written, they stay and are tried again when admin is opened the next time.
 *
 * @param user the ID of the user
 */
async function moveLocalSwitches(user: string): Promise<void> {
    const keys = Object.entries(SWITCH_KEYS).map(([name, key]) => [name, key(user)] as [HealthSwitch, string]);
    const stored = keys.filter(([, key]) => window.localStorage.getItem(key) !== null);
    // without the settings of the system, it is not known whether somebody set them already
    if (!stored.length || !adminSettingsLoaded()) {
        return;
    }
    const off = stored.filter(([, key]) => window.localStorage.getItem(key) === 'false');
    if (off.length && !adminSettingsNow().health) {
        await changeAdminSettings({ health: Object.fromEntries(off.map(([name]) => [name, false])) });
    }
    stored.forEach(([, key]) => window.localStorage.removeItem(key));
}
