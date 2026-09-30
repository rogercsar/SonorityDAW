import React, { useState, useMemo } from 'react';
import { X, Check, Palette, Search, Sparkles, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { AudioTrack } from '../../types/daw';
import { useEscapeKey } from '../../hooks/useEscapeKey';

interface TrackAppearanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  track: AudioTrack;
  onSave: (color: string, icon?: string) => void;
}

// 32 Curated DAW Colors
const COLOR_PRESETS = [
  // Vibrant Essentials
  { name: 'Índigo Elétrico', hex: '#6366f1' },
  { name: 'Ciano Neon', hex: '#06b6d4' },
  { name: 'Esmeralda', hex: '#10b981' },
  { name: 'Rosa Magenta', hex: '#ec4899' },
  { name: 'Vermelho Fogo', hex: '#ef4444' },
  { name: 'Âmbar Dourado', hex: '#f59e0b' },
  { name: 'Púrpura Profundo', hex: '#8b5cf6' },
  { name: 'Azul Real', hex: '#3b82f6' },

  // Studio Warm
  { name: 'Laranja Solar', hex: '#f97316' },
  { name: 'Coral Suave', hex: '#fb7185' },
  { name: 'Vinho Bordô', hex: '#9f1239' },
  { name: 'Tijolo Rústico', hex: '#c2410c' },
  { name: 'Bronze Vintage', hex: '#b45309' },
  { name: 'Mostarda', hex: '#d97706' },
  { name: 'Pêssego', hex: '#fdba74' },
  { name: 'Rosa Pastel', hex: '#f472b6' },

  // Studio Cool & Nature
  { name: 'Verde Menta', hex: '#34d399' },
  { name: 'Turquesa Mar', hex: '#14b8a6' },
  { name: 'Céu Aberto', hex: '#38bdf8' },
  { name: 'Azul Noite', hex: '#1d4ed8' },
  { name: 'Verde Floresta', hex: '#15803d' },
  { name: 'Oliva Militar', hex: '#65a30d' },
  { name: 'Violeta Elétrico', hex: '#7c3aed' },
  { name: 'Ametista', hex: '#a855f7' },

  // Monochromes & Modern Slate
  { name: 'Grafite Escuro', hex: '#374151' },
  { name: 'Chumbo Frio', hex: '#475569' },
  { name: 'Aço Cirúrgico', hex: '#64748b' },
  { name: 'Cinza Platina', hex: '#94a3b8' },
  { name: 'Neve Gelo', hex: '#cbd5e1' },
  { name: 'Carvão Intenso', hex: '#18181b' },
  { name: 'Azul Cobalto', hex: '#1e3a8a' },
  { name: 'Carmesim', hex: '#881337' },
];

interface IconItem {
  id: string;
  name: string;
  category: 'strings' | 'drums' | 'vocal' | 'keys' | 'studio';
}

const ALL_ICONS: IconItem[] = [
  // Cordas & Guitarras
  { id: 'ac_guitar.png', name: 'Violão Acústico', category: 'strings' },
  { id: 'ac_guitar_full.png', name: 'Violão Corpo Inteiro', category: 'strings' },
  { id: 'guitar.png', name: 'Guitarra Elétrica', category: 'strings' },
  { id: 'guitar2.png', name: 'Guitarra Solo', category: 'strings' },
  { id: 'guitar3.png', name: 'Guitarra Rock', category: 'strings' },
  { id: 'guitar4.png', name: 'Guitarra Strat', category: 'strings' },
  { id: 'guitar5.png', name: 'Guitarra Vintage', category: 'strings' },
  { id: 'guitar_full.png', name: 'Guitarra Corpo', category: 'strings' },
  { id: 'bass.png', name: 'Baixo Elétrico', category: 'strings' },
  { id: 'bass2.png', name: 'Baixo 4 Cordas', category: 'strings' },
  { id: 'bass3.png', name: 'Baixo 5 Cordas', category: 'strings' },
  { id: 'bass4.png', name: 'Baixo Slap', category: 'strings' },
  { id: 'bass_full.png', name: 'Baixo Corpo', category: 'strings' },
  { id: 'double_bass.png', name: 'Contrabaixo Acústico', category: 'strings' },
  { id: 'cello.png', name: 'Violoncelo', category: 'strings' },
  { id: 'violin.png', name: 'Violino', category: 'strings' },
  { id: 'banjo.png', name: 'Banjo', category: 'strings' },
  { id: 'balalaika.png', name: 'Balalaika', category: 'strings' },
  { id: 'harp.png', name: 'Harpa', category: 'strings' },
  { id: 'amp.png', name: 'Amplificador Head', category: 'strings' },
  { id: 'amp_combo.png', name: 'Amplificador Combo', category: 'strings' },
  { id: 'pedal.png', name: 'Pedal de Efeito', category: 'strings' },

  // Bateria & Percussão
  { id: 'drums.png', name: 'Bateria Completa', category: 'drums' },
  { id: 'drumbox.png', name: 'Drum Machine / MPC', category: 'drums' },
  { id: 'beats.png', name: 'Beats & Percussão', category: 'drums' },
  { id: 'kick.png', name: 'Bumbo (Kick)', category: 'drums' },
  { id: 'snare_top.png', name: 'Caixa Superior (Snare)', category: 'drums' },
  { id: 'snare_bottom.png', name: 'Caixa Inferior', category: 'drums' },
  { id: 'hihat.png', name: 'Chimbal (Hi-Hat)', category: 'drums' },
  { id: 'tom.png', name: 'Tom Bateria', category: 'drums' },
  { id: 'overheads.png', name: 'Pratos Overheads', category: 'drums' },
  { id: 'cymbal_large.png', name: 'Prato Ride / Crash', category: 'drums' },
  { id: 'cymbal_small.png', name: 'Prato Splash', category: 'drums' },
  { id: 'ride_bell.png', name: 'Cúpula do Ride', category: 'drums' },
  { id: 'ride_rim.png', name: 'Aro do Ride', category: 'drums' },
  { id: 'bongos.png', name: 'Bongôs', category: 'drums' },
  { id: 'congas.png', name: 'Congas', category: 'drums' },
  { id: 'cowbell.png', name: 'Cowbell', category: 'drums' },
  { id: 'cowbell_more.png', name: 'Cowbells Duplos', category: 'drums' },
  { id: 'cabasa.png', name: 'Cabasa', category: 'drums' },
  { id: 'maracas.png', name: 'Maracas', category: 'drums' },
  { id: 'tamborine.png', name: 'Pandeiro / Pandeirola', category: 'drums' },
  { id: 'xylophone.png', name: 'Xilofone', category: 'drums' },

  // Vozes & Microfones
  { id: 'mic.png', name: 'Microfone Vocal', category: 'vocal' },
  { id: 'mic_condenser_1.png', name: 'Microfone Condensador 1', category: 'vocal' },
  { id: 'mic_condenser_2.png', name: 'Microfone Condensador 2', category: 'vocal' },
  { id: 'mic_dynamic_1.png', name: 'Microfone Dinâmico 1', category: 'vocal' },
  { id: 'mic_dynamic_2.png', name: 'Microfone Dinâmico 2', category: 'vocal' },
  { id: 'mic_shotgun.png', name: 'Microfone Shotgun', category: 'vocal' },
  { id: 'female.png', name: 'Vocal Feminino', category: 'vocal' },
  { id: 'female_head.png', name: 'Voz Feminina', category: 'vocal' },
  { id: 'male.png', name: 'Vocal Masculino', category: 'vocal' },
  { id: 'male_head.png', name: 'Voz Masculina', category: 'vocal' },
  { id: 'speech.png', name: 'Locução / Podcast', category: 'vocal' },
  { id: 'yeah_you_guys_are_great.png', name: 'Coral / Público', category: 'vocal' },

  // Teclas & Sintetizadores
  { id: 'piano.png', name: 'Piano de Cauda', category: 'keys' },
  { id: 'organ.png', name: 'Órgão Elétrico', category: 'keys' },
  { id: 'synth.png', name: 'Sintetizador Analógico', category: 'keys' },
  { id: 'synth2.png', name: 'Teclado Synth', category: 'keys' },
  { id: 'synthbass.png', name: 'Baixo Sintetizado', category: 'keys' },
  { id: 'pads.png', name: 'Atmospheric Pads', category: 'keys' },

  // Estúdio & Outros
  { id: 'mixer.png', name: 'Mesa de Som (Mixer)', category: 'studio' },
  { id: 'deck.png', name: 'Tape Deck / Cassete', category: 'studio' },
  { id: 'tape.png', name: 'Fita Magnética', category: 'studio' },
  { id: 'phones.png', name: 'Fones de Ouvido', category: 'studio' },
  { id: 'meter.png', name: 'VU Meter', category: 'studio' },
  { id: 'fx.png', name: 'Efeitos FX', category: 'studio' },
  { id: 'reverb.png', name: 'Reverb Espacial', category: 'studio' },
  { id: 'midi.png', name: 'Conexão MIDI', category: 'studio' },
  { id: 'film.png', name: 'Trilha de Filme / Vídeo', category: 'studio' },
  { id: 'group.png', name: 'Grupo de Faixas', category: 'studio' },
  { id: 'folder.png', name: 'Pasta / Folder', category: 'studio' },
  { id: 'sax.png', name: 'Saxofone', category: 'studio' },
  { id: 'trumpet.png', name: 'Trompete', category: 'studio' },
  { id: 'trombone.png', name: 'Trombone', category: 'studio' },
  { id: 'harmonica.png', name: 'Gaita', category: 'studio' },
  { id: 'treble_clef.png', name: 'Clave de Sol', category: 'studio' },
  { id: 'bass_clef.png', name: 'Clave de Fá', category: 'studio' },
  { id: 'idea.png', name: 'Ideia / Rascunho', category: 'studio' },
];

export const TrackAppearanceModal: React.FC<TrackAppearanceModalProps> = ({
  isOpen,
  onClose,
  track,
  onSave,
}) => {
  useEscapeKey(onClose, isOpen);

  const [activeTab, setActiveTab] = useState<'both' | 'color' | 'icon'>('both');
  const [selectedColor, setSelectedColor] = useState(track.color || '#6366f1');
  const [selectedIcon, setSelectedIcon] = useState<string | undefined>(track.icon);
  const [iconCategory, setIconCategory] = useState<'all' | 'strings' | 'drums' | 'vocal' | 'keys' | 'studio'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Sincroniza quando abrir
  React.useEffect(() => {
    if (isOpen) {
      setSelectedColor(track.color || '#6366f1');
      setSelectedIcon(track.icon);
      setSearchQuery('');
    }
  }, [isOpen, track]);

  const filteredIcons = useMemo(() => {
    return ALL_ICONS.filter((item) => {
      const matchesCategory = iconCategory === 'all' || item.category === iconCategory;
      const matchesSearch = !searchQuery.trim() || item.name.toLowerCase().includes(searchQuery.toLowerCase()) || item.id.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [iconCategory, searchQuery]);

  if (!isOpen) return null;

  const handleSave = () => {
    onSave(selectedColor, selectedIcon);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in select-none"
      onClick={onClose}
    >
      <div
        className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl shadow-black flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-zinc-900/60 border-b border-zinc-800/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shadow-sm"
              style={{ backgroundColor: `${selectedColor}33`, border: `1px solid ${selectedColor}66` }}
            >
              <Palette className="w-4 h-4" style={{ color: selectedColor }} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-wide">Personalizar Faixa</h2>
              <p className="text-[11px] text-zinc-400">Escolha a cor de identificação e o ícone de instrumento</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Live Preview Strip */}
        <div className="px-6 py-3 bg-zinc-950 border-b border-zinc-900/90 flex items-center justify-between gap-4">
          <span className="text-[11px] font-semibold text-zinc-400">Prévia da Faixa:</span>
          <div
            className="flex-1 max-w-sm flex items-center gap-2 px-3 py-1.5 rounded-sm shadow-inner transition-colors"
            style={{
              background: '#e9ebed',
              border: `1.5px solid ${selectedColor}`,
              borderLeftWidth: '5px',
            }}
          >
            {selectedIcon ? (
              <img
                src={selectedIcon.startsWith('/') ? selectedIcon : `/track_icons/${selectedIcon}`}
                alt=""
                className="w-4 h-4 object-contain flex-shrink-0"
              />
            ) : (
              <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: selectedColor }} />
            )}
            <span className="text-xs font-bold text-zinc-950 truncate flex-1">{track.name}</span>
            <span
              className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded text-white"
              style={{ backgroundColor: selectedColor }}
            >
              {selectedColor.toUpperCase()}
            </span>
          </div>
        </div>

        {/* Modal Body: Tabs */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Section 1: Color Picker */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-indigo-400" />
                Cor da Faixa
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-zinc-400">Cor personalizada:</span>
                <div className="relative flex items-center gap-1.5">
                  <input
                    type="color"
                    value={selectedColor}
                    onChange={(e) => setSelectedColor(e.target.value)}
                    className="w-6 h-6 rounded cursor-pointer border border-zinc-700 bg-transparent p-0"
                    title="Escolher cor personalizada"
                  />
                  <input
                    type="text"
                    value={selectedColor.toUpperCase()}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                        setSelectedColor(val);
                      }
                    }}
                    className="w-18 px-1.5 py-0.5 text-[11px] font-mono bg-zinc-900 border border-zinc-700 rounded text-zinc-200 text-center uppercase"
                  />
                </div>
              </div>
            </div>

            {/* Presets Grid */}
            <div className="grid grid-cols-8 gap-2 p-3 bg-zinc-900/40 border border-zinc-800/80 rounded-xl">
              {COLOR_PRESETS.map((color) => {
                const isSelected = selectedColor.toLowerCase() === color.hex.toLowerCase();
                return (
                  <button
                    key={color.hex}
                    type="button"
                    onClick={() => setSelectedColor(color.hex)}
                    className="relative group flex flex-col items-center gap-1 p-1 rounded-lg hover:bg-zinc-800/60 transition-all cursor-pointer"
                    title={color.name}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform group-hover:scale-110 shadow-sm ${
                        isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-105' : ''
                      }`}
                      style={{ backgroundColor: color.hex }}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[3] drop-shadow" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Icon Picker */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                Ícone da Faixa
              </span>
              {selectedIcon && (
                <button
                  type="button"
                  onClick={() => setSelectedIcon(undefined)}
                  className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Remover Ícone</span>
                </button>
              )}
            </div>

            {/* Category tabs & Search */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-1 bg-zinc-900/60 p-0.5 rounded-lg border border-zinc-800/80 overflow-x-auto text-[10.5px]">
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'strings', label: 'Cordas' },
                  { id: 'drums', label: 'Bateria' },
                  { id: 'vocal', label: 'Voz' },
                  { id: 'keys', label: 'Teclas' },
                  { id: 'studio', label: 'Estúdio' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setIconCategory(cat.id as any)}
                    className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      iconCategory === cat.id
                        ? 'bg-zinc-800 text-white font-bold shadow-xs'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[160px]">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Buscar ícone..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-2.5 py-1 text-xs bg-zinc-900/80 border border-zinc-800 rounded-lg text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            {/* Icon Tiles Grid */}
            <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-2 p-3 bg-zinc-900/40 border border-zinc-800/80 rounded-xl max-h-56 overflow-y-auto">
              {/* Option to clear */}
              <button
                type="button"
                onClick={() => setSelectedIcon(undefined)}
                className={`flex flex-col items-center justify-center p-2 rounded-lg border transition-all cursor-pointer ${
                  !selectedIcon
                    ? 'bg-zinc-800 border-cyan-500 text-cyan-400'
                    : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300'
                }`}
                title="Nenhum Ícone"
              >
                <div className="w-5 h-5 flex items-center justify-center text-[10px] font-bold">∅</div>
                <span className="text-[8px] truncate mt-0.5">Nenhum</span>
              </button>

              {filteredIcons.map((icon) => {
                const isSelected = selectedIcon === icon.id;
                return (
                  <button
                    key={icon.id}
                    type="button"
                    onClick={() => setSelectedIcon(icon.id)}
                    className={`flex flex-col items-center justify-center p-2 rounded-lg border transition-all cursor-pointer group ${
                      isSelected
                        ? 'bg-cyan-950/40 border-cyan-500 shadow-sm ring-1 ring-cyan-500'
                        : 'bg-zinc-950/60 border-zinc-800/80 hover:bg-zinc-900 hover:border-zinc-700'
                    }`}
                    title={icon.name}
                  >
                    <img
                      src={`/track_icons/${icon.id}`}
                      alt={icon.name}
                      className="w-5 h-5 object-contain group-hover:scale-115 transition-transform"
                    />
                    <span
                      className={`text-[7.5px] truncate w-full text-center mt-1 leading-tight ${
                        isSelected ? 'text-cyan-300 font-bold' : 'text-zinc-400 group-hover:text-zinc-200'
                      }`}
                    >
                      {icon.name.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-zinc-900/60 border-t border-zinc-800/80 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 shadow-md shadow-indigo-600/30 transition-all cursor-pointer flex items-center gap-1.5"
          >
            <Check size={14} />
            <span>Salvar Alterações</span>
          </button>
        </div>
      </div>
    </div>
  );
};
