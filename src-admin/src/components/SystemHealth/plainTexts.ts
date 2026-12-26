/**
 * The texts of the system status without Mio (see `plain.tsx`): each text that names him, in plain words, and what
 * Iobix says instead of him. Without React, so that the tests can read it.
 */
import type { HealthFigure } from '../../helpers/adminSettings';
import type { Translate } from './messages';

/** The texts that name Mio, in plain words: the key of the translation of each */
export const PLAIN: Record<string, string> = {
    'Let Mio fix it': 'Fix it',
    'Let Mio fix all of them': 'Fix all of them',
    'May Mio do this?': 'Make these changes?',
    'Mio changes the objects with your rights.': 'The objects are changed with your rights.',
    'Ask Mio': 'Ask the assistant',
    'Ask Mio...': 'Ask the assistant...',
    'Mio is waking up %s': 'Waking up %s',
    'Mio talks with you on his own page.': 'The conversation runs on a page of its own.',
    'Open Mio with HTTPS': 'Open the page with HTTPS',
    'Mio is thinking...': 'Thinking...',
    'How Mio talks': 'Settings of the assistant',
    'Talk to Mio': 'Talk to the assistant',
    'Write to Mio': 'Write to the assistant',
    'Pet Mio': 'System status',
    'Mio is sniffing around your system...': 'Checking the system...',
    'Mio sums it up...': 'Summing up...',
    'Mio can fix %s of them': '%s of them can be fixed',
    'What Mio checks': 'What is checked',
    'The host has just started. Mio waits until %s before reporting instances that are not running.':
        'The host has just started. Instances that are not running are reported from %s on.',
    'Mio could not ask the scripts and views: %s': 'The scripts and views could not be asked: %s',
    'You may not change objects: Mio only reports.': 'You may not change objects: the problems are only reported.',
    'Mio fixed %s problems': '%s problems fixed',
    'Mio has no answer': 'No answer',
    'This browser has no speech recognition. Choose another one in the settings of Mio.':
        'This browser has no speech recognition. Choose another one in the settings of the assistant.',
    'After a check, the AI sums up what Mio found': 'After a check, the AI sums up what was found',
    "A few sentences in Mio's speech bubble, from whoever answers. The findings of the page go to it, once for each state of the system.":
        'A few sentences at the top of the page, from whoever answers. The findings of the page go to it, once for each state of the system.',
    'Tap Mio and talk': 'Tap and talk',
    'Mio is listening...': 'Listening...',
    'Mio is speaking... tap him to interrupt': 'Speaking... tap to interrupt',
    'Mio is repairing...': 'Repairing...',
    'Mio did not hear anything': 'Nothing was heard',
    'The browser does not let Mio use the microphone. Allow it in the address bar.':
        'The browser does not allow the microphone. Allow it in the address bar.',
    'Mio purrs: everything is fine': 'Everything is fine',
    'Mio is relaxed': 'Almost everything is fine',
    'Mio keeps an eye on it': 'Some things need attention',
    'Mio is restless': 'Several problems need attention',
    "Mio's fur is standing on end": 'Serious problems',
};

/** Translates as `t`, but the texts that name Mio in plain words */
export function plainTranslate(t: Translate): Translate {
    return (key: string, ...args: string[]): string => t(PLAIN[key] || key, ...args);
}

/** What fits only a cat, as Iobix says it: a power button with gloves and sneakers */
export const IOBI: Record<string, string> = {
    'Pet Mio': 'Press Iobix',
    'Mio is sniffing around your system...': 'Iobix is checking your system...',
    'Mio purrs: everything is fine': 'Iobix glows: everything is fine',
    "Mio's fur is standing on end": 'Iobix is about to blow a fuse',
    'Nothing to chase. Mio plays with his ball of yarn.': 'Nothing to do. Iobix is on standby.',
    'Show the cat Mio on the overview when all is well': 'Show Iobix on the overview when all is well',
    'Someone is taking a nap. That is actually my job.': 'Someone is switched off. That is actually my job.',
    'Something points into the void. I chased it, there was nothing.':
        'Something points into the void. I pressed it, nothing happened.',
    'A device does not answer. I already meowed.': 'A device does not answer. I already waved.',
    'I have nine lives. Your ioBroker has only one.':
        'I can be switched on again and again. Without a backup, your ioBroker cannot.',
    'All is well. I will lie down again.': 'All is well. I am going back to standby.',
    'Even with cat eyes I see nothing over there.': 'No light over there. I pressed and pressed.',
    'Fast asleep. Wake it up, or I will sit on its keyboard.': 'Switched off. One press and it runs again.',
    'The line to the controller is cut. I did not chew on it, promise.':
        'The line to the controller is cut. I did not trip over it, promise.',
    'No answer from the device. I meowed twice.': 'No answer from the device. I knocked twice.',
    'It runs in a mode the adapter does not know. Like a cat that barks.':
        'It runs in a mode the adapter does not know. Like a light switch that rings.',
    'An alias that points at nothing. Not even I chase that.':
        'An alias that points at nothing. A switch without a wire.',
    'Two want the same seat. Like me and the dog on the sofa.': 'Two want the same seat. Two plugs, one socket.',
    'Odd characters in the name. Even I do not walk on the keyboard like that.':
        'Odd characters in the name. Even I type better, and I wear gloves.',
    'A leaf that grows branches. Even my scratching post is built better.':
        'A leaf that grows branches. Not even my cables do that.',
    'It heard you, but does not nod. Fine for a cat, odd for a switch.':
        'It heard you, but does not nod. From one switch to another: that is rude.',
    'It whispers from far away. Even my ears hardly catch it.': 'It whispers from far away. I hardly catch it.',
    'Old cats are cute. Old Node.js is not.': 'Old switches have charm. Old Node.js does not.',
    'That is not a value, that is a whole hairball.': 'That is not a value, that is a whole cable drum.',
    '%s reported this itself. I only carried it in, like a mouse.': '%s reported this itself. I only passed it on.',
    // the name declines in these: Russian, Ukrainian and Polish need other forms than for Mio
    'May Mio do this?': 'May Iobix do this?',
    'Mio could not ask the scripts and views: %s': 'Iobix could not ask the scripts and views: %s',
    'Mio fixed %s problems': 'Iobix fixed %s problems',
    'Talk to Mio': 'Talk to Iobix',
    'Ask Mio...': 'Ask Iobix...',
    'This browser has no speech recognition. Choose another one in the settings of Mio.':
        'This browser has no speech recognition. Choose another one in the settings of Iobix.',
    'Mio has no answer': 'Iobix has no answer',
    'Write to Mio': 'Write to Iobix',
    'Ask Mio': 'Ask Iobix',
    "A few sentences in Mio's speech bubble, from whoever answers. The findings of the page go to it, once for each state of the system.":
        "A few sentences in Iobix's speech bubble, from whoever answers. The findings of the page go to it, once for each state of the system.",
    'Tap Mio and talk': 'Tap Iobix and talk',
    'The browser does not let Mio use the microphone. Allow it in the address bar.':
        'The browser does not let Iobix use the microphone. Allow it in the address bar.',
    'Open Mio with HTTPS': 'Open Iobix with HTTPS',
};

/**
 * His name in the texts about Mio, also as Russian and Ukrainian write it. Mio does not decline, Iobix does: the texts
 * in which the name is not the subject have their own translation in `IOBI` (Russian, Ukrainian, Polish, German genitive)
 */
const NAMES: [RegExp, string][] = [
    [/Mio/g, 'Iobix'],
    [/Мио/g, 'Иобикс'],
    [/Міо/g, 'Іобікс'],
];

/** Translates as `t`, but Iobix speaks instead of Mio */
export function iobiTranslate(t: Translate): Translate {
    return (key: string, ...args: string[]): string => {
        const text = t(IOBI[key] || key);
        const named = NAMES.reduce((result, [mio, iobi]) => result.replace(mio, iobi), text);
        // the values only now: a device may be called Mio
        return named === text
            ? t(IOBI[key] || key, ...args)
            : args.reduce((r, arg) => r.replace('%s', () => arg), named);
    };
}

/**
 * The translation for who shows the system status
 *
 * @param figure Mio, Iobix or nobody
 * @param t the translation of admin
 */
export function figureTranslate(figure: HealthFigure, t: Translate): Translate {
    return figure === 'iobi' ? iobiTranslate(t) : figure === 'none' ? plainTranslate(t) : t;
}
