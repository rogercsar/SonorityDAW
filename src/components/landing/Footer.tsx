import React from 'react';
import { Volume2, Code, Heart } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="border-t border-neutral-900 bg-neutral-950 py-12 px-6">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center">
            <Volume2 className="w-4 h-4 text-white" />
          </div>
          <span className="font-extrabold text-sm tracking-tight text-white">
            SONORITY<span className="text-indigo-400">.DAW</span>
          </span>
          <span className="text-xs text-neutral-500 ml-2">
            © {new Date().getFullYear()} Plataforma Digital Audio Workstation Web.
          </span>
        </div>

        <div className="flex items-center gap-6 text-xs text-neutral-400">
          <span className="hover:text-white cursor-pointer transition-colors">Termos</span>
          <span className="hover:text-white cursor-pointer transition-colors">Privacidade</span>
          <span className="hover:text-white cursor-pointer transition-colors">Documentação DSP</span>
          <span className="flex items-center gap-1 text-neutral-500">
            Feito com <Heart className="w-3 h-3 text-rose-500 fill-current" /> para produtores
          </span>
        </div>
      </div>
    </footer>
  );
};
