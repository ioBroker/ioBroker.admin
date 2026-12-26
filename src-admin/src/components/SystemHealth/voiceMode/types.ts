/**
 * The voice mode of Mio: a page of its own where the user just talks and Mio answers aloud, like a call. It runs in
 * admin itself (HTTPS or localhost) or on the HTTPS page of the admin adapter (admin over plain HTTP), which asks
 * through the admin page that opened it.
 */

/** One turn of the conversation */
export interface Turn {
    role: 'user' | 'assistant';
    content: string;
}

/** A repair that Mio proposes, as the voice mode shows it before the user allows it */
export interface Proposal {
    /** The ID of the finding */
    id: string;
    /** What Mio changes, e.g. "Set the log level of hue.0 to info" */
    text: string;
    /** The finding itself */
    detail: string;
    /** The IDs that are changed or deleted, at most a few */
    ids: string[];
    /** The repair deletes objects: it is only done by a click, never by voice */
    deletes: boolean;
}

/** What Mio answers */
export interface MioReply {
    answer: string;
    /** The repairs that Mio proposes */
    proposals: Proposal[];
}

/** What the voice mode needs from admin: in admin itself directly, on the HTTPS page through the admin page */
export interface MioBackend {
    /** Ask the brain of Mio, with the conversation so far */
    ask(text: string, history: Turn[]): Promise<MioReply>;
    /** Make text of a recording, with the speech recognition of the settings of Mio */
    transcribe(audio: { mime: string; data: ArrayBuffer }): Promise<string>;
    /** Do the repairs with the rights of the user */
    repair(ids: string[]): Promise<{ fixed: number; errors: string[] }>;
}

/** How the voice mode listens: the speech recognition of the browser, or recordings for the one of admin */
export type VoiceListenMode = 'browser' | 'record';

/** The texts of the voice mode, translated by admin: the HTTPS page has no translations of its own */
export interface VoiceTexts {
    /** Without Mio: a help symbol that does not move in his place (see `plain.tsx`) */
    plain?: boolean;
    /** Iobix in the place of Mio */
    figure?: 'iobi';
    title: string;
    tapToTalk: string;
    listening: string;
    thinking: string;
    speaking: string;
    /** The button that stops Mio talking; missing in the texts of an older admin tab */
    stop?: string;
    repairing: string;
    muted: string;
    typeMessage: string;
    send: string;
    mute: string;
    unmute: string;
    close: string;
    yesRepair: string;
    no: string;
    deletes: string;
    /** Said when a "yes" would delete objects: that needs a click */
    deleteByClick: string;
    /** `%s`: how many */
    repaired: string;
    /** `%s`: the error */
    repairFailed: string;
    alright: string;
    noAnswer: string;
    didNotHear: string;
    noRecognition: string;
    microphoneBlocked: string;
    lost: string;
    /** In admin: the browser did not open the tab */
    blocked: string;
}
