import React, { useState } from 'react';
import { Edit3, PlusCircle, Trash2 } from 'lucide-react';
import { ComputedMealMetrics, computeStageAvg, formatDateFr, formatMoney } from '../../utils/auditEngine';
import { Activity, SchoolSession } from '../../types/meal';
import { ActivityAccessLevel } from '../../utils/permissions';
import { EditActivityModal } from '../Modals';

interface Module2PerformanceProps {
  metrics: ComputedMealMetrics;
  selectedActivityId: string;
  onSelectActivityId: (id: string) => void;
  schoolSessions: SchoolSession[];
  accessLevel?: ActivityAccessLevel;
  onUpdateActivity: (updated: Activity) => void;
  onDeleteActivity: (activityId: string) => void;
  onOpenNewActivity: () => void;
}

export const Module2Performance: React.FC<Module2PerformanceProps> = ({
  metrics: m,
  selectedActivityId,
  onSelectActivityId,
  schoolSessions,
  accessLevel = 'full',
  onUpdateActivity,
  onDeleteActivity,
  onOpenNewActivity,
}) => {
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [validateModalOpen, setValidateModalOpen] = useState(false);
  const [draftStatusAsafe, setDraftStatusAsafe] = useState('');
  const [draftRisques, setDraftRisques] = useState('');
  const [draftAction, setDraftAction] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const canFullEdit = accessLevel === 'full';
  const canValidate = accessLevel === 'restricted';

  const acts = m.acts;
  if (acts.length === 0) {
    return (
      <div className="p-10 meal-card text-center space-y-3">
        <div className="text-sm font-bold text-[#0B2545] dark:text-white">Aucune activité disponible pour ce filtre</div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {canFullEdit
            ? 'Réinitialisez les filtres ou créez une première activité pour piloter ses jalons et réalisations.'
            : 'Réinitialisez les filtres pour consulter les activités enregistrées.'}
        </p>
        {canFullEdit && (
          <button
            type="button"
            onClick={onOpenNewActivity}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Ajouter une activité</span>
          </button>
        )}
      </div>
    );
  }

  const a = acts.find((x) => x.id === selectedActivityId) || acts[0];
  const actInds = m.indicators.filter((i) => i.activityId === a.id);
  const stagePct = Math.round(computeStageAvg(a) * 100);
  const stageItems: Array<[keyof Activity['stages'], string, number]> = [
    ['draftTdr', 'Draft TdR', a.stages.draftTdr],
    ['tdrValide', 'TdR validé', a.stages.tdrValide],
    ['soumissionCsva', 'Soumission CSVA', a.stages.soumissionCsva],
    ['programmation', 'Programmation', a.stages.programmation],
    ['validation', 'Validation', a.stages.validation],
    ['execution', 'Exécution', a.stages.execution],
    ['rapport', 'Rapport', a.stages.rapport],
  ];

  const handleToggleStage = (key: keyof Activity['stages'], currentVal: number) => {
    const nextVal = currentVal >= 1 ? 0 : 1;
    const nextStages = { ...a.stages, [key]: nextVal };
    const vals = Object.values(nextStages).map((v) => Number(v) || 0);
    const avg = vals.reduce((s, v) => s + v, 0) / 7;
    onUpdateActivity({
      ...a,
      stages: nextStages,
      statusTracker: avg >= 1 ? '✅ Terminé' : avg > 0 ? 'En cours' : 'Planifiée',
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 meal-card p-3.5">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/90 dark:bg-slate-800/80 p-1 rounded-lg">
          {acts.map((act) => (
            <button
              key={act.id}
              type="button"
              onClick={() => {
                onSelectActivityId(act.id);
                setConfirmDeleteId(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                act.id === a.id
                  ? 'bg-[#0B2545] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
              }`}
            >
              {act.id} · {act.code}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{acts.length} activité(s) affichée(s)</div>
          {canFullEdit && (
            <button
              type="button"
              onClick={onOpenNewActivity}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 dark:border-teal-700 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Ajouter</span>
            </button>
          )}
        </div>
      </div>

      <div className="meal-card p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1.5 font-mono-num">
              <span className="font-bold text-[#134074] dark:text-teal-400">{a.id} · {a.code}</span>
              <span aria-hidden="true">/</span>
              <span>ASAFE : <strong className="text-emerald-700 dark:text-emerald-400">{a.statusAsafe}</strong></span>
              <span aria-hidden="true">/</span>
              <span>Traker : <strong className="text-emerald-700 dark:text-emerald-400">{a.statusTracker} ({stagePct}%)</strong></span>
            </div>
            <h2 className="text-base font-bold text-[#0B2545] dark:text-white">{a.title}</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
              <strong>Objectif spécifique :</strong> {a.objective}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            {(canFullEdit || canValidate) && (
              <div className="flex flex-wrap items-center gap-2">
                {canFullEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B2545] hover:bg-[#134074] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Modifier la fiche</span>
                    </button>
                    {confirmDeleteId === a.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteActivity(a.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          Confirmer suppression
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                        >
                          Annuler
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(a.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Supprimer</span>
                      </button>
                    )}
                  </>
                )}
                {canValidate && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftStatusAsafe(a.statusAsafe);
                      setDraftRisques(a.risques || '');
                      setDraftAction(a.prochaineAction || '');
                      setValidateModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Valider / Annoter</span>
                  </button>
                )}
              </div>
            )}
            <div className="text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Budget prévu</div>
              <div className="text-lg font-bold text-[#0B2545] dark:text-teal-400 font-mono-num">{formatMoney(a.budgetPrevu)}</div>
              <div className="text-xs text-teal-700 dark:text-teal-300 font-mono-num">
                Exécuté : {a.budgetExecute !== null ? formatMoney(a.budgetExecute) : 'Non renseigné'}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
            <div className="text-slate-500 dark:text-slate-400">Responsable (ASAFE / Tracker)</div>
            <div className="font-semibold mt-1 text-slate-900 dark:text-white">{a.responsableAsafe}</div>
            <div className="text-slate-500 dark:text-slate-400 mt-0.5">Tracker : {a.responsableTracker}</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
            <div className="text-slate-500 dark:text-slate-400">Zones d'intervention</div>
            <div className="font-semibold mt-1 text-slate-900 dark:text-white">{a.zones.join(', ')}</div>
            <div className="text-slate-500 dark:text-slate-400 mt-0.5">Région Tracker : {a.regionTracker}</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
            <div className="text-slate-500 dark:text-slate-400">Période &amp; Échéances</div>
            <div className="font-semibold mt-1 text-slate-900 dark:text-white font-mono-num">ASAFE : {formatDateFr(a.echeanceAsafe)}</div>
            <div className="text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
              Tracker : {formatDateFr(a.dateDebut)} → {formatDateFr(a.dateFin)}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
            <div className="text-slate-500 dark:text-slate-400">Sources de vérification &amp; Livrable</div>
            <div className="font-semibold mt-1 text-slate-900 dark:text-white">{a.preuve || 'Non renseignée'}</div>
            <div className="text-slate-500 dark:text-slate-400 mt-0.5">{a.livrableTracker}</div>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-bold text-[#0B2545] dark:text-white">
              Chaîne des 7 étapes administratives (Traker)
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {canFullEdit
                ? 'Cliquer sur une étape pour basculer 0 % / 100 %'
                : 'Lecture seule — mise à jour des étapes réservée au Chargé S&E'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {stageItems.map(([key, lbl, val]) =>
              canFullEdit ? (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleToggleStage(key, val)}
                  className={`p-2.5 rounded-lg border text-center text-xs transition-colors ${
                    val >= 1
                      ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-800 hover:bg-emerald-100/80'
                      : 'border-slate-200 bg-slate-50 dark:bg-slate-800 dark:border-slate-700 hover:border-teal-400'
                  }`}
                >
                  <div className="font-semibold text-slate-800 dark:text-slate-200">{lbl}</div>
                  <div className={`mt-1 font-bold tabular-nums ${val >= 1 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
                    {Math.round((Number(val) || 0) * 100)}%
                  </div>
                </button>
              ) : (
                <div
                  key={key}
                  className={`p-2.5 rounded-lg border text-center text-xs ${
                    val >= 1
                      ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-800'
                      : 'border-slate-200 bg-slate-50 dark:bg-slate-800 dark:border-slate-700'
                  }`}
                >
                  <div className="font-semibold text-slate-800 dark:text-slate-200">{lbl}</div>
                  <div className={`mt-1 font-bold tabular-nums ${val >= 1 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
                    {Math.round((Number(val) || 0) * 100)}%
                  </div>
                </div>
              )
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="font-bold text-[#0B2545] dark:text-white mb-1">Cibles &amp; Bénéficiaires</div>
            <p className="text-slate-600 dark:text-slate-300">{a.targetDesc}</p>
            <div className="mt-2 font-medium text-teal-700 dark:text-teal-400">Note quantitative : {a.beneficiairesPrevusNote}</div>
          </div>
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="font-bold text-[#0B2545] dark:text-white mb-1">Difficultés / Risques &amp; Recommandation</div>
            <p className="text-slate-600 dark:text-slate-300">
              <strong>Risque documenté :</strong> {a.risques || 'Aucun risque renseigné dans le classeur'}
            </p>
            <p className="text-slate-600 dark:text-slate-300 mt-1">
              <strong>Recommandation S&amp;E :</strong> {a.prochaineAction || 'Statuts et pièces justificatives conformes.'}
            </p>
          </div>
        </div>

        {(a.id === 'VE-001' || a.id === 'VE-002') && (
          <div className="space-y-4">
            <div>
              <div className="text-xs font-bold text-[#0B2545] dark:text-white mb-2">
                Répartition consolidée des 41 participants uniques — Atelier District de Guédiawaye (J1–J2, NR affectés à +35)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-3 font-semibold">Sexe</th>
                      <th className="py-2 px-3 font-semibold text-right">-18 ans</th>
                      <th className="py-2 px-3 font-semibold text-right">18–35 ans</th>
                      <th className="py-2 px-3 font-semibold text-right">+35 ans</th>
                      <th className="py-2 px-3 font-semibold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    <tr><td className="py-1.5 px-3">Masculin (M)</td><td className="py-1.5 px-3 text-right">0</td><td className="py-1.5 px-3 text-right">2</td><td className="py-1.5 px-3 text-right">18</td><td className="py-1.5 px-3 text-right font-semibold">20</td></tr>
                    <tr><td className="py-1.5 px-3">Féminin (F)</td><td className="py-1.5 px-3 text-right">0</td><td className="py-1.5 px-3 text-right">3</td><td className="py-1.5 px-3 text-right">18</td><td className="py-1.5 px-3 text-right font-semibold text-teal-600">21</td></tr>
                    <tr className="bg-slate-50 dark:bg-slate-800/50 font-bold"><td className="py-2 px-3">Total général</td><td className="py-2 px-3 text-right">0</td><td className="py-2 px-3 text-right">5</td><td className="py-2 px-3 text-right">36</td><td className="py-2 px-3 text-right">41</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-[#0B2545] dark:text-white mb-2">
                Répartition consolidée des 38 participants — District de Pété / Galoya (13–14 mai 2026) · Cumul A1 : 79 participants (40 F, 39 H)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-3 font-semibold">Sexe</th>
                      <th className="py-2 px-3 font-semibold text-right">-18 ans</th>
                      <th className="py-2 px-3 font-semibold text-right">18–35 ans</th>
                      <th className="py-2 px-3 font-semibold text-right">+35 ans</th>
                      <th className="py-2 px-3 font-semibold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    <tr><td className="py-1.5 px-3">Masculin (M)</td><td className="py-1.5 px-3 text-right">2</td><td className="py-1.5 px-3 text-right">3</td><td className="py-1.5 px-3 text-right">14</td><td className="py-1.5 px-3 text-right font-semibold">19</td></tr>
                    <tr><td className="py-1.5 px-3">Féminin (F)</td><td className="py-1.5 px-3 text-right">1</td><td className="py-1.5 px-3 text-right">6</td><td className="py-1.5 px-3 text-right">12</td><td className="py-1.5 px-3 text-right font-semibold text-teal-600">19</td></tr>
                    <tr className="bg-slate-50 dark:bg-slate-800/50 font-bold"><td className="py-2 px-3">Total général</td><td className="py-2 px-3 text-right">3</td><td className="py-2 px-3 text-right">9</td><td className="py-2 px-3 text-right">26</td><td className="py-2 px-3 text-right">38</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {a.id === 'VE-003' && (
          <div>
            <div className="text-xs font-bold text-[#0B2545] dark:text-white mb-2">
              Répartition consolidée par sexe et tranche d'âge — Forum JIF (251 participants, 31 NR affectés à +35)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-3 font-semibold">Indicateur</th>
                    <th className="py-2 px-3 font-semibold text-right">Féminin</th>
                    <th className="py-2 px-3 font-semibold text-right">Masculin</th>
                    <th className="py-2 px-3 font-semibold text-right">-18 ans</th>
                    <th className="py-2 px-3 font-semibold text-right">18–35 ans</th>
                    <th className="py-2 px-3 font-semibold text-right">+35 ans</th>
                    <th className="py-2 px-3 font-semibold text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 font-bold">
                    <td className="py-2 px-3">Forum national JIF (11/10/2026)</td>
                    <td className="py-2 px-3 text-right text-teal-700 dark:text-teal-400">199 (79,28 %)</td>
                    <td className="py-2 px-3 text-right">52 (20,72 %)</td>
                    <td className="py-2 px-3 text-right">54</td>
                    <td className="py-2 px-3 text-right">157</td>
                    <td className="py-2 px-3 text-right">40</td>
                    <td className="py-2 px-3 text-right">251</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {a.id === 'VE-004' && schoolSessions.length > 0 && (
          <div className="space-y-4">
            <div>
              <div className="text-xs font-bold text-[#0B2545] dark:text-white mb-2">
                1. Tableau récapitulatif session par session (20/20 sessions — 486 participants : 413 F, 73 G)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-1.5 font-semibold">Session</th>
                      <th className="py-2 px-1.5 font-semibold">Date</th>
                      <th className="py-2 px-1.5 font-semibold">Lieu / Établissement</th>
                      <th className="py-2 px-1.5 font-semibold text-right">G 10-14</th>
                      <th className="py-2 px-1.5 font-semibold text-right">G 15-18</th>
                      <th className="py-2 px-1.5 font-semibold text-right">G 19-24</th>
                      <th className="py-2 px-1.5 font-semibold text-right">Total G</th>
                      <th className="py-2 px-1.5 font-semibold text-right">F 10-14</th>
                      <th className="py-2 px-1.5 font-semibold text-right">F 15-18</th>
                      <th className="py-2 px-1.5 font-semibold text-right">F 19-24</th>
                      <th className="py-2 px-1.5 font-semibold text-right">Total F</th>
                      <th className="py-2 px-1.5 font-semibold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {schoolSessions.map((s) => (
                      <tr key={s.n} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-1.5 px-1.5 font-bold whitespace-nowrap font-mono-num">{s.n}</td>
                        <td className="py-1.5 px-1.5 whitespace-nowrap font-mono-num">{s.date}</td>
                        <td className="py-1.5 px-1.5 font-medium">{s.etab}</td>
                        <td className="py-1.5 px-1.5 text-right">{s.g10_14}</td>
                        <td className="py-1.5 px-1.5 text-right">{s.g15_18}</td>
                        <td className="py-1.5 px-1.5 text-right">{s.g19_24}</td>
                        <td className="py-1.5 px-1.5 text-right font-semibold">{s.garcons}</td>
                        <td className="py-1.5 px-1.5 text-right">{s.f10_14}</td>
                        <td className="py-1.5 px-1.5 text-right">{s.f15_18}</td>
                        <td className="py-1.5 px-1.5 text-right">{s.f19_24}</td>
                        <td className="py-1.5 px-1.5 text-right font-semibold text-teal-600">{s.filles}</td>
                        <td className="py-1.5 px-1.5 text-right font-bold">{s.total}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 dark:border-slate-600 font-bold bg-slate-50 dark:bg-slate-800/60">
                      <td className="py-2 px-1.5">TOTAL</td>
                      <td className="py-2 px-1.5">Juin–Déc 2026</td>
                      <td className="py-2 px-1.5">20 sessions d'information</td>
                      <td className="py-2 px-1.5 text-right">26</td>
                      <td className="py-2 px-1.5 text-right">31</td>
                      <td className="py-2 px-1.5 text-right">16</td>
                      <td className="py-2 px-1.5 text-right">73</td>
                      <td className="py-2 px-1.5 text-right">265</td>
                      <td className="py-2 px-1.5 text-right">113</td>
                      <td className="py-2 px-1.5 text-right">35</td>
                      <td className="py-2 px-1.5 text-right text-teal-600">413</td>
                      <td className="py-2 px-1.5 text-right">486</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )}

        <div>
          <div className="text-xs font-bold text-[#0B2545] dark:text-white mb-2">Indicateurs associés ({actInds.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 font-semibold">Niveau GAR</th>
                  <th className="py-2.5 px-3 font-semibold">Indicateur</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Référence</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Cible</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Réalisation</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Taux</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {actInds.map((i) => {
                  const rate = (i.target ?? 0) > 0 && i.realized !== null ? `${Math.round((i.realized / (i.target ?? 1)) * 100)}%` : 'N/D';
                  return (
                    <tr key={i.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2 px-2 font-medium text-slate-600 dark:text-slate-300">{i.level}</td>
                      <td className="py-2 px-2">{i.label}</td>
                      <td className="py-2 px-2 text-right text-slate-400">{i.baseline !== null ? i.baseline : 'N/D'}</td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {i.target !== null ? `${i.target} ${i.unit}` : <span className="text-rose-600">Non chiffrée</span>}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {i.realized !== null ? `${i.realized} ${i.unit}` : <span className="text-amber-600">Non renseignée</span>}
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-teal-600">{rate}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {canFullEdit && (
        <EditActivityModal
          open={editModalOpen}
          activity={a}
          onClose={() => setEditModalOpen(false)}
          onSave={onUpdateActivity}
        />
      )}

      {canValidate && validateModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-[#091E3A] text-white border-b border-white/10">
              <h3 className="text-sm font-bold">Validation &amp; annotation Direction — {a.id}</h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Périmètre éditeur restreint : statut ASAFE, risques et recommandation uniquement.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateActivity({
                  ...a,
                  statusAsafe: draftStatusAsafe.trim() || a.statusAsafe,
                  risques: draftRisques.trim(),
                  prochaineAction: draftAction.trim(),
                });
                setValidateModalOpen(false);
              }}
              className="p-5 space-y-3.5 text-xs"
            >
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200 block mb-1">
                  Statut ASAFE
                </label>
                <select
                  value={draftStatusAsafe}
                  onChange={(e) => setDraftStatusAsafe(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                >
                  <option value="Planifiée">Planifiée</option>
                  <option value="En cours">En cours</option>
                  <option value="En attente de validation">En attente de validation</option>
                  <option value="Terminée">Terminée</option>
                  <option value="Réalisée">Réalisée</option>
                  {!['Planifiée', 'En cours', 'En attente de validation', 'Terminée', 'Réalisée'].includes(a.statusAsafe) && (
                    <option value={a.statusAsafe}>{a.statusAsafe}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200 block mb-1">
                  Difficultés / Risques observés
                </label>
                <textarea
                  rows={3}
                  value={draftRisques}
                  onChange={(e) => setDraftRisques(e.target.value)}
                  placeholder="Documenter un risque, blocage ou point d’arbitrage..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200 block mb-1">
                  Recommandation / Prochaine action Direction
                </label>
                <textarea
                  rows={3}
                  value={draftAction}
                  onChange={(e) => setDraftAction(e.target.value)}
                  placeholder="Orientation ou décision attendue..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setValidateModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  Enregistrer l’annotation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
