import React from 'react';
import VoiceMode from './VoiceMode';
import { useVoiceConversation } from './useVoiceConversation';
import type { MioBackend, VoiceListenMode, VoiceTexts } from './types';

interface Props {
    backend: MioBackend;
    /** The language of the speech, e.g. `de` or `zh-CN` */
    lang: string;
    mode: VoiceListenMode;
    texts: VoiceTexts;
    onClose: () => void;
}

/** The voice mode above admin, when admin itself may use the microphone (HTTPS or localhost) */
export default function VoiceCall({ backend, lang, mode, texts, onClose }: Props): React.JSX.Element {
    // opened by a click on the microphone: Mio may listen and speak at once
    const conversation = useVoiceConversation({ backend, lang, mode, texts, autoStart: true });
    return (
        <VoiceMode
            conversation={conversation}
            texts={texts}
            onClose={onClose}
        />
    );
}
