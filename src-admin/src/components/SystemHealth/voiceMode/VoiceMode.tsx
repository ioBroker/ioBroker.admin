import React, { useEffect, useRef, useState } from 'react';
import Cat, { type Pose } from '../Cat';
import Iobi from '../Iobi';
import type { VoiceConversation, VoicePhase } from './useVoiceConversation';
import { useMicLevel } from './useMicLevel';
import { plainText } from '../voice';
import type { VoiceTexts } from './types';
import './voiceMode.css';

interface Props {
    conversation: VoiceConversation;
    texts: VoiceTexts;
    onClose: () => void;
    /** On a page of its own (the HTTPS page), not above admin */
    page?: boolean;
}

const POSES: Record<VoicePhase, Pose> = {
    idle: 'sitting',
    listening: 'listening',
    thinking: 'thinking',
    speaking: 'speaking',
    repairing: 'walking',
};

/** At most this many IDs of a repair are shown */
const SHOWN_IDS = 5;

function MicIcon({ off }: { off: boolean }): React.JSX.Element {
    return (
        <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
        >
            <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5.3-3a5.3 5.3 0 0 1-10.6 0H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 6-6.9h-1.7z" />
            {off ? (
                <path
                    d="M4 4l16 16"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                />
            ) : null}
        </svg>
    );
}

function CloseIcon(): React.JSX.Element {
    return (
        <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
        >
            <path
                d="M6 6l12 12M18 6L6 18"
                strokeWidth="2.4"
                strokeLinecap="round"
            />
        </svg>
    );
}

function StopIcon(): React.JSX.Element {
    return (
        <svg
            viewBox="0 0 24 24"
            width="26"
            height="26"
            aria-hidden="true"
        >
            <rect
                x="6"
                y="6"
                width="12"
                height="12"
                rx="2"
                fill="currentColor"
            />
        </svg>
    );
}

function SendIcon(): React.JSX.Element {
    return (
        <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
        >
            <path d="M3 20.5V14l9-2-9-2V3.5L22 12z" />
        </svg>
    );
}

/** In the place of Mio for those who switched him off: a help symbol that does not move */
function HelpMark(): React.JSX.Element {
    return (
        <svg
            className="mio-figure"
            viewBox="0 0 170 138"
            aria-hidden="true"
        >
            <circle
                cx="85"
                cy="69"
                r="50"
                fill="#1d3550"
                stroke="#5aaee0"
                strokeWidth="5"
            />
            <path
                d="M70 55a15 15 0 1 1 22 13c-5 3-7 6-7 11v3"
                fill="none"
                stroke="#ffffff"
                strokeWidth="9"
                strokeLinecap="round"
            />
            <circle
                cx="85"
                cy="97"
                r="5.5"
                fill="#ffffff"
            />
        </svg>
    );
}

/**
 * The voice mode: Mio in the middle of a dark page, what was said and answered under him, and a bar with a field to
 * type, the microphone and the end of the conversation, like a call
 */
export default function VoiceMode({ conversation: c, texts, onClose, page }: Props): React.JSX.Element {
    const [text, setText] = useState('');
    const root = useRef<HTMLDivElement>(null);
    const glow = useRef<HTMLButtonElement>(null);
    useMicLevel(glow, c.phase === 'listening');
    // Escape ends the talk at once
    useEffect(() => root.current?.focus(), []);

    const status =
        c.phase === 'listening'
            ? texts.listening
            : c.phase === 'thinking'
              ? texts.thinking
              : c.phase === 'speaking'
                ? texts.speaking
                : c.phase === 'repairing'
                  ? texts.repairing
                  : c.muted
                    ? texts.muted
                    : texts.tapToTalk;
    const you = c.phase === 'listening' ? c.interim : c.said;
    const deletes = c.proposals.some(item => item.deletes);

    function submit(event: React.FormEvent): void {
        event.preventDefault();
        if (text.trim()) {
            c.send(text);
            setText('');
        }
    }

    return (
        <div
            ref={root}
            tabIndex={-1}
            className={`mio-vm${page ? ' mio-vm-page' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={texts.title}
            onKeyDown={event => event.key === 'Escape' && onClose()}
        >
            <div className="mio-vm-stage">
                <button
                    ref={glow}
                    type="button"
                    className={`mio-vm-mio mio-vm-${c.phase}`}
                    aria-label={c.phase === 'idle' ? texts.tapToTalk : status}
                    onClick={c.tap}
                    disabled={c.phase === 'thinking' || c.phase === 'repairing'}
                >
                    <span
                        className="mio-vm-glow"
                        aria-hidden="true"
                    />
                    {texts.plain ? (
                        <HelpMark />
                    ) : texts.figure === 'iobi' ? (
                        <Iobi pose={POSES[c.phase]} />
                    ) : (
                        <Cat pose={POSES[c.phase]} />
                    )}
                </button>
                <div
                    className="mio-vm-status"
                    aria-live="polite"
                >
                    {status}
                </div>
                <div className="mio-vm-captions">
                    {you ? <p className="mio-vm-you">{you}</p> : null}
                    {c.answer && c.phase !== 'thinking' ? (
                        <p
                            className="mio-vm-answer"
                            aria-live="polite"
                        >
                            {plainText(c.answer)}
                        </p>
                    ) : null}
                    {c.error ? (
                        <p
                            className="mio-vm-error"
                            role="alert"
                        >
                            {c.error}
                        </p>
                    ) : null}
                </div>
                {c.proposals.length ? (
                    <div className="mio-vm-proposals">
                        <ul>
                            {c.proposals.map(item => (
                                <li key={item.id}>
                                    <strong>{item.text}</strong>
                                    <span>{item.detail}</span>
                                    {item.ids.length ? (
                                        <code>
                                            {item.ids.slice(0, SHOWN_IDS).join(', ')}
                                            {item.ids.length > SHOWN_IDS ? ', …' : ''}
                                        </code>
                                    ) : null}
                                </li>
                            ))}
                        </ul>
                        {deletes ? <p className="mio-vm-warning">{texts.deletes}</p> : null}
                        <div className="mio-vm-choice">
                            <button
                                type="button"
                                className="mio-vm-yes"
                                onClick={() => c.decide(true)}
                            >
                                {texts.yesRepair}
                            </button>
                            <button
                                type="button"
                                onClick={() => c.decide(false)}
                            >
                                {texts.no}
                            </button>
                        </div>
                    </div>
                ) : null}
            </div>
            <form
                className="mio-vm-bar"
                onSubmit={submit}
            >
                <input
                    value={text}
                    placeholder={texts.typeMessage}
                    aria-label={texts.typeMessage}
                    onChange={event => setText(event.target.value)}
                />
                {text.trim() ? (
                    <button
                        type="submit"
                        className="mio-vm-round"
                        aria-label={texts.send}
                        title={texts.send}
                    >
                        <SendIcon />
                    </button>
                ) : null}
                {c.phase === 'speaking' ? (
                    <button
                        type="button"
                        className="mio-vm-round mio-vm-stop"
                        aria-label={texts.stop || 'Stop'}
                        title={texts.stop || 'Stop'}
                        onClick={c.stop}
                    >
                        <StopIcon />
                    </button>
                ) : null}
                <button
                    type="button"
                    className={`mio-vm-round${c.muted ? ' mio-vm-off' : ''}`}
                    aria-label={c.muted ? texts.unmute : texts.mute}
                    title={c.muted ? texts.unmute : texts.mute}
                    aria-pressed={c.muted}
                    onClick={c.toggleMute}
                >
                    <MicIcon off={c.muted} />
                </button>
                <button
                    type="button"
                    className="mio-vm-round mio-vm-close"
                    aria-label={texts.close}
                    title={texts.close}
                    onClick={onClose}
                >
                    <CloseIcon />
                </button>
            </form>
        </div>
    );
}
