import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Download, Edit3, PlusCircle, ShieldCheck, Trash2, X } from 'lucide-react';
import { JournalEntry, MealDataset } from '../../types/meal';
import { ComputedMealMetrics, formatMoney } from '../../utils/auditEngine';
import { exportIncompleteJournalCsv } from '../../utils/exportUtils';
import { ChartCanvas } from '../ChartCanvas';
import { ChartConfiguration } from 'chart.js';

interface Module6BudgetProps {
  metrics: ComputedMealMetrics;
  dataset: MealDataset;
  darkMode: boolean;
  projectName?: string;
  activeYear?: number;
  onUpdateJournalEntry: (row: number, updates: Partial<Pick<JournalEntry, 'date' | 'beneficiaire' | 'commentaires'>>) => void;
  onAddJournalEntry: (entry: Omit<JournalEntry, 'row'>) => void;
  onDeleteJournalEntry: (row: number) => void;
  canEdit?: boolean;
  canExport?: boolean;
}

export const Module6Budget: React.FC<Module6BudgetProps> = ({
  metrics: m,
  dataset,
  darkMode,
  projectName = 'Voix EssentiELLES',
  activeYear = 2026,
  onUpdateJournalEntry,
  onAddJournalEntry,
  onDeleteJournalEntry,
  canEdit = true,
  canExport = true,
}) => {
  const [journalSearch, setJournalSearch] = useState('');
  const [journalMode, setJournalMode] = useState('ALL');
  const [completenessFilter, setCompletenessFilter] = useState<'ALL' | 'INCOMPLETE' | 'BOTH' | 'NO_DATE' | 'NO_BENEF'>('ALL');
  const [editingRow, setEditingRow] = useState<number | null>(null);
  const [draftDate, setDraftDate] = useState('');
  const [draftBenef, setDraftBenef] = useState('');
  const [draftComment, setDraftComment] = useState('');

  const [showAddEntry, setShowAddEntry] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newRubrique, setNewRubrique] = useState('1.1');
  const [newLibelleRubrique, setNewLibelleRubrique] = useState('');
  const [newBeneficiaire, setNewBeneficiaire] = useState('');
  const [newLibelleDepense, setNewLibelleDepense] = useState('');
  const [newMontant, setNewMontant] = useState('');
  const [newMode, setNewMode] = useState('Chèque');
  const [newCommentaires, setNewCommentaires] = useState('');

  const f = m.financial;
  const solde = m.budgetPrevu - m.budgetExecute;

  const donutConfig = useMemo<ChartConfiguration<'doughnut'>>(() => {
    return {
      type: 'doughnut',
      data: {
        labels: m.acts.map((a) => `${a.id} (${a.code})`),
        datasets: [
          {
            data: m.acts.map((a) => a.budgetPrevu || 0),
            backgroundColor: ['#0B2545', '#1E3A8A', '#0D9488', '#3B82F6', '#D97706'],
          },
        ],
      },
    };
  }, [m.acts]);

  const costRows = useMemo(() => {
    const palette = ['#0B2545', '#1E3A8A', '#0D9488', '#3B82F6', '#D97706'];
    return m.acts
      .filter((a) => (a.beneficiairesTouches ?? 0) > 0 && (a.budgetExecute ?? a.budgetPrevu ?? 0) > 0)
      .map((a, idx) => {
        const budget = Number(a.budgetExecute ?? a.budgetPrevu ?? 0);
        const benef = Number(a.beneficiairesTouches ?? 0);
        return {
          id: a.id,
          label: `${a.code} — ${a.shortTitle.slice(0, 32)}`,
          budget,
          benef,
          color: palette[idx % palette.length],
          unit: Math.round(budget / benef),
        };
      });
  }, [m.acts]);

  const totalCostDirect = costRows.reduce((s, r) => s + r.budget, 0);
  const totalBenefDirect = costRows.reduce((s, r) => s + r.benef, 0);
  const weightedUnitCost = totalBenefDirect > 0 ? Math.round(totalCostDirect / totalBenefDirect) : 0;

  const costConfig = useMemo<ChartConfiguration<'bar'>>(() => {
    return {
      type: 'bar',
      data: {
        labels: costRows.map((r) => r.id),
        datasets: [
          {
            label: 'FCFA / participant',
            data: costRows.map((r) => r.unit),
            backgroundColor: costRows.map((r) => r.color),
            borderRadius: 6,
          },
        ],
      },
      options: {
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true } },
      },
    };
  }, [costRows]);

  const filteredJournal = useMemo(() => {
    const q = journalSearch.toLowerCase();
    return dataset.journalEntries.filter((e) => {
      if (journalMode !== 'ALL' && e.mode !== journalMode) return false;
      const missingDate = !e.date.trim();
      const missingBenef = !e.beneficiaire.trim();
      if (completenessFilter === 'INCOMPLETE' && !missingDate && !missingBenef) return false;
      if (completenessFilter === 'BOTH' && !(missingDate && missingBenef)) return false;
      if (completenessFilter === 'NO_DATE' && !(missingDate && !missingBenef)) return false;
      if (completenessFilter === 'NO_BENEF' && !(!missingDate && missingBenef)) return false;
      if (q && !`${e.rubrique} ${e.libelleRubrique} ${e.beneficiaire} ${e.libelleDepense} ${e.commentaires}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [dataset.journalEntries, journalMode, completenessFilter, journalSearch]);

  const startEdit = (e: JournalEntry) => {
    setEditingRow(e.row);
    setDraftDate(e.date);
    setDraftBenef(e.beneficiaire);
    setDraftComment(e.commentaires);
  };

  const saveEdit = (row: number) => {
    onUpdateJournalEntry(row, {
      date: draftDate.trim(),
      beneficiaire: draftBenef.trim(),
      commentaires: draftComment.trim(),
    });
    setEditingRow(null);
  };

  const handleCreateEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const montantVal = Number(newMontant);
    if (!Number.isFinite(montantVal) || montantVal <= 0) return;
    onAddJournalEntry({
      date: newDate.trim(),
      rubrique: newRubrique.trim() || '1.1',
      libelleRubrique: newLibelleRubrique.trim() || 'Dépense opérationnelle',
      beneficiaire: newBeneficiaire.trim(),
      libelleDepense: newLibelleDepense.trim() || newLibelleRubrique.trim() || 'Dépense projet',
      refPiece: newRubrique.trim() || '1.1',
      montant: montantVal,
      mode: newMode,
      commentaires: newCommentaires.trim(),
    });
    setNewDate('');
    setNewLibelleRubrique('');
    setNewBeneficiaire('');
    setNewLibelleDepense('');
    setNewMontant('');
    setNewCommentaires('');
    setShowAddEntry(false);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 p-4 text-xs text-teal-900 dark:text-teal-200 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
        <div>
          <strong>Suivi Financier — {projectName} ({activeYear}) :</strong> Budget exécutif de{' '}
          <strong className="font-mono-num">{formatMoney(f.totalBudgetDeclared)}</strong> (activités{' '}
          <strong className="font-mono-num">{formatMoney(f.totalActivitiesBudget)}</strong> + prestataires{' '}
          <strong className="font-mono-num">{formatMoney(f.totalStaffBudget)}</strong>), exécuté à <strong>{m.budgetRate} %</strong> avec{' '}
          <strong className="font-mono-num">{formatMoney(f.globalVariance)} d'écart</strong> sur les {f.totalEntriesCount} écriture(s) du Journal.{' '}
          {f.incompleteEntries.length > 0 ? (
            <span className="text-amber-800 dark:text-amber-300 font-semibold">
              Attention : {f.incompleteEntries.length} écritures ({formatMoney(f.incompleteAmount)}, soit {f.incompleteSharePct} % du budget) manquent de date, bénéficiaire ou n° de pièce.
            </span>
          ) : (
            <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
              Toutes les écritures saisies dans le Journal sont datées et attribuées.
            </span>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="meal-card p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Budget total prévisionnel</div>
          <div className="mt-1.5 text-xl font-bold text-[#0B2545] dark:text-white font-mono-num">{formatMoney(m.budgetPrevu)}</div>
          <div className="text-xs text-slate-400 mt-1 tabular-nums">{f.totalEntriesCount} écriture(s) · écart global : {formatMoney(f.globalVariance)}</div>
        </div>
        <div className="meal-card p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Dépenses exécutées</div>
          <div className="mt-1.5 text-xl font-bold text-teal-700 dark:text-teal-400 font-mono-num">
            {m.hasFinancialExecution ? formatMoney(m.budgetExecute) : 'Non renseigné'}
          </div>
          <div className="text-xs text-slate-400 mt-1 tabular-nums">Taux d'exécution : {m.budgetRate}%</div>
        </div>
        <div className="meal-card p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Exposition traçabilité incomplète</div>
          <div className={`mt-1.5 text-xl font-bold font-mono-num ${f.incompleteAmount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {formatMoney(f.incompleteAmount)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {f.incompleteEntries.length} écriture(s) · {f.incompleteSharePct}% du budget total
          </div>
        </div>
        <div className="meal-card p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Solde disponible théorique</div>
          <div className="mt-1.5 text-xl font-bold text-[#0B2545] dark:text-white font-mono-num">{formatMoney(solde)}</div>
          <div className="text-xs text-slate-400 mt-1">Différence Prévu − Exécuté</div>
        </div>
      </div>

      {/* Reconciliation by Activity & Traceability Gaps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="meal-card p-5 overflow-x-auto">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-1">Rapprochement activité par activité (Journal vs Budget)</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Cohérence arithmétique sur les {f.totalEntriesCount} écriture(s) comptable(s)</p>
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-2.5 font-semibold">Groupe</th>
                <th className="py-2.5 px-2.5 font-semibold">Rubriques</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Lignes</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Journal</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Déclaré</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Écart</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {f.groups.map((g) => (
                <tr key={g.group} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2 px-2 font-semibold">{g.group}</td>
                  <td className="py-2 px-2 font-mono-num text-slate-500">{g.rubriques}</td>
                  <td className="py-2 px-2 text-right">{g.count}</td>
                  <td className="py-2 px-2 text-right font-mono-num">{formatMoney(g.journalAmount)}</td>
                  <td className="py-2 px-2 text-right font-mono-num">{formatMoney(g.declaredBudget)}</td>
                  <td className={`py-2 px-2 text-right font-bold font-mono-num ${g.variance === 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {formatMoney(g.variance)}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50 dark:bg-slate-800/60 font-bold">
                <td className="py-2 px-2">Total consolidé</td>
                <td className="py-2 px-2">—</td>
                <td className="py-2 px-2 text-right">{f.totalEntriesCount}</td>
                <td className="py-2 px-2 text-right font-mono-num">{formatMoney(f.totalJournalAmount)}</td>
                <td className="py-2 px-2 text-right font-mono-num">{formatMoney(f.totalBudgetDeclared)}</td>
                <td className="py-2 px-2 text-right font-mono-num text-emerald-600">{formatMoney(f.globalVariance)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="meal-card p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-1 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span>Écarts de traçabilité documentaire &amp; modes de paiement</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Audit pièce par pièce des écritures exposées (cliquer sur un filtre pour isoler dans le Journal ci-dessous)
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setCompletenessFilter('BOTH')}
              className="text-left p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 hover:border-rose-400 transition-colors"
            >
              <div className="font-semibold text-rose-900 dark:text-rose-200">Sans date &amp; bénéficiaire</div>
              <div className="mt-1 text-base font-bold font-mono-num text-rose-700 dark:text-rose-300">{formatMoney(f.noDateAndBenef.amount)}</div>
              <div className="mt-0.5 text-[11px] text-rose-800/80 dark:text-rose-300/80 tabular-nums">
                {f.noDateAndBenef.count} lignes · Rub. {f.noDateAndBenef.rubriques}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCompletenessFilter('NO_DATE')}
              className="text-left p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:border-amber-400 transition-colors"
            >
              <div className="font-semibold text-amber-900 dark:text-amber-200">Sans date / n° chèque</div>
              <div className="mt-1 text-base font-bold font-mono-num text-amber-700 dark:text-amber-300">{formatMoney(f.noDateOnly.amount)}</div>
              <div className="mt-0.5 text-[11px] text-amber-800/80 dark:text-amber-300/80 tabular-nums">
                {f.noDateOnly.count} lignes · Rub. {f.noDateOnly.rubriques}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCompletenessFilter('NO_BENEF')}
              className="text-left p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:border-amber-400 transition-colors"
            >
              <div className="font-semibold text-amber-900 dark:text-amber-200">Sans bénéficiaire</div>
              <div className="mt-1 text-base font-bold font-mono-num text-amber-700 dark:text-amber-300">{formatMoney(f.noBenefOnly.amount)}</div>
              <div className="mt-0.5 text-[11px] text-amber-800/80 dark:text-amber-300/80 tabular-nums">
                {f.noBenefOnly.count} lignes · Rub. {f.noBenefOnly.rubriques}
              </div>
            </button>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">Répartition par mode de paiement</div>
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-2 font-semibold">Mode</th>
                  <th className="py-2 px-2 font-semibold text-right">Écritures</th>
                  <th className="py-2 px-2 font-semibold text-right">Montant</th>
                  <th className="py-2 px-2 font-semibold text-right">Part</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {f.paymentModes.map((pm) => (
                  <tr key={pm.mode} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-1.5 px-2 font-medium">{pm.mode}</td>
                    <td className="py-1.5 px-2 text-right">{pm.count}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num">{formatMoney(pm.amount)}</td>
                    <td className="py-1.5 px-2 text-right font-bold">{pm.share}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Structure & Cost/Beneficiary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="meal-card p-5">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-3">Structure du budget par activité</h3>
          <ChartCanvas config={donutConfig} darkMode={darkMode} />
        </div>
        <div className="meal-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Coût direct par bénéficiaire (efficience)</h3>
              <p className="text-xs text-slate-500">
                {weightedUnitCost > 0
                  ? `Moyenne pondérée : ${weightedUnitCost.toLocaleString('fr-FR')} FCFA / participant (hors coûts staff)`
                  : 'Aucune activité avec bénéficiaires et budget renseignés'}
              </p>
            </div>
          </div>
          <ChartCanvas config={costConfig} darkMode={darkMode} heightClass="h-52" />
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-2 font-semibold">Activité</th>
                  <th className="py-2 px-2 font-semibold text-right">Budget</th>
                  <th className="py-2 px-2 font-semibold text-right">Pers.</th>
                  <th className="py-2 px-2 font-semibold text-right">Coût / pers.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {costRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-1.5 px-2 font-medium">{r.label}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num">{formatMoney(r.budget)}</td>
                    <td className="py-1.5 px-2 text-right">{r.benef}</td>
                    <td className="py-1.5 px-2 text-right font-bold text-teal-700 dark:text-teal-400 font-mono-num">{formatMoney(r.unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Interactive Journal Table with Inline Remediation & Creation */}
      <div className="meal-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">
              Journal des Dépenses — {projectName} ({filteredJournal.length} / {dataset.journalEntries.length} écritures)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ajoutez de nouvelles écritures ou cliquez sur « Compléter / Éditer » pour mettre à jour l'audit financier en direct.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={completenessFilter}
              onChange={(e) => setCompletenessFilter(e.target.value as typeof completenessFilter)}
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            >
              <option value="ALL">Toutes les écritures</option>
              <option value="INCOMPLETE">Incomplètes uniquement ({f.incompleteEntries.length})</option>
              <option value="BOTH">Sans date ni bénéficiaire ({f.noDateAndBenef.count})</option>
              <option value="NO_DATE">Sans date seulement ({f.noDateOnly.count})</option>
              <option value="NO_BENEF">Sans bénéficiaire seulement ({f.noBenefOnly.count})</option>
            </select>
            <select
              value={journalMode}
              onChange={(e) => setJournalMode(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            >
              <option value="ALL">Tous modes</option>
              <option value="Espèces">Espèces</option>
              <option value="Chèque">Chèque</option>
              <option value="Transfert">Transfert</option>
            </select>
            <input
              type="text"
              value={journalSearch}
              onChange={(e) => setJournalSearch(e.target.value)}
              placeholder="Filtrer rubrique, bénéficiaire..."
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 w-44"
            />
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowAddEntry((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Ajouter une écriture</span>
              </button>
            )}
            {canExport && (
              <button
                type="button"
                onClick={() => exportIncompleteJournalCsv(dataset)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-teal-600" />
                <span>Export à corriger</span>
              </button>
            )}
          </div>
        </div>

        {canEdit && showAddEntry && (
          <form
            onSubmit={handleCreateEntry}
            className="mb-4 p-4 rounded-xl border border-teal-200/80 dark:border-teal-800/60 bg-slate-50/80 dark:bg-slate-800/40 space-y-3 text-xs"
          >
            <div className="font-bold text-[#0B2545] dark:text-white">Nouvelle écriture au Journal des Dépenses</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="font-semibold block mb-1">Date (JJ/MM/AAAA)</label>
                <input
                  type="text"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  placeholder={`15/03/${activeYear}`}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Code rubrique (ex: 1.1, S.1)</label>
                <input
                  required
                  type="text"
                  value={newRubrique}
                  onChange={(e) => setNewRubrique(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Montant (FCFA)</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={newMontant}
                  onChange={(e) => setNewMontant(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Mode de paiement</label>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                >
                  <option value="Chèque">Chèque</option>
                  <option value="Espèces">Espèces</option>
                  <option value="Transfert">Transfert</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-semibold block mb-1">Libellé rubrique</label>
                <input
                  required
                  type="text"
                  value={newLibelleRubrique}
                  onChange={(e) => setNewLibelleRubrique(e.target.value)}
                  placeholder="Ex : Restauration / Location salle"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Bénéficiaire / Prestataire</label>
                <input
                  type="text"
                  value={newBeneficiaire}
                  onChange={(e) => setNewBeneficiaire(e.target.value)}
                  placeholder="Nom fournisseur ou bénéficiaire"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Libellé dépense &amp; N° pièce</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={newLibelleDepense}
                    onChange={(e) => setNewLibelleDepense(e.target.value)}
                    placeholder="Libellé facture"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  />
                  <input
                    type="text"
                    value={newCommentaires}
                    onChange={(e) => setNewCommentaires(e.target.value)}
                    placeholder="CH / PC N°..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 font-mono-num"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddEntry(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">
                Annuler
              </button>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">
                Enregistrer l'écriture
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto max-h-[440px]">
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 z-10">
              <tr className="border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-2.5 font-semibold">L.</th>
                <th className="py-2.5 px-2.5 font-semibold">Date</th>
                <th className="py-2.5 px-2.5 font-semibold">Rubrique</th>
                <th className="py-2.5 px-2.5 font-semibold">Bénéficiaire / Prestataire</th>
                <th className="py-2.5 px-2.5 font-semibold">Libellé / Réf. pièce</th>
                <th className="py-2.5 px-2.5 font-semibold">Mode</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Montant</th>
                {canEdit && <th className="py-2.5 px-2.5 font-semibold text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredJournal.map((e) => {
                const incomplete = !e.date.trim() || !e.beneficiaire.trim();
                const isEditing = canEdit && editingRow === e.row;
                return (
                  <tr key={e.row} className={incomplete ? 'bg-amber-50/50 dark:bg-amber-950/20' : ''}>
                    <td className="py-2 px-2 font-mono-num text-slate-400">#{e.row}</td>
                    <td className="py-2 px-2 whitespace-nowrap font-mono-num">
                      {isEditing ? (
                        <input
                          type="text"
                          value={draftDate}
                          onChange={(ev) => setDraftDate(ev.target.value)}
                          placeholder="JJ/MM/2026"
                          className="w-28 px-2 py-1 rounded border border-teal-500 bg-white dark:bg-slate-800 text-xs"
                        />
                      ) : e.date ? (
                        e.date
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">Manquante</span>
                      )}
                    </td>
                    <td className="py-2 px-2 font-medium">
                      <span className="font-mono-num font-bold">{e.rubrique}</span> · {e.libelleRubrique}
                    </td>
                    <td className="py-2 px-2">
                      {isEditing ? (
                        <input
                          type="text"
                          value={draftBenef}
                          onChange={(ev) => setDraftBenef(ev.target.value)}
                          placeholder="Nom bénéficiaire..."
                          className="w-44 px-2 py-1 rounded border border-teal-500 bg-white dark:bg-slate-800 text-xs"
                        />
                      ) : e.beneficiaire ? (
                        e.beneficiaire
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">Non renseigné</span>
                      )}
                    </td>
                    <td className="py-2 px-2">
                      <div>{e.libelleDepense}</div>
                      {isEditing ? (
                        <input
                          type="text"
                          value={draftComment}
                          onChange={(ev) => setDraftComment(ev.target.value)}
                          placeholder="N° pièce / chèque..."
                          className="mt-1 w-48 px-2 py-1 rounded border border-teal-500 bg-white dark:bg-slate-800 text-xs"
                        />
                      ) : (
                        e.commentaires && <div className="text-[11px] text-slate-400 font-mono-num">{e.commentaires}</div>
                      )}
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">{e.mode}</td>
                    <td className="py-2 px-2 text-right font-semibold font-mono-num whitespace-nowrap">{formatMoney(e.montant)}</td>
                    {canEdit && (
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(e.row)}
                              className="p-1 rounded bg-teal-600 text-white hover:bg-teal-700"
                              title="Enregistrer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRow(null)}
                              className="p-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                              title="Annuler"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(e)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{incomplete ? 'Compléter' : 'Éditer'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteJournalEntry(e.row)}
                              className="p-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="Supprimer cette écriture"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {filteredJournal.length === 0 && (
                <tr>
                  <td colSpan={canEdit ? 8 : 7} className="py-6 text-center text-slate-500 dark:text-slate-400">
                    {canEdit
                      ? 'Aucune écriture comptable enregistrée. Cliquez sur « Ajouter une écriture » ou importez un journal Excel.'
                      : 'Aucune écriture comptable enregistrée.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
