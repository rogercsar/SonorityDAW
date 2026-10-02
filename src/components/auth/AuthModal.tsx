import React, { useState, useEffect } from 'react';
import { supabase, isSupabaseConfigured } from '../../services/supabase';
import { X, Lock, Mail, User, AlertCircle, CheckCircle, Sparkles, Eye, EyeOff, ArrowLeft, KeyRound, HardDrive, WifiOff } from 'lucide-react';
import {
  isTauriDesktop,
  saveDesktopUserProfile,
  verifyDesktopOfflineLogin,
  listDesktopUserProfiles,
  DesktopUserProfile,
} from '../../services/desktopStorage';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onSuccess: (user: any) => void;
}

type ModalScreen = 'login' | 'register' | 'forgot';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  onClose,
  onSuccess,
}) => {
  const [screen, setScreen] = useState<ModalScreen>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [localProfiles, setLocalProfiles] = useState<DesktopUserProfile[]>([]);

  useEffect(() => {
    setScreen(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (isOpen && isTauriDesktop()) {
      listDesktopUserProfiles().then((profiles) => {
        setLocalProfiles(profiles);
        if (profiles.length > 0 && !email) {
          setEmail(profiles[0].email);
          if (profiles[0].fullName) {
            setFullName(profiles[0].fullName);
          }
        }
      }).catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const resetMessages = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const navigateTo = (s: ModalScreen) => {
    resetMessages();
    setScreen(s);
  };

  // ─── Forgot Password ─────────────────────────────────────────────────────────
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!email) {
      setErrorMsg('Informe seu e-mail para receber o link de redefinição.');
      return;
    }
    setLoading(true);
    try {
      if (!isSupabaseConfigured) {
        await new Promise((r) => setTimeout(r, 600));
        setSuccessMsg('Link de redefinição enviado! (Modo Local — sem envio real de e-mail)');
        setLoading(false);
        return;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setSuccessMsg('E-mail enviado! Verifique sua caixa de entrada para redefinir a senha.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao enviar e-mail de redefinição.');
    } finally {
      setLoading(false);
    }
  };

  // ─── Login / Register ─────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);

    if (!email || !password) {
      setErrorMsg('Por favor, preencha todos os campos obrigatórios.');
      setLoading(false);
      return;
    }
    if (password.length < 6) {
      setErrorMsg('A senha deve ter no mínimo 6 caracteres.');
      setLoading(false);
      return;
    }

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    // Se estiver sem internet ou em modo local sem Supabase
    if (!isSupabaseConfigured || (isOffline && screen === 'login')) {
      if (screen === 'login' && isTauriDesktop()) {
        const offlineUser = await verifyDesktopOfflineLogin(email, password);
        if (offlineUser) {
          setSuccessMsg('Conectado em Modo Studio Offline (Perfil Local no Desktop)!');
          setTimeout(() => {
            onSuccess(offlineUser);
            onClose();
          }, 400);
          setLoading(false);
          return;
        } else if (isOffline) {
          setErrorMsg('Computador offline. Verifique a senha ou conecte à internet para sincronizar.');
          setLoading(false);
          return;
        }
      }

      const mockUser = {
        id: 'user-local-' + Date.now(),
        email,
        user_metadata: { full_name: fullName || 'Produtor Sonority' },
      };

      if (isTauriDesktop()) {
        try {
          await saveDesktopUserProfile(mockUser, password);
        } catch (e) {
          console.warn('Erro ao salvar pasta de perfil local:', e);
        }
      } else {
        try {
          localStorage.setItem('sonority_user', JSON.stringify(mockUser));
        } catch (e) {
          console.warn('Erro ao salvar usuário localmente:', e);
        }
      }

      setSuccessMsg(
        screen === 'login'
          ? 'Login efetuado com sucesso (Modo Studio Local)!'
          : 'Conta criada com sucesso! Pasta de perfil configurada no desktop.'
      );
      setTimeout(() => {
        onSuccess(mockUser);
        onClose();
      }, 400);
      return;
    }

    try {
      if (screen === 'login') {
        let authUser: any = null;
        try {
          const { data, error } = await supabase.auth.signInWithPassword({ email, password });
          if (error) throw error;
          authUser = data.user;
        } catch (onlineErr: any) {
          const errMsg = (onlineErr?.message || '').toLowerCase();
          // Se falhou por motivo de rede/timeout/offline, tenta validar contra o perfil local do desktop
          if (isTauriDesktop() && (errMsg.includes('fetch') || errMsg.includes('network') || errMsg.includes('failed') || !navigator.onLine)) {
            const offlineUser = await verifyDesktopOfflineLogin(email, password);
            if (offlineUser) {
              setSuccessMsg('Conectado em Modo Offline (Perfil Local do Desktop)!');
              setTimeout(() => { onSuccess(offlineUser); onClose(); }, 500);
              return;
            }
          }
          throw onlineErr;
        }

        // Salva/atualiza pasta de perfil local com credenciais offline
        if (isTauriDesktop() && authUser) {
          await saveDesktopUserProfile(authUser, password);
        }

        setSuccessMsg('Login efetuado com sucesso!');
        setTimeout(() => { onSuccess(authUser); onClose(); }, 500);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName || 'Produtor Sonority',
              avatar_url: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(email)}`,
            },
          },
        });
        if (error) throw error;

        // Cria pasta de perfil local no desktop logo após cadastro
        if (isTauriDesktop() && data.user) {
          await saveDesktopUserProfile(data.user, password);
        }

        setSuccessMsg('Conta criada! Perfil local configurado no computador.');
        setTimeout(() => { onSuccess(data.user); onClose(); }, 500);
      }
    } catch (err: any) {
      let friendlyMsg = err.message || 'Erro ao realizar autenticação.';
      if (friendlyMsg.includes('Invalid login credentials')) {
        friendlyMsg = 'E-mail ou senha incorretos. Caso seja seu primeiro acesso, clique em "Criar conta gratuitamente" abaixo.';
      } else if (friendlyMsg.includes('Email not confirmed')) {
        friendlyMsg = 'E-mail ainda não confirmado. Verifique sua caixa de entrada ou confirme no painel do Supabase.';
      } else if (friendlyMsg.includes('User already registered')) {
        friendlyMsg = 'Este e-mail já está cadastrado. Alterne para a aba de Login.';
      } else if (friendlyMsg.includes('Password should be at least')) {
        friendlyMsg = 'A senha deve conter no mínimo 6 caracteres.';
      } else if (friendlyMsg.includes('Failed to fetch') || friendlyMsg.includes('network')) {
        friendlyMsg = 'Sem conexão com a internet e nenhum perfil local compatível encontrado.';
      }
      setErrorMsg(friendlyMsg);
    } finally {
      setLoading(false);
    }
  };

  const AlertBanner = ({ msg, type }: { msg: string; type: 'error' | 'success' }) =>
    type === 'error' ? (
      <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 flex items-center gap-2 text-xs text-rose-300">
        <AlertCircle className="w-4 h-4 flex-shrink-0" />
        <span>{msg}</span>
      </div>
    ) : (
      <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/60 flex items-center gap-2 text-xs text-emerald-300">
        <CheckCircle className="w-4 h-4 flex-shrink-0" />
        <span>{msg}</span>
      </div>
    );

  const inputBase =
    'w-full bg-neutral-950 border border-neutral-800 rounded-xl py-2 text-xs text-white placeholder-neutral-500 outline-none focus:border-indigo-500 transition-colors';

  const renderForgot = () => (
    <form onSubmit={handleForgotPassword} className="p-6 space-y-4">
      <div className="flex items-start gap-2 mb-1">
        <KeyRound className="w-4 h-4 text-indigo-400 mt-0.5 flex-shrink-0" />
        <p className="text-xs text-neutral-300">
          Digite seu e-mail e enviaremos um link para redefinir sua senha.
        </p>
      </div>

      {errorMsg && <AlertBanner msg={errorMsg} type="error" />}
      {successMsg && <AlertBanner msg={successMsg} type="success" />}

      <div className="space-y-1">
        <label className="text-xs font-semibold text-neutral-300">E-mail</label>
        <div className="relative">
          <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
          <input
            type="email"
            placeholder="seu.email@exemplo.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            required
            className={`${inputBase} pl-9 pr-4`}
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full py-2.5 rounded-xl font-bold text-xs text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
      >
        {loading ? 'Enviando...' : 'Enviar Link de Redefinição'}
      </button>

      <div className="text-center pt-1">
        <button
          type="button"
          onClick={() => navigateTo('login')}
          className="text-xs text-neutral-400 hover:text-indigo-400 transition-colors flex items-center gap-1 mx-auto"
        >
          <ArrowLeft className="w-3 h-3" />
          Voltar ao Login
        </button>
      </div>
    </form>
  );

  const renderForm = () => (
    <form onSubmit={handleSubmit} className="p-6 space-y-4">
      {errorMsg && <AlertBanner msg={errorMsg} type="error" />}
      {successMsg && <AlertBanner msg={successMsg} type="success" />}

      {screen === 'register' && (
        <div className="space-y-1">
          <label className="text-xs font-semibold text-neutral-300">Nome de Produtor / Artista</label>
          <div className="relative">
            <User className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="ex: Alex Beats"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              className={`${inputBase} pl-9 pr-4`}
            />
          </div>
        </div>
      )}

      {typeof navigator !== 'undefined' && !navigator.onLine && (
        <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/60 flex items-center gap-2 text-xs text-amber-300">
          <WifiOff className="w-4 h-4 flex-shrink-0" />
          <span>Modo Offline: Você pode acessar diretamente utilizando o perfil salvo neste computador.</span>
        </div>
      )}

      {screen === 'login' && localProfiles.length > 0 && (
        <div className="space-y-1.5 p-3 rounded-xl bg-neutral-900/80 border border-neutral-800">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-400">
            <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
            <span>Perfis salvos neste computador (Desktop):</span>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {localProfiles.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setEmail(p.email);
                  if (p.fullName) setFullName(p.fullName);
                }}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all border ${
                  email.toLowerCase() === p.email.toLowerCase()
                    ? 'bg-indigo-600/30 border-indigo-500 text-white font-medium'
                    : 'bg-neutral-800/60 border-neutral-700/60 text-neutral-300 hover:bg-neutral-700/60'
                }`}
              >
                <img
                  src={p.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(p.email)}`}
                  alt={p.fullName}
                  className="w-4 h-4 rounded-full bg-neutral-700 flex-shrink-0"
                />
                <span className="truncate max-w-[140px]">{p.fullName || p.email}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1">
        <label className="text-xs font-semibold text-neutral-300">E-mail</label>
        <div className="relative">
          <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
          <input
            type="email"
            placeholder="seu.email@exemplo.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            required
            className={`${inputBase} pl-9 pr-4`}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs font-semibold text-neutral-300">Senha</label>
        <div className="relative">
          <Lock className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
          <input
            type={showPassword ? 'text' : 'password'}
            placeholder="Mínimo de 6 caracteres"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            required
            className={`${inputBase} pl-9 pr-10`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="absolute right-3 top-2.5 text-neutral-500 hover:text-indigo-400 transition-colors"
            tabIndex={-1}
            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>

        {screen === 'login' && (
          <div className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={() => navigateTo('forgot')}
              className="text-xs text-neutral-500 hover:text-indigo-400 transition-colors"
            >
              Esqueci minha senha
            </button>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full py-2.5 rounded-xl font-bold text-xs text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
      >
        {loading ? 'Processando...' : screen === 'login' ? 'Entrar no Studio' : 'Criar Minha Conta Grátis'}
      </button>

      <div className="text-center pt-2 space-y-2">
        <button
          type="button"
          onClick={() => navigateTo(screen === 'login' ? 'register' : 'login')}
          className="text-xs text-neutral-400 hover:text-indigo-400 transition-colors"
        >
          {screen === 'login'
            ? 'Ainda não tem conta? Crie gratuitamente'
            : 'Já possui cadastro? Clique para entrar'}
        </button>

        {/*<div className="pt-1 border-t border-neutral-800/80">
          <button
            type="button"
            onClick={() => {
              const guestUser = {
                id: 'guest-' + Date.now(),
                email: 'offline@sonority.local',
                user_metadata: { full_name: 'Produtor Sonority (Offline)' },
              };
              try {
                localStorage.setItem('sonority_user', JSON.stringify(guestUser));
              } catch {}
              onSuccess(guestUser);
              onClose();
            }}
            className="text-[11px] text-neutral-400 hover:text-indigo-300 transition-colors"
          >
            Continuar sem login (Modo Convidado / Offline)
          </button>
        </div>*/}
      </div>
    </form>
  );

  const headerTitle: Record<ModalScreen, string> = {
    login: 'Entrar no Sonority DAW',
    register: 'Criar Conta de Produtor',
    forgot: 'Redefinir Senha',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-5 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">{headerTitle[screen]}</h3>
              <p className="text-xs text-neutral-400">Sincronize projetos, samples e presets na nuvem</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Abas Alternadoras: Entrar / Criar Conta */}
        {screen !== 'forgot' && (
          <div className="grid grid-cols-2 p-1.5 bg-neutral-950/70 border-b border-neutral-800 gap-1.5">
            <button
              type="button"
              onClick={() => navigateTo('login')}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${screen === 'login'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40'
                }`}
            >
              Entrar (Login)
            </button>
            <button
              type="button"
              onClick={() => navigateTo('register')}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${screen === 'register'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40'
                }`}
            >
              Criar Conta (Cadastro)
            </button>
          </div>
        )}

        {/* Body */}
        {screen === 'forgot' ? renderForgot() : renderForm()}
      </div>
    </div>
  );
};
