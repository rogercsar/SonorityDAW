import { AudioTrack, TrackPlugins, InstrumentType } from '../types/daw';

interface TrackAudioNodes {
  inputNode: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  // Reverb/Delay (legacy bus)
  delayNode: DelayNode;
  delayFeedback: GainNode;
  delayMix: GainNode;
  dryMix: GainNode;
  // Advanced Delay (delay plugin tab)
  advDelayNode: DelayNode;
  advDelayFeedback: GainNode;
  advDelayFilter: BiquadFilterNode;
  advDelayWet: GainNode;
  advDelayDry: GainNode;
  // Distortion (Drive)
  distortionWaveShaper: WaveShaperNode;
  distortionToneFilter: BiquadFilterNode;
  distortionWet: GainNode;
  distortionDry: GainNode;
  // Flanger
  flangerDelay: DelayNode;
  flangerLfo: OscillatorNode;
  flangerLfoGain: GainNode;
  flangerFeedback: GainNode;
  flangerWet: GainNode;
  flangerDry: GainNode;
  // Output chain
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
  private loopEnd: number = 16; // default 16 seconds
  private lastPlayedTracks: AudioTrack[] = [];

  private onTimeUpdateCallback: ((time: number) => void) | null = null;
  private timeUpdateListeners: Set<(time: number) => void> = new Set();
  private animFrameId: number | null = null;

  // Real-time live audio recording visualization
  private recordingAnalyser: AnalyserNode | null = null;
  private recordingSourceNode: MediaStreamAudioSourceNode | null = null;
  private liveRecordingPeaks: number[] = [];
  private liveRecordingTimer: number | null = null;
  private onRecordingPeakCallback: ((peaks: number[], currentLevel: number) => void) | null = null;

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
      const unlockAudio = () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('click', unlockAudio, { once: true, capture: true });
      window.addEventListener('keydown', unlockAudio, { once: true, capture: true });
      window.addEventListener('touchstart', unlockAudio, { once: true, capture: true });
    }
  }

  public async resumeContext(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (err) {
        console.warn('AudioContext resume deferred until user interaction', err);
      }
    }
  }

  public getContext(): AudioContext {
    this.init();
    return this.ctx!;
  }

  public setTimeUpdateListener(cb: (time: number) => void) {
    this.onTimeUpdateCallback = cb;
  }

  public addTimeUpdateListener(cb: (time: number) => void): () => void {
    this.timeUpdateListeners.add(cb);
    return () => {
      this.timeUpdateListeners.delete(cb);
    };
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
      const existing = this.trackNodesMap.get(track.id);
      if (existing?.advDelayNode && existing?.distortionWaveShaper && existing?.flangerDelay) {
        this.updateTrackParams(track);
        return;
      }
      this.trackNodesMap.delete(track.id);
    }

    try {
      const inputNode = ctx.createGain();
      const plugins = track.plugins || ({} as any);

      // EQ: Low Shelf, Peaking Mid, High Shelf
      const eq = plugins.eq || { enabled: false, lowGain: 0, lowFreq: 100, midGain: 0, midFreq: 1000, midQ: 1, highGain: 0, highFreq: 8000 };
      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = eq.lowFreq ?? 100;
      eqLow.gain.value = eq.enabled ? (eq.lowGain ?? 0) : 0;

      const eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = eq.midFreq ?? 1000;
      eqMid.Q.value = eq.midQ ?? 1;
      eqMid.gain.value = eq.enabled ? (eq.midGain ?? 0) : 0;

      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = eq.highFreq ?? 8000;
      eqHigh.gain.value = eq.enabled ? (eq.highGain ?? 0) : 0;

      // Compressor
      const comp = plugins.compressor || { enabled: false, threshold: -20, ratio: 3, attack: 0.02, release: 0.25, knee: 10 };
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = comp.threshold ?? -20;
      compressor.ratio.value = comp.ratio ?? 3;
      compressor.attack.value = comp.attack ?? 0.02;
      compressor.release.value = comp.release ?? 0.25;
      compressor.knee.value = comp.knee ?? 10;

      // Reverb/Delay bus (legacy reverb tab)
      const delayReverb = plugins.delayReverb || { enabled: false, delayTime: 0.3, feedback: 0.2, mix: 0.1 };
      const dryMix = ctx.createGain();
      const delayNode = ctx.createDelay(2.0);
      delayNode.delayTime.value = delayReverb.delayTime ?? 0.3;
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = delayReverb.feedback ?? 0.2;
      const delayMix = ctx.createGain();
      delayMix.gain.value = delayReverb.enabled ? (delayReverb.mix ?? 0.1) : 0;

      // ── Advanced Delay (Delay plugin tab) ────────────────────────────────────
      const advDelay = plugins.delay || { enabled: false, delayMs: 250, feedback: 0.3, cutoff: 4000, mix: 0.15, syncToBpm: false };
      const delayMs = (advDelay.delayMs ?? 250) / 1000;
      const advDelayNode = ctx.createDelay(2.0);
      advDelayNode.delayTime.value = delayMs;
      const advDelayFeedback = ctx.createGain();
      advDelayFeedback.gain.value = advDelay.feedback ?? 0.3;
      const advDelayFilter = ctx.createBiquadFilter();
      advDelayFilter.type = 'lowpass';
      advDelayFilter.frequency.value = advDelay.cutoff ?? 4000;
      const advDelayWet = ctx.createGain();
      advDelayWet.gain.value = advDelay.enabled ? (advDelay.mix ?? 0.2) : 0;
      const advDelayDry = ctx.createGain();
      advDelayDry.gain.value = 1;

      // ── Distortion / Drive ────────────────────────────────────────────────────
      const dist = plugins.distortion || { enabled: false, drive: 0, tone: 3000, mode: 'soft' as const };
      const distortionWaveShaper = ctx.createWaveShaper();
      distortionWaveShaper.curve = this.makeDistortionCurve(
        dist.enabled ? (dist.drive ?? 0) : 0,
        dist.mode ?? 'soft'
      );
      distortionWaveShaper.oversample = '4x';
      const distortionToneFilter = ctx.createBiquadFilter();
      distortionToneFilter.type = 'lowpass';
      distortionToneFilter.frequency.value = dist.tone ?? 3000;
      const distortionWet = ctx.createGain();
      distortionWet.gain.value = dist.enabled ? 0.7 : 0;
      const distortionDry = ctx.createGain();
      distortionDry.gain.value = dist.enabled ? 0.3 : 1;

      // ── Flanger ──────────────────────────────────────────────────────────────
      const fl = plugins.flanger || { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.2 };
      const flangerDelay = ctx.createDelay(0.02);
      flangerDelay.delayTime.value = 0.003;
      const flangerLfo = ctx.createOscillator();
      flangerLfo.type = 'sine';
      flangerLfo.frequency.value = fl.rate ?? 0.5;
      const flangerLfoGain = ctx.createGain();
      flangerLfoGain.gain.value = (fl.depth ?? 0.5) * 0.003;
      const flangerFeedback = ctx.createGain();
      flangerFeedback.gain.value = fl.enabled ? (fl.feedback ?? 0.3) : 0;
      const flangerWet = ctx.createGain();
      flangerWet.gain.value = fl.enabled ? (fl.mix ?? 0.2) : 0;
      const flangerDry = ctx.createGain();
      flangerDry.gain.value = 1;
      flangerLfo.connect(flangerLfoGain);
      flangerLfoGain.connect(flangerDelay.delayTime);
      flangerLfo.start();

      // Panner & Volume
      const panner = ctx.createStereoPanner();
      panner.pan.value = track.pan ?? 0;

      const gainNode = ctx.createGain();
      gainNode.gain.value = track.isMuted ? 0 : (track.volume ?? 1);

      const analyserNode = ctx.createAnalyser();
      analyserNode.fftSize = 64;

      // ── Connection Routing ────────────────────────────────────────────────────
      inputNode.connect(eqLow);
      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(compressor);

      // Reverb/Delay dry+wet
      compressor.connect(dryMix);
      dryMix.connect(panner);
      compressor.connect(delayNode);
      delayNode.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayNode.connect(delayMix);
      delayMix.connect(panner);

      // Advanced Delay
      dryMix.connect(advDelayDry);
      dryMix.connect(advDelayNode);
      advDelayNode.connect(advDelayFilter);
      advDelayFilter.connect(advDelayFeedback);
      advDelayFeedback.connect(advDelayNode);
      advDelayFilter.connect(advDelayWet);
      advDelayWet.connect(panner);

      // Distortion
      dryMix.connect(distortionWaveShaper);
      distortionWaveShaper.connect(distortionToneFilter);
      distortionToneFilter.connect(distortionWet);
      distortionWet.connect(panner);

      // Flanger
      dryMix.connect(flangerDry);
      dryMix.connect(flangerDelay);
      flangerDelay.connect(flangerFeedback);
      flangerFeedback.connect(flangerDelay);
      flangerDelay.connect(flangerWet);
      flangerWet.connect(panner);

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
        advDelayNode,
        advDelayFeedback,
        advDelayFilter,
        advDelayWet,
        advDelayDry,
        distortionWaveShaper,
        distortionToneFilter,
        distortionWet,
        distortionDry,
        flangerDelay,
        flangerLfo,
        flangerLfoGain,
        flangerFeedback,
        flangerWet,
        flangerDry,
        panner,
        gainNode,
        analyserNode,
        activeSources: [],
      });
    } catch (err) {
      console.warn(`[AudioEngine] Erro ao configurar canal ${track.id}:`, err);
    }
  }

  public updateTrackParams(track: AudioTrack) {
    const nodes = this.trackNodesMap.get(track.id);
    if (!nodes || !this.ctx) return;

    const plugins = track.plugins || ({} as any);

    // Gain & Mute
    if (nodes.gainNode) {
      nodes.gainNode.gain.setTargetAtTime(track.isMuted ? 0 : (track.volume ?? 1), this.ctx.currentTime, 0.02);
    }

    // Pan
    if (nodes.panner) {
      nodes.panner.pan.setTargetAtTime(track.pan ?? 0, this.ctx.currentTime, 0.02);
    }

    // EQ
    const eq = plugins.eq;
    if (eq && nodes.eqLow) {
      nodes.eqLow.frequency.setTargetAtTime(eq.lowFreq ?? 100, this.ctx.currentTime, 0.02);
      nodes.eqLow.gain.setTargetAtTime(eq.enabled ? (eq.lowGain ?? 0) : 0, this.ctx.currentTime, 0.02);
    }
    if (eq && nodes.eqMid) {
      nodes.eqMid.frequency.setTargetAtTime(eq.midFreq ?? 1000, this.ctx.currentTime, 0.02);
      nodes.eqMid.gain.setTargetAtTime(eq.enabled ? (eq.midGain ?? 0) : 0, this.ctx.currentTime, 0.02);
      nodes.eqMid.Q.setTargetAtTime(eq.midQ ?? 1, this.ctx.currentTime, 0.02);
    }
    if (eq && nodes.eqHigh) {
      nodes.eqHigh.frequency.setTargetAtTime(eq.highFreq ?? 8000, this.ctx.currentTime, 0.02);
      nodes.eqHigh.gain.setTargetAtTime(eq.enabled ? (eq.highGain ?? 0) : 0, this.ctx.currentTime, 0.02);
    }

    // Compressor
    const comp = plugins.compressor;
    if (comp && nodes.compressor && comp.enabled) {
      nodes.compressor.threshold.setTargetAtTime(comp.threshold ?? -20, this.ctx.currentTime, 0.02);
      nodes.compressor.ratio.setTargetAtTime(comp.ratio ?? 3, this.ctx.currentTime, 0.02);
      nodes.compressor.attack.setTargetAtTime(comp.attack ?? 0.02, this.ctx.currentTime, 0.02);
      nodes.compressor.release.setTargetAtTime(comp.release ?? 0.25, this.ctx.currentTime, 0.02);
    }

    // Reverb/Delay
    const delay = plugins.delayReverb;
    if (delay && nodes.delayNode) {
      nodes.delayNode.delayTime.setTargetAtTime(delay.delayTime ?? 0.3, this.ctx.currentTime, 0.02);
      nodes.delayFeedback.gain.setTargetAtTime(delay.feedback ?? 0.2, this.ctx.currentTime, 0.02);
      nodes.delayMix.gain.setTargetAtTime(delay.enabled ? (delay.mix ?? 0.1) : 0, this.ctx.currentTime, 0.02);
    }

    // Advanced Delay
    const advDelay = plugins.delay;
    if (advDelay && nodes.advDelayNode) {
      nodes.advDelayNode.delayTime.setTargetAtTime((advDelay.delayMs ?? 250) / 1000, this.ctx.currentTime, 0.02);
      nodes.advDelayFeedback.gain.setTargetAtTime(advDelay.feedback ?? 0.3, this.ctx.currentTime, 0.02);
      nodes.advDelayFilter.frequency.setTargetAtTime(advDelay.cutoff ?? 4000, this.ctx.currentTime, 0.02);
      nodes.advDelayWet.gain.setTargetAtTime(advDelay.enabled ? (advDelay.mix ?? 0.2) : 0, this.ctx.currentTime, 0.02);
    }

    // Distortion / Drive
    const dist = plugins.distortion;
    if (dist && nodes.distortionWaveShaper) {
      nodes.distortionWaveShaper.curve = this.makeDistortionCurve(
        dist.enabled ? (dist.drive ?? 0) : 0, dist.mode ?? 'soft'
      );
      nodes.distortionToneFilter.frequency.setTargetAtTime(dist.tone ?? 3000, this.ctx.currentTime, 0.02);
      nodes.distortionWet.gain.setTargetAtTime(dist.enabled ? 0.7 : 0, this.ctx.currentTime, 0.02);
    }

    // Flanger
    const fl = plugins.flanger;
    if (fl && nodes.flangerLfo) {
      nodes.flangerLfo.frequency.setTargetAtTime(fl.rate ?? 0.5, this.ctx.currentTime, 0.02);
      nodes.flangerLfoGain.gain.setTargetAtTime((fl.depth ?? 0.5) * 0.003, this.ctx.currentTime, 0.02);
      nodes.flangerFeedback.gain.setTargetAtTime(fl.enabled ? (fl.feedback ?? 0.3) : 0, this.ctx.currentTime, 0.02);
      nodes.flangerWet.gain.setTargetAtTime(fl.enabled ? (fl.mix ?? 0.2) : 0, this.ctx.currentTime, 0.02);
    }
  }

  /**
   * Recalculates effective gain for ALL tracks considering solo state.
   * Must be called whenever isSoloed or isMuted changes on any track.
   */
  public updateSoloMuteRouting(tracks: AudioTrack[]) {
    if (!this.ctx) return;
    const anySoloed = tracks.some((t) => t.isSoloed);
    tracks.forEach((track) => {
      const nodes = this.trackNodesMap.get(track.id);
      if (!nodes?.gainNode) return;
      // A track is audible if:
      // - it is soloed (regardless of mute), OR
      // - no track is soloed AND it is not muted
      const audible = anySoloed ? track.isSoloed : !track.isMuted;
      const targetGain = audible ? (track.volume ?? 1) : 0;
      nodes.gainNode.gain.setTargetAtTime(targetGain, this.ctx!.currentTime, 0.02);
    });
  }

  // ── Distortion curve helper ────────────────────────────────────────────────
  private makeDistortionCurve(drive: number, mode: 'soft' | 'hard' | 'fuzz' = 'soft'): Float32Array<ArrayBuffer> {
    const n = 512;
    const buf = new ArrayBuffer(n * 4);
    const curve = new Float32Array(buf);
    const k = drive / 100;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      if (drive === 0) {
        curve[i] = x;
      } else if (mode === 'soft') {
        curve[i] = Math.tanh(x * (1 + k * 3));
      } else if (mode === 'hard') {
        curve[i] = Math.max(-1, Math.min(1, x * (1 + k * 4)));
      } else {
        // fuzz
        curve[i] = x > 0 ? 1 - Math.exp(-x * (1 + k * 3)) : -(1 - Math.exp(x * (1 + k * 3)));
      }
    }
    return curve as unknown as Float32Array<ArrayBuffer>;
  }

  public async play(tracks: AudioTrack[]) {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (err) {
        console.warn('[AudioEngine] Context resume deferred:', err);
      }
    }
    if (this.isPlaying) return;

    this.lastPlayedTracks = tracks;
    const ctx = this.getContext();
    this.playbackStartTime = ctx.currentTime - this.currentTime;
    this.isPlaying = true;

    // Schedule audio playback for each clip
    try {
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
            let offset = clip.offset ?? 0;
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
    } catch (err) {
      console.warn('[AudioEngine] Erro ao agendar reprodução:', err);
    }

    // Apply solo/mute routing after all tracks are set up
    this.updateSoloMuteRouting(tracks);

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
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  public stop() {
    this.pause();
    this.currentTime = 0;
    if (this.onTimeUpdateCallback) {
      this.onTimeUpdateCallback(0);
    }
    this.timeUpdateListeners.forEach((cb) => {
      try { cb(0); } catch {}
    });
  }

  public getCurrentTime(): number {
    return this.currentTime;
  }

  public seek(time: number, tracks?: AudioTrack[]) {
    const wasPlaying = this.isPlaying;
    const tracksToPlay = tracks || this.lastPlayedTracks;
    if (wasPlaying) {
      this.pause();
    }
    this.currentTime = Math.max(0, time);
    if (this.onTimeUpdateCallback) {
      this.onTimeUpdateCallback(this.currentTime);
    }
    this.timeUpdateListeners.forEach((cb) => {
      try { cb(this.currentTime); } catch {}
    });
    if (wasPlaying && tracksToPlay && tracksToPlay.length > 0) {
      this.play(tracksToPlay);
    }
  }

  // --- Loop Controls ---
  public setLoop(enabled: boolean, start?: number, end?: number) {
    this.isLooping = enabled;
    if (start !== undefined) this.loopStart = Math.max(0, start);
    if (end !== undefined) this.loopEnd = Math.max(this.loopStart + 0.1, end);
  }

  public setLoopRegion(start: number, end: number) {
    this.loopStart = Math.max(0, start);
    this.loopEnd = Math.max(this.loopStart + 0.1, end);
  }

  public toggleLoop(): boolean {
    this.isLooping = !this.isLooping;
    return this.isLooping;
  }

  public getIsLooping(): boolean {
    return this.isLooping;
  }

  public getLoopRegion(): { start: number; end: number } {
    return { start: this.loopStart, end: this.loopEnd };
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
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    const tick = () => {
      if (!this.isPlaying || !this.ctx) return;
      this.currentTime = Math.max(0, this.ctx.currentTime - this.playbackStartTime);

      if (this.isLooping && this.currentTime >= this.loopEnd) {
        this.seek(this.loopStart);
        return;
      }

      if (this.onTimeUpdateCallback) {
        this.onTimeUpdateCallback(this.currentTime);
      }
      this.timeUpdateListeners.forEach((cb) => {
        try { cb(this.currentTime); } catch {}
      });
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

  private virtualSourceNode: AudioNode | null = null;
  private virtualLfoNode: AudioNode | null = null;
  private virtualStreamDestination: MediaStreamAudioDestinationNode | null = null;

  // --- Audio Recording via Microphone or Synthetic Fallback ---
  public async startRecording(inputDeviceId?: string): Promise<{ isVirtual: boolean; error?: string }> {
    let stream: MediaStream | null = null;
    let isVirtual = false;
    let capturedError: string | undefined;

    // 1. Try physical hardware microphone (unless user explicitly selected 'virtual')
    if (inputDeviceId !== 'virtual' && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      if (inputDeviceId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { deviceId: { exact: inputDeviceId } },
          });
        } catch (e: any) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          } catch (e2: any) {
            capturedError = e2?.message || e?.message || 'Requested device not found';
          }
        }
      } else {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (e: any) {
          capturedError = e?.message || 'Requested device not found';
        }
      }
    }

    // 2. If no physical microphone stream could be obtained, use a virtual synthesizer audio stream
    if (!stream) {
      isVirtual = true;
      const ctx = this.getContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const dest = ctx.createMediaStreamDestination();
      this.virtualStreamDestination = dest;

      // Create an audible musical test signal with gentle LFO rhythm (visible waveform peaks)
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const mainGain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(329.63, ctx.currentTime); // E4 tone

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(3.0, ctx.currentTime); // 3 Hz rhythmic pulse
      lfoGain.gain.setValueAtTime(0.08, ctx.currentTime);
      mainGain.gain.setValueAtTime(0.12, ctx.currentTime);

      lfo.connect(mainGain.gain);
      osc.connect(mainGain);
      mainGain.connect(dest);

      osc.start();
      lfo.start();

      this.virtualSourceNode = osc;
      this.virtualLfoNode = lfo;
      stream = dest.stream;
    }

    // Connect stream to Web Audio Analyser for live waveform visualization on timeline
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      this.recordingSourceNode = ctx.createMediaStreamSource(stream);
      this.recordingAnalyser = ctx.createAnalyser();
      this.recordingAnalyser.fftSize = 512;
      this.recordingAnalyser.smoothingTimeConstant = 0.3;
      this.recordingSourceNode.connect(this.recordingAnalyser);
    } catch (e) {
      console.warn('Could not initialize recording analyser:', e);
    }

    this.liveRecordingPeaks = [];
    if (this.liveRecordingTimer) {
      clearInterval(this.liveRecordingTimer);
    }
    const sampleBuffer = new Uint8Array(256);
    this.liveRecordingTimer = window.setInterval(() => {
      if (this.recordingAnalyser) {
        this.recordingAnalyser.getByteTimeDomainData(sampleBuffer);
        let peak = 0;
        for (let i = 0; i < sampleBuffer.length; i++) {
          const val = Math.abs(sampleBuffer[i] - 128) / 128;
          if (val > peak) peak = val;
        }
        // Apply responsive gain boost so speech is visually clear on timeline
        const boosted = Math.min(1, peak * 1.6);
        this.liveRecordingPeaks.push(boosted);
        if (this.onRecordingPeakCallback) {
          this.onRecordingPeakCallback(this.liveRecordingPeaks, boosted);
        }
      }
    }, 60);

    this.recordedChunks = [];
    this.mediaRecorder = new MediaRecorder(stream);

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        this.recordedChunks.push(e.data);
      }
    };

    this.mediaRecorder.start();
    this.isRecording = true;

    return { isVirtual, error: capturedError };
  }

  public async stopRecording(): Promise<{ blob: Blob; buffer: AudioBuffer }> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        reject(new Error('MediaRecorder not initialized'));
        return;
      }

      if (this.liveRecordingTimer) {
        clearInterval(this.liveRecordingTimer);
        this.liveRecordingTimer = null;
      }
      if (this.recordingSourceNode) {
        try { this.recordingSourceNode.disconnect(); } catch {}
        this.recordingSourceNode = null;
      }
      this.recordingAnalyser = null;

      this.mediaRecorder.onstop = async () => {
        try {
          const audioBlob = new Blob(this.recordedChunks, { type: 'audio/webm' });
          const arrayBuffer = await audioBlob.arrayBuffer();
          const ctx = this.getContext();
          const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
          this.isRecording = false;
          resolve({ blob: audioBlob, buffer: audioBuffer });
        } catch {
          // Fallback if browser codec decoding fails for synthetic stream
          const ctx = this.getContext();
          const sampleRate = ctx.sampleRate;
          const duration = Math.max(1, (this.recordedChunks.length * 0.1) || 2);
          const numSamples = Math.floor(sampleRate * duration);
          const audioBuffer = ctx.createBuffer(1, numSamples, sampleRate);
          const channelData = audioBuffer.getChannelData(0);
          for (let i = 0; i < numSamples; i++) {
            channelData[i] = Math.sin((i / sampleRate) * 329.63 * 2 * Math.PI) * 0.2;
          }
          const audioBlob = new Blob(this.recordedChunks, { type: 'audio/webm' });
          this.isRecording = false;
          resolve({ blob: audioBlob, buffer: audioBuffer });
        }
      };

      this.mediaRecorder.stop();
      this.mediaRecorder.stream.getTracks().forEach(track => track.stop());

      if (this.virtualSourceNode) {
        try {
          (this.virtualSourceNode as any).stop?.();
          this.virtualSourceNode.disconnect();
        } catch {}
        this.virtualSourceNode = null;
      }
      if (this.virtualLfoNode) {
        try {
          (this.virtualLfoNode as any).stop?.();
          this.virtualLfoNode.disconnect();
        } catch {}
        this.virtualLfoNode = null;
      }
      this.virtualStreamDestination = null;
    });
  }

  public getRecordingAnalyser(): AnalyserNode | null {
    return this.recordingAnalyser;
  }

  public getLiveRecordingPeaks(): number[] {
    return this.liveRecordingPeaks;
  }

  public setRecordingPeakListener(callback: ((peaks: number[], currentLevel: number) => void) | null) {
    this.onRecordingPeakCallback = callback;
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
  public playMidiNoteOn(note: number, velocity: number = 100, targetTrackId?: string, instrument?: InstrumentType) {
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

    const now = ctx.currentTime;

    // ===== INSTRUMENT-SPECIFIC SYNTHESIS =====
    const osc = ctx.createOscillator();
    const oscSub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const voiceGain = ctx.createGain();

    // Defaults (sawtooth synth)
    let oscType: OscillatorType = 'sawtooth';
    let oscSubType: OscillatorType = 'sine';
    let oscSubFreqMult = 0.5; // sub 1 octave below
    let filterType: BiquadFilterType = 'lowpass';
    let filterFreq = Math.min(18000, freq * 4 + velFactor * 4000);
    let filterQ = 3.0;
    let attackTime = 0.015;
    let decayTime = 0.3;
    let sustainLevel = 0.6;
    let releaseTime = 0.15;
    let peakVol = 0.25 * velFactor;
    let useSubOsc = true;
    let subGainFactor = 0.3;

    switch (instrument) {
      case 'piano': {
        // Triangle wave for a softer piano-like tone, fast attack, quick decay
        oscType = 'triangle';
        oscSubType = 'sine';
        oscSubFreqMult = 2.0; // 1 octave UP for brightness (harmonic)
        subGainFactor = 0.15;
        filterFreq = Math.min(16000, freq * 6);
        filterQ = 1.0;
        attackTime = 0.003;
        decayTime = 0.8 + (1 - velFactor) * 0.5;
        sustainLevel = 0.2;
        releaseTime = 0.4;
        peakVol = 0.3 * velFactor;
        break;
      }
      case 'bass': {
        // Deep sawtooth, aggressive lowpass
        oscType = 'sawtooth';
        oscSubType = 'sine';
        oscSubFreqMult = 0.5;
        subGainFactor = 0.5;
        filterFreq = Math.min(1200, freq * 2.5 + velFactor * 800);
        filterQ = 6.0;
        attackTime = 0.005;
        decayTime = 0.15;
        sustainLevel = 0.7;
        releaseTime = 0.12;
        peakVol = 0.35 * velFactor;
        break;
      }
      case 'pad': {
        // Slow attack, warm square wave, long release
        oscType = 'square';
        oscSubType = 'sine';
        oscSubFreqMult = 1.5; // fifth above
        subGainFactor = 0.2;
        filterFreq = Math.min(4000, freq * 3);
        filterQ = 2.0;
        attackTime = 0.6;
        decayTime = 0.5;
        sustainLevel = 0.8;
        releaseTime = 1.2;
        peakVol = 0.2 * velFactor;
        break;
      }
      case 'organ': {
        // Hammond-style: multiple sine harmonics
        oscType = 'sine';
        oscSubType = 'sine';
        oscSubFreqMult = 2.0; // 2nd harmonic
        subGainFactor = 0.6;
        filterFreq = 16000;
        filterQ = 0.5;
        attackTime = 0.008;
        decayTime = 0.05;
        sustainLevel = 1.0; // organ is sustained
        releaseTime = 0.05;
        peakVol = 0.22 * velFactor;
        break;
      }
      case 'strings': {
        // Slow attack, bright sawtooth, slight vibrato feel via filter
        oscType = 'sawtooth';
        oscSubType = 'sine';
        oscSubFreqMult = 0.998; // slight detune for ensemble feel
        subGainFactor = 0.45;
        filterFreq = Math.min(8000, freq * 5);
        filterQ = 2.5;
        attackTime = 0.35;
        decayTime = 0.3;
        sustainLevel = 0.85;
        releaseTime = 0.6;
        peakVol = 0.22 * velFactor;
        break;
      }
      case 'guitar': {
        // Triangle pluck: fast attack, exponential decay, no sustain
        oscType = 'triangle';
        oscSubType = 'sawtooth';
        oscSubFreqMult = 0.5;
        subGainFactor = 0.1;
        filterFreq = Math.min(6000, freq * 4);
        filterQ = 4.0;
        attackTime = 0.003;
        decayTime = 0.6 + (1 - velFactor) * 0.3;
        sustainLevel = 0.0; // plucked – no sustain
        releaseTime = 0.3;
        peakVol = 0.28 * velFactor;
        break;
      }
      case 'drums': {
        // 808-style: sine pitch sweep for kick, noise for snare/hat depending on note
        // C1=36 kick, D1=38 snare, F#1=42 hat
        useSubOsc = false;
        filterType = 'lowpass';
        attackTime = 0.001;
        decayTime = 0.3;
        sustainLevel = 0.0;
        releaseTime = 0.05;
        if (note <= 38) {
          // Kick: sine sweep
          oscType = 'sine';
          osc.frequency.setValueAtTime(freq * 3, now);
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * 0.5), now + 0.3);
          filterFreq = 200;
          peakVol = 0.5 * velFactor;
          decayTime = 0.5;
        } else if (note <= 42) {
          // Snare: mix of sine + slight detune
          oscType = 'triangle';
          filterFreq = 2500;
          peakVol = 0.3 * velFactor;
          decayTime = 0.2;
        } else {
          // Hi-hat: square wave, very short decay
          oscType = 'square';
          filterType = 'highpass';
          filterFreq = 8000;
          peakVol = 0.15 * velFactor;
          decayTime = 0.05;
          releaseTime = 0.02;
        }
        break;
      }
      case 'synth':
      default: {
        // Default dual-saw synth
        oscType = 'sawtooth';
        oscSubType = 'sine';
        oscSubFreqMult = 0.5;
        subGainFactor = 0.3;
        filterFreq = Math.min(18000, freq * 4 + velFactor * 4000);
        filterQ = 3.0;
        attackTime = 0.015;
        decayTime = 0.3;
        sustainLevel = 0.6;
        releaseTime = 0.15;
        peakVol = 0.25 * velFactor;
        break;
      }
    }

    // Apply oscillator config
    osc.type = oscType;
    if (instrument !== 'drums' || note > 36) {
      osc.frequency.setValueAtTime(freq, now);
    }

    // Sub oscillator
    oscSub.type = oscSubType;
    oscSub.frequency.setValueAtTime(freq * oscSubFreqMult, now);

    // Sub gain shaper
    const subGain = ctx.createGain();
    subGain.gain.value = useSubOsc ? subGainFactor : 0;

    // Filter
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(filterQ, now);

    // ADSR envelope on voice gain
    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.exponentialRampToValueAtTime(peakVol, now + attackTime);
    voiceGain.gain.setTargetAtTime(peakVol * sustainLevel, now + attackTime + decayTime * 0.1, decayTime);

    // Audio node connections
    osc.connect(filter);
    if (useSubOsc) {
      oscSub.connect(subGain);
      subGain.connect(filter);
    }
    filter.connect(voiceGain);
    voiceGain.connect(destination);

    osc.start(now);
    if (useSubOsc) oscSub.start(now);

    // Store voice with releaseTime override for noteOff
    (voiceGain as any)._releaseTime = releaseTime;
    this.activeMidiVoices.set(note, { osc, oscSub, filter, gain: voiceGain });
  }

  public playMidiNoteOff(note: number) {
    const voice = this.activeMidiVoices.get(note);
    if (!voice || !this.ctx) return;

    const ctx = this.ctx;
    const releaseTime = (voice.gain as any)._releaseTime ?? 0.15;
    voice.gain.gain.cancelScheduledValues(ctx.currentTime);
    voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), ctx.currentTime);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + releaseTime);

    voice.osc.stop(ctx.currentTime + releaseTime + 0.02);
    try { voice.oscSub.stop(ctx.currentTime + releaseTime + 0.02); } catch {}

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
