import type { User } from 'firebase/auth';
import { CheckCircle2, Loader2, LogIn, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { saveUserProfileCpf, signInWithGoogle } from '../services/authService';
import type { UserProfile } from '../types/newspaper';
import { formatCpf, isValidCpf } from '../utils/cpfAndSlug';

interface AuthModalProps {
  isOpen: boolean;
  user: User | null;
  profile: UserProfile | null;
  onClose: () => void;
  onProfileSaved: (profile: UserProfile) => void;
}

export function AuthModal({
  isOpen,
  user,
  profile,
  onClose,
  onProfileSaved,
}: AuthModalProps) {
  const [cpfInput, setCpfInput] = useState(profile?.cpf ? formatCpf(profile.cpf) : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível entrar com a conta Google.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCpf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!isValidCpf(cpfInput)) {
      setError('CPF inválido. Verifique os 11 dígitos e tente novamente.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const saved = await saveUserProfileCpf(user, cpfInput);
      onProfileSaved(saved);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao salvar CPF do cadastro.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#0f2342]/60 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-md border-t-4 border-[#0f2342] bg-[#fdfbf3] p-5 shadow-2xl sm:border-2">
        <div className="flex items-start justify-between gap-3 border-b border-[#0f2342]/20 pb-3">
          <div>
            <h2 className="font-newspaper-title text-xl font-bold text-[#0f2342]">
              {user ? 'Complete seu CPF' : 'Entrar no Diário do Ipiranga'}
            </h2>
            <p className="mt-0.5 text-xs text-[#486581]">
              {user
                ? 'O CPF garante segurança e controla o limite de 1 anúncio gratuito ativo.'
                : 'Use sua conta Google para anunciar e acompanhar suas estatísticas.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-[#0f2342] hover:bg-[#0f2342]/10"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-3 border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}

        {!user ? (
          <div className="mt-5 space-y-4">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="flex min-h-[46px] w-full items-center justify-center gap-2.5 border border-[#0f2342] bg-white px-4 py-2.5 text-sm font-bold text-[#0f2342] shadow-sm transition hover:bg-[#0f2342] hover:text-[#fdfbf3] disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              Continuar com Google
            </button>
            <p className="text-center text-[11px] text-[#486581]">
              Login seguro via Google Authentication.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSaveCpf} className="mt-4 space-y-4">
            <div className="flex items-center gap-3 rounded border border-[#0f2342]/20 bg-white/80 p-3">
              {user.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Usuário'}
                  className="h-10 w-10 rounded-full border border-[#0f2342]/20"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-[#0f2342]">
                  {user.displayName || 'Conta Google'}
                </div>
                <div className="truncate text-xs text-[#486581]">{user.email}</div>
              </div>
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#0f2342]">
                CPF do anunciante
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={cpfInput}
                onChange={(e) => setCpfInput(formatCpf(e.target.value))}
                placeholder="000.000.000-00"
                maxLength={14}
                required
                className="mt-1 min-h-[44px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-base font-medium text-[#0f2342] focus:border-[#0f2342] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 bg-[#0f2342] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#fdfbf3] transition hover:bg-amber-700 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              Salvar CPF e continuar
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
