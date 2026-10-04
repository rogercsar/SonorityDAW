import { useEffect, useRef } from 'react';
import { audioEngine } from '../services/audioEngine';
import { virtualInstrumentEngine } from '../services/virtualInstrumentEngine';

/**
 * useTrackVolume
 *
 * High-performance VU meter hook that drives a DOM element's style directly
 * from inside a requestAnimationFrame loop — zero React state mutations,
 * zero re-renders.
 *
 * Algorithm (Post-Fader RMS + Peak-Hold with Smooth Decay):
 *   1. Read raw PCM samples from the track's AnalyserNode via
 *      getByteTimeDomainData (time-domain waveform, range 0–255, centre = 128).
 *   2. Also poll virtualInstrumentEngine.getTrackPeak() so that Tone.js synths
 *      (piano, synth, drums, etc.) are captured even before the gainNode has
 *      propagated through the Web Audio graph.
 *   3. Compute the peak absolute value from both sources (0.0–1.0).
 *   4. Apply a smooth-decay coefficient of 0.85 so the bar falls gracefully
 *      when the signal drops instead of snapping to zero.
 *   5. Convert the result to a 0–100 percentage and write it to the caller's
 *      `levelRef.current` every animation frame.
 *
 * @param trackId    The track whose analyser to poll.
 * @param isMuted    When true the level is held at 0 without polling the API.
 * @param isActive   Gate flag — pass `isPlaying || isRecording` to prevent
 *                   unnecessary polling while the transport is stopped. When
 *                   false the loop still runs (to show decay) but the raw
 *                   sample reads are skipped and the decayed value drains to 0.
 *
 * @returns levelRef  A stable ref whose `.current` is updated each frame with
 *                    the current volume level (0–100). Pass this ref to a
 *                    `TrackVUMeter` component via its `levelRef` prop.
 */
export function useTrackVolume(
  trackId: string,
  isMuted: boolean,
  isActive: boolean
): React.MutableRefObject<number> {
  // Single stable ref: updated at 60fps, never causes React re-renders
  const levelRef = useRef<number>(0);

  useEffect(() => {
    let animId: number;
    // Pre-allocate the Uint8Array once; resize only if frequencyBinCount changes
    let dataArray: Uint8Array<ArrayBuffer> | null = null;

    const tick = () => {
      if (isMuted) {
        // Hard mute — decay to zero and stop updating DOM immediately
        levelRef.current = Math.max(0, levelRef.current * 0.85);
        animId = requestAnimationFrame(tick);
        return;
      }

      let rawPeak = 0;

      if (isActive) {
        // ── Source 1: Web Audio AnalyserNode (audio clips + playback) ────────
        const analyser = audioEngine.getTrackAnalyser(trackId);
        if (analyser) {
          const binCount = analyser.frequencyBinCount;
          if (!dataArray || dataArray.length !== binCount) {
            dataArray = new Uint8Array(binCount);
          }
          analyser.getByteTimeDomainData(dataArray);
          for (let i = 0; i < binCount; i++) {
            const v = Math.abs(dataArray[i] - 128) / 128;
            if (v > rawPeak) rawPeak = v;
          }
        }

        // ── Source 2: Input Monitor Analyser (Microphone / Real-Time Input when armed) ──
        const inputAnalyser = audioEngine.getTrackInputAnalyser(trackId);
        if (inputAnalyser) {
          const binCount = inputAnalyser.frequencyBinCount;
          if (!dataArray || dataArray.length !== binCount) {
            dataArray = new Uint8Array(binCount);
          }
          inputAnalyser.getByteTimeDomainData(dataArray);
          for (let i = 0; i < binCount; i++) {
            const v = Math.abs(dataArray[i] - 128) / 128;
            if (v > rawPeak) rawPeak = v;
          }
        }

        // ── Source 3: Virtual Instrument Engine (Tone.js synths / Live MIDI) ─────────────
        const viPeak = virtualInstrumentEngine.getTrackPeak(trackId);
        if (viPeak > rawPeak) rawPeak = viPeak;
      } else {
        // Monitoramento ao vivo quando o transporte está parado (teclado MIDI / instrumentos virtuais)
        const viPeak = virtualInstrumentEngine.getTrackPeak(trackId);
        if (viPeak > rawPeak) rawPeak = viPeak;
      }

      // ── Mapeamento Logarítmico dBFS Profissional (-60 dBFS a 0 dBFS) ──
      // Converte a amplitude linear (0..1) em escala perceptual de estúdio idêntica a DAWs de mercado
      let targetLevel = 0;
      if (rawPeak > 0.001) {
        const db = 20 * Math.log10(rawPeak); // -60 a 0 dBFS
        targetLevel = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
      }

      // ── Smooth Decay (coefficient 0.85 ≈ ~83ms half-life @ 60fps) ──────────
      const DECAY = 0.85;
      const newLevel = targetLevel > 0
        ? Math.max(targetLevel, levelRef.current * DECAY)
        : levelRef.current * DECAY;

      levelRef.current = Math.min(100, newLevel);

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(animId);
      // Reset on unmount so a remounted meter doesn't flash stale data
      levelRef.current = 0;
    };
  }, [trackId, isMuted, isActive]);

  return levelRef;
}
