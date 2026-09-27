/**
 * Service to encode AudioBuffers into 320kbps MP3 directly in-browser using a background Web Worker.
 */

export async function encodeAudioBufferToMp3(
  audioBuffer: AudioBuffer,
  onProgress?: (progress: number) => void
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    // Instantiate background Web Worker
    const worker = new Worker(
      new URL('../workers/mp3EncoderWorker.ts', import.meta.url),
      { type: 'module' }
    );

    const sampleRate = audioBuffer.sampleRate;
    const numChannels = audioBuffer.numberOfChannels;
    const leftChannel = audioBuffer.getChannelData(0);
    const rightChannel = numChannels > 1 ? audioBuffer.getChannelData(1) : undefined;

    worker.onmessage = (event: MessageEvent) => {
      const { type, progress, buffer, error } = event.data;

      if (type === 'progress') {
        if (onProgress) {
          onProgress(progress);
        }
      } else if (type === 'done') {
        worker.terminate();
        const blob = new Blob([buffer], { type: 'audio/mp3' });
        resolve(blob);
      } else if (type === 'error') {
        worker.terminate();
        reject(new Error(error || 'MP3 encoding failed in Web Worker'));
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      reject(new Error(`Web Worker error during MP3 encoding: ${err.message}`));
    };

    // Send channels data to worker (copying arrays so AudioBuffer remains untouched)
    const leftCopy = new Float32Array(leftChannel);
    const rightCopy = rightChannel ? new Float32Array(rightChannel) : undefined;

    const transferList: Transferable[] = [leftCopy.buffer];
    if (rightCopy) {
      transferList.push(rightCopy.buffer);
    }

    worker.postMessage(
      {
        leftChannel: leftCopy,
        rightChannel: rightCopy,
        sampleRate,
        bitrate: 320,
      },
      transferList
    );
  });
}
