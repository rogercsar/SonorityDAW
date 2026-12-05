import React from 'react';
import { VocalMixPluginSettings } from '../../types/daw';
import { DEFAULT_VOCAL_MIX_SETTINGS } from '../../utils/pluginDefaults';
import { Knob } from './common/Knob';
import { Sparkles, ShieldCheck, Sliders } from 'lucide-react';

interface VocalMixPluginProps {
  settings?: VocalMixPluginSettings;
  onChange: (updated: VocalMixPluginSettings) => void;
}

const VOCAL_MIX_PRESETS: { name: string; desc: string; patch: Partial<VocalMixPluginSettings> }[] = [
  {
    name: 'Voz Principal Pop',
    desc: 'Presença cristalina, controle de graves e cola suave',
    patch: { proximity: 35, depth: 10, silkAir: 65, glue: 55, deEsserAmount: 60, inputGateDb: -55, outputLimiter: true },
  },
  {
    name: 'Backing Vocals 90s',
    desc: 'Recorte em 2.5kHz para abrir espaço à voz principal + Silk/Air',
    patch: { proximity: 65, depth: 60, silkAir: 75, glue: 70, deEsserAmount: 70, inputGateDb: -50, outputLimiter: true },
  },
  {
    name: 'Voz Limpa / Acústica',
    desc: 'Processamento transparente com controle de proximidade',
    patch: { proximity: 30, depth: 15, silkAir: 25, glue: 35, deEsserAmount: 45, inputGateDb: -58, outputLimiter: true },
  },
  {
    name: 'Rock / Presença Forte',
    desc: 'Compressão firme e brilho nos agudos sem sobras sub-graves',
    patch: { proximity: 45, depth: 20, silkAir: 40, glue: 78, deEsserAmount: 55, inputGateDb: -48, outputLimiter: true },
  },
];

export const VocalMixPlugin: React.FC<VocalMixPluginProps> = ({ settings, onChange }) => {
  const cfg = settings || DEFAULT_VOCAL_MIX_SETTINGS;

  const patch = (partial: Partial<VocalMixPluginSettings>) => {
    onChange({ ...cfg, ...partial });
  };

  const hpfHz = Math.round(100 + (cfg.proximity / 100) * 120);
  const boxCutDb = (-1 - (cfg.proximity / 100) * 3.5).toFixed(1);
  const pocketCutDb = (-(cfg.depth / 100) * 4.0).toFixed(1);
  const airBoostDb = ((cfg.silkAir / 100) * 4.0).toFixed(1);
  const compThresh = Math.round(-8 - (cfg.glue / 100) * 20);
  const compRatio = (4 + (cfg.glue / 100) * 1.5).toFixed(1);

  return (
    <div className="space-y-5">
      {/* Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-mono uppercase text-zinc-500 mr-1 flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-amber-400" /> Presets Mix:
        </span>
        {VOCAL_MIX_PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => patch({ ...p.patch, enabled: true })}
            title={p.desc}
            className="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 transition-colors cursor-pointer"
          >
            {p.name}
          </button>
        ))}
      </div>

      {/* Macro Knobs */}
      <div className="p-4 rounded-xl bg-zinc-950/75 border border-zinc-800/80">
        <div className="flex items-center justify-between mb-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-emerald-400" />
            Channel Strip Nativo (EQ Dinâmico + Glue LA-2A)
          </span>
          <button
            type="button"
            onClick={() => patch({ outputLimiter: !cfg.outputLimiter })}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border flex items-center gap-1 cursor-pointer transition-all ${
              cfg.outputLimiter
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-zinc-900 text-zinc-500 border-zinc-800'
            }`}
          >
            <ShieldCheck className="w-3 h-3" />
            Anti-Clip Limiter (-0.5dB)
          </button>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 justify-items-center">
          <Knob
            label="Proximity"
            value={cfg.proximity}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#818cf8"
            size={48}
            onChange={(v) => patch({ proximity: v })}
          />
          <Knob
            label="Depth (Pocket)"
            value={cfg.depth}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#38bdf8"
            size={48}
            onChange={(v) => patch({ depth: v })}
          />
          <Knob
            label="90s Silk/Air"
            value={cfg.silkAir}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#f472b6"
            size={48}
            onChange={(v) => patch({ silkAir: v })}
          />
          <Knob
            label="Glue Comp"
            value={cfg.glue}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#34d399"
            size={48}
            onChange={(v) => patch({ glue: v })}
          />
          <Knob
            label="De-Esser"
            value={cfg.deEsserAmount}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#22d3ee"
            size={48}
            onChange={(v) => patch({ deEsserAmount: v })}
          />
          <Knob
            label="Noise Gate"
            value={cfg.inputGateDb}
            min={-80}
            max={-24}
            step={0.5}
            unit="dB"
            color="#fb7185"
            size={48}
            onChange={(v) => patch({ inputGateDb: v })}
          />
        </div>
      </div>

      {/* Live DSP Readout */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
        <div className="p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80">
          <span className="block text-[9px] font-mono uppercase text-zinc-500">High-Pass + 300Hz Cut</span>
          <span className="text-xs font-mono font-bold text-indigo-300">
            {hpfHz} Hz • {boxCutDb} dB
          </span>
        </div>
        <div className="p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80">
          <span className="block text-[9px] font-mono uppercase text-zinc-500">Pocket Cut (2.5 kHz)</span>
          <span className="text-xs font-mono font-bold text-sky-300">{pocketCutDb} dB</span>
        </div>
        <div className="p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80">
          <span className="block text-[9px] font-mono uppercase text-zinc-500">Air Shelf (11 kHz)</span>
          <span className="text-xs font-mono font-bold text-pink-300">+{airBoostDb} dB</span>
        </div>
        <div className="p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80">
          <span className="block text-[9px] font-mono uppercase text-zinc-500">Glue Compressor</span>
          <span className="text-xs font-mono font-bold text-emerald-300">
            {compThresh} dB • {compRatio}:1
          </span>
        </div>
      </div>
    </div>
  );
};
