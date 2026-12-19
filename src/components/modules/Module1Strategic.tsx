import React, { useMemo } from 'react';
import { Banknote, FileCheck2, HelpCircle, Layers, Users } from 'lucide-react';
import { ComputedMealMetrics, computeStageAvg, formatMoney } from '../../utils/auditEngine';
import { ChartCanvas } from '../ChartCanvas';
import { ChartConfiguration } from 'chart.js';

interface Module1StrategicProps {
  metrics: ComputedMealMetrics;
  darkMode: boolean;
  onSelectActivity: (activityId: string) => void;
  forumSigned: boolean;
  projectName: string;
  activeYear: number;
  onOpenNewActivity: () => void;
  onOpenImport: () => void;
  canCreateActivity?: boolean;
  canImport?: boolean;
}

const MONTHS_FULL = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
const MONTHS_VE = ['Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];

export const Module1Strategic: React.FC<Module1StrategicProps> = ({
  metrics: m,
  darkMode,
  onSelectActivity,
  forumSigned,
  projectName,
  activeYear,
  onOpenNewActivity,
  onOpenImport,
  canCreateActivity = true,
  canImport = true,
}) => {
  const stagesConfig = useMemo<ChartConfiguration<'bar'>>(() => {
    const stageKeys = [
      'draftTdr',
      'tdrValide',
      'soumissionCsva',
      'programmation',
      'validation',
      'execution',
      'rapport',
    ] as const;
    const stageLabels = [
      'Draft TDR',
      'TDR validé',
      'Soumission CSVA',
      'Programmation',
      'Validation',
      'Exécution',
      'Rapport',
    ];
    const stageAvgs = stageKeys.map((k) =>
      m.acts.length
        ? Math.round((m.acts.reduce((s, a) => s + (Number(a.stages[k]) || 0), 0) / m.acts.length) * 100)
        : 0
    );

    return {
      type: 'bar',
      data: {
        labels: stageLabels,
        datasets: [
          {
            label: '% achèvement (Traker)',
            data: stageAvgs,
            backgroundColor: '#0D9488',
            borderRadius: 6,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        scales: { y: { beginAtZero: true, max: 100 } },
      },
    };
  }, [m.acts]);

  const budgetConfig = useMemo<ChartConfiguration<'bar'>>(() => {
    return {
      type: 'bar',
      data: {
        labels: m.acts.map((a) => a.id),
        datasets: [
          {
            label: 'Budget prévu (FCFA)',
            data: m.acts.map((a) => a.budgetPrevu || 0),
            backgroundColor: '#134074',
            borderRadius: 6,
            maxBarThickness: 30,
          },
          {
            label: 'Budget exécuté vérifié (FCFA)',
            data: m.acts.map((a) => a.budgetExecute || 0),
            backgroundColor: '#14B8A6',
            borderRadius: 6,
            maxBarThickness: 30,
          },
        ],
      },
      options: {
        scales: { y: { beginAtZero: true } },
      },
    };
  }, [m.acts]);

  const bubbleConfig = useMemo<ChartConfiguration<'bubble'>>(() => {
    const bubbleData = m.acts.map((a) => {
      const cov =
        (a.beneficiairesPrevus ?? 0) > 0 && a.beneficiairesTouches !== null
          ? Math.min(120, Math.round((a.beneficiairesTouches / (a.beneficiairesPrevus ?? 1)) * 100))
          : Math.round(computeStageAvg(a) * 100);
      const dqa = a.preuve ? (a.risques && /manquant|absent|à signer/i.test(a.risques) ? 78 : 94) : 50;
      const r = Math.max(8, Math.min(24, Math.sqrt((a.beneficiairesTouches || 50) * 1.4)));
      return { x: cov, y: dqa, r, label: a.id };
    });

    return {
      type: 'bubble',
      data: {
        datasets: [
          {
            label: 'Activités (X: Cible %, Y: Qualité DQA %)',
            data: bubbleData as unknown as Array<{ x: number; y: number; r: number }>,
            backgroundColor: 'rgba(13, 148, 136, 0.65)',
            borderColor: darkMode ? '#5EEAD4' : '#0B2545',
            borderWidth: 1.5,
          },
        ],
      },
      options: {
        scales: {
          x: { title: { display: true, text: 'Atteinte / Avancement (%)' }, min: 0, max: 130 },
          y: { title: { display: true, text: 'Qualité DQA (%)' }, min: 40, max: 105 },
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const raw = ctx.raw as { x: number; y: number; label?: string };
                return `${raw.label || ''} — Cible: ${raw.x}%, DQA: ${raw.y}%`;
              },
            },
          },
        },
      },
    };
  }, [m.acts, darkMode]);

  const benefConfig = useMemo<ChartConfiguration<'bar'>>(() => {
    return {
      type: 'bar',
      data: {
        labels: m.acts.map((a) => a.id),
        datasets: [
          {
            label: 'Cible prévue',
            data: m.acts.map((a) => a.beneficiairesPrevus || 0),
            backgroundColor: '#94A3B8',
            borderRadius: 6,
            maxBarThickness: 30,
          },
          {
            label: 'Réalisé documenté',
            data: m.acts.map((a) => a.beneficiairesTouches || 0),
            backgroundColor: '#14B8A6',
            borderRadius: 6,
            maxBarThickness: 30,
          },
        ],
      },
      options: {
        scales: { y: { beginAtZero: true } },
      },
    };
  }, [m.acts]);

  const dims = [
    {
      name: '1. Exécution Traker',
      val: `${m.execRateTracker}%`,
      note: `ASAFE : ${m.totalActs ? Math.round((m.asafeDone / m.totalActs) * 100) : 0}% réalisées`,
      color: 'bg-[#0D9488]',
      valColor: 'text-teal-700 dark:text-[#2DD4BF]',
      pct: m.execRateTracker,
    },
    {
      name: '2. Exécution physique',
      val: `${m.physicalRate}%`,
      note: 'Indicateurs produits & terrain',
      color: 'bg-[#0284C7]',
      valColor: 'text-[#134074] dark:text-[#38BDF8]',
      pct: m.physicalRate,
    },
    {
      name: '3. Indicateurs GAR',
      val: m.indicatorRate !== null ? `${m.indicatorRate}%` : 'N/D',
      note: `${m.measurableCount}/${m.indicators.length} mesurable(s)`,
      color: 'bg-[#6366F1]',
      valColor: 'text-indigo-700 dark:text-[#818CF8]',
      pct: m.indicatorRate || 0,
    },
    {
      name: '4. Exécution budgétaire',
      val: `${m.budgetRate}%`,
      note: m.hasFinancialExecution ? `${m.financial.incompleteEntries.length} écriture(s) à compléter` : 'Dépenses absentes',
      color: m.financial.incompleteEntries.length > 0 ? 'bg-[#F59E0B]' : 'bg-[#0D9488]',
      valColor: 'text-amber-700 dark:text-[#FBBF24]',
      pct: m.budgetRate,
    },
    {
      name: '5. Qualité & traçabilité',
      val: `${m.audit.completenessScore}%`,
      note: `Cohérence : ${m.audit.qualityScore}%`,
      color: m.audit.qualityScore >= 80 ? 'bg-emerald-600 dark:bg-[#10B981]' : 'bg-[#F43F5E]',
      valColor: m.audit.qualityScore >= 80 ? 'text-emerald-700 dark:text-[#34D399]' : 'text-rose-600 dark:text-[#F43F5E]',
      pct: m.audit.completenessScore,
    },
  ];

  const isVe2026 = activeYear === 2026 && m.acts.some((a) => a.id === 'VE-001');
  const chronogramMonths = isVe2026 ? MONTHS_VE : MONTHS_FULL;
  const chronogramRows = useMemo(() => {
    if (isVe2026) {
      return [
        { label: "A1 Ateliers d'identification (Pété & Guédiawaye)", cells: [0, 1, 1, 1, 0, 0, 0, 0, 0] },
        { label: 'A1 Visites de plaidoyer (reportées 2027)', cells: [0, 0, 0, 2, 2, 2, 0, 0, 0] },
        { label: 'A1 Suivi des engagements (Guédiawaye & Pété)', cells: [0, 0, 0, 0, 0, 0, 2, 2, 0] },
        { label: 'A2 Forum JIF (11 oct. — 251 participants)', cells: [0, 0, 0, 0, 0, 1, 1, 0, 0] },
        { label: 'A3 Sessions scolaires (15 juin – 3 déc — 413 F / 73 G)', cells: [0, 0, 2, 1, 0, 0, 1, 1, 1] },
        { label: 'A4 Réseau RVES (transfert 04/05 — rapport narratif joint)', cells: [0, 1, 0, 0, 0, 0, 0, 0, 2] },
        { label: "Clôture — Rapport final d'impact (10 déc.)", cells: [0, 0, 0, 0, 0, 0, 0, 0, 2] },
      ];
    }

    return m.acts.map((a) => {
      const cells = Array(12).fill(0);
      const startMatch = a.dateDebut.match(/^\d{4}-(\d{2})-/);
      const endMatch = (a.dateFin || a.echeanceAsafe).match(/^\d{4}-(\d{2})-/);
      const startM = startMatch ? Math.max(0, Math.min(11, Number(startMatch[1]) - 1)) : 0;
      const endM = endMatch ? Math.max(startM, Math.min(11, Number(endMatch[1]) - 1)) : startM;
      const isDone = computeStageAvg(a) >= 1 && /termin[ée]|r[ée]alis[ée]/i.test(a.statusAsafe);
      for (let i = startM; i <= endM; i++) {
        cells[i] = isDone ? 1 : 2;
      }
      return { label: `${a.id} — ${a.shortTitle}`, cells };
    });
  }, [isVe2026, m.acts]);

  if (m.totalActs === 0) {
    return (
      <div className="meal-card p-10 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center">
          <Layers className="w-6 h-6" />
        </div>
        <div className="max-w-lg mx-auto space-y-1.5">
          <h2 className="text-base font-bold text-[#0B2545] dark:text-white">
            {projectName} · Exercice {activeYear} prêt pour le suivi MEAL
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Cet espace ne contient encore aucune activité. Importez un classeur Excel/CSV multi-feuilles ou saisissez une première activité pour initialiser les indicateurs et graphiques.
          </p>
        </div>
        {(canImport || canCreateActivity) ? (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {canImport && (
              <button
                type="button"
                onClick={onOpenImport}
                className="px-4 py-2 rounded-lg bg-[#0B2545] hover:bg-[#134074] text-white text-xs font-semibold transition-colors"
              >
                Importer un fichier (.xlsx / .csv)
              </button>
            )}
            {canCreateActivity && (
              <button
                type="button"
                onClick={onOpenNewActivity}
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors"
              >
                Ajouter une activité
              </button>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-slate-400 pt-1">
            Contactez le Chargé S&amp;E pour importer ou saisir les données de cet exercice.
          </p>
        )}
      </div>
    );
  }

  const coveragePct = m.benefPrevus > 0 ? Math.round((m.benefTouches / m.benefPrevus) * 100) : 0;
  const coverageRailPct = Math.min(100, coveragePct);
  const delivPct = m.totalActs > 0 ? Math.round((m.deliverablesDocumented / m.totalActs) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* 4 Primary KPIs — Variation 1 top-accent precision cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="meal-stat-card p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-500" />
                <span>Activités programmées</span>
              </span>
              <span className="font-mono-num text-sky-600 dark:text-[#38BDF8]">Traker {m.execRateTracker}%</span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold tracking-tight text-[#0B2545] dark:text-white font-mono-num">
                {m.totalActs}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                / {m.asafeDone} achevées
              </span>
            </div>
          </div>
          <div className="mt-2.5 space-y-1.5">
            <div className="w-full h-1 bg-slate-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
              <div className="bg-[#0284C7] h-full rounded-full" style={{ width: `${m.execRateTracker}%` }} />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              ASAFE : <strong className="text-emerald-700 dark:text-emerald-400">{m.asafeDone} réalisées</strong> · {m.asafeInProgress} en cours · {m.asafePlanned} planifiées
            </div>
          </div>
        </div>

        <div className="meal-stat-card p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-teal-500" />
                <span>Bénéficiaires touchés</span>
              </span>
              <span className="font-mono-num text-teal-600 dark:text-[#2DD4BF]">{coveragePct}% Cible</span>
            </div>
            <div className="mt-2 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-extrabold tracking-tight text-[#0B2545] dark:text-white">
                {m.benefTouches}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">/ {m.benefPrevus} prévus</span>
            </div>
          </div>
          <div className="mt-2.5 space-y-1.5">
            <div className="w-full h-1 bg-slate-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
              <div className="bg-[#0D9488] h-full rounded-full" style={{ width: `${coverageRailPct}%` }} />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              Couverture documentée : <strong className="text-slate-700 dark:text-slate-200">{coveragePct}%</strong>
            </div>
          </div>
        </div>

        <div className="meal-stat-card p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Banknote className="w-3.5 h-3.5 text-amber-500" />
                <span>Budget exécutif</span>
              </span>
              <span className="font-mono-num text-amber-600 dark:text-[#F59E0B]">
                {m.hasFinancialExecution ? `Exécuté ${m.budgetRate}%` : 'Non saisi'}
              </span>
            </div>
            <div className="mt-2 text-xl font-extrabold tracking-tight text-[#0B2545] dark:text-white font-mono-num">
              {formatMoney(m.budgetPrevu)}
            </div>
          </div>
          <div className="mt-2.5 space-y-1.5">
            <div className="w-full h-1 bg-slate-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${m.financial.incompleteEntries.length > 0 ? 'bg-[#F59E0B]' : 'bg-[#0D9488]'}`}
                style={{ width: `${Math.min(100, m.budgetRate)}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
              Exécuté :{' '}
              <strong className="text-teal-700 dark:text-teal-400">
                {m.hasFinancialExecution ? formatMoney(m.budgetExecute) : 'Non renseigné'}
              </strong>
              {m.financial.incompleteEntries.length > 0 && (
                <span className="text-amber-700 dark:text-[#FBBF24]"> · {m.financial.incompleteEntries.length} écritures à compléter</span>
              )}
            </div>
          </div>
        </div>

        <div className="meal-stat-card p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Livrables &amp; preuves</span>
              </span>
              <span className="font-mono-num text-emerald-600 dark:text-[#34D399]">Audit {delivPct}%</span>
            </div>
            <div className="mt-2 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-extrabold tracking-tight text-[#0B2545] dark:text-white">
                {m.deliverablesDocumented} / {m.totalActs}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">dossiers</span>
            </div>
          </div>
          <div className="mt-2.5 space-y-1.5">
            <div className="w-full h-1 bg-slate-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
              <div className="bg-[#10B981] h-full rounded-full" style={{ width: `${delivPct}%` }} />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {delivPct}% avec preuves
              {m.acts.some((a) => a.id === 'VE-003') && (
                <span className={forumSigned ? ' text-emerald-700 dark:text-[#34D399] font-medium' : ' text-amber-700 dark:text-[#FBBF24] font-medium'}>
                  {' '}· {forumSigned ? 'Forum VE-003 signé' : 'Signature p.13 VE-003 requise'}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 5 Distinct MEAL Dimensions */}
      <div className="meal-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-400/12 bg-slate-50/50 dark:bg-white/[0.015] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold text-[#0B2545] dark:text-white">
              5 Dimensions MEAL Distinctes
            </h2>
            <span className="text-[10px] font-mono-num text-teal-700 dark:text-[#2DD4BF] bg-teal-500/12 px-1.5 py-0.5 rounded">
              Norme GAR
            </span>
            <span
              title="Conformément aux standards GAR, aucun indice composite unique ne masque les écarts entre exécution administrative, physique, résultats, budget et qualité documentaire."
              className="text-teal-600 dark:text-teal-400 cursor-help"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Distinction stricte sans indice composite réducteur
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-400/12">
          {dims.map((d) => (
            <div key={d.name} className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{d.name}</div>
              <div className={`mt-1 text-xl font-extrabold tracking-tight font-mono-num ${d.valColor}`}>
                {d.val}
              </div>
              <div className="w-full h-1 bg-slate-100 dark:bg-white/[0.06] rounded-full mt-2 overflow-hidden">
                <div className={`${d.color} h-full rounded-full`} style={{ width: `${Math.min(100, d.pct)}%` }} />
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{d.note}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="meal-card p-4">
          <h3 className="text-xs font-bold text-[#0B2545] dark:text-slate-100 mb-0.5">
            Avancement par étape du cycle projet (Traker)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
            Taux moyen d&apos;achèvement sur les 7 jalons réglementaires
          </p>
          <div className="rounded-md bg-slate-50/70 dark:bg-black/25 border border-slate-200/60 dark:border-white/[0.04] p-2.5">
            <ChartCanvas config={stagesConfig} darkMode={darkMode} heightClass="h-56" />
          </div>
        </div>
        <div className="meal-card p-4">
          <h3 className="text-xs font-bold text-[#0B2545] dark:text-slate-100 mb-0.5">
            Budget prévisionnel vs exécuté (FCFA)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
            Comparaison par activité{isVe2026 ? ' — hors 1 800 000 FCFA de coûts prestataires S.1–S.3' : ''}
          </p>
          <div className="rounded-md bg-slate-50/70 dark:bg-black/25 border border-slate-200/60 dark:border-white/[0.04] p-2.5">
            <ChartCanvas config={budgetConfig} darkMode={darkMode} heightClass="h-56" />
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="meal-card p-4">
          <h3 className="text-xs font-bold text-[#0B2545] dark:text-slate-100 mb-0.5">
            Matrice Qualité DQA vs Atteinte des Cibles
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
            Taille des bulles proportionnelle aux bénéficiaires touchés documentés
          </p>
          <div className="rounded-md bg-slate-50/70 dark:bg-black/25 border border-slate-200/60 dark:border-white/[0.04] p-2.5">
            <ChartCanvas config={bubbleConfig} darkMode={darkMode} heightClass="h-56" />
          </div>
        </div>
        <div className="meal-card p-4">
          <h3 className="text-xs font-bold text-[#0B2545] dark:text-slate-100 mb-0.5">
            Couverture des Bénéficiaires (Cible vs Réalisé)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
            Comparaison par activité sur les effectifs documentés
          </p>
          <div className="rounded-md bg-slate-50/70 dark:bg-black/25 border border-slate-200/60 dark:border-white/[0.04] p-2.5">
            <ChartCanvas config={benefConfig} darkMode={darkMode} heightClass="h-56" />
          </div>
        </div>
      </div>

      {/* Chronogramme */}
      <div className="meal-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-400/12 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#0B2545] dark:text-white">
              Chronogramme Opérationnel {activeYear} ({isVe2026 ? 'Avril – Décembre' : 'Janvier – Décembre'})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Planning &amp; validation des livrables — {projectName}
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-xs bg-[#0D9488] inline-block" /> Réalisé &amp; documenté
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-xs bg-[#F59E0B] border border-amber-600 inline-block" /> À compléter / En cours
            </span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-[#09121E] border-b border-slate-200 dark:border-slate-400/12 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2 px-3 w-72 font-semibold">Ligne du plan d&apos;action</th>
                {chronogramMonths.map((mo) => (
                  <th key={mo} className="py-2 text-center font-semibold">
                    {mo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-400/10">
              {chronogramRows.map((row) => (
                <tr key={row.label} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                  <td className="py-2 px-3 font-medium text-slate-800 dark:text-slate-200">{row.label}</td>
                  {row.cells.map((val, idx) => (
                    <td key={idx} className="px-1.5 py-2">
                      {val === 1 && <div className="h-2.5 rounded-xs bg-[#0D9488]" />}
                      {val === 2 && <div className="h-2.5 rounded-xs bg-[#F59E0B] border border-amber-600" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-sheet Comparative Synthesis */}
      <div className="meal-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-400/12 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#0B2545] dark:text-white">
              Synthèse comparative multi-feuilles par activité
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Traçabilité financière, zones d&apos;intervention et preuves DQA · Cliquez pour ouvrir dans le Module 2
            </p>
          </div>
          <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
            {m.acts.length} dossier{m.acts.length > 1 ? 's' : ''} audité{m.acts.length > 1 ? 's' : ''}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-[#09121E] border-b border-slate-200 dark:border-slate-400/12 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2 px-3 font-semibold">ID</th>
                <th className="py-2 px-3 font-semibold">Activité</th>
                <th className="py-2 px-3 font-semibold">Zones</th>
                <th className="py-2 px-3 font-semibold">Statut ASAFE</th>
                <th className="py-2 px-3 font-semibold">Statut Traker</th>
                <th className="py-2 px-3 text-right font-semibold">Budget prévu</th>
                <th className="py-2 px-3 font-semibold">Preuve archivée</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-400/10">
              {m.acts.map((a) => (
                <tr
                  key={a.id}
                  onClick={() => onSelectActivity(a.id)}
                  className="hover:bg-slate-50 dark:hover:bg-white/[0.025] cursor-pointer transition-colors"
                >
                  <td className="py-2 px-3 font-bold text-[#134074] dark:text-[#2DD4BF] font-mono-num whitespace-nowrap">
                    {a.id}
                  </td>
                  <td className="py-2 px-3 font-medium text-slate-800 dark:text-slate-200">{a.shortTitle}</td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{a.zones.join(' · ')}</td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-[#34D399]">
                      {a.statusAsafe}
                    </span>
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-[#34D399] tabular-nums">
                      {a.statusTracker} ({Math.round(computeStageAvg(a) * 100)}%)
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right font-semibold font-mono-num whitespace-nowrap text-slate-800 dark:text-slate-200">
                    {formatMoney(a.budgetPrevu)}
                  </td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{a.preuve || 'Non renseignée'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

