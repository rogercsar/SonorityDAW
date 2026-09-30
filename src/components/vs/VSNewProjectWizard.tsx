import React, { useState, useCallback, useRef } from 'react';
import { VSProject, VSTrackItem, VSSubTrack, VSSubTrackType } from '../../types/daw';
import { 
  createBlankVSProject, 
  saveVSProject, 
  detectStemType, 
  STEM_TYPE_CONFIG, 
  setVSBufferCache 
} from '../../services/vsProjectService';
import { audioEngine } from '../../services/audioEngine';
import { storeLocalAudio } from '../../services/projectService';
import {
  Upload, GripVertical, Trash2, Music, ChevronRight,
  ChevronLeft, Zap, Clock, Sliders, Check, X, Plus,
  Layers, ChevronDown, ChevronUp, FileAudio, Disc,
  Volume2, Sparkles, FolderUp, ArrowUp, ArrowDown, Folder
} from 'lucide-react';

interface VSNewProjectWizardProps {
  initialProject?: VSProject;
  onSave: (project: VSProject, openInDAW?: boolean) => void;
  onCancel: () => void;
}

type WizardStep = 'name' | 'upload' | 'arrange' | 'settings';

// Helper to recursively extract files from drop events with folder structure
async function getFilesFromDataTransfer(items: DataTransferItemList): Promise<{ folderName: string; file: File }[]> {
  const result: { folderName: string; file: File }[] = [];

  async function traverseEntry(entry: any, currentFolder: string) {
    if (entry.isFile) {
      const file: File = await new Promise((resolve, reject) => {
        entry.file(resolve, reject);
      });
      result.push({ folderName: currentFolder, file });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      const readEntries = (): Promise<any[]> =>
        new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      let allChildren: any[] = [];
      let batch: any[] = [];
      do {
        batch = await readEntries();
        allChildren = allChildren.concat(batch);
      } while (batch.length > 0);

      const folderName = currentFolder ? `${currentFolder} - ${entry.name}` : entry.name;
      for (const child of allChildren) {
        await traverseEntry(child, folderName);
      }
    }
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const entry = (item as any).webkitGetAsEntry ? (item as any).webkitGetAsEntry() : null;
    if (entry) {
      await traverseEntry(entry, '');
    } else {
      const file = item.getAsFile();
      if (file) result.push({ folderName: '', file });
    }
  }
  return result;
}

function groupFilesByFolder(files: File[]): { songName: string; files: File[] }[] {
  const groupsMap = new Map<string, File[]>();
  for (const file of files) {
    const relPath = (file as any).webkitRelativePath || '';
    if (relPath) {
      const parts = relPath.split('/').filter(Boolean);
      const folderName = parts.length >= 2 ? parts[parts.length - 2] : 'Música Multitrack';
      if (!groupsMap.has(folderName)) groupsMap.set(folderName, []);
      groupsMap.get(folderName)!.push(file);
    } else {
      const folderName = 'Música Multitrack';
      if (!groupsMap.has(folderName)) groupsMap.set(folderName, []);
      groupsMap.get(folderName)!.push(file);
    }
  }
  return Array.from(groupsMap.entries()).map(([songName, fList]) => ({ songName, files: fList }));
}

function groupFilesByPrefixPattern(files: File[]): { songName: string; files: File[] }[] {
  const groupsMap = new Map<string, File[]>();
  for (const file of files) {
    const baseName = file.name.replace(/\.[^/.]+$/, '');
    const match1 = baseName.match(/^(\d+[\s._-]+[a-zA-Z0-9\sáéíóúâêîôûãõçÁÉÍÓÚÂÊÎÔÛÃÕÇ]+?)[\s._-]+(click|guia|guide|drums|bateria|baixo|bass|pad|keys|teclado|violao|guitar|voz|vocal|lead|synth|loop|perc|fx|stems?)/i);
    const match2 = baseName.match(/^([a-zA-Z0-9\sáéíóúâêîôûãõçÁÉÍÓÚÂÊÎÔÛÃÕÇ]+?)[\s._-]+(click|guia|guide|drums|bateria|baixo|bass|pad|keys|teclado|violao|guitar|voz|vocal|lead|synth|loop|perc|fx)/i);

    let prefix = '';
    if (match1) {
      prefix = match1[1].trim();
    } else if (match2) {
      prefix = match2[1].trim();
    }

    if (prefix) {
      if (!groupsMap.has(prefix)) groupsMap.set(prefix, []);
      groupsMap.get(prefix)!.push(file);
    }
  }

  if (groupsMap.size >= 2) {
    return Array.from(groupsMap.entries()).map(([songName, fList]) => ({ songName, files: fList }));
  }
  return [];
}

export function VSNewProjectWizard({ initialProject, onSave, onCancel }: VSNewProjectWizardProps) {
  const [step, setStep] = useState<WizardStep>(initialProject ? 'upload' : 'name');
  const [project, setProject] = useState<VSProject>(() => initialProject ? JSON.parse(JSON.stringify(initialProject)) : createBlankVSProject('Novo VS'));
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [openInDAWOnFinish, setOpenInDAWOnFinish] = useState(true);

  // Controle de expansão de músicas multitrack para visualização dos stems
  const [expandedSongIds, setExpandedSongIds] = useState<Record<string, boolean>>({});

  // Modal ou estado para adicionar nova música multitrack
  const [isAddingMultitrackSong, setIsAddingMultitrackSong] = useState(false);
  const [newSongTitle, setNewSongTitle] = useState('');
  const [targetSongIdForStems, setTargetSongIdForStems] = useState<string | null>(null);
  // Modo ativo de upload para dar feedback visual nos botões
  type UploadMode = 'folder' | 'multitrack' | 'stereo' | null;
  const [uploadMode, setUploadMode] = useState<UploadMode>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const stemFileInputRef = useRef<HTMLInputElement>(null);
  const multiSongStemFileInputRef = useRef<HTMLInputElement>(null);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);

  const steps: { id: WizardStep; label: string }[] = [
    { id: 'name', label: 'Nome' },
    { id: 'upload', label: 'Arquivos & Multitrack' },
    { id: 'arrange', label: 'Ordem' },
    { id: 'settings', label: 'Config.' },
  ];
  const stepIndex = steps.findIndex((s) => s.id === step);

  const toggleExpandSong = (id: string) => {
    setExpandedSongIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Helper para decodificar arquivo em AudioBuffer e peaks
  const processAudioFile = async (file: File) => {
    let url = '';
    try {
      url = await storeLocalAudio(file);
    } catch {
      url = URL.createObjectURL(file);
    }
    const ctx = audioEngine.getContext();
    const arrayBuf = await file.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arrayBuf);
    const peaks = audioEngine.extractPeaks(audioBuf, 400);
    return { url, audioBuf, peaks, duration: audioBuf.duration };
  };

  // 1. Upload de Músicas em modo Playback Simples (1 arquivo por música)
  const handleSingleFilesDrop = useCallback(
    async (files: File[]) => {
      setIsUploading(true);
      setUploadError(null);
      const audioFiles = files.filter((f) => f.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a|aiff)$/i.test(f.name));
      if (audioFiles.length === 0) {
        setUploadError('Nenhum arquivo de áudio válido encontrado.');
        setIsUploading(false);
        return;
      }

      const newItems: VSTrackItem[] = [];
      for (const file of audioFiles) {
        try {
          const { url, audioBuf, duration } = await processAudioFile(file);
          const trackId = `vst-${Date.now()}-${Math.random().toString(36).slice(2)}`;
          setVSBufferCache(trackId, audioBuf);

          newItems.push({
            id: trackId,
            name: file.name.replace(/\.[^/.]+$/, ''),
            originalFileName: file.name,
            isMultitrack: false,
            audioUrl: url,
            audioBuffer: audioBuf,
            duration,
            bpm: undefined,
            key: undefined,
            order: project.tracks.length + newItems.length,
          });
        } catch (err: any) {
          console.warn('Erro ao decodificar áudio:', file.name, err);
        }
      }

      setProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks, ...newItems],
      }));
      setIsUploading(false);
    },
    [project.tracks.length]
  );

  // 2. Upload de Múltiplos Stems para uma NOVA Música Multitrack (com suporte a sequência contínua)
  const handleCreateMultitrackSong = async (files: File[], keepOpen = false) => {
    setIsUploading(true);
    setUploadError(null);
    const audioFiles = files.filter((f) => f.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a|aiff)$/i.test(f.name));
    if (audioFiles.length === 0) {
      setUploadError('Selecione pelo menos um arquivo de áudio para os stems.');
      setIsUploading(false);
      return;
    }

    const currentCount = project.tracks.length;
    const songId = `vst-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const songName = newSongTitle.trim() || `Música ${currentCount + 1} (Multitrack)`;

    setUploadProgressText(`Processando "${songName}" (${audioFiles.length} stems)...`);

    const stems: VSSubTrack[] = [];
    let maxDuration = 0;

    for (let i = 0; i < audioFiles.length; i++) {
      const file = audioFiles[i];
      try {
        setUploadProgressText(`Decodificando ${i + 1}/${audioFiles.length}: ${file.name}...`);
        const { url, audioBuf, peaks, duration } = await processAudioFile(file);
        const stemId = `stem-${Date.now()}-${i}-${Math.random().toString(36).slice(2)}`;
        setVSBufferCache(stemId, audioBuf);

        const stemName = file.name.replace(/\.[^/.]+$/, '');
        const stemType = detectStemType(stemName);
        const config = STEM_TYPE_CONFIG[stemType];

        if (duration > maxDuration) maxDuration = duration;

        stems.push({
          id: stemId,
          name: stemName,
          originalFileName: file.name,
          audioUrl: url,
          audioBuffer: audioBuf,
          duration,
          peaks,
          type: stemType,
          color: config.color,
          volume: 1.0,
          pan: config.defaultPan,
          isMuted: false,
          isSoloed: false,
        });
      } catch (err: any) {
        console.warn('Erro ao processar stem:', file.name, err);
      }
    }

    if (stems.length > 0) {
      const newSongItem: VSTrackItem = {
        id: songId,
        name: songName,
        originalFileName: files[0].name,
        isMultitrack: true,
        stems,
        duration: maxDuration,
        order: currentCount,
      };

      setProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks, newSongItem],
      }));
      setExpandedSongIds((prev) => ({ ...prev, [songId]: true }));

      if (keepOpen) {
        // Prepara título para a próxima música em sequência
        setNewSongTitle(`Música ${currentCount + 2}`);
        if (multiSongStemFileInputRef.current) {
          multiSongStemFileInputRef.current.value = '';
        }
      } else {
        setIsAddingMultitrackSong(false);
        setNewSongTitle('');
      }
    }

    setUploadProgressText(null);
    setIsUploading(false);
  };

  // 3. Importar Múltiplas Músicas Multitrack em Lote (por Pastas ou Prefixos)
  const handleImportMultipleMultitrackSongs = async (groupedSongs: { songName: string; files: File[] }[]) => {
    if (!groupedSongs || groupedSongs.length === 0) return;
    setIsUploading(true);
    setUploadError(null);

    const newTracks: VSTrackItem[] = [];
    let orderCounter = project.tracks.length;

    for (let sIdx = 0; sIdx < groupedSongs.length; sIdx++) {
      const { songName, files } = groupedSongs[sIdx];
      const audioFiles = files.filter(
        (f) => f.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a|aiff)$/i.test(f.name)
      );
      if (audioFiles.length === 0) continue;

      setUploadProgressText(
        `Importando Música ${sIdx + 1} de ${groupedSongs.length}: "${songName}" (${audioFiles.length} stems)...`
      );

      const songId = `vst-${Date.now()}-${sIdx}-${Math.random().toString(36).slice(2)}`;
      const stems: VSSubTrack[] = [];
      let maxDuration = 0;

      for (let fIdx = 0; fIdx < audioFiles.length; fIdx++) {
        const file = audioFiles[fIdx];
        try {
          const { url, audioBuf, peaks, duration } = await processAudioFile(file);
          const stemId = `stem-${Date.now()}-${sIdx}-${fIdx}-${Math.random().toString(36).slice(2)}`;
          setVSBufferCache(stemId, audioBuf);

          const stemName = file.name.replace(/\.[^/.]+$/, '');
          const stemType = detectStemType(stemName);
          const config = STEM_TYPE_CONFIG[stemType];

          if (duration > maxDuration) maxDuration = duration;

          stems.push({
            id: stemId,
            name: stemName,
            originalFileName: file.name,
            audioUrl: url,
            audioBuffer: audioBuf,
            duration,
            peaks,
            type: stemType,
            color: config.color,
            volume: 1.0,
            pan: config.defaultPan,
            isMuted: false,
            isSoloed: false,
          });
        } catch (err) {
          console.warn('Erro ao decodificar:', file.name, err);
        }
      }

      if (stems.length > 0) {
        newTracks.push({
          id: songId,
          name: songName,
          originalFileName: audioFiles[0].name,
          isMultitrack: true,
          stems,
          duration: maxDuration,
          order: orderCounter++,
        });
      }
    }

    if (newTracks.length > 0) {
      setProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks, ...newTracks],
      }));
      const newExpanded: Record<string, boolean> = {};
      newTracks.forEach((t) => {
        newExpanded[t.id] = true;
      });
      setExpandedSongIds((prev) => ({ ...prev, ...newExpanded }));
    }

    setUploadProgressText(null);
    setIsUploading(false);
  };

  const handleFolderSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      const groups = groupFilesByFolder(files);
      if (groups.length > 0) {
        await handleImportMultipleMultitrackSongs(groups);
      }
    }
    e.target.value = '';
  };

  const handleMoveSong = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= project.tracks.length) return;
    const reordered = [...project.tracks];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setProject((prev) => ({
      ...prev,
      tracks: reordered.map((t, i) => ({ ...t, order: i })),
    }));
  };

  // 3. Adicionar Stems a uma música existente
  const handleAddStemsToExistingSong = async (songId: string, files: File[]) => {
    setIsUploading(true);
    const audioFiles = files.filter((f) => f.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a|aiff)$/i.test(f.name));
    if (audioFiles.length === 0) {
      setIsUploading(false);
      return;
    }

    const newStems: VSSubTrack[] = [];
    let longestDuration = 0;

    for (const file of audioFiles) {
      try {
        const { url, audioBuf, peaks, duration } = await processAudioFile(file);
        const stemId = `stem-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        setVSBufferCache(stemId, audioBuf);

        const stemName = file.name.replace(/\.[^/.]+$/, '');
        const stemType = detectStemType(stemName);
        const config = STEM_TYPE_CONFIG[stemType];

        if (duration > longestDuration) longestDuration = duration;

        newStems.push({
          id: stemId,
          name: stemName,
          originalFileName: file.name,
          audioUrl: url,
          audioBuffer: audioBuf,
          duration,
          peaks,
          type: stemType,
          color: config.color,
          volume: 1.0,
          pan: config.defaultPan,
          isMuted: false,
          isSoloed: false,
        });
      } catch (err) {
        console.warn('Erro no stem:', file.name, err);
      }
    }

    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((song) => {
        if (song.id !== songId) return song;
        const currentStems = song.stems || [];
        const combined = [...currentStems, ...newStems];
        const maxDur = Math.max(song.duration || 0, longestDuration);
        return {
          ...song,
          isMultitrack: true,
          stems: combined,
          duration: maxDur,
        };
      }),
    }));

    setExpandedSongIds((prev) => ({ ...prev, [songId]: true }));
    setIsUploading(false);
    setTargetSongIdForStems(null);
  };

  // Converter uma faixa estéreo existente em multitrack
  const handleConvertToMultitrack = (songId: string) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((song) => {
        if (song.id !== songId) return song;
        const existingStem: VSSubTrack = {
          id: `stem-${Date.now()}`,
          name: song.name,
          originalFileName: song.originalFileName,
          audioUrl: song.audioUrl,
          audioBuffer: song.audioBuffer,
          duration: song.duration,
          type: 'other',
          color: '#8b5cf6',
          volume: 1.0,
          pan: 0,
        };
        return {
          ...song,
          isMultitrack: true,
          stems: song.stems && song.stems.length > 0 ? song.stems : [existingStem],
        };
      }),
    }));
    setExpandedSongIds((prev) => ({ ...prev, [songId]: true }));
  };

  // Remover um stem individual de uma música multitrack
  const handleRemoveStem = (songId: string, stemId: string) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((song) => {
        if (song.id !== songId) return song;
        const filtered = (song.stems || []).filter((s) => s.id !== stemId);
        return {
          ...song,
          stems: filtered,
          isMultitrack: filtered.length > 0,
        };
      }),
    }));
  };

  // Alterar categoria/tipo do stem
  const handleChangeStemType = (songId: string, stemId: string, newType: VSSubTrackType) => {
    const config = STEM_TYPE_CONFIG[newType];
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((song) => {
        if (song.id !== songId) return song;
        return {
          ...song,
          stems: (song.stems || []).map((s) => {
            if (s.id !== stemId) return s;
            return {
              ...s,
              type: newType,
              color: config.color,
              pan: config.defaultPan,
            };
          }),
        };
      }),
    }));
  };

  const handleInputFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) handleSingleFilesDrop(Array.from(e.target.files));
  };

  const handleDropZone = async (e: React.DragEvent) => {
    e.preventDefault();
    if (!e.dataTransfer) return;

    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      try {
        const fileEntries = await getFilesFromDataTransfer(e.dataTransfer.items);
        if (fileEntries.length > 0) {
          const hasFolders = fileEntries.some((fe) => fe.folderName);
          if (hasFolders) {
            const groupsMap = new Map<string, File[]>();
            for (const { folderName, file } of fileEntries) {
              const key = folderName || 'Música Multitrack';
              if (!groupsMap.has(key)) groupsMap.set(key, []);
              groupsMap.get(key)!.push(file);
            }
            const groups = Array.from(groupsMap.entries()).map(([songName, files]) => ({ songName, files }));
            await handleImportMultipleMultitrackSongs(groups);
            return;
          }

          const plainFiles = fileEntries.map((fe) => fe.file);
          const detectedGroups = groupFilesByPrefixPattern(plainFiles);
          if (detectedGroups.length > 1) {
            await handleImportMultipleMultitrackSongs(detectedGroups);
            return;
          }

          const isStemKit = plainFiles.some((f) => detectStemType(f.name) !== 'other');
          if (isStemKit && plainFiles.length > 1) {
            await handleCreateMultitrackSong(plainFiles, false);
            return;
          }

          handleSingleFilesDrop(plainFiles);
          return;
        }
      } catch (err) {
        console.warn('Erro ao processar drag & drop:', err);
      }
    }

    if (e.dataTransfer.files) {
      handleSingleFilesDrop(Array.from(e.dataTransfer.files));
    }
  };

  // Drag to reorder songs
  const handleDragStart = (idx: number) => setDraggingIdx(idx);
  const handleDragEnter = (idx: number) => setDragOverIdx(idx);
  const handleDragEnd = () => {
    if (draggingIdx !== null && dragOverIdx !== null && draggingIdx !== dragOverIdx) {
      const reordered = [...project.tracks];
      const [moved] = reordered.splice(draggingIdx, 1);
      reordered.splice(dragOverIdx, 0, moved);
      setProject((prev) => ({
        ...prev,
        tracks: reordered.map((t, i) => ({ ...t, order: i })),
      }));
    }
    setDraggingIdx(null);
    setDragOverIdx(null);
  };

  const handleRemoveTrack = (id: string) => {
    setProject((prev) => ({ ...prev, tracks: prev.tracks.filter((t) => t.id !== id) }));
  };

  const handleUpdateTrackMeta = (id: string, field: 'name' | 'bpm' | 'key', value: any) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === id ? { ...t, [field]: value } : t)),
    }));
  };

  const handleFinish = async () => {
    await saveVSProject(project);
    onSave(project, openInDAWOnFinish);
  };

  const formatDuration = (secs?: number) => {
    if (!secs) return '--:--';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const totalDuration = project.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const totalStemsCount = project.tracks.reduce((acc, t) => acc + (t.stems?.length || 1), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="bg-neutral-900 border border-white/10 rounded-2xl w-full max-w-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-neutral-950">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-violet-600/30">
              <Layers className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-white font-bold text-base">
                {initialProject ? 'Editar Projeto de VS (Virtual Set)' : 'Novo Projeto de VS (Virtual Set)'}
              </h2>
              <p className="text-neutral-400 text-xs">{project.name || 'Sem nome'}</p>
            </div>
          </div>
          <button onClick={onCancel} className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-1 px-6 py-3 border-b border-white/10 bg-neutral-950/50">
          {steps.map((s, i) => (
            <React.Fragment key={s.id}>
              <div
                className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full transition-all ${
                  i < stepIndex
                    ? 'bg-violet-500/20 text-violet-400'
                    : i === stepIndex
                    ? 'bg-violet-600 text-white shadow-md shadow-violet-600/30'
                    : 'text-neutral-500'
                }`}
              >
                {i < stepIndex ? <Check size={11} /> : <span>{i + 1}</span>}
                {s.label}
              </div>
              {i < steps.length - 1 && <div className="flex-1 h-px bg-white/10" />}
            </React.Fragment>
          ))}
        </div>

        {/* Step content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {/* STEP 1: Name */}
          {step === 'name' && (
            <div className="space-y-4 py-2">
              <div>
                <label className="block text-sm text-neutral-300 font-semibold mb-1.5">
                  Nome do Projeto VS
                </label>
                <input
                  id="vs-project-name"
                  className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-3 text-white text-base focus:outline-none focus:border-violet-500 transition-colors"
                  placeholder="Ex: Show Ao Vivo 2025 / Medley de Louvor"
                  value={project.name}
                  onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }))}
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm text-neutral-300 font-semibold mb-1.5">
                  Descrição ou Anotações (Opcional)
                </label>
                <textarea
                  className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-violet-500 transition-colors resize-none"
                  placeholder="Ex: Pistas com Click no fone esquerdo, Guia vocal e Stems separados de bateria, baixo e synths..."
                  rows={3}
                  value={project.description || ''}
                  onChange={(e) => setProject((p) => ({ ...p, description: e.target.value }))}
                />
              </div>

              <div className="bg-violet-500/10 border border-violet-500/20 rounded-xl p-4 flex items-start gap-3 text-xs text-neutral-300">
                <Sparkles className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" />
                <p>
                  No <strong>Modo VS</strong> você pode combinar playbacks estéreo ou carregar conjuntos completos de <strong>multitrack stems</strong> (Click, Guia, Bateria, Baixo, Teclados). Todas as faixas poderão ser tocadas e mixadas diretamente no formato de DAW.
                </p>
              </div>
            </div>
          )}

          {/* STEP 2: Upload & Multitrack Selection */}
          {step === 'upload' && (
            <div className="space-y-5">
              {/* Opções de Adição */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* 1. Importar Pastas Multitrack */}
                <button
                  type="button"
                  onClick={() => {
                    setUploadMode('folder');
                    setIsAddingMultitrackSong(false);
                    folderInputRef.current?.click();
                  }}
                  className={`p-4 rounded-xl border transition-all text-left flex items-start gap-3 group shadow-lg ${
                    uploadMode === 'folder'
                      ? 'border-violet-500 bg-violet-500/20 shadow-violet-500/20 ring-1 ring-violet-500/30'
                      : 'border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 shadow-violet-500/10'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center shrink-0 shadow-md">
                    <FolderUp className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="text-sm font-bold text-white">Importar Pastas de Músicas</h4>
                      <span className="text-[9px] bg-violet-500 text-white px-1.5 py-0.2 rounded font-mono uppercase font-bold">Lote</span>
                    </div>
                    <p className="text-xs text-violet-300/80 mt-1 leading-snug">
                      Selecione a pasta do show (cada subpasta vira uma música com seus stems em sequência)
                    </p>
                  </div>
                </button>

                {/* 2. Adicionar Músicas Multitrack em Sequência */}
                <button
                  type="button"
                  onClick={() => {
                    setUploadMode('multitrack');
                    setNewSongTitle(`Música ${project.tracks.length + 1}`);
                    setIsAddingMultitrackSong(true);
                  }}
                  className={`p-4 rounded-xl border transition-all text-left flex items-start gap-3 group ${
                    uploadMode === 'multitrack' || isAddingMultitrackSong
                      ? 'border-violet-500 bg-violet-500/15 ring-1 ring-violet-500/30'
                      : 'border-white/15 bg-white/5 hover:bg-violet-500/10 hover:border-violet-500/50'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    uploadMode === 'multitrack' || isAddingMultitrackSong ? 'bg-violet-600' : 'bg-neutral-800 group-hover:bg-violet-600'
                  }`}>
                    <Layers className={`w-4 h-4 transition-colors ${
                      uploadMode === 'multitrack' || isAddingMultitrackSong ? 'text-white' : 'text-violet-400 group-hover:text-white'
                    }`} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className={`text-sm font-semibold transition-colors ${
                        uploadMode === 'multitrack' || isAddingMultitrackSong ? 'text-violet-300' : 'text-white group-hover:text-violet-300'
                      }`}>+ Multitracks na Sequência</h4>
                      <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono uppercase transition-colors ${
                        uploadMode === 'multitrack' || isAddingMultitrackSong
                          ? 'bg-violet-500 text-white'
                          : 'bg-neutral-700 text-neutral-300 group-hover:bg-violet-500 group-hover:text-white'
                      }`}>Stems</span>
                    </div>
                    <p className="text-xs text-neutral-400 mt-1 leading-snug">
                      Adicione música #1, #2, #3... em fluxo contínuo com múltiplos stems por faixa
                    </p>
                  </div>
                </button>

                {/* 3. Playbacks Estéreo */}
                <button
                  type="button"
                  onClick={() => {
                    setUploadMode('stereo');
                    setIsAddingMultitrackSong(false);
                    // fileInputRef always mounted below; safe to click
                    setTimeout(() => fileInputRef.current?.click(), 0);
                  }}
                  className={`p-4 rounded-xl border transition-all text-left flex items-start gap-3 group ${
                    uploadMode === 'stereo'
                      ? 'border-violet-500 bg-violet-500/15 ring-1 ring-violet-500/30'
                      : 'border-white/15 bg-white/5 hover:bg-violet-500/10 hover:border-violet-500/50'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    uploadMode === 'stereo' ? 'bg-violet-600' : 'bg-neutral-800 group-hover:bg-violet-600'
                  }`}>
                    <FileAudio className={`w-4 h-4 transition-colors ${
                      uploadMode === 'stereo' ? 'text-white' : 'text-violet-400 group-hover:text-white'
                    }`} />
                  </div>
                  <div className="min-w-0">
                    <h4 className={`text-sm font-semibold transition-colors ${
                      uploadMode === 'stereo' ? 'text-violet-300' : 'text-white group-hover:text-violet-300'
                    }`}>Playbacks Estéreo</h4>
                    <p className="text-xs text-neutral-400 mt-1 leading-snug">
                      1 arquivo único por música (MP3, WAV ou áudio único)
                    </p>
                  </div>
                </button>
              </div>

              {/* Modal Inline: Adicionar Música Multitrack com múltiplos arquivos e suporte a sequência */}
              {isAddingMultitrackSong && (
                <div className="bg-neutral-950 border border-violet-500/60 rounded-2xl p-5 space-y-4 animate-in fade-in shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-md bg-violet-600 flex items-center justify-center">
                        <Layers className="w-3.5 h-3.5 text-white" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          Adicionar Música Multitrack #{project.tracks.length + 1}
                        </h4>
                        <p className="text-[11px] text-violet-300">
                          Configure o título e selecione todos os stems desta música na sequência
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAddingMultitrackSong(false)}
                      className="p-1 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition-colors"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      Título da Música #{project.tracks.length + 1}
                    </label>
                    <input
                      type="text"
                      placeholder={`Ex: Música ${project.tracks.length + 1} - Grandioso És Tu`}
                      value={newSongTitle}
                      onChange={(e) => setNewSongTitle(e.target.value)}
                      className="w-full bg-white/5 border border-white/20 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500 transition-colors"
                    />
                  </div>

                  <div
                    onClick={() => multiSongStemFileInputRef.current?.click()}
                    className="border-2 border-dashed border-violet-500/50 rounded-xl p-6 text-center hover:bg-violet-500/10 transition-all cursor-pointer group bg-violet-500/5"
                  >
                    <Upload className="w-7 h-7 mx-auto mb-2 text-violet-400 group-hover:scale-110 transition-transform" />
                    <p className="text-sm font-semibold text-white">
                      Clique para selecionar todos os stems desta música
                    </p>
                    <p className="text-xs text-neutral-400 mt-1">
                      Selecione arquivos simultâneos: Click.wav, Guia.wav, Bateria.wav, Baixo.wav, Teclas.wav...
                    </p>
                    <input
                      ref={multiSongStemFileInputRef}
                      type="file"
                      multiple
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          handleCreateMultitrackSong(Array.from(e.target.files), true);
                        }
                      }}
                    />
                  </div>

                  {/* Dica e Atalho de Pastas */}
                  <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                    <span className="text-neutral-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                      Ao selecionar os stems, a música é adicionada e o assistente avança automaticamente para a próxima!
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsAddingMultitrackSong(false)}
                      className="text-violet-400 hover:text-white font-medium transition-colors ml-2"
                    >
                      Concluir Sequência
                    </button>
                  </div>
                </div>
              )}

              {/* Zona de Drop Principal para Arquivos Gerais e Pastas */}
              {!isAddingMultitrackSong && (
                <div
                  onDrop={handleDropZone}
                  onDragOver={(e) => e.preventDefault()}
                  className="border-2 border-dashed border-white/20 rounded-2xl p-8 text-center hover:border-violet-500/60 hover:bg-violet-500/5 transition-all cursor-pointer group"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={28} className="mx-auto mb-2 text-neutral-500 group-hover:text-violet-400 transition-colors" />
                  <p className="text-sm text-neutral-300 font-medium">
                    Arraste pastas de músicas ou arquivos de áudio para cá
                  </p>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Solte pastas inteiras de multitracks ou arquivos MP3, WAV, OGG, FLAC
                  </p>
                </div>
              )}
              {/* Hidden file inputs – always mounted so refs remain valid regardless of panel state */}
              <input
                ref={fileInputRef}
                id="vs-file-input"
                type="file"
                multiple
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleSingleFilesDrop(Array.from(e.target.files));
                  e.target.value = '';
                }}
              />

              {/* Loading & Erros */}
              {isUploading && (
                <div className="flex items-center justify-center gap-2 p-3 bg-violet-500/10 border border-violet-500/30 rounded-xl text-sm text-violet-300">
                  <div className="animate-spin w-4 h-4 border-2 border-violet-400 border-t-transparent rounded-full" />
                  <span>{uploadProgressText || 'Decodificando pistas de áudio e calculando waveforms...'}</span>
                </div>
              )}
              {uploadError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-sm text-rose-400">
                  {uploadError}
                </div>
              )}

              {/* Lista de Músicas no Projeto */}
              {project.tracks.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">
                      Músicas do Setlist em Sequência ({project.tracks.length}) • Total de Pistas: {totalStemsCount}
                    </p>
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1 font-semibold transition-colors"
                    >
                      <FolderUp size={13} /> + Importar Mais Pastas
                    </button>
                  </div>

                  <div className="space-y-3">
                    {project.tracks.map((song, songIdx) => {
                      const isExpanded = Boolean(expandedSongIds[song.id]);
                      const stemsCount = song.stems?.length || 1;

                      return (
                        <div
                          key={song.id}
                          className="bg-neutral-950 border border-white/10 rounded-xl overflow-hidden transition-all shadow-md"
                        >
                          {/* Song Header Card */}
                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="text-xs font-mono font-bold text-violet-400 bg-violet-500/10 border border-violet-500/30 px-2 py-0.5 rounded text-center">
                                #{songIdx + 1}
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <input
                                    value={song.name}
                                    onChange={(e) => handleUpdateTrackMeta(song.id, 'name', e.target.value)}
                                    className="bg-transparent text-sm font-semibold text-white focus:outline-none focus:bg-white/10 rounded px-1.5 py-0.5 truncate"
                                  />
                                  {song.isMultitrack ? (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/40 shrink-0">
                                      Multitrack ({stemsCount} stems)
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400 border border-neutral-700 shrink-0">
                                      Estéreo
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 text-xs text-neutral-500 mt-0.5 px-1.5">
                                  <span>Duração: {formatDuration(song.duration)}</span>
                                  {/* BPM por música */}
                                  <span className="flex items-center gap-1">
                                    <span className="text-neutral-600">BPM:</span>
                                    <input
                                      type="number"
                                      min={40}
                                      max={300}
                                      placeholder="—"
                                      value={song.bpm ?? ''}
                                      onChange={(e) => handleUpdateTrackMeta(song.id, 'bpm', e.target.value ? Number(e.target.value) : undefined)}
                                      className="w-14 bg-white/10 border border-white/15 rounded px-1.5 py-0.5 text-white text-[11px] text-center focus:outline-none focus:border-violet-500 transition-colors"
                                    />
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Actions on song */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              {/* Reorder Buttons */}
                              <div className="flex items-center bg-white/5 rounded-lg border border-white/10 p-0.5 mr-1">
                                <button
                                  type="button"
                                  disabled={songIdx === 0}
                                  onClick={() => handleMoveSong(songIdx, -1)}
                                  className="p-1 text-neutral-400 hover:text-white disabled:opacity-20 disabled:hover:text-neutral-400 transition-colors"
                                  title="Mover para cima na sequência"
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  disabled={songIdx === project.tracks.length - 1}
                                  onClick={() => handleMoveSong(songIdx, 1)}
                                  className="p-1 text-neutral-400 hover:text-white disabled:opacity-20 disabled:hover:text-neutral-400 transition-colors"
                                  title="Mover para baixo na sequência"
                                >
                                  <ArrowDown size={13} />
                                </button>
                              </div>

                              {!song.isMultitrack && (
                                <button
                                  type="button"
                                  onClick={() => handleConvertToMultitrack(song.id)}
                                  className="text-xs text-violet-400 hover:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 px-2.5 py-1.5 rounded-lg border border-violet-500/30 transition-colors flex items-center gap-1.5"
                                  title="Permitir adicionar múltiplos stems para esta música"
                                >
                                  <Layers size={13} />
                                  <span>Tornar Multitrack</span>
                                </button>
                              )}

                              {song.isMultitrack && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpandSong(song.id)}
                                  className="text-xs text-neutral-300 hover:text-white bg-white/5 hover:bg-white/10 px-2.5 py-1.5 rounded-lg border border-white/10 transition-colors flex items-center gap-1.5"
                                >
                                  <span>{isExpanded ? 'Recolher Pistas' : 'Ver Pistas'}</span>
                                  {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleRemoveTrack(song.id)}
                                className="p-1.5 text-neutral-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                                title="Excluir música"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>

                          {/* Accordion: Pistas / Stems Individuais */}
                          {song.isMultitrack && isExpanded && (
                            <div className="bg-neutral-900/90 border-t border-white/10 p-3 space-y-2">
                              <div className="flex items-center justify-between text-xs text-neutral-400 pb-1 px-1">
                                <span>Pistas de Áudio Carregadas ({song.stems?.length || 0})</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTargetSongIdForStems(song.id);
                                    stemFileInputRef.current?.click();
                                  }}
                                  className="text-violet-400 hover:text-violet-300 flex items-center gap-1 font-semibold"
                                >
                                  <Plus size={13} /> Adicionar mais stems
                                </button>
                              </div>

                              <div className="space-y-1.5">
                                {song.stems?.map((stem) => {
                                  const stemType = stem.type || 'other';
                                  const config = STEM_TYPE_CONFIG[stemType] || STEM_TYPE_CONFIG.other;

                                  return (
                                    <div
                                      key={stem.id}
                                      className="flex items-center justify-between gap-3 bg-neutral-950/80 border border-white/5 rounded-lg px-3 py-2 text-xs"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                        <div
                                          className="w-2.5 h-2.5 rounded-full shrink-0"
                                          style={{ backgroundColor: config.color }}
                                        />
                                        <span className="text-white font-medium truncate">
                                          {stem.name}
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-2 shrink-0">
                                        {/* Seletor de Tipo de Stem */}
                                        <select
                                          value={stemType}
                                          onChange={(e) => handleChangeStemType(song.id, stem.id, e.target.value as VSSubTrackType)}
                                          className="bg-white/10 text-neutral-300 text-[11px] rounded px-2 py-1 border border-white/10 focus:outline-none"
                                        >
                                          {Object.entries(STEM_TYPE_CONFIG).map(([key, val]) => (
                                            <option key={key} value={key} className="bg-neutral-900 text-white">
                                              {val.label}
                                            </option>
                                          ))}
                                        </select>

                                        <span className="text-neutral-500 font-mono text-[11px]">
                                          {formatDuration(stem.duration)}
                                        </span>

                                        <button
                                          type="button"
                                          onClick={() => handleRemoveStem(song.id, stem.id)}
                                          className="text-neutral-500 hover:text-rose-400 transition-colors p-1"
                                          title="Remover stem"
                                        >
                                          <X size={13} />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Input escondido para selecionar pastas completas de músicas multitrack */}
              <input
                ref={folderInputRef}
                type="file"
                {...({ webkitdirectory: '', directory: '' } as any)}
                multiple
                className="hidden"
                onChange={handleFolderSelect}
              />

              {/* Input escondido para adicionar stems a música existente */}
              <input
                ref={stemFileInputRef}
                type="file"
                multiple
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  if (targetSongIdForStems && e.target.files && e.target.files.length > 0) {
                    handleAddStemsToExistingSong(targetSongIdForStems, Array.from(e.target.files));
                  }
                }}
              />
            </div>
          )}

          {/* STEP 3: Arrange */}
          {step === 'arrange' && (
            <div className="space-y-3">
              <p className="text-xs text-neutral-400">
                Arraste as músicas para definir a ordem do seu repertório no setlist.
              </p>
              {project.tracks.length === 0 ? (
                <p className="text-sm text-neutral-500 text-center py-8">
                  Nenhum arquivo adicionado ainda.
                </p>
              ) : (
                <div className="space-y-2">
                  {project.tracks.map((t, i) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => handleDragStart(i)}
                      onDragEnter={() => handleDragEnter(i)}
                      onDragEnd={handleDragEnd}
                      onDragOver={(e) => e.preventDefault()}
                      className={`flex items-center gap-3 bg-white/5 border rounded-xl px-3.5 py-3 transition-all ${
                        dragOverIdx === i ? 'border-violet-500 bg-violet-500/10' : 'border-white/10'
                      } ${draggingIdx === i ? 'opacity-40' : ''}`}
                    >
                      <GripVertical size={16} className="text-neutral-500 cursor-grab shrink-0" />
                      <span className="text-xs text-neutral-500 w-5 text-center font-mono">
                        {i + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <input
                          className="w-full bg-transparent text-sm text-white font-medium focus:outline-none"
                          value={t.name}
                          onChange={(e) => handleUpdateTrackMeta(t.id, 'name', e.target.value)}
                        />
                        <div className="flex items-center gap-3 text-[11px] text-neutral-500 mt-0.5">
                          <span>{t.isMultitrack ? `${t.stems?.length || 0} stems multitrack` : 'Áudio Estéreo'}</span>
                          <span>•</span>
                          <span>{formatDuration(t.duration)}</span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleRemoveTrack(t.id)}
                        className="text-neutral-500 hover:text-rose-400 transition-colors shrink-0 p-1"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 text-xs text-neutral-400 border-t border-white/10">
                <div className="flex items-center gap-2">
                  <Clock size={13} />
                  <span>Duração total do show:</span>
                  <span className="text-white font-mono font-semibold">{formatDuration(totalDuration)}</span>
                </div>
                <div>
                  Total de pistas na DAW: <span className="text-violet-400 font-bold">{totalStemsCount}</span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Settings & Output Target */}
          {step === 'settings' && (
            <div className="space-y-5">
              <div>
                <label className="block text-sm text-neutral-300 font-medium mb-2">
                  <Sliders size={14} className="inline mr-1.5 text-violet-400" />
                  Crossfade entre músicas (segundos)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.5}
                    value={project.crossfadeDuration}
                    onChange={(e) => setProject((p) => ({ ...p, crossfadeDuration: Number(e.target.value) }))}
                    className="flex-1 accent-violet-500"
                  />
                  <span className="text-white font-mono text-sm w-12 text-right">
                    {project.crossfadeDuration}s
                  </span>
                </div>
                <p className="text-xs text-neutral-500 mt-1">Tempo de transição suave entre o término de uma música e o início da próxima.</p>
              </div>

              <div>
                <label className="block text-sm text-neutral-300 font-medium mb-2">
                  <Zap size={14} className="inline mr-1.5 text-cyan-400" />
                  BPM Master (Metrônomo padrão)
                </label>
                <input
                  type="number"
                  min={40}
                  max={260}
                  placeholder="Ex: 120"
                  value={project.masterBpm || ''}
                  onChange={(e) =>
                    setProject((p) => ({ ...p, masterBpm: e.target.value ? Number(e.target.value) : undefined }))
                  }
                  className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-violet-500 transition-colors"
                />
              </div>

              {/* Opção para abrir direto na DAW */}
              <div className="p-4 rounded-xl border border-violet-500/30 bg-violet-500/10 flex items-center justify-between">
                <div className="space-y-0.5">
                  <span className="text-sm font-semibold text-white flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-violet-400" />
                    Abrir no Formato de DAW com as tracks carregadas na pista
                  </span>
                  <p className="text-xs text-neutral-400">
                    Abre a workstation com timeline multitrack, waveforms, mixers e plugins prontos para tocar.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={openInDAWOnFinish}
                  onChange={(e) => setOpenInDAWOnFinish(e.target.checked)}
                  className="w-5 h-5 accent-violet-600 rounded cursor-pointer"
                />
              </div>

              {/* Resumo */}
              <div className="bg-neutral-950 border border-white/10 rounded-xl p-4 text-xs space-y-1.5">
                <p className="text-violet-300 font-bold mb-1 text-sm">Resumo da Configuração</p>
                <p className="text-neutral-400">🎵 Músicas no setlist: <span className="text-white font-semibold">{project.tracks.length}</span></p>
                <p className="text-neutral-400">🎛 Total de Pistas/Stems: <span className="text-white font-semibold">{totalStemsCount}</span></p>
                <p className="text-neutral-400">⏱ Tempo total: <span className="text-white font-mono font-semibold">{formatDuration(totalDuration)}</span></p>
                <p className="text-neutral-400">🥁 BPM Master: <span className="text-white font-semibold">{project.masterBpm || 120}</span></p>
              </div>
            </div>
          )}
        </div>

        {/* Footer nav */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-white/10 bg-neutral-950">
          <button
            onClick={() => {
              if (stepIndex === 0) onCancel();
              else setStep(steps[stepIndex - 1].id);
            }}
            className="flex items-center gap-1.5 text-sm text-neutral-400 hover:text-white transition-colors"
          >
            <ChevronLeft size={16} />
            {stepIndex === 0 ? 'Cancelar' : 'Voltar'}
          </button>

          {stepIndex < steps.length - 1 ? (
            <button
              onClick={() => setStep(steps[stepIndex + 1].id)}
              disabled={step === 'name' && !project.name.trim()}
              className="flex items-center gap-1.5 text-sm bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl font-medium transition-colors shadow-lg shadow-violet-600/20"
            >
              Próximo <ChevronRight size={16} />
            </button>
          ) : (
            <button
              onClick={handleFinish}
              disabled={project.tracks.length === 0}
              className="flex items-center gap-1.5 text-sm bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl font-medium transition-colors shadow-lg shadow-emerald-600/20"
            >
              <Check size={16} /> Criar Projeto VS
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
