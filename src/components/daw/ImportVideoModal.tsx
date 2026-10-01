import React, { useState, useRef, useEffect } from 'react';
import { 
  X, 
  Upload, 
  Film, 
  Clock, 
  Volume2, 
  VolumeX, 
  Check, 
  AlertCircle,
  Link as LinkIcon,
  Sparkles
} from 'lucide-react';
import { VideoTrackData } from '../../types/daw';
import { videoSyncEngine } from '../../services/videoSyncEngine';
import { storeLocalVideo, uploadVideoToStorage } from '../../services/videoStorageService';
import { isSupabaseConfigured } from '../../services/supabase';
import { useEscapeKey } from '../../hooks/useEscapeKey';

export const YoutubeIcon: React.FC<{ size?: number; className?: string }> = ({ size = 16, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.5 12 3.5 12 3.5s-7.505 0-9.377.55a3.016 3.016 0 0 0-2.122 2.136C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.55 9.376.55 9.376.55s7.505 0 9.377-.55a3.016 3.016 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
  </svg>
);

interface ImportVideoModalProps {
  isOpen: boolean;
  projectId?: string;
  onClose: () => void;
  onImport: (videoTrack: VideoTrackData) => void;
  currentVideoTrack?: VideoTrackData;
}

export const ImportVideoModal: React.FC<ImportVideoModalProps> = ({
  isOpen,
  projectId,
  onClose,
  onImport,
  currentVideoTrack,
}) => {
  const [activeTab, setActiveTab] = useState<'local' | 'youtube'>('youtube');
  
  // YouTube State
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [parsedYtId, setParsedYtId] = useState<string | null>(null);
  const [ytTitle, setYtTitle] = useState('');
  
  // Local File State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localVideoUrl, setLocalVideoUrl] = useState<string>('');
  const [localVideoDuration, setLocalVideoDuration] = useState<number>(120);
  const [isUploadingToCloud, setIsUploadingToCloud] = useState(false);
  const [shareByLink, setShareByLink] = useState(true);
  const [uploadProgress, setUploadProgress] = useState(0);
  
  // Settings
  const [videoName, setVideoName] = useState('Vídeo Guia / VS');
  const [timelineOffset, setTimelineOffset] = useState<number>(0);
  const [isMuted, setIsMuted] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  useEscapeKey(onClose, isOpen && !isUploadingToCloud);

  // Sincroniza dados com o currentVideoTrack quando o modal é aberto
  useEffect(() => {
    if (isOpen) {
      setSelectedFile(null);
      setUploadProgress(0);
      if (currentVideoTrack) {
        setVideoName(currentVideoTrack.name || 'Vídeo Guia / VS');
        setTimelineOffset(currentVideoTrack.startTime || 0);
        setIsMuted(currentVideoTrack.isMuted ?? true);
        if (currentVideoTrack.sourceType === 'youtube') {
          setActiveTab('youtube');
          setLocalVideoUrl('');
          setYoutubeUrl(currentVideoTrack.url || '');
          setParsedYtId(currentVideoTrack.youtubeId || videoSyncEngine.parseYouTubeId(currentVideoTrack.url));
        } else {
          setActiveTab('local');
          setLocalVideoUrl(currentVideoTrack.url || '');
          setLocalVideoDuration(currentVideoTrack.duration || 120);
          setShareByLink(/^https?:\/\//i.test(currentVideoTrack.url || ''));
        }
      } else {
        setLocalVideoUrl('');
        setShareByLink(true);
      }
      setErrorMsg(null);
    }
  }, [isOpen, currentVideoTrack]);

  // Processa URL do YouTube
  const handleYoutubeUrlChange = (val: string) => {
    setYoutubeUrl(val);
    setErrorMsg(null);
    const id = videoSyncEngine.parseYouTubeId(val);
    setParsedYtId(id);
    if (id) {
      if (!ytTitle || ytTitle === 'Vídeo Guia / VS') {
        setYtTitle(`YouTube [${id}]`);
        setVideoName(`YouTube [${id}]`);
      }
    }
  };

  // Processa arquivo local selecionado
  const handleFileSelect = (file: File) => {
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|ogg|mov|m4v|mkv)$/i.test(file.name);
    if (!isVideo) {
      setErrorMsg('Por favor selecione um arquivo de vídeo válido (.mp4, .mov, .webm, .m4v, .mkv)');
      return;
    }
    setErrorMsg(null);
    setUploadProgress(0);
    setSelectedFile(file);
    const blobUrl = URL.createObjectURL(file);
    setLocalVideoUrl(blobUrl);
    setVideoName(file.name.replace(/\.[^/.]+$/, ''));

    // Detecta duração do vídeo carregando metadados
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.src = blobUrl;
    tempVideo.onloadedmetadata = () => {
      if (tempVideo.duration && !isNaN(tempVideo.duration) && tempVideo.duration !== Infinity) {
        setLocalVideoDuration(tempVideo.duration);
      }
    };
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleSubmit = async () => {
    setErrorMsg(null);

    if (activeTab === 'youtube') {
      if (!parsedYtId) {
        setErrorMsg('Insira uma URL válida do YouTube ou ID do vídeo');
        return;
      }

      const newTrack: VideoTrackData = {
        id: `vt-${Date.now()}`,
        name: videoName.trim() || `YouTube [${parsedYtId}]`,
        sourceType: 'youtube',
        url: youtubeUrl.trim(),
        youtubeId: parsedYtId,
        startTime: timelineOffset,
        duration: 300, // Duração padrão estimada para YouTube se não informada
        volume: 0.8,
        isMuted,
        isVisible: true,
        thumbnailUrl: `https://img.youtube.com/vi/${parsedYtId}/hqdefault.jpg`,
      };

      onImport(newTrack);
      onClose();
    } else {
      if (!selectedFile && !localVideoUrl) {
        setErrorMsg('Por favor selecione um arquivo de vídeo');
        return;
      }

      let finalUrl = localVideoUrl;

      if (shareByLink && selectedFile) {
        if (!isSupabaseConfigured) {
          setErrorMsg('Configure o Supabase para publicar o vídeo por link. Desative o compartilhamento para usar apenas nesta sessão.');
          return;
        }
        setIsUploadingToCloud(true);
        try {
          finalUrl = await uploadVideoToStorage(selectedFile, setUploadProgress);
        } catch (err) {
          console.error('[ImportVideoModal] Falha no upload do vídeo:', err);
          setErrorMsg(err instanceof Error ? err.message : 'Falha no upload. Tente novamente.');
          return;
        } finally {
          setIsUploadingToCloud(false);
        }
      }

      if (!shareByLink && selectedFile) {
        try {
          finalUrl = await storeLocalVideo(selectedFile, projectId);
        } catch (err) {
          console.error('[ImportVideoModal] Falha ao salvar vídeo local:', err);
          setErrorMsg(err instanceof Error ? err.message : 'Falha ao salvar o vídeo no computador.');
          return;
        }
      }

      if (shareByLink && !/^https?:\/\//i.test(finalUrl)) {
        setErrorMsg('Este vídeo ainda não tem um endereço público. Faça o upload antes de compartilhar.');
        return;
      }

      const newTrack: VideoTrackData = {
        id: `vt-${Date.now()}`,
        name: videoName.trim() || selectedFile?.name || 'Vídeo Local',
        sourceType: 'local',
        url: finalUrl,
        startTime: timelineOffset,
        duration: localVideoDuration || 120,
        volume: 0.8,
        isMuted,
        isVisible: true,
      };

      onImport(newTrack);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="w-full max-w-xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-zinc-800/80 flex items-center justify-between bg-zinc-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
              <Film size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-wide flex items-center gap-2">
                Sincronização de Vídeo (Video Sync / VS)
                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-red-950/80 text-red-400 border border-red-800/50">
                  Master Clock
                </span>
              </h2>
              <p className="text-xs text-zinc-400">
                Vincule um vídeo ou stream à agulha de reprodução da DAW
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploadingToCloud}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="p-4 pb-0">
          <div className="grid grid-cols-2 p-1 bg-zinc-900 rounded-xl border border-zinc-800/80">
            <button
              type="button"
              onClick={() => setActiveTab('youtube')}
              className={`flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-all ${
                activeTab === 'youtube'
                  ? 'bg-zinc-800 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <YoutubeIcon size={15} className={activeTab === 'youtube' ? 'text-red-500' : ''} />
              Vídeo da Web / YouTube
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('local')}
              className={`flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-all ${
                activeTab === 'local'
                  ? 'bg-zinc-800 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Upload size={15} className={activeTab === 'local' ? 'text-indigo-400' : ''} />
              Arquivo Local (.mp4 / .webm)
            </button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="p-6 space-y-4">
          {errorMsg && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs animate-shake">
              <AlertCircle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTab === 'youtube' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5 flex items-center justify-between">
                  <span>URL ou Link do Vídeo no YouTube</span>
                  <span className="text-[10px] text-zinc-500 font-normal">Ex: https://youtu.be/... ou https://youtube.com/watch?v=...</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-500">
                    <LinkIcon size={14} />
                  </div>
                  <input
                    type="text"
                    value={youtubeUrl}
                    onChange={(e) => handleYoutubeUrlChange(e.target.value)}
                    placeholder="Cole o link do YouTube aqui..."
                    className="w-full pl-9 pr-3 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500 transition-colors"
                  />
                </div>
              </div>

              {/* YouTube Preview Card */}
              {parsedYtId ? (
                <div className="p-3 bg-zinc-900/80 border border-zinc-800 rounded-xl flex gap-3 items-center">
                  <div className="relative w-28 h-16 rounded-lg overflow-hidden bg-black shrink-0 border border-zinc-800">
                    <img 
                      src={`https://img.youtube.com/vi/${parsedYtId}/hqdefault.jpg`} 
                      alt="Thumbnail" 
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                      <YoutubeIcon size={20} className="text-red-500 drop-shadow-md" />
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                      <Check size={14} className="text-emerald-400" />
                      <span>Vídeo Detectado com Sucesso</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 font-mono mt-0.5 truncate">
                      ID: {parsedYtId}
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-1">
                      Sincronização master clock será vinculada diretamente ao iframe
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-4 border border-dashed border-zinc-800 rounded-xl bg-zinc-900/30 text-center">
                  <YoutubeIcon size={24} className="mx-auto text-zinc-600 mb-1.5" />
                  <p className="text-xs text-zinc-400">Cole qualquer link de videoclipe, show ou referência do YouTube</p>
                  <p className="text-[11px] text-zinc-600 mt-1">Compatível com YouTube clássico, links curtos e Shorts</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,.mp4,.webm,.ogg,.mov,.m4v,.mkv"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileSelect(e.target.files[0]);
                  }
                }}
              />

              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`p-6 border-2 border-dashed rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                  isDragging 
                    ? 'border-indigo-500 bg-indigo-500/10' 
                    : selectedFile 
                      ? 'border-emerald-500/50 bg-emerald-500/5' 
                      : 'border-zinc-800 hover:border-zinc-700 bg-zinc-900/40 hover:bg-zinc-900/60'
                }`}
              >
                {selectedFile ? (
                  <div className="flex flex-col items-center">
                    <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-2">
                      <Check size={20} />
                    </div>
                    <p className="text-xs font-semibold text-white">{selectedFile.name}</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {(selectedFile.size / (1024 * 1024)).toFixed(1)} MB • {localVideoDuration.toFixed(1)}s
                    </p>
                    <span className="text-[10px] text-indigo-400 hover:underline mt-2">
                      Clique para escolher outro arquivo
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="w-10 h-10 rounded-full bg-zinc-800 text-zinc-400 flex items-center justify-center mb-2">
                      <Film size={20} />
                    </div>
                    <p className="text-xs font-semibold text-zinc-200">
                      Arraste um vídeo local ou clique para procurar
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      Formatos suportados: MP4, WebM, MOV (H.264 / AAC)
                    </p>
                  </div>
                )}
              </div>

              {/* Publicação por link */}
              {selectedFile && (
                <label className="flex items-start gap-2 p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800/80 cursor-pointer text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={shareByLink}
                    onChange={(e) => setShareByLink(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-0 focus:ring-offset-0"
                  />
                  <span>
                    Publicar e compartilhar por link
                    <span className="block mt-1 text-[10px] text-zinc-500">
                      {!shareByLink
                        ? 'O vídeo fica apenas nesta sessão e não abre em outro dispositivo.'
                        : isSupabaseConfigured
                          ? 'O vídeo será enviado para abrir em outro dispositivo.'
                          : 'Requer Supabase configurado e uma conta autenticada.'}
                    </span>
                  </span>
                </label>
              )}
              {isUploadingToCloud && (
                <div className="space-y-1.5" role="status" aria-live="polite">
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>Enviando vídeo</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <progress className="w-full h-1.5 accent-indigo-500" value={uploadProgress} max={100} />
                </div>
              )}
            </div>
          )}

          {/* Configurações Gerais da Trilha */}
          <div className="pt-2 border-t border-zinc-800/80 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Nome na Trilha
                </label>
                <input
                  type="text"
                  value={videoName}
                  onChange={(e) => setVideoName(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-zinc-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1 flex items-center gap-1">
                  <Clock size={12} />
                  Offset Inicial (segundos)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={timelineOffset}
                  onChange={(e) => setTimelineOffset(parseFloat(e.target.value) || 0)}
                  placeholder="0.0"
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-zinc-700 font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800/80 cursor-pointer text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={isMuted}
                onChange={(e) => setIsMuted(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-0 focus:ring-offset-0"
              />
              <div className="flex items-center gap-1.5">
                {isMuted ? <VolumeX size={14} className="text-amber-400" /> : <Volume2 size={14} className="text-zinc-400" />}
                <span>Mutar áudio original do vídeo por padrão (recomendado para playback de gravação)</span>
              </div>
            </label>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-zinc-900/50 border-t border-zinc-800/80 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isUploadingToCloud}
            className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-xl transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isUploadingToCloud || (activeTab === 'youtube' ? !parsedYtId : !selectedFile && !localVideoUrl)}
            className="flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-lg shadow-red-500/20 transition-all"
          >
            {isUploadingToCloud ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                <span>Enviando...</span>
              </>
            ) : (
              <>
                <Film size={14} />
                <span>Vincular ao Master Clock</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
