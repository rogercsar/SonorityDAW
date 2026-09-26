import React, { useState, useEffect } from 'react';
import { Mic, Piano, Drum, Activity, X, Plus, FolderPlus, Folder, Layers } from 'lucide-react';

export interface AddTrackModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingGroups?: { id: string; name: string; color: string }[];
  initialGroupId?: string;
  initialMode?: 'track' | 'group';
  selectedTrackIds?: string[];
  selectedTrackNames?: string[];
  onAddTrack: (trackConfig: {
    name: string;
    type: 'audio' | 'midi' | 'drums' | 'bass';
    color: string;
    groupId?: string;
    groupName?: string;
    groupColor?: string;
  }) => void;
  onCreateGroup?: (groupConfig: {
    id?: string;
    name: string;
    color: string;
    targetTrackIds?: string[];
    initialTrack?: {
      name: string;
      type: 'audio' | 'midi' | 'drums' | 'bass';
      color: string;
    };
  }) => void;
}

const TRACK_TYPES = [
  {
    id: 'audio' as const,
    title: 'Faixa de Áudio / Voz',
    desc: 'Gravação por microfone, instrumentos e importação de loops .wav/.mp3',
    icon: Mic,
    defaultColor: '#6366f1',
    defaultName: 'Áudio Vocal',
  },
  {
    id: 'midi' as const,
    title: 'Faixa de Sintetizador MIDI',
    desc: 'Teclado USB/Bluetooth com sintetizador polifônico analógico',
    icon: Piano,
    defaultColor: '#06b6d4',
    defaultName: 'Synth Lead MIDI',
  },
  {
    id: 'drums' as const,
    title: 'Faixa de Bateria & Beats',
    desc: 'Otimizada para transientes rápidos, kick 808 e percussão',
    icon: Drum,
    defaultColor: '#f43f5e',
    defaultName: 'Drums 808 Beat',
  },
  {
    id: 'bass' as const,
    title: 'Faixa de Baixo & Sub',
    desc: 'Graves consistentes e compressão de baixa frequência',
    icon: Activity,
    defaultColor: '#8b5cf6',
    defaultName: 'Bassline Groove',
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
  onAddTrack,
  onCreateGroup,
}) => {
  // Mode: 'track' (Nova Faixa) or 'group' (Novo Grupo)
  const [modalMode, setModalMode] = useState<'track' | 'group'>('track');

  // Track Mode State
  const [selectedType, setSelectedType] = useState<'audio' | 'midi' | 'drums' | 'bass'>('audio');
  const [trackName, setTrackName] = useState('Áudio Vocal');
  const [selectedColor, setSelectedColor] = useState('#6366f1');

  // Group assignment inside Track Mode: 'none' | existingGroupId | 'new'
  const [targetGroupOption, setTargetGroupOption] = useState<string>('none');
  const [inlineNewGroupName, setInlineNewGroupName] = useState('');
  const [inlineNewGroupColor, setInlineNewGroupColor] = useState('#8b5cf6');

  // Dedicated Group Mode State
  const [groupName, setGroupName] = useState('');
  const [groupColor, setGroupColor] = useState('#8b5cf6');
  const [groupAction, setGroupAction] = useState<'selectedTracks' | 'newTrack' | 'emptyGroup'>('newTrack');
  const [initialTrackType, setInitialTrackType] = useState<'audio' | 'midi' | 'drums' | 'bass'>('audio');
  const [initialTrackName, setInitialTrackName] = useState('Faixa 1');

  // Sync state when opened
  useEffect(() => {
    if (isOpen) {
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
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shadow-lg transition-colors ${
                modalMode === 'track'
                  ? 'bg-indigo-600 shadow-indigo-600/30'
                  : 'bg-violet-600 shadow-violet-600/30'
              }`}
            >
              {modalMode === 'track' ? (
                <Plus className="w-4 h-4 text-white" />
              ) : (
                <FolderPlus className="w-4 h-4 text-white" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {modalMode === 'track' ? 'Criar Nova Faixa na Sessão' : 'Criar Novo Grupo de Faixas'}
              </h3>
              <p className="text-xs text-neutral-400">
                {modalMode === 'track'
                  ? 'Escolha o tipo de canal, grupo e instrumentos'
                  : 'Organize suas pistas em pastas com controle coletivo'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs (Nova Faixa vs Novo Grupo) */}
        <div className="px-6 pt-4 pb-1 bg-neutral-900 border-b border-neutral-800/80">
          <div className="grid grid-cols-2 p-1 bg-neutral-950/80 rounded-xl border border-neutral-800">
            <button
              type="button"
              onClick={() => setModalMode('track')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                modalMode === 'track'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Faixa
            </button>
            <button
              type="button"
              onClick={() => setModalMode('group')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                modalMode === 'group'
                  ? 'bg-violet-600 text-white shadow-md shadow-violet-600/25'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Novo Grupo de Faixas
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {modalMode === 'track' ? (
            /* ─── Track Mode Form ─── */
            <>
              {/* Type Selector Grid */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-neutral-300">
                  Tipo de Instrumento / Canal
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {TRACK_TYPES.map((t) => {
                    const IconComponent = t.icon;
                    const isSelected = selectedType === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectType(t)}
                        className={`p-3 rounded-xl border text-left flex flex-col transition-all ${
                          isSelected
                            ? 'bg-neutral-800 border-indigo-500 ring-1 ring-indigo-500/50 shadow-md'
                            : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-neutral-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <IconComponent className="w-4 h-4" style={{ color: t.defaultColor }} />
                          <span className="text-xs font-bold text-neutral-100">{t.title}</span>
                        </div>
                        <span className="text-[10px] text-neutral-400 leading-tight">
                          {t.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Name Field */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-300">
                  Nome da Faixa
                </label>
                <input
                  type="text"
                  value={trackName}
                  onChange={(e) => setTrackName(e.target.value)}
                  required
                  placeholder="Ex: Áudio Vocal, Sintetizador Principal..."
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 font-medium"
                />
              </div>

              {/* Group Assignment Dropdown */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-neutral-300 flex items-center gap-1.5">
                    <Folder className="w-3.5 h-3.5 text-violet-400" />
                    Agrupar em Pasta / Grupo
                  </label>
                  <span className="text-[10px] text-neutral-500 font-medium">Opcional</span>
                </div>

                <select
                  value={targetGroupOption}
                  onChange={(e) => setTargetGroupOption(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 font-medium"
                >
                  <option value="none">Nenhum Grupo (Faixa Avulsa / Raiz)</option>
                  {existingGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      📁 {g.name}
                    </option>
                  ))}
                  <option value="new">➕ Criar Novo Grupo para esta Faixa...</option>
                </select>

                {/* Inline New Group Input when "new" selected */}
                {targetGroupOption === 'new' && (
                  <div className="p-3 mt-2 rounded-xl bg-violet-950/20 border border-violet-800/40 space-y-2.5 animate-in fade-in">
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
                        className="w-full bg-neutral-950 border border-violet-700/60 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500 font-medium"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-violet-300 block mb-1">
                        Cor do Grupo
                      </label>
                      <div className="flex items-center gap-1.5">
                        {GROUP_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setInlineNewGroupColor(c)}
                            className={`w-5 h-5 rounded-full border-2 transition-transform ${
                              inlineNewGroupColor === c
                                ? 'scale-110 border-white ring-2 ring-violet-500/50'
                                : 'border-transparent hover:scale-105'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Color Picker */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-300">
                  Cor do Canal
                </label>
                <div className="flex items-center gap-2">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSelectedColor(c)}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        selectedColor === c
                          ? 'scale-110 border-white ring-2 ring-indigo-500/50'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </>
          ) : (
            /* ─── Dedicated Group Mode Form ─── */
            <>
              {/* Group Info Banner */}
              <div className="p-3 rounded-xl bg-violet-950/30 border border-violet-800/40 flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-violet-600/30 flex items-center justify-center shrink-0 border border-violet-500/30 mt-0.5">
                  <Layers className="w-3.5 h-3.5 text-violet-300" />
                </div>
                <p className="text-[11px] text-neutral-300 leading-relaxed">
                  Grupos funcionam como pastas na timeline. Você pode criar múltiplos grupos, recolher/expandir estilo pasta e controlar Mute/Solo de todas as faixas do grupo de uma só vez.
                </p>
              </div>

              {/* Group Name Field with Quick Presets */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-300">
                  Nome do Grupo / Pasta
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  required
                  placeholder="Ex: Bateria & Percussão, Vozes Principais, Guitarras, Metais..."
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500 font-medium"
                />
                {/* Preset Chips */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {GROUP_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setGroupName(p.replace(/^[^\s]+\s*/, ''))}
                      className="px-2 py-0.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-[10px] text-neutral-300 hover:text-white transition-colors border border-neutral-700/50 cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Group Color Picker */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-300">
                  Cor do Grupo
                </label>
                <div className="flex items-center gap-2">
                  {GROUP_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setGroupColor(c)}
                      className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                        groupColor === c
                          ? 'scale-110 border-white ring-2 ring-violet-500/50'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {/* Group Content Action Selector */}
              <div className="pt-2 border-t border-neutral-800 space-y-2">
                <label className="text-xs font-semibold text-neutral-300">
                  Conteúdo Inicial do Grupo
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {selectedTrackIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setGroupAction('selectedTracks')}
                      className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer ${
                        groupAction === 'selectedTracks'
                          ? 'bg-violet-950/40 border-violet-500 ring-1 ring-violet-500/40'
                          : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700 text-neutral-400'
                      }`}
                    >
                      <Layers className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-neutral-200">
                          Agrupar as {selectedTrackIds.length} faixas selecionadas
                        </div>
                        <div className="text-[10px] text-neutral-400 truncate">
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
                        ? 'bg-violet-950/40 border-violet-500 ring-1 ring-violet-500/40'
                        : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700 text-neutral-400'
                    }`}
                  >
                    <Plus className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-neutral-200">
                        Criar uma nova faixa dentro deste grupo
                      </div>
                      <div className="text-[10px] text-neutral-400">
                        Adiciona uma primeira faixa pronta para gravar ou produzir
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGroupAction('emptyGroup')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer ${
                      groupAction === 'emptyGroup'
                        ? 'bg-violet-950/40 border-violet-500 ring-1 ring-violet-500/40'
                        : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700 text-neutral-400'
                    }`}
                  >
                    <Folder className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-neutral-200">
                        Criar apenas pasta do grupo (vazia)
                      </div>
                      <div className="text-[10px] text-neutral-400">
                        Cria a pasta agora para adicionar faixas depois pelo botão (+)
                      </div>
                    </div>
                  </button>
                </div>

                {groupAction === 'newTrack' && (
                  <div className="p-3 rounded-xl bg-neutral-950/60 border border-neutral-800 space-y-3 mt-2 animate-in fade-in">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-semibold text-neutral-400">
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
                                  ? 'bg-neutral-800 border-violet-500 ring-1 ring-violet-500/40'
                                  : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                              }`}
                            >
                              <IconComp className="w-3.5 h-3.5" style={{ color: t.defaultColor }} />
                              <span className="text-xs font-medium text-neutral-200 truncate">
                                {t.title.replace('Faixa de ', '')}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold text-neutral-400">
                        Nome da Primeira Faixa
                      </label>
                      <input
                        type="text"
                        value={initialTrackName}
                        onChange={(e) => setInitialTrackName(e.target.value)}
                        placeholder="Ex: Bumbo / Kick, Vocal Lead..."
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500 font-medium"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Footer Actions */}
          <div className="pt-3 flex items-center justify-end gap-3 border-t border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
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
                  {targetGroupOption !== 'none' ? 'Adicionar ao Grupo' : 'Adicionar Faixa'}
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
