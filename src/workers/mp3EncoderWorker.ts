import { Mp3Encoder } from '@breezystack/lamejs';

export interface Mp3EncodeRequest {
  leftChannel: Float32Array;
  rightChannel?: Float32Array;
  sampleRate: number;
  bitrate?: number; // Default 320 kbps
}

self.onmessage = (event: MessageEvent<Mp3EncodeRequest>) => {
  try {
    const { leftChannel, rightChannel, sampleRate, bitrate = 320 } = event.data;
    const channels = rightChannel ? 2 : 1;
    const encoder = new Mp3Encoder(channels, sampleRate, bitrate);

    const numSamples = leftChannel.length;
    const leftInt16 = new Int16Array(numSamples);
    const rightInt16 = rightChannel ? new Int16Array(numSamples) : undefined;

    // Convert Float32 samples [-1.0, 1.0] to 16-bit PCM
    for (let i = 0; i < numSamples; i++) {
      const leftSample = Math.max(-1, Math.min(1, leftChannel[i]));
      leftInt16[i] = leftSample < 0 ? Math.floor(leftSample * 0x8000) : Math.floor(leftSample * 0x7fff);

      if (rightChannel && rightInt16) {
        const rightSample = Math.max(-1, Math.min(1, rightChannel[i]));
        rightInt16[i] = rightSample < 0 ? Math.floor(rightSample * 0x8000) : Math.floor(rightSample * 0x7fff);
      }
    }

    const mp3Chunks: Uint8Array[] = [];
    const blockSize = 1152;
    let lastProgressReport = 0;

    for (let i = 0; i < numSamples; i += blockSize) {
      const leftChunk = leftInt16.subarray(i, i + blockSize);
      const rightChunk = rightInt16 ? rightInt16.subarray(i, i + blockSize) : undefined;

      const mp3buf = encoder.encodeBuffer(leftChunk, rightChunk);
      if (mp3buf && mp3buf.length > 0) {
        // lamejs can return Int8Array, convert to Uint8Array view
        mp3Chunks.push(new Uint8Array(mp3buf.buffer, mp3buf.byteOffset, mp3buf.length));
      }

      const progress = (i + blockSize) / numSamples;
      if (progress - lastProgressReport >= 0.05 || i + blockSize >= numSamples) {
        lastProgressReport = progress;
        self.postMessage({ type: 'progress', progress: Math.min(1, progress) });
      }
    }

    const flushBuf = encoder.flush();
    if (flushBuf && flushBuf.length > 0) {
      mp3Chunks.push(new Uint8Array(flushBuf.buffer, flushBuf.byteOffset, flushBuf.length));
    }

    // Combine all chunks into a single ArrayBuffer
    const totalBytes = mp3Chunks.reduce((acc, chunk) => acc + chunk.length, 0);
    const resultBuffer = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of mp3Chunks) {
      resultBuffer.set(chunk, offset);
      offset += chunk.length;
    }

    (self as any).postMessage(
      { type: 'done', buffer: resultBuffer.buffer },
      [resultBuffer.buffer]
    );
  } catch (err: any) {
    (self as any).postMessage({ type: 'error', error: err?.message || String(err) });
  }
};
