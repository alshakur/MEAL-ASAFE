import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import { ROLE_PERMISSIONS } from '../utils/permissions';
import { isStaticApiUnavailable, parseJsonResponse, resolveApiUrl } from '../utils/api';
import {
  getLocalAuthStatus,
  loginLocalRolePassword,
  setupLocalRolePassword,
} from '../utils/localAuth';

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
  cloudAuthReady?: boolean;
  cloudUserEmail?: string | null;
  cloudSyncing?: boolean;
  onCloudSignIn?: () => void;
  onCloudSignOut?: () => void;
  onCloudEmailSignIn?: (email: string, password: string) => Promise<void>;
  onCloudRegister?: (email: string, password: string) => Promise<void>;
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
  cloudAuthReady = false,
  cloudUserEmail = null,
  cloudSyncing = false,
  onCloudSignIn,
  onCloudSignOut,
  onCloudEmailSignIn,
  onCloudRegister,
}) => {
  const [selectedRole, setSelectedRole] = useState<ProtectedRole>('me');
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authBackendMode, setAuthBackendMode] = useState<'server' | 'local-static'>('server');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudAuthError, setCloudAuthError] = useState<string | null>(null);
  const [cloudAuthMessage, setCloudAuthMessage] = useState<string | null>(null);
  const [cloudAuthSubmitting, setCloudAuthSubmitting] = useState(false);

  const handleCloudEmailAction = async (action: 'login' | 'register') => {
    setCloudAuthError(null);
    setCloudAuthMessage(null);
    if (!cloudEmail.trim() || !cloudPassword) {
      setCloudAuthError('Saisissez votre adresse e-mail et votre mot de passe.');
      return;
    }
    if (action === 'register' && cloudPassword.length < 6) {
      setCloudAuthError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    const handler = action === 'register' ? onCloudRegister : onCloudEmailSignIn;
    if (!handler) return;

    setCloudAuthSubmitting(true);
    try {
      await handler(cloudEmail, cloudPassword);
      setCloudPassword('');
      if (action === 'register') {
        setCloudAuthMessage(
          'Compte créé. Consultez votre boîte e-mail et vérifiez votre adresse avant de vous connecter.'
        );
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const errorMessages: Record<string, string> = {
        'auth/email-already-in-use': 'Un compte existe déjà pour cette adresse e-mail.',
        'auth/invalid-email': 'Cette adresse e-mail est invalide.',
        'auth/weak-password': 'Le mot de passe doit contenir au moins 6 caractères.',
        'auth/invalid-credential': 'Adresse e-mail ou mot de passe incorrect.',
        'auth/user-disabled': 'Ce compte a été désactivé.',
        'auth/too-many-requests': 'Trop de tentatives. Réessayez plus tard.',
        'auth/operation-not-allowed':
          'L’inscription par e-mail n’est pas activée dans la configuration Firebase.',
        'auth/network-request-failed': 'Connexion réseau impossible. Vérifiez votre connexion.',
      };
      setCloudAuthError(
        err instanceof Error && !code
          ? err.message
          : errorMessages[code || ''] || 'Échec de l’authentification. Réessayez.'
      );
    } finally {
      setCloudAuthSubmitting(false);
    }
  };

  const fetchAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await fetch(resolveApiUrl('/api/auth/status'), { cache: 'no-store' });
      const parsed = await parseJsonResponse<AuthStatusResponse & { error?: string }>(res);

      if (isStaticApiUnavailable(parsed)) {
        // Static hosting fallback (e.g. GitHub Pages returning index.html or 404/405 for /api/*)
        setAuthBackendMode('local-static');
        setAuthStatus(getLocalAuthStatus());
        return;
      }

      if (!parsed.isJson || !parsed.data) {
        throw new Error(`Statut serveur invalide (HTTP ${parsed.status}).`);
      }

      if (!parsed.ok) {
        throw new Error(parsed.data.error || `Statut serveur indisponible (${parsed.status}).`);
      }

      setAuthBackendMode('server');
      setAuthStatus(parsed.data);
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
  const meStatus = authStatus?.roles.me;
  const directionStatus = authStatus?.roles.direction;
  const needsSetup = Boolean(authStatus && roleStatus && !roleStatus.configured);
  const isTemporarySetup = Boolean(roleStatus && roleStatus.configured && roleStatus.source === 'setup');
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
      if (authBackendMode === 'local-static') {
        const result = needsSetup
          ? await setupLocalRolePassword(selectedRole, password, confirmPassword)
          : await loginLocalRolePassword(selectedRole, password);

        if (!result.ok) {
          if ('needsSetup' in result && result.needsSetup) {
            setAuthStatus(getLocalAuthStatus());
          }
          setFormError(result.error);
          return;
        }

        setAuthStatus(getLocalAuthStatus());
        setPassword('');
        setConfirmPassword('');
        onAuthenticated({
          role: selectedRole,
          token: null,
          expiresAt: result.expiresAt,
        });
        return;
      }

      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const bodyPayload = needsSetup
        ? { role: selectedRole, password, confirmPassword }
        : { role: selectedRole, password };

      const res = await fetch(resolveApiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });

      const parsed = await parseJsonResponse<{
        token?: string;
        role?: ProtectedRole;
        expiresAt?: number;
        error?: string;
        needsSetup?: boolean;
      }>(res);

      if (isStaticApiUnavailable(parsed)) {
        setAuthBackendMode('local-static');
        setAuthStatus(getLocalAuthStatus());
        setFormError(
          'Aucun serveur /api détecté sur cet hébergement. Le mode local sécurisé (navigateur) a été activé — veuillez valider à nouveau.'
        );
        return;
      }

      const payload = parsed.data ?? {};
      if (!parsed.ok || !payload.token || !payload.role) {
        if (payload.needsSetup || parsed.status === 409) {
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
                {meStatus && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      meStatus.configured
                        ? isMe
                          ? 'bg-emerald-200'
                          : 'bg-emerald-400'
                        : isMe
                        ? 'bg-amber-200'
                        : 'bg-amber-400'
                    }`}
                    title={meStatus.configured ? 'Mot de passe actif' : 'À activer'}
                  />
                )}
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
                {directionStatus && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      directionStatus.configured
                        ? !isMe
                          ? 'bg-emerald-200'
                          : 'bg-emerald-400'
                        : !isMe
                        ? 'bg-amber-100'
                        : 'bg-amber-400'
                    }`}
                    title={directionStatus.configured ? 'Mot de passe actif' : 'À activer'}
                  />
                )}
              </button>
            </div>

            {authStatus && roleStatus && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 -mt-3 px-0.5">
                <span className="flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      roleStatus.configured ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span>
                    {authBackendMode === 'local-static'
                      ? roleStatus.configured
                        ? 'Mode statique (GitHub) : mot de passe local actif sur ce navigateur'
                        : 'Mode statique (GitHub) : définissez un mot de passe local ci-dessous'
                      : roleStatus.configured
                      ? roleStatus.source === 'env'
                        ? 'Protection active (secrets serveur permanents)'
                        : 'Protection active (session serveur en mémoire)'
                      : 'Protection inactive — définissez un mot de passe ci-dessous'}
                  </span>
                </span>
              </div>
            )}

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
                    {authBackendMode === 'local-static' ? (
                      <>
                        Hébergement statique sans serveur <span className="font-mono-num">/api</span> détecté : aucun mot de passe local n’est encore défini pour <strong>{activeRoleMeta.label}</strong> sur ce navigateur. Choisissez un mot de passe (min. {minLen} caractères) ; son empreinte salée sera enregistrée localement.
                      </>
                    ) : (
                      <>
                        Premier lancement : aucun mot de passe n’est encore configuré pour <strong>{activeRoleMeta.label}</strong>. Choisissez un mot de passe (min. {minLen} caractères) ; il sera haché et verrouillé côté serveur.
                      </>
                    )}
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

                {(needsSetup || isTemporarySetup || authBackendMode === 'local-static') && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {authBackendMode === 'local-static' ? (
                      <>
                        Protection locale uniquement sur ce navigateur. Pour une authentification serveur partagée et la synthèse IA, déployez <span className="font-mono-num">server.ts</span> (Cloud Run / Node) et configurez <span className="font-mono-num">VITE_API_BASE_URL</span>.
                      </>
                    ) : (
                      <>
                        Pour rendre les mots de passe permanents après redémarrage, configurez{' '}
                        <span className="font-mono-num">ME_ACCESS_PASSWORD</span> et{' '}
                        <span className="font-mono-num">DIRECTION_ACCESS_PASSWORD</span> dans les secrets serveur.
                      </>
                    )}
                  </p>
                )}
              </form>
            )}
          </div>

          {/* Visitor Read-Only Entry & Optional Firebase Cloud Auth */}
          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-400/12">
            <button
              type="button"
              onClick={onEnterVisitor}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-400/20 hover:bg-slate-50 dark:hover:bg-white/[0.04] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-sky-500" />
              <span>Accéder en mode Visiteur (lecture seule)</span>
            </button>

            {onCloudSignIn && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 px-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <Cloud className={`w-3.5 h-3.5 shrink-0 ${cloudUserEmail ? 'text-emerald-400' : 'text-slate-400'}`} />
                  <span className="truncate">
                    {cloudUserEmail ? `Cloud : ${cloudUserEmail}` : 'Cloud Firestore & IA (optionnel)'}
                  </span>
                </div>
                {cloudUserEmail && onCloudSignOut ? (
                  <button
                    type="button"
                    onClick={onCloudSignOut}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-400 font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Délier</span>
                  </button>
                ) : (
                  <>
                    {onCloudEmailSignIn && onCloudRegister && (
                      <div className="space-y-2">
                        <input
                          type="email"
                          name="cloudEmail"
                          autoComplete="email"
                          aria-label="Adresse e-mail du compte cloud"
                          placeholder="Adresse e-mail"
                          value={cloudEmail}
                          onChange={(e) => setCloudEmail(e.target.value)}
                          disabled={!cloudAuthReady || cloudAuthSubmitting || cloudSyncing}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-400/20 bg-white dark:bg-[#060D17] text-slate-900 dark:text-white px-3 py-2 text-xs focus:border-teal-500 transition-colors"
                        />
                        <input
                          type="password"
                          name="cloudPassword"
                          autoComplete="current-password"
                          aria-label="Mot de passe du compte cloud"
                          placeholder="Mot de passe (6 caractères minimum)"
                          value={cloudPassword}
                          onChange={(e) => setCloudPassword(e.target.value)}
                          disabled={!cloudAuthReady || cloudAuthSubmitting || cloudSyncing}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-400/20 bg-white dark:bg-[#060D17] text-slate-900 dark:text-white px-3 py-2 text-xs focus:border-teal-500 transition-colors"
                        />
                        {cloudAuthError && (
                          <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-300">
                            {cloudAuthError}
                          </p>
                        )}
                        {cloudAuthMessage && (
                          <p role="status" className="text-[11px] text-emerald-700 dark:text-emerald-300">
                            {cloudAuthMessage}
                          </p>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCloudEmailAction('login')}
                            disabled={!cloudAuthReady || cloudAuthSubmitting || cloudSyncing}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-[11px] font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                          >
                            {cloudAuthSubmitting && <Loader2 className="w-3 h-3 animate-spin" />}
                            Connexion e-mail
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCloudEmailAction('register')}
                            disabled={!cloudAuthReady || cloudAuthSubmitting || cloudSyncing}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-400/20 px-3 py-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] disabled:opacity-50"
                          >
                            <UserPlus className="w-3 h-3" />
                            Créer un compte
                          </button>
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={onCloudSignIn}
                      disabled={!cloudAuthReady || cloudSyncing || cloudAuthSubmitting}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-400/20 px-3 py-2 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-white/[0.04] disabled:opacity-50"
                    >
                      {cloudSyncing && <Loader2 className="w-3 h-3 animate-spin" />}
                      Connecter avec Google
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
