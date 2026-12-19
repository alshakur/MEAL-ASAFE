import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { ROLE_PERMISSIONS } from '../utils/permissions';

export type ProtectedRole = 'me' | 'direction';

export interface AuthSession {
  role: 'me' | 'direction' | 'visitor';
  token: string | null;
  expiresAt: number | null;
}

interface RoleCredentialStatus {
  configured: boolean;
  source: 'env' | 'setup' | 'unset';
}

interface AuthStatusResponse {
  roles: {
    me: RoleCredentialStatus;
    direction: RoleCredentialStatus;
  };
  minPasswordLength: number;
}

interface LoginPageProps {
  projectName: string;
  projectCode: string;
  organization: string;
  country: string;
  activeYear: number;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onAuthenticated: (session: AuthSession) => void;
  onEnterVisitor: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  projectName,
  projectCode,
  organization,
  country,
  activeYear,
  darkMode,
  onToggleDarkMode,
  onAuthenticated,
  onEnterVisitor,
}) => {
  const [selectedRole, setSelectedRole] = useState<ProtectedRole>('me');
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Statut serveur indisponible (${res.status}).`);
      }
      const data = (await res.json()) as AuthStatusResponse;
      setAuthStatus(data);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Impossible de contacter le serveur d’authentification.'
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  const roleStatus = authStatus?.roles[selectedRole];
  const needsSetup = Boolean(authStatus && roleStatus && !roleStatus.configured);
  const minLen = authStatus?.minPasswordLength ?? 8;

  const handleRoleChange = (role: ProtectedRole) => {
    setSelectedRole(role);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!password) {
      setFormError('Veuillez saisir un mot de passe.');
      return;
    }

    if (needsSetup) {
      if (password.length < minLen) {
        setFormError(`Le mot de passe doit contenir au moins ${minLen} caractères.`);
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Les deux mots de passe ne correspondent pas.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const bodyPayload = needsSetup
        ? { role: selectedRole, password, confirmPassword }
        : { role: selectedRole, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        token?: string;
        role?: ProtectedRole;
        expiresAt?: number;
        error?: string;
        needsSetup?: boolean;
      };

      if (!res.ok || !payload.token || !payload.role) {
        if (payload.needsSetup) {
          await fetchAuthStatus();
        }
        setFormError(payload.error || 'Authentification refusée. Vérifiez vos identifiants.');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      onAuthenticated({
        role: payload.role,
        token: payload.token,
        expiresAt: typeof payload.expiresAt === 'number' ? payload.expiresAt : null,
      });
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Erreur réseau lors de la vérification du mot de passe.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isMe = selectedRole === 'me';
  const activeRoleMeta = ROLE_PERMISSIONS[selectedRole];

  return (
    <div className="min-h-screen ambient-grid-canvas flex flex-col justify-center items-center p-4 sm:p-6 relative text-slate-900 dark:text-slate-100">
      {/* Top-right theme switch */}
      <button
        type="button"
        onClick={onToggleDarkMode}
        className="absolute top-4 right-4 p-2 rounded-lg border border-slate-300/80 dark:border-slate-400/15 bg-white/80 dark:bg-[#0E1726]/80 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-600 dark:text-slate-300 transition-colors"
        aria-label="Basculer thème clair/sombre"
      >
        {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="w-full max-w-4xl rounded-2xl border border-slate-200/90 dark:border-slate-400/15 bg-white dark:bg-[#0E1726] shadow-xl dark:shadow-2xl dark:shadow-black/40 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Branding & Role Overview Panel */}
        <section className="lg:col-span-5 bg-[#09121E] text-slate-200 p-7 sm:p-8 flex flex-col justify-between gap-8 border-b lg:border-b-0 lg:border-r border-slate-400/12">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-[#0D9488] to-[#0369A1] border border-white/20 flex items-center justify-center text-white font-bold text-sm tracking-wider font-mono-num shrink-0">
                {projectCode.slice(0, 3)}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white tracking-tight truncate">
                  {projectName}
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num truncate">
                  {organization} · {country} · {activeYear}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-xl font-bold text-white tracking-tight leading-snug">
                Portail d’accès sécurisé MEAL
              </h1>
              <p className="text-xs text-slate-400 leading-relaxed">
                Authentifiez-vous selon votre profil pour accéder au suivi des activités, aux indicateurs GAR, au budget et aux synthèses décisionnelles.
              </p>
            </div>

            {/* Quiet unboxed role summary */}
            <div className="space-y-3 pt-2 border-t border-slate-400/12">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                Niveaux d’habilitation
              </div>

              <div className="flex items-start gap-2.5 text-xs">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-teal-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">Chargé S&amp;E</div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Accès complet : import Excel/CSV, saisie, audit qualité, budget &amp; IA.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-xs">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">Direction</div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Éditeur restreint : validation statuts/risques, signatures d’audit &amp; IA exécutive.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-xs">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">Visiteur</div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Lecture seule : vue stratégique, indicateurs, cartographie &amp; rapport PDF.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="text-[10.5px] font-mono-num text-slate-500 flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-teal-500 shrink-0" />
            <span>Mots de passe vérifiés côté serveur</span>
          </div>
        </section>

        {/* Right Authentication Form Panel */}
        <section className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-bold text-[#0B2545] dark:text-white tracking-tight">
                {needsSetup ? 'Configuration initiale du profil' : 'Connexion à l’espace'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {needsSetup
                  ? `Définissez le mot de passe du profil « ${activeRoleMeta.label} » pour activer la protection.`
                  : 'Sélectionnez votre profil puis saisissez votre mot de passe.'}
              </p>
            </div>

            {/* Role Selector (Protected Roles) */}
            <div
              role="radiogroup"
              aria-label="Profil d’authentification"
              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#060D17] border border-slate-200 dark:border-slate-400/15"
            >
              <button
                type="button"
                role="radio"
                aria-checked={isMe}
                onClick={() => handleRoleChange('me')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  isMe
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>Suivi &amp; Évaluation</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!isMe}
                onClick={() => handleRoleChange('direction')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  !isMe
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Direction</span>
              </button>
            </div>

            {statusLoading ? (
              <div className="py-10 flex items-center justify-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-teal-500" />
                <span>Vérification de la configuration d’accès...</span>
              </div>
            ) : statusError ? (
              <div className="rounded-lg border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-800 dark:text-rose-200 space-y-3">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{statusError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchAuthStatus()}
                  className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                >
                  Réessayer
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {needsSetup && (
                  <div className="rounded-lg border border-amber-300/80 dark:border-amber-600/40 bg-amber-50/80 dark:bg-amber-950/25 px-3.5 py-2.5 text-[11.5px] text-amber-900 dark:text-amber-200 leading-relaxed">
                    Premier lancement : aucun mot de passe n’est encore configuré pour <strong>{activeRoleMeta.label}</strong>. Choisissez un mot de passe (min. {minLen} caractères) ; il sera haché et verrouillé côté serveur.
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="rolePassword"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {needsSetup
                      ? `Nouveau mot de passe (${activeRoleMeta.label})`
                      : `Mot de passe (${activeRoleMeta.label})`}
                  </label>
                  <div className="relative">
                    <input
                      id="rolePassword"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={needsSetup ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder={
                        needsSetup
                          ? `Minimum ${minLen} caractères`
                          : 'Saisir le mot de passe du profil'
                      }
                      disabled={submitting}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-400/20 bg-white dark:bg-[#060D17] text-slate-900 dark:text-white px-3.5 py-2.5 pr-10 text-sm focus:border-teal-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {needsSetup && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="rolePasswordConfirm"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Confirmer le mot de passe
                    </label>
                    <div className="relative">
                      <input
                        id="rolePasswordConfirm"
                        name="confirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder="Ressaisir le mot de passe"
                        disabled={submitting}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-400/20 bg-white dark:bg-[#060D17] text-slate-900 dark:text-white px-3.5 py-2.5 pr-10 text-sm focus:border-teal-500 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={
                          showConfirmPassword
                            ? 'Masquer la confirmation'
                            : 'Afficher la confirmation'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {formError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className={`w-full py-2.5 px-4 rounded-lg text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
                    isMe
                      ? 'bg-teal-600 hover:bg-teal-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Vérification en cours...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {needsSetup
                          ? `Activer et accéder (${activeRoleMeta.label})`
                          : `Se connecter (${activeRoleMeta.label})`}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>

                {needsSetup && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Pour conserver ces mots de passe de façon permanente en production, définissez{' '}
                    <span className="font-mono-num">ME_ACCESS_PASSWORD</span> et{' '}
                    <span className="font-mono-num">DIRECTION_ACCESS_PASSWORD</span> dans les secrets serveur.
                  </p>
                )}
              </form>
            )}
          </div>

          {/* Visitor Read-Only Entry */}
          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-400/12">
            <button
              type="button"
              onClick={onEnterVisitor}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-400/20 hover:bg-slate-50 dark:hover:bg-white/[0.04] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-sky-500" />
              <span>Accéder en mode Visiteur (lecture seule)</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
