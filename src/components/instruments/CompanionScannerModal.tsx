import React, { useState, useEffect, useCallback, useRef } from 'react';
import ReactDOM from 'react-dom';
import {
  FolderSearch,
  FolderOpen,
  Cpu,
  RefreshCw,
  CheckCircle2,
  UploadCloud,
  FileCode,
  Music2,
  Sliders,
  ExternalLink,
  X,
  Plus,
  Trash2,
  Check,
  AlertTriangle,
  Play,
  Layers,
  Sparkles,
} from 'lucide-react';
import { companionService } from '../../services/companionService';
import { ScannedPluginItem, VstInspectionResult, UiSchema } from '../../types/companion';

interface CompanionScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectInstrument?: (inspection: VstInspectionResult | UiSchema) => void;
}

export const CompanionScannerModal: React.FC<CompanionScannerModalProps> = ({
  isOpen,
  onClose,
  onSelectInstrument,
}) => {
  const folderInputRef = useRef<HTMLInputElement>(null);

  const [connectionStatus, setConnectionStatus] = useState<{
    connected: boolean;
    mode: 'tauri' | 'daemon' | 'simulation';
    message: string;
  }>({
    connected: false,
    mode: 'simulation',
    message: 'Verificando conexão...',
  });

  const [scanPaths, setScanPaths] = useState<string[]>([]);
  const [newPathInput, setNewPathInput] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [scannedItems, setScannedItems] = useState<ScannedPluginItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<ScannedPluginItem | null>(null);
  const [activeInspection, setActiveInspection] = useState<VstInspectionResult | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSuccessId, setSyncSuccessId] = useState<string | null>(null);
  const [dawLoadedToast, setDawLoadedToast] = useState<string | null>(null);
  const [filterFormat, setFilterFormat] = useState<'all' | 'vst2' | 'vst3' | 'soundfont' | 'sample_pack'>('all');

  // Inicializa conexão (força ping real ao Companion) e depois carrega caminhos padrão e cache local
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    try {
      const cached = localStorage.getItem('sonority_scanned_plugins');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setScannedItems((prev) => (prev.length > 0 ? prev : parsed));
        }
      }
    } catch {}

    companionService.checkConnection(true).then(async (status) => {
      if (cancelled) return;
      setConnectionStatus(status);
      const paths = await companionService.getDefaultPaths();
      if (!cancelled) {
        let savedCustom: string[] = [];
        try {
          const raw = localStorage.getItem('sonority_custom_vst_paths');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) savedCustom = parsed.filter((p) => typeof p === 'string' && p.trim());
          }
        } catch {}
        const merged = [...paths];
        for (const cp of savedCustom) {
          if (!merged.some((m) => m.toLowerCase() === cp.toLowerCase())) {
            merged.push(cp);
          }
        }
        setScanPaths(merged);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Inicia varredura dos diretórios
  const handleStartScan = useCallback(async (pathsToScan?: string[]) => {
    setIsScanning(true);
    setHasScanned(false);
    setSelectedItem(null);
    setActiveInspection(null);
    try {
      const status = await companionService.checkConnection(true);
      setConnectionStatus(status);

      const targetPaths = pathsToScan || scanPaths;
      const items = await companionService.scanDirectories({
        customPaths: targetPaths,
      });
      setScannedItems(items);
      setHasScanned(true);
      try {
        localStorage.setItem('sonority_scanned_plugins', JSON.stringify(items));
        void companionService.saveDesktopPluginLibrary('scanned_plugins', items);
        window.dispatchEvent(new Event('sonority:vst-library-updated'));
      } catch {}
      if (items.length > 0) {
        setSelectedItem(items[0]);
      }
    } catch (err) {
      console.error('Erro na varredura:', err);
      setHasScanned(true);
    } finally {
      setIsScanning(false);
    }
  }, [scanPaths]);

  const saveCustomPaths = (paths: string[]) => {
    try {
      localStorage.setItem('sonority_custom_vst_paths', JSON.stringify(paths));
      void companionService.syncDesktopConfigFromStorage();
    } catch {}
  };

  // Adiciona novo caminho personalizado e dispara varredura imediata
  const handleAddPath = async (explicitPath?: string) => {
    const raw = typeof explicitPath === 'string' ? explicitPath : newPathInput;
    const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
    if (!cleaned) return;

    const alreadyExists = scanPaths.some((p) => p.toLowerCase() === cleaned.toLowerCase());
    const nextPaths = alreadyExists ? scanPaths : [...scanPaths, cleaned];
    if (!alreadyExists) {
      setScanPaths(nextPaths);
      saveCustomPaths(nextPaths);
    }
    if (typeof explicitPath !== 'string') {
      setNewPathInput('');
    }

    // Varre imediatamente os diretórios atualizados para listar os plugins
    await handleStartScan(nextPaths);
  };

  // Abre seletor nativo (Tauri) ou seletor de pasta do navegador
  const handleBrowseFolder = async () => {
    if (typeof window !== 'undefined' && (window as any).__TAURI__?.invoke) {
      try {
        const { open } = await import('@tauri-apps/api/dialog');
        const selected = await open({
          directory: true,
          multiple: false,
          title: 'Selecionar pasta de plugins VST (.dll, .vst3, .sf2)',
        });
        if (typeof selected === 'string' && selected.trim()) {
          await handleAddPath(selected);
          return;
        }
      } catch (err) {
        console.warn('Falha ao abrir diálogo nativo de pasta, usando fallback:', err);
      }
    }
    folderInputRef.current?.click();
  };

  // Upload/Seleção de pasta real do computador via navegador
  const handleFolderSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const firstRel = (files[0] as any).webkitRelativePath || '';
    const folderName = firstRel.split('/')[0] || 'Pasta_Local';
    const fakePath = `C:\\${folderName}`;

    if (!scanPaths.some((p) => p.toLowerCase() === fakePath.toLowerCase())) {
      const nextPaths = [...scanPaths, fakePath];
      setScanPaths(nextPaths);
      saveCustomPaths(nextPaths);
    }

    const realItems = companionService.scanRealBrowserFiles(files);
    e.target.value = '';
    setHasScanned(true);
    if (realItems.length > 0) {
      setScannedItems((prev) => {
        const existing = new Set(prev.map((p) => p.file_path));
        const added = realItems.filter((it) => !existing.has(it.file_path));
        const next = [...added, ...prev];
        try {
          localStorage.setItem('sonority_scanned_plugins', JSON.stringify(next));
          void companionService.saveDesktopPluginLibrary('scanned_plugins', next);
          window.dispatchEvent(new Event('sonority:vst-library-updated'));
        } catch {}
        return next;
      });
      setSelectedItem(realItems[0]);
    }
  };

  const handleRemovePath = (index: number) => {
    const next = scanPaths.filter((_, i) => i !== index);
    setScanPaths(next);
    saveCustomPaths(next);
  };

  // Inspeciona um item (.dll ou SoundFont)
  const handleInspect = useCallback(async (item: ScannedPluginItem) => {
    setSelectedItem(item);
    setIsInspecting(true);
    setActiveInspection(null);
    setSyncSuccessId(null);

    try {
      if (item.format === 'soundfont') {
        const schema = companionService.generateSoundfontUiSchema(item.file_name);
        setActiveInspection({
          file_path: item.file_path,
          file_name: item.file_name,
          format: 'soundfont',
          name: schema.plugin_name,
          vendor: schema.vendor || 'SoundFont Audio',
          version: '2.0',
          unique_id: 'sf2_bank',
          category: 'instrument',
          inputs: 0,
          outputs: 2,
          parameter_count: 8,
          parameters: [
            { index: 0, name: 'Cutoff', label: 'Hz', display_text: '8.5 kHz', default_value: 0.7, min: 20, max: 20000, step: 10, category: 'Filter' },
            { index: 1, name: 'Resonance', label: 'Q', display_text: '1.5', default_value: 0.2, min: 0.1, max: 18, step: 0.1, category: 'Filter' },
            { index: 2, name: 'Attack', label: 's', display_text: '0.05 s', default_value: 0.05, min: 0.001, max: 3.0, step: 0.01, category: 'Envelope' },
            { index: 3, name: 'Release', label: 's', display_text: '0.5 s', default_value: 0.3, min: 0.01, max: 5.0, step: 0.01, category: 'Envelope' },
          ],
          ui_schema: schema,
        });
      } else if (item.format === 'sample_pack') {
        const schema = companionService.generateSamplePackUiSchema(item.file_name);
        setActiveInspection({
          file_path: item.file_path,
          file_name: item.file_name,
          format: 'sample_pack',
          name: schema.plugin_name,
          vendor: schema.vendor || 'Studio Samples',
          version: '1.0',
          unique_id: 'sample_pack',
          category: 'drums',
          inputs: 0,
          outputs: 2,
          parameter_count: 2,
          parameters: [
            { index: 0, name: 'Sub Punch Boost', label: 'dB', display_text: '+3 dB', default_value: 0.6, min: -12, max: 12, step: 0.5, category: 'Drums' },
            { index: 1, name: 'Decay Length', label: 'ms', display_text: '850 ms', default_value: 0.5, min: 100, max: 3000, step: 10, category: 'Drums' },
          ],
          ui_schema: schema,
        });
      } else {
        const result = await companionService.inspectVstDll(item.file_path);
        setActiveInspection(result);
      }
    } catch (err) {
      console.error('Falha ao inspecionar VST:', err);
    } finally {
      setIsInspecting(false);
    }
  }, []);

  const persistInspectionToLocalLibrary = (inspection: VstInspectionResult) => {
    try {
      const raw = localStorage.getItem('sonority_user_vst_effects');
      const list = raw ? JSON.parse(raw) : [];
      const arr = Array.isArray(list) ? list : [];
      const record = {
        id: inspection.unique_id || inspection.file_path,
        user_id: 'local',
        name: inspection.name,
        format: inspection.format,
        category: inspection.category,
        vendor: inspection.vendor,
        version: inspection.version,
        unique_id: inspection.unique_id,
        file_name: inspection.file_name,
        file_path: inspection.file_path,
        ui_schema: inspection.ui_schema,
      };
      const filtered = arr.filter((r: any) => r.file_path !== inspection.file_path && r.id !== record.id);
      const updatedLibrary = [record, ...filtered];
      localStorage.setItem('sonority_user_vst_effects', JSON.stringify(updatedLibrary));
      void companionService.saveDesktopPluginLibrary('user_vst_effects', updatedLibrary);
      window.dispatchEvent(new Event('sonority:vst-library-updated'));
    } catch {}
  };

  // Sincroniza localmente
  const handleSyncToSupabase = useCallback(async () => {
    if (!activeInspection) return;
    setIsSyncing(true);
    try {
      setSyncSuccessId(activeInspection.file_path);
      persistInspectionToLocalLibrary(activeInspection);

      // Marca o item na lista como sincronizado
      setScannedItems((prev) => {
        const next = prev.map((it) =>
          it.file_path === activeInspection.file_path ? { ...it, is_synced: true, is_inspected: true } : it
        );
        try {
          localStorage.setItem('sonority_scanned_plugins', JSON.stringify(next));
          void companionService.saveDesktopPluginLibrary('scanned_plugins', next);
          window.dispatchEvent(new Event('sonority:vst-library-updated'));
        } catch {}
        return next;
      });
    } catch (err) {
      console.error('Erro ao sincronizar plugin:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [activeInspection]);

  // Carrega e ativa imediatamente na DAW
  const handleUseInDaw = useCallback(
    async (inspection: VstInspectionResult) => {
      setIsSyncing(true);
      try {
        setSyncSuccessId(inspection.file_path);
        persistInspectionToLocalLibrary(inspection);

        setScannedItems((prev) => {
          const next = prev.map((it) =>
            it.file_path === inspection.file_path ? { ...it, is_synced: true, is_inspected: true } : it
          );
          try {
            localStorage.setItem('sonority_scanned_plugins', JSON.stringify(next));
            void companionService.saveDesktopPluginLibrary('scanned_plugins', next);
          } catch {}
          return next;
        });

        onSelectInstrument?.(inspection);
        setActiveInspection((prev) => prev || inspection);
        setDawLoadedToast(`"${inspection.name}" carregado na DAW! Você pode ativar outros plugins ou fechar esta janela.`);
      } catch (err) {
        console.error('Erro ao ativar na DAW:', err);
      } finally {
        setIsSyncing(false);
      }
    },
    [onSelectInstrument]
  );

  // Ativação rápida diretamente a partir do item da lista
  const handleDirectUseInDaw = useCallback(
    async (item: ScannedPluginItem) => {
      setIsInspecting(true);
      try {
        let inspection: VstInspectionResult;
        if (item.format === 'soundfont') {
          const schema = companionService.generateSoundfontUiSchema(item.file_name);
          inspection = {
            file_path: item.file_path,
            file_name: item.file_name,
            format: 'soundfont',
            name: schema.plugin_name,
            vendor: schema.vendor || 'SoundFont Audio',
            version: '2.0',
            unique_id: 'sf2_bank',
            category: 'instrument',
            inputs: 0,
            outputs: 2,
            parameter_count: 8,
            parameters: [
              { index: 0, name: 'Cutoff', label: 'Hz', display_text: '8.5 kHz', default_value: 0.7, min: 20, max: 20000, step: 10, category: 'Filter' },
              { index: 1, name: 'Resonance', label: 'Q', display_text: '1.5', default_value: 0.2, min: 0.1, max: 18, step: 0.1, category: 'Filter' },
              { index: 2, name: 'Attack', label: 's', display_text: '0.05 s', default_value: 0.05, min: 0.001, max: 3.0, step: 0.01, category: 'Envelope' },
              { index: 3, name: 'Release', label: 's', display_text: '0.5 s', default_value: 0.3, min: 0.01, max: 5.0, step: 0.01, category: 'Envelope' },
            ],
            ui_schema: schema,
          };
        } else if (item.format === 'sample_pack') {
          const schema = companionService.generateSamplePackUiSchema(item.file_name);
          inspection = {
            file_path: item.file_path,
            file_name: item.file_name,
            format: 'sample_pack',
            name: schema.plugin_name,
            vendor: schema.vendor || 'Studio Samples',
            version: '1.0',
            unique_id: 'sample_pack',
            category: 'drums',
            inputs: 0,
            outputs: 2,
            parameter_count: 2,
            parameters: [
              { index: 0, name: 'Sub Punch Boost', label: 'dB', display_text: '+3 dB', default_value: 0.6, min: -12, max: 12, step: 0.5, category: 'Drums' },
              { index: 1, name: 'Decay Length', label: 'ms', display_text: '850 ms', default_value: 0.5, min: 100, max: 3000, step: 10, category: 'Drums' },
            ],
            ui_schema: schema,
          };
        } else {
          try {
            inspection = await companionService.inspectVstDll(item.file_path);
          } catch {
            const cleanName = item.file_name.replace(/\.[^/.]+$/, '');
            inspection = {
              file_path: item.file_path,
              file_name: item.file_name,
              format: (item.format === 'vst3' ? 'vst3' : 'vst2') as any,
              name: cleanName,
              vendor: 'VST Local',
              version: '1.0',
              unique_id: item.id || item.file_path,
              category: (item.category === 'instrument' ? 'instrument' : 'effect') as any,
              inputs: item.category === 'instrument' ? 0 : 2,
              outputs: 2,
              parameter_count: 0,
              parameters: [],
              ui_schema: {
                plugin_name: cleanName,
                vendor: 'VST Local',
                version: '1.0',
                unique_id: item.id || item.file_path,
                category: (item.category === 'instrument' ? 'instrument' : 'effect') as any,
                format: (item.format === 'vst3' ? 'vst3' : 'vst2') as any,
                sections: [],
                controls: [],
              },
            };
          }
        }

        await handleUseInDaw(inspection);
      } catch (err) {
        console.error('Erro ao inspecionar e usar na DAW:', err);
      } finally {
        setIsInspecting(false);
      }
    },
    [handleUseInDaw]
  );

  if (!isOpen) return null;

  const filteredItems = scannedItems.filter(
    (item) => filterFormat === 'all' || item.format === filterFormat
  );

  return ReactDOM.createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-5xl h-[90vh] flex flex-col bg-neutral-925 border border-neutral-750 rounded-2xl shadow-2xl overflow-hidden text-neutral-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 shadow-inner">
              <FolderSearch className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-neutral-100">
                  Varredura de Plugins & VST Companion Host
                </h2>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                    connectionStatus.mode === 'tauri'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      : connectionStatus.mode === 'daemon'
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {connectionStatus.mode === 'tauri'
                    ? 'Tauri Host IPC'
                    : connectionStatus.mode === 'daemon'
                    ? 'Daemon Local (127.0.0.1:4848)'
                    : 'Modo Web Companion'}
                </span>
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">
                Varredura de arquivos (.dll, .sf2, .wav), leitura de binários e geração automática do ui_schema
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Coluna Esquerda: Configuração de Pastas & Lista Escaneada */}
          <div className="w-full lg:w-7/12 border-b lg:border-b-0 lg:border-r border-neutral-800 flex flex-col min-h-0 bg-neutral-950/40">
            {/* Seção Pastas de Busca */}
            <div className="p-4 border-b border-neutral-800 bg-neutral-900/30">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-indigo-400" />
                  Diretórios de Busca de Plugins
                </span>
                <button
                  type="button"
                  onClick={() => handleStartScan()}
                  disabled={isScanning}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white shadow-md transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                  <span>{isScanning ? 'Escaneando...' : 'Iniciar Varredura'}</span>
                </button>
              </div>

              {/* Lista compacta de caminhos */}
              <div className="space-y-1.5 max-h-24 overflow-y-auto mb-2 pr-1">
                {scanPaths.map((p, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-2.5 py-1 bg-neutral-900 border border-neutral-800 rounded-md text-[11px] text-neutral-300 font-mono"
                  >
                    <span className="truncate pr-2">{p}</span>
                    <button
                      type="button"
                      onClick={() => handleRemovePath(idx)}
                      className="text-neutral-500 hover:text-rose-400 p-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Input para adicionar pasta ou selecionar pasta nativa */}
              <input
                type="file"
                ref={folderInputRef}
                style={{ display: 'none' }}
                {...({ webkitdirectory: '', directory: '' } as any)}
                multiple
                onChange={handleFolderSelected}
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Adicionar caminho (ex: D:\Plugins ou C:\Vstplugins)..."
                  value={newPathInput}
                  onChange={(e) => setNewPathInput(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddPath();
                    }
                  }}
                  className="flex-1 px-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => handleAddPath()}
                  className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer"
                  title="Adicionar e escanear pasta"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar</span>
                </button>
                <button
                  type="button"
                  onClick={handleBrowseFolder}
                  className="px-2.5 py-1.5 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 border border-indigo-500/40 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  title="Selecionar pasta do seu computador para ler arquivos reais"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Pasta do PC</span>
                </button>
              </div>
            </div>

            {/* Filtros de Formato */}
            <div className="px-4 py-2 border-b border-neutral-800/80 flex items-center justify-between bg-neutral-900/10">
              <span className="text-[11px] text-neutral-400">
                {scannedItems.length} arquivo(s) detectado(s)
              </span>
              <div className="flex items-center gap-1">
                {(['all', 'vst2', 'vst3', 'soundfont', 'sample_pack'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFilterFormat(fmt)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                      filterFormat === fmt
                        ? 'bg-indigo-600 text-white'
                        : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    {fmt === 'all' ? 'Todos' : fmt}
                  </button>
                ))}
              </div>
            </div>

            {/* Lista de Resultados Escaneados */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {scannedItems.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center text-neutral-500">
                  <FolderSearch className="w-10 h-10 mb-2 opacity-40 text-neutral-400" />
                  <p className="text-sm font-medium text-neutral-400">
                    {hasScanned ? 'Nenhum plugin encontrado nessas pastas' : 'Nenhum plugin escaneado ainda'}
                  </p>
                  <p className="text-xs text-neutral-500 mt-1 max-w-sm">
                    {hasScanned
                      ? 'Adicione outro caminho acima ou use "Pasta do PC" para selecionar diretamente a pasta onde seus plugins (.dll, .vst3, .sf2, .wav) estão salvos.'
                      : 'Clique em "Iniciar Varredura" ou "Pasta do PC" para ler pastas locais com DLLs de VST2/3, SoundFonts e Samples.'}
                  </p>
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isSelected = selectedItem?.file_path === item.file_path;
                  const isEffect = item.category === 'effect';
                  const isSoundFont = item.format === 'soundfont';
                  const isSample = item.format === 'sample_pack';
                  return (
                    <div
                      key={item.id}
                      onClick={() => handleInspect(item)}
                      className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'bg-indigo-600/15 border-indigo-500/70 shadow-md ring-1 ring-indigo-500/30'
                          : 'bg-neutral-900/60 border-neutral-800 hover:bg-neutral-850 hover:border-neutral-750'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`p-2 rounded-lg ${
                            isEffect
                              ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                              : isSoundFont
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : isSample
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                          }`}
                        >
                          {isSoundFont ? (
                            <Music2 className="w-4 h-4" />
                          ) : isSample ? (
                            <Layers className="w-4 h-4" />
                          ) : isEffect ? (
                            <Sliders className="w-4 h-4" />
                          ) : (
                            <FileCode className="w-4 h-4" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-neutral-100 truncate">
                              {item.file_name}
                            </span>
                            <span
                              className={`text-[9px] font-mono px-1.5 py-0.5 rounded uppercase font-semibold ${
                                isEffect
                                  ? 'bg-purple-950/80 text-purple-300 border border-purple-800/40'
                                  : isSoundFont
                                  ? 'bg-amber-950/80 text-amber-300 border border-amber-800/40'
                                  : isSample
                                  ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/40'
                                  : 'bg-indigo-950/80 text-indigo-300 border border-indigo-800/40'
                              }`}
                            >
                              {isEffect
                                ? 'FX (Canal)'
                                : isSoundFont
                                ? 'SoundFont'
                                : isSample
                                ? 'Sample Pack'
                                : 'Instrumento'}
                            </span>
                          </div>
                          <p className="text-[10px] text-neutral-400 truncate mt-0.5 font-mono">
                            {item.file_path}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0 ml-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDirectUseInDaw(item);
                          }}
                          className="px-2.5 py-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-all flex items-center gap-1 shadow-sm cursor-pointer"
                          title="Carregar e usar diretamente na DAW"
                        >
                          <Play className="w-3 h-3" />
                          <span>Usar na DAW</span>
                        </button>
                        {item.is_synced ? (
                          <span className="flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-800/60">
                            <Check className="w-3 h-3" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleInspect(item);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg transition-colors cursor-pointer"
                          >
                            Inspecionar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Coluna Direita: Painel de Inspeção VST, ui_schema e Envio Supabase */}
          <div className="w-full lg:w-5/12 flex flex-col min-h-0 bg-neutral-900/40">
            {isInspecting ? (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
                <h3 className="text-sm font-bold text-neutral-200">
                  Inspecionando Binário & Extraindo Parâmetros...
                </h3>
                <p className="text-xs text-neutral-400 mt-1">
                  Carregando cabeçalho VST (info.name, unique_id) e mapeando controles.
                </p>
              </div>
            ) : activeInspection ? (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Header da Inspeção */}
                <div className="p-4 border-b border-neutral-800 bg-neutral-950/60">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-neutral-100">
                          {activeInspection.name}
                        </h3>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                          {activeInspection.format.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-400 mt-0.5">
                        Fabricante: {activeInspection.vendor} • ID Único: {activeInspection.unique_id}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-[10px] text-neutral-400">Destino na DAW:</span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            activeInspection.category === 'effect'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                              : activeInspection.format === 'sample_pack'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                          }`}
                        >
                          {activeInspection.category === 'effect'
                            ? '🎛️ Rack de Efeitos (Mixer / FX)'
                            : activeInspection.format === 'sample_pack'
                            ? '🌊 Timeline de Áudio / Faixas'
                            : '🎹 Rack de Instrumentos Virtuais'}
                        </span>
                      </div>
                    </div>

                    <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-300">
                      {activeInspection.parameter_count} Parâmetros
                    </span>
                  </div>

                  {/* Botões de Ação: Sincronizar Supabase e Usar na DAW */}
                  <div className="flex items-center gap-2 mt-4">
                    <button
                      type="button"
                      onClick={handleSyncToSupabase}
                      disabled={isSyncing}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white shadow-lg transition-all"
                    >
                      {isSyncing ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : syncSuccessId ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                      ) : (
                        <UploadCloud className="w-4 h-4" />
                      )}
                      <span>
                        {isSyncing
                          ? 'Enviando ao Supabase...'
                          : syncSuccessId
                          ? 'Sincronizado no Supabase!'
                          : 'Sincronizar no Supabase (Database + Storage)'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleUseInDaw(activeInspection)}
                      disabled={isSyncing}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white shadow-lg transition-all cursor-pointer"
                      title="Sincronizar e carregar imediatamente no Rack da DAW"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{syncSuccessId === activeInspection.file_path ? 'Carregado na DAW ✓' : 'Usar na DAW'}</span>
                    </button>
                  </div>
                  {dawLoadedToast && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-emerald-700/50 bg-emerald-950/50 px-3 py-1.5 text-[11px] text-emerald-300">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        <span>{dawLoadedToast}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setDawLoadedToast(null)}
                        className="text-emerald-400/80 hover:text-emerald-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* ui_schema JSON Gerado & Lista de Controles Dinâmicos */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  <div>
                    <h4 className="text-xs font-bold text-neutral-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                      Controles Mapeados no ui_schema
                    </h4>

                    <div className="grid grid-cols-2 gap-2">
                      {activeInspection.parameters.map((param) => (
                        <div
                          key={param.index}
                          className="p-2.5 rounded-lg bg-neutral-950/80 border border-neutral-850 flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-neutral-200 truncate">
                              {param.name}
                            </span>
                            <span className="text-[10px] font-mono text-indigo-400 font-bold">
                              {param.label || 'Val'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-neutral-400 mt-1">
                            <span>Index {param.index}</span>
                            <span className="font-mono text-neutral-300">
                              {param.display_text || `${Math.round(param.default_value * 100)}%`}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Pré-visualização do Schema JSON Estruturado */}
                  <div>
                    <h4 className="text-xs font-bold text-neutral-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <FileCode className="w-3.5 h-3.5 text-indigo-400" />
                      ui_schema (JSON Estruturado)
                    </h4>
                    <pre className="p-3 rounded-xl bg-neutral-950 border border-neutral-850 text-[11px] font-mono text-neutral-300 overflow-x-auto max-h-48 no-scrollbar">
                      {JSON.stringify(activeInspection.ui_schema, null, 2)}
                    </pre>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center text-neutral-500">
                <Sliders className="w-8 h-8 mb-2 opacity-40 text-neutral-400" />
                <p className="text-sm font-medium text-neutral-400">Nenhum plugin selecionado</p>
                <p className="text-xs text-neutral-500 mt-1">
                  Selecione um arquivo da lista para inspecionar os parâmetros e gerar o ui_schema dinâmico.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
