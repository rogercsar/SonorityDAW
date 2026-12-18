import React, { useState, useEffect } from 'react';
import { Mic, Users, Guitar, Activity, X, Plus, FolderPlus, Folder, Layers, Film, Sparkles, Piano } from 'lucide-react';

export type TrackPresetType = 'audio' | 'backs' | 'guitar' | 'bass' | 'midi' | 'fx-bus';

export interface AddTrackModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingGroups?: { id: string; name: string; color: string }[];
  initialGroupId?: string;
  initialMode?: 'track' | 'group';
  selectedTrackIds?: string[];
  selectedTrackNames?: string[];
  onOpenImportVideo?: () => void;
  onAddTrack: (trackConfig: {
    name: string;
    type: 'audio' | 'backs' | 'guitar' | 'bass' | 'midi' | 'drums' | 'fx-bus';
    color: string;
    groupId?: string;
    groupName?: string;
    groupColor?: string;
    count?: number;
  }) => void;
  onCreateGroup?: (groupConfig: {
    id?: string;
    name: string;
    color: string;
    targetTrackIds?: string[];
    initialTrack?: {
      name: string;
      type: 'audio' | 'backs' | 'guitar' | 'bass' | 'midi' | 'drums' | 'fx-bus';
      color: string;
    };
  }) => void;
}

const TRACK_TYPES = [
  {
    id: 'audio' as const,
    title: 'Faixa de Voz / Áudio',
    desc: 'Captação por microfone e interface com Vocal Mix Strip nativo',
    icon: Mic,
    defaultColor: '#6366f1',
    defaultName: 'Voz Principal',
  },
  {
    id: 'backs' as const,
    title: 'Backing Vocals (Harmony AI)',
    desc: 'Criação nativa de até 4 vozes de backing em tempo real por escala ou MIDI',
    icon: Users,
    defaultColor: '#ec4899',
    defaultName: 'Backing Vocals AI',
  },
  {
    id: 'guitar' as const,
    title: 'Instrumento / Violão / Guitarra',
    desc: 'Entrada de linha ou microfone da interface com EQ e compressão musical',
    icon: Guitar,
    defaultColor: '#06b6d4',
    defaultName: 'Guitarra / Violão',
  },
  {
    id: 'bass' as const,
    title: 'Baixo / Linha / Bateria',
    desc: 'Graves consistentes e transientes definidos para captação via interface',
    icon: Activity,
    defaultColor: '#8b5cf6',
    defaultName: 'Baixo / Percussão',
  },
  {
    id: 'fx-bus' as const,
    title: 'Canal de Efeitos (FX Bus / Aux)',
    desc: 'Canal dedicado para Reverb, Delay e efeitos compartilhados por vários canais',
    icon: Sparkles,
    defaultColor: '#10b981',
    defaultName: 'FX Bus (Reverb / Delay)',
  },
  {
    id: 'midi' as const,
    title: 'Instrumento Virtual (VSTi / SF2)',
    desc: 'Sintetizador ou sampler (VST3 .vst3 / VST2 .dll / SoundFont .sf2) controlado por MIDI',
    icon: Piano,
    defaultColor: '#818cf8',
    defaultName: 'Instrumento Virtual',
  },
];

const COLORS = [
  '#6366f1', // Indigo
  '#10b981', // Emerald
  '#06b6d4', // Cyan
  '#f43f5e', // Rose
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#3b82f6', // Blue
];

const GROUP_COLORS = [
  '#8b5cf6', // Violet
  '#6366f1', // Indigo
  '#06b6d4', // Cyan
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#f43f5e', // Rose
  '#ec4899', // Pink
  '#3b82f6', // Blue
];

export const GROUP_PRESETS = [
  '🥁 Bateria',
  '🎤 Vozes',
  '🎸 Guitarras',
  '🎹 Teclados',
  '🔊 Baixo',
  '🎛 Efeitos FX',
  '🎺 Metais',
  '🎻 Cordas',
];

export const AddTrackModal: React.FC<AddTrackModalProps> = ({
  isOpen,
  onClose,
  existingGroups = [],
  initialGroupId,
  initialMode,
  selectedTrackIds = [],
  selectedTrackNames = [],
  onOpenImportVideo,
  onAddTrack,
  onCreateGroup,
}) => {
  // Mode: 'track' (Nova Faixa) or 'group' (Novo Grupo)
  const [modalMode, setModalMode] = useState<'track' | 'group'>('track');

  // Track Mode State
  const [selectedType, setSelectedType] = useState<TrackPresetType>('audio');
  const [trackName, setTrackName] = useState('Voz Principal');
  const [selectedColor, setSelectedColor] = useState('#6366f1');
  const [trackCount, setTrackCount] = useState<number>(1);

  // Group assignment inside Track Mode: 'none' | existingGroupId | 'new'
  const [targetGroupOption, setTargetGroupOption] = useState<string>('none');
  const [inlineNewGroupName, setInlineNewGroupName] = useState('');
  const [inlineNewGroupColor, setInlineNewGroupColor] = useState('#8b5cf6');

  // Dedicated Group Mode State
  const [groupName, setGroupName] = useState('');
  const [groupColor, setGroupColor] = useState('#8b5cf6');
  const [groupAction, setGroupAction] = useState<'selectedTracks' | 'newTrack' | 'emptyGroup'>('newTrack');
  const [initialTrackType, setInitialTrackType] = useState<TrackPresetType>('audio');
  const [initialTrackName, setInitialTrackName] = useState('Faixa 1');

  // Sync state when opened
  useEffect(() => {
    if (isOpen) {
      setTrackCount(1);
      if (initialMode === 'group') {
        setModalMode('group');
        setGroupName('');
        setGroupAction(selectedTrackIds.length > 0 ? 'selectedTracks' : 'newTrack');
      } else {
        setModalMode('track');
        if (initialGroupId && existingGroups.some((g) => g.id === initialGroupId)) {
          setTargetGroupOption(initialGroupId);
        } else {
          setTargetGroupOption('none');
        }
      }
    }
  }, [isOpen, initialGroupId, initialMode, existingGroups, selectedTrackIds.length]);

  if (!isOpen) return null;

  const handleSelectType = (typeObj: typeof TRACK_TYPES[0]) => {
    setSelectedType(typeObj.id);
    setTrackName(typeObj.defaultName);
    setSelectedColor(typeObj.defaultColor);
  };

  const handleSelectInitialTrackType = (typeObj: typeof TRACK_TYPES[0]) => {
    setInitialTrackType(typeObj.id);
    setInitialTrackName(`${typeObj.title.replace('Faixa de ', '')} 1`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (modalMode === 'track') {
      if (!trackName.trim()) return;

      let assignedGroupId: string | undefined;
      let assignedGroupName: string | undefined;
      let assignedGroupColor: string | undefined;

      if (targetGroupOption === 'new') {
        const trimmedNewName = inlineNewGroupName.trim() || 'Novo Grupo';
        assignedGroupId = `group-${Date.now()}`;
        assignedGroupName = trimmedNewName;
        assignedGroupColor = inlineNewGroupColor;
      } else if (targetGroupOption !== 'none') {
        const found = existingGroups.find((g) => g.id === targetGroupOption);
        if (found) {
          assignedGroupId = found.id;
          assignedGroupName = found.name;
          assignedGroupColor = found.color;
        }
      }

      onAddTrack({
        name: trackName.trim(),
        type: selectedType,
        color: selectedColor,
        groupId: assignedGroupId,
        groupName: assignedGroupName,
        groupColor: assignedGroupColor,
        count: trackCount,
      });
      onClose();
    } else {
      // Group Mode
      const finalGroupName = groupName.trim() || 'Novo Grupo';
      const newGroupId = `group-${Date.now()}`;

      if (groupAction === 'selectedTracks' && selectedTrackIds.length > 0) {
        if (onCreateGroup) {
          onCreateGroup({
            id: newGroupId,
            name: finalGroupName,
            color: groupColor,
            targetTrackIds: selectedTrackIds,
          });
        }
      } else if (groupAction === 'newTrack') {
        // Creates the group and adds the first track directly inside it
        onAddTrack({
          name: initialTrackName.trim() || `Pista 1 (${finalGroupName})`,
          type: initialTrackType,
          color: groupColor,
          groupId: newGroupId,
          groupName: finalGroupName,
          groupColor,
        });
        if (onCreateGroup) {
          onCreateGroup({
            id: newGroupId,
            name: finalGroupName,
            color: groupColor,
          });
        }
      } else {
        // Empty Group
        if (onCreateGroup) {
          onCreateGroup({
            id: newGroupId,
            name: finalGroupName,
            color: groupColor,
          });
        }
      }
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
      <div className="bg-zinc-950 border border-zinc-800/90 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl shadow-black/80 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-zinc-950/40 border-b border-zinc-900/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                modalMode === 'track'
                  ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/30'
                  : 'bg-violet-600/20 text-violet-400 border border-violet-500/30'
              }`}
            >
              {modalMode === 'track' ? (
                <Plus className="w-4 h-4" />
              ) : (
                <FolderPlus className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                {modalMode === 'track' ? 'Criar Nova Faixa na Sessão' : 'Criar Novo Grupo de Faixas'}
              </h3>
              <p className="text-xs text-zinc-400">
                {modalMode === 'track'
                  ? 'Escolha o tipo de canal, grupo e instrumentos'
                  : 'Organize suas pistas em pastas com controle coletivo'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs (Nova Faixa vs Novo Grupo) */}
        <div className="px-6 pt-2 pb-0 bg-zinc-950 border-b border-zinc-900">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setModalMode('track')}
              className={`pb-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
                modalMode === 'track'
                  ? 'border-indigo-500 text-zinc-100'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Faixa
            </button>
            <button
              type="button"
              onClick={() => setModalMode('group')}
              className={`pb-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
                modalMode === 'group'
                  ? 'border-violet-500 text-zinc-100'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Novo Grupo de Faixas
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {modalMode === 'track' ? (
            /* ─── Track Mode Form ─── */
            <>
              {/* Type Selector Grid (6 cards = 3 balanced rows in 2 cols) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Tipo de Instrumento / Canal
                  </label>
                  <span className="text-[10px] text-zinc-500">Selecione o perfil de entrada</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {TRACK_TYPES.map((t) => {
                    const IconComponent = t.icon;
                    const isSelected = selectedType === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectType(t)}
                        className={`bg-zinc-900/30 border rounded-xl p-2.5 flex items-start gap-2.5 transition-all text-left cursor-pointer ${
                          isSelected
                            ? 'shadow-sm'
                            : 'border-zinc-800/80 hover:border-zinc-700 text-zinc-400 hover:text-zinc-200'
                        }`}
                        style={{
                          borderColor: isSelected ? t.defaultColor : undefined,
                          backgroundColor: isSelected ? `${t.defaultColor}12` : undefined,
                        }}
                      >
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                          style={{ backgroundColor: `${t.defaultColor}20` }}
                        >
                          <IconComponent className="w-4 h-4" style={{ color: t.defaultColor }} />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-bold text-zinc-100 leading-snug">{t.title}</span>
                          <span className="text-[10px] text-zinc-400 leading-tight mt-0.5 line-clamp-2">
                            {t.desc}
                          </span>
                        </div>
                      </button>
                    );
                  })}

                  {/* Quick Action: Video Sync Track (completes 6th grid cell symmetrically) */}
                  {onOpenImportVideo && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenImportVideo();
                      }}
                      className="bg-red-950/20 hover:bg-red-950/40 border border-red-500/30 hover:border-red-500/60 rounded-xl p-2.5 flex items-start gap-2.5 text-left transition-all cursor-pointer group shadow-xs"
                    >
                      <div className="w-7 h-7 rounded-lg bg-red-500/20 flex items-center justify-center shrink-0 mt-0.5 text-red-400 group-hover:bg-red-500 group-hover:text-white transition-colors">
                        <Film className="w-4 h-4" />
                      </div>
                      <div className="flex flex-col min-w-0 flex-1">
                        <div className="text-xs font-bold text-zinc-100 group-hover:text-white flex items-center gap-1.5 leading-snug">
                          <span className="truncate">Vídeo Sincronizado</span>
                          <span className="text-[9px] uppercase font-mono px-1 rounded bg-red-900/80 text-red-300 border border-red-700/50 shrink-0">Novo</span>
                        </div>
                        <span className="text-[10px] text-zinc-400 group-hover:text-zinc-300 leading-tight mt-0.5 line-clamp-2">
                          Vincule .mp4 local ou YouTube com Master Clock
                        </span>
                      </div>
                    </button>
                  )}
                </div>
              </div>

              {/* Organized 2-Column Track Configuration Card */}
              <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/25 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Left: Name & Group */}
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-zinc-300 block">
                      Nome da Faixa
                    </label>
                    <input
                      type="text"
                      value={trackName}
                      onChange={(e) => setTrackName(e.target.value)}
                      required
                      placeholder="Ex: Áudio Vocal, Sintetizador Principal..."
                      className="w-full h-8 bg-zinc-950/70 border border-zinc-800 text-xs text-zinc-200 rounded-lg px-2.5 focus:outline-none focus:border-indigo-500 font-medium"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                        <Folder className="w-3.5 h-3.5 text-violet-400" />
                        Agrupar em Pasta
                      </label>
                      <span className="text-[10px] text-zinc-500">Opcional</span>
                    </div>

                    <select
                      value={targetGroupOption}
                      onChange={(e) => setTargetGroupOption(e.target.value)}
                      className="w-full h-8 bg-zinc-950/70 border border-zinc-800 text-xs text-zinc-200 rounded-lg px-2 focus:outline-none focus:border-indigo-500 font-medium cursor-pointer"
                    >
                      <option value="none" className="bg-zinc-950">Nenhum Grupo (Raiz)</option>
                      {existingGroups.map((g) => (
                        <option key={g.id} value={g.id} className="bg-zinc-950">
                          📁 {g.name}
                        </option>
                      ))}
                      <option value="new" className="bg-zinc-950">➕ Criar Novo Grupo...</option>
                    </select>
                  </div>
                </div>

                {/* Right: Quantity & Color */}
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-indigo-400" />
                        Quantidade
                      </label>
                      <span className="text-[10px] text-zinc-400 font-mono">
                        {trackCount === 1 ? '1 faixa' : `${trackCount} faixas`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <div className="flex items-center bg-zinc-950/70 border border-zinc-800 rounded-lg overflow-hidden h-8">
                        <button
                          type="button"
                          onClick={() => setTrackCount((prev) => Math.max(1, prev - 1))}
                          className="w-7 h-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors text-sm font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={32}
                          value={trackCount}
                          onChange={(e) => setTrackCount(Math.max(1, Math.min(32, parseInt(e.target.value) || 1)))}
                          className="w-9 h-full text-center text-xs font-bold text-zinc-100 bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setTrackCount((prev) => Math.min(32, prev + 1))}
                          className="w-7 h-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors text-sm font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 4, 8, 16].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setTrackCount(cnt)}
                            className={`px-1.5 h-8 text-[11px] font-mono rounded-md border transition-all cursor-pointer ${
                              trackCount === cnt
                                ? 'bg-indigo-600 border-indigo-500 text-white font-bold shadow-xs'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {cnt}x
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-zinc-300 block">
                      Cor do Canal
                    </label>
                    <div className="flex items-center gap-2 h-8">
                      {COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setSelectedColor(c)}
                          className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                            selectedColor === c
                              ? 'scale-110 ring-2 ring-indigo-500 ring-offset-2 ring-offset-zinc-950'
                              : 'hover:scale-110 opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Inline New Group Input spans full width when "new" selected */}
                {targetGroupOption === 'new' && (
                  <div className="sm:col-span-2 p-3 rounded-xl bg-violet-950/20 border border-violet-800/40 grid grid-cols-1 sm:grid-cols-2 gap-3 animate-in fade-in">
                    <div>
                      <label className="text-[10px] font-semibold text-violet-300 block mb-1">
                        Nome do Novo Grupo
                      </label>
                      <input
                        type="text"
                        value={inlineNewGroupName}
                        onChange={(e) => setInlineNewGroupName(e.target.value)}
                        placeholder="Ex: Vozes, Bateria, Metais, Guitarras..."
                        required={targetGroupOption === 'new'}
                        className="w-full h-8 bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-200 rounded-lg px-2.5 focus:outline-none focus:border-violet-500 font-medium"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-violet-300 block mb-1">
                        Cor do Grupo
                      </label>
                      <div className="flex items-center gap-1.5 h-8">
                        {GROUP_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setInlineNewGroupColor(c)}
                            className={`w-4 h-4 rounded-full transition-transform cursor-pointer ${
                              inlineNewGroupColor === c
                                ? 'scale-110 ring-2 ring-indigo-500 ring-offset-2 ring-offset-zinc-950'
                                : 'hover:scale-110 opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* ─── Dedicated Group Mode Form ─── */
            <>
              {/* Group Info Banner */}
              <div className="p-3 rounded-xl bg-violet-950/20 border border-violet-800/40 flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-violet-600/20 flex items-center justify-center shrink-0 border border-violet-500/30 mt-0.5">
                  <Layers className="w-3.5 h-3.5 text-violet-400" />
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  Grupos funcionam como pastas na timeline. Você pode criar múltiplos grupos, recolher/expandir estilo pasta e controlar Mute/Solo de todas as faixas do grupo de uma só vez.
                </p>
              </div>

              {/* Group Name Field with Quick Presets */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">
                  Nome do Grupo / Pasta
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  required
                  placeholder="Ex: Bateria & Percussão, Vozes Principais, Guitarras, Metais..."
                  className="w-full bg-zinc-900/40 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2 focus:outline-none focus:border-violet-500 font-medium"
                />
                {/* Preset Chips */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {GROUP_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setGroupName(p.replace(/^[^\s]+\s*/, ''))}
                      className="px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-[10px] text-zinc-400 hover:text-zinc-200 transition-colors border border-zinc-800 cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Group Color Picker */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">
                  Cor do Grupo
                </label>
                <div className="flex items-center gap-2">
                  {GROUP_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setGroupColor(c)}
                      className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                        groupColor === c
                          ? 'scale-110 ring-2 ring-indigo-500 ring-offset-2 ring-offset-zinc-950'
                          : 'hover:scale-110 opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {/* Group Content Action Selector */}
              <div className="pt-2 border-t border-zinc-900 space-y-2">
                <label className="text-xs font-semibold text-zinc-300">
                  Conteúdo Inicial do Grupo
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {selectedTrackIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setGroupAction('selectedTracks')}
                      className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer ${
                        groupAction === 'selectedTracks'
                          ? 'bg-violet-950/30 border-violet-500/60 ring-1 ring-violet-500/30'
                          : 'bg-zinc-900/20 border-zinc-900 hover:border-zinc-800 text-zinc-400'
                      }`}
                    >
                      <Layers className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-zinc-200">
                          Agrupar as {selectedTrackIds.length} faixas selecionadas
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {selectedTrackNames.length > 0 ? selectedTrackNames.join(', ') : `${selectedTrackIds.length} faixas selecionadas`}
                        </div>
                      </div>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setGroupAction('newTrack')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer ${
                      groupAction === 'newTrack'
                        ? 'bg-violet-950/30 border-violet-500/60 ring-1 ring-violet-500/30'
                        : 'bg-zinc-900/20 border-zinc-900 hover:border-zinc-800 text-zinc-400'
                    }`}
                  >
                    <Plus className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-zinc-200">
                        Criar uma nova faixa dentro deste grupo
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Adiciona uma primeira faixa pronta para gravar ou produzir
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGroupAction('emptyGroup')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer ${
                      groupAction === 'emptyGroup'
                        ? 'bg-violet-950/30 border-violet-500/60 ring-1 ring-violet-500/30'
                        : 'bg-zinc-900/20 border-zinc-900 hover:border-zinc-800 text-zinc-400'
                    }`}
                  >
                    <Folder className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-zinc-200">
                        Criar apenas pasta do grupo (vazia)
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Cria a pasta agora para adicionar faixas depois pelo botão (+)
                      </div>
                    </div>
                  </button>
                </div>

                {groupAction === 'newTrack' && (
                  <div className="p-3 rounded-xl bg-zinc-900/30 border border-zinc-900 space-y-3 mt-2 animate-in fade-in">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-semibold text-zinc-400">
                        Tipo da Primeira Faixa
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {TRACK_TYPES.map((t) => {
                          const IconComp = t.icon;
                          const isSel = initialTrackType === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => handleSelectInitialTrackType(t)}
                              className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-all cursor-pointer ${
                                isSel
                                  ? 'bg-zinc-900 border-violet-500/60 ring-1 ring-violet-500/30'
                                  : 'bg-zinc-900/40 border-zinc-850 text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              <IconComp className="w-3.5 h-3.5" style={{ color: t.defaultColor }} />
                              <span className="text-xs font-medium text-zinc-200 truncate">
                                {t.title.replace('Faixa de ', '')}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold text-zinc-400">
                        Nome da Primeira Faixa
                      </label>
                      <input
                        type="text"
                        value={initialTrackName}
                        onChange={(e) => setInitialTrackName(e.target.value)}
                        placeholder="Ex: Bumbo / Kick, Vocal Lead..."
                        className="w-full bg-zinc-900/40 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2 focus:outline-none focus:border-violet-500 font-medium"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          </div>
          {/* Fixed Footer Actions */}
          <div className="px-5 py-3.5 flex items-center justify-end gap-3 border-t border-zinc-900 bg-zinc-950/90 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`px-5 py-2 rounded-xl text-xs font-bold text-white shadow-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                modalMode === 'track'
                  ? 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/30'
                  : 'bg-violet-600 hover:bg-violet-500 shadow-violet-600/30'
              }`}
            >
              {modalMode === 'track' ? (
                <>
                  <Plus className="w-4 h-4" />
                  {trackCount > 1
                    ? `Adicionar ${trackCount} Faixas`
                    : targetGroupOption !== 'none'
                    ? 'Adicionar ao Grupo'
                    : 'Adicionar Faixa'}
                </>
              ) : (
                <>
                  <FolderPlus className="w-4 h-4" />
                  {groupAction === 'selectedTracks'
                    ? `Agrupar ${selectedTrackIds.length} Faixas`
                    : groupAction === 'newTrack'
                    ? 'Criar Grupo e Faixa'
                    : 'Criar Grupo Vazio'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
