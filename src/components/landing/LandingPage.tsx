import React from 'react';
import { Hero } from './Hero';
import { Features } from './Features';
import { Footer } from './Footer';
import { Volume2, Play, Sparkles, ArrowRight, User } from 'lucide-react';

interface LandingPageProps {
  onOpenStudio: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  user: any;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenStudio,
  onOpenAuth,
  user,
}) => {
  return (
    <div className="min-h-screen bg-[#0a0a0f] text-neutral-100 flex flex-col selection:bg-indigo-500 selection:text-white">
      {/* Sticky Landing Navbar */}
      <header className="h-20 border-b border-neutral-900/80 bg-neutral-950/70 sticky top-0 z-40 backdrop-blur-xl px-6">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Volume2 className="w-5 h-5 text-white" />
            </div>
            <span className="font-extrabold text-base tracking-tight text-white">
              SONORITY<span className="text-indigo-400">.DAW</span>
            </span>
          </div>

          {/* Nav links */}
          <nav className="hidden md:flex items-center gap-8 text-xs font-semibold text-neutral-400">
            <a href="#features" className="hover:text-white transition-colors">
              Recursos
            </a>
            <a href="#dsp" className="hover:text-white transition-colors">
              Plugins Nativos
            </a>
            <a href="#ai" className="hover:text-white transition-colors flex items-center gap-1.5">
              <span>IA Smart Mix</span>
              <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-indigo-900/80 text-indigo-300 font-mono">
                NOVO
              </span>
            </a>
          </nav>

          {/* Action CTAs */}
          <div className="flex items-center gap-3">
            {user ? (
              <button
                onClick={onOpenStudio}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 shadow-md flex items-center gap-2 transition-all"
              >
                <User className="w-3.5 h-3.5" />
                <span>Entrar no Studio</span>
              </button>
            ) : (
              <>
                <button
                  onClick={() => onOpenAuth('login')}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-300 hover:text-white transition-colors"
                >
                  Entrar
                </button>
                <button
                  onClick={() => onOpenAuth('register')}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 shadow-md transition-all hidden sm:inline"
                >
                  Criar Conta
                </button>
              </>
            )}

            <button
              onClick={onOpenStudio}
              className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-950 bg-cyan-400 hover:bg-cyan-300 flex items-center gap-1.5 shadow-md shadow-cyan-400/20 transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Abrir DAW</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Sections */}
      <main className="flex-1">
        <Hero onOpenStudio={onOpenStudio} onOpenAuth={onOpenAuth} />
        
        <div id="features">
          <Features />
        </div>

        {/* Big Final Call to Action */}
        <section className="py-20 px-6 max-w-5xl mx-auto text-center relative">
          <div className="bg-gradient-to-r from-indigo-950/60 via-purple-950/40 to-neutral-950 p-10 md:p-14 rounded-3xl border border-indigo-800/40 shadow-2xl relative overflow-hidden">
            <div className="relative z-10 space-y-4">
              <h3 className="text-2xl sm:text-4xl font-extrabold text-white">
                Pronto para produzir sua próxima faixa?
              </h3>
              <p className="text-xs sm:text-sm text-neutral-300 max-w-xl mx-auto leading-relaxed">
                Abra a workstation diretamente no navegador sem instalação. Faça upload de loops, grave suas vozes e utilize nosso equalizador e compressor analógico agora mesmo.
              </p>
              <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
                <button
                  onClick={onOpenStudio}
                  className="px-8 py-3.5 bg-gradient-to-r from-indigo-500 to-cyan-500 hover:opacity-95 text-white font-bold text-sm rounded-xl flex items-center gap-2 shadow-xl shadow-indigo-600/30 transition-all"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Iniciar Workstation Grátis</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};
