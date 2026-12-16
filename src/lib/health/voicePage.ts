/**
 * The page of the HTTPS server for the microphone (see `voiceServer.ts`). A browser gives the microphone only to a
 * page of a secure origin, and admin often runs over plain HTTP: the health page then opens this page in a window of
 * its own. The page only listens: it sends what it heard (the text of the speech recognition of the browser, or the
 * recording) with `postMessage` to the admin page that opened it, and shows what that page tells it. It has no data
 * and no connection to ioBroker of its own.
 *
 * Messages to the opener: `mio-voice-ready`, `mio-voice-listening`, `mio-voice-text` `{text}`, `mio-voice-audio`
 * `{mime, data}`, `mio-voice-error` `{error}`. From the opener: `mio-voice-init` `{texts, lang, mode}`,
 * `mio-voice-listen`, `mio-voice-stop`, `mio-voice-state` `{phase, text?}`, `mio-voice-close`.
 */

/** The script of the page. Plain ES2017: no build step, it is served as it is */
const SCRIPT = `
(function () {
    'use strict';
    var params = new URLSearchParams(location.search);
    var origin = params.get('origin') || '';
    var lang = params.get('lang') || 'en';
    var mode = 'browser';
    var phase = 'idle';
    var current = null;
    var texts = {
        title: 'Talk to Mio',
        talk: 'Tap and speak',
        listening: 'Listening... tap to stop',
        thinking: 'Mio is thinking...',
        speaking: 'Mio is speaking...',
        notFromAdmin: 'Open this window with the microphone on the system status page of admin.',
        noRecognition: 'This browser has no speech recognition. Choose another one in the settings of Mio.',
        noRecorder: 'This browser cannot record here.',
        lost: 'The page of admin was closed. You can close this window.'
    };
    var $ = function (id) { return document.getElementById(id); };
    var opener = window.opener;

    /** Only the admin page on the same host may open this page: it gets what the microphone heard */
    function allowed(value) {
        try {
            var url = new URL(value);
            return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname === location.hostname;
        } catch (e) {
            return false;
        }
    }

    function render() {
        document.title = texts.title;
        $('title').textContent = texts.title;
        $('status').textContent = phase === 'listening' ? texts.listening
            : phase === 'thinking' ? texts.thinking
            : phase === 'speaking' ? texts.speaking
            : texts.talk;
        document.body.className = phase;
    }

    function fail(text) {
        $('status').textContent = text;
        $('talk').disabled = true;
    }

    if (!opener || !allowed(origin)) {
        fail(texts.notFromAdmin);
        return;
    }

    function send(message, transfer) {
        try {
            opener.postMessage(message, origin, transfer || []);
        } catch (e) {
            fail(texts.lost);
        }
    }

    function setPhase(value) {
        phase = value;
        render();
    }

    function listenBrowser() {
        var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Recognition) {
            $('heard').textContent = texts.noRecognition;
            send({ type: 'mio-voice-error', error: 'no-recognition' });
            return;
        }
        var recognition = new Recognition();
        var heard = '';
        var error = '';
        recognition.lang = lang;
        recognition.interimResults = true;
        recognition.continuous = false;
        recognition.onresult = function (event) {
            var interim = '';
            for (var i = event.resultIndex; i < event.results.length; i++) {
                if (event.results[i].isFinal) {
                    heard += event.results[i][0].transcript;
                } else {
                    interim += event.results[i][0].transcript;
                }
            }
            $('heard').textContent = heard + interim;
        };
        recognition.onerror = function (event) {
            error = event.error || 'error';
        };
        recognition.onend = function () {
            current = null;
            setPhase('idle');
            if (heard.trim()) {
                send({ type: 'mio-voice-text', text: heard.trim() });
            } else {
                send({ type: 'mio-voice-error', error: error || 'no-speech' });
            }
        };
        current = recognition;
        recognition.start();
        setPhase('listening');
        send({ type: 'mio-voice-listening' });
    }

    function listenRecord() {
        if (!navigator.mediaDevices || !window.MediaRecorder) {
            $('heard').textContent = texts.noRecorder;
            send({ type: 'mio-voice-error', error: 'no-recorder' });
            return;
        }
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(
            function (stream) {
                var types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
                var type = types.filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0] || '';
                var recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
                var chunks = [];
                var Context = window.AudioContext || window.webkitAudioContext;
                var context = new Context();
                var analyser = context.createAnalyser();
                analyser.fftSize = 1024;
                context.createMediaStreamSource(stream).connect(analyser);
                var samples = new Uint8Array(analyser.fftSize);
                var started = Date.now();
                var lastVoice = started;
                var spoke = false;
                // stops after a pause of the speaker, or when nobody speaks
                var timer = setInterval(function () {
                    analyser.getByteTimeDomainData(samples);
                    var sum = 0;
                    for (var i = 0; i < samples.length; i++) {
                        var v = (samples[i] - 128) / 128;
                        sum += v * v;
                    }
                    var now = Date.now();
                    if (Math.sqrt(sum / samples.length) > 0.03) {
                        spoke = true;
                        lastVoice = now;
                    }
                    if ((spoke && now - lastVoice > 1300) || (!spoke && now - started > 7000) || now - started > 20000) {
                        stop();
                    }
                }, 100);
                function stop() {
                    clearInterval(timer);
                    if (recorder.state !== 'inactive') {
                        recorder.stop();
                    }
                }
                recorder.ondataavailable = function (event) {
                    if (event.data && event.data.size) {
                        chunks.push(event.data);
                    }
                };
                recorder.onstop = function () {
                    stream.getTracks().forEach(function (track) { track.stop(); });
                    context.close();
                    current = null;
                    setPhase('idle');
                    if (!spoke) {
                        send({ type: 'mio-voice-error', error: 'no-speech' });
                        return;
                    }
                    var mime = recorder.mimeType || type || 'audio/webm';
                    new Blob(chunks, { type: mime }).arrayBuffer().then(function (data) {
                        send({ type: 'mio-voice-audio', mime: mime, data: data }, [data]);
                    });
                };
                current = { stop: stop };
                recorder.start(250);
                setPhase('listening');
                send({ type: 'mio-voice-listening' });
            },
            function (error) {
                send({ type: 'mio-voice-error', error: 'microphone: ' + ((error && error.name) || error) });
            }
        );
    }

    function listen() {
        if (current) {
            current.stop();
            return;
        }
        $('heard').textContent = '';
        $('answer').textContent = '';
        if (mode === 'record') {
            listenRecord();
        } else {
            listenBrowser();
        }
    }

    window.addEventListener('message', function (event) {
        var data = event.data;
        if (event.origin !== origin || event.source !== opener || !data || typeof data !== 'object') {
            return;
        }
        if (data.type === 'mio-voice-init') {
            var given = data.texts || {};
            Object.keys(texts).forEach(function (key) {
                if (typeof given[key] === 'string' && given[key]) {
                    texts[key] = given[key];
                }
            });
            lang = typeof data.lang === 'string' && data.lang ? data.lang : lang;
            mode = data.mode === 'record' ? 'record' : 'browser';
            document.documentElement.lang = lang;
            render();
        } else if (data.type === 'mio-voice-listen') {
            if (!current) {
                listen();
            }
        } else if (data.type === 'mio-voice-stop') {
            if (current) {
                current.stop();
            }
        } else if (data.type === 'mio-voice-state') {
            if (typeof data.text === 'string') {
                $('answer').textContent = data.text;
            }
            if (!current && typeof data.phase === 'string') {
                setPhase(data.phase);
            }
        } else if (data.type === 'mio-voice-close') {
            window.close();
        }
    });

    $('talk').addEventListener('click', listen);
    // the server stops when nobody used it for a while; an open window keeps it running
    setInterval(function () {
        if (opener.closed) {
            fail(texts.lost);
            return;
        }
        fetch('ping', { cache: 'no-store' }).catch(function () {});
    }, 60000);
    render();
    send({ type: 'mio-voice-ready' });
})();
`;

const STYLE = `
:root { color-scheme: light dark; font-family: system-ui, sans-serif; }
body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 16px; padding: 24px; box-sizing: border-box; text-align: center; background: Canvas; color: CanvasText; }
h1 { font-size: 20px; margin: 0; }
#talk { width: 128px; height: 128px; border-radius: 50%; border: none; cursor: pointer; background: #3184c4; color: #fff;
    box-shadow: 0 0 0 0 rgba(49, 132, 196, .5); }
#talk:disabled { background: #888; cursor: default; }
#talk svg { width: 56px; height: 56px; fill: currentColor; }
.listening #talk { background: #e0434f; animation: pulse 1.2s infinite; }
.thinking #talk, .speaking #talk { background: #5aaee0; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(224, 67, 79, .55); } 100% { box-shadow: 0 0 0 28px rgba(224, 67, 79, 0); } }
@media (prefers-reduced-motion: reduce) { .listening #talk { animation: none; } }
#status { font-size: 15px; opacity: .8; }
#heard { font-style: italic; min-height: 1.4em; }
#answer { max-width: 32em; min-height: 1.4em; }
`;

/**
 * The HTML of the page
 *
 * @param nonce the nonce of the inline script and style, as the Content-Security-Policy of the answer names it
 */
export function voicePage(nonce: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Mio</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<h1 id="title">Mio</h1>
<button id="talk" type="button" aria-label="Microphone"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 6-6.9h-2z"/></svg></button>
<div id="status" role="status"></div>
<div id="heard"></div>
<div id="answer" aria-live="polite"></div>
<script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`;
}
