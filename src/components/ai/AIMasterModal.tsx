import React, { useState } from 'react';
import { AudioTrack, AIMixRecommendation } from '../../types/daw';
import { requestAIMixAnalysis, ReferenceTrackFeatures } from '../../services/aiService';
import { audioEngine } from '../../services/audioEngine';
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
  Music2,
  Power,
  Gauge,
  ArrowLeftRight,
  ChevronRight,
  Cpu,
} from 'lucide-react';

interface AIMasterModalProps {
  tracks: AudioTrack[];
  bpm: number;
  isOpen: boolean;
  onClose: () => void;
  onApplyRecommendations: (recommendation: AIMixRecommendation) => void;
  targetTrack?: AudioTrack | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function panLabel(pan: number): string {
  if (Math.abs(pan) < 0.01) return 'C';
  return pan < 0 ? `L${Math.round(Math.abs(pan) * 100)}` : `R${Math.round(pan * 100)}`;
}

function dbLabel(val: number): string {
  return val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1);
}

// Plugin badge definitions
type PluginKey = 'autotune' | 'eq' | 'compressor' | 'delay-reverb' | 'distortion' | 'flanger' | 'limiter';

const PLUGIN_BADGE: Record<PluginKey, { label: string; color: string; iconColor: string; bg: string; border: string }> = {
  autotune:     { label: 'AutoTune', color: 'text-pink-300',   iconColor: 'text-pink-400',   bg: 'bg-pink-950/50',   border: 'border-pink-700/50'   },
  eq:           { label: 'EQ',       color: 'text-indigo-300', iconColor: 'text-indigo-400', bg: 'bg-indigo-950/50', border: 'border-indigo-700/50' },
  compressor:   { label: 'Comp',     color: 'text-emerald-300',iconColor: 'text-emerald-400',bg: 'bg-emerald-950/50',border: 'border-emerald-700/50' },
  'delay-reverb': { label: 'Reverb', color: 'text-cyan-300',   iconColor: 'text-cyan-400',   bg: 'bg-cyan-950/50',   border: 'border-cyan-700/50'   },
  distortion:   { label: 'Warmth',   color: 'text-rose-300',   iconColor: 'text-rose-400',   bg: 'bg-rose-950/50',   border: 'border-rose-700/50'   },
  flanger:      { label: 'Flanger',  color: 'text-violet-300', iconColor: 'text-violet-400', bg: 'bg-violet-950/50', border: 'border-violet-700/50' },
  limiter:      { label: 'Limiter',  color: 'text-teal-300',   iconColor: 'text-teal-400',   bg: 'bg-teal-950/50',   border: 'border-teal-700/50'   },
};

function PluginBadge({ type }: { type: PluginKey }) {
  const b = PLUGIN_BADGE[type];
  if (!b) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${b.bg} ${b.color} ${b.border}`}>
      <Power className={`w-2.5 h-2.5 ${b.iconColor}`} />
      {b.label}
    </span>
  );
}

// ── Detail Panel ───────────────────────────────────────────────────────────────
function TrackDetailPanel({ sug, bpm }: { sug: AIMixRecommendation['trackSuggestions'][0]; bpm: number }) {
  const hasAutotune = sug.recommendedPlugins.includes('autotune');
  const hasAutoKey  = hasAutotune && sug.autotuneSettings?.detectedKey;
  const activePlugins = sug.recommendedPlugins.filter((p): p is PluginKey => p in PLUGIN_BADGE);

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto pr-0.5">

      <div className="grid grid-cols-3 gap-2 rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5">
        {[
          { label: 'Tonalidade', value: `${sug.musicalKey || '—'} ${sug.musicalScale || ''}`.trim() },
          { label: 'BPM da faixa', value: String(sug.bpm || 120) },
          { label: 'BPM do projeto', value: String(bpm) },
        ].map(({ label, value }) => (
          <div key={label} className="min-w-0 text-center">
            <span className="block text-[9px] text-zinc-600 font-mono uppercase">{label}</span>
            <span className="block text-xs font-semibold text-cyan-300 truncate">{value}</span>
          </div>
        ))}
      </div>

      {/* Auto-Key Card ── only when vocal with detected key */}
      {hasAutoKey && sug.autotuneSettings && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-pink-950/30 border border-pink-700/40">
          <div className="w-8 h-8 rounded-lg bg-pink-900/60 flex items-center justify-center flex-shrink-0">
            <Music2 className="w-4 h-4 text-pink-300" />
          </div>
          <div className="flex-1 min-w-0">
            <span className="block text-[10px] uppercase tracking-wider text-pink-500 font-mono mb-0.5">
              Tom Detectado Automaticamente
            </span>
            <span className="text-sm font-bold text-pink-200">
              {sug.autotuneSettings.detectedKey}
              {' '}
              <span className="capitalize">{sug.autotuneSettings.detectedScale}</span>
            </span>
          </div>
          <div className="text-right flex-shrink-0">
            <span className="block text-[9px] text-pink-500 font-mono uppercase">AutoTune Pitch</span>
            <span className="text-xs font-mono text-pink-300">
              {sug.autotuneSettings.key} / {sug.autotuneSettings.scale}
            </span>
          </div>
        </div>
      )}

      {/* Gain & Pan row */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5 flex flex-col gap-1">
          <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider flex items-center gap-1">
            <Gauge className="w-3 h-3" /> Ganho
          </span>
          <span className={`text-xl font-bold font-mono ${sug.gainAdjustmentDb >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {dbLabel(sug.gainAdjustmentDb)} <span className="text-xs text-zinc-500">dB</span>
          </span>
        </div>
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5 flex flex-col gap-1">
          <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider flex items-center gap-1">
            <ArrowLeftRight className="w-3 h-3" /> Panorama
          </span>
          <span className="text-xl font-bold font-mono text-cyan-400">
            {panLabel(sug.recommendedPan)}
          </span>
        </div>
      </div>

      {/* EQ quick-view */}
      <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5">
        <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-2 flex items-center gap-1">
          <Activity className="w-3 h-3 text-indigo-400" /> EQ — 3 Bandas
        </span>
        <div className="flex gap-3">
          {[
            { label: 'Low', val: sug.eqSettings.lowGain, freq: sug.eqSettings.lowFreq },
            { label: 'Mid', val: sug.eqSettings.midGain, freq: sug.eqSettings.midFreq },
            { label: 'High', val: sug.eqSettings.highGain, freq: sug.eqSettings.highFreq },
          ].map(({ label, val, freq }) => (
            <div key={label} className="flex-1 text-center">
              <span className="block text-[9px] text-zinc-600 font-mono uppercase">{label}</span>
              <span className={`block text-sm font-bold font-mono ${val >= 0 ? 'text-indigo-300' : 'text-rose-400'}`}>
                {dbLabel(val ?? 0)}
              </span>
              <span className="block text-[9px] text-zinc-600 font-mono">{freq ? `${freq >= 1000 ? `${(freq / 1000).toFixed(1)}k` : freq}Hz` : '—'}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Compressor quick-view */}
      <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5">
        <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-2 flex items-center gap-1">
          <Sliders className="w-3 h-3 text-emerald-400" /> Compressor
        </span>
        <div className="flex gap-3">
          {[
            { label: 'Threshold', val: `${sug.compressorSettings.threshold.toFixed(1)}dB` },
            { label: 'Ratio', val: `${sug.compressorSettings.ratio}:1` },
            { label: 'Release', val: `${(sug.compressorSettings.release * 1000).toFixed(0)}ms` },
          ].map(({ label, val }) => (
            <div key={label} className="flex-1 text-center">
              <span className="block text-[9px] text-zinc-600 font-mono uppercase">{label}</span>
              <span className="block text-sm font-bold font-mono text-emerald-300">{val}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Reverb / Delay */}
      {sug.reverbSettings && (
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5">
          <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-2 flex items-center gap-1">
            <Waves className="w-3 h-3 text-cyan-400" /> Delay · Reverb
          </span>
          <div className="flex gap-3">
            {[
              { label: 'Pré-Delay', val: `${(sug.reverbSettings.delayTime * 1000).toFixed(0)}ms` },
              { label: 'Decay', val: `${sug.reverbSettings.reverbDecay.toFixed(1)}s` },
              { label: 'Mix', val: `${Math.round(sug.reverbSettings.mix * 100)}%` },
            ].map(({ label, val }) => (
              <div key={label} className="flex-1 text-center">
                <span className="block text-[9px] text-zinc-600 font-mono uppercase">{label}</span>
                <span className="block text-sm font-bold font-mono text-cyan-300">{val}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active plugins */}
      <div>
        <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-2">
          Plugins Ativados pela IA
        </span>
        <div className="flex flex-wrap gap-1.5">
          {activePlugins.map((p) => (
            <PluginBadge key={p} type={p} />
          ))}
        </div>
      </div>

      {/* Notes */}
      <div className="rounded-lg bg-zinc-900/60 border border-zinc-800/60 px-3.5 py-3">
        <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-1.5">
          Nota da IA
        </span>
        <p className="text-[11px] text-zinc-300 leading-relaxed italic">
          {sug.notes}
        </p>
      </div>
    </div>
  );
}

// ── Master Bus Detail ──────────────────────────────────────────────────────────
function MasterDetailPanel({ master }: { master: AIMixRecommendation['masterSuggestions'] }) {
  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto pr-0.5">
      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5 text-center">
          <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider">Target</span>
          <span className="block text-xl font-bold font-mono text-cyan-400 mt-0.5">{master.targetLufs}</span>
          <span className="block text-[9px] text-zinc-600 font-mono">LUFS</span>
        </div>
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5 text-center">
          <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider">True Peak</span>
          <span className="block text-xl font-bold font-mono text-emerald-400 mt-0.5">{master.headroomDb}</span>
          <span className="block text-[9px] text-zinc-600 font-mono">dBTP Ceiling</span>
        </div>
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5 text-center">
          <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider">High-Pass</span>
          <span className="block text-xl font-bold font-mono text-teal-400 mt-0.5">30</span>
          <span className="block text-[9px] text-zinc-600 font-mono">Hz — Rumble cut</span>
        </div>
      </div>

      {/* Master chain */}
      <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3.5 py-3">
        <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-2">Cadeia de Mastering</span>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {master.recommendedPlugins.map((p) => (
            <PluginBadge key={p} type={p as PluginKey} />
          ))}
        </div>
        <p className="text-[11px] text-zinc-400 leading-relaxed italic">{master.eqCurve}</p>
      </div>

      {/* Master plugin values */}
      {master.masterPluginSettings?.compressor && (
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5">
          <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-2 flex items-center gap-1">
            <Sliders className="w-3 h-3 text-emerald-400" /> Glue Compressor
          </span>
          <div className="flex gap-3">
            {[
              { label: 'Threshold', val: `${master.masterPluginSettings.compressor.threshold}dB` },
              { label: 'Ratio', val: `${master.masterPluginSettings.compressor.ratio}:1` },
              { label: 'Release', val: `${((master.masterPluginSettings.compressor.release ?? 0.25) * 1000).toFixed(0)}ms` },
            ].map(({ label, val }) => (
              <div key={label} className="flex-1 text-center">
                <span className="block text-[9px] text-zinc-600 font-mono uppercase">{label}</span>
                <span className="block text-sm font-bold font-mono text-emerald-300">{val}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-lg bg-zinc-900/60 border border-zinc-800/60 px-3.5 py-3">
        <p className="text-[11px] text-zinc-300 leading-relaxed italic">
          True Peak Limiter configurado em -0.3 dBTP para conformidade estrita com as plataformas de streaming (Spotify, Apple Music, YouTube). High-pass cirúrgico a 30Hz elimina rumbles sub-sônicos invisíveis que consomem headroom desnecessário.
        </p>
      </div>
    </div>
  );
}

// ── Main Modal ─────────────────────────────────────────────────────────────────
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [applyTimingSync, setApplyTimingSync] = useState<boolean>(true);
  const [referenceTrack, setReferenceTrack] = useState<ReferenceTrackFeatures | null>(null);
  const refInputRef = React.useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const isMasterFocus = targetTrack?.id === 'master-bus';

  const handleSelectReference = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const arrayBuf = await file.arrayBuffer();
      const decoded = await audioEngine.getContext().decodeAudioData(arrayBuf);
      const feats = audioEngine.extractAudioFeatures(decoded);
      setReferenceTrack({ name: file.name, ...feats });
    } catch {
      setError('Não foi possível decodificar a faixa de referência (.wav/.mp3).');
    }
  };

  const handleStartAnalysis = async () => {
    setIsAnalyzing(true);
    setError(null);
    try {
      const result = await requestAIMixAnalysis(tracks, bpm, referenceTrack || undefined);
      setRecommendation(result);
      // Auto-select the targeted track or the first one
      const defaultId = targetTrack
        ? result.trackSuggestions.find((s) => s.trackId === targetTrack.id)?.trackId
        : result.trackSuggestions[0]?.trackId;
      setSelectedId(defaultId ?? result.trackSuggestions[0]?.trackId ?? 'master');
    } catch (err: any) {
      setError(err.message || 'Falha ao processar análise inteligente');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApply = () => {
    if (recommendation) {
      onApplyRecommendations(
        applyTimingSync
          ? recommendation
          : { ...recommendation, timingAdjustments: [] }
      );
      onClose();
    }
  };

  const selectedSug = recommendation?.trackSuggestions.find((s) => s.trackId === selectedId);
  const showMaster  = selectedId === 'master';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-4xl max-h-[85vh] h-full overflow-hidden shadow-2xl shadow-black/60 flex flex-col">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="px-5 py-3.5 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/25 flex-shrink-0">
              <Sparkles className="w-4.5 h-4.5 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                Sonority AI Smart Mix & Master
                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded-full bg-indigo-900/50 text-indigo-300 border border-indigo-700/40">
                  Neural DSP v3.5
                </span>
                {targetTrack && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${
                    isMasterFocus
                      ? 'bg-emerald-900/40 text-emerald-300 border-emerald-700/40'
                      : 'bg-cyan-900/40 text-cyan-300 border-cyan-700/40'
                  }`}>
                    {isMasterFocus ? '🎚 Master Bus' : `Canal: ${targetTrack.name}`}
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {isMasterFocus
                  ? 'Análise espectral global, nivelamento LUFS e cadeia dinâmica de plugins na saída master'
                  : targetTrack
                  ? `Análise harmônica, seleção inteligente de plugins e parâmetros para "${targetTrack.name}"`
                  : 'Análise DSP adaptativa — BPM-sync, Auto-Key, RMS-threshold, Pan Inteligente'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors flex-shrink-0"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* ── Body ────────────────────────────────────────────────────────── */}
        <div className="flex flex-1 min-h-0 overflow-hidden">

          {/* Pre-analysis / Loading / Error (full-width) */}
          {!recommendation && (
            <div className="flex-1 flex flex-col items-center justify-center p-8 gap-5">
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-10 h-10 text-indigo-400 animate-spin" />
                  <div className="text-center space-y-1">
                    <h4 className="text-sm font-semibold text-zinc-200">
                      Renderizando espectro e calibrando plugins com IA...
                    </h4>
                    <p className="text-xs text-zinc-500 font-mono">
                      BPM-sync · Auto-Key detection · RMS-adaptive threshold · Pan inteligente
                    </p>
                  </div>
                </>
              ) : error ? (
                <div className="max-w-md w-full p-4 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300">
                  {error}
                </div>
              ) : (
                <>
                  <div className="w-16 h-16 rounded-full bg-indigo-950/60 border border-indigo-800/40 flex items-center justify-center">
                    <Cpu className="w-7 h-7 text-indigo-400 animate-pulse" />
                  </div>
                  <div className="max-w-md text-center space-y-2">
                    <h4 className="text-base font-semibold text-zinc-100">Otimização Automática de Mix & Master</h4>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      A IA analisa o espectro offline, detecta o tom da música, sincroniza os parâmetros
                      ao BPM e seleciona os melhores plugins para cada canal — <b>AutoTune</b>,{' '}
                      <b>Compressor BPM-sync</b>, <b>EQ cirúrgico</b> e <b>Ambiência sincronizada</b>.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <input
                      ref={refInputRef}
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={handleSelectReference}
                    />
                    <button
                      type="button"
                      onClick={() => refInputRef.current?.click()}
                      className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                      title="Carregar música de referência (.wav/.mp3) para Reference Track Matching"
                    >
                      {referenceTrack ? `Ref: ${referenceTrack.name.slice(0, 20)}` : 'Subir Faixa de Referência'}
                    </button>
                    <button
                      onClick={handleStartAnalysis}
                    className="px-6 py-2.5 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:opacity-95 shadow-lg shadow-indigo-600/25 transition-all cursor-pointer flex items-center gap-2"
                  >
                    <Sparkles className="w-4 h-4" />
                    Analisar e Selecionar Melhores Plugins
                  </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Master-Detail layout (post-analysis) */}
          {recommendation && (
            <>
              {/* ── Left Column: Track List ────────────────────────────── */}
              <div className="w-56 flex-shrink-0 border-r border-zinc-800 flex flex-col bg-zinc-950 overflow-y-auto">
                {/* Overall assessment summary */}
                <div className="px-3 py-2.5 border-b border-zinc-800 flex-shrink-0">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0 mt-0.5" />
                    <p className="text-[10px] text-zinc-400 leading-relaxed line-clamp-3">
                      {recommendation.overallAssessment}
                    </p>
                  </div>
                </div>

                {/* Track list */}
                <div className="flex-1 py-1">
                  {recommendation.trackSuggestions.map((sug) => {
                    const isSelected = sug.trackId === selectedId;
                    const isTarget   = sug.trackId === targetTrack?.id;
                    return (
                      <button
                        key={sug.trackId}
                        onClick={() => setSelectedId(sug.trackId)}
                        className={`w-full text-left px-3 py-2 flex items-center gap-2.5 transition-colors group ${
                          isSelected
                            ? 'bg-zinc-900 text-zinc-100'
                            : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-300'
                        }`}
                      >
                        <div
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{
                            backgroundColor: tracks.find((t) => t.id === sug.trackId)?.color ?? '#6366f1',
                          }}
                        />
                        <span className="text-[11px] font-medium truncate flex-1">{sug.trackName}</span>
                        {isTarget && (
                          <span className="text-[8px] font-bold text-cyan-400 bg-cyan-950/60 px-1 rounded flex-shrink-0">
                            ativo
                          </span>
                        )}
                        <ChevronRight className={`w-3 h-3 flex-shrink-0 transition-opacity ${isSelected ? 'opacity-60' : 'opacity-0 group-hover:opacity-30'}`} />
                      </button>
                    );
                  })}

                  {/* Master Bus entry */}
                  <button
                    onClick={() => setSelectedId('master')}
                    className={`w-full text-left px-3 py-2 flex items-center gap-2.5 transition-colors group border-t border-zinc-800/60 mt-1 ${
                      showMaster
                        ? 'bg-zinc-900 text-zinc-100'
                        : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-300'
                    }`}
                  >
                    <div className="w-2 h-2 rounded-full flex-shrink-0 bg-gradient-to-br from-violet-400 to-cyan-400" />
                    <span className="text-[11px] font-medium truncate flex-1">Master Bus</span>
                    <ChevronRight className={`w-3 h-3 flex-shrink-0 transition-opacity ${showMaster ? 'opacity-60' : 'opacity-0 group-hover:opacity-30'}`} />
                  </button>
                </div>
              </div>

              {/* ── Right Column: Detail Panel ─────────────────────────── */}
              <div className="flex-1 min-w-0 flex flex-col">
                {/* Panel header */}
                <div className="px-5 py-3 border-b border-zinc-800 flex-shrink-0">
                  {showMaster ? (
                    <div>
                      <h4 className="text-sm font-bold text-zinc-100">Master Bus</h4>
                      <p className="text-[10px] text-zinc-500 mt-0.5 font-mono">
                        {recommendation.masterSuggestions.targetLufs} LUFS · True Peak {recommendation.masterSuggestions.headroomDb} dBTP · High-Pass 30Hz
                      </p>
                    </div>
                  ) : selectedSug ? (
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h4 className="text-sm font-bold text-zinc-100">{selectedSug.trackName}</h4>
                        <p className="text-[10px] text-zinc-500 mt-0.5 font-mono">
                          Gain {dbLabel(selectedSug.gainAdjustmentDb)} dB
                          {' · '}
                          Pan {panLabel(selectedSug.recommendedPan)}
                          {' · '}
                          {selectedSug.recommendedPlugins.length} plugins
                          {' · '}
                          {selectedSug.bpm || bpm} BPM
                        </p>
                      </div>
                      {/* Plugin mini-badges in header */}
                      <div className="flex flex-wrap gap-1 justify-end">
                        {(selectedSug.recommendedPlugins.filter((p): p is PluginKey => p in PLUGIN_BADGE)).map((p) => (
                          <PluginBadge key={p} type={p} />
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Panel body */}
                <div className="flex-1 overflow-y-auto p-5">
                  {showMaster ? (
                    <MasterDetailPanel master={recommendation.masterSuggestions} />
                  ) : selectedSug ? (
                    <TrackDetailPanel sug={selectedSug} bpm={bpm} />
                  ) : (
                    <div className="h-full flex items-center justify-center">
                      <p className="text-xs text-zinc-600">Selecione um canal na lista à esquerda</p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* ── Footer ──────────────────────────────────────────────────────── */}
        <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950 flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
            <span>
              {recommendation
                ? `${recommendation.trackSuggestions.length} canais analisados · ${bpm} BPM · Target −14 LUFS`
                : 'Análise DSP adaptativa com detecção automática de tonalidade e BPM-sync'}
            </span>
            {recommendation?.timingAdjustments && recommendation.timingAdjustments.length > 0 && (
              <label className="flex items-center gap-1.5 text-[11px] text-emerald-300 cursor-pointer select-none bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                <input
                  type="checkbox"
                  checked={applyTimingSync}
                  onChange={(e) => setApplyTimingSync(e.target.checked)}
                  className="rounded border-emerald-500/50 bg-zinc-900 text-emerald-500 focus:ring-0"
                />
                <span>
                  Sincronizar tempo de {recommendation.timingAdjustments.length} faixa(s) ao BPM
                </span>
              </label>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            {recommendation && (
              <button
                onClick={handleApply}
                className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:opacity-95 shadow-lg shadow-indigo-600/25 flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Aplicar Plugins & Configurações
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
