import React from 'react';
import { AlertTriangle, ExternalLink, RotateCcw } from 'lucide-react';
import { FIREBASE_CONSOLE_DB_URL } from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isQuotaError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'Erreur inattendue';
    let parsedMessage = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        parsedMessage = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
      }
    } catch {
      // keep raw message
    }
    const isQuotaError =
      /quota exceeded/i.test(parsedMessage) ||
      /Free daily .* \(free tier database\)/i.test(parsedMessage);

    return {
      hasError: true,
      message: parsedMessage,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Interruption du service de synchronisation
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Vos données locales restent préservées dans le navigateur. Vous pouvez recharger l&apos;interface ou vérifier les accès cloud.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-100 dark:bg-slate-800/80 p-3 text-xs font-mono-num text-slate-700 dark:text-slate-300 break-words">
            {this.state.message}
          </div>

          {this.state.isQuotaError && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <p>
                Le quota journalier gratuit Firestore a été atteint (réinitialisation à minuit heure du Pacifique).
              </p>
              <a
                href={FIREBASE_CONSOLE_DB_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300 underline"
              >
                <span>Gérer le quota dans la console Firebase</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '', isQuotaError: false })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réessayer</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[#0B2545] hover:bg-[#134074] text-white text-xs font-semibold"
            >
              Recharger l&apos;application
            </button>
          </div>
        </div>
      </div>
    );
  }
}
