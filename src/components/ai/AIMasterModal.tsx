import React, { useState } from 'react';
import { AudioTrack, AIMixRecommendation } from '../../types/daw';
import { requestAIMixAnalysis } from '../../services/aiService';
import {
  Sparkles,
  Check,
  X,
  Loader2,
  Activity,
  Sliders,
  ShieldCheck,
  Mic2,
  Waves,
  Flame,
  ShieldAlert,
} from 'lucide-react';

interface AIMasterModalProps {
  tracks: AudioTrack[];
  bpm: number;
  isOpen: boolean;
  onClose: () => void;
  onApplyRecommendations: (recommendation: AIMixRecommendation) => void;
  targetTrack?: AudioTrack | null;
}

export const AIMasterModal: React.FC<AIMasterModalProps> = ({
  tracks,
  bpm,
  isOpen,
  onClose,
  onApplyRecommendations,
  targetTrack,
}) => {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [recommendation, setRecommendation] = useState<AIMixRecommendation | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleStartAnalysis = async () => {
    setIsAnalyzing(true);
    setError(null);
    try {
      const result = await requestAIMixAnalysis(tracks, bpm);
      setRecommendation(result);
    } catch (err: any) {
      setError(err.message || 'Falha ao processar análise inteligente');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApply = () => {
    if (recommendation) {
      onApplyRecommendations(recommendation);
      onClose();
    }
  };

  const isMasterFocus = targetTrack?.id === 'master-bus';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="bg-neutral-900 border border-neutral-750 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2 flex-wrap">
                Sonority AI Smart Mix & Master
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-indigo-900/60 text-indigo-300 border border-indigo-700/50">
                  Neural DSP Engine v3.5
                </span>
                {targetTrack && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      isMasterFocus
                        ? 'bg-emerald-900/50 text-emerald-300 border-emerald-600/50'
                        : 'bg-cyan-900/50 text-cyan-300 border-cyan-600/50'
                    }`}
                  >
                    {isMasterFocus ? '🎚 Master Bus' : `Canal: ${targetTrack.name}`}
                  </span>
                )}
              </h3>
              <p className="text-xs text-neutral-400">
                {isMasterFocus
                  ? 'Análise espectral global, nivelamento LUFS e cadeia dinâmica de plugins na saída master'
                  : targetTrack
                  ? `Análise harmônica, seleção inteligente de plugins e parâmetros para "${targetTrack.name}"`
                  : 'Análise espectral inteligente, seleção automática dos melhores plugins e parametrização dinâmica'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Area */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {!recommendation && !isAnalyzing && (
            <div className="text-center py-8 space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-indigo-950/60 border border-indigo-800/50 flex items-center justify-center">
                <Sparkles className="w-8 h-8 text-indigo-400 animate-pulse" />
              </div>
              <div className="max-w-md mx-auto space-y-2">
                <h4 className="text-base font-semibold text-neutral-100">
                  Otimização Automática de Mix & Master
                </h4>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  A IA inspecionará os canais do projeto, identificará vocais, baterias, baixos e instrumentos,
                  selecionará os melhores plugins para cada canal (incluindo <b>AutoTune</b>, <b>Compressor</b>, <b>EQ Cirúrgico</b> e <b>Ambiência</b>)
                  e calibrará os parâmetros ideais com base na acústica de cada um.
                </p>
              </div>

              <div className="pt-2">
                <button
                  onClick={handleStartAnalysis}
                  className="px-6 py-2.5 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:opacity-95 shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
                >
                  Analisar e Selecionar Melhores Plugins
                </button>
              </div>
            </div>
          )}

          {isAnalyzing && (
            <div className="text-center py-12 space-y-4">
              <Loader2 className="w-10 h-10 text-indigo-400 animate-spin mx-auto" />
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-neutral-200">
                  Renderizando espectro e calibrando plugins com IA...
                </h4>
                <p className="text-xs text-neutral-500 font-mono">
                  Calculando resposta em frequência, correções dinâmicas e afinação vocal...
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300">
              {error}
            </div>
          )}

          {recommendation && (
            <div className="space-y-5 animate-in fade-in">
              {/* Overall Assessment Box */}
              <div className="p-4 rounded-xl bg-indigo-950/30 border border-indigo-800/40 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-indigo-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h5 className="text-xs font-bold text-indigo-200 uppercase tracking-wider">
                    Diagnóstico Acústico & Seleção de Plugins
                  </h5>
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    {recommendation.overallAssessment}
                  </p>
                </div>
              </div>

              {/* Master Target Specs */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-neutral-950/60 p-3 rounded-xl border border-neutral-800 text-center">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono">Target Loudness</span>
                  <div className="text-base font-bold font-mono text-cyan-400 mt-0.5">
                    {recommendation.masterSuggestions.targetLufs} LUFS
                  </div>
                  <span className="text-[9px] text-neutral-500">Padrão Spotify/Apple Music</span>
                </div>
                <div className="bg-neutral-950/60 p-3 rounded-xl border border-neutral-800 text-center">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono">Headroom Seguro</span>
                  <div className="text-base font-bold font-mono text-emerald-400 mt-0.5">
                    {recommendation.masterSuggestions.headroomDb} dB True Peak
                  </div>
                  <span className="text-[9px] text-neutral-500">Sem distorção inter-sample</span>
                </div>
                <div className="bg-neutral-950/60 p-3 rounded-xl border border-neutral-800 text-center">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono">Cadeia Master Selecionada</span>
                  <div className="flex items-center justify-center gap-1 mt-1 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-600/30 text-indigo-300 border border-indigo-500/40">EQ Master</span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-600/30 text-emerald-300 border border-emerald-500/40">Glue Comp</span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-teal-600/30 text-teal-300 border border-teal-500/40">Peak Limiter</span>
                  </div>
                </div>
              </div>

              {/* Track by Track Suggestions */}
              <div>
                <h5 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2.5 flex items-center justify-between">
                  <span>Plugins Selecionados & Parâmetros por Pista ({recommendation.trackSuggestions.length})</span>
                  <span className="text-[10px] text-indigo-400 lowercase font-normal">calibração paramétrica sob medida</span>
                </h5>
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {recommendation.trackSuggestions.map((sug) => {
                    const isTarget = sug.trackId === targetTrack?.id;
                    const hasAutotune = sug.recommendedPlugins.includes('autotune');
                    const hasComp = sug.recommendedPlugins.includes('compressor');
                    const hasEQ = sug.recommendedPlugins.includes('eq');
                    const hasReverb = sug.recommendedPlugins.includes('delay-reverb');
                    const hasDist = sug.recommendedPlugins.includes('distortion');
                    const hasLimiter = sug.recommendedPlugins.includes('limiter');

                    return (
                      <div
                        key={sug.trackId}
                        className={`p-3.5 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 transition-all ${
                          isTarget
                            ? 'bg-cyan-950/30 border-cyan-500/60 ring-1 ring-cyan-500/50 shadow-sm'
                            : 'bg-neutral-950/60 border-neutral-800'
                        }`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-white truncate">
                              {sug.trackName}
                            </span>
                            {isTarget && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-cyan-600 text-white">
                                Canal Ativo
                              </span>
                            )}
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-300">
                              {sug.gainAdjustmentDb > 0 ? `+${sug.gainAdjustmentDb}` : sug.gainAdjustmentDb} dB
                            </span>
                            {sug.recommendedPan !== 0 && (
                              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-300">
                                Pan {sug.recommendedPan > 0 ? `R${Math.round(sug.recommendedPan * 100)}` : `L${Math.round(Math.abs(sug.recommendedPan) * 100)}`}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-neutral-300 mt-1 leading-snug">
                            {sug.notes}
                          </p>
                        </div>

                        {/* Badges de Plugins Selecionados pela IA */}
                        <div className="flex items-center gap-1.5 flex-wrap flex-shrink-0">
                          {hasAutotune && sug.autotuneSettings && (
                            <span
                              className="text-[10px] font-mono flex items-center gap-1 bg-pink-950/60 text-pink-300 border border-pink-700/60 px-2 py-0.5 rounded-lg shadow-sm"
                              title={`AutoTune: ${sug.autotuneSettings.speed}ms Retune Speed, ${sug.autotuneSettings.amount}% Amount`}
                            >
                              <Mic2 className="w-3 h-3 text-pink-400" />
                              AutoTune ({sug.autotuneSettings.speed}ms)
                            </span>
                          )}

                          {hasEQ && (
                            <span
                              className="text-[10px] font-mono flex items-center gap-1 bg-indigo-950/60 text-indigo-300 border border-indigo-700/60 px-2 py-0.5 rounded-lg shadow-sm"
                              title={`EQ: Low ${sug.eqSettings.lowGain}dB, Mid ${sug.eqSettings.midGain}dB, High ${sug.eqSettings.highGain}dB`}
                            >
                              <Activity className="w-3 h-3 text-indigo-400" />
                              EQ ({sug.eqSettings.highGain > 0 ? `+${sug.eqSettings.highGain}` : sug.eqSettings.highGain}dB)
                            </span>
                          )}

                          {hasComp && (
                            <span
                              className="text-[10px] font-mono flex items-center gap-1 bg-emerald-950/60 text-emerald-300 border border-emerald-700/60 px-2 py-0.5 rounded-lg shadow-sm"
                              title={`Compressor: ${sug.compressorSettings.threshold}dB, Ratio ${sug.compressorSettings.ratio}:1`}
                            >
                              <Sliders className="w-3 h-3 text-emerald-400" />
                              Comp ({sug.compressorSettings.threshold}dB)
                            </span>
                          )}

                          {hasReverb && sug.reverbSettings && (
                            <span
                              className="text-[10px] font-mono flex items-center gap-1 bg-cyan-950/60 text-cyan-300 border border-cyan-700/60 px-2 py-0.5 rounded-lg shadow-sm"
                              title={`Reverb: Decay ${sug.reverbSettings.reverbDecay}s, Mix ${Math.round(sug.reverbSettings.mix * 100)}%`}
                            >
                              <Waves className="w-3 h-3 text-cyan-400" />
                              Reverb ({sug.reverbSettings.reverbDecay}s)
                            </span>
                          )}

                          {hasDist && (
                            <span
                              className="text-[10px] font-mono flex items-center gap-1 bg-rose-950/60 text-rose-300 border border-rose-700/60 px-2 py-0.5 rounded-lg shadow-sm"
                              title="Saturação analógica suave"
                            >
                              <Flame className="w-3 h-3 text-rose-400" />
                              Warmth
                            </span>
                          )}

                          {hasLimiter && (
                            <span
                              className="text-[10px] font-mono flex items-center gap-1 bg-teal-950/60 text-teal-300 border border-teal-700/60 px-2 py-0.5 rounded-lg shadow-sm"
                              title="Limitador dinâmico de pico"
                            >
                              <ShieldAlert className="w-3 h-3 text-teal-400" />
                              Limiter
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-neutral-800 bg-neutral-950 flex items-center justify-between">
          <div className="text-[11px] text-neutral-400">
            {recommendation ? 'Clique em Aplicar para injetar os plugins e ajustes nos canais.' : ''}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              Cancelar
            </button>

            {recommendation && (
              <button
                onClick={handleApply}
                className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:opacity-95 shadow-lg shadow-indigo-600/30 flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Aplicar Plugins & Configurações da IA
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
