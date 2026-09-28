import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  Volume2,
  Sliders,
  Sparkles,
  RefreshCw,
  Save,
  Check,
  Music,
  Share2,
} from 'lucide-react';
import { UiSchema, UiControl, UserInstrumentRecord } from '../../types/companion';
import { Knob } from './Knob';
import { MiniKeyboard } from './MiniKeyboard';
import * as Tone from 'tone';
import { audioEngine } from '../../services/audioEngine';
import { virtualInstrumentEngine } from '../../services/virtualInstrumentEngine';

interface DynamicInstrumentModalProps {
  instrument: UserInstrumentRecord | { ui_schema: UiSchema; name?: string; id?: string };
  onClose: () => void;
  onSaveParams?: (params: Record<string, number | boolean | string>) => void;
  trackId?: string;
}

export const DynamicInstrumentModal: React.FC<DynamicInstrumentModalProps> = ({
  instrument,
  onClose,
  onSaveParams,
  trackId,
}) => {
  const schema = instrument.ui_schema;
  const instrumentName = (instrument as UserInstrumentRecord).name || schema.plugin_name || 'VST Plugin';

  // Extrai todos os controles de todas as seções ou do topo
  const allControls = useMemo(() => {
    if (schema.sections && schema.sections.length > 0) {
      return schema.sections.flatMap((s) => s.controls);
    }
    return schema.controls || [];
  }, [schema]);

  // Inicializa o estado dos valores dos controles
  const [controlValues, setControlValues] = useState<Record<string, number | boolean | string>>(() => {
    const initial: Record<string, number | boolean | string> = {};
    for (const ctrl of allControls) {
      initial[ctrl.id] = ctrl.currentValue ?? ctrl.defaultValue;
    }
    return initial;
  });

  const [activeSectionId, setActiveSectionId] = useState<string>(() => {
    return schema.sections?.[0]?.id || 'all';
  });

  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());
  const [synthNode, setSynthNode] = useState<Tone.PolySynth | null>(null);
  const [filterNode, setFilterNode] = useState<Tone.Filter | null>(null);

  // Inicializa o sintetizador Web Audio para preview sonoro isolado na trilha
  useEffect(() => {
    const filter = new Tone.Filter({
      frequency: 2500,
      type: 'lowpass',
      rolloff: -24,
      Q: 1.5,
    });

    if (trackId) {
      const inputNode = audioEngine.getTrackInputNode(trackId);
      if (inputNode) {
        try { Tone.connect(filter, inputNode); } catch { try { filter.connect(inputNode); } catch {} }
      }
      const medusaPin = audioEngine.getTrackMedusaPin(trackId);
      if (medusaPin) {
        try { Tone.connect(filter, medusaPin); } catch { try { filter.connect(medusaPin); } catch {} }
      }
    }

    const poly = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth' },
      envelope: {
        attack: 0.05,
        decay: 0.3,
        sustain: 0.7,
        release: 0.8,
      },
    }).connect(filter);

    setSynthNode(poly);
    setFilterNode(filter);

    return () => {
      poly.dispose();
      filter.dispose();
    };
  }, [trackId]);

  // Altera o valor de um controle dinâmico (Knob, Slider, Toggle)
  const handleControlChange = useCallback(
    (ctrl: UiControl, value: number | boolean | string) => {
      setControlValues((prev) => ({ ...prev, [ctrl.id]: value }));

      // Se houver parâmetros sonoros correlacionados, atualiza em tempo real
      if (filterNode && typeof value === 'number') {
        const idLower = ctrl.id.toLowerCase();
        const nameLower = ctrl.name.toLowerCase();

        if (idLower.includes('cutoff') || nameLower.includes('cutoff') || nameLower.includes('freq')) {
          filterNode.frequency.rampTo(Math.max(20, Math.min(20000, value)), 0.05);
        } else if (idLower.includes('reso') || nameLower.includes('reso') || nameLower.includes('q')) {
          filterNode.Q.rampTo(Math.max(0.1, Math.min(20, value)), 0.05);
        }
      }

      if (synthNode && typeof value === 'number') {
        const idLower = ctrl.id.toLowerCase();
        const nameLower = ctrl.name.toLowerCase();

        if (idLower.includes('attack') || nameLower.includes('attack')) {
          synthNode.set({ envelope: { attack: Math.max(0.001, value) } });
        } else if (idLower.includes('release') || nameLower.includes('release')) {
          synthNode.set({ envelope: { release: Math.max(0.01, value) } });
        }
      }
    },
    [filterNode, synthNode]
  );

  // Manipulação de notas MIDI do teclado interativo - Trava Estrita por Trilha
  const handleNoteOn = useCallback(
    (midiNote: number, velocity = 100) => {
      if (trackId) {
        setActiveNotes((prev) => new Set(prev).add(midiNote));
        // Envia a nota UNICAMENTE para a medusa e synth daquela track específica
        virtualInstrumentEngine.triggerMidiNoteOn(trackId, midiNote, velocity);
        return;
      }
      Tone.start();
      setActiveNotes((prev) => new Set(prev).add(midiNote));
      if (synthNode) {
        const freq = Tone.Frequency(midiNote, 'midi').toFrequency();
        synthNode.triggerAttack(freq);
      }
    },
    [synthNode, trackId]
  );

  const handleNoteOff = useCallback(
    (midiNote: number) => {
      if (trackId) {
        setActiveNotes((prev) => {
          const next = new Set(prev);
          next.delete(midiNote);
          return next;
        });
        virtualInstrumentEngine.triggerMidiNoteOff(trackId, midiNote);
        return;
      }
      setActiveNotes((prev) => {
        const next = new Set(prev);
        next.delete(midiNote);
        return next;
      });
      if (synthNode) {
        const freq = Tone.Frequency(midiNote, 'midi').toFrequency();
        synthNode.triggerRelease([freq]);
      }
    },
    [synthNode, trackId]
  );

  // Seções para renderizar
  const sections = schema.sections || [];
  const activeSection = sections.find((s) => s.id === activeSectionId) || sections[0];
  const controlsToRender = activeSection ? activeSection.controls : allControls;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-neutral-925 border border-neutral-750 rounded-2xl shadow-2xl overflow-hidden text-neutral-100">
        {/* Header Superior */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400 shadow-inner">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-neutral-100">{instrumentName}</h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 uppercase font-semibold">
                  {schema.format || 'VST'}
                </span>
                {schema.vendor && (
                  <span className="text-xs text-neutral-400">• {schema.vendor}</span>
                )}
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">
                Interface renderizada dinamicamente a partir do ui_schema extraído pelo Companion App
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onSaveParams && (
              <button
                type="button"
                onClick={() => onSaveParams(controlValues)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow transition-all cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Preset</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Abas de Seções (se houver mais de uma) */}
        {sections.length > 1 && (
          <div className="px-6 py-2.5 border-b border-neutral-800 bg-neutral-950/40 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSectionId(sec.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  activeSectionId === sec.id
                    ? 'bg-indigo-600 text-white shadow-md'
                    : 'bg-neutral-900/60 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-850'
                }`}
              >
                {sec.title}
              </button>
            ))}
          </div>
        )}

        {/* Painel Central de Controles Gerados Dinamicamente */}
        <div className="flex-1 overflow-y-auto p-6 bg-neutral-900/30">
          <div className="bg-neutral-950/70 border border-neutral-800/80 rounded-2xl p-6 shadow-inner">
            <div className="flex items-center justify-between pb-3 mb-6 border-b border-neutral-850">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                {activeSection?.title || 'Controles do Plugin'}
              </span>
              <span className="text-[11px] text-neutral-400 font-mono">
                {controlsToRender.length} controle(s) ativos
              </span>
            </div>

            {/* Grid dinâmico de Knobs, Sliders e Toggles */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-8">
              {controlsToRender.map((ctrl) => {
                const val = controlValues[ctrl.id] ?? ctrl.defaultValue;

                if (ctrl.type === 'slider') {
                  const numVal = typeof val === 'number' ? val : Number(val);
                  return (
                    <div
                      key={ctrl.id}
                      className="flex flex-col items-center gap-2 p-3 rounded-xl bg-neutral-900/50 border border-neutral-800/60 min-w-[120px]"
                    >
                      <div className="flex items-center justify-between w-full text-[11px] font-semibold text-neutral-300">
                        <span className="truncate">{ctrl.name}</span>
                        <span className="font-mono text-indigo-400">{numVal.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={ctrl.step}
                        value={numVal}
                        onChange={(e) => handleControlChange(ctrl, parseFloat(e.target.value))}
                        className="w-full accent-indigo-500 cursor-pointer h-1.5 bg-neutral-800 rounded-lg appearance-none"
                      />
                      <span className="text-[10px] text-neutral-500">{ctrl.unit || 'dB'}</span>
                    </div>
                  );
                }

                if (ctrl.type === 'toggle') {
                  const boolVal = Boolean(val);
                  return (
                    <div
                      key={ctrl.id}
                      className="flex flex-col items-center gap-2 p-3 rounded-xl bg-neutral-900/50 border border-neutral-800/60 min-w-[100px]"
                    >
                      <span className="text-[11px] font-semibold text-neutral-300 truncate">
                        {ctrl.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleControlChange(ctrl, !boolVal)}
                        className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                          boolVal ? 'bg-indigo-600' : 'bg-neutral-800'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                            boolVal ? 'translate-x-6' : 'translate-x-0'
                          }`}
                        />
                      </button>
                      <span className="text-[10px] text-neutral-400 font-mono">
                        {boolVal ? 'LIGADO' : 'DESLIGADO'}
                      </span>
                    </div>
                  );
                }

                // Renderiza como Knob padrão
                const numVal = typeof val === 'number' ? val : Number(val);
                return (
                  <div key={ctrl.id} className="flex flex-col items-center">
                    <Knob
                      label={ctrl.name}
                      value={numVal}
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      unit={ctrl.unit || ''}
                      isLogScale={ctrl.isLogScale}
                      color="#6366f1"
                      onChange={(newVal) => handleControlChange(ctrl, newVal)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Teclado Inferior para Tocar e Testar em Tempo Real */}
        <div className="p-4 border-t border-neutral-800 bg-neutral-950/80 flex-shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] text-neutral-400 font-medium flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-indigo-400" />
              Teste de Performance Sonora Interativa (Web Audio Synth)
            </span>
            <span className="text-[10px] text-neutral-500">
              Clique nas teclas ou use o teclado do computador
            </span>
          </div>
          <MiniKeyboard
            color="#6366f1"
            onNoteOn={handleNoteOn}
            onNoteOff={handleNoteOff}
            activeNotes={activeNotes}
          />
        </div>
      </div>
    </div>
  );
};
