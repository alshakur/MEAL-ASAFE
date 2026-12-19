import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  Award,
  Check,
  Compass,
  Copy,
  Lock,
  RefreshCw,
  ThumbsUp,
} from 'lucide-react';
import { getFreshFirebaseIdToken } from '../../firebase';
import { isStaticApiUnavailable, parseJsonResponse, resolveApiUrl } from '../../utils/api';
import { AnalysisFocus } from '../../types/meal';
import { ComputedMealMetrics, formatMoney } from '../../utils/auditEngine';

interface GeminiMealAnalysis {
  headline: string;
  executiveSummary: string;
  priorities: string[];
  riskAlerts: string[];
  recommendedActions: string[];
}

interface GeminiResponsePayload {
  generatedAt: string;
  focus: AnalysisFocus;
  analysis: GeminiMealAnalysis;
}

interface Module8AnalysisProps {
  metrics: ComputedMealMetrics;
  projectId?: string;
  projectName?: string;
  projectCode?: string;
  activeYear?: number;
  isAuthenticated?: boolean;
  onRequestSignIn?: () => void;
  onOpenReportModal: () => void;
  canUseAi?: boolean;
  allowedAiFocus?: AnalysisFocus[];
}

const FOCUS_OPTIONS: Array<{ id: AnalysisFocus; label: string }> = [
  { id: 'executive', label: 'Synthèse exécutive' },
  { id: 'risks', label: 'Risques & écarts' },
  { id: 'audit', label: 'Préparation audit' },
];

export const Module8Analysis: React.FC<Module8AnalysisProps> = ({
  metrics: m,
  projectId = 'proj-ve-asafe',
  projectName = 'Voix EssentiELLES',
  projectCode = 'VE',
  activeYear = 2026,
  isAuthenticated = false,
  onRequestSignIn,
  onOpenReportModal,
  canUseAi = true,
  allowedAiFocus = ['executive', 'risks', 'audit'],
}) => {
  const availableFocusOptions = FOCUS_OPTIONS.filter((opt) => allowedAiFocus.includes(opt.id));
  const [focus, setFocus] = useState<AnalysisFocus>(availableFocusOptions[0]?.id || 'executive');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<GeminiResponsePayload | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (availableFocusOptions.length > 0 && !availableFocusOptions.some((o) => o.id === focus)) {
      setFocus(availableFocusOptions[0].id);
    }
  }, [availableFocusOptions, focus]);

  const isBaselineVe2026 = projectId === 'proj-ve-asafe' && activeYear === 2026 && m.totalActs >= 5;

  const handleRunAiAnalysis = async () => {
    setAiError(null);
    setLoadingAi(true);
    try {
      const token = await getFreshFirebaseIdToken();
      if (!token) {
        setAiError('Session Firebase expirée ou déconnectée. Reconnectez-vous avec Google.');
        setLoadingAi(false);
        return;
      }

      const response = await fetch(resolveApiUrl('/api/gemini/analyze'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          projectName,
          projectCode,
          activeYear,
          focus,
          summaryMetrics: {
            totalActivities: m.totalActs,
            completedActivities: m.trackerDone,
            physicalRate: m.physicalRate,
            trackerRate: m.execRateTracker,
            indicatorRate: m.indicatorRate ?? 0,
            measurableIndicators: m.measurableCount,
            totalIndicators: m.indicators.length,
            beneficiariesReached: m.benefTouches,
            beneficiariesPlanned: m.benefPrevus,
            budgetPrevu: m.budgetPrevu,
            budgetExecute: m.budgetExecute,
            budgetRate: m.budgetRate,
            completenessScore: m.audit.completenessScore,
            qualityScore: m.audit.qualityScore,
            anomaliesCount: m.audit.anomalies.length,
            incompleteFinancialCount: m.financial.incompleteEntries.length,
            incompleteFinancialAmount: m.financial.incompleteAmount,
            topAnomalies: m.audit.anomalies
              .slice(0, 6)
              .map((a) => `${a.target}: ${a.detail}`),
          },
        }),
      });

      const parsed = await parseJsonResponse<
        Partial<GeminiResponsePayload> & { error?: string }
      >(response);
      if (isStaticApiUnavailable(parsed)) {
        throw new Error(
          'Endpoint serveur /api/gemini/analyze indisponible sur cet hébergement statique (ex. GitHub Pages). Déployez server.ts (Cloud Run) ou configurez VITE_API_BASE_URL.'
        );
      }
      if (!parsed.isJson || !parsed.data) {
        throw new Error(
          `Réponse serveur invalide (HTTP ${parsed.status}). Vérifiez le déploiement de l’API backend.`
        );
      }
      const payload = parsed.data;
      if (!parsed.ok || !payload.analysis) {
        throw new Error(
          payload.error || `Erreur serveur HTTP ${parsed.status} lors de l'analyse.`
        );
      }

      setAiResult({
        generatedAt: payload.generatedAt || new Date().toISOString(),
        focus: payload.focus || focus,
        analysis: payload.analysis,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Impossible de joindre le serveur IA.');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleCopyAnalysis = async () => {
    if (!aiResult) return;
    const { analysis } = aiResult;
    const text = [
      `${projectName} (${projectCode} · ${activeYear}) — ${analysis.headline}`,
      '',
      analysis.executiveSummary,
      '',
      'Constats prioritaires :',
      ...(analysis.priorities || []).map((p) => `- ${p}`),
      '',
      'Points de vigilance :',
      ...(analysis.riskAlerts || []).map((r) => `- ${r}`),
      '',
      'Actions recommandées :',
      ...(analysis.recommendedActions || []).map((a) => `- ${a}`),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const renderAiSynthesisCard = () => {
    if (!canUseAi || availableFocusOptions.length === 0) return null;
    return (
    <section className="meal-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-400/12">
        <div>
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">
            Synthèse Décisionnelle Assistée par IA
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {projectName} · {projectCode} · Exercice {activeYear} · Appel serveur authentifié
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Angle d'analyse IA"
            className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#050B13] border border-slate-200 dark:border-slate-400/15"
          >
            {availableFocusOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={focus === opt.id}
                onClick={() => setFocus(opt.id)}
                disabled={loadingAi}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  focus === opt.id
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={handleRunAiAnalysis}
              disabled={loadingAi}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAi ? 'animate-spin' : ''}`} />
              <span>{loadingAi ? 'Analyse en cours...' : 'Lancer la synthèse IA'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequestSignIn}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Se connecter pour analyser</span>
            </button>
          )}
        </div>
      </div>

      {!isAuthenticated && (
        <div className="pt-4 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-3">
          <p className="leading-relaxed">
            La route serveur <span className="font-mono-num text-teal-600 dark:text-teal-400">/api/gemini/analyze</span> vérifie votre jeton Firebase Authentication avant d’interroger le modèle côté serveur (aucune donnée nominative transmise).
          </p>
        </div>
      )}

      {aiError && (
        <div
          role="alert"
          className="mt-4 px-3.5 py-2.5 rounded-lg border border-rose-300 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200"
        >
          {aiError}
        </div>
      )}

      {loadingAi && (
        <div className="pt-4 space-y-3 animate-pulse" aria-busy="true">
          <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="h-24 rounded bg-slate-100 dark:bg-slate-800/60" />
            <div className="h-24 rounded bg-slate-100 dark:bg-slate-800/60" />
            <div className="h-24 rounded bg-slate-100 dark:bg-slate-800/60" />
          </div>
        </div>
      )}

      {!loadingAi && isAuthenticated && !aiResult && !aiError && (
        <div className="pt-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed tabular-nums">
          Sélectionnez un angle d’analyse et cliquez sur « Lancer la synthèse IA » pour générer un diagnostic structuré à partir des {m.totalActs} activité(s), {m.indicators.length} indicateur(s) et {m.audit.anomalies.length} anomalie(s) détectées sur l’exercice {activeYear}.
        </div>
      )}

      {!loadingAi && aiResult && (
        <div className="pt-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <div className="text-xs font-bold text-teal-700 dark:text-teal-400">
                {aiResult.analysis.headline}
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {aiResult.analysis.executiveSummary}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
              <span>
                {new Date(aiResult.generatedAt).toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <button
                type="button"
                onClick={handleCopyAnalysis}
                className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 font-sans font-semibold whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copié' : 'Copier'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-3 border-t border-slate-200/80 dark:border-slate-400/12">
            <div>
              <h4 className="text-xs font-bold text-[#0B2545] dark:text-white mb-2">
                Constats prioritaires
              </h4>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed tabular-nums">
                {(aiResult.analysis.priorities || []).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-bold text-amber-700 dark:text-amber-400 mb-2">
                Points de vigilance
              </h4>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed tabular-nums">
                {(aiResult.analysis.riskAlerts || []).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-2">
                Actions recommandées
              </h4>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed tabular-nums">
                {(aiResult.analysis.recommendedActions || []).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </section>
    );
  };

  if (!isBaselineVe2026) {
    return (
      <div className="space-y-5">
        {renderAiSynthesisCard()}
        <div className="meal-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#0B2545] dark:text-white">
                Analyse Décisionnelle — {projectName} ({activeYear})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Synthèse dynamique générée à partir des données saisies pour cet exercice
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Vue impression / Export PDF
              </button>
              <button
                type="button"
                onClick={onOpenReportModal}
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Générer le rapport périodique
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <h3 className="text-xs font-bold text-[#0B2545] dark:text-white flex items-center gap-2 mb-2.5">
                <Award className="w-4 h-4 text-teal-600" />
                <span>Synthèse opérationnelle ({activeYear})</span>
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed tabular-nums">
                <li>{m.totalActs} activité(s) active(s) enregistrée(s) · avancement Traker moyen : {m.execRateTracker} %.</li>
                <li>Bénéficiaires touchés documentés : {m.benefTouches} (cible prévue : {m.benefPrevus}).</li>
                <li>Indicateurs GAR : {m.measurableCount} mesurable(s) sur {m.indicators.length} (taux moyen : {m.indicatorRate ?? 0} %).</li>
              </ul>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <h3 className="text-xs font-bold text-[#0B2545] dark:text-white flex items-center gap-2 mb-2.5">
                <Compass className="w-4 h-4 text-blue-600" />
                <span>Budget, qualité &amp; actions recommandées</span>
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed tabular-nums">
                <li>Budget prévu : {formatMoney(m.budgetPrevu)} · exécuté : {formatMoney(m.budgetExecute)} ({m.budgetRate} %).</li>
                <li>Score de complétude documentaire : {m.audit.completenessScore} % · Score qualité : {m.audit.qualityScore} % ({m.audit.anomalies.length} anomalie(s)).</li>
                <li>Poursuivre la saisie des réalisations, justificatifs et écritures comptables pour alimenter la revue périodique {activeYear}.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const blocks = [
    {
      title: 'Principales performances vérifiées',
      icon: Award,
      color: 'text-teal-600',
      items: [
        'VE-001 & VE-002 (A1) : 2 ateliers réalisés à Pété/Galoya (38 pers. : 19 F / 19 H, 14 engagements) et Guédiawaye (41 pers. : 21 F / 20 H, 10 engagements) ; lettre de recommandation de district obtenue (Supreme Lifelines / Amref Health Africa).',
        'VE-003 (A2 — Forum JIF) : 251 participants désagrégés (199 femmes/filles soit 79,28 %, 52 hommes soit 20,72 %) et 1 rapport final (15 p.).',
        'VE-004 (A3 — Sessions scolaires) : 20/20 séances (15/06–03/12/2026) dans 8 établissements : 486 participants (413 filles soit 82,6 % de la cible, 73 garçons), 85 % connaissant leurs droits et 1 cas VBG orienté.',
      ],
    },
    {
      title: 'Points forts du dispositif',
      icon: ThumbsUp,
      color: 'text-emerald-600',
      items: [
        `Exécution solide : ${m.physicalRate} % d’exécution physique quantifiée, ${m.indicatorRate ?? 0} % d’atteinte GAR et 100 % du budget exécutif consommé (${formatMoney(m.budgetPrevu)}).`,
        'Partenariats structurants : 100 % des 13 postes + district sanitaire de Guédiawaye, district de Pété, CDEPS et réseau RVES (100 % de participation).',
        'Excellente efficience des actions de masse : 1 440 FCFA/participant sur VE-004 (sessions scolaires) et 13 446 FCFA/participant sur VE-003 (Forum JIF).',
      ],
    },
    {
      title: 'Difficultés & écarts constatés',
      icon: AlertOctagon,
      color: 'text-rose-600',
      items: [
        'VE-004 (A3) : 413 filles sensibilisées sur 500 (-87 filles ; 486 total avec 73 garçons en écoles mixtes) ; retards liés aux inondations d’hivernage à Cambérène.',
        'VE-005 (A4) : transfert RVES (100 000 FCFA), décharge CSVA et rapport narratif A4 archivés ; visites de plaidoyer (50) reportées au plan d’action 2027.',
        `Traçabilité comptable : ${m.financial.incompleteEntries.length} écritures du Journal (${formatMoney(m.financial.incompleteAmount)}) sans date et/ou bénéficiaire (rubriques 5.1, 5.2, S.1, S.2, 3.1) et signature Forum p.13.`,
      ],
    },
    {
      title: 'Recommandations & perspectives 2027',
      icon: Compass,
      color: 'text-blue-600',
      items: [
        'Priorité 1 : Compléter immédiatement les 28 écritures du Journal (Module 6) et apposer la signature p.13 du rapport Forum VE-003 avant tout audit externe.',
        'Priorité 2 : Activer le suivi trimestriel des 24 engagements (Guédiawaye & Pété/Galoya) et lancer le calendrier des visites de plaidoyer reportées en 2027.',
        'Priorité 3 : Programmer 3 à 4 séances complémentaires ciblées filles pour combler l’écart (-87 filles) sur VE-004 et formaliser le protocole écrit de référencement VBG.',
      ],
    },
  ];

  const roadmap2027 = [
    { chantier: 'Suivi des 24 engagements', base: '10 Guédiawaye + 14 Pété/Galoya', action: 'Revue trimestrielle avec CDS, mairies et sous-préfectures ; archivage des preuves écrites', owner: 'Secrétaire exécutive', status: 'À lancer Q1' },
    { chantier: 'Visites de plaidoyer', base: '50 visites reportées au plan 2027', action: 'Déployer un calendrier mensuel avec fiches de visite standardisées auprès des autorités', owner: 'Chef de projet VE', status: 'Reporté 2027' },
    { chantier: 'Rattrapage cible filles (VE-004)', base: '413 / 500 filles (-87 filles ; +73 G)', action: 'Programmer 3–4 séances additionnelles ciblées filles tout en valorisant les garçons alliés', owner: 'Chargé de programme', status: 'Planifié' },
    { chantier: 'Finalisation audit comptable', base: `100 % exécuté (${formatMoney(m.budgetPrevu)})`, action: 'Compléter dates/bénéficiaires manquants (5.1, 5.2, S.1, S.2) et signer rapport Forum p.13', owner: 'RAF / Comptable', status: m.financial.incompleteEntries.length === 0 ? 'Clôturé' : 'En cours' },
  ];

  return (
    <div className="space-y-5">
      {renderAiSynthesisCard()}

      <div className="meal-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-[#0B2545] dark:text-white">Espace d'Analyse Décisionnelle &amp; Recommandations</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Synthèse générée dynamiquement à partir des données vérifiées du jeu actif</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Vue impression / Export PDF
            </button>
            <button
              type="button"
              onClick={onOpenReportModal}
              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Générer le rapport périodique
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {blocks.map((b) => {
            const Icon = b.icon;
            return (
              <div key={b.title} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <h3 className="text-xs font-bold text-[#0B2545] dark:text-white flex items-center gap-2 mb-2.5">
                  <Icon className={`w-4 h-4 ${b.color}`} />
                  <span>{b.title}</span>
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed">
                  {b.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Feuille de route 2027 */}
      <div className="meal-card p-5 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Feuille de route « Suivi &amp; Transition 2027 »</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Passerelle opérationnelle pour capitaliser les acquis 2026 et sécuriser les suites du plaidoyer</p>
          </div>
          <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 font-mono-num">Horizon Q1–Q4 2027</span>
        </div>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-3 font-semibold">Chantier</th>
              <th className="py-2.5 px-3 font-semibold">Base 2026</th>
              <th className="py-2.5 px-3 font-semibold">Action prioritaire 2027</th>
              <th className="py-2.5 px-3 font-semibold">Porteur</th>
              <th className="py-2.5 px-3 font-semibold text-right">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {roadmap2027.map((r) => (
              <tr key={r.chantier} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                <td className="py-2.5 px-3 font-semibold">{r.chantier}</td>
                <td className="py-2.5 px-3">{r.base}</td>
                <td className="py-2.5 px-3">{r.action}</td>
                <td className="py-2.5 px-3">{r.owner}</td>
                <td className={`py-2.5 px-3 text-right font-semibold ${r.status === 'Clôturé' ? 'text-emerald-600' : 'text-amber-600'}`}>{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* VBG + Impact catalytique */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="meal-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Chaîne de protection VBG &amp; équité de milieu</h3>
          <div className="p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/20 text-xs space-y-1.5">
            <div className="font-bold text-rose-800 dark:text-rose-300">Suivi anonymisé du référencement VBG (Cambérène — 24/11/2026)</div>
            <p className="text-slate-700 dark:text-slate-300">
              <strong>1 cas identifié et référé</strong> — aucune donnée personnelle stockée. Orientation engagée et suivi en cours en lien avec les{' '}
              <strong>13 postes et le district sanitaire de Guédiawaye</strong> (100 % impliqués).
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Recommandation éthique : formaliser un protocole écrit de référencement (délai cible &lt;48h, fiche de contre-référence anonyme).
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">Écoles élémentaires (12 séances)</div>
              <div className="text-lg font-bold text-[#0B2545] dark:text-white mt-0.5">295 élèves</div>
              <div className="text-[11px] text-teal-600 font-medium">60,7 % du total VE-004</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">Centres de sauvegarde (8 séances)</div>
              <div className="text-lg font-bold text-[#0B2545] dark:text-white mt-0.5">191 jeunes</div>
              <div className="text-[11px] text-teal-600 font-medium">39,3 % (public vulnérable)</div>
            </div>
          </div>
        </div>

        <div className="meal-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Impact catalytique, effet levier &amp; pérennité</h3>
          <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs space-y-1.5">
            <div className="font-bold text-emerald-800 dark:text-emerald-300">Effet levier financement — Projet Supreme Lifelines (Amref Health Africa)</div>
            <p className="text-slate-700 dark:text-slate-300">
              <strong>IND-08 atteint (1 / 1) :</strong> obtention d'une <strong>lettre de recommandation de district</strong> pour un nouveau projet{' '}
              <em>Supreme Lifelines</em> porté avec Amref Health Africa.
            </p>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 text-xs space-y-1.5">
            <div className="font-bold text-[#0B2545] dark:text-white">Ancrage partenarial durable</div>
            <p className="text-slate-700 dark:text-slate-300">
              Collaboration consolidée avec le <strong>CDEPS de Guédiawaye</strong> (Forum JIF VE-003), le{' '}
              <strong>district sanitaire de Guédiawaye et ses 13 postes</strong> (100 %), le <strong>district sanitaire de Pété</strong> et le réseau{' '}
              <strong>RVES</strong> (participation 100 %).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
