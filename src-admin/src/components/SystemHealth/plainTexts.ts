/**
 * The texts of the system status without Mio (see `plain.tsx`): each text that names him, in plain words. Without
 * React, so that the tests can read it.
 */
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
    'Mio sees: everything is fine': 'Everything is fine',
    'Mio sees: almost everything is fine': 'Almost everything is fine',
    'Mio sees: some things need attention': 'Some things need attention',
    'Mio sees: several problems need attention': 'Several problems need attention',
    'Mio sees: serious problems': 'Serious problems',
};

/** Translates as `t`, but the texts that name Mio in plain words */
export function plainTranslate(t: Translate): Translate {
    return (key: string, ...args: string[]): string => t(PLAIN[key] || key, ...args);
}
