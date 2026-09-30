import { useState, useCallback, useRef } from 'react';
import { audioEngine } from '../services/audioEngine';

export interface UseAudioRecorderReturn {
  isRecording: boolean;
  recordingDuration: number;
  startRecording: (stream: MediaStream, sampleRate?: number) => Promise<void>;
  stopRecording: () => Promise<{ blob: Blob; buffer: AudioBuffer }>;
  pauseRecording: () => void;
  resumeRecording: () => void;
}

let workletModule: Promise<void> | null = null;

async function ensureWorklet(ctx: AudioContext): Promise<void> {
  if (!ctx.audioWorklet) throw new Error('AudioWorklet não é suportado neste navegador.');
  if (!workletModule) {
    workletModule = ctx.audioWorklet.addModule(
      new URL('sonority-recorder.worklet.js', document.baseURI).href
    ).catch((error) => {
      workletModule = null;
      throw error;
    });
  }
  await workletModule;
}

export function useAudioRecorder(audioContext?: AudioContext): UseAudioRecorderReturn {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);

  const workletRef = useRef<AudioWorkletNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const chunksRef = useRef<Array<{ left: Float32Array; right: Float32Array }>>([]);
  const sampleRateRef = useRef(48000);
  const targetSampleRateRef = useRef(48000);
  const flushRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  const startRecording = useCallback(
    async (stream: MediaStream, sampleRate?: number) => {
      const ctx = audioContext || new (window.AudioContext || (window as any).webkitAudioContext)();
      if (ctx.state === 'suspended') await ctx.resume();
      await ensureWorklet(ctx);

      const source = ctx.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(ctx, 'sonority-recorder', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: 'max',
        processorOptions: { chunkSeconds: 3 },
      });
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      source.connect(worklet);
      worklet.connect(silentGain);
      silentGain.connect(ctx.destination);
      chunksRef.current = [];
      sampleRateRef.current = ctx.sampleRate;
      targetSampleRateRef.current = sampleRate || ctx.sampleRate;
      worklet.port.onmessage = (event: MessageEvent) => {
        if (event.data?.type === 'chunk') {
          chunksRef.current.push({
            left: event.data.left as Float32Array,
            right: event.data.right as Float32Array,
          });
        } else if (event.data?.type === 'flushed') {
          flushRef.current?.();
          flushRef.current = null;
        }
      };

      workletRef.current = worklet;
      sourceRef.current = source;
      silentGainRef.current = silentGain;
      setIsRecording(true);
      startTimeRef.current = Date.now();
      setRecordingDuration(0);

      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => {
        setRecordingDuration((Date.now() - startTimeRef.current) / 1000);
      }, 100);
    },
    [audioContext]
  );

  const stopRecording = useCallback(async (): Promise<{ blob: Blob; buffer: AudioBuffer }> => {
    const worklet = workletRef.current;
    const ctx = audioContext || new (window.AudioContext || (window as any).webkitAudioContext)();
    if (!worklet) throw new Error('AudioWorklet não foi inicializado.');
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('Timeout ao finalizar a gravação.')), 2000);
        flushRef.current = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        worklet.port.postMessage({ type: 'flush' });
      });

      const frames = chunksRef.current.reduce((sum, chunk) => sum + chunk.left.length, 0);
      if (frames === 0) throw new Error('A gravação não capturou áudio.');
      let buffer = ctx.createBuffer(2, frames, sampleRateRef.current);
      let offset = 0;
      chunksRef.current.forEach((chunk) => {
        buffer.getChannelData(0).set(chunk.left, offset);
        buffer.getChannelData(1).set(chunk.right, offset);
        offset += chunk.left.length;
      });

      const targetSampleRate = targetSampleRateRef.current;
      if (targetSampleRate !== buffer.sampleRate) {
        const OfflineContext = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
        const offline = new OfflineContext(2, Math.ceil(buffer.duration * targetSampleRate), targetSampleRate);
        const source = offline.createBufferSource();
        source.buffer = buffer;
        source.connect(offline.destination);
        source.start();
        buffer = await offline.startRendering();
      }

      const blob = audioEngine.audioBufferToWavBlob(buffer);
      return { blob, buffer };
    } finally {
      try { sourceRef.current?.disconnect(); } catch {}
      try { worklet.port.close(); } catch {}
      try { worklet.disconnect(); } catch {}
      try { silentGainRef.current?.disconnect(); } catch {}
      workletRef.current = null;
      sourceRef.current = null;
      silentGainRef.current = null;
      chunksRef.current = [];
      flushRef.current = null;
      setIsRecording(false);
    }
  }, [audioContext]);

  const pauseRecording = useCallback(() => {
    if (workletRef.current && isRecording) workletRef.current.port.postMessage({ type: 'pause' });
  }, [isRecording]);

  const resumeRecording = useCallback(() => {
    if (workletRef.current && isRecording) workletRef.current.port.postMessage({ type: 'resume' });
  }, [isRecording]);

  return {
    isRecording,
    recordingDuration,
    startRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
  };
}
