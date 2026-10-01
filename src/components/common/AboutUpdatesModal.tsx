import React from 'react';
import { History, Sparkles, X } from 'lucide-react';
import { version } from '../../../package.json';
import { useEscapeKey } from '../../hooks/useEscapeKey';

interface AboutUpdatesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const RELEASES = [
  {
    version: '0.2.0',
    title: 'Projetos e fluxo de trabalho',
    label: 'Atualização atual',
    isCurrent: true,
    changes: [
      'Projetos abertos em abas, com abertura direta para os modos Gravação e VS.',
      'Restauração de áudio em segundo plano e sincronização de projetos mais resiliente.',
      'Controles de transporte ampliados no Mixer, com navegação ao início e ao fim da timeline.',
      'Interface refinada para menus, toolbar e exibição de vídeo no telão.',
    ],
  },
  {
    version: '0.1.0',
    title: 'Primeiro lançamento',
    label: 'Versão inicial',
    isCurrent: false,
    changes: [
      'Estúdio multifaixa para gravação, edição e mixagem de áudio.',
      'Projetos de VS, instrumentos virtuais, MIDI e efeitos integrados.',
      'Exportação de áudio e armazenamento local ou sincronizado na nuvem.',
    ],
  },
];

export const AboutUpdatesModal: React.FC<AboutUpdatesModalProps> = ({ isOpen, onClose }) => {
  useEscapeKey(onClose, isOpen);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-updates-title"
        className="flex max-h-[min(680px,90vh)] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl"
      >
        <header className="flex items-start justify-between border-b border-zinc-800 bg-zinc-900/70 px-5 py-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
              <History size={14} /> Histórico de versões
            </div>
            <h2 id="about-updates-title" className="text-lg font-bold">SonorityDAW</h2>
            <p className="mt-1 text-xs text-zinc-400">Versão {version}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar histórico de versões"
            title="Fechar"
            className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
          >
            <X size={17} />
          </button>
        </header>

        <div className="min-h-0 overflow-y-auto px-5 py-4">
          <ol className="space-y-5">
            {RELEASES.map((release) => (
              <li key={release.version} className="relative border-l border-zinc-800 pl-5">
                <span className={`absolute -left-[5px] top-1 h-2.5 w-2.5 rounded-full ${release.isCurrent ? 'bg-cyan-400 ring-4 ring-cyan-400/10' : 'bg-zinc-600'}`} />
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`font-mono text-sm font-bold ${release.isCurrent ? 'text-cyan-300' : 'text-zinc-200'}`}>
                    v{release.version}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">{release.label}</span>
                  {release.isCurrent && <Sparkles size={13} className="text-cyan-400" />}
                </div>
                <h3 className="mt-1 text-sm font-semibold text-zinc-200">{release.title}</h3>
                <ul className="mt-2 space-y-1.5">
                  {release.changes.map((change) => (
                    <li key={change} className="flex gap-2 text-xs leading-relaxed text-zinc-400">
                      <span className="mt-1.5 h-1 w-1 flex-shrink-0 rounded-full bg-zinc-600" />
                      <span>{change}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </div>

        <footer className="flex justify-end border-t border-zinc-800 bg-zinc-900/40 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-cyan-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-cyan-600"
          >
            Fechar
          </button>
        </footer>
      </section>
    </div>
  );
};