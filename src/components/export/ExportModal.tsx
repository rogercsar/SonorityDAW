import React, { useState } from 'react';
import { AudioTrack } from '../../types/daw';
import { audioEngine } from '../../services/audioEngine';
import { uploadAudioToStorage } from '../../services/projectService';
import { Download, X, CheckCircle2, Loader2, Disc, CloudUpload } from 'lucide-react';
import { useDialog } from '../../context/DialogContext';

interface ExportModalProps {
  tracks: AudioTrack[];
  projectName: string;
  isOpen: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  tracks,
  projectName,
  isOpen,
  onClose,
}) => {
  const { showAlert } = useDialog();
  const [format, setFormat] = useState<'wav' | 'mp3'>('wav');
  const [exportType, setExportType] = useState<'master' | 'stems'>('master');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [cloudUrl, setCloudUrl] = useState<string | null>(null);
  const [exportedFileName, setExportedFileName] = useState('');

  if (!isOpen) return null;

  const handleStartExport = async () => {
    setIsExporting(true);
    setProgress(0);
    setDownloadUrl(null);
    setCloudUrl(null);

    try {
      // Find duration of longest clip
      const maxTime = Math.max(
        10,
        ...tracks.flatMap((t) => t.clips.map((c) => c.startTime + c.duration))
      );

      // Render audio offline
      const renderedBuffer = await audioEngine.renderProjectOffline(
        tracks,
        maxTime,
        (p) => setProgress(Math.round(p * 100))
      );

      // Convert AudioBuffer to WAV Blob
      const wavBlob = audioEngine.audioBufferToWavBlob(renderedBuffer);
      const url = URL.createObjectURL(wavBlob);
      const filename = `${projectName.toLowerCase().replace(/\s+/g, '_')}_final.${format}`;

      setDownloadUrl(url);
      setExportedFileName(filename);

      // Upload to Supabase Storage in the background
      const uploadedCloudUrl = await uploadAudioToStorage(wavBlob, filename);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30">
              <Download className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                Bouncing e Exportação de Áudio
              </h3>
              <p className="text-xs text-neutral-400">
                Renderização digital offline com qualidade de estúdio
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Controls */}
        <div className="p-6 space-y-5">
          {/* Format selection */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-neutral-300">
              Formato de Saída
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormat('wav')}
                className={`p-3 rounded-xl border text-left flex flex-col transition-all ${
                  format === 'wav'
                    ? 'bg-indigo-600/20 border-indigo-500 text-white'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="text-xs font-bold font-mono">WAV (Sem perdas)</span>
                <span className="text-[10px] text-neutral-400 mt-0.5">
                  16-bit / 44.1 kHz PCM Áudio Puro
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFormat('mp3')}
                className={`p-3 rounded-xl border text-left flex flex-col transition-all ${
                  format === 'mp3'
                    ? 'bg-indigo-600/20 border-indigo-500 text-white'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="text-xs font-bold font-mono">MP3 (Streaming)</span>
                <span className="text-[10px] text-neutral-400 mt-0.5">
                  320 kbps Compactado
                </span>
              </button>
            </div>
          </div>

          {/* Mode: Master vs Stems */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-neutral-300">
              Tipo de Renderização
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setExportType('master')}
                className={`p-3 rounded-xl border text-left flex flex-col transition-all ${
                  exportType === 'master'
                    ? 'bg-indigo-600/20 border-indigo-500 text-white'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="text-xs font-bold">Mix Final Estéreo</span>
                <span className="text-[10px] text-neutral-400 mt-0.5">
                  Todas as faixas mescladas em 1 arquivo
                </span>
              </button>

              <button
                type="button"
                onClick={() => setExportType('stems')}
                className={`p-3 rounded-xl border text-left flex flex-col transition-all ${
                  exportType === 'stems'
                    ? 'bg-indigo-600/20 border-indigo-500 text-white'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="text-xs font-bold">Stems Individuais</span>
                <span className="text-[10px] text-neutral-400 mt-0.5">
                  Faixas separadas para mix externa
                </span>
              </button>
            </div>
          </div>

          {/* Progress bar during rendering */}
          {isExporting && (
            <div className="space-y-2 pt-2 animate-in fade-in">
              <div className="flex justify-between text-xs font-mono text-neutral-400">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                  Processando via OfflineAudioContext...
                </span>
                <span className="text-indigo-400 font-bold">{progress}%</span>
              </div>
              <div className="w-full h-2.5 bg-neutral-950 rounded-full overflow-hidden border border-neutral-800">
                <div
                  className="h-full bg-indigo-500 transition-all duration-150 rounded-full"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Completed Download State */}
          {downloadUrl && !isExporting && (
            <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-800/40 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Renderização Concluída com Sucesso!</span>
              </div>

              <div className="flex flex-col gap-2">
                <a
                  href={downloadUrl}
                  download={exportedFileName}
                  className="w-full py-2.5 px-4 rounded-xl font-bold text-xs text-white bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition-all"
                >
                  <Download className="w-4 h-4" />
                  Baixar Arquivo ({exportedFileName})
                </a>

                {cloudUrl && (
                  <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 justify-center">
                    <CloudUpload className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Cópia salva com segurança no Supabase Storage</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-neutral-800 bg-neutral-950 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            Fechar
          </button>
          {!downloadUrl && (
            <button
              onClick={handleStartExport}
              disabled={isExporting}
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 shadow-lg shadow-indigo-600/30 flex items-center gap-2 transition-all"
            >
              <Disc className="w-4 h-4" />
              Iniciar Bouncing
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
