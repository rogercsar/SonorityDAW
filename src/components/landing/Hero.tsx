import React from 'react';
import { Play, Sparkles, Sliders, ShieldCheck, Zap, ArrowRight, Music2 } from 'lucide-react';

interface HeroProps {
  onOpenStudio: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
}

export const Hero: React.FC<HeroProps> = ({ onOpenStudio, onOpenAuth }) => {
  return (
    <section className="relative pt-28 pb-20 px-6 max-w-7xl mx-auto flex flex-col items-center text-center overflow-hidden">
      {/* Background ambient glowing spheres */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[350px] bg-gradient-to-r from-indigo-600/20 via-violet-600/20 to-cyan-500/20 blur-[130px] rounded-full pointer-events-none -z-10" />

      {/* Floating Badges */}
      {/*<div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-900/90 border border-neutral-800 text-xs font-semibold text-neutral-300 shadow-xl mb-6 animate-in fade-in duration-500">
        <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
        <span className="text-indigo-400 font-bold">100% Web</span>
        <span className="text-neutral-600">•</span>
        <span>Zero VSTs pesados para instalar</span>
        <Sparkles className="w-3.5 h-3.5 text-cyan-400 ml-1" />
      </div>*/}

      {/* Main Headline */}
      <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-white max-w-4xl leading-[1.1] mb-6">
        A Estação de Áudio Digital{' '}
        <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-violet-300 to-cyan-400">
          Direto no Seu Navegador
        </span>
      </h1>

      {/* Subtitle */}
      <p className="text-base sm:text-lg text-neutral-400 max-w-2xl leading-relaxed mb-8">
        Produza, grave com latência ultrabaixa, mixe com equalizadores e compressores analógicos nativos,
        e masterize suas faixas com nossa inteligência artificial acústica integrada.
      </p>

      {/* CTAs */}
      <div className="flex flex-col sm:flex-row items-center gap-4 mb-14 w-full sm:w-auto">
        <button
          onClick={onOpenStudio}
          className="w-full sm:w-auto px-8 py-3.5 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-indigo-600 via-indigo-500 to-cyan-500 hover:opacity-95 shadow-xl shadow-indigo-600/30 glow-indigo flex items-center justify-center gap-2 transition-all group"
        >
          <Play className="w-4 h-4 fill-current group-hover:scale-110 transition-transform" />
          <span>Iniciar Web Studio Agora</span>
          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
        </button>

        <button
          onClick={() => onOpenAuth('register')}
          className="w-full sm:w-auto px-7 py-3.5 rounded-xl font-semibold text-sm text-neutral-200 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 hover:bg-neutral-800/80 transition-all flex items-center justify-center gap-2"
        >
          <span>Criar Conta com Supabase</span>
        </button>
      </div>

      {/* Trust Highlights */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6 pt-6 border-t border-neutral-800/80 max-w-4xl w-full text-left">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center text-indigo-400">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">Latência Mínima</div>
            <div className="text-[11px] text-neutral-500">Web Audio API Nativa</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center text-emerald-400">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">Plugins DSP</div>
            <div className="text-[11px] text-neutral-500">EQ, Comp & Delay</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center text-cyan-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">IA Smart Mix</div>
            <div className="text-[11px] text-neutral-500">Netlify Functions</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center text-rose-400">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">Supabase Cloud</div>
            <div className="text-[11px] text-neutral-500">Storage & RLS Seguro</div>
          </div>
        </div>
      </div>
    </section>
  );
};
