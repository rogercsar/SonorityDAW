import React, { useState } from 'react';
import { AudioTrack, TrackPlugins } from '../../types/daw';
import { audioEngine } from '../../services/audioEngine';
import { uploadAudioToStorage } from '../../services/projectService';
import { encodeAudioBufferToMp3 } from '../../services/mp3EncoderService';
import { Download, X, CheckCircle2, Loader2, Disc, CloudUpload, Cpu } from 'lucide-react';
import { useDialog } from '../../context/DialogContext';

interface ExportModalProps {
  tracks: AudioTrack[];
  masterPlugins?: TrackPlugins;
  projectName: string;
  isOpen: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  tracks,
  masterPlugins,
  projectName,
  isOpen,
  onClose,
}) => {
  const { showAlert } = useDialog();
  const [format, setFormat] = useState<'wav' | 'mp3'>('wav');
  const [exportType, setExportType] = useState<'master' | 'stems'>('master');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('Processando via OfflineAudioContext...');
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [cloudUrl, setCloudUrl] = useState<string | null>(null);
  const [exportedFileName, setExportedFileName] = useState('');

  if (!isOpen) return null;

  const handleStartExport = async () => {
    setIsExporting(true);
    setProgress(0);
    setStatusMessage('Renderizando áudio master offline...');
    setDownloadUrl(null);
    setCloudUrl(null);

    try {
      // Find duration of longest clip
      const maxTime = Math.max(
        10,
        ...tracks.flatMap((t) => t.clips.map((c) => c.startTime + c.duration))
      );

      // Render audio offline (incluindo FX Bus e Master Bus)
      const renderedBuffer = await audioEngine.renderProjectOffline(
        tracks,
        maxTime,
        (p) => {
          setProgress(Math.round(p * 50));
        },
        masterPlugins
      );

      let finalBlob: Blob;

      if (format === 'mp3') {
        setStatusMessage('Codificando MP3 320kbps via Web Worker...');
        finalBlob = await encodeAudioBufferToMp3(renderedBuffer, (p) => {
          setProgress(50 + Math.round(p * 50));
        });
      } else {
        setStatusMessage('Gerando cabeçalhos WAV PCM 16-bit...');
        finalBlob = audioEngine.audioBufferToWavBlob(renderedBuffer);
        setProgress(100);
      }

      const url = URL.createObjectURL(finalBlob);
      const filename = `${projectName.toLowerCase().replace(/\s+/g, '_')}_final.${format}`;

      setDownloadUrl(url);
      setExportedFileName(filename);

      // Upload to Supabase Storage in the background
      const uploadedCloudUrl = await uploadAudioToStorage(finalBlob, filename);
      if (uploadedCloudUrl) {
        setCloudUrl(uploadedCloudUrl);
      }
    } catch (err: any) {
      showAlert('Falha na Exportação', `Não foi possível exportar o áudio: ${err.message || err}`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-md animate-in fade-in select-none">
      <div className="bg-zinc-950 border border-zinc-900 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl shadow-black/80 flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-900/60 bg-zinc-950/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-300">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                Bouncing e Exportação de Áudio
              </h3>
              <p className="text-[10px] text-zinc-500 font-mono">
                Renderização digital offline com qualidade de estúdio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Controls */}
        <div className="p-5 space-y-4">
          {/* Format selection */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              Formato de Saída
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFormat('wav')}
                className={`p-3 rounded-xl border text-left flex flex-col transition-all cursor-pointer ${
                  format === 'wav'
                    ? 'bg-zinc-900/40 border-indigo-500/60 text-zinc-100 shadow-sm'
                    : 'bg-zinc-900/20 border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-zinc-200'
                }`}
              >
                <span className="text-xs font-semibold font-mono text-zinc-200">WAV (Sem perdas)</span>
                <span className="text-[10px] text-zinc-500 font-mono mt-0.5">
                  16-bit / 44.1 kHz PCM Áudio Puro
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFormat('mp3')}
                className={`p-3 rounded-xl border text-left flex flex-col transition-all cursor-pointer ${
                  format === 'mp3'
                    ? 'bg-zinc-900/40 border-indigo-500/60 text-zinc-100 shadow-sm'
                    : 'bg-zinc-900/20 border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-zinc-200'
                }`}
              >
                <span className="text-xs font-semibold font-mono text-zinc-200">MP3 (Streaming)</span>
                <span className="text-[10px] text-zinc-500 font-mono mt-0.5">
                  320 kbps Compactado
                </span>
              </button>
            </div>
          </div>

          {/* Mode: Master vs Stems */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              Tipo de Renderização
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setExportType('master')}
                className={`p-3 rounded-xl border text-left flex flex-col transition-all cursor-pointer ${
                  exportType === 'master'
                    ? 'bg-zinc-900/40 border-indigo-500/60 text-zinc-100 shadow-sm'
                    : 'bg-zinc-900/20 border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-zinc-200'
                }`}
              >
                <span className="text-xs font-semibold text-zinc-200">Mix Final Estéreo</span>
                <span className="text-[10px] text-zinc-500 font-mono mt-0.5">
                  Todas as faixas mescladas em 1 arquivo
                </span>
              </button>

              <button
                type="button"
                onClick={() => setExportType('stems')}
                className={`p-3 rounded-xl border text-left flex flex-col transition-all cursor-pointer ${
                  exportType === 'stems'
                    ? 'bg-zinc-900/40 border-indigo-500/60 text-zinc-100 shadow-sm'
                    : 'bg-zinc-900/20 border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-zinc-200'
                }`}
              >
                <span className="text-xs font-semibold text-zinc-200">Stems Individuais</span>
                <span className="text-[10px] text-zinc-500 font-mono mt-0.5">
                  Faixas separadas para mix externa
                </span>
              </button>
            </div>
          </div>

          {/* Progress bar during rendering */}
          {isExporting && (
            <div className="space-y-2 pt-1 animate-in fade-in">
              <div className="flex justify-between text-xs font-mono text-zinc-400">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                  {statusMessage}
                </span>
                <span className="text-zinc-200 font-bold">{progress}%</span>
              </div>
              <div className="w-full h-2 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
                <div
                  className="h-full bg-indigo-500 transition-all duration-150 rounded-full"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Completed Download State */}
          {downloadUrl && !isExporting && (
            <div className="p-3.5 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>Renderização Concluída com Sucesso!</span>
              </div>

              <div className="flex flex-col gap-2">
                <a
                  href={downloadUrl}
                  download={exportedFileName}
                  className="w-full py-2 px-3 rounded-lg font-medium text-xs text-white bg-indigo-600 hover:bg-indigo-500 flex items-center justify-center gap-2 shadow-md shadow-indigo-600/10 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar Arquivo ({exportedFileName})</span>
                </a>

                {cloudUrl && (
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-500 justify-center">
                    <CloudUpload className="w-3 h-3 text-indigo-400" />
                    <span>Cópia salva com segurança no Supabase Storage</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-900/60 bg-zinc-950/40 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            Fechar
          </button>
          {!downloadUrl && (
            <button
              type="button"
              onClick={handleStartExport}
              disabled={isExporting}
              className="px-4 py-1.5 rounded-lg text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 shadow-md shadow-indigo-600/10 flex items-center gap-2 transition-all cursor-pointer"
            >
              <Disc className="w-3.5 h-3.5" />
              <span>Iniciar Bouncing</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
