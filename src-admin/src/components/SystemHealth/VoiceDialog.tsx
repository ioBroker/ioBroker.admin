import React, { useEffect, useState } from 'react';
import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    FormHelperText,
    Link,
    MenuItem,
    Stack,
    Switch,
    TextField,
} from '@mui/material';
import type { AdminConnection } from '@iobroker/gui-components';
import semver from 'semver';
import type { Translate } from './messages';
import { DEFAULT_VOICE, type SettingsChange, type VoiceSettings } from './types';
import { recognitionOfBrowser } from './voice';

/** The last version of `assistant` without the message `transcribe`, with which Mio gets the text of the speech */
const ASSISTANT_WITHOUT_TRANSCRIBE = '1.20.0';

/**
 * The assistant can make text of the speech for Mio
 *
 * @param version its version; unknown: maybe
 */
function knowsTranscribe(version: string | undefined): boolean {
    const valid = semver.valid(semver.coerce(version || ''));
    return !valid || semver.gt(valid, ASSISTANT_WITHOUT_TRANSCRIBE);
}

interface Props {
    socket: AdminConnection;
    voice: VoiceSettings | undefined;
    /** May the user change the settings: only administrators */
    canChange: boolean;
    onChange: (change: SettingsChange) => void;
    onClose: () => void;
    t: Translate;
}

/** The AI of the system settings, as `system.ai` holds it */
interface SystemAi {
    provider?: string;
    model?: string;
}

/**
 * How the user talks with Mio, for the whole system: who answers, who makes text of the speech, and the port of the
 * HTTPS page for the microphone
 */
export default function VoiceDialog({ socket, voice, canChange, onChange, onClose, t }: Props): React.JSX.Element {
    const settings = { ...DEFAULT_VOICE, ...voice };
    const [instances, setInstances] = useState<{
        assistant: { id: string; version?: string }[];
        piAgent: { id: string }[];
    }>({
        assistant: [],
        piAgent: [],
    });
    const [ai, setAi] = useState<SystemAi | null>(null);
    const [port, setPort] = useState(String(settings.port));
    const [model, setModel] = useState(settings.sttModel);

    useEffect(() => {
        const ids = (list: ioBroker.InstanceObject[]): { id: string; version?: string }[] =>
            list.map(obj => ({ id: obj._id.replace(/^system\.adapter\./, ''), version: obj.common?.version }));
        Promise.all([socket.getAdapterInstances('assistant'), socket.getAdapterInstances('pi-agent')])
            .then(([assistant, piAgent]) => setInstances({ assistant: ids(assistant), piAgent: ids(piAgent) }))
            .catch(() => {
                // no rights to read the instances: only the AI of admin is offered
            });
        socket
            .getObject('system.ai')
            .then(obj => setAi((obj?.native as SystemAi | undefined) || {}))
            .catch(() => setAi({}));
    }, [socket]);

    const brains = [
        { value: 'admin', label: t('The AI of the system settings') },
        ...instances.assistant.map(({ id }) => ({ value: id, label: `ioBroker.assistant (${id})` })),
        ...instances.piAgent.map(({ id }) => ({ value: id, label: `pi-agent (${id})` })),
    ];
    if (!brains.some(brain => brain.value === settings.brain)) {
        brains.push({ value: settings.brain, label: settings.brain });
    }
    const recognitions: { value: string; label: string; disabled?: boolean }[] = [
        { value: 'browser', label: t('The speech recognition of the browser') },
        { value: 'ai', label: t('The AI of the system settings (OpenAI compatible)') },
        ...instances.assistant.map(({ id, version }) =>
            knowsTranscribe(version)
                ? { value: id, label: `ioBroker.assistant (${id})` }
                : {
                      value: id,
                      label: `ioBroker.assistant (${id}): ${t('needs a version newer than %s', ASSISTANT_WITHOUT_TRANSCRIBE)}`,
                      disabled: true,
                  },
        ),
    ];
    // the chosen assistant cannot make text of the speech
    const tooOld = instances.assistant.find(item => item.id === settings.stt && !knowsTranscribe(item.version));
    if (!recognitions.some(stt => stt.value === settings.stt)) {
        recognitions.push({ value: settings.stt, label: settings.stt });
    }
    const usesAi = settings.brain === 'admin' || settings.stt === 'ai';
    const summary = settings.summary ?? DEFAULT_VOICE.summary;
    const aiReady = !!ai?.model && !!ai.provider;

    function savePort(): void {
        const value = parseInt(port, 10);
        if (value > 0 && value < 65536 && value !== settings.port) {
            onChange({ voice: { port: value } });
        } else {
            setPort(String(settings.port));
        }
    }

    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth="sm"
            fullWidth
            aria-labelledby="mio-voice-title"
        >
            <DialogTitle id="mio-voice-title">{t('Talk to Mio')}</DialogTitle>
            <DialogContent dividers>
                <Stack spacing={2.5}>
                    {!canChange ? <Alert severity="info">{t('Only administrators may change this.')}</Alert> : null}
                    <TextField
                        select
                        variant="standard"
                        disabled={!canChange}
                        label={t('Who answers')}
                        value={settings.brain}
                        onChange={event => onChange({ voice: { brain: event.target.value } })}
                    >
                        {brains.map(brain => (
                            <MenuItem
                                key={brain.value}
                                value={brain.value}
                            >
                                {brain.label}
                            </MenuItem>
                        ))}
                    </TextField>
                    <TextField
                        select
                        variant="standard"
                        disabled={!canChange}
                        label={t('Who understands the speech')}
                        value={settings.stt}
                        helperText={
                            settings.stt === 'browser'
                                ? t('Chrome, Edge and Safari; the recording goes to Google or Apple. Not in Firefox.')
                                : settings.stt === 'ai'
                                  ? t('The recording goes to the AI of the system settings, e.g. OpenAI Whisper.')
                                  : t('The speech recognition that is set up in the assistant.')
                        }
                        onChange={event => onChange({ voice: { stt: event.target.value } })}
                    >
                        {recognitions.map(stt => (
                            <MenuItem
                                key={stt.value}
                                value={stt.value}
                                disabled={stt.disabled}
                            >
                                {stt.label}
                            </MenuItem>
                        ))}
                    </TextField>
                    {tooOld ? (
                        <Alert severity="warning">
                            {t(
                                '%s %s cannot make text of the speech yet: it needs a version of assistant newer than %s. Choose another speech recognition.',
                                tooOld.id,
                                tooOld.version || '',
                                ASSISTANT_WITHOUT_TRANSCRIBE,
                            )}
                        </Alert>
                    ) : null}
                    {settings.stt === 'browser' && !recognitionOfBrowser() ? (
                        <Alert severity="warning">
                            {t('This browser has no speech recognition. Choose another one in the settings of Mio.')}
                        </Alert>
                    ) : null}
                    {settings.stt === 'ai' ? (
                        <TextField
                            variant="standard"
                            disabled={!canChange}
                            label={t('Model of the speech recognition')}
                            placeholder="whisper-1"
                            value={model}
                            onChange={event => setModel(event.target.value)}
                            onBlur={() =>
                                model.trim() !== settings.sttModel && onChange({ voice: { sttModel: model.trim() } })
                            }
                        />
                    ) : null}
                    <div>
                        <FormControlLabel
                            disabled={!canChange}
                            control={
                                <Switch
                                    checked={summary}
                                    onChange={event => onChange({ voice: { summary: event.target.checked } })}
                                />
                            }
                            label={t('After a check, the AI sums up what Mio found')}
                        />
                        <FormHelperText>
                            {t(
                                "A few sentences in Mio's speech bubble, from whoever answers. The findings of the page go to it, once for each state of the system.",
                            )}
                        </FormHelperText>
                    </div>
                    {usesAi && ai && !aiReady ? (
                        <Alert severity="warning">
                            {t('No AI is set up yet.')}{' '}
                            <Link href="#tab-intro/system/tabAi">{t('Open the AI in the system settings')}</Link>
                        </Alert>
                    ) : null}
                    <TextField
                        variant="standard"
                        type="number"
                        disabled={!canChange}
                        label={t('Port for the microphone (HTTPS)')}
                        helperText={t(
                            'Only when admin runs without HTTPS: browsers give the microphone only to secure pages, so it opens in a window of its own on this port.',
                        )}
                        value={port}
                        onChange={event => setPort(event.target.value)}
                        onBlur={savePort}
                        slotProps={{ htmlInput: { min: 1, max: 65535 } }}
                    />
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    onClick={onClose}
                >
                    {t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
