import React, { useState } from 'react';
import { CheckCircle2, Copy, Download, FileCheck, PlusCircle, ShieldAlert, Trash2 } from 'lucide-react';
import { AuditChecklistItem, AuditPolicyMode, MealDataset } from '../../types/meal';
import { ComputedMealMetrics, formatMoney } from '../../utils/auditEngine';
import { exportIncompleteJournalCsv, generateAuditMarkdownExtract } from '../../utils/exportUtils';

interface Module7QualityProps {
  metrics: ComputedMealMetrics;
  dataset: MealDataset;
  policyMode: AuditPolicyMode;
  onChangePolicyMode: (mode: AuditPolicyMode) => void;
  onToggleChecklistSigned: (checklistId: string) => void;
  onAddChecklistItem: (item: Omit<AuditChecklistItem, 'id'>) => void;
  onDeleteChecklistItem: (checklistId: string) => void;
  onJumpToModule: (module: 'm6') => void;
  onNotify: (msg: string) => void;
  canManage?: boolean;
  canSign?: boolean;
}

export const Module7Quality: React.FC<Module7QualityProps> = ({
  metrics: m,
  dataset,
  policyMode,
  onChangePolicyMode,
  onToggleChecklistSigned,
  onAddChecklistItem,
  onDeleteChecklistItem,
  onJumpToModule,
  onNotify,
  canManage = true,
  canSign = true,
}) => {
  const [sevFilter, setSevFilter] = useState<'ALL' | 'Critique' | 'Majeure' | 'Mineure'>('ALL');
  const [activeTab, setActiveTab] = useState<'register' | 'actions' | 'rules' | 'extract'>('register');
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [docActId, setDocActId] = useState(dataset.activities[0]?.id || 'GEN');
  const [docLabel, setDocLabel] = useState('');
  const [docSigned, setDocSigned] = useState(false);

  const f = m.financial;
  const rows = m.audit.anomalies.filter((a) => sevFilter === 'ALL' || a.severity === sevFilter);
  const forumChecklist = dataset.auditChecklist.find((c) => c.id === 'CHK-03');

  const correctiveRows = [
    {
      priority: 1,
      point: 'Journal — Rubriques 5.1 & 5.2 (VE-004)',
      nature: 'Traçabilité financière',
      exposure: f.noDateAndBenef.amount + f.noBenefOnly.amount - (dataset.journalEntries.find((e) => e.row === 22 && !e.beneficiaire)?.montant || 0),
      status: f.noDateAndBenef.count + f.noBenefOnly.count === 0 ? 'Clôturé' : 'À traiter',
      owner: 'RAF / Chargé de programme',
      action: 'Compléter bénéficiaires (5.1) et reconstituer dates/décharges (5.2)',
    },
    {
      priority: 1,
      point: 'Journal — Staff S.1 & S.2 (3e tranche)',
      nature: 'Pièce justificative chèque',
      exposure: f.noDateOnly.amount,
      status: f.noDateOnly.count === 0 ? 'Clôturé' : 'À traiter',
      owner: 'Comptable / RAF',
      action: 'Ajouter date de paiement, n° de chèque et joindre les quittances',
    },
    {
      priority: 2,
      point: 'Signature rapport Forum JIF (VE-003 p.13)',
      nature: 'Pièce justificative',
      exposure: 0,
      status: forumChecklist?.signed ? 'Clôturé' : 'À signer',
      owner: 'Direction / Chef de projet',
      action: 'Apposer la signature formelle p.13 et archiver la version validée',
    },
    {
      priority: 3,
      point: 'Écart quantitatif −87 filles (VE-004)',
      nature: 'Performance cible (413/500)',
      exposure: 0,
      status: 'Planifié 2027',
      owner: 'Chargé de programme',
      action: 'Programmer 3–4 séances complémentaires ciblées filles (feuille de route 2027)',
    },
    {
      priority: 4,
      point: 'Échéances textuelles VE-001 & VE-002',
      nature: 'Normalisation de données',
      exposure: 0,
      status: 'À normaliser',
      owner: 'Chargé S&E',
      action: 'Remplacer « Mars - Décembre 2026 » par des dates ISO (AAAA-MM-JJ)',
    },
  ];

  const ruleSpecs = [
    { id: 1, cat: 'Progression incohérente', sev: 'Critique', penalty: '+12 pts', source: 'ASAFE vs Traker', cond: 'Traker = 100 % et statut ASAFE encore en attente', active: m.audit.anomalies.filter((a) => a.category === 'Progression incohérente').length },
    { id: 2, cat: 'Doublon potentiel (ID)', sev: 'Critique', penalty: '+12 pts', source: 'Jeu actif', cond: 'Même ID activité présent plusieurs fois', active: m.audit.anomalies.filter((a) => a.category === 'Doublon potentiel').length },
    { id: 3, cat: 'Traçabilité financière (Journal)', sev: 'Critique (Renforcé)', penalty: '+12 pts', source: 'Module 6 SUA', cond: 'Écritures sans date ni bénéficiaire (5.2) ou sans date/chèque (S.1/S.2)', active: m.audit.anomalies.filter((a) => a.source === 'Module 6 (Journal SUA)' && a.severity === 'Critique').length },
    { id: 4, cat: 'Bénéficiaire manquant (Journal)', sev: 'Majeure (Renforcé)', penalty: '+4 pts', source: 'Module 6 SUA', cond: 'Écriture datée sans nom de bénéficiaire (5.1, 3.1)', active: m.audit.anomalies.filter((a) => a.category === 'Bénéficiaire manquant (Journal)').length },
    { id: 5, cat: 'Pièce justificative non signée', sev: 'Majeure (Renforcé)', penalty: '+4 pts', source: 'Checklist d’audit', cond: 'Document clé en attente de signature (VE-003 p.13)', active: m.audit.anomalies.filter((a) => a.category === 'Pièce justificative non signée').length },
    { id: 6, cat: 'Livrable non documenté / Donnée manquante', sev: 'Majeure / Mineure', penalty: '+4 / +2 pts', source: 'ASAFE / Tracker', cond: 'Champ obligatoire vide ou contenant « À préciser »', active: m.audit.anomalies.filter((a) => a.category === 'Livrable non documenté' || a.category === 'Donnée manquante').length },
    { id: 7, cat: 'Échéance dépassée / Date invalide', sev: 'Majeure / Mineure', penalty: '+4 / +2 pts', source: 'ASAFE / Programmation', cond: 'Date non ISO, décalage mois/date ou échéance dépassée', active: m.audit.anomalies.filter((a) => a.category.includes('date') || a.category.includes('Échéance')).length },
    { id: 8, cat: 'Indicateur sans cible / Donnée financière', sev: 'Majeure', penalty: '+4 pts', source: 'Cadre GAR / ASAFE', cond: 'Cible nulle hors exclusions ou budget exécuté absent', active: m.audit.anomalies.filter((a) => a.category === 'Indicateur sans cible' || a.category === 'Donnée financière manquante').length },
  ];

  const auditExtract = generateAuditMarkdownExtract(m, dataset);

  const copyExtract = async () => {
    try {
      await navigator.clipboard.writeText(auditExtract);
      onNotify("Extrait d'audit copié dans le presse-papiers.");
    } catch {
      onNotify('Copie impossible : sélectionnez le texte manuellement.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Audit Policy Mode Switcher */}
      <div className="meal-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-[#0B2545] dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-teal-600" />
            <span>Politique de contrôle du moteur d’audit (runQualityAudit)</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {policyMode === 'reinforced'
              ? `Mode Audit Bailleur Renforcé actif : intègre les ${f.incompleteEntries.length} écriture(s) incomplète(s) du Journal, les pièces non signées et les échéances textuelles.`
              : `Mode Standard (Activités & GAR) : contrôle uniquement les ${m.acts.length} fiche(s) d’activité et les ${m.indicators.length} indicateur(s) GAR.`}
          </p>
        </div>
        {canManage ? (
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onChangePolicyMode('reinforced')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                policyMode === 'reinforced' ? 'bg-[#0B2545] text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
              }`}
            >
              Audit Bailleur Renforcé
            </button>
            <button
              type="button"
              onClick={() => onChangePolicyMode('standard')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                policyMode === 'standard' ? 'bg-[#0B2545] text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
              }`}
            >
              Standard (Activités/GAR)
            </button>
          </div>
        ) : (
          <div className="text-xs font-semibold text-teal-700 dark:text-teal-400 font-mono-num">
            Mode actif : {policyMode === 'reinforced' ? 'Audit Bailleur Renforcé' : 'Standard (Activités/GAR)'}
          </div>
        )}
      </div>

      {/* 3 Quality Scorecards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="meal-card p-5">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Score de complétude documentaire</div>
          <div className="mt-2 text-3xl font-bold text-[#0B2545] dark:text-white tabular-nums">{m.audit.completenessScore}%</div>
          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full mt-3 overflow-hidden">
            <div className="bg-teal-600 h-full rounded-full transition-all duration-300" style={{ width: `${m.audit.completenessScore}%` }} />
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {m.audit.filledValidFields} / {m.audit.totalRequiredFields} champs obligatoires valides (9 champs × {m.acts.length} activités)
          </div>
        </div>

        <div className="meal-card p-5">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Score de qualité &amp; cohérence</div>
          <div className={`mt-2 text-3xl font-bold tabular-nums ${m.audit.qualityScore >= 80 ? 'text-emerald-600' : m.audit.qualityScore >= 60 ? 'text-amber-600' : 'text-rose-600'}`}>
            {m.audit.qualityScore}%
          </div>
          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full mt-3 overflow-hidden">
            <div className="bg-amber-500 h-full rounded-full transition-all duration-300" style={{ width: `${m.audit.qualityScore}%` }} />
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono-num">
            100 − min(85, {m.audit.totalPenalty} pts × 0,65)
          </div>
        </div>

        <div className="meal-card p-5">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Anomalies détectées</div>
          <div className="mt-2 text-3xl font-bold text-[#0B2545] dark:text-white tabular-nums">{m.audit.anomalies.length}</div>
          <div className="mt-3 text-xs space-x-2 tabular-nums">
            <span className="text-rose-600 font-bold">{m.audit.criticalCount} Critique(s)</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-600 font-bold">{m.audit.majorCount} Majeure(s)</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-500 font-bold">{m.audit.minorCount} Mineure(s)</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Aucune correction silencieuse appliquée</div>
        </div>
      </div>

      {/* Synchronized Scoring Formula Note */}
      <div className="meal-card p-5">
        <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-2">Méthodologie exacte de calcul des scores (harmonisée UI / Code)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-lg">
          <div>
            <strong className="text-[#0B2545] dark:text-teal-300">1. Score de complétude documentaire (%) :</strong>
            <p className="mt-1">
              Ratio des champs obligatoires valides (hors « À préciser / à renseigner » et champs vides) sur les 9 champs requis par activité.
            </p>
          </div>
          <div>
            <strong className="text-[#0B2545] dark:text-teal-300">2. Score de qualité &amp; cohérence (%) :</strong>
            <p className="mt-1">
              Barème exact appliqué : <strong>Critique (+12 pts)</strong>, <strong>Majeure (+4 pts)</strong>, <strong>Mineure (+2 pts)</strong>. Formule :{' '}
              <code className="font-mono-num">max(0, 100 − min(85, pénalité × 0,65))</code>.
            </p>
          </div>
        </div>
      </div>

      {/* Tabbed Audit Workspace */}
      <div className="meal-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
          <div className="flex flex-wrap gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
            {[
              { id: 'register', label: `Registre des anomalies (${m.audit.anomalies.length})` },
              { id: 'actions', label: 'Tableau actions correctives' },
              { id: 'rules', label: 'Référentiel des règles' },
              { id: 'extract', label: 'Extrait rapport d’audit' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as typeof activeTab)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                  activeTab === t.id ? 'bg-[#0B2545] text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'register' && (
            <select
              value={sevFilter}
              onChange={(e) => setSevFilter(e.target.value as typeof sevFilter)}
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            >
              <option value="ALL">Toutes sévérités</option>
              <option value="Critique">Critique</option>
              <option value="Majeure">Majeure</option>
              <option value="Mineure">Mineure</option>
            </select>
          )}
        </div>

        {activeTab === 'register' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 font-semibold">Sévérité</th>
                  <th className="py-2.5 px-3 font-semibold">Catégorie</th>
                  <th className="py-2.5 px-3 font-semibold">Cible</th>
                  <th className="py-2.5 px-3 font-semibold">Source</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Exposition</th>
                  <th className="py-2.5 px-3 font-semibold">Description &amp; Action recommandée</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => {
                  const sevColor =
                    r.severity === 'Critique'
                      ? 'text-rose-700 dark:text-rose-400 font-bold'
                      : r.severity === 'Majeure'
                      ? 'text-amber-700 dark:text-amber-400 font-bold'
                      : 'text-slate-600 dark:text-slate-400 font-semibold';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className={`py-2.5 px-3 whitespace-nowrap ${sevColor}`}>{r.severity}</td>
                      <td className="py-2.5 px-3 font-semibold">{r.category}</td>
                      <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">{r.target}</td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{r.source}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                        {r.financialExposure ? formatMoney(r.financialExposure) : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div>{r.detail}</div>
                        {r.actionHint && <div className="text-[11px] text-teal-700 dark:text-teal-400 mt-0.5">→ {r.actionHint}</div>}
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-emerald-700 dark:text-emerald-400 font-medium">
                      Aucune anomalie pour ce filtre.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'actions' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Actions prioritaires de clôture pour le rapport périodique et le contrôle bailleur</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onJumpToModule('m6')}
                  className="px-3 py-1.5 rounded-lg bg-[#0B2545] text-white font-semibold whitespace-nowrap shrink-0"
                >
                  {canManage ? 'Corriger les écritures dans Module 6' : 'Consulter les écritures (Module 6)'}
                </button>
                <button
                  type="button"
                  onClick={() => exportIncompleteJournalCsv(dataset)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exporter CSV ligne par ligne</span>
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3 font-semibold">Priorité</th>
                    <th className="py-2.5 px-3 font-semibold">Point</th>
                    <th className="py-2.5 px-3 font-semibold">Nature</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Enjeu FCFA</th>
                    <th className="py-2.5 px-3 font-semibold">Action suggérée</th>
                    <th className="py-2.5 px-3 font-semibold">Responsable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {correctiveRows.map((c) => (
                    <tr key={c.point} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2 px-3 font-bold font-mono-num">P{c.priority}</td>
                      <td className="py-2 px-3 font-semibold">{c.point}</td>
                      <td className="py-2 px-3">{c.nature}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{c.exposure > 0 ? formatMoney(c.exposure) : '—'}</td>
                      <td className="py-2 px-3">{c.action}</td>
                      <td className="py-2 px-3">{c.owner}</td>
                      <td className={`py-2 px-3 text-right font-semibold ${c.status === 'Clôturé' ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {c.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'rules' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 font-semibold">#</th>
                  <th className="py-2.5 px-3 font-semibold">Catégorie</th>
                  <th className="py-2.5 px-3 font-semibold">Sévérité</th>
                  <th className="py-2.5 px-3 font-semibold">Pénalité</th>
                  <th className="py-2.5 px-3 font-semibold">Source</th>
                  <th className="py-2.5 px-3 font-semibold">Condition de déclenchement</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Déclenchées</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ruleSpecs.map((rs) => (
                  <tr key={rs.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2 px-3 font-mono-num text-slate-400">{rs.id}</td>
                    <td className="py-2 px-3 font-semibold">{rs.cat}</td>
                    <td className="py-2 px-3">{rs.sev}</td>
                    <td className="py-2 px-3 font-mono-num">{rs.penalty}</td>
                    <td className="py-2 px-3 text-slate-500">{rs.source}</td>
                    <td className="py-2 px-3">{rs.cond}</td>
                    <td className={`py-2 px-3 text-right font-bold font-mono-num ${rs.active > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {rs.active}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'extract' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Extrait formaté prêt à coller dans un rapport d’audit ou note de clôture</span>
              <button
                type="button"
                onClick={copyExtract}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copier l’extrait</span>
              </button>
            </div>
            <pre className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs font-mono-num whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-slate-200">
              {auditExtract}
            </pre>
          </div>
        )}
      </div>

      {/* DQA Methodological Note & Interactive Audit Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="meal-card p-5">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-2">Note méthodologique DQA — Traçabilité démographique</h3>
          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-lg leading-relaxed">
            <p>
              <strong>Règle d'affectation des âges non renseignés (NR) :</strong> les enregistrements sans âge sur fiches papier (ex. 31 NR au Forum JIF VE-003) sont affectés à la tranche <strong>+35 ans</strong> pour préserver la somme exacte des <strong>816 participations</strong>.
            </p>
            <p>
              <strong>Distinction participations vs cibles filles :</strong> sur VE-004 (20 sessions scolaires), les <strong>486 participations</strong> incluent <strong>413 filles</strong> (82,6 % de la cible 500) et <strong>73 garçons</strong>.
            </p>
            <p>
              <strong>Périmètre budgétaire :</strong> budget exécutif de <strong>8 100 000 FCFA</strong> (6 300 000 FCFA activités + 1 800 000 FCFA équipe/prestataires), hors 900 000 FCFA de fonctionnement.
            </p>
          </div>
        </div>

        <div className="meal-card p-5 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Checklist d'audit des pièces justificatives</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {canManage
                  ? 'Validez les signatures ou ajoutez vos propres pièces justificatives'
                  : canSign
                  ? 'Approbation et signature des pièces justificatives par la Direction'
                  : 'Consultation de l’état des pièces justificatives'}
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setDocActId(dataset.activities[0]?.id || 'GEN');
                  setShowAddDoc((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Ajouter une pièce</span>
              </button>
            )}
          </div>

          {canManage && showAddDoc && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!docLabel.trim()) return;
                const act = dataset.activities.find((a) => a.id === docActId);
                onAddChecklistItem({
                  activityId: docActId || 'GEN',
                  activityLabel: act ? `${act.id} (${act.code})` : docActId || 'Projet',
                  document: docLabel.trim(),
                  status: docSigned ? 'Archivé' : 'À signer (p.13)',
                  signed: docSigned,
                });
                setDocLabel('');
                setDocSigned(false);
                setShowAddDoc(false);
              }}
              className="mb-3 p-3 rounded-lg border border-teal-200/80 dark:border-teal-800/60 bg-slate-50/80 dark:bg-slate-800/40 space-y-2 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {dataset.activities.length > 0 ? (
                  <select
                    value={docActId}
                    onChange={(e) => setDocActId(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  >
                    {dataset.activities.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.id} ({a.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={docActId}
                    onChange={(e) => setDocActId(e.target.value)}
                    placeholder="ID activité"
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  />
                )}
                <input
                  required
                  type="text"
                  value={docLabel}
                  onChange={(e) => setDocLabel(e.target.value)}
                  placeholder="Nom de la pièce (ex: Rapport final signé)"
                  className="sm:col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={docSigned} onChange={(e) => setDocSigned(e.target.checked)} />
                  <span>Déjà signé et archivé</span>
                </label>
                <button type="submit" className="px-3 py-1 rounded bg-teal-600 text-white font-semibold">
                  Enregistrer
                </button>
              </div>
            </form>
          )}

          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2 px-2.5 font-semibold">Activité</th>
                <th className="py-2 px-2.5 font-semibold">Pièce clé</th>
                <th className="py-2 px-2.5 font-semibold text-right">Statut / Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {dataset.auditChecklist.map((chk) => (
                <tr key={chk.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2 px-2 font-semibold whitespace-nowrap">{chk.activityLabel}</td>
                  <td className="py-2 px-2">{chk.document}</td>
                  <td className="py-2 px-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {canSign ? (
                        <button
                          type="button"
                          onClick={() => onToggleChecklistSigned(chk.id)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                            chk.signed
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-300 dark:border-amber-700 hover:bg-amber-100'
                          }`}
                        >
                          {chk.signed ? <CheckCircle2 className="w-3 h-3" /> : <FileCheck className="w-3 h-3" />}
                          <span>{chk.signed ? chk.status || 'Signé & archivé' : 'À signer · Valider'}</span>
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold ${
                            chk.signed
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {chk.signed ? <CheckCircle2 className="w-3 h-3" /> : <FileCheck className="w-3 h-3" />}
                          <span>{chk.signed ? chk.status || 'Signé & archivé' : 'À signer'}</span>
                        </span>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => onDeleteChecklistItem(chk.id)}
                          className="p-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          title="Supprimer cette pièce"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {dataset.auditChecklist.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-slate-500">
                    {canManage
                      ? 'Aucune pièce justificative répertoriée. Cliquez sur « Ajouter une pièce » pour démarrer la checklist.'
                      : 'Aucune pièce justificative répertoriée.'}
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
