import React, { useState, useEffect } from 'react';
import { 
  X, 
  Tv, 
  Copy, 
  Check, 
  ExternalLink, 
  Wifi, 
  Radio, 
  Cast, 
  Monitor, 
  Smartphone, 
  Sparkles,
  Info
} from 'lucide-react';
import { createTelaoRoomId, telaoSyncService } from '../../services/telaoSyncService';
import { VideoTrackData } from '../../types/daw';

interface TelaoModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoTrack: VideoTrackData;
}

export const TelaoModal: React.FC<TelaoModalProps> = ({
  isOpen,
  onClose,
  videoTrack,
}) => {
  const [copied, setCopied] = useState(false);
  const [connectedClients, setConnectedClients] = useState(0);

  // Sala de transmissão exclusiva deste estúdio
  const [roomId] = useState<string>(() => {
    try {
      const stored = localStorage.getItem('sonority_telao_room');
      if (stored) return stored;
      const generated = createTelaoRoomId();
      localStorage.setItem('sonority_telao_room', generated);
      return generated;
    } catch {
      return 'studio-live';
    }
  });

  useEffect(() => {
    if (!isOpen) return;
    const unsub = telaoSyncService.onConnectionsChange((count) => {
      setConnectedClients(count);
    });
    return () => unsub();
  }, [isOpen]);

  // Conecta o estúdio à sala ao abrir o modal
  useEffect(() => {
    if (isOpen && roomId) {
      telaoSyncService.connectToRoom(roomId);
    }
  }, [isOpen, roomId]);

  if (!isOpen) return null;

  const defaultProductionOrigin = 'https://sonoritydaw.netlify.app';
  const configuredPublicOrigin = (import.meta.env as ImportMetaEnv & { VITE_PUBLIC_APP_URL?: string }).VITE_PUBLIC_APP_URL;

  // Detecta se está executando no aplicativo desktop (Tauri)
  const isDesktop = typeof window !== 'undefined' && Boolean(
    (window as any).__TAURI_IPC__ ||
    (window as any).__TAURI__ ||
    window.location.origin.includes('tauri://') ||
    window.location.origin.includes('tauri.localhost') ||
    window.location.protocol === 'tauri:'
  );

  const webOrigin = typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)
    ? window.location.origin
    : null;
  const publicOrigin = (configuredPublicOrigin || defaultProductionOrigin).replace(/\/$/, '');
  const canShareRemotely = videoTrack.sourceType === 'youtube' || /^https?:\/\//i.test(videoTrack.url);
  const telaoPublicUrl = `${publicOrigin}/?view=telao&room=${encodeURIComponent(roomId)}`;

  // Link local: No app desktop Tauri, o origin 'tauri.localhost' é um esquema interno exclusivo do app e não resolve em navegadores externos.
  // Por isso, no desktop usamos o domínio oficial. Já em desenvolvimento web (ex: localhost:5173), mantemos window.location.origin.
  const effectiveLocalOrigin = !isDesktop && webOrigin ? webOrigin : publicOrigin;

  const telaoLocalUrl = `${effectiveLocalOrigin}/?view=telao&room=${encodeURIComponent(roomId)}`;

  const handleCopyLink = async () => {
    if (!canShareRemotely) return;
    try {
      await navigator.clipboard.writeText(telaoPublicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = telaoPublicUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleOpenPopout = async () => {
    if (isDesktop) {
      try {
        const { WebviewWindow } = await import('@tauri-apps/api/window');
        const existing = WebviewWindow.getByLabel('telao-window');
        if (existing) {
          await existing.show();
          await existing.setFocus();
          onClose();
          return;
        }

        const webview = new WebviewWindow('telao-window', {
          url: `/?view=telao&room=${roomId}`,
          title: 'Sonority.DAW - Telão de Vídeo',
          width: 1280,
          height: 720,
          resizable: true,
          fullscreen: false,
          center: true,
        });

        webview.once('tauri://created', () => {
          webview.show();
          webview.setFocus();
        });

        webview.once('tauri://error', (err) => {
          console.warn('[TelaoModal] Falha ao criar janela nativa Tauri, abrindo navegador:', err);
          window.open(telaoPublicUrl, '_blank');
        });

        onClose();
        return;
      } catch (err) {
        console.warn('[TelaoModal] Erro ao carregar módulo de janela Tauri:', err);
        window.open(telaoPublicUrl, '_blank');
        onClose();
        return;
      }
    }

    const popout = window.open(
      telaoLocalUrl,
      'SonorityTelaoWindow',
      'popup=yes,fullscreen=yes,menubar=no,toolbar=no,location=no,status=no,directories=no,width=1280,height=720'
    );
    if (popout) {
      popout.focus();
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-zinc-850 flex items-center justify-between bg-zinc-900/40">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-950/80 border border-indigo-800/60 text-indigo-400">
              <Tv size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                <span>Compartilhar Vídeo com o Telão</span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-950/80 text-emerald-400 border border-emerald-800/60">
                  REALTIME
                </span>
              </h3>
              <p className="text-xs text-zinc-400">
                Sincronize projeção em palco, telões LED e monitores secundários
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Opção 1: Outra Máquina conectada ao Telão (Rede / Wi-Fi) */}
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/90 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-200">
                <Wifi size={16} className="text-cyan-400" />
                <span>Outra Máquina na Rede (Conectada ao Telão / Projetor)</span>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-800/50">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Pronto para Conectar</span>
              </div>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Abra este link no navegador da outra máquina (computador, notebook, smart TV ou tablet) conectada ao telão. O vídeo rodará em tela cheia com sincronia frame-accurate automática com a DAW.
            </p>

            {!canShareRemotely && (
              <p className="text-xs text-amber-300" role="status">
                Este vídeo está apenas nesta sessão. Publique-o no Storage para compartilhar com outro dispositivo.
              </p>
            )}

            <div className="flex items-center gap-2">
              <div className="flex-1 bg-black/80 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-zinc-300 truncate select-all">
                {telaoPublicUrl}
              </div>
              <button
                type="button"
                onClick={handleCopyLink}
                disabled={!canShareRemotely}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/20 shrink-0 active:scale-95 cursor-pointer"
                title="Copiar link público para enviar ao telão"
              >
                {copied ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}
                <span>{copied ? 'Copiado!' : 'Copiar Link'}</span>
              </button>
              <a
                href={canShareRemotely ? telaoPublicUrl : undefined}
                target="_blank"
                rel="noopener noreferrer"
                aria-disabled={!canShareRemotely}
                className={`p-2 rounded-xl bg-zinc-800 text-zinc-300 transition-colors ${canShareRemotely ? 'hover:bg-zinc-700 hover:text-white cursor-pointer' : 'opacity-40 cursor-not-allowed'}`}
                title="Abrir página pública em nova aba para testar"
              >
                <ExternalLink size={15} />
              </a>
            </div>
          </div>

          {/* Opção 2: Mesmo Computador (Segundo Monitor / Cabo HDMI) */}
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/90 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-200">
              <Monitor size={16} className="text-indigo-400" />
              <span>Neste Computador (Segundo Monitor / Telão via HDMI)</span>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Se este computador já estiver com o cabo HDMI conectado ao projetor ou segundo monitor, abra uma janela flutuante exclusiva e arraste-a para a tela do telão.
            </p>

            <button
              type="button"
              onClick={handleOpenPopout}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold border border-zinc-700 transition-all hover:border-zinc-500"
            >
              <ExternalLink size={14} />
              <span>Abrir Janela do Telão (Popout)</span>
            </button>
          </div>

          {/* Detalhes de Vídeo Atual */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-900/30 border border-zinc-850 text-xs text-zinc-400">
            <Info size={16} className="text-zinc-500 shrink-0" />
            <div className="min-w-0">
              <span className="text-zinc-300 font-semibold block truncate">
                Vídeo Atual: {videoTrack.name}
              </span>
              <span className="text-[11px] text-zinc-500">
                Formato: {videoTrack.sourceType.toUpperCase()} • Modo Sincronizado 60 FPS
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-zinc-900/50 border-t border-zinc-850 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-zinc-400">
            <Radio size={14} className="text-emerald-400 animate-pulse" />
            <span className="font-mono text-[11px]">
              {connectedClients > 0
                ? `${connectedClients} Telão(ões) Ativo(s)`
                : 'Aguardando abertura do link no telão...'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
