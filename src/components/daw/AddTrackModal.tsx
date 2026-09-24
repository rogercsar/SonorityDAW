import React, { useState } from 'react';
import { Mic, Piano, Drum, Activity, X, Plus } from 'lucide-react';
import { AudioTrack } from '../../types/daw';

interface AddTrackModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddTrack: (trackConfig: {
    name: string;
    type: 'audio' | 'midi' | 'drums' | 'bass';
    color: string;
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

export const AddTrackModal: React.FC<AddTrackModalProps> = ({
  isOpen,
  onClose,
  onAddTrack,
}) => {
  const [selectedType, setSelectedType] = useState<'audio' | 'midi' | 'drums' | 'bass'>('audio');
  const [trackName, setTrackName] = useState('Nova Pista de Áudio');
  const [selectedColor, setSelectedColor] = useState('#6366f1');

  if (!isOpen) return null;

  const handleSelectType = (typeObj: typeof TRACK_TYPES[0]) => {
    setSelectedType(typeObj.id);
    setTrackName(typeObj.defaultName);
    setSelectedColor(typeObj.defaultColor);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackName.trim()) return;
    onAddTrack({
      name: trackName.trim(),
      type: selectedType,
      color: selectedColor,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30">
              <Plus className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Criar Nova Faixa na Sessão</h3>
              <p className="text-xs text-neutral-400">Escolha o tipo de canal e instrumentos</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleCreate} className="p-6 space-y-5">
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
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 font-medium"
            />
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
                    selectedColor === c ? 'scale-110 border-white ring-2 ring-indigo-500/50' : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 shadow-lg shadow-indigo-600/30 flex items-center gap-1.5 transition-all"
            >
              <Plus className="w-4 h-4" />
              Adicionar Faixa
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
