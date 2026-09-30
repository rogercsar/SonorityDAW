class SonorityRecorderProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const chunkSeconds = options.processorOptions?.chunkSeconds || 3;
    this.chunkFrames = Math.max(128, Math.floor(sampleRate * chunkSeconds));
    this.peakFrames = Math.max(128, Math.floor(sampleRate * 0.05));
    this.left = new Float32Array(this.chunkFrames);
    this.right = new Float32Array(this.chunkFrames);
    this.chunkOffset = 0;
    this.peakOffset = 0;
    this.peak = 0;
    this.stopped = false;
    this.paused = false;
    this.port.onmessage = (event) => {
      if (event.data?.type === 'flush') {
        this.flushChunk();
        this.stopped = true;
        this.port.postMessage({ type: 'flushed' });
      } else if (event.data?.type === 'pause') {
        this.paused = true;
      } else if (event.data?.type === 'resume') {
        this.paused = false;
      }
    };
  }

  flushChunk() {
    if (this.chunkOffset === 0) return;
    const left = this.left.slice(0, this.chunkOffset);
    const right = this.right.slice(0, this.chunkOffset);
    this.port.postMessage({ type: 'chunk', left, right, sampleRate }, [left.buffer, right.buffer]);
    this.chunkOffset = 0;
  }

  process(inputs, outputs) {
    if (this.stopped) return false;
    const input = inputs[0];
    const output = outputs[0];
    if (output) output.forEach((channel) => channel.fill(0));
    if (this.paused) return true;
    if (!input || input.length === 0 || input[0].length === 0) return true;

    const leftInput = input[0];
    const rightInput = input[1] || leftInput;
    for (let frame = 0; frame < leftInput.length; frame++) {
      const leftSample = leftInput[frame];
      const rightSample = rightInput[frame];
      this.left[this.chunkOffset] = leftSample;
      this.right[this.chunkOffset] = rightSample;
      this.chunkOffset++;

      this.peak = Math.max(this.peak, Math.abs(leftSample), Math.abs(rightSample));
      this.peakOffset++;
      if (this.peakOffset >= this.peakFrames) {
        this.port.postMessage({ type: 'peak', value: this.peak });
        this.peak = 0;
        this.peakOffset = 0;
      }

      if (this.chunkOffset >= this.chunkFrames) this.flushChunk();
    }
    return true;
  }
}

registerProcessor('sonority-recorder', SonorityRecorderProcessor);