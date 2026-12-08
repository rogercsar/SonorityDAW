import React, { useState, useEffect, useCallback } from 'react';
import { History, Sparkles, X, RefreshCw, Download, CheckCircle2 } from 'lucide-react';
import { version } from '../../../package.json';
import { useEscapeKey } from '../../hooks/useEscapeKey';

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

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
  const [checking, setChecking] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<{
    checked: boolean;
    hasUpdate: boolean;
    remoteVersion?: string;
    downloadUrl?: string;
    error?: string;
  }>({ checked: false, hasUpdate: false });

  const handleCheckUpdates = useCallback(async () => {
    setChecking(true);
    try {
      const updateUrl = 'https://sonoritydaw.netlify.app/version.json';
      let data: any;
      const isTauri = typeof window !== 'undefined' && Boolean((window as any).__TAURI__);
      if (isTauri) {
        const { fetch: tauriFetch, ResponseType } = await import('@tauri-apps/api/http');
        const res = await tauriFetch<any>(updateUrl, {
          method: 'GET',
          responseType: ResponseType.JSON,
        });
        if (!res.ok) throw new Error(`Falha ao consultar servidor de atualizações (HTTP ${res.status})`);
        data = res.data;
      } else {
        const res = await fetch(updateUrl, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Falha ao consultar servidor de atualizações (HTTP ${res.status})`);
        data = await res.json();
      }
      const remoteVer = String(data?.version || version);
      const hasUpdate = compareSemver(remoteVer, version) > 0;
      setUpdateStatus({
        checked: true,
        hasUpdate,
        remoteVersion: remoteVer,
        downloadUrl: data?.windowsInstallerUrl || 'https://sonoritydaw.netlify.app/downloads/Sonority.DAW_0.2.0_x64-setup.exe',
      });
    } catch (err: any) {
      setUpdateStatus({
        checked: true,
        hasUpdate: false,
        error: err?.message || 'Não foi possível verificar atualizações agora.',
      });
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      handleCheckUpdates();
    }
  }, [isOpen, handleCheckUpdates]);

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
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCheckUpdates}
              disabled={checking}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={13} className={checking ? 'animate-spin' : ''} />
              <span>{checking ? 'Verificando...' : 'Verificar agora'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar histórico de versões"
              title="Fechar"
              className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <X size={17} />
            </button>
          </div>
        </header>

        {updateStatus.checked && (
          <div className={`border-b border-zinc-800 px-5 py-2.5 text-xs flex items-center justify-between ${
            updateStatus.hasUpdate
              ? 'bg-cyan-950/40 text-cyan-200'
              : updateStatus.error
              ? 'bg-amber-950/30 text-amber-300'
              : 'bg-emerald-950/30 text-emerald-300'
          }`}>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} />
              <span>
                {updateStatus.hasUpdate
                  ? `Nova versão disponível: v${updateStatus.remoteVersion} (você está na v${version})`
                  : updateStatus.error
                  ? updateStatus.error
                  : `Você já está na versão mais recente (v${version}).`}
              </span>
            </div>
            {updateStatus.hasUpdate && updateStatus.downloadUrl && (
              <a
                href={updateStatus.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={async (e) => {
                  if (typeof window !== 'undefined' && (window as any).__TAURI__ && updateStatus.downloadUrl) {
                    e.preventDefault();
                    const { open } = await import('@tauri-apps/api/shell');
                    await open(updateStatus.downloadUrl);
                  }
                }}
                className="flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-cyan-500"
              >
                <Download size={12} />
                <span>Baixar v{updateStatus.remoteVersion}</span>
              </a>
            )}
          </div>
        )}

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