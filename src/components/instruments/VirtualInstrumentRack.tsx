import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AudioTrack, InstrumentType } from '../../types/daw';
import {
  virtualInstrumentEngine,
  VI_PRESETS,
  VI_PARAMETER_DEFS,
  VIPreset,
  convertUserInstrumentToPreset,
} from '../../services/virtualInstrumentEngine';
import { Knob } from './Knob';
import { MiniKeyboard } from './MiniKeyboard';
import { DrumPadGrid } from './DrumPadGrid';
import {
  X,
  Volume2,
  Sliders,
  Sparkles,
  Search,
  Grid,
  Piano,
  AlertOctagon,
  RefreshCw,
  Cpu,
  FolderSearch,
} from 'lucide-react';
import { userInstrumentsService } from '../../services/userInstrumentsService';
import { UserInstrumentRecord, isPluginInstrument } from '../../types/companion';
import { CompanionScannerModal } from './CompanionScannerModal';
import { DynamicInstrumentModal } from './DynamicInstrumentModal';
import { useMIDIDevices } from '../../hooks/useMIDI';

interface VirtualInstrumentRackProps {
  track: AudioTrack;
  selectedTrackId?: string | null;
  onClose: () => void;
  onUpdateTrack: (track: AudioTrack) => void;
}

export const VirtualInstrumentRack: React.FC<VirtualInstrumentRackProps> = ({
  track,
  selectedTrackId,
  onClose,
  onUpdateTrack,
}) => {
  const { devices } = useMIDIDevices();
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [userInstruments, setUserInstruments] = useState<UserInstrumentRecord[]>([]);
  const [activeDynamicInstrument, setActiveDynamicInstrument] = useState<UserInstrumentRecord | null>(null);

  // Carrega e escuta instrumentos e VSTs do usuário em tempo real
  useEffect(() => {
    userInstrumentsService.getUserInstruments().then(setUserInstruments);
    const unsub = userInstrumentsService.onInstrumentsChanged((list) => {
      setUserInstruments(list);
    });
    return unsub;
  }, []);

  // Todos os presets disponíveis (nativos Tone.js + plugins e instrumentos escaneados do usuário)
  const allPresets = useMemo(() => {
    const userConverted = userInstruments.filter(isPluginInstrument).map(convertUserInstrumentToPreset);
    return [...VI_PRESETS, ...userConverted];
  }, [userInstruments]);

  // Encontra preset ativo pelo ID ou seleciona o primeiro padrão
  const currentPreset = useMemo(() => {
    return (
      allPresets.find((p) => p.id === track.viPresetId) ||
      allPresets[0] ||
      VI_PRESETS[0]
    );
  }, [allPresets, track.viPresetId]);

  const [presetSelection, setPresetSelection] = useState({
    trackId: track.id,
    presetId: track.viPresetId || currentPreset.id,
  });
  const selectedPresetId = presetSelection.trackId === track.id
    ? presetSelection.presetId
    : track.viPresetId || currentPreset.id;

  const activePreset = useMemo(() => {
    return allPresets.find((p) => p.id === selectedPresetId) || currentPreset;
  }, [allPresets, selectedPresetId, currentPreset]);

  // Registro de VST do usuário caso o preset ativo seja de um arquivo escaneado
  const selectedUserInstrument = useMemo(() => {
    return userInstruments.find((i) => i.id === activePreset.id);
  }, [userInstruments, activePreset.id]);

  const [params, setParams] = useState<Record<string, number | string | boolean>>(
    activePreset.params
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [controllerMode, setControllerMode] = useState<'auto' | 'keys' | 'pads'>('auto');
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());
  const rackMeterCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Monitoramento de VU meter em tempo real a 60fps diretamente na barra superior do Rack
  useEffect(() => {
    let animId: number;
    let decayLevel = 0;

    const tick = () => {
      const canvas = rackMeterCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const peak = virtualInstrumentEngine.getTrackPeak(track.id);
          decayLevel = peak > 0 ? Math.max(peak, decayLevel * 0.85) : decayLevel * 0.85;
          const smoothed = Math.min(1.0, Math.max(0, decayLevel));

          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(9, 9, 11, 0.8)';
          ctx.fillRect(0, 0, w, h);

          if (smoothed > 0.005) {
            const barW = smoothed * w;
            const grad = ctx.createLinearGradient(0, 0, w, 0);
            grad.addColorStop(0, '#10b981');
            grad.addColorStop(0.65, '#10b981');
            grad.addColorStop(0.66, '#f59e0b');
            grad.addColorStop(0.88, '#f59e0b');
            grad.addColorStop(0.89, '#ef4444');
            grad.addColorStop(1.0, '#ef4444');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, barW, h);
          }
        }
      }
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(animId);
    };
  }, [track.id]);

  // Sincroniza params quando muda activePreset
  useEffect(() => {
    setParams(activePreset.params);
  }, [activePreset.id]);

  // Carrega instrumento na engine quando monta ou quando muda preset
  useEffect(() => {
    let isMounted = true;
    virtualInstrumentEngine
      .loadInstrument(track.id, activePreset, params)
      .then(() => {
        if (!isMounted) return;
        // Sincroniza volume e pan do canal com a track
        const db = track.volume === 0 ? -Infinity : 20 * Math.log10(track.volume);
        virtualInstrumentEngine.setChannelVolume(track.id, db);
        virtualInstrumentEngine.setChannelPan(track.id, track.pan);
      });

    return () => {
      isMounted = false;
    };
  }, [track.id, activePreset.id]);

  // Escuta notas MIDI recebidas do controlador físico para iluminar as teclas/pads na tela
  useEffect(() => {
    const unsub = virtualInstrumentEngine.onNoteEvent((tId, note, isNoteOn) => {
      if (tId === track.id) {
        setActiveNotes((prev) => {
          const next = new Set(prev);
          if (isNoteOn) next.add(note);
          else next.delete(note);
          return next;
        });
      }
    });
    return unsub;
  }, [track.id]);

  // Garante que o viPresetId esteja salvo na faixa
  useEffect(() => {
    const resolvedPreset = allPresets.find((preset) => preset.id === selectedPresetId);
    if (resolvedPreset && track.viPresetId !== resolvedPreset.id) {
      onUpdateTrack({
        ...track,
        viPresetId: resolvedPreset.id,
      });
    }
  }, [track.id, track.viPresetId, selectedPresetId, allPresets]);

  // Quando o preset muda, atualiza a track pai com o viPresetId
  const handleSelectPreset = useCallback(
    (preset: VIPreset) => {
      setPresetSelection({ trackId: track.id, presetId: preset.id });
      setParams(preset.params);
      virtualInstrumentEngine.loadInstrument(track.id, preset, preset.params);
      
      const cat = (preset.category || '').toLowerCase();
      const n = (preset.name || '').toLowerCase();
      let resolvedInstrument: InstrumentType = 'synth';
      if (cat.includes('percuss') || cat.includes('bateria') || cat.includes('drum') || n.includes('drum') || n.includes('808')) {
        resolvedInstrument = 'drums';
      } else if (cat.includes('baixo') || cat.includes('bass') || n.includes('bass') || n.includes('baixo')) {
        resolvedInstrument = 'bass';
      } else if (cat.includes('piano') || cat.includes('tecla') || n.includes('piano') || n.includes('rhodes') || n.includes('clav')) {
        resolvedInstrument = 'piano';
      } else if (cat.includes('órg') || cat.includes('org') || n.includes('organ') || n.includes('b3') || n.includes('hammond')) {
        resolvedInstrument = 'organ';
      } else if (cat.includes('corda') || cat.includes('string') || cat.includes('orquest') || n.includes('string') || n.includes('violin') || n.includes('cello')) {
        resolvedInstrument = 'strings';
      } else if (cat.includes('guit') || cat.includes('viol') || cat.includes('pluck') || n.includes('guitar') || n.includes('violao')) {
        resolvedInstrument = 'guitar';
      } else if (cat.includes('pad') || cat.includes('atmos') || n.includes('pad')) {
        resolvedInstrument = 'pad';
      }

      onUpdateTrack({
        ...track,
        viPresetId: preset.id,
        instrument: resolvedInstrument,
      });
    },
    [track, onUpdateTrack]
  );

  // Alteração de parâmetros via Knobs
  const handleParamChange = useCallback(
    (paramId: string, value: number) => {
      setParams((prev) => ({ ...prev, [paramId]: value }));
      virtualInstrumentEngine.setParameter(track.id, paramId, value);
    },
    [track.id]
  );

  // 1. Trava Estrita de Disparo na Trilha Selecionada
  const handleNoteOn = useCallback(
    (midiNote: number, velocity = 100) => {
      const activeTrackId = track.id;
      if (!activeTrackId) return;

      setActiveNotes((prev) => new Set(prev).add(midiNote));
      // Envia a nota UNICAMENTE para a medusa e synth daquela track específica
      virtualInstrumentEngine.triggerMidiNoteOn(activeTrackId, midiNote, velocity);
    },
    [track.id]
  );

  // 2. Validação no Método de Desligamento (Note Off)
  const handleNoteOff = useCallback(
    (midiNote: number) => {
      const activeTrackId = track.id;
      if (!activeTrackId) return;

      setActiveNotes((prev) => {
        const next = new Set(prev);
        next.delete(midiNote);
        return next;
      });
      virtualInstrumentEngine.triggerMidiNoteOff(activeTrackId, midiNote);
    },
    [track.id]
  );

  const handlePanic = useCallback(() => {
    virtualInstrumentEngine.allNotesOff();
    setActiveNotes(new Set());
  }, []);

  const handleResetParams = useCallback(() => {
    setParams(activePreset.params);
    virtualInstrumentEngine.loadInstrument(track.id, activePreset, activePreset.params);
  }, [track.id, activePreset]);

  // Categorias disponíveis (incluindo categorias de instrumentos do usuário)
  const categories = useMemo(() => {
    const set = new Set(VI_PRESETS.map((p) => p.category));
    const list = ['all', ...Array.from(set)];
    const instOnly = userInstruments.filter((i) => isPluginInstrument(i));

    if (instOnly.some((i) => i.category === 'synth' || i.format === 'vst2' || i.format === 'vst3')) {
      if (!list.includes('Sintetizadores')) list.push('Sintetizadores');
    }
    if (instOnly.some((i) => i.format === 'soundfont')) {
      if (!list.includes('SoundFonts')) list.push('SoundFonts');
    }
    if (instOnly.some((i) => i.category === 'drums' || (i.name && i.name.toLowerCase().includes('drum')))) {
      if (!list.includes('Baterias')) list.push('Baterias');
    }
    if (instOnly.length > 0 && !list.includes('Meus VSTs')) {
      list.push('Meus VSTs');
    }
    return list;
  }, [userInstruments]);

  // Presets nativos Tone.js filtrados por busca e categoria
  const filteredPresets = useMemo(() => {
    return VI_PRESETS.filter((p) => {
      if (selectedCategory === 'Meus VSTs' || selectedCategory === 'SoundFonts') return false;
      const matchCat =
        selectedCategory === 'all' ||
        p.category === selectedCategory ||
        (selectedCategory === 'Sintetizadores' && p.category === 'Sintetizador') ||
        (selectedCategory === 'Baterias' && p.category === 'Percussão');
      const matchSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.description.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [selectedCategory, searchQuery]);

  // Instrumentos do usuário separados por categoria
  const filteredUserInstruments = useMemo(() => {
    return userInstruments
      .filter((inst) => isPluginInstrument(inst))
      .filter((inst) => {
        let matchCat = selectedCategory === 'all' || selectedCategory === 'Meus VSTs';
        if (selectedCategory === 'Sintetizadores') {
          matchCat = inst.category === 'synth' || inst.format === 'vst2' || inst.format === 'vst3';
        } else if (selectedCategory === 'SoundFonts') {
          matchCat = inst.format === 'soundfont';
        } else if (selectedCategory === 'Baterias' || selectedCategory === 'Percussão') {
          matchCat = inst.category === 'drums' || (inst.name && inst.name.toLowerCase().includes('drum'));
        } else if (selectedCategory === 'Teclas') {
          matchCat = inst.category === 'instrument';
        }

        const matchSearch =
          inst.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (inst.vendor && inst.vendor.toLowerCase().includes(searchQuery.toLowerCase()));
        return matchCat && matchSearch;
      });
  }, [userInstruments, selectedCategory, searchQuery]);

  // Decisão sobre exibir Pads ou Teclas
  const isDrumPreset =
    activePreset.category === 'Percussão' ||
    activePreset.category === 'Baterias' ||
    activePreset.category === 'drums';

  const showPads =
    controllerMode === 'pads' || (controllerMode === 'auto' && isDrumPreset);

  const parameterDefs = VI_PARAMETER_DEFS[activePreset.type] || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-neutral-925 border border-neutral-750 rounded-2xl shadow-2xl overflow-hidden text-neutral-100">
        {/* ── Top Bar ────────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-800 bg-neutral-950/80">
          <div className="flex items-center gap-3">
            <div
              className="w-3.5 h-3.5 rounded-full shadow-md ring-2 ring-white/10"
              style={{ backgroundColor: track.color }}
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-neutral-400">Pista:</span>
                <span className="text-sm font-bold text-neutral-100">{track.name}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  Virtual Instrument Rack
                </span>
                {/* VU Meter em tempo real do instrumento */}
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-950/80 border border-zinc-800">
                  <span className="text-[8px] font-mono font-bold text-zinc-500">VU</span>
                  <canvas
                    ref={rackMeterCanvasRef}
                    width={48}
                    height={7}
                    className="rounded bg-zinc-900 border border-zinc-850"
                    title="Volume de Saída em Tempo Real"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Seletor de Dispositivo MIDI de Entrada Exclusivo */}
            <div className="flex items-center gap-1.5 bg-zinc-950 px-2.5 py-1.5 rounded-xl border border-zinc-900 text-xs text-zinc-300">
              <Piano className="w-3.5 h-3.5 text-indigo-400" />
              <select
                value={track.midiInputDeviceId || 'all'}
                onChange={(e) => onUpdateTrack({ ...track, midiInputDeviceId: e.target.value })}
                className="bg-transparent text-[11px] font-semibold text-zinc-200 focus:outline-none cursor-pointer"
              >
                <option value="all" className="bg-zinc-950 text-zinc-300">Todos os Dispositivos (Omni)</option>
                {devices.map((dev) => (
                  <option key={dev.id} value={dev.id} className="bg-zinc-950 text-zinc-200">
                    {dev.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Botão Escanear VSTs Locais */}
            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 border border-indigo-500/40 transition-colors cursor-pointer"
              title="Abrir Scanner de VSTs Locais e Companion App"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              <span>Escanear VSTs</span>
            </button>

            {/* Panic button */}
            <button
              type="button"
              onClick={handlePanic}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800/60 transition-colors"
              title="Cortar todas as notas imediatamente"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>Panic</span>
            </button>

            {/* Alternador Teclado / Pads */}
            <div className="flex items-center bg-neutral-900 rounded-lg p-0.5 border border-neutral-800">
              <button
                type="button"
                onClick={() => setControllerMode('keys')}
                className={`p-1.5 rounded-md text-xs transition-colors ${
                  !showPads
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-neutral-400 hover:text-white'
                }`}
                title="Modo Teclado"
              >
                <Piano className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setControllerMode('pads')}
                className={`p-1.5 rounded-md text-xs transition-colors ${
                  showPads
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-neutral-400 hover:text-white'
                }`}
                title="Modo Drum Pads"
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Botão Fechar */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
              title="Fechar Rack"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Main Body (Preset List + Synth Controls) ─────────────────────── */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Coluna Esquerda: Browser de Presets */}
          <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-neutral-800 bg-neutral-950/50 flex flex-col flex-shrink-0">
            {/* Campo de Busca */}
            <div className="p-3 border-b border-neutral-800/80">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input
                  type="text"
                  placeholder="Buscar preset..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-neutral-900/90 border border-neutral-800 rounded-lg text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Categorias */}
              <div className="flex items-center gap-1 mt-2 overflow-x-auto pb-1 no-scrollbar">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap transition-colors ${
                      selectedCategory === cat
                        ? 'bg-indigo-600 text-white'
                        : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                    }`}
                  >
                    {cat === 'all' ? 'Todos' : cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Lista com scroll de Presets */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {/* Presets Nativos Tone.js */}
              {filteredPresets.map((preset) => {
                const isSelected = preset.id === activePreset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`w-full text-left p-2 rounded-xl border transition-all flex items-center gap-2.5 ${
                      isSelected
                        ? 'bg-indigo-600/20 border-indigo-500/60 shadow-sm'
                        : 'bg-neutral-900/40 border-neutral-850 hover:bg-neutral-900 hover:border-neutral-750'
                    }`}
                  >
                    <span className="text-xl flex-shrink-0">{preset.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-bold truncate ${
                            isSelected ? 'text-indigo-300' : 'text-neutral-200'
                          }`}
                        >
                          {preset.name}
                        </span>
                        <span className="text-[9px] font-mono text-neutral-500 uppercase ml-1 flex-shrink-0">
                          {preset.category}
                        </span>
                      </div>
                      <p className="text-[10px] text-neutral-400 truncate leading-tight mt-0.5">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                );
              })}

              {/* VSTs & SoundFonts do Usuário */}
              {filteredUserInstruments.length > 0 && (
                <div className="pt-2">
                  <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider flex items-center gap-1">
                    <Cpu className="w-3 h-3 text-indigo-400" />
                    <span>Plugins & VSTs do Usuário ({filteredUserInstruments.length})</span>
                  </div>
                  {filteredUserInstruments.map((inst) => {
                    const isSelected = inst.id === activePreset.id;
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        onClick={() => {
                          const preset = convertUserInstrumentToPreset(inst);
                          handleSelectPreset(preset);
                        }}
                        className={`w-full text-left p-2 mt-1 rounded-xl border transition-all flex items-center gap-2.5 group cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600/25 border-indigo-500 shadow-sm ring-1 ring-indigo-500/40'
                            : 'border-indigo-500/30 bg-indigo-950/20 hover:bg-indigo-900/30 hover:border-indigo-500/60'
                        }`}
                      >
                        <span className="text-lg flex-shrink-0 p-1 rounded-lg bg-indigo-900/40 text-indigo-300">
                          {inst.format === 'soundfont' ? '🎹' : inst.category === 'drums' ? '🥁' : '⚡'}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-bold truncate ${
                                isSelected ? 'text-indigo-300' : 'text-neutral-100 group-hover:text-indigo-200'
                              }`}
                            >
                              {inst.name}
                            </span>
                            <span className="text-[9px] font-mono text-indigo-300 uppercase px-1 rounded bg-indigo-500/20">
                              {inst.format}
                            </span>
                          </div>
                          <p className="text-[10px] text-neutral-400 truncate leading-tight mt-0.5">
                            {inst.vendor || 'VST Local'} • {inst.parameters?.length || 0} controles
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Coluna Direita: Controles e Matriz de Parâmetros */}
          <div className="flex-1 flex flex-col min-w-0 bg-neutral-900/40 overflow-y-auto">
            {/* Header do Preset Ativo */}
            <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/30">
              <div className="flex items-center gap-3">
                <span className="text-3xl p-2 rounded-xl bg-neutral-900 border border-neutral-800 shadow-inner">
                  {activePreset.icon}
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-neutral-100">
                      {activePreset.name}
                    </h3>
                    <span
                      className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        backgroundColor: `${activePreset.color}25`,
                        color: activePreset.color,
                        border: `1px solid ${activePreset.color}50`,
                      }}
                    >
                      {activePreset.type}
                    </span>
                    {selectedUserInstrument && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                        VST Escaneado
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    {activePreset.description}
                  </p>
                </div>
              </div>

              {/* Botão de resetar parâmetros originais do preset */}
              <button
                type="button"
                onClick={handleResetParams}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white transition-colors"
                title="Restaurar parâmetros de fábrica"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Área de Knobs e Sliders */}
            <div className="flex-1 p-5 overflow-y-auto">
              <div className="flex flex-col gap-6">
                {/* Se for VST escaneado com parâmetros extraídos, exibe controles dinâmicos de DLL */}
                {selectedUserInstrument && selectedUserInstrument.parameters && selectedUserInstrument.parameters.length > 0 && (
                  <div className="bg-neutral-950/80 rounded-xl p-4 border border-indigo-500/40 shadow-lg">
                    <div className="flex items-center justify-between mb-4 pb-2 border-b border-neutral-800">
                      <div className="flex items-center gap-2">
                        <Cpu className="w-4 h-4 text-indigo-400" />
                        <span className="text-xs font-bold text-neutral-200 uppercase tracking-wider">
                          Parâmetros VST / DLL Extraídos ({selectedUserInstrument.parameters.length})
                        </span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                        Host VST Ativo
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-4">
                      {selectedUserInstrument.parameters.slice(0, 18).map((p) => {
                        const paramKey = p.name.toLowerCase().replace(/[^a-z0-9_]/g, '_');
                        const currentVal =
                          typeof params[paramKey] === 'number'
                            ? (params[paramKey] as number)
                            : p.default_value;
                        return (
                          <div key={p.index} className="flex flex-col items-center">
                            <Knob
                              label={p.name}
                              value={currentVal}
                              min={p.min ?? 0}
                              max={p.max ?? 1}
                              step={p.step ?? 0.01}
                              unit={p.label || ''}
                              color="#8b5cf6"
                              onChange={(newVal) => handleParamChange(paramKey, newVal)}
                            />
                            <span className="text-[9px] font-mono text-neutral-400 mt-1 truncate max-w-[85px]">
                              {p.display_text || currentVal.toFixed(2)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Seção Sintetizador Base */}
                {parameterDefs.length > 0 && (
                  <div className="bg-neutral-950/60 rounded-xl p-4 border border-neutral-800/80">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-300 uppercase tracking-wider mb-4 pb-2 border-b border-neutral-850">
                      <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{selectedUserInstrument ? 'Modelagem Sonora & Envoltória' : 'Parâmetros de Síntese & Filtro'}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-start gap-6">
                      {parameterDefs.map((p) => {
                        const val =
                          typeof params[p.id] === 'number'
                            ? (params[p.id] as number)
                            : p.defaultValue;
                        return (
                          <Knob
                            key={p.id}
                            label={p.label}
                            value={val}
                            min={p.min}
                            max={p.max}
                            step={p.step}
                            unit={p.unit}
                            isLogScale={p.isLogScale}
                            color={activePreset.color}
                            onChange={(newVal) => handleParamChange(p.id, newVal)}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Área Inferior: Performance (Keyboard ou Drum Pad) */}
            <div className="p-3 border-t border-neutral-800 bg-neutral-950/70 flex-shrink-0">
              {showPads ? (
                <DrumPadGrid
                  color={activePreset.color}
                  onNoteOn={handleNoteOn}
                  onNoteOff={handleNoteOff}
                  activeNotes={activeNotes}
                />
              ) : (
                <MiniKeyboard
                  color={activePreset.color}
                  onNoteOn={handleNoteOn}
                  onNoteOff={handleNoteOff}
                  activeNotes={activeNotes}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal do Scanner de VSTs / Companion App */}
      {isScannerOpen && (
        <CompanionScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onSelectInstrument={async (inspection) => {
            const list = await userInstrumentsService.getUserInstruments();
            setUserInstruments(list);
            const inspectionName = 'name' in inspection ? inspection.name : (inspection as any).plugin_name;
            const inspectionPath = 'file_path' in inspection ? inspection.file_path : '';
            const found = list.find(
              (it) => (inspectionPath && it.file_path === inspectionPath) || it.name === inspectionName
            );
            if (found) {
              const preset = convertUserInstrumentToPreset(found);
              handleSelectPreset(preset);
            }
          }}
        />
      )}

      {/* Modal Dinâmico para VSTs/SoundFonts do Usuário */}
      {activeDynamicInstrument && (
        <DynamicInstrumentModal
          instrument={activeDynamicInstrument}
          trackId={track.id}
          onClose={() => setActiveDynamicInstrument(null)}
        />
      )}
    </div>
  );
};
