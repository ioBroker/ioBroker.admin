import type { HealthFigure } from '../../../helpers/adminSettings';
import type { Translate } from '../messages';
import type { VoiceTexts } from './types';

/**
 * The texts of the voice mode in the language of the user
 *
 * @param t the translation of admin
 * @param figure who shows the system status: Mio, Iobix or nobody
 */
export function voiceTexts(t: Translate, figure: HealthFigure = 'mio'): VoiceTexts {
    return {
        plain: figure === 'none',
        figure: figure === 'iobi' ? figure : undefined,
        title: t('Talk to Mio'),
        tapToTalk: t('Tap Mio and talk'),
        listening: t('Mio is listening...'),
        thinking: t('Mio is thinking...'),
        speaking: t('Mio is speaking... tap him to interrupt'),
        stop: t('Stop speaking'),
        repairing: t('Mio is repairing...'),
        muted: t('The microphone is off'),
        typeMessage: t('Type a message'),
        send: t('Send'),
        mute: t('Switch the microphone off'),
        unmute: t('Switch the microphone on'),
        close: t('End the conversation'),
        yesRepair: t('Yes, repair'),
        no: t('No'),
        deletes: t('Deleted objects can only be restored from a backup.'),
        deleteByClick: t('This deletes objects: tap "Yes, repair" if I shall do it.'),
        repaired: t('Done, I repaired %s.'),
        repairFailed: t('That did not work: %s'),
        alright: t('Alright, I leave it as it is.'),
        noAnswer: t('Mio has no answer'),
        didNotHear: t('Mio did not hear anything'),
        noRecognition: t('This browser has no speech recognition. Choose another one in the settings of Mio.'),
        microphoneBlocked: t('The browser does not let Mio use the microphone. Allow it in the address bar.'),
        lost: t('The page of admin was closed. You can close this window.'),
        blocked: t('The browser blocked the window for the microphone. Allow pop-ups for admin.'),
    };
}
