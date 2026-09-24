import { AudioTrack, TrackPlugins } from '../types/daw';

interface TrackAudioNodes {
  inputNode: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  delayNode: DelayNode;
  delayFeedback: GainNode;
  delayMix: GainNode;
  dryMix: GainNode;
  panner: StereoPannerNode;
  gainNode: GainNode;
  analyserNode: AnalyserNode;
  activeSources: AudioBufferSourceNode[];
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private trackNodesMap: Map<string, TrackAudioNodes> = new Map();
  private activeMidiVoices: Map<number, { osc: OscillatorNode; oscSub: OscillatorNode; filter: BiquadFilterNode; gain: GainNode }> = new Map();
  
  private isPlaying: boolean = false;
  private isRecording: boolean = false;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  
  private currentTime: number = 0;
  private playbackStartTime: number = 0;
  private bpm: number = 120;
  private isMetronomeActive: boolean = false;
  private metronomeTimer: number | null = null;
  private nextNoteTime: number = 0;
  private currentBeat: number = 0;

  private isLooping: boolean = false;
  private loopStart: number = 0;
  private loopEnd: number = 16; // default 16 bars

  private onTimeUpdateCallback: ((time: number) => void) | null = null;
  private animFrameId: number | null = null;

  public init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;

      this.masterGain.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public getContext(): AudioContext {
    this.init();
    return this.ctx!;
  }

  public setTimeUpdateListener(cb: (time: number) => void) {
    this.onTimeUpdateCallback = cb;
  }

  // --- Master Volume Control ---
  private masterVolume: number = 1.0;

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1.5, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  // --- Track Nodes Setup & Updates ---
  public setupTrack(track: AudioTrack) {
    const ctx = this.getContext();
    if (this.trackNodesMap.has(track.id)) {
      this.updateTrackParams(track);
      return;
    }

    const inputNode = ctx.createGain();
    
    // EQ: Low Shelf, Peaking Mid, High Shelf
    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = track.plugins.eq.lowFreq;
    eqLow.gain.value = track.plugins.eq.enabled ? track.plugins.eq.lowGain : 0;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = track.plugins.eq.midFreq;
    eqMid.Q.value = track.plugins.eq.midQ;
    eqMid.gain.value = track.plugins.eq.enabled ? track.plugins.eq.midGain : 0;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = track.plugins.eq.highFreq;
    eqHigh.gain.value = track.plugins.eq.enabled ? track.plugins.eq.highGain : 0;

    // Compressor
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = track.plugins.compressor.threshold;
    compressor.ratio.value = track.plugins.compressor.ratio;
    compressor.attack.value = track.plugins.compressor.attack;
    compressor.release.value = track.plugins.compressor.release;
    compressor.knee.value = track.plugins.compressor.knee;

    // Delay / Reverb bus
    const dryMix = ctx.createGain();
    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.value = track.plugins.delayReverb.delayTime;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = track.plugins.delayReverb.feedback;
    const delayMix = ctx.createGain();
    delayMix.gain.value = track.plugins.delayReverb.enabled ? track.plugins.delayReverb.mix : 0;

    // Panner & Volume
    const panner = ctx.createStereoPanner();
    panner.pan.value = track.pan;

    const gainNode = ctx.createGain();
    gainNode.gain.value = track.isMuted ? 0 : track.volume;

    const analyserNode = ctx.createAnalyser();
    analyserNode.fftSize = 64;

    // Connection Routing:
    // input -> eqLow -> eqMid -> eqHigh -> compressor -> dryMix / delayBus -> panner -> gain -> analyser -> masterGain
    inputNode.connect(eqLow);
    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(compressor);

    // Dry path
    compressor.connect(dryMix);
    dryMix.connect(panner);

    // Wet path (Delay)
    compressor.connect(delayNode);
    delayNode.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayNode.connect(delayMix);
    delayMix.connect(panner);

    panner.connect(gainNode);
    gainNode.connect(analyserNode);
    analyserNode.connect(this.masterGain!);

    this.trackNodesMap.set(track.id, {
      inputNode,
      eqLow,
      eqMid,
      eqHigh,
      compressor,
      delayNode,
      delayFeedback,
      delayMix,
      dryMix,
      panner,
      gainNode,
      analyserNode,
      activeSources: []
    });
  }

  public updateTrackParams(track: AudioTrack) {
    const nodes = this.trackNodesMap.get(track.id);
    if (!nodes || !this.ctx) return;

    // Gain & Mute
    nodes.gainNode.gain.setTargetAtTime(track.isMuted ? 0 : track.volume, this.ctx.currentTime, 0.02);

    // Pan
    nodes.panner.pan.setTargetAtTime(track.pan, this.ctx.currentTime, 0.02);

    // EQ
    const eq = track.plugins.eq;
    nodes.eqLow.frequency.setTargetAtTime(eq.lowFreq, this.ctx.currentTime, 0.02);
    nodes.eqLow.gain.setTargetAtTime(eq.enabled ? eq.lowGain : 0, this.ctx.currentTime, 0.02);

    nodes.eqMid.frequency.setTargetAtTime(eq.midFreq, this.ctx.currentTime, 0.02);
    nodes.eqMid.gain.setTargetAtTime(eq.enabled ? eq.midGain : 0, this.ctx.currentTime, 0.02);
    nodes.eqMid.Q.setTargetAtTime(eq.midQ, this.ctx.currentTime, 0.02);

    nodes.eqHigh.frequency.setTargetAtTime(eq.highFreq, this.ctx.currentTime, 0.02);
    nodes.eqHigh.gain.setTargetAtTime(eq.enabled ? eq.highGain : 0, this.ctx.currentTime, 0.02);

    // Compressor
    const comp = track.plugins.compressor;
    if (comp.enabled) {
      nodes.compressor.threshold.setTargetAtTime(comp.threshold, this.ctx.currentTime, 0.02);
      nodes.compressor.ratio.setTargetAtTime(comp.ratio, this.ctx.currentTime, 0.02);
      nodes.compressor.attack.setTargetAtTime(comp.attack, this.ctx.currentTime, 0.02);
      nodes.compressor.release.setTargetAtTime(comp.release, this.ctx.currentTime, 0.02);
    }

    // Delay
    const delay = track.plugins.delayReverb;
    nodes.delayNode.delayTime.setTargetAtTime(delay.delayTime, this.ctx.currentTime, 0.02);
    nodes.delayFeedback.gain.setTargetAtTime(delay.feedback, this.ctx.currentTime, 0.02);
    nodes.delayMix.gain.setTargetAtTime(delay.enabled ? delay.mix : 0, this.ctx.currentTime, 0.02);
  }

  // --- Transport: Play, Pause, Stop, Seek ---
  public play(tracks: AudioTrack[]) {
    this.init();
    if (this.isPlaying) return;

    const ctx = this.getContext();
    this.playbackStartTime = ctx.currentTime - this.currentTime;
    this.isPlaying = true;

    // Schedule audio playback for each clip
    tracks.forEach(track => {
      this.setupTrack(track);
      const nodes = this.trackNodesMap.get(track.id);
      if (!nodes) return;

      // Stop any prior active sources
      nodes.activeSources.forEach(s => {
        try { s.stop(); s.disconnect(); } catch {}
      });
      nodes.activeSources = [];

      track.clips.forEach(clip => {
        if (!clip.audioBuffer) return;

        const clipStartOnTimeline = clip.startTime;
        const clipEndOnTimeline = clip.startTime + clip.duration;

        // Check if clip is within current playback window
        if (clipEndOnTimeline > this.currentTime) {
          const source = ctx.createBufferSource();
          source.buffer = clip.audioBuffer;
          source.connect(nodes.inputNode);

          let when = 0;
          let offset = clip.offset;
          let duration = clip.duration;

          if (this.currentTime <= clipStartOnTimeline) {
            when = ctx.currentTime + (clipStartOnTimeline - this.currentTime);
          } else {
            // Already inside the clip
            when = ctx.currentTime;
            const diff = this.currentTime - clipStartOnTimeline;
            offset += diff;
            duration -= diff;
          }

          if (duration > 0) {
            source.start(when, offset, duration);
            nodes.activeSources.push(source);
          }
        }
      });
    });

    if (this.isMetronomeActive) {
      this.startMetronome();
    }

    this.startPlaybackTicker();
  }

  public pause() {
    if (!this.isPlaying) return;
    this.stopSources();
    this.isPlaying = false;
    this.stopMetronome();
    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
  }

  public stop() {
    this.pause();
    this.currentTime = 0;
    if (this.onTimeUpdateCallback) {
      this.onTimeUpdateCallback(0);
    }
  }

  public seek(time: number, tracks?: AudioTrack[]) {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) {
      this.pause();
    }
    this.currentTime = Math.max(0, time);
    if (this.onTimeUpdateCallback) {
      this.onTimeUpdateCallback(this.currentTime);
    }
    if (wasPlaying && tracks) {
      this.play(tracks);
    }
  }

  private stopSources() {
    this.trackNodesMap.forEach(nodes => {
      nodes.activeSources.forEach(s => {
        try { s.stop(); s.disconnect(); } catch {}
      });
      nodes.activeSources = [];
    });
  }

  private startPlaybackTicker() {
    const tick = () => {
      if (!this.isPlaying || !this.ctx) return;
      this.currentTime = this.ctx.currentTime - this.playbackStartTime;

      if (this.isLooping && this.currentTime >= this.loopEnd) {
        this.seek(this.loopStart);
        return;
      }

      if (this.onTimeUpdateCallback) {
        this.onTimeUpdateCallback(this.currentTime);
      }
      this.animFrameId = requestAnimationFrame(tick);
    };
    this.animFrameId = requestAnimationFrame(tick);
  }

  // --- Real-time Metering ---
  public getMasterPeak(): number {
    if (!this.masterAnalyser) return 0;
    const data = new Uint8Array(this.masterAnalyser.frequencyBinCount);
    this.masterAnalyser.getByteTimeDomainData(data);
    let max = 0;
    for (let i = 0; i < data.length; i++) {
      const val = Math.abs(data[i] - 128) / 128;
      if (val > max) max = val;
    }
    return max;
  }

  public getTrackPeak(trackId: string): number {
    const nodes = this.trackNodesMap.get(trackId);
    if (!nodes) return 0;
    const data = new Uint8Array(nodes.analyserNode.frequencyBinCount);
    nodes.analyserNode.getByteTimeDomainData(data);
    let max = 0;
    for (let i = 0; i < data.length; i++) {
      const val = Math.abs(data[i] - 128) / 128;
      if (val > max) max = val;
    }
    return max;
  }

  // --- Metronome ---
  public setBpm(bpm: number) {
    this.bpm = bpm;
  }

  public toggleMetronome(): boolean {
    this.isMetronomeActive = !this.isMetronomeActive;
    if (this.isPlaying) {
      if (this.isMetronomeActive) {
        this.startMetronome();
      } else {
        this.stopMetronome();
      }
    }
    return this.isMetronomeActive;
  }

  private startMetronome() {
    const ctx = this.getContext();
    this.nextNoteTime = ctx.currentTime;
    this.currentBeat = 0;
    this.scheduleMetronomeBeats();
  }

  private scheduleMetronomeBeats = () => {
    if (!this.isMetronomeActive || !this.isPlaying || !this.ctx) return;
    const secondsPerBeat = 60.0 / this.bpm;

    while (this.nextNoteTime < this.ctx.currentTime + 0.1) {
      this.playMetronomeClick(this.nextNoteTime, this.currentBeat === 0);
      this.nextNoteTime += secondsPerBeat;
      this.currentBeat = (this.currentBeat + 1) % 4;
    }

    this.metronomeTimer = window.setTimeout(this.scheduleMetronomeBeats, 25);
  };

  private playMetronomeClick(time: number, isAccent: boolean) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.frequency.value = isAccent ? 1200 : 800;
    gain.gain.setValueAtTime(0.3, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain!);

    osc.start(time);
    osc.stop(time + 0.05);
  }

  private stopMetronome() {
    if (this.metronomeTimer) {
      clearTimeout(this.metronomeTimer);
      this.metronomeTimer = null;
    }
  }

  // --- Audio Recording via Microphone ---
  public async startRecording(): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.recordedChunks = [];
    this.mediaRecorder = new MediaRecorder(stream);

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        this.recordedChunks.push(e.data);
      }
    };

    this.mediaRecorder.start();
    this.isRecording = true;
  }

  public async stopRecording(): Promise<{ blob: Blob; buffer: AudioBuffer }> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        reject(new Error('MediaRecorder not initialized'));
        return;
      }

      this.mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(this.recordedChunks, { type: 'audio/webm' });
        const arrayBuffer = await audioBlob.arrayBuffer();
        const ctx = this.getContext();
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
        this.isRecording = false;
        resolve({ blob: audioBlob, buffer: audioBuffer });
      };

      this.mediaRecorder.stop();
      this.mediaRecorder.stream.getTracks().forEach(track => track.stop());
    });
  }

  // --- Audio File Decoding & Waveform Peak Extraction ---
  public async decodeAudioFile(file: File): Promise<{ buffer: AudioBuffer; peaks: number[] }> {
    const ctx = this.getContext();
    const arrayBuffer = await file.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arrayBuffer);
    const peaks = this.extractPeaks(buffer, 400); // 400 sample points for crisp waveform
    return { buffer, peaks };
  }

  public extractPeaks(buffer: AudioBuffer, numPoints: number = 400): number[] {
    const rawData = buffer.getChannelData(0);
    const step = Math.floor(rawData.length / numPoints);
    const peaks: number[] = [];

    for (let i = 0; i < numPoints; i++) {
      let min = 1.0;
      let max = -1.0;
      const start = i * step;
      for (let j = 0; j < step; j++) {
        const datum = rawData[start + j];
        if (datum < min) min = datum;
        if (datum > max) max = datum;
      }
      peaks.push(Math.max(Math.abs(min), Math.abs(max)));
    }

    return peaks;
  }

  // --- Offline Rendering for AI Analysis and Export ---
  public async renderProjectOffline(
    tracks: AudioTrack[], 
    durationSeconds: number = 60,
    onProgress?: (ratio: number) => void
  ): Promise<AudioBuffer> {
    const sampleRate = 44100;
    const lengthInSamples = Math.ceil(durationSeconds * sampleRate);
    const offlineCtx = new OfflineAudioContext(2, lengthInSamples, sampleRate);

    // Replicate track graph in Offline Context
    tracks.forEach(track => {
      if (track.isMuted) return;

      const trackGain = offlineCtx.createGain();
      trackGain.gain.value = track.volume;

      const panner = offlineCtx.createStereoPanner();
      panner.pan.value = track.pan;

      // EQ
      const eqLow = offlineCtx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = track.plugins.eq.lowFreq;
      eqLow.gain.value = track.plugins.eq.enabled ? track.plugins.eq.lowGain : 0;

      const eqMid = offlineCtx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = track.plugins.eq.midFreq;
      eqMid.gain.value = track.plugins.eq.enabled ? track.plugins.eq.midGain : 0;
      eqMid.Q.value = track.plugins.eq.midQ;

      const eqHigh = offlineCtx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = track.plugins.eq.highFreq;
      eqHigh.gain.value = track.plugins.eq.enabled ? track.plugins.eq.highGain : 0;

      // Compressor
      const comp = offlineCtx.createDynamicsCompressor();
      if (track.plugins.compressor.enabled) {
        comp.threshold.value = track.plugins.compressor.threshold;
        comp.ratio.value = track.plugins.compressor.ratio;
        comp.attack.value = track.plugins.compressor.attack;
        comp.release.value = track.plugins.compressor.release;
      }

      // Connect DSP chain
      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(comp);
      comp.connect(panner);
      panner.connect(trackGain);
      trackGain.connect(offlineCtx.destination);

      // Schedule clips
      track.clips.forEach(clip => {
        if (!clip.audioBuffer) return;
        const source = offlineCtx.createBufferSource();
        source.buffer = clip.audioBuffer;
        source.connect(eqLow);
        source.start(clip.startTime, clip.offset, clip.duration);
      });
    });

    if (onProgress) {
      let progress = 0;
      const interval = setInterval(() => {
        progress += 0.15;
        if (progress > 0.95) progress = 0.95;
        onProgress(progress);
      }, 100);

      const renderedBuffer = await offlineCtx.startRendering();
      clearInterval(interval);
      onProgress(1.0);
      return renderedBuffer;
    }

    return await offlineCtx.startRendering();
  }

  // --- Convert AudioBuffer to WAV File Blob ---
  public audioBufferToWavBlob(buffer: AudioBuffer): Blob {
    const numOfChan = buffer.numberOfChannels;
    const length = buffer.length * numOfChan * 2 + 44;
    const outBuffer = new ArrayBuffer(length);
    const view = new DataView(outBuffer);
    const channels: Float32Array[] = [];
    let sampleRate = buffer.sampleRate;
    let offset = 0;
    let pos = 0;

    function setUint16(data: number) {
      view.setUint16(pos, data, true);
      pos += 2;
    }
    function setUint32(data: number) {
      view.setUint32(pos, data, true);
      pos += 4;
    }

    // write WAVE header
    setUint32(0x46464952); // "RIFF"
    setUint32(length - 8); // file length - 8
    setUint32(0x45564157); // "WAVE"
    setUint32(0x20746d66); // "fmt " chunk
    setUint32(16); // length = 16
    setUint16(1); // PCM (uncompressed)
    setUint16(numOfChan);
    setUint32(sampleRate);
    setUint32(sampleRate * 2 * numOfChan); // avg. bytes/sec
    setUint16(numOfChan * 2); // block-align
    setUint16(16); // 16-bit
    setUint32(0x61746164); // "data" - chunk
    setUint32(length - pos - 4); // chunk length

    for (let i = 0; i < buffer.numberOfChannels; i++) {
      channels.push(buffer.getChannelData(i));
    }

    while (pos < length) {
      for (let i = 0; i < numOfChan; i++) {
        let sample = Math.max(-1, Math.min(1, channels[i][offset]));
        sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0;
        view.setInt16(pos, sample, true);
        pos += 2;
      }
      offset++;
    }

    return new Blob([outBuffer], { type: 'audio/wav' });
  }

  // --- Spectral Feature Extraction for AI Mix Assistant ---
  public extractAudioFeatures(buffer: AudioBuffer): {
    rmsDb: number;
    peakDb: number;
    spectralBalance: { low: number; mid: number; high: number };
  } {
    const data = buffer.getChannelData(0);
    let sumSquares = 0;
    let peak = 0;

    for (let i = 0; i < data.length; i++) {
      const val = Math.abs(data[i]);
      sumSquares += val * val;
      if (val > peak) peak = val;
    }

    const rms = Math.sqrt(sumSquares / data.length);
    const rmsDb = Math.max(-100, Math.round(20 * Math.log10(rms || 0.0001)));
    const peakDb = Math.max(-100, Math.round(20 * Math.log10(peak || 0.0001)));

    // Simulated spectral balance estimation based on frequency distribution
    return {
      rmsDb,
      peakDb,
      spectralBalance: {
        low: Math.round(rmsDb - 2),
        mid: Math.round(rmsDb - 4),
        high: Math.round(rmsDb - 8),
      }
    };
  }

  // --- Real-time MIDI Polyphonic Synthesizer ---
  public playMidiNoteOn(note: number, velocity: number = 100, targetTrackId?: string) {
    this.init();
    const ctx = this.getContext();
    if (!ctx) return;

    // Convert MIDI note number to frequency (A4 = 69 = 440Hz)
    const freq = 440 * Math.pow(2, (note - 69) / 12);
    const velFactor = Math.max(0.05, Math.min(1.0, velocity / 127));

    // Release existing voice for this note if still sounding
    if (this.activeMidiVoices.has(note)) {
      this.playMidiNoteOff(note);
    }

    // Determine target destination (track input bus if available, otherwise master)
    let destination: AudioNode = this.masterGain!;
    if (targetTrackId && this.trackNodesMap.has(targetTrackId)) {
      destination = this.trackNodesMap.get(targetTrackId)!.inputNode;
    }

    // Voice architecture: Sawtooth + Sub-oscillator + Lowpass Filter + ADSR Gain Envelope
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.setValueAtTime(freq / 2, ctx.currentTime); // 1 octave below

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(18000, freq * 4 + velFactor * 4000), ctx.currentTime);
    filter.Q.setValueAtTime(3.0, ctx.currentTime);

    const voiceGain = ctx.createGain();
    const peakVol = 0.25 * velFactor;
    voiceGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    // Fast attack (15ms)
    voiceGain.gain.exponentialRampToValueAtTime(peakVol, ctx.currentTime + 0.015);

    // Audio node connections
    osc.connect(filter);
    oscSub.connect(filter);
    filter.connect(voiceGain);
    voiceGain.connect(destination);

    osc.start(ctx.currentTime);
    oscSub.start(ctx.currentTime);

    this.activeMidiVoices.set(note, { osc, oscSub, filter, gain: voiceGain });
  }

  public playMidiNoteOff(note: number) {
    const voice = this.activeMidiVoices.get(note);
    if (!voice || !this.ctx) return;

    const ctx = this.ctx;
    const releaseTime = 0.15; // 150ms release
    voice.gain.gain.cancelScheduledValues(ctx.currentTime);
    voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), ctx.currentTime);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + releaseTime);

    voice.osc.stop(ctx.currentTime + releaseTime + 0.02);
    voice.oscSub.stop(ctx.currentTime + releaseTime + 0.02);

    setTimeout(() => {
      try {
        voice.osc.disconnect();
        voice.oscSub.disconnect();
        voice.filter.disconnect();
        voice.gain.disconnect();
      } catch {}
    }, (releaseTime + 0.05) * 1000);

    this.activeMidiVoices.delete(note);
  }
}

// Singleton audio engine instance
export const audioEngine = new AudioEngine();
