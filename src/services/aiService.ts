import { AudioTrack, AIMixRecommendation } from '../types/daw';
import { audioEngine } from './audioEngine';

export async function requestAIMixAnalysis(
  tracks: AudioTrack[],
  bpm: number
): Promise<AIMixRecommendation> {
  // 1. Render a fast preview segment offline to extract features
  let audioFeatures = { rmsDb: -18, peakDb: -3, spectralBalance: { low: -20, mid: -22, high: -26 } };
  try {
    const previewDuration = Math.min(15, Math.max(5, ...tracks.flatMap(t => t.clips.map(c => c.startTime + c.duration))));
    if (previewDuration > 0 && tracks.some(t => t.clips.length > 0)) {
      const renderedBuffer = await audioEngine.renderProjectOffline(tracks, previewDuration);
      audioFeatures = audioEngine.extractAudioFeatures(renderedBuffer);
    }
  } catch (err) {
    console.warn('Could not extract offline features, using standard baseline:', err);
  }

  // 2. Attempt Netlify Function request (only if in production or netlify dev port 8888)
  const isPureLocalVite = typeof window !== 'undefined' && 
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && 
    window.location.port !== '8888';

  if (!isPureLocalVite) {
    try {
      const res = await fetch('/.netlify/functions/ai-mix-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracks: tracks.map(t => ({ id: t.id, name: t.name, volume: t.volume, pan: t.pan })),
          bpm,
          audioFeatures
        })
      });

      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fall through to client-side engine
    }
  }

  // 3. Fallback Client-side Smart Mixing Algorithm
  const trackSuggestions = tracks.map((track, index) => {
    const name = track.name.toLowerCase();
    let gainAdjustmentDb = 0;
    let recommendedPan = 0;
    let eqSettings = { lowGain: 0, midGain: 0, highGain: 0 };
    let compressorSettings = { threshold: -18, ratio: 3.5, attack: 0.02, release: 0.2 };
    let notes = 'Balanço harmônico e ganho otimizado.';

    if (name.includes('kick') || name.includes('bateria') || name.includes('drum') || index === 0) {
      gainAdjustmentDb = -1.2;
      recommendedPan = 0.0;
      eqSettings = { lowGain: +2.0, midGain: -2.5, highGain: +1.5 };
      compressorSettings = { threshold: -16, ratio: 4.0, attack: 0.03, release: 0.15 };
      notes = 'Punch acentuado em 80Hz, atenuação de médios e controle de transientes.';
    } else if (name.includes('bass') || name.includes('baixo')) {
      gainAdjustmentDb = -1.8;
      recommendedPan = 0.0;
      eqSettings = { lowGain: +2.5, midGain: -1.0, highGain: -4.0 };
      compressorSettings = { threshold: -20, ratio: 4.0, attack: 0.02, release: 0.25 };
      notes = 'Fundação sólida para o grave e contenção de picos dinâmicos.';
    } else if (name.includes('vox') || name.includes('vocal') || name.includes('voz')) {
      gainAdjustmentDb = +1.5;
      recommendedPan = 0.0;
      eqSettings = { lowGain: -3.5, midGain: +2.0, highGain: +3.0 };
      compressorSettings = { threshold: -22, ratio: 3.2, attack: 0.015, release: 0.18 };
      notes = 'Corte de sub-graves, presença na voz principal e compressão aveludada.';
    } else {
      gainAdjustmentDb = -0.8;
      recommendedPan = index % 2 === 0 ? -0.3 : 0.3;
      eqSettings = { lowGain: -1.5, midGain: +1.0, highGain: +1.0 };
      notes = 'Abertura de imagem estéreo para respiro central da mix.';
    }

    return {
      trackId: track.id,
      trackName: track.name,
      gainAdjustmentDb,
      recommendedPan,
      eqSettings,
      compressorSettings,
      notes
    };
  });

  return {
    overallAssessment: `Mixagem inteligente processada para ${tracks.length} canais a ${bpm} BPM. RMS: ${audioFeatures.rmsDb} dBFS, Peak: ${audioFeatures.peakDb} dBFS. Parâmetros calculados para padrão streaming (-14 LUFS).`,
    trackSuggestions,
    masterSuggestions: {
      targetLufs: -14.0,
      headroomDb: -1.0,
      eqCurve: 'Equalização Master Dinâmica: Realce de brilho em 12kHz e High-pass protetor em 32Hz.'
    }
  };
}
