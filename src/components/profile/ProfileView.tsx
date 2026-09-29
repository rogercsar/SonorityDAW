import React, { useState } from 'react';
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
  Zap
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../services/supabase';
import { useDialog } from '../../context/DialogContext';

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
}) => {
  const { showConfirm } = useDialog();
  const [userName, setUserName] = useState(
    user?.user_metadata?.full_name || 'Produtor Independente'
  );
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [savedAlert, setSavedAlert] = useState(false);
  const [companionUrl, setCompanionUrl] = useState<string>(() => {
    return localStorage.getItem('sonority_companion_download_url') || '';
  });
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [tempUrl, setTempUrl] = useState(() => localStorage.getItem('sonority_companion_download_url') || '');

  const handleSaveCompanionUrl = () => {
    const trimmed = tempUrl.trim();
    setCompanionUrl(trimmed);
    localStorage.setItem('sonority_companion_download_url', trimmed);
    setIsEditingUrl(false);
  };

  const handleSaveProfile = async () => {
    setIsEditingProfile(false);
    // Persist to Supabase if configured
    if (isSupabaseConfigured) {
      await supabase.auth.updateUser({
        data: { full_name: userName },
      });
    }
    // Always persist locally so name survives page reloads
    try {
      const stored = localStorage.getItem('sonority_user');
      const parsed = stored ? JSON.parse(stored) : {};
      // Support both flat and user_metadata structures
      if (parsed.user_metadata) {
        parsed.user_metadata.full_name = userName;
        parsed.user_metadata.name = userName;
      } else {
        parsed.user_metadata = { full_name: userName, name: userName };
      }
      localStorage.setItem('sonority_user', JSON.stringify(parsed));
    } catch { }
    // Notify parent so React state also updates
    onUpdateUserName?.(userName);
    setSavedAlert(true);
    setTimeout(() => setSavedAlert(false), 2000);
  };

  const [localProjectsList, setLocalProjectsList] = useState<ProjectData[]>(projects);
  const [deleteAlert, setDeleteAlert] = useState<string | null>(null);

  // Mantém sincronizado com as props quando atualizadas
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
    }
    setEditingProjectId(null);
  };

  const handleDeleteProject = (proj: ProjectData) => {
    const idToDelete = proj.id || proj.name;
    showConfirm(
      'Excluir Projeto',
      `Tem certeza de que deseja excluir o projeto "${proj.name}"? Esta ação não pode ser desfeita.`,
      () => {
        // Atualização otimista imediata na tela do perfil
        setLocalProjectsList((prev) => prev.filter((p) => (p.id ? p.id !== idToDelete : p.name !== proj.name)));
        setDeleteAlert(`Projeto "${proj.name}" excluído`);
        setTimeout(() => setDeleteAlert(null), 3000);
        onDeleteProject(idToDelete);
      }
    );
  };

  return (
    <div className="min-h-screen bg-[#0d0d12] text-neutral-100 flex flex-col">
      {/* Top Navbar */}
      <header className="h-16 border-b border-neutral-800 bg-neutral-950/80 px-6 flex items-center justify-between sticky top-0 z-20 backdrop-blur-md">
        <button
          onClick={onBackToStudio}
          className="flex items-center gap-2 text-xs font-semibold text-neutral-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar ao Studio</span>
        </button>

        <h2 className="text-sm font-bold tracking-wider uppercase text-neutral-300">
          Painel do Produtor
        </h2>

        <button
          onClick={onLogout}
          className="flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sair</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl w-full mx-auto p-6 md:p-8 space-y-8 flex-1">
        {/* Profile Card */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row items-center gap-6">
          <div className="relative">
            <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-indigo-500 to-cyan-400 p-0.5 shadow-lg shadow-indigo-500/20">
              <div className="w-full h-full bg-neutral-950 rounded-full flex items-center justify-center overflow-hidden">
                {user?.user_metadata?.avatar_url ? (
                  <img
                    src={user.user_metadata.avatar_url}
                    alt="Avatar"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-8 h-8 text-indigo-400" />
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 text-center md:text-left space-y-1">
            {isEditingProfile ? (
              <div className="flex items-center gap-2 max-w-sm">
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  className="bg-neutral-950 border border-neutral-700 px-3 py-1.5 rounded-lg text-sm text-white font-bold outline-none focus:border-indigo-500"
                />
                <button
                  onClick={handleSaveProfile}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                >
                  <Save className="w-3.5 h-3.5" /> Salvar
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-center md:justify-start gap-2">
                <h3 className="text-xl font-bold text-white">{userName}</h3>
                <button
                  onClick={() => setIsEditingProfile(true)}
                  className="text-neutral-500 hover:text-neutral-300 p-1"
                  title="Editar Nome"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <p className="text-xs text-neutral-400">
              {user?.email || 'produtor.local@sonority.studio'}
            </p>
            <div className="flex items-center justify-center md:justify-start gap-2 pt-1">
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-400 border border-emerald-800/50">
                Plano Studio Cloud Ativo
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
                {projects.length} Projetos
              </span>
            </div>
          </div>

          {savedAlert && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-400 animate-in fade-in">
              <Check className="w-4 h-4" />
              <span>Perfil atualizado!</span>
            </div>
          )}
        </div>

        {/* Sonority.DAW Desktop Installer Download Card */}
        <div className="bg-gradient-to-r from-indigo-950/50 via-zinc-900/90 to-purple-950/40 border border-indigo-500/30 rounded-2xl p-6 shadow-2xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 relative overflow-hidden">
          <div className="absolute -right-16 -top-16 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

          <div className="flex items-start gap-4 relative z-10">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 to-cyan-500 p-0.5 shadow-lg shadow-indigo-600/30 shrink-0">
              <div className="w-full h-full bg-zinc-950 rounded-[14px] flex items-center justify-center">
                <Cpu className="w-7 h-7 text-indigo-400" />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-white tracking-tight">
                  Sonority.DAW Desktop (Windows 64-bit)
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 font-semibold">
                  v0.1.0 Estável
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 font-semibold">
                  ASIO & VST Nativo
                </span>
              </div>
              <p className="text-xs text-neutral-300 max-w-xl leading-relaxed">
                Aplicativo nativo instalado no seu computador. Desbloqueia suporte a drivers de áudio ASIO de ultra-baixa latência (&lt;3ms), gravação direta de interfaces de áudio, plugins VST e login direto no estúdio sem landing page.
              </p>
              <div className="flex items-center gap-3 text-[11px] text-neutral-400 pt-1">
                <span>✓ Windows 10 & 11 (x64)</span>
                <span>•</span>
                <span>✓ Escaner de Arquivos VSTs e MIDIS </span>
                <span>•</span>
                <span>✓ Gravação Direta de Interfaces de Áudio</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0 w-full lg:w-auto relative z-10">
            {/* Botão de Download Direto .EXE (Recomendado) */}
            <a
              href={companionUrl || '/downloads/Sonority.DAW_0.1.0_x64-setup.exe'}
              download={companionUrl ? undefined : 'Sonority.DAW_0.1.0_x64-setup.exe'}
              target={companionUrl ? '_blank' : undefined}
              rel={companionUrl ? 'noopener noreferrer' : undefined}
              className="px-5 py-3 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2.5 shadow-lg shadow-indigo-600/30 hover:shadow-indigo-600/50 hover:scale-[1.02] transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 text-white" />
              <div className="text-left">
                <div className="leading-tight font-extrabold">Baixar Instalador (.exe)</div>
                <div className="text-[9px] text-indigo-200 font-normal">Recomendado • Versão Completa</div>
              </div>
            </a>

            {/* Botão de Download Alternativo .MSI */}
            <a
              href="/downloads/Sonority.DAW_0.1.0_x64_en-US.msi"
              download="Sonority.DAW_0.1.0_x64_en-US.msi"
              className="px-4 py-3 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 hover:border-zinc-600 text-neutral-200 hover:text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
              title="Baixar pacote Windows Installer .msi"
            >
              <Download className="w-3.5 h-3.5 text-zinc-400" />
              <div className="text-left">
                <div className="leading-tight">Pacote .MSI</div>
                <div className="text-[9px] text-neutral-400 font-normal">Windows Installer</div>
              </div>
            </a>

            {/* Opção para customizar link externo se desejar */}
            {isEditingUrl ? (
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <input
                  type="text"
                  placeholder="Link Google Drive..."
                  value={tempUrl}
                  onChange={(e) => setTempUrl(e.target.value)}
                  className="bg-black/60 border border-zinc-700 text-xs px-2.5 py-2 rounded-xl text-white outline-none w-44 focus:border-indigo-500"
                />
                <button
                  onClick={handleSaveCompanionUrl}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer"
                >
                  OK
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
                className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                title={companionUrl ? 'Alterar link externo customizado' : 'Configurar link externo (ex: Google Drive)'}
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Projects Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Music className="w-5 h-5 text-indigo-400" />
                Meus Projetos Musicais
              </h3>
              <p className="text-xs text-neutral-400">
                Gerencie suas sessões multitrack salvas
              </p>
            </div>

            <button
              onClick={onCreateNewProject}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition-all"
            >
              <FolderPlus className="w-4 h-4" />
              Novo Projeto
            </button>
          </div>

          {/* Feedback de Exclusão */}
          {deleteAlert && (
            <div className="flex items-center gap-2 p-3 bg-rose-950/60 border border-rose-800/60 rounded-xl text-rose-300 text-xs animate-in fade-in">
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>{deleteAlert}</span>
            </div>
          )}

          {/* Project List Grid */}
          {localProjectsList.length === 0 ? (
            <div className="bg-neutral-900/40 border border-neutral-800/80 rounded-2xl p-12 text-center flex flex-col items-center justify-center">
              <Music className="w-10 h-10 text-neutral-600 mb-3" />
              <p className="text-sm font-semibold text-neutral-300 mb-1">Nenhum projeto salvo no momento</p>
              <p className="text-xs text-neutral-500 mb-4">Crie sua primeira produção ou salve uma sessão multitrack da DAW.</p>
              <button
                onClick={onCreateNewProject}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
              >
                <FolderPlus className="w-4 h-4" />
                Criar Novo Projeto
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {localProjectsList.map((project, index) => (
                <div
                  key={project.id || `proj_${project.name}_${index}`}
                  className="bg-neutral-900/80 border border-neutral-800 rounded-xl p-5 hover:border-neutral-700 transition-all flex flex-col justify-between group shadow-md"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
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
                            className="bg-neutral-950 border border-neutral-700 text-xs px-2 py-1 rounded text-white font-bold w-full outline-none"
                          />
                          <button
                            onClick={() => handleSaveRename(project.id)}
                            className="p-1 bg-indigo-600 rounded text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <h4 className="font-bold text-sm text-white group-hover:text-indigo-400 transition-colors truncate">
                          {project.name}
                        </h4>
                      )}

                      <button
                        onClick={() => handleStartRename(project)}
                        className="text-neutral-500 hover:text-neutral-300 p-1 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        title="Renomear Projeto"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] font-mono text-neutral-400 mb-4">
                      <span>{project.bpm} BPM</span>
                      <span>•</span>
                      <span>{project.tracks.length} Pistas</span>
                      <span>•</span>
                      <span>{project.timeSignature || '4/4'}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-neutral-800/80">
                    <div className="flex items-center gap-1 text-[10px] text-neutral-500">
                      <Clock className="w-3 h-3" />
                      <span>Salvo recentemente</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleDeleteProject(project)}
                        className="p-2 text-neutral-500 hover:text-rose-400 hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer"
                        title="Excluir Projeto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => onOpenProject(project)}
                        className="px-3 py-1.5 bg-neutral-800 hover:bg-indigo-600 text-neutral-200 hover:text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        Abrir
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
