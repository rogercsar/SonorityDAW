import React, { useState } from 'react';
import { AudioTrack, AIMixRecommendation } from '../../types/daw';
import { requestAIMixAnalysis } from '../../services/aiService';
import { Sparkles, Check, X, Loader2, ArrowRight, Activity, Sliders, ShieldCheck } from 'lucide-react';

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
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2 flex-wrap">
                Sonority AI Smart Mix & Master
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-indigo-900/60 text-indigo-300 border border-indigo-700/50">
                  Neural Audio Engine
                </span>
                {targetTrack && (
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    isMasterFocus 
                      ? 'bg-emerald-900/50 text-emerald-300 border-emerald-600/50' 
                      : 'bg-cyan-900/50 text-cyan-300 border-cyan-600/50'
                  }`}>
                    {isMasterFocus ? '🎚 Master Bus' : `Canal: ${targetTrack.name}`}
                  </span>
                )}
              </h3>
              <p className="text-xs text-neutral-400">
                {isMasterFocus 
                  ? 'Análise espectral global, nivelamento LUFS e cadeia dinâmica da saída master'
                  : targetTrack 
                  ? `Análise harmônica de mascaramento e otimização de FX para "${targetTrack.name}"`
                  : 'Renderização offline, análise espectral e otimização dinâmica automática'}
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
                  Pronto para otimizar sua faixa
                </h4>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  O assistente de IA irá renderizar o projeto em segundo plano via Web Audio API Offline,
                  analisar picos de transientes, balanço estéreo e mascaramento de frequências, sugerindo ajustes de EQ e Compressão sob medida.
                </p>
              </div>

              <div className="pt-2">
                <button
                  onClick={handleStartAnalysis}
                  className="px-6 py-2.5 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:opacity-95 shadow-lg shadow-indigo-600/30 glow-indigo transition-all"
                >
                  Iniciar Análise de IA
                </button>
              </div>
            </div>
          )}

          {isAnalyzing && (
            <div className="text-center py-12 space-y-4">
              <Loader2 className="w-10 h-10 text-indigo-400 animate-spin mx-auto" />
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-neutral-200">
                  Renderizando e analisando faixas com IA...
                </h4>
                <p className="text-xs text-neutral-500 font-mono">
                  Calculando RMS, LUFS e balanço espectral via Netlify Function...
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
                    Diagnóstico Acústico Global
                  </h5>
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    {recommendation.overallAssessment}
                  </p>
                </div>
              </div>

              {/* Master Target Specs */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-neutral-950/60 p-3 rounded-lg border border-neutral-800 text-center">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono">Target Loudness</span>
                  <div className="text-sm font-bold font-mono text-cyan-400 mt-0.5">
                    {recommendation.masterSuggestions.targetLufs} LUFS
                  </div>
                </div>
                <div className="bg-neutral-950/60 p-3 rounded-lg border border-neutral-800 text-center">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono">Headroom Seguro</span>
                  <div className="text-sm font-bold font-mono text-emerald-400 mt-0.5">
                    {recommendation.masterSuggestions.headroomDb} dB True Peak
                  </div>
                </div>
                <div className="bg-neutral-950/60 p-3 rounded-lg border border-neutral-800 text-center">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono">Curva de Master</span>
                  <div className="text-[11px] font-semibold text-neutral-300 truncate mt-1">
                    Streaming Standard
                  </div>
                </div>
              </div>

              {/* Track by Track Suggestions */}
              <div>
                <h5 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                  Ajustes Propostos por Canal ({recommendation.trackSuggestions.length})
                </h5>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {recommendation.trackSuggestions.map((sug) => {
                    const isTarget = sug.trackId === targetTrack?.id;
                    return (
                      <div
                        key={sug.trackId}
                        className={`p-3 rounded-lg border flex items-center justify-between gap-4 transition-all ${
                          isTarget
                            ? 'bg-cyan-950/30 border-cyan-500/60 ring-1 ring-cyan-500/50 shadow-sm'
                            : 'bg-neutral-950/50 border-neutral-800'
                        }`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {sug.trackName}
                            </span>
                            {isTarget && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-cyan-600 text-white">
                                Foco do FX
                              </span>
                            )}
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-400">
                              {sug.gainAdjustmentDb > 0 ? `+${sug.gainAdjustmentDb}` : sug.gainAdjustmentDb} dB
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-400 mt-0.5 truncate">
                            {sug.notes}
                          </p>
                        </div>

                      {/* Quick EQ & Comp Badges */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-[10px] font-mono flex items-center gap-1 bg-indigo-950/50 text-indigo-300 border border-indigo-800/50 px-2 py-0.5 rounded">
                          <Activity className="w-3 h-3" />
                          EQ: {sug.eqSettings.lowGain > 0 ? `+${sug.eqSettings.lowGain}` : sug.eqSettings.lowGain}dB L
                        </span>
                        <span className="text-[10px] font-mono flex items-center gap-1 bg-emerald-950/50 text-emerald-300 border border-emerald-800/50 px-2 py-0.5 rounded">
                          <Sliders className="w-3 h-3" />
                          Comp: {sug.compressorSettings.threshold}dB
                        </span>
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
        <div className="px-6 py-3 border-t border-neutral-800 bg-neutral-950 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            Cancelar
          </button>

          {recommendation && (
            <button
              onClick={handleApply}
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 shadow-lg shadow-indigo-600/30 flex items-center gap-1.5 transition-all"
            >
              <Check className="w-4 h-4" />
              Aplicar à Mixagem
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
