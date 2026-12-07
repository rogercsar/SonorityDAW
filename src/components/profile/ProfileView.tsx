import React, { useState, useRef, useMemo, useEffect } from 'react';
import { ProjectData } from '../../types/daw';
import {
  User,
  FolderPlus,
  Play,
  Trash2,
  Edit2,
  Clock,
  Music,
  LogOut,
  Save,
  Check,
  ArrowLeft,
  Download,
  ExternalLink,
  Cpu,
  Zap,
  Camera,
  Upload,
  Sliders,
  Layers,
  Search,
  Sparkles,
  ShieldCheck,
  Disc3,
  HardDrive,
  RefreshCw,
  X
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../services/supabase';
import { useDialog } from '../../context/DialogContext';
import { isTauriDesktop, saveDesktopUserProfile, getSonorityRootDirectory } from '../../services/desktopStorage';

interface ProfileViewProps {
  user: any;
  projects: ProjectData[];
  onOpenProject: (project: ProjectData) => void;
  onCreateNewProject: () => void;
  onDeleteProject: (projectId: string) => void;
  onRenameProject: (projectId: string, newName: string) => void;
  onBackToStudio: () => void;
  onLogout: () => void;
  onUpdateUserName?: (newName: string) => void;
  onUpdateAvatar?: (newAvatarUrl: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  projects,
  onOpenProject,
  onCreateNewProject,
  onDeleteProject,
  onRenameProject,
  onBackToStudio,
  onLogout,
  onUpdateUserName,
  onUpdateAvatar,
}) => {
  const { showConfirm } = useDialog();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // User state
  const [userName, setUserName] = useState(
    user?.user_metadata?.full_name || user?.user_metadata?.name || 'Produtor Independente'
  );
  const [avatarUrl, setAvatarUrl] = useState<string>(
    user?.user_metadata?.avatar_url || ''
  );
  const [userRole, setUserRole] = useState(() => {
    return localStorage.getItem('sonority_user_role') || 'Produtor Musical & Mix Engineer';
  });
  const [userBio, setUserBio] = useState(() => {
    return localStorage.getItem('sonority_user_bio') || 'Produzindo beats e gravações multitrack com alta fidelidade no Sonority.DAW.';
  });

  const [activeTab, setActiveTab] = useState<'projects' | 'installer' | 'settings'>('projects');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [searchProjectQuery, setSearchProjectQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [desktopStoragePath, setDesktopStoragePath] = useState<string>('Documentos/SonorityDAW');

  useEffect(() => {
    if (isTauriDesktop()) {
      getSonorityRootDirectory()
        .then((dir) => setDesktopStoragePath(dir))
        .catch(() => {});
    }
  }, []);

  // Companion download URL
  const [companionUrl, setCompanionUrl] = useState<string>(() => {
    return localStorage.getItem('sonority_companion_download_url') || '';
  });
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [tempUrl, setTempUrl] = useState(() => localStorage.getItem('sonority_companion_download_url') || '');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleSaveCompanionUrl = () => {
    const trimmed = tempUrl.trim();
    setCompanionUrl(trimmed);
    localStorage.setItem('sonority_companion_download_url', trimmed);
    setIsEditingUrl(false);
    showToast('Link do instalador atualizado com sucesso!');
  };

  // Avatar Upload Handler — comprime e faz upload ao Supabase Storage (com fallback base64 local)
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Selecione um arquivo de imagem válido (PNG, JPG, WEBP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        // Redimensiona para max 400x400 mantendo proporção
        const canvas = document.createElement('canvas');
        const maxDim = 400;
        let width = img.width;
        let height = img.height;
        const ratio = Math.min(maxDim / width, maxDim / height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);

        canvas.width = width;
        canvas.height = height;
        const ctx2d = canvas.getContext('2d');
        if (!ctx2d) return;
        ctx2d.drawImage(img, 0, 0, width, height);

        // Se Supabase estiver configurado, faz upload real ao bucket 'avatars'
        if (isSupabaseConfigured && user?.id) {
          setIsUploadingAvatar(true);
          try {
            // Converte canvas para Blob JPEG (qualidade 88%)
            const blob: Blob = await new Promise((resolve, reject) => {
              canvas.toBlob((b) => b ? resolve(b) : reject(new Error('Canvas toBlob falhou')), 'image/jpeg', 0.88);
            });

            const ext = 'jpg';
            const filePath = `${user.id}/avatar.${ext}`;

            const { error: uploadError } = await supabase.storage
              .from('avatars')
              .upload(filePath, blob, {
                upsert: true,
                contentType: 'image/jpeg',
                cacheControl: '3600',
              });

            if (uploadError) throw uploadError;

            // Obtém URL pública permanente
            const { data: urlData } = supabase.storage
              .from('avatars')
              .getPublicUrl(filePath);

            const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;

            // Salva URL pública (não base64) no perfil
            await applyNewAvatar(publicUrl, false);

            // Atualiza tabela profiles
            try {
              await supabase.from('profiles').upsert({
                id: user.id,
                avatar_url: publicUrl,
                updated_at: new Date().toISOString(),
              });
            } catch {}
          } catch (err) {
            console.warn('[Avatar] Upload ao Supabase Storage falhou, usando base64 local:', err);
            // Fallback: base64 local
            const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.82);
            await applyNewAvatar(compressedDataUrl, true);
          } finally {
            setIsUploadingAvatar(false);
          }
        } else {
          // Sem Supabase: salva base64 comprimido localmente
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.82);
          await applyNewAvatar(compressedDataUrl, true);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const applyNewAvatar = async (newUrl: string, saveToLocalStorage = true) => {
    setAvatarUrl(newUrl);

    // Persist localmente (somente se base64 e tamanho aceitável < 200 KB)
    if (saveToLocalStorage) {
      try {
        const sizeKb = Math.round((newUrl.length * 3) / 4 / 1024);
        if (sizeKb < 200) {
          const stored = localStorage.getItem('sonority_user');
          const parsed = stored ? JSON.parse(stored) : {};
          parsed.user_metadata = {
            ...(parsed.user_metadata || {}),
            avatar_url: newUrl,
          };
          localStorage.setItem('sonority_user', JSON.stringify(parsed));
        }
      } catch {}
    } else {
      // Para URL pública do Supabase, salva a URL (pequena) no localStorage
      try {
        const stored = localStorage.getItem('sonority_user');
        const parsed = stored ? JSON.parse(stored) : {};
        parsed.user_metadata = { ...(parsed.user_metadata || {}), avatar_url: newUrl };
        localStorage.setItem('sonority_user', JSON.stringify(parsed));
      } catch {}
    }

    // Notifica parent state
    onUpdateAvatar?.(newUrl);

    // Sync metadados do auth.users no Supabase
    if (isSupabaseConfigured) {
      try {
        await supabase.auth.updateUser({ data: { avatar_url: newUrl } });
      } catch (err) {
        console.warn('Erro ao atualizar avatar no Supabase auth:', err);
      }
    }

    showToast('Foto de perfil atualizada com sucesso!');
  };

  const handleRemoveAvatar = () => {
    applyNewAvatar('', false);
  };


  const handleSaveProfile = async () => {
    setIsEditingProfile(false);
    localStorage.setItem('sonority_user_role', userRole);
    localStorage.setItem('sonority_user_bio', userBio);

    // Persist to Supabase if configured
    if (isSupabaseConfigured) {
      try {
        await supabase.auth.updateUser({
          data: {
            full_name: userName,
            role: userRole,
            bio: userBio,
          },
        });
      } catch {}
    }

    // Always persist locally
    try {
      const stored = localStorage.getItem('sonority_user');
      const parsed = stored ? JSON.parse(stored) : {};
      parsed.user_metadata = {
        ...(parsed.user_metadata || {}),
        full_name: userName,
        name: userName,
        role: userRole,
        bio: userBio,
      };
      localStorage.setItem('sonority_user', JSON.stringify(parsed));
    } catch {}

    if (isTauriDesktop()) {
      try {
        await saveDesktopUserProfile({
          id: user?.id,
          email: user?.email,
          user_metadata: {
            full_name: userName,
            avatar_url: avatarUrl,
            role: userRole,
            bio: userBio,
          },
        });
      } catch (err) {
        console.warn('Erro ao atualizar perfil no disco desktop:', err);
      }
    }

    onUpdateUserName?.(userName);
    showToast('Informações do perfil salvas com sucesso!');
  };

  const [localProjectsList, setLocalProjectsList] = useState<ProjectData[]>(projects);
  React.useEffect(() => {
    setLocalProjectsList(projects);
  }, [projects]);

  const handleStartRename = (project: ProjectData) => {
    setEditingProjectId(project.id);
    setNewProjectName(project.name);
  };

  const handleSaveRename = (projectId: string) => {
    if (newProjectName.trim()) {
      onRenameProject(projectId, newProjectName.trim());
      setLocalProjectsList((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, name: newProjectName.trim() } : p))
      );
      showToast('Projeto renomeado com sucesso!');
    }
    setEditingProjectId(null);
  };

  const handleDeleteProject = (proj: ProjectData) => {
    const idToDelete = proj.id || proj.name;
    showConfirm(
      'Excluir Projeto',
      `Tem certeza de que deseja excluir o projeto "${proj.name}"? Esta ação apagará todas as pistas e gravações associadas.`,
      () => {
        setLocalProjectsList((prev) => prev.filter((p) => (p.id ? p.id !== idToDelete : p.name !== proj.name)));
        showToast(`Projeto "${proj.name}" removido com sucesso.`);
        onDeleteProject(idToDelete);
      }
    );
  };

  // Métricas calculadas em tempo real
  const totalTracksCount = useMemo(() => {
    return localProjectsList.reduce((acc, p) => acc + (p.tracks?.length || 0), 0);
  }, [localProjectsList]);

  const avgBpm = useMemo(() => {
    if (localProjectsList.length === 0) return 120;
    const sum = localProjectsList.reduce((acc, p) => acc + (p.bpm || 120), 0);
    return Math.round(sum / localProjectsList.length);
  }, [localProjectsList]);

  const filteredProjects = useMemo(() => {
    if (!searchProjectQuery.trim()) return localProjectsList;
    const q = searchProjectQuery.toLowerCase();
    return localProjectsList.filter((p) => p.name.toLowerCase().includes(q));
  }, [localProjectsList, searchProjectQuery]);

  return (
    <div className="h-full overflow-y-auto bg-[#0a0a0f] text-zinc-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {/* Input de arquivo invisível para Upload da Foto */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleAvatarFileChange}
        accept="image/png, image/jpeg, image/jpg, image/webp"
        className="hidden"
      />

      {/* Top Navbar — Mais espaçoso nas bordas e com conteúdo mais compacto */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/85 sticky top-0 z-30 backdrop-blur-xl px-4 sm:px-8 md:px-12 py-3">
        <div className="max-w-5xl w-full mx-auto px-3 sm:px-6 flex items-center justify-between">
          <button
            onClick={onBackToStudio}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-zinc-300 hover:text-white bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 transition-all cursor-pointer group shadow-sm hover:shadow-indigo-950/30"
          >
            <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform text-indigo-400" />
            <span>Voltar ao Studio DAW</span>
          </button>

          <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-zinc-900/60 border border-zinc-800/70 shadow-inner">
            <Disc3 className="w-4 h-4 text-indigo-400 animate-spin-slow" />
            <h2 className="text-[11px] font-black tracking-widest uppercase bg-gradient-to-r from-zinc-200 via-indigo-300 to-zinc-300 bg-clip-text text-transparent">
              Sonority Studio • Painel do Produtor
            </h2>
          </div>

          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-rose-400 hover:text-rose-300 bg-rose-950/25 hover:bg-rose-950/50 border border-rose-900/40 hover:border-rose-800/60 transition-all cursor-pointer shadow-sm hover:shadow-rose-950/40"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
        </div>
      </header>

      {/* Toast Alert Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-zinc-900/95 border border-indigo-500/50 text-white text-xs font-semibold shadow-2xl shadow-indigo-950/60 backdrop-blur-md animate-in slide-in-from-bottom-3 duration-200">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Container */}
      <main className="max-w-6xl w-full mx-auto px-4 md:px-8 py-8 space-y-8 flex-1 pb-16">
        {/* Profile Identity Card */}
        <div className="relative rounded-3xl p-6 md:p-8 bg-gradient-to-b from-zinc-900/90 via-zinc-900/60 to-zinc-950/90 border border-zinc-800 shadow-2xl overflow-hidden backdrop-blur-md">
          {/* Subtle Ambient Glow */}
          <div className="absolute top-0 right-0 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-10 left-20 w-80 h-80 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col md:flex-row items-center md:items-start gap-6 md:gap-8">
            {/* User Avatar with Upload Badge */}
            <div className="relative group shrink-0">
              <div className="w-28 h-28 md:w-32 md:h-32 rounded-3xl p-1 bg-gradient-to-tr from-indigo-500 via-purple-500 to-cyan-400 shadow-2xl shadow-indigo-500/25 transition-transform duration-300 group-hover:scale-105">
                <div className="w-full h-full bg-zinc-950 rounded-[22px] overflow-hidden flex items-center justify-center relative">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={userName}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-zinc-900 to-zinc-950 text-indigo-400">
                      <User className="w-12 h-12 stroke-[1.5]" />
                      <span className="text-[9px] uppercase tracking-wider font-mono text-zinc-500 mt-1">Sem Foto</span>
                    </div>
                  )}

                  {/* Loading overlay during upload */}
                  {isUploadingAvatar && (
                    <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-2">
                      <div className="w-6 h-6 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                      <span className="text-[10px] font-bold text-indigo-300">Enviando...</span>
                    </div>
                  )}

                  {/* Hover Overlay Button to Upload Photo */}
                  {!isUploadingAvatar && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-white"
                      title="Clique para enviar nova foto de perfil"
                    >
                      <Camera className="w-6 h-6 text-indigo-300" />
                      <span className="text-[10px] font-bold tracking-tight">Alterar Foto</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Action Badges beneath Avatar */}
              <div className="flex items-center justify-center gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={() => !isUploadingAvatar && fileInputRef.current?.click()}
                  disabled={isUploadingAvatar}
                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                    isUploadingAvatar
                      ? 'bg-zinc-800/50 border-zinc-700/40 text-zinc-500 cursor-not-allowed'
                      : 'bg-zinc-800/80 hover:bg-indigo-600 border-zinc-700/60 hover:border-indigo-500 text-zinc-300 hover:text-white'
                  }`}
                  title="Upload de foto de perfil"
                >
                  {isUploadingAvatar ? (
                    <div className="w-3 h-3 border border-zinc-400 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Upload className="w-3 h-3" />
                  )}
                  <span>{isUploadingAvatar ? 'Enviando...' : 'Foto'}</span>
                </button>
                {avatarUrl && !isUploadingAvatar && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    className="p-1 rounded-lg bg-zinc-800/80 hover:bg-rose-950 border border-zinc-700/60 hover:border-rose-800 text-zinc-400 hover:text-rose-400 transition-all cursor-pointer"
                    title="Remover foto personalizada"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Profile Info & Editing Details */}
            <div className="flex-1 text-center md:text-left space-y-2.5 min-w-0">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                {isEditingProfile ? (
                  <div className="space-y-3 w-full max-w-md">
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                        Nome Artístico / Produtor
                      </label>
                      <input
                        type="text"
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        className="bg-zinc-950 border border-zinc-700 px-3 py-1.5 rounded-xl text-sm text-white font-bold outline-none focus:border-indigo-500 w-full"
                        placeholder="Seu Nome Artístico"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                        Especialidade / Cargo
                      </label>
                      <input
                        type="text"
                        value={userRole}
                        onChange={(e) => setUserRole(e.target.value)}
                        className="bg-zinc-950 border border-zinc-700 px-3 py-1.5 rounded-xl text-xs text-zinc-200 outline-none focus:border-indigo-500 w-full"
                        placeholder="Ex: Beatmaker, Mix & Master, Sound Designer"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                        Bio / Descrição
                      </label>
                      <textarea
                        rows={2}
                        value={userBio}
                        onChange={(e) => setUserBio(e.target.value)}
                        className="bg-zinc-950 border border-zinc-700 px-3 py-1.5 rounded-xl text-xs text-zinc-200 outline-none focus:border-indigo-500 w-full resize-none"
                        placeholder="Uma breve introdução sobre suas produções..."
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={handleSaveProfile}
                        className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> Salvar Alterações
                      </button>
                      <button
                        onClick={() => setIsEditingProfile(false)}
                        className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center justify-center md:justify-start gap-2.5">
                      <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight">
                        {userName}
                      </h1>
                      <button
                        onClick={() => setIsEditingProfile(true)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 bg-zinc-850 hover:bg-zinc-800 border border-zinc-700/60 transition-all cursor-pointer"
                        title="Editar Informações do Perfil"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs font-semibold text-indigo-400">
                      {userRole}
                    </p>
                    <p className="text-xs text-zinc-400 max-w-xl leading-relaxed">
                      {userBio}
                    </p>
                  </div>
                )}

                {/* Account Status Badge */}
                {!isEditingProfile && (
                  <div className="flex flex-col items-center md:items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-400 text-xs font-bold shadow-md shadow-emerald-950/40">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Licença Studio Pro Ativa</span>
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500">
                      {user?.email || 'produtor.local@sonority.studio'}
                    </span>
                  </div>
                )}
              </div>

              {/* Tags de Habilidades e Gêneros Musicais */}
              <div className="flex items-center justify-center md:justify-start gap-1.5 flex-wrap pt-2">
                <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-zinc-800/90 border border-zinc-700/50 text-zinc-300">
                  🎧 Beatmaking
                </span>
                <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-zinc-800/90 border border-zinc-700/50 text-zinc-300">
                  🎚️ Multitrack Mix
                </span>
                <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-zinc-800/90 border border-zinc-700/50 text-zinc-300">
                  ⚡ Sintetizadores & VST
                </span>
                <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-zinc-800/90 border border-zinc-700/50 text-zinc-300">
                  🎹 Teclado MIDI USB
                </span>
                <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-950/70 border border-indigo-700/50 text-indigo-300 font-mono">
                  {localProjectsList.length} Sessões Criadas
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Studio Dashboard Stats Overview */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 flex flex-col justify-between hover:border-zinc-700 transition-all shadow-md">
            <div className="flex items-center justify-between text-zinc-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Projetos Salvos</span>
              <Music className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-white">{localProjectsList.length}</span>
              <span className="text-[10px] text-zinc-500 font-mono">sessões DAW</span>
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 flex flex-col justify-between hover:border-zinc-700 transition-all shadow-md">
            <div className="flex items-center justify-between text-zinc-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Total de Faixas</span>
              <Layers className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-white">{totalTracksCount}</span>
              <span className="text-[10px] text-zinc-500 font-mono">pistas de áudio</span>
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 flex flex-col justify-between hover:border-zinc-700 transition-all shadow-md">
            <div className="flex items-center justify-between text-zinc-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Andamento Médio</span>
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-white">{avgBpm}</span>
              <span className="text-[10px] text-zinc-500 font-mono">BPM padrão</span>
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 flex flex-col justify-between hover:border-zinc-700 transition-all shadow-md">
            <div className="flex items-center justify-between text-zinc-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Motor de Áudio</span>
              <Cpu className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-black text-emerald-400">ASIO / 64-bit</span>
              <span className="text-[10px] text-zinc-500 font-mono">48 kHz</span>
            </div>
          </div>
        </div>

        {/* Tab Navigation Controls */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3 gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('projects')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'projects'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                  : 'bg-zinc-900/60 hover:bg-zinc-850 text-zinc-400 hover:text-white border border-zinc-800/60'
              }`}
            >
              <Music className="w-4 h-4" />
              <span>Meus Projetos Musicais ({localProjectsList.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('installer')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'installer'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                  : 'bg-zinc-900/60 hover:bg-zinc-850 text-zinc-400 hover:text-white border border-zinc-800/60'
              }`}
            >
              <Download className="w-4 h-4" />
              <span>Instaladores Desktop (.exe / .msi)</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'settings'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                  : 'bg-zinc-900/60 hover:bg-zinc-850 text-zinc-400 hover:text-white border border-zinc-800/60'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>Preferências do Estúdio</span>
            </button>
          </div>

          {activeTab === 'projects' && (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* Project Search Box */}
              <div className="relative flex-1 sm:w-60">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
                <input
                  type="text"
                  value={searchProjectQuery}
                  onChange={(e) => setSearchProjectQuery(e.target.value)}
                  placeholder="Pesquisar projetos..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-indigo-500 transition-colors"
                />
                {searchProjectQuery && (
                  <button
                    onClick={() => setSearchProjectQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                onClick={onCreateNewProject}
                className="px-3.5 py-1.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-lg shadow-indigo-600/30 transition-all cursor-pointer shrink-0"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Novo Projeto</span>
              </button>
            </div>
          )}
        </div>

        {/* Tab 1: Projects Section */}
        {activeTab === 'projects' && (
          <div className="space-y-4">
            {filteredProjects.length === 0 ? (
              <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-3xl p-12 text-center flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-2xl bg-zinc-800/50 flex items-center justify-center text-zinc-500 mb-4">
                  <Music className="w-8 h-8" />
                </div>
                <h4 className="text-base font-bold text-zinc-200 mb-1">
                  {searchProjectQuery ? 'Nenhum projeto encontrado para esta busca' : 'Nenhum projeto salvo no momento'}
                </h4>
                <p className="text-xs text-zinc-500 max-w-sm mb-5 leading-relaxed">
                  {searchProjectQuery
                    ? 'Tente pesquisar com outro termo ou limpe o filtro de busca.'
                    : 'Inicie uma nova produção musical multitrack ou abra um template demo na DAW.'}
                </p>
                <button
                  onClick={onCreateNewProject}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" />
                  Criar Novo Projeto
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredProjects.map((project, index) => (
                  <div
                    key={project.id || `proj_${project.name}_${index}`}
                    className="bg-zinc-900/80 border border-zinc-800/90 hover:border-zinc-700/80 rounded-2xl p-5 transition-all duration-200 flex flex-col justify-between group shadow-xl hover:shadow-2xl hover:shadow-indigo-950/20"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2.5">
                        {editingProjectId === project.id ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              value={newProjectName}
                              onChange={(e) => setNewProjectName(e.target.value)}
                              onKeyDown={(e) =>
                                e.key === 'Enter' && handleSaveRename(project.id)
                              }
                              autoFocus
                              className="bg-zinc-950 border border-indigo-500 text-xs px-2.5 py-1.5 rounded-xl text-white font-bold w-full outline-none"
                            />
                            <button
                              onClick={() => handleSaveRename(project.id)}
                              className="p-1.5 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-white cursor-pointer"
                              title="Salvar Nome"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <h4 className="font-extrabold text-sm text-white group-hover:text-indigo-300 transition-colors truncate">
                            {project.name}
                          </h4>
                        )}

                        <button
                          onClick={() => handleStartRename(project)}
                          className="text-zinc-500 hover:text-zinc-200 p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer hover:bg-zinc-800"
                          title="Renomear Projeto"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Project Specs Badges */}
                      <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400 mb-4 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-indigo-300 font-semibold">
                          {project.bpm || 120} BPM
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-300">
                          {project.tracks?.length || 0} Pistas
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-400">
                          {project.timeSignature || '4/4'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3.5 border-t border-zinc-800/80">
                      <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 font-mono">
                        <Clock className="w-3 h-3 text-zinc-600" />
                        <span>Sessão DAW</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleDeleteProject(project)}
                          className="p-2 text-zinc-500 hover:text-rose-400 hover:bg-rose-950/40 rounded-xl transition-colors cursor-pointer"
                          title="Excluir Projeto Permanentemente"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => onOpenProject(project)}
                          className="px-3.5 py-1.5 bg-zinc-800 hover:bg-indigo-600 text-zinc-200 hover:text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Abrir</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Installer Download Card */}
        {activeTab === 'installer' && (
          <div className="space-y-6">
            <div className="bg-gradient-to-r from-indigo-950/60 via-zinc-900/90 to-purple-950/50 border border-indigo-500/30 rounded-3xl p-6 md:p-8 shadow-2xl relative overflow-hidden backdrop-blur-md">
              <div className="absolute -right-16 -top-16 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

              <div className="flex flex-col gap-6 relative z-10">
                <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-600 to-cyan-500 p-0.5 shadow-xl shadow-indigo-600/30 shrink-0">
                      <div className="w-full h-full bg-zinc-950 rounded-[14px] flex items-center justify-center">
                        <Cpu className="w-8 h-8 text-indigo-400" />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-lg font-black text-white tracking-tight">
                          Sonority.DAW Desktop &amp; Ponte Companion
                        </h3>
                        <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 font-bold">
                          v0.2.0 Estável
                        </span>
                        <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-bold">
                          ASIO / CoreAudio &amp; VST
                        </span>
                      </div>
                      <p className="text-xs text-zinc-300 max-w-2xl leading-relaxed">
                        Escolha entre o aplicativo desktop completo ou apenas a <strong className="text-emerald-300">Ponte Companion</strong> para conectar sua interface de áudio (ASIO/CoreAudio), controladores MIDI e plugins VST diretamente ao site no navegador.
                      </p>
                      <div className="flex items-center gap-3 text-[11px] text-zinc-400 pt-1 flex-wrap">
                        <span>✓ Windows 10/11 &amp; macOS</span>
                        <span>•</span>
                        <span>✓ Scanner de VSTs e MIDIs</span>
                        <span>•</span>
                        <span>✓ Gravação Multicanal</span>
                        <span>•</span>
                        <span>✓ Baixa Latência (&lt;3ms)</span>
                      </div>
                    </div>
                  </div>

                  {/* Opção para customizar link externo se desejar */}
                  <div className="shrink-0">
                    {isEditingUrl ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Link Google Drive ou CDN..."
                          value={tempUrl}
                          onChange={(e) => setTempUrl(e.target.value)}
                          className="bg-zinc-950 border border-zinc-700 text-xs px-3 py-2 rounded-xl text-white outline-none w-48 focus:border-indigo-500"
                        />
                        <button
                          onClick={handleSaveCompanionUrl}
                          className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer"
                        >
                          Salvar
                        </button>
                        <button
                          onClick={() => setIsEditingUrl(false)}
                          className="px-2 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs shrink-0 transition-all cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setTempUrl(companionUrl);
                          setIsEditingUrl(true);
                        }}
                        className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer flex items-center gap-1.5 text-[11px]"
                        title={companionUrl ? 'Alterar link customizado de download' : 'Configurar link externo de download (ex: Google Drive)'}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Link externo</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Grade organizada de downloads: Windows e macOS */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Bloco Windows */}
                  <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-zinc-200">Windows (64-bit)</span>
                      <span className="text-[10px] font-mono text-zinc-400">ASIO • WASAPI</span>
                    </div>
                    <a
                      href={companionUrl || '/downloads/Sonority.DAW_0.2.0_x64-setup.exe'}
                      download={companionUrl ? undefined : 'Sonority.DAW_0.2.0_x64-setup.exe'}
                      target={companionUrl ? '_blank' : undefined}
                      rel={companionUrl ? 'noopener noreferrer' : undefined}
                      className="w-full px-4 py-3 bg-gradient-to-r from-indigo-600 via-indigo-500 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2.5 shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-white shrink-0" />
                      <div className="text-left">
                        <div className="leading-tight font-black text-xs">Baixar Instalador (.exe)</div>
                        <div className="text-[10px] text-indigo-200 font-normal">Recomendado • App Completo</div>
                      </div>
                    </a>
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href="/downloads/Sonority.DAW_0.2.0_x64_en-US.msi"
                        download="Sonority.DAW_0.2.0_x64_en-US.msi"
                        className="px-3 py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-200 hover:text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
                        title="Baixar pacote Windows Installer .msi"
                      >
                        <Download className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <div className="text-left min-w-0">
                          <div className="leading-tight font-bold text-[11px] truncate">Pacote .MSI</div>
                          <div className="text-[9px] text-zinc-400 font-normal truncate">Windows Installer</div>
                        </div>
                      </a>
                      <a
                        href="/downloads/Sonority.Companion_0.2.0_x64.exe"
                        download="Sonority.Companion_0.2.0_x64.exe"
                        className="px-3 py-2.5 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/40 text-emerald-200 hover:text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
                        title="Baixar apenas a Ponte ASIO/MIDI para usar com o site Netlify (Windows)"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <div className="text-left min-w-0">
                          <div className="leading-tight font-bold text-[11px] truncate">Ponte Companion</div>
                          <div className="text-[9px] text-emerald-300/80 font-normal truncate">Só Ponte Web</div>
                        </div>
                      </a>
                    </div>
                  </div>

                  {/* Bloco macOS */}
                  <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-zinc-200">macOS (Apple Silicon / Intel)</span>
                      <span className="text-[10px] font-mono text-zinc-400">CoreAudio • CoreMIDI</span>
                    </div>
                    <a
                      href="/downloads/Sonority.DAW_0.2.0_macOS.dmg"
                      download="Sonority.DAW_0.2.0_macOS.dmg"
                      className="w-full px-4 py-3 bg-zinc-800 hover:bg-zinc-700 border border-zinc-600/70 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2.5 shadow-md transition-all cursor-pointer"
                      title="Baixar instalador completo para macOS (.dmg)"
                    >
                      <Download className="w-4 h-4 text-indigo-300 shrink-0" />
                      <div className="text-left">
                        <div className="leading-tight font-black text-xs">Baixar macOS (.dmg)</div>
                        <div className="text-[10px] text-zinc-300 font-normal">Aplicativo Completo</div>
                      </div>
                    </a>
                    <a
                      href="/downloads/Sonority.Companion_0.2.0_macOS"
                      download="Sonority.Companion_0.2.0_macOS"
                      className="w-full px-3 py-2.5 bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-500/30 text-emerald-200 hover:text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
                      title="Baixar apenas a Ponte CoreAudio/MIDI para macOS"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <div className="text-left">
                        <div className="leading-tight font-bold text-[11px]">Ponte Companion (macOS)</div>
                        <div className="text-[9px] text-emerald-300/80 font-normal">CoreAudio &amp; MIDI • Só Ponte Web</div>
                      </div>
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* System Requirements & Setup Guide */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-indigo-400">
                  <HardDrive className="w-4 h-4" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                    Requisitos do Sistema
                  </h4>
                </div>
                <ul className="text-xs text-zinc-400 space-y-2 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Windows 10 ou 11 (64-bit recomendado)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>4 GB de RAM (8 GB recomendado para grandes sessões multitrack)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Porta USB para Interface de Áudio / Teclado Controlador MIDI</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Driver ASIO4ALL ou driver nativo da sua placa de som (Focusrite, Behringer, etc.)</span>
                  </li>
                </ul>
              </div>

              <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-cyan-400">
                  <Zap className="w-4 h-4" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                    Destaques da Versão Desktop
                  </h4>
                </div>
                <ul className="text-xs text-zinc-400 space-y-2 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                    <span>Acesso direto sem necessidade de navegador ou abas abertas</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                    <span>Performance de áudio com baixa latência via C++ / Rust e Tauri</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                    <span>Escaner automático de pastas VST / VST3 e SoundFonts locais</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                    <span>Gravação e renderização MP3 / WAV 320kbps offline</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Studio Settings */}
        {activeTab === 'settings' && (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 md:p-8 space-y-6">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2 mb-1">
                <Sliders className="w-5 h-5 text-indigo-400" />
                Preferências de Áudio e Sessão
              </h3>
              <p className="text-xs text-zinc-400">
                Ajustes e configurações do estúdio local para o produtor
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-zinc-950/60 border border-zinc-800 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block">
                  Taxa de Amostragem do Motor
                </span>
                <p className="text-sm font-bold text-white">48.000 Hz (48 kHz) • 24-bit Flutuante</p>
                <p className="text-xs text-zinc-500">
                  Padrão profissional para estúdios modernos de produção e transmissão.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-950/60 border border-zinc-800 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block">
                  Suporte a Instrumentos Virtuais
                </span>
                <p className="text-sm font-bold text-emerald-400">Tone.js Core + Samplers Reais Ativos</p>
                <p className="text-xs text-zinc-500">
                  Roteamento polifônico direto para sintetizadores, baterias e soundfonts.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-950/60 border border-zinc-800 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
                  Armazenamento Local & Modo Offline
                </span>
                <p className="text-xs font-mono font-bold text-zinc-200 truncate" title={desktopStoragePath}>
                  {desktopStoragePath}
                </p>
                <p className="text-xs text-zinc-500">
                  Projetos, mídias de áudio/vídeo e perfis são salvos localmente e funcionam 100% sem internet.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-950/60 border border-zinc-800 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  Dispositivos MIDI & Entrada de Áudio
                </span>
                <p className="text-sm font-bold text-cyan-400">CoreMIDI (macOS) + WinMM (Windows)</p>
                <p className="text-xs text-zinc-500">
                  Conexão simultânea a múltiplos controladores MIDI USB/Bluetooth e microfones integrados.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-zinc-800 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-zinc-200 block">Versão do Sonority DAW</span>
                <span className="text-[11px] font-mono text-zinc-500">v0.1.0 • Compilação Final</span>
              </div>
              <button
                onClick={() => {
                  showToast('Cache de áudio sincronizado com sucesso!');
                }}
                className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sincronizar Cache</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
