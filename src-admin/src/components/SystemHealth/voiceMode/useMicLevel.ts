import { useEffect, type RefObject } from 'react';

/**
 * While Mio listens, the level of the microphone goes to the CSS variable `--mio-level` (0 - 1) of the element: the
 * glow around Mio grows with the voice. Without a microphone, or when the browser refuses it, nothing happens: the
 * listening works without it.
 *
 * @param element the element that gets the variable
 * @param active Mio listens
 */
export function useMicLevel(element: RefObject<HTMLElement | null>, active: boolean): void {
    useEffect(() => {
        const node = element.current;
        if (!node || !active || !navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
            return undefined;
        }
        let stopped = false;
        let frame = 0;
        let stream: MediaStream | null = null;
        let context: AudioContext | null = null;
        navigator.mediaDevices
            .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
            .then(media => {
                if (stopped) {
                    media.getTracks().forEach(track => track.stop());
                    return;
                }
                stream = media;
                context = new AudioContext();
                const analyser = context.createAnalyser();
                analyser.fftSize = 512;
                context.createMediaStreamSource(media).connect(analyser);
                const samples = new Uint8Array(analyser.fftSize);
                let shown = 0;
                const tick = (): void => {
                    analyser.getByteTimeDomainData(samples);
                    let sum = 0;
                    for (const sample of samples) {
                        const v = (sample - 128) / 128;
                        sum += v * v;
                    }
                    // a voice is about 0.02 - 0.2: stretched to 0 - 1, rising fast and falling slowly
                    const level = Math.min(1, Math.sqrt(sum / samples.length) * 6);
                    shown = level > shown ? level : shown * 0.9;
                    node.style.setProperty('--mio-level', shown.toFixed(3));
                    frame = requestAnimationFrame(tick);
                };
                tick();
            })
            .catch(() => {
                // no level: the glow just breathes
            });
        return () => {
            stopped = true;
            cancelAnimationFrame(frame);
            stream?.getTracks().forEach(track => track.stop());
            void context?.close();
            node.style.setProperty('--mio-level', '0');
        };
    }, [element, active]);
}
