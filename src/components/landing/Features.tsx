import React from 'react';
import { 
  Layers, 
  Cpu, 
  Sparkles, 
  Cloud, 
  Download, 
  Radio, 
  Sliders, 
  ShieldCheck 
} from 'lucide-react';

export const Features: React.FC = () => {
  const featuresList = [
    {
      icon: <Layers className="w-6 h-6 text-indigo-400" />,
      title: 'Timeline Multitrack & Gravação',
      desc: 'Organize faixas ilimitadas com geração de waveforms via Canvas, ferramentas de corte (Split), movimentação de blocos e gravação direta com microfone.',
    },
    {
      icon: <Cpu className="w-6 h-6 text-emerald-400" />,
      title: 'Plugins Analógicos Nativos',
      desc: 'Equalizador Paramétrico de 3 bandas com curva dinâmica, Compressor analógico com medidor Gain Reduction, e Delay/Reverb estéreo sem plugins externos.',
    },
    {
      icon: <Sparkles className="w-6 h-6 text-cyan-400" />,
      title: 'IA de Mixagem & Masterização',
      desc: 'O OfflineAudioContext renderiza o áudio em background e envia para a Netlify Function diagnosticar RMS, LUFS e aplicar equalização inteligente nas pistas.',
    },
    {
      icon: <Cloud className="w-6 h-6 text-violet-400" />,
      title: 'Supabase Cloud & Storage',
      desc: 'Autenticação segura, salvamento de sessões no PostgreSQL com Row Level Security (RLS) e upload de stems de áudio direto no Supabase Storage.',
    },
    {
      icon: <Download className="w-6 h-6 text-rose-400" />,
      title: 'Bouncing e Renderização Offline',
      desc: 'Exporte sua mixagem em WAV 16-bit ou MP3 de alta definição em segundos através do renderizador offline nativo do navegador.',
    },
    {
      icon: <Radio className="w-6 h-6 text-amber-400" />,
      title: 'Console de Mixagem com VU Meters',
      desc: 'Faders de volume individuais, controles de Pan estéreo, botões Mute/Solo e medidores VU dinâmicos em tempo real por canal e Master.',
    },
  ];

  return (
    <section className="py-20 px-6 max-w-7xl mx-auto border-t border-neutral-900">
      <div className="text-center max-w-3xl mx-auto mb-16 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-widest text-indigo-400">
          Recursos de Nível Profissional
        </h2>
        <h3 className="text-3xl sm:text-4xl font-extrabold text-white">
          Tudo o que você precisa para criar músicas de sucesso
        </h3>
        <p className="text-sm text-neutral-400">
          Desenvolvido com React, TypeScript, Web Audio API e Tailwind CSS para oferecer fluidez máxima sem gargalos.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {featuresList.map((f, i) => (
          <div
            key={i}
            className="p-6 rounded-2xl bg-neutral-900/60 border border-neutral-800 hover:border-neutral-700 transition-all hover:-translate-y-1 shadow-lg group"
          >
            <div className="w-12 h-12 rounded-xl bg-neutral-950 border border-neutral-800 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
              {f.icon}
            </div>
            <h4 className="text-base font-bold text-white mb-2 group-hover:text-indigo-300 transition-colors">
              {f.title}
            </h4>
            <p className="text-xs text-neutral-400 leading-relaxed">
              {f.desc}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
};
