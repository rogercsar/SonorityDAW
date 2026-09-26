import { useState, useCallback, useRef } from 'react';
import RecordRTC, { StereoAudioRecorder } from 'recordrtc';

export interface UseAudioRecorderReturn {
  isRecording: boolean;
  recordingDuration: number;
  startRecording: (stream: MediaStream, sampleRate?: number) => Promise<void>;
  stopRecording: () => Promise<{ blob: Blob; buffer: AudioBuffer }>;
  pauseRecording: () => void;
  resumeRecording: () => void;
}

/**
 * Hook para gravação de áudio em formato linear WAV puro (32-bit Float32 / PCM),
 * sem perdas ou compressão destrutiva, utilizando RecordRTC e StereoAudioRecorder.
 */
export function useAudioRecorder(audioContext?: AudioContext): UseAudioRecorderReturn {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);

  const recorderRef = useRef<RecordRTC | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  const startRecording = useCallback(
    async (stream: MediaStream, sampleRate?: number) => {
      const ctx = audioContext || new (window.AudioContext || (window as any).webkitAudioContext)();
      const targetSampleRate = sampleRate || ctx.sampleRate || 48000;

      const recorder = new RecordRTC(stream, {
        type: 'audio',
        mimeType: 'audio/wav',
        recorderType: StereoAudioRecorder,
        numberOfAudioChannels: 2,
        desiredSampRate: targetSampleRate,
        bufferSize: 4096,
        disableLogs: true,
      });

      recorder.startRecording();
      recorderRef.current = recorder;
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
    return new Promise((resolve, reject) => {
      const recorder = recorderRef.current;
      if (!recorder) {
        reject(new Error('Recorder não foi inicializado.'));
        return;
      }

      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      recorder.stopRecording(async () => {
        try {
          const blob = recorder.getBlob();
          const arrayBuffer = await blob.arrayBuffer();
          const ctx = audioContext || new (window.AudioContext || (window as any).webkitAudioContext)();
          const buffer = await ctx.decodeAudioData(arrayBuffer);

          setIsRecording(false);
          try {
            recorder.destroy();
          } catch {}
          recorderRef.current = null;

          resolve({ blob, buffer });
        } catch (err) {
          setIsRecording(false);
          recorderRef.current = null;
          reject(err);
        }
      });
    });
  }, [audioContext]);

  const pauseRecording = useCallback(() => {
    if (recorderRef.current && isRecording) {
      recorderRef.current.pauseRecording();
    }
  }, [isRecording]);

  const resumeRecording = useCallback(() => {
    if (recorderRef.current && isRecording) {
      recorderRef.current.resumeRecording();
    }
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
