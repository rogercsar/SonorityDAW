import { AudioTrack, AIMixRecommendation, TrackPlugins } from '../types/daw';
import { audioEngine } from './audioEngine';

// ─── Chromatic scale reference for Auto-Key detection ────────────────────────
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * Determines if a set of note classes (pitch classes 0–11) resembles a major
 * or natural minor scale and returns the best-matching root and mode.
 * Uses a simplified Krumhansl-Schmuckler-like key profile scoring.
 */
function detectKeyFromPitchClasses(pitchClassWeights: number[]): {
  key: string;
  scale: 'major' | 'minor';
} {
  // Krumhansl-Schmuckler major & minor profiles
  const majorProfile = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const minorProfile = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  let bestScore = -Infinity;
  let bestKey = 'C';
  let bestScale: 'major' | 'minor' = 'major';

  for (let root = 0; root < 12; root++) {
    for (const [profile, scale] of [
      [majorProfile, 'major'],
      [minorProfile, 'minor'],
    ] as const) {
      let score = 0;
      for (let i = 0; i < 12; i++) {
        score += pitchClassWeights[(i + root) % 12] * profile[i];
      }
      if (score > bestScore) {
        bestScore = score;
        bestKey = NOTE_NAMES[root];
        bestScale = scale;
      }
    }
  }

  return { key: bestKey, scale: bestScale };
}

/**
 * Scans all MIDI clips in a track's clip list for note pitch data,
 * builds a pitch-class histogram and returns the inferred key and scale.
 * Falls back to 'C major' if no MIDI note data is available.
 */
function inferTrackKey(tracks: AudioTrack[]): { key: string; scale: 'major' | 'minor' } {
  const pitchClassWeights = new Array(12).fill(0);
  let totalNotes = 0;

  for (const track of tracks) {
    for (const clip of track.clips) {
      // Support future MIDI clip extension: `clip.midiNotes?: number[]`
      const notes = (clip as any).midiNotes as number[] | undefined;
      if (notes && notes.length > 0) {
        for (const note of notes) {
          const pc = note % 12;
          pitchClassWeights[pc] += 1;
          totalNotes++;
        }
      }
    }
  }

  if (totalNotes === 0) {
    // Fallback: weight white keys (C major / A minor) equally for a neutral default
    [0, 2, 4, 5, 7, 9, 11].forEach((pc) => {
      pitchClassWeights[pc] = 1;
    });
  }

  return detectKeyFromPitchClasses(pitchClassWeights);
}

function getAvailableExternalVstNames(): string[] {
  if (typeof window === 'undefined') return [];
  const names = new Set<string>();
  try {
    const rawFx = localStorage.getItem('sonority_user_vst_effects');
    if (rawFx) {
      const arr = JSON.parse(rawFx);
      if (Array.isArray(arr)) arr.forEach((p: any) => p?.name && names.add(String(p.name)));
    }
    const rawScan = localStorage.getItem('sonority_scanned_plugins');
    if (rawScan) {
      const arr = JSON.parse(rawScan);
      if (Array.isArray(arr)) arr.forEach((p: any) => p?.file_name && names.add(String(p.file_name)));
    }
  } catch {}
  return Array.from(names);
}

function measureTrackRmsDb(track: AudioTrack, fallbackRmsDb: number): number {
  let sumSq = 0;
  let count = 0;
  for (const clip of track.clips || []) {
    const buf = clip.audioBuffer;
    if (!buf) continue;
    const ch = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / 4000));
    for (let i = 0; i < ch.length; i += step) {
      const v = ch[i];
      sumSq += v * v;
      count++;
    }
  }
  if (count === 0) return fallbackRmsDb;
  const rms = Math.sqrt(sumSq / count);
  return rms > 1e-5 ? Math.max(-48, 20 * Math.log10(rms)) : fallbackRmsDb;
}

export interface ReferenceTrackFeatures {
  name: string;
  rmsDb: number;
  peakDb: number;
  spectralBalance: { low: number; mid: number; high: number };
}

export async function requestAIMixAnalysis(
  tracks: AudioTrack[],
  bpm: number,
  referenceFeatures?: ReferenceTrackFeatures
): Promise<AIMixRecommendation> {
  const externalVsts = getAvailableExternalVstNames();
  // ── 1. Offline render → extract real spectral features ────────────────────
  let audioFeatures = {
    rmsDb: -18,
    peakDb: -3,
    spectralBalance: { low: -20, mid: -22, high: -26 },
  };

  try {
    const previewDuration = Math.min(
      15,
      Math.max(5, ...tracks.flatMap((t) => t.clips.map((c) => c.startTime + c.duration)))
    );
    if (previewDuration > 0 && tracks.some((t) => t.clips.length > 0)) {
      const renderedBuffer = await audioEngine.renderProjectOffline(tracks, previewDuration);
      audioFeatures = audioEngine.extractAudioFeatures(renderedBuffer);
    }
  } catch (err) {
    console.warn('[AI] Offline feature extraction failed, using standard baseline:', err);
  }

  // ── 2. BPM-synchronised time constants (Tempo-to-DSP mapping) ────────────
  const quarterNoteSec = 60 / bpm;          // duration of one quarter note in seconds
  const eighthNoteSec  = quarterNoteSec / 2; // eighth note delay pre-delay
  const barSec         = quarterNoteSec * 4; // one bar

  // Release times proportional to tempo:
  //   • Vocal / melodic: half a quarter note → shorter release at fast tempos
  //   • Punch transients: one sixteenth note
  const vocalRelease  = Math.min(0.40, Math.max(0.10, quarterNoteSec * 0.5));
  const drumsRelease  = Math.min(0.18, Math.max(0.04, quarterNoteSec * 0.25));
  const bassRelease   = Math.min(0.35, Math.max(0.12, quarterNoteSec * 0.55));
  const keysRelease   = Math.min(0.45, Math.max(0.15, quarterNoteSec * 0.60));

  // Delay and reverb scaled to tempo:
  const vocalDelayTime  = Math.min(0.50, eighthNoteSec);
  const keysDelayTime   = Math.min(0.60, quarterNoteSec * 0.75);
  const vocalReverbDecay = Math.min(3.0, barSec * 0.55);
  const keysReverbDecay  = Math.min(4.0, barSec * 0.70);

  // ── 3. RMS-adaptive compressor threshold ─────────────────────────────────
  //    Ensures compression acts meaningfully even on quiet mic takes
  const baseTargetThreshold = Math.min(-14, audioFeatures.rmsDb - 3);

  // ── 4. Auto-Key detection from MIDI clip data ─────────────────────────────
  const { key: detectedKey, scale: detectedScale } = inferTrackKey(tracks);

  // ── 5. Per-track analysis and plugin selection ────────────────────────────
  let bassHasLowBoost = false; // cross-track spectral coupling flag

  const trackSuggestions = tracks.map((track, index) => {
    const trackBpm = Math.max(20, Math.min(300, track.bpm || bpm));
    const quarterNoteSec = 60 / trackBpm;
    const eighthNoteSec = quarterNoteSec / 2;
    const barSec = quarterNoteSec * 4;
    const vocalRelease = Math.min(0.40, Math.max(0.10, quarterNoteSec * 0.5));
    const drumsRelease = Math.min(0.18, Math.max(0.04, quarterNoteSec * 0.25));
    const bassRelease = Math.min(0.35, Math.max(0.12, quarterNoteSec * 0.55));
    const keysRelease = Math.min(0.45, Math.max(0.15, quarterNoteSec * 0.60));
    const vocalDelayTime = Math.min(0.50, eighthNoteSec);
    const keysDelayTime = Math.min(0.60, quarterNoteSec * 0.75);
    const vocalReverbDecay = Math.min(3.0, barSec * 0.55);
    const keysReverbDecay = Math.min(4.0, barSec * 0.70);
    const trackKey = track.musicalKey || detectedKey;
    const trackScale = track.musicalScale || (detectedScale === 'major' ? 'major' : 'minor');
    const trackRmsDb = measureTrackRmsDb(track, audioFeatures.rmsDb);
    const trackTargetThreshold = Math.min(-12, trackRmsDb - 3);
    const name = track.name.toLowerCase();
    const tType = ((track as any).type || track.icon || 'audio').toString().toLowerCase();
    const isVocal =
      tType === 'backs' ||
      name.includes('vox') ||
      name.includes('vocal') ||
      name.includes('voz') ||
      name.includes('lead voc');
    const isDrums =
      tType === 'drums' ||
      name.includes('kick') ||
      name.includes('bateria') ||
      name.includes('drum') ||
      name.includes('snare');
    const isBass = tType === 'bass' || name.includes('bass') || name.includes('baixo');
    const isGuitarOrKeys =
      tType === 'guitar' ||
      tType === 'midi' ||
      name.includes('guitar') ||
      name.includes('viol') ||
      name.includes('piano') ||
      name.includes('keys') ||
      name.includes('teclado') ||
      name.includes('synth') ||
      name.includes('pad');

    let gainAdjustmentDb = 0;
    let recommendedPan = 0;
    let recommendedPlugins: Array<
      'eq' | 'compressor' | 'autotune' | 'delay-reverb' | 'delay' | 'distortion' | 'flanger' | 'limiter' | 'vst-fx'
    > = ['eq', 'compressor'];

    let eqSettings = {
      lowGain: 0, midGain: 0, highGain: 0,
      lowFreq: 100, midFreq: 1000, midQ: 1.0, highFreq: 8000,
    };
    let compressorSettings = {
      threshold: baseTargetThreshold,
      ratio: 3.5,
      attack: 0.02,
      release: 0.2,
      knee: 10,
    };
    let autotuneSettings: AIMixRecommendation['trackSuggestions'][0]['autotuneSettings'];
    let reverbSettings: AIMixRecommendation['trackSuggestions'][0]['reverbSettings'];
    let pluginSettings: Partial<TrackPlugins> = {};
    let notes = '';

    // ── VOCAL ─────────────────────────────────────────────────────────────
    if (isVocal) {
      gainAdjustmentDb = +1.5;
      recommendedPan = 0.0;
      recommendedPlugins = ['autotune', 'eq', 'compressor', 'delay-reverb'];

      eqSettings = {
        lowGain: -4.5,
        lowFreq: 110,     // High-pass to cut rumble + proximity
        midGain: +2.5,
        midFreq: 3200,    // Presence / intelligibility boost
        midQ: 1.2,
        highGain: +3.0,
        highFreq: 12000,  // Air shimmer
      };

      compressorSettings = {
        threshold: Math.min(-18, baseTargetThreshold - 4),
        ratio: 3.2,
        attack: 0.015,
        release: vocalRelease,
        knee: 12,
      };

      // Auto-Key: link detected tonality to AutoTune
      autotuneSettings = {
        enabled: true,
        key: trackKey,
        scale: trackScale,
        speed: 16,
        amount: 88,
        humanize: 35,
        formantCorrection: true,
        preset: '02. Modern Pop Vocal Polish',
        detectedKey,
        detectedScale,
      };

      reverbSettings = {
        enabled: true,
        delayTime: vocalDelayTime,
        feedback: 0.28,
        reverbDecay: vocalReverbDecay,
        mix: 0.20,
      };

      pluginSettings = {
        eq: { enabled: true, ...eqSettings },
        compressor: { enabled: true, ...compressorSettings },
        autotune: autotuneSettings,
        delayReverb: reverbSettings,
      };

      notes = `AutoTune Studio ativo — Referência tonal: ${trackKey} ${trackScale}${track.musicalKey ? ' (definida na faixa)' : ' (detectada na sessão)'}. High-pass a 110Hz, presença em 3.2kHz, ar a 12kHz. Compressão óptica de ${compressorSettings.threshold.toFixed(1)}dB, release sincronizado a ${trackBpm} BPM (${vocalRelease.toFixed(2)}s). Reverb de ${vocalReverbDecay.toFixed(1)}s com pré-delay de ${(vocalDelayTime * 1000).toFixed(0)}ms.`;

    // ── DRUMS ─────────────────────────────────────────────────────────────
    } else if (isDrums) {
      gainAdjustmentDb = -1.2;
      recommendedPan = 0.0;
      recommendedPlugins = ['compressor', 'eq', 'distortion'];

      // Spectral coupling: if bass boosts 85Hz, duck drums in that region
      // and reinforce at a different sub-bass frequency (60Hz) to avoid mud
      eqSettings = {
        lowGain: bassHasLowBoost ? +2.0 : +3.0,
        lowFreq: 60,          // Separate from bass 85Hz boost
        midGain: -3.5,
        midFreq: bassHasLowBoost ? 380 : 400, // Slightly different to create space
        midQ: 1.4,
        highGain: +2.0,
        highFreq: 6000,
      };

      compressorSettings = {
        threshold: Math.min(-14, baseTargetThreshold + 4),
        ratio: 4.5,
        attack: 0.03,  // Slow attack: preserve transient punch
        release: drumsRelease,
        knee: 8,
      };

      pluginSettings = {
        eq: { enabled: true, ...eqSettings },
        compressor: { enabled: true, ...compressorSettings },
        distortion: { enabled: true, drive: 35, tone: 3200, mode: 'soft' },
      };

      notes = `Compressão punchy com ataque de 30ms para preservar transientes. Sub-grave em 60Hz (deslocado do Baixo). Atenuação em ${eqSettings.midFreq}Hz para abrir espaço espectral. Saturação analógica suave. Release sincronizado a ${trackBpm} BPM (${drumsRelease.toFixed(2)}s).`;

    // ── BASS ──────────────────────────────────────────────────────────────
    } else if (isBass) {
      gainAdjustmentDb = -1.5;
      recommendedPan = 0.0;
      recommendedPlugins = ['compressor', 'eq', 'limiter'];

      eqSettings = {
        lowGain: +2.8,
        lowFreq: 85,     // Sub-bass foundation
        midGain: -1.5,
        midFreq: 600,    // Mud reduction
        midQ: 1.0,
        highGain: -5.0,
        highFreq: 7000,  // Roll off upper harmonics
      };

      // Flag for drums spectral coupling (processed in drums block above)
      bassHasLowBoost = eqSettings.lowGain > 0;

      compressorSettings = {
        threshold: Math.min(-18, baseTargetThreshold - 2),
        ratio: 4.2,
        attack: 0.02,
        release: bassRelease,
        knee: 10,
      };

      pluginSettings = {
        eq: { enabled: true, ...eqSettings },
        compressor: { enabled: true, ...compressorSettings },
        limiter: { enabled: true, ceiling: -0.5, release: 0.08 },
      };

      notes = `Fundação sólida em 85Hz, corte de lama em 600Hz. Contenção dinâmica firme com limiter a -0.5dB. Release de ${bassRelease.toFixed(2)}s sincronizado ao andamento de ${trackBpm} BPM.`;

    // ── GUITAR / KEYS / SYNTHS ────────────────────────────────────────────
    } else if (isGuitarOrKeys) {
      gainAdjustmentDb = -0.8;
      // Smart Stereo Pan: alternating L/R by track index to open stereo field,
      // pushing instruments to opposite sides and keeping the centre clear for vocals
      const panDepth = 0.32;
      recommendedPan = index % 2 === 0 ? -panDepth : +panDepth;
      recommendedPlugins = ['eq', 'flanger', 'delay-reverb'];

      eqSettings = {
        lowGain: -2.5,
        lowFreq: 140,    // High-pass to avoid muddying the bass
        midGain: +1.5,
        midFreq: 1800,   // Upper-mid presence
        midQ: 1.0,
        highGain: +1.8,
        highFreq: 9000,
      };

      reverbSettings = {
        enabled: true,
        delayTime: keysDelayTime,
        feedback: 0.35,
        reverbDecay: keysReverbDecay,
        mix: 0.25,
      };

      pluginSettings = {
        eq: { enabled: true, ...eqSettings },
        delayReverb: reverbSettings,
        flanger: { enabled: true, rate: 0.4, depth: 0.35, feedback: 0.2, mix: 0.25 },
      };

      const side = recommendedPan < 0 ? `L${Math.round(Math.abs(recommendedPan) * 100)}` : `R${Math.round(recommendedPan * 100)}`;
      notes = `Pan inteligente: ${side} (alternado por índice) para abertura estéreo — centro reservado para o vocal. Delay de ${(keysDelayTime * 1000).toFixed(0)}ms (proporcional a ${trackBpm} BPM), reverb de ${keysReverbDecay.toFixed(1)}s. Modulação sutil com Flanger e clareza harmônica.`;

    // ── GENERIC / OTHER ───────────────────────────────────────────────────
    } else {
      gainAdjustmentDb = -0.5;
      recommendedPan = 0.0;
      recommendedPlugins = ['eq', 'compressor'];
      eqSettings = {
        lowGain: -1.0, midGain: +0.5, highGain: +1.0,
        lowFreq: 100, midFreq: 1000, midQ: 1, highFreq: 8000,
      };
      compressorSettings = {
        threshold: baseTargetThreshold,
        ratio: 3.0,
        attack: 0.025,
        release: keysRelease,
        knee: 10,
      };
      pluginSettings = {
        eq: { enabled: true, ...eqSettings },
        compressor: { enabled: true, ...compressorSettings },
      };
      notes = `Balanço harmônico geral, ganho otimizado. Threshold adaptativo ao RMS da sessão (${baseTargetThreshold.toFixed(1)} dBFS). Release de ${keysRelease.toFixed(2)}s sincronizado a ${trackBpm} BPM.`;
    }

    const vstSuffix = externalVsts.length > 0 ? ` VSTs externos detectados na biblioteca: ${externalVsts.slice(0, 3).join(', ')}.` : '';

    return {
      trackId: track.id,
      trackName: track.name,
      musicalKey: trackKey,
      musicalScale: trackScale,
      bpm: trackBpm,
      gainAdjustmentDb,
      recommendedPan,
      recommendedPlugins,
      pluginSettings,
      eqSettings,
      compressorSettings: { ...compressorSettings, threshold: Number(trackTargetThreshold.toFixed(1)) },
      autotuneSettings,
      reverbSettings,
      notes: `${notes} (RMS da faixa: ${trackRmsDb.toFixed(1)} dBFS → Threshold ${trackTargetThreshold.toFixed(1)} dBFS).${vstSuffix}`,
    };
  });

  // ── 6. Master Bus — Mastering Chain Segura e BPM-Sincronizada ────────────
  // High-Pass cirúrgico a 30Hz para eliminar rumbles sub-sônicas
  // True Peak Limiter estrito em -0.3dB (previne distorção inter-sample no streaming)
  const masterRelease = Math.min(0.35, Math.max(0.12, quarterNoteSec * 0.45));

  // Se houver Faixa de Referência, calcula delta espectral e de loudness para matching automático
  const refLowDelta = referenceFeatures
    ? Math.max(-4.5, Math.min(4.5, (referenceFeatures.spectralBalance.low - audioFeatures.spectralBalance.low) * 0.45))
    : 0;
  const refMidDelta = referenceFeatures
    ? Math.max(-3.5, Math.min(3.5, (referenceFeatures.spectralBalance.mid - audioFeatures.spectralBalance.mid) * 0.4))
    : 0;
  const refHighDelta = referenceFeatures
    ? Math.max(-4.0, Math.min(4.5, (referenceFeatures.spectralBalance.high - audioFeatures.spectralBalance.high) * 0.45))
    : 0;
  const targetLufs = referenceFeatures
    ? Number(Math.max(-16, Math.min(-8, referenceFeatures.rmsDb + 2.5)).toFixed(1))
    : -14.0;

  const masterPluginSettings: Partial<TrackPlugins> = {
    eq: {
      enabled: true,
      lowGain: Number((-1.0 + refLowDelta).toFixed(1)),
      lowFreq: referenceFeatures ? 90 : 30,
      midGain: Number(refMidDelta.toFixed(1)),
      midFreq: 1000,
      midQ: 1.0,
      highGain: Number((1.4 + refHighDelta).toFixed(1)),
      highFreq: referenceFeatures ? 10000 : 12500,
    },
    compressor: {
      enabled: true,
      threshold: referenceFeatures ? Math.max(-18, Math.min(-9, referenceFeatures.rmsDb + 4)) : -12,
      ratio: referenceFeatures ? 2.4 : 2.0,
      attack: 0.03,
      release: masterRelease,
      knee: 12,
    },
    limiter: {
      enabled: true,
      ceiling: -0.3,     // True Peak Ceiling estrito: previne ISP no streaming
      release: 0.05,
    },
  };

  // ── 6. Análise de Sincronização de Tempo (Beat Grid / Transient Alignment) ──
  const timingAdjustments: NonNullable<AIMixRecommendation['timingAdjustments']> = [];
  const sixteenthSec = (60 / Math.max(20, Math.min(300, bpm))) / 4;
  for (const track of tracks) {
    if (track.trackRole === 'fx-bus' || !track.clips || track.clips.length === 0) continue;
    const firstClip = track.clips.find((c) => c.audioBuffer && c.audioBuffer.length > 0);
    if (!firstClip?.audioBuffer) continue;
    const buf = firstClip.audioBuffer;
    const ch0 = buf.getChannelData(0);
    const maxScan = Math.min(ch0.length, Math.floor(buf.sampleRate * 0.35));
    let peak = 0;
    for (let i = 0; i < maxScan; i++) {
      const a = Math.abs(ch0[i]);
      if (a > peak) peak = a;
    }
    if (peak < 0.02) continue;
    const threshold = peak * 0.28;
    let onsetSample = 0;
    for (let i = 0; i < maxScan; i++) {
      if (Math.abs(ch0[i]) >= threshold) {
        onsetSample = i;
        break;
      }
    }
    const onsetSec = onsetSample / buf.sampleRate;
    const attackPos = firstClip.startTime + onsetSec;
    const nearestGrid = Math.round(attackPos / sixteenthSec) * sixteenthSec;
    const delta = nearestGrid - attackPos;
    if (Math.abs(delta) >= 0.008 && Math.abs(delta) <= 0.12) {
      const ms = Math.round(delta * 1000);
      timingAdjustments.push({
        trackId: track.id,
        trackName: track.name,
        offsetSeconds: Number(delta.toFixed(4)),
        reason: `Alinhamento de ataque ao grid de ${bpm} BPM (${ms > 0 ? `+${ms}` : ms} ms)`,
      });
    }
  }

  return {
    overallAssessment: `Análise DSP concluída para ${tracks.length} canais a ${bpm} BPM. RMS: ${audioFeatures.rmsDb.toFixed(1)} dBFS • Peak: ${audioFeatures.peakDb.toFixed(1)} dBFS. Tom detectado: ${detectedKey} ${detectedScale}.${timingAdjustments.length > 0 ? ` ${timingAdjustments.length} faixa(s) com ajuste de sincronia de tempo sugerido.` : ''}${referenceFeatures ? ` Reference Matching ativo com "${referenceFeatures.name}" (Alvo: ${targetLufs} LUFS).` : ''} Plugins internos${externalVsts.length > 0 ? ` + ${externalVsts.length} VST(s) externo(s)` : ''} consultados.`,
    timingAdjustments,
    trackSuggestions,
    masterSuggestions: {
      targetLufs,
      headroomDb: -0.3,
      eqCurve: referenceFeatures
        ? `Reference Match ("${referenceFeatures.name}"): Low ${masterPluginSettings.eq!.lowGain >= 0 ? '+' : ''}${masterPluginSettings.eq!.lowGain}dB • Mid ${masterPluginSettings.eq!.midGain >= 0 ? '+' : ''}${masterPluginSettings.eq!.midGain}dB • High ${masterPluginSettings.eq!.highGain >= 0 ? '+' : ''}${masterPluginSettings.eq!.highGain}dB → Limiter -0.3dB`
        : `High-pass cirúrgico a 30Hz → Glue Comp 2:1 (release ${(masterRelease * 1000).toFixed(0)}ms) → Air Shimmer +1.4dB a 12.5kHz → True Peak Limiter -0.3dB`,
      recommendedPlugins: ['eq', 'compressor', 'limiter'],
      masterPluginSettings,
    },
  };
}
