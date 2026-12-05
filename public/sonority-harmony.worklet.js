// Sonority Harmony AI — Native Web AudioWorkletProcessor
// Port of Sonority_Vocal_AI DSP (YinPitchDetector, MusicalScaleQuantizer,
// AutoKeyDetector, 4-Voice Granular/PSOLA Shifter, MidiHarmonyManager & BackingVocalChain)

const TWO_PI = Math.PI * 2;
const SCALE_INTERVALS = [
  [0, 2, 4, 5, 7, 9, 11],               // 0: major
  [0, 2, 3, 5, 7, 8, 10],               // 1: natural_minor
  [0, 2, 3, 5, 7, 8, 11],               // 2: harmonic_minor
  [0, 2, 3, 5, 7, 9, 10],               // 3: dorian
  [0, 2, 4, 5, 7, 9, 10],               // 4: mixolydian
  [0, 2, 4, 7, 9],                      // 5: pentatonic_major
  [0, 3, 5, 7, 10],                     // 6: pentatonic_minor
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] // 7: chromatic
];

const SCALE_MAP = {
  major: 0,
  natural_minor: 1,
  harmonic_minor: 2,
  dorian: 3,
  mixolydian: 4,
  pentatonic_major: 5,
  pentatonic_minor: 6,
  chromatic: 7,
};

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

class RbjBiquadStereo {
  constructor() {
    this.b0 = 1; this.b1 = 0; this.b2 = 0;
    this.a1 = 0; this.a2 = 0;
    this.z1L = 0; this.z2L = 0;
    this.z1R = 0; this.z2R = 0;
  }
  store(nb0, nb1, nb2, na0, na1, na2) {
    const inv = 1 / na0;
    this.b0 = nb0 * inv;
    this.b1 = nb1 * inv;
    this.b2 = nb2 * inv;
    this.a1 = na1 * inv;
    this.a2 = na2 * inv;
  }
  setHighPass(fs, f0, Q = 0.70710678) {
    const freq = Math.max(20, Math.min(fs * 0.45, f0));
    const w0 = (TWO_PI * freq) / fs;
    const cosW0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Q);
    this.store((1 + cosW0) * 0.5, -(1 + cosW0), (1 + cosW0) * 0.5, 1 + alpha, -2 * cosW0, 1 - alpha);
  }
  setLowPass(fs, f0, Q = 0.70710678) {
    const freq = Math.max(20, Math.min(fs * 0.45, f0));
    const w0 = (TWO_PI * freq) / fs;
    const cosW0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Q);
    this.store((1 - cosW0) * 0.5, 1 - cosW0, (1 - cosW0) * 0.5, 1 + alpha, -2 * cosW0, 1 - alpha);
  }
  setPeaking(fs, f0, Q, dBGain) {
    const freq = Math.max(20, Math.min(fs * 0.45, f0));
    const w0 = (TWO_PI * freq) / fs;
    const cosW0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Q);
    const A = Math.pow(10, dBGain / 40);
    this.store(1 + alpha * A, -2 * cosW0, 1 - alpha * A, 1 + alpha / A, -2 * cosW0, 1 - alpha / A);
  }
  setHighShelf(fs, f0, S, dBGain) {
    const freq = Math.max(20, Math.min(fs * 0.45, f0));
    const w0 = (TWO_PI * freq) / fs;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const A = Math.pow(10, dBGain / 40);
    const sqrtA = Math.sqrt(A);
    const shelfTerm = Math.max(0, (A + 1 / A) * (1 / S - 1) + 2);
    const alpha = (sinW0 * 0.5) * Math.sqrt(shelfTerm);
    this.store(
      A * ((A + 1) + (A - 1) * cosW0 + 2 * sqrtA * alpha),
      -2 * A * ((A - 1) + (A + 1) * cosW0),
      A * ((A + 1) + (A - 1) * cosW0 - 2 * sqrtA * alpha),
      (A + 1) - (A - 1) * cosW0 + 2 * sqrtA * alpha,
      2 * ((A - 1) - (A + 1) * cosW0),
      (A + 1) - (A - 1) * cosW0 - 2 * sqrtA * alpha
    );
  }
  setBandPass(fs, f0, Q) {
    const freq = Math.max(20, Math.min(fs * 0.45, f0));
    const w0 = (TWO_PI * freq) / fs;
    const cosW0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Q);
    this.store(alpha, 0, -alpha, 1 + alpha, -2 * cosW0, 1 - alpha);
  }
  processL(x) {
    const y = this.b0 * x + this.z1L;
    this.z1L = this.b1 * x - this.a1 * y + this.z2L;
    this.z2L = this.b2 * x - this.a2 * y;
    return y;
  }
  processR(x) {
    const y = this.b0 * x + this.z1R;
    this.z1R = this.b1 * x - this.a1 * y + this.z2R;
    this.z2R = this.b2 * x - this.a2 * y;
    return y;
  }
}

class FirstOrderHpfStereo {
  constructor() {
    this.b0 = 1; this.b1 = 0; this.a1 = 0;
    this.x1L = 0; this.y1L = 0;
    this.x1R = 0; this.y1R = 0;
  }
  setFrequency(fs, f0) {
    const freq = Math.max(20, Math.min(fs * 0.45, f0));
    const k = Math.tan((Math.PI * freq) / fs);
    const inv = 1 / (1 + k);
    this.b0 = inv;
    this.b1 = -inv;
    this.a1 = (k - 1) * inv;
  }
  processL(l) {
    const y = this.b0 * l + this.b1 * this.x1L - this.a1 * this.y1L;
    this.x1L = l; this.y1L = y;
    return y;
  }
  processR(r) {
    const y = this.b0 * r + this.b1 * this.x1R - this.a1 * this.y1R;
    this.x1R = r; this.y1R = y;
    return y;
  }
}

class YinPitchDetector {
  constructor(fs) {
    this.ringSize = 2048;
    this.ringMask = 2047;
    this.halfRing = 1024;
    this.ringBuffer = new Float32Array(this.ringSize);
    this.yinBuffer = new Float32Array(this.halfRing);
    this.prepare(fs);
  }
  prepare(fs) {
    this.fs = fs > 0 ? fs : 48000;
    this.minTau = Math.max(16, Math.min(this.halfRing - 4, Math.floor(this.fs / 1000)));
    this.maxTau = Math.max(this.minTau + 16, Math.min(this.halfRing - 2, Math.floor(this.fs / 75)));
    this.hopSamples = 256;
    this.rmsAlpha = Math.exp(-1000 / (15 * this.fs));
    this.writePos = 0;
    this.hopCounter = 0;
    this.rmsMeanSq = 0;
    this.heldMidiNote = 60;
    this.heldFrequencyHz = 261.6256;
    this.lastCertainty = 0;
    this.isVoiced = false;
  }
  pushSample(sample) {
    this.ringBuffer[this.writePos] = sample;
    this.writePos = (this.writePos + 1) & this.ringMask;
    this.rmsMeanSq = this.rmsAlpha * this.rmsMeanSq + (1 - this.rmsAlpha) * (sample * sample);
    if (++this.hopCounter >= this.hopSamples) {
      this.hopCounter = 0;
      this.analyze();
    }
  }
  analyze() {
    const rmsDb = 10 * Math.log10(Math.max(this.rmsMeanSq, 1e-12));
    if (rmsDb < -52) {
      this.isVoiced = false;
      this.lastCertainty = 0;
      return;
    }
    const startIdx = this.writePos;
    const windowLen = 512;
    const stride = this.fs >= 88200 ? 2 : 1;
    this.yinBuffer[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= this.maxTau; tau++) {
      let diffSum = 0;
      for (let j = 0; j < windowLen; j += stride) {
        const s1 = this.ringBuffer[(startIdx + j) & this.ringMask];
        const s2 = this.ringBuffer[(startIdx + j + tau) & this.ringMask];
        const d = s1 - s2;
        diffSum += d * d;
      }
      runningSum += diffSum;
      this.yinBuffer[tau] = runningSum > 1e-9 ? (diffSum * tau) / runningSum : 1;
    }
    let bestTau = -1;
    for (let tau = this.minTau; tau < this.maxTau; tau++) {
      if (this.yinBuffer[tau] <= 0.17) {
        while (tau + 1 < this.maxTau && this.yinBuffer[tau + 1] < this.yinBuffer[tau]) tau++;
        bestTau = tau;
        break;
      }
    }
    if (bestTau > this.minTau && bestTau < this.maxTau) {
      if (this.isVoiced && this.heldFrequencyHz >= 75) {
        const prevTau = Math.round(this.fs / this.heldFrequencyHz);
        if (Math.abs(bestTau - prevTau * 2) < prevTau / 5 && prevTau >= this.minTau && prevTau < this.maxTau && this.yinBuffer[prevTau] <= 0.22) {
          let refine = prevTau;
          while (refine > this.minTau + 1 && this.yinBuffer[refine - 1] < this.yinBuffer[refine]) refine--;
          while (refine < this.maxTau - 1 && this.yinBuffer[refine + 1] < this.yinBuffer[refine]) refine++;
          if (this.yinBuffer[refine] <= 0.20) bestTau = refine;
        }
      }
      const aperiodicity = this.yinBuffer[bestTau];
      if (aperiodicity <= 0.18) {
        const s0 = this.yinBuffer[bestTau - 1];
        const s1 = this.yinBuffer[bestTau];
        const s2 = this.yinBuffer[bestTau + 1];
        const denom = 2 * (2 * s1 - s2 - s0);
        const delta = Math.abs(denom) > 1e-6 ? Math.max(-0.5, Math.min(0.5, (s0 - s2) / denom)) : 0;
        const preciseTau = bestTau + delta;
        const freq = this.fs / preciseTau;
        if (freq >= 75 && freq <= 1000) {
          this.heldFrequencyHz = freq;
          this.heldMidiNote = 69 + 12 * Math.log2(freq / 440);
          this.lastCertainty = Math.max(0, Math.min(1, 1 - aperiodicity));
          this.isVoiced = true;
          return;
        }
      }
    }
    this.isVoiced = false;
    this.lastCertainty = 0;
  }
}

class MusicalScaleQuantizer {
  constructor() {
    this.rootNote = 0;
    this.scaleIdx = 0;
  }
  setScale(root, scaleIdx) {
    this.rootNote = ((root % 12) + 12) % 12;
    this.scaleIdx = Math.max(0, Math.min(7, scaleIdx));
  }
  semitoneToScaleDegree(intervalSetting) {
    switch (intervalSetting) {
      case 0: return 0;
      case 3: case 4: return 2;
      case -3: case -4: return -2;
      case 5: return 3;
      case -5: return -3;
      case 7: return 4;
      case -7: return -4;
      case 8: case 9: return 5;
      case -8: case -9: return -5;
      default: return null;
    }
  }
  computeDiatonicTargetMidi(nearestMidi, degreeOffset) {
    const intervals = SCALE_INTERVALS[this.scaleIdx];
    const numIntervals = intervals.length;
    const diffRoot = nearestMidi - this.rootNote;
    const relativeSemitone = ((diffRoot % 12) + 12) % 12;
    const octave = Math.floor(diffRoot / 12);

    let closestDegree = 0;
    let minDiff = 99;
    for (let i = 0; i < numIntervals; i++) {
      const diff = Math.abs(intervals[i] - relativeSemitone);
      if (diff < minDiff) { minDiff = diff; closestDegree = i; }
    }
    let targetTotalDegree = closestDegree + degreeOffset;
    let octaveShift = 0;
    while (targetTotalDegree >= numIntervals) { targetTotalDegree -= numIntervals; octaveShift++; }
    while (targetTotalDegree < 0) { targetTotalDegree += numIntervals; octaveShift--; }
    return this.rootNote + (octave + octaveShift) * 12 + intervals[targetTotalDegree];
  }
  getHarmonySemitoneShift(inputMidi, intervalSetting) {
    if (this.scaleIdx === 7 || intervalSetting === 12 || intervalSetting === -12 || intervalSetting === 24 || intervalSetting === -24) {
      return intervalSetting;
    }
    const nearestMidi = Math.round(inputMidi);
    const vibratoCents = inputMidi - nearestMidi;
    const deg = this.semitoneToScaleDegree(intervalSetting);
    if (deg !== null) {
      const targetMidi = this.computeDiatonicTargetMidi(nearestMidi, deg) + vibratoCents;
      return targetMidi - inputMidi;
    }
    const intervals = SCALE_INTERVALS[this.scaleIdx];
    const rawTarget = nearestMidi + intervalSetting;
    const rel = (((rawTarget - this.rootNote) % 12) + 12) % 12;
    const octave = Math.floor((rawTarget - this.rootNote) / 12);
    let closestIdx = 0;
    let minDiff = 99;
    for (let i = 0; i < intervals.length; i++) {
      const diff = Math.abs(intervals[i] - rel);
      if (diff < minDiff) { minDiff = diff; closestIdx = i; }
    }
    const targetMidi = this.rootNote + octave * 12 + intervals[closestIdx] + vibratoCents;
    return targetMidi - inputMidi;
  }
}

class AutoKeyDetector {
  constructor() {
    this.chroma = new Float32Array(12);
    this.reset();
  }
  reset() {
    this.chroma.fill(0);
    this.detectedRoot = 0;
    this.detectedScale = 0;
    this.confidence = 0;
    this.stableObs = 0;
    this.hasLocked = false;
    this.prevMidi = -1;
    this.challengerRoot = -1;
    this.challengerScale = 0;
    this.challengerWins = 0;
  }
  pushFrequency(freq, rmsEnergy, certainty) {
    if (freq < 75 || freq > 1000 || rmsEnergy < 0.012 || certainty < 0.84) return;
    const midi = 69 + 12 * Math.log2(freq / 440);
    if (this.prevMidi > 0 && Math.abs(midi - this.prevMidi) > 0.42) {
      this.prevMidi = midi;
      return;
    }
    this.prevMidi = midi;
    const pc = ((Math.round(midi) % 12) + 12) % 12;
    for (let i = 0; i < 12; i++) this.chroma[i] *= 0.99992;
    this.chroma[pc] += Math.min(rmsEnergy, 0.25) * certainty * certainty;
    if (this.stableObs < 100000) this.stableObs++;
  }
  corr(profile, rootShift) {
    let sumH = 0, sumP = 0;
    for (let i = 0; i < 12; i++) { sumH += this.chroma[i]; sumP += profile[i]; }
    const meanH = sumH / 12, meanP = sumP / 12;
    let num = 0, denH = 0, denP = 0;
    for (let i = 0; i < 12; i++) {
      const hDiff = this.chroma[(i + rootShift) % 12] - meanH;
      const pDiff = profile[i] - meanP;
      num += hDiff * pDiff; denH += hDiff * hDiff; denP += pDiff * pDiff;
    }
    const denom = Math.sqrt(denH * denP);
    return denom > 1e-6 ? num / denom : 0;
  }
  updateKey(force = false) {
    if (this.stableObs < (force ? 12 : 40)) return false;
    let total = 0;
    for (let i = 0; i < 12; i++) total += this.chroma[i];
    if (total < 0.05) return false;
    let bestCorr = -2, bestRoot = 0, bestScale = 0, curCorr = -2;
    for (let root = 0; root < 12; root++) {
      const cMaj = this.corr(MAJOR_PROFILE, root);
      if (this.hasLocked && root === this.detectedRoot && this.detectedScale === 0) curCorr = cMaj;
      if (cMaj > bestCorr) { bestCorr = cMaj; bestRoot = root; bestScale = 0; }
      const cMin = this.corr(MINOR_PROFILE, root);
      if (this.hasLocked && root === this.detectedRoot && this.detectedScale === 1) curCorr = cMin;
      if (cMin > bestCorr) { bestCorr = cMin; bestRoot = root; bestScale = 1; }
    }
    if (bestCorr < 0.35 && !force) return false;
    if (!this.hasLocked || force) {
      this.detectedRoot = bestRoot; this.detectedScale = bestScale;
      this.confidence = bestCorr; this.hasLocked = true;
      this.challengerRoot = -1; this.challengerWins = 0;
    } else if (bestRoot === this.detectedRoot && bestScale === this.detectedScale) {
      this.confidence = bestCorr; this.challengerRoot = -1; this.challengerWins = 0;
    } else if (bestCorr - curCorr >= 0.10) {
      if (bestRoot === this.challengerRoot && bestScale === this.challengerScale) {
        if (++this.challengerWins >= 3) {
          this.detectedRoot = bestRoot; this.detectedScale = bestScale;
          this.confidence = bestCorr; this.challengerRoot = -1; this.challengerWins = 0;
        }
      } else {
        this.challengerRoot = bestRoot; this.challengerScale = bestScale; this.challengerWins = 1;
      }
    } else {
      this.challengerWins = 0;
    }
    return this.hasLocked;
  }
}

// Dual-head Hann-windowed granular pitch shifter per voice (zero-allocation, smooth phase)
class VoiceShifter {
  constructor(fs, voiceIdx) {
    this.fs = fs > 0 ? fs : 48000;
    this.voiceIdx = voiceIdx;
    this.bufSize = 8192;
    this.bufMask = 8191;
    this.ring = new Float32Array(this.bufSize);
    this.writePos = 0;

    // Dual crossfading grain read heads
    this.grainLen = Math.floor(0.042 * this.fs); // 42 ms window
    this.phase = (voiceIdx * 0.25) % 1;
    this.delay1 = this.grainLen * 0.5;
    this.delay2 = this.grainLen * 0.5;

    // Staggered Humanize parameters
    const rates = [0.26, 0.39, 0.53, 0.67];
    const baseMs = [6, 11, 16, 21];
    const signs = [-1, 1, 0.7, -0.7];
    this.lfoRate = rates[voiceIdx];
    this.baseHumanizeMs = baseMs[voiceIdx];
    this.detunePolarity = signs[voiceIdx];
    this.lfoPhase = voiceIdx * 1.5707963;
    this.lfoInc = (TWO_PI * this.lfoRate) / this.fs;

    this.humBufSize = 4096;
    this.humMask = 4095;
    this.humBuf = new Float32Array(this.humBufSize);
    this.humWrite = 0;

    this.attackCoeff = 1 - Math.exp(-1 / (0.015 * this.fs));
    this.releaseCoeff = 1 - Math.exp(-1 / (0.040 * this.fs));
    this.envGain = 0;
    this.targetEnvGain = 0;
    this.targetSemitones = 0;
    this.currentSemitonesSlew = 0;
  }
  readRing(pos) {
    const p = ((pos % this.bufSize) + this.bufSize) % this.bufSize;
    const i0 = Math.floor(p);
    const i1 = (i0 + 1) & this.bufMask;
    const frac = p - i0;
    return this.ring[i0] + frac * (this.ring[i1] - this.ring[i0]);
  }
  readHum(delaySamples) {
    const pos = this.humWrite - delaySamples;
    const p = ((pos % this.humBufSize) + this.humBufSize) % this.humBufSize;
    const i0 = Math.floor(p);
    const i1 = (i0 + 1) & this.humMask;
    const frac = p - i0;
    return this.humBuf[i0] + frac * (this.humBuf[i1] - this.humBuf[i0]);
  }
  processBlock(inMono, outL, outR, n, volume, pan, humanize, pitchBend) {
    const slewCoeff = 1 - Math.exp(-(n / this.fs) / 0.020);
    const targetShift = this.targetSemitones + pitchBend;
    this.currentSemitonesSlew += slewCoeff * (targetShift - this.currentSemitonesSlew);

    const detuneCents = humanize * (this.detunePolarity * 4 + Math.sin(this.lfoPhase) * 8);
    const totalSt = Math.max(-24, Math.min(24, this.currentSemitonesSlew + detuneCents * 0.01));
    const ratio = Math.pow(2, totalSt / 12);
    const delayDelta = 1 - ratio;
    const phaseInc = Math.max(0.0001, Math.abs(delayDelta)) / this.grainLen || (1 / this.grainLen);

    const panNorm = Math.max(-1, Math.min(1, pan));
    const panL = Math.cos(((panNorm + 1) * 0.25) * Math.PI);
    const panR = Math.sin(((panNorm + 1) * 0.25) * Math.PI);

    for (let i = 0; i < n; i++) {
      this.ring[this.writePos] = inMono[i];

      let shifted = inMono[i];
      if (Math.abs(totalSt) > 0.02) {
        this.phase += phaseInc;
        if (this.phase >= 1) {
          this.phase -= 1;
          this.delay1 = delayDelta >= 0 ? 4 : this.grainLen + 4;
        }
        const phase2 = this.phase >= 0.5 ? this.phase - 0.5 : this.phase + 0.5;
        if (Math.abs(phase2) < phaseInc) {
          this.delay2 = delayDelta >= 0 ? 4 : this.grainLen + 4;
        }
        this.delay1 = Math.max(2, Math.min(this.bufSize - 8, this.delay1 + delayDelta));
        this.delay2 = Math.max(2, Math.min(this.bufSize - 8, this.delay2 + delayDelta));

        const w1 = 0.5 * (1 - Math.cos(TWO_PI * this.phase));
        const w2 = 1 - w1;
        const s1 = this.readRing(this.writePos - this.delay1);
        const s2 = this.readRing(this.writePos - this.delay2);
        shifted = s1 * w1 + s2 * w2;
      }

      this.writePos = (this.writePos + 1) & this.bufMask;

      this.lfoPhase += this.lfoInc;
      if (this.lfoPhase >= TWO_PI) this.lfoPhase -= TWO_PI;

      const envCoeff = this.targetEnvGain > this.envGain ? this.attackCoeff : this.releaseCoeff;
      this.envGain += envCoeff * (this.targetEnvGain - this.envGain);

      this.humBuf[this.humWrite] = shifted;
      const delayMs = humanize > 0.01
        ? Math.max(0.5, Math.min(30, humanize * (this.baseHumanizeMs + Math.sin(this.lfoPhase * 0.7) * 1.8)))
        : 0.5;
      const delayed = this.readHum(delayMs * 0.001 * this.fs);
      this.humWrite = (this.humWrite + 1) & this.humMask;

      if (this.envGain > 0.0002) {
        const vOut = delayed * this.envGain * volume;
        outL[i] += vOut * panL;
        outR[i] += vOut * panR;
      }
    }
  }
}

class SonorityHarmonyProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fs = sampleRate || 48000;
    this.pitchDetector = new YinPitchDetector(this.fs);
    this.scaleQuantizer = new MusicalScaleQuantizer();
    this.autoKeyDetector = new AutoKeyDetector();
    this.voices = [0, 1, 2, 3].map((v) => new VoiceShifter(this.fs, v));

    // BackingVocalChain state
    this.hpfBiquad = new RbjBiquadStereo();
    this.hpfFirstOrder = new FirstOrderHpfStereo();
    this.boxinessCut = new RbjBiquadStereo();
    this.pocketCut = new RbjBiquadStereo();
    this.airShelf = new RbjBiquadStereo();
    this.lpfSmooth = new RbjBiquadStereo();
    this.lpfSmooth.setLowPass(this.fs, 17000, 0.70710678);

    this.deEssBpf = new RbjBiquadStereo();
    this.deEssBpf.setBandPass(this.fs, 7000, 2.0);
    this.deEssSplitHpf = new RbjBiquadStereo();
    this.deEssSplitHpf.setHighPass(this.fs, 6000, 0.70710678);

    // Finisher (Tape + Juno-106 BBD Chorus)
    this.chorusSize = 2048;
    this.chorusMask = 2047;
    this.chorusL = new Float32Array(this.chorusSize);
    this.chorusR = new Float32Array(this.chorusSize);
    this.chorusWrite = 0;
    this.chorusLfo = 0;

    // Pre-Delay (10-25ms)
    this.preDelaySize = 4096;
    this.preDelayMask = 4095;
    this.preDelayL = new Float32Array(this.preDelaySize);
    this.preDelayR = new Float32Array(this.preDelaySize);
    this.preDelayWrite = 0;

    // Dynamics constants
    this.compAlphaAtt = Math.exp(-1000 / (5 * this.fs));
    this.compAlphaRel = Math.exp(-1000 / (60 * this.fs));
    this.compAlphaRms = Math.exp(-1000 / (12 * this.fs));
    this.compMeanSq = 0;
    this.compEnvDb = 0;

    this.deEssAlphaAtt = Math.exp(-1000 / (0.5 * this.fs));
    this.deEssAlphaRel = Math.exp(-1000 / (20 * this.fs));
    this.deEssEnvDb = 0;

    // Input Noise Gate
    this.inGateRmsAlpha = Math.exp(-1000 / (8 * this.fs));
    this.inGateAttAlpha = Math.exp(-1000 / (3 * this.fs));
    this.inGateRelAlpha = Math.exp(-1000 / (120 * this.fs));
    this.inGateHoldSamples = Math.floor(0.055 * this.fs);
    this.inGateMeanSq = 0;
    this.inGateEnvDb = 0;
    this.inGateHoldCounter = 0;
    this.inGateOpen = false;

    // MIDI Harmony Manager state
    this.heldNotes = new Uint8Array(128);
    this.sustainedNotes = new Uint8Array(128);
    this.activeNotes = [];
    this.sustainDown = false;
    this.pitchBendSemitones = 0;

    // Scratch buffers (fixed 128/512)
    this.monoScratch = new Float32Array(512);
    this.wetLScratch = new Float32Array(512);
    this.wetRScratch = new Float32Array(512);

    this.settings = {
      enabled: false,
      harmonyMode: 'scale',
      autoKey: false,
      rootKey: 0,
      scaleType: 'major',
      leadGainDb: 0,
      wetOnly: false,
      inputGateDb: -52,
      backingsGainDb: 0,
      reverbMix: 18,
      proximity: 45,
      depth: 40,
      silkAir: 45,
      glue: 50,
      humanize: 45,
      voices: [
        { enabled: true, interval: 4, formant: 4, level: 85, pan: -75, mute: false, solo: false },
        { enabled: true, interval: -3, formant: -4, level: 85, pan: 75, mute: false, solo: false },
        { enabled: true, interval: 7, formant: 6, level: 85, pan: -40, mute: false, solo: false },
        { enabled: true, interval: -12, formant: -6, level: 85, pan: 40, mute: false, solo: false },
      ],
    };

    this.cachedProx = -1;
    this.cachedDepth = -1;
    this.cachedSilk = -1;
    this.cachedGlue = -1;
    this.updateChainParams();

    this.telemetryCounter = 0;
    this.keyCounter = 0;

    this.port.onmessage = (e) => {
      const msg = e.data;
      if (!msg) return;
      if (msg.type === 'settings' && msg.settings) {
        this.settings = msg.settings;
        this.updateChainParams();
      } else if (msg.type === 'noteOn') {
        const n = msg.note | 0;
        if (n >= 0 && n < 128) {
          this.heldNotes[n] = 1;
          this.sustainedNotes[n] = 0;
          this.rebuildMidiList();
        }
      } else if (msg.type === 'noteOff') {
        const n = msg.note | 0;
        if (n >= 0 && n < 128 && this.heldNotes[n]) {
          this.heldNotes[n] = 0;
          if (this.sustainDown) this.sustainedNotes[n] = 1;
          this.rebuildMidiList();
        }
      } else if (msg.type === 'sustain') {
        this.sustainDown = Boolean(msg.down);
        if (!this.sustainDown) {
          this.sustainedNotes.fill(0);
          this.rebuildMidiList();
        }
      } else if (msg.type === 'pitchBend') {
        this.pitchBendSemitones = (msg.value || 0) * 2;
      } else if (msg.type === 'allNotesOff') {
        this.heldNotes.fill(0);
        this.sustainedNotes.fill(0);
        this.rebuildMidiList();
      } else if (msg.type === 'triggerAutoKey') {
        if (this.autoKeyDetector.updateKey(true)) {
          this.scaleQuantizer.setScale(this.autoKeyDetector.detectedRoot, this.autoKeyDetector.detectedScale);
        }
      }
    };
  }

  rebuildMidiList() {
    this.activeNotes = [];
    for (let n = 0; n < 128; n++) {
      if (this.heldNotes[n] || this.sustainedNotes[n]) this.activeNotes.push(n);
    }
  }

  updateChainParams() {
    const prox = Math.max(0, Math.min(1, (this.settings.proximity ?? 45) * 0.01));
    const dep = Math.max(0, Math.min(1, (this.settings.depth ?? 40) * 0.01));
    const silk = Math.max(0, Math.min(1, (this.settings.silkAir ?? 45) * 0.01));
    const glu = Math.max(0, Math.min(1, (this.settings.glue ?? 50) * 0.01));

    if (Math.abs(prox - this.cachedProx) > 0.002) {
      this.cachedProx = prox;
      const hpfHz = 100 + prox * 120;
      this.hpfBiquad.setHighPass(this.fs, hpfHz, 1.0);
      this.hpfFirstOrder.setFrequency(this.fs, hpfHz);
      this.boxinessCut.setPeaking(this.fs, 300, 1.5, -1 - prox * 3.5);
    }
    if (Math.abs(dep - this.cachedDepth) > 0.002) {
      this.cachedDepth = dep;
      this.pocketCut.setPeaking(this.fs, 2500, 1.2, -dep * 4.0);
      this.preDelayMs = dep > 0.02 ? 10 + dep * 15 : 0;
    }
    if (Math.abs(silk - this.cachedSilk) > 0.002) {
      this.cachedSilk = silk;
      this.airShelf.setHighShelf(this.fs, 11000, 1.0, silk * 4.0);
      this.tapeDrive = silk * 0.14;
      this.chorusMix = silk * 0.35;
    }
    if (Math.abs(glu - this.cachedGlue) > 0.002) {
      this.cachedGlue = glu;
      this.compThresholdDb = -8 - glu * 20;
      this.compRatio = 4 + glu * 1.5;
      this.compMakeupDb = glu * 2.8;
    }
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const n = output[0].length;
    if (!input || input.length === 0) {
      for (let c = 0; c < output.length; c++) output[c].fill(0);
      return true;
    }

    const inL = input[0];
    const inR = input.length > 1 ? input[1] : inL;
    const outL = output[0];
    const outR = output.length > 1 ? output[1] : outL;

    if (!this.settings.enabled) {
      for (let i = 0; i < n; i++) {
        outL[i] = inL[i];
        if (outR !== outL) outR[i] = inR[i];
      }
      return true;
    }

    const scaleIdx = SCALE_MAP[this.settings.scaleType] ?? 0;
    if (!this.settings.autoKey) {
      this.scaleQuantizer.setScale(this.settings.rootKey || 0, scaleIdx);
    }

    // 1. Mono sum + Pre-Harmony Gate + YIN + Auto-Key
    let inPeak = 0;
    const gateThresh = this.settings.inputGateDb ?? -52;
    const useGate = gateThresh > -78;
    for (let i = 0; i < n; i++) {
      let m = 0.5 * (inL[i] + inR[i]);
      const a = Math.abs(m);
      if (a > inPeak) inPeak = a;

      if (useGate) {
        this.inGateMeanSq = this.inGateRmsAlpha * this.inGateMeanSq + (1 - this.inGateRmsAlpha) * (m * m);
        const rmsDb = 10 * Math.log10(Math.max(this.inGateMeanSq, 1e-12));
        if (rmsDb >= gateThresh) {
          this.inGateOpen = true;
          this.inGateHoldCounter = this.inGateHoldSamples;
        } else if (rmsDb < gateThresh - 4) {
          if (this.inGateHoldCounter > 0) this.inGateHoldCounter--;
          else this.inGateOpen = false;
        }
        const targetGr = this.inGateOpen ? 0 : Math.min(36, Math.max(0, (gateThresh - rmsDb) * 1.8));
        this.inGateEnvDb = (targetGr < this.inGateEnvDb ? this.inGateAttAlpha : this.inGateRelAlpha) * this.inGateEnvDb
          + (1 - (targetGr < this.inGateEnvDb ? this.inGateAttAlpha : this.inGateRelAlpha)) * targetGr;
        m *= Math.pow(10, -this.inGateEnvDb * 0.05);
      }

      this.monoScratch[i] = m;
      this.pitchDetector.pushSample(m);
      if ((i & 63) === 0 && this.pitchDetector.isVoiced) {
        this.autoKeyDetector.pushFrequency(
          this.pitchDetector.heldFrequencyHz,
          Math.sqrt(Math.max(0, this.pitchDetector.rmsMeanSq)),
          this.pitchDetector.lastCertainty
        );
      }
    }

    this.keyCounter += n;
    if (this.keyCounter >= this.fs) {
      this.keyCounter = 0;
      if (this.autoKeyDetector.updateKey(false) && this.settings.autoKey) {
        this.scaleQuantizer.setScale(this.autoKeyDetector.detectedRoot, this.autoKeyDetector.detectedScale);
      }
    }

    // 2. 4 Independent Harmony Voices
    this.wetLScratch.fill(0, 0, n);
    this.wetRScratch.fill(0, 0, n);

    const voicesCfg = this.settings.voices || [];
    const hasSolo = voicesCfg.some((v) => v.enabled && v.solo && !v.mute);
    const currentMidi = this.pitchDetector.heldMidiNote;
    const humanize = (this.settings.humanize ?? 45) * 0.01;
    const targetSemitonesOut = [0, 0, 0, 0];

    for (let v = 0; v < 4; v++) {
      const cfg = voicesCfg[v] || { enabled: true, interval: 0, level: 85, pan: 0, mute: false, solo: false };
      const allowed = cfg.enabled && !cfg.mute && (!hasSolo || cfg.solo);
      const shifter = this.voices[v];

      if (this.settings.harmonyMode === 'scale') {
        const shift = this.scaleQuantizer.getHarmonySemitoneShift(currentMidi, cfg.interval || 0);
        shifter.targetSemitones = shift;
        shifter.targetEnvGain = allowed ? 1 : 0;
        targetSemitonesOut[v] = shift;
      } else {
        if (v < this.activeNotes.length && allowed) {
          const shift = this.activeNotes[v] - currentMidi;
          shifter.targetSemitones = shift;
          shifter.targetEnvGain = 1;
          targetSemitonesOut[v] = shift;
        } else {
          shifter.targetEnvGain = 0;
        }
      }

      shifter.processBlock(
        this.monoScratch,
        this.wetLScratch,
        this.wetRScratch,
        n,
        (cfg.level ?? 85) * 0.01,
        (cfg.pan ?? 0) * 0.01,
        humanize,
        this.pitchBendSemitones
      );
    }

    // 3. BackingVocalChain (5-Band EQ -> Glue Comp -> De-Esser -> Tape/Juno -> Pre-Delay -> Soft Limiter)
    const glueActive = this.cachedGlue > 0.01;
    const compKnee = 6;
    const compHalfKnee = 3;
    const compInvRatioM1 = (1 / this.compRatio) - 1;
    const deEssThresh = -25 - this.cachedSilk * 4;
    const deEssInvRatioM1 = (1 / 6) - 1;
    const preDelaySamples = Math.max(0, Math.min(this.preDelaySize - 8, this.preDelayMs * 0.001 * this.fs));

    let maxCompGr = 0;
    let maxDeEssGr = 0;

    for (let i = 0; i < n; i++) {
      let l = this.wetLScratch[i] * 0.5;
      let r = this.wetRScratch[i] * 0.5;

      // EQ
      l = this.hpfBiquad.processL(l); r = this.hpfBiquad.processR(r);
      l = this.hpfFirstOrder.processL(l); r = this.hpfFirstOrder.processR(r);
      l = this.boxinessCut.processL(l); r = this.boxinessCut.processR(r);
      l = this.pocketCut.processL(l); r = this.pocketCut.processR(r);
      l = this.airShelf.processL(l); r = this.airShelf.processR(r);
      l = this.lpfSmooth.processL(l); r = this.lpfSmooth.processR(r);

      // Glue Comp
      if (glueActive) {
        const linkedSq = Math.max(l * l, r * r);
        this.compMeanSq = this.compAlphaRms * this.compMeanSq + (1 - this.compAlphaRms) * linkedSq;
        const xDb = 10 * Math.log10(Math.max(this.compMeanSq, 1e-12));
        const over = xDb - this.compThresholdDb;
        let yDb = xDb;
        if (2 * over >= -compKnee && Math.abs(2 * over) <= compKnee) {
          const tmp = over + compHalfKnee;
          yDb = xDb + (compInvRatioM1 * tmp * tmp) / (2 * compKnee);
        } else if (2 * over > compKnee) {
          yDb = this.compThresholdDb + over / this.compRatio;
        }
        const grRaw = Math.max(0, xDb - yDb);
        const alpha = grRaw > this.compEnvDb ? this.compAlphaAtt : this.compAlphaRel;
        this.compEnvDb = alpha * this.compEnvDb + (1 - alpha) * grRaw;
        const gLin = Math.pow(10, (-this.compEnvDb + this.compMakeupDb) * 0.05);
        l *= gLin; r *= gLin;
        if (this.compEnvDb > maxCompGr) maxCompGr = this.compEnvDb;
      }

      // De-Esser
      const scBand = this.deEssBpf.processL(0.5 * (l + r));
      const scDb = 20 * Math.log10(Math.max(Math.abs(scBand), 1e-6));
      const overDe = scDb - deEssThresh;
      let deOutDb = scDb;
      if (Math.abs(2 * overDe) <= 4) {
        const tmp = overDe + 2;
        deOutDb = scDb + (deEssInvRatioM1 * tmp * tmp) / 8;
      } else if (2 * overDe > 4) {
        deOutDb = deEssThresh + overDe / 6;
      }
      const deGrRaw = Math.max(0, Math.min(12, scDb - deOutDb));
      const deAlpha = deGrRaw > this.deEssEnvDb ? this.deEssAlphaAtt : this.deEssAlphaRel;
      this.deEssEnvDb = deAlpha * this.deEssEnvDb + (1 - deAlpha) * deGrRaw;
      const hiL = this.deEssSplitHpf.processL(l);
      const hiR = this.deEssSplitHpf.processR(r);
      const deGain = Math.pow(10, -this.deEssEnvDb * 0.05);
      l = (l - hiL) + hiL * deGain;
      r = (r - hiR) + hiR * deGain;
      if (this.deEssEnvDb > maxDeEssGr) maxDeEssGr = this.deEssEnvDb;

      // Tape Saturation
      if (this.tapeDrive > 0.001) {
        const preG = 1 + this.tapeDrive * 1.2;
        const bias = 0.025 * this.tapeDrive;
        const tb = Math.tanh(bias);
        l = (Math.tanh(l * preG + bias) - tb) / preG;
        r = (Math.tanh(r * preG + bias) - tb) / preG;
      }

      // Juno-106 BBD Chorus
      this.chorusL[this.chorusWrite] = l;
      this.chorusR[this.chorusWrite] = r;
      this.chorusLfo += 0.65 / this.fs;
      if (this.chorusLfo >= 1) this.chorusLfo -= 1;
      if (this.chorusMix > 0.001) {
        const triL = this.chorusLfo < 0.5 ? (4 * this.chorusLfo - 1) : (3 - 4 * this.chorusLfo);
        const triR = -triL;
        const baseD = 0.005 * this.fs;
        const modD = 0.0018 * this.fs;
        const pL = ((this.chorusWrite - (baseD + triL * modD)) % this.chorusSize + this.chorusSize) % this.chorusSize;
        const pR = ((this.chorusWrite - (baseD + triR * modD)) % this.chorusSize + this.chorusSize) % this.chorusSize;
        const iL0 = Math.floor(pL), iL1 = (iL0 + 1) & this.chorusMask;
        const iR0 = Math.floor(pR), iR1 = (iR0 + 1) & this.chorusMask;
        const wL = this.chorusL[iL0] + (pL - iL0) * (this.chorusL[iL1] - this.chorusL[iL0]);
        const wR = this.chorusR[iR0] + (pR - iR0) * (this.chorusR[iR1] - this.chorusR[iR0]);
        l = l * (1 - this.chorusMix) + wL * this.chorusMix;
        r = r * (1 - this.chorusMix) + wR * this.chorusMix;
      }
      this.chorusWrite = (this.chorusWrite + 1) & this.chorusMask;

      // Depth Pre-Delay
      this.preDelayL[this.preDelayWrite] = l;
      this.preDelayR[this.preDelayWrite] = r;
      if (preDelaySamples >= 1) {
        const rIdx = Math.floor(this.preDelayWrite - preDelaySamples + this.preDelaySize) & this.preDelayMask;
        l = this.preDelayL[rIdx];
        r = this.preDelayR[rIdx];
      }
      this.preDelayWrite = (this.preDelayWrite + 1) & this.preDelayMask;

      // Anti-clipping soft ceiling (-0.5 dB ≈ 0.944)
      if (Math.abs(l) > 0.944) l = Math.tanh(l * 0.944);
      if (Math.abs(r) > 0.944) r = Math.tanh(r * 0.944);

      this.wetLScratch[i] = l;
      this.wetRScratch[i] = r;
    }

    // 4. Dry + Wet Mix
    const leadDb = this.settings.leadGainDb ?? 0;
    const leadLin = (this.settings.wetOnly || leadDb <= -59.5) ? 0 : Math.pow(10, leadDb / 20);
    const backLin = Math.pow(10, (this.settings.backingsGainDb ?? 0) / 20);
    let outPeak = 0;

    for (let i = 0; i < n; i++) {
      const fL = inL[i] * leadLin + this.wetLScratch[i] * backLin;
      const fR = inR[i] * leadLin + this.wetRScratch[i] * backLin;
      outL[i] = fL;
      if (outR !== outL) outR[i] = fR;
      const m = Math.max(Math.abs(fL), Math.abs(fR));
      if (m > outPeak) outPeak = m;
    }

    // 5. Telemetry (~15 Hz)
    if (++this.telemetryCounter >= 24) {
      this.telemetryCounter = 0;
      this.port.postMessage({
        type: 'telemetry',
        inDb: inPeak > 1e-5 ? 20 * Math.log10(inPeak) : -96,
        outDb: outPeak > 1e-5 ? 20 * Math.log10(outPeak) : -96,
        sungPitchHz: this.pitchDetector.heldFrequencyHz,
        sungMidiNote: this.pitchDetector.heldMidiNote,
        pitchCertainty: this.pitchDetector.lastCertainty,
        compGrDb: maxCompGr,
        deEssGrDb: maxDeEssGr,
        detectedRoot: this.autoKeyDetector.detectedRoot,
        detectedScale: this.autoKeyDetector.detectedScale,
        detectedKeyLocked: this.autoKeyDetector.hasLocked,
        activeMidiNotes: this.activeNotes,
        voiceTargetSemitones: targetSemitonesOut,
      });
    }

    return true;
  }
}

registerProcessor('sonority-harmony-processor', SonorityHarmonyProcessor);
