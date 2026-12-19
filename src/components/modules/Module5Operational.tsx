import React, { useState } from 'react';
import { BellRing, Check, Edit3, PlusCircle, Trash2, X } from 'lucide-react';
import { REFERENCE_DATE } from '../../data/initialWorkbookData';
import { Activity, Milestone } from '../../types/meal';
import { ComputedMealMetrics, formatDateFr } from '../../utils/auditEngine';

interface Module5OperationalProps {
  metrics: ComputedMealMetrics;
  activities: Activity[];
  referenceDate?: string;
  activeYear?: number;
  onAddMilestone: (ms: Milestone) => void;
  onUpdateMilestone: (ms: Milestone) => void;
  onDeleteMilestone: (milestoneId: string) => void;
  canEdit?: boolean;
}

export const Module5Operational: React.FC<Module5OperationalProps> = ({
  metrics: m,
  activities,
  referenceDate = REFERENCE_DATE,
  activeYear = 2026,
  onAddMilestone,
  onUpdateMilestone,
  onDeleteMilestone,
  canEdit = true,
}) => {
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [showAddForm, setShowAddForm] = useState(false);

  const [newMonthGroup, setNewMonthGroup] = useState('MARS');
  const [newActivityCode, setNewActivityCode] = useState(activities[0]?.code || 'A1');
  const [newLabel, setNewLabel] = useState('Jalon opérationnel');
  const [newDateText, setNewDateText] = useState(`15/03/${activeYear}`);
  const [newIsoDate, setNewIsoDate] = useState(`${activeYear}-03-15`);
  const [newDeliverable, setNewDeliverable] = useState('');
  const [newOwner, setNewOwner] = useState('Chargé de programme');
  const [newZone, setNewZone] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Milestone | null>(null);

  const months = Array.from(new Set(m.milestones.map((ms) => ms.monthGroup)));

  const alerts: Array<{ level: 'Critique' | 'Majeure' | 'Info'; title: string; desc: string }> = [];
  m.acts.forEach((a) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(a.echeanceAsafe) && a.echeanceAsafe < referenceDate && /planifiée|conception|préparation/i.test(a.statusAsafe)) {
      alerts.push({
        level: 'Critique',
        title: `${a.id} — Échéance ASAFE dépassée (${formatDateFr(a.echeanceAsafe)})`,
        desc: `Statut ASAFE encore à « ${a.statusAsafe} ». Vérifier la clôture réelle.`,
      });
    }
    if (!a.dateDebut || !a.dateFin) {
      alerts.push({
        level: 'Majeure',
        title: `${a.id} — Dates manquantes dans Tracker SE ONG`,
        desc: 'Compléter Date début et Date fin pour sécuriser le suivi opérationnel.',
      });
    }
  });
  m.milestones.forEach((ms) => {
    if (ms.isoDate && ms.isoDate >= referenceDate) {
      alerts.push({
        level: 'Info',
        title: `Prochain jalon : ${ms.deliverable}`,
        desc: `Échéance le ${formatDateFr(ms.dateText)} (${ms.owner}).`,
      });
    }
  });

  const msRows = m.milestones.filter((ms) => monthFilter === 'ALL' || ms.monthGroup === monthFilter);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeliverable.trim()) return;
    onAddMilestone({
      id: `JAL-${Date.now().toString(36).toUpperCase()}`,
      monthGroup: newMonthGroup.trim().toUpperCase() || 'MOIS',
      activityCode: newActivityCode.trim() || 'A1',
      label: newLabel.trim() || 'Jalon',
      dateText: newDateText.trim() || formatDateFr(newIsoDate),
      isoDate: newIsoDate,
      deliverable: newDeliverable.trim(),
      owner: newOwner.trim() || 'Équipe projet',
      zone: newZone.trim() || 'Multi-zones',
      mismatchMonth: false,
    });
    setNewDeliverable('');
    setShowAddForm(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="meal-card p-5">
        <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-3 flex items-center gap-2">
          <BellRing className="w-4 h-4 text-rose-500" />
          <span>Alertes automatiques &amp; échéances</span>
        </h3>
        <div className="space-y-2.5">
          {alerts.length > 0 ? (
            alerts.map((al, idx) => {
              const cls =
                al.level === 'Critique'
                  ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  : al.level === 'Majeure'
                  ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : 'border-teal-300 bg-teal-50 dark:bg-teal-950/30 dark:border-teal-800 text-teal-900 dark:text-teal-200';
              return (
                <div key={idx} className={`p-3 rounded-lg border text-xs ${cls}`}>
                  <div className="font-bold">{al.title}</div>
                  <div className="mt-0.5 opacity-90">{al.desc}</div>
                </div>
              );
            })
          ) : (
            <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
              Aucune alerte opérationnelle critique au {formatDateFr(referenceDate)}.
            </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-2 meal-card p-5 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Calendrier opérationnel &amp; jalons (Feuille Programmation)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Suivi chronologique ({activeYear}) avec ajout et mise à jour directe</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            >
              <option value="ALL">Tous les mois</option>
              {months.map((mo) => (
                <option key={mo} value={mo}>
                  {mo}
                </option>
              ))}
            </select>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setNewActivityCode(activities[0]?.code || 'A1');
                  setShowAddForm((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Ajouter un jalon</span>
              </button>
            )}
          </div>
        </div>

        {canEdit && showAddForm && (
          <form
            onSubmit={handleCreate}
            className="mb-4 p-4 rounded-xl border border-teal-200/80 dark:border-teal-800/60 bg-slate-50/80 dark:bg-slate-800/40 space-y-3 text-xs"
          >
            <div className="font-bold text-[#0B2545] dark:text-white">Nouveau jalon opérationnel</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="font-semibold block mb-1">Mois (ex: MARS)</label>
                <input
                  required
                  type="text"
                  value={newMonthGroup}
                  onChange={(e) => setNewMonthGroup(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 uppercase font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Code activité</label>
                <input
                  required
                  type="text"
                  value={newActivityCode}
                  onChange={(e) => setNewActivityCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Date ISO</label>
                <input
                  required
                  type="date"
                  value={newIsoDate}
                  onChange={(e) => {
                    setNewIsoDate(e.target.value);
                    setNewDateText(formatDateFr(e.target.value));
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Responsable</label>
                <input
                  required
                  type="text"
                  value={newOwner}
                  onChange={(e) => setNewOwner(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Livrable / Jalon attendu</label>
                <input
                  required
                  type="text"
                  value={newDeliverable}
                  onChange={(e) => setNewDeliverable(e.target.value)}
                  placeholder="Ex : Validation du rapport d'atelier régional..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Zone &amp; Catégorie</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Catégorie"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  />
                  <input
                    type="text"
                    value={newZone}
                    onChange={(e) => setNewZone(e.target.value)}
                    placeholder="Zone"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddForm(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">
                Annuler
              </button>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">
                Ajouter au calendrier
              </button>
            </div>
          </form>
        )}

        <table className="w-full text-left text-xs border-collapse tabular-nums">
          <thead>
            <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-2.5 font-semibold">Mois</th>
              <th className="py-2.5 px-2.5 font-semibold">Activité</th>
              <th className="py-2.5 px-2.5 font-semibold">Date proposée</th>
              <th className="py-2.5 px-2.5 font-semibold">Livrable / Jalon</th>
              <th className="py-2.5 px-2.5 font-semibold">Responsable</th>
              <th className="py-2.5 px-2.5 font-semibold text-right">Statut</th>
              {canEdit && <th className="py-2.5 px-2.5 font-semibold text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {msRows.length > 0 ? (
              msRows.map((ms) => {
                const isEditing = canEdit && editingId === ms.id && draft;
                const past = ms.isoDate && ms.isoDate < referenceDate;
                return (
                  <tr key={ms.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-2 font-bold font-mono-num whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="text"
                          value={draft.monthGroup}
                          onChange={(e) => setDraft({ ...draft, monthGroup: e.target.value.toUpperCase() })}
                          className="w-16 rounded border border-teal-500 px-1.5 py-1 bg-white dark:bg-slate-800"
                        />
                      ) : (
                        ms.monthGroup
                      )}
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="text"
                          value={draft.label}
                          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                          className="w-28 rounded border border-teal-500 px-1.5 py-1 bg-white dark:bg-slate-800"
                        />
                      ) : (
                        ms.label
                      )}
                    </td>
                    <td className="py-2 px-2 font-mono-num whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="date"
                          value={/^\d{4}-\d{2}-\d{2}$/.test(draft.isoDate) ? draft.isoDate : ''}
                          onChange={(e) =>
                            setDraft({ ...draft, isoDate: e.target.value, dateText: formatDateFr(e.target.value) })
                          }
                          className="rounded border border-teal-500 px-1.5 py-1 bg-white dark:bg-slate-800"
                        />
                      ) : (
                        <>
                          {ms.dateText}
                          {ms.mismatchMonth && <span className="ml-1.5 text-amber-600 font-semibold">(Décalage mois)</span>}
                        </>
                      )}
                    </td>
                    <td className="py-2 px-2 font-medium">
                      {isEditing ? (
                        <input
                          type="text"
                          value={draft.deliverable}
                          onChange={(e) => setDraft({ ...draft, deliverable: e.target.value })}
                          className="w-full min-w-[180px] rounded border border-teal-500 px-1.5 py-1 bg-white dark:bg-slate-800"
                        />
                      ) : (
                        ms.deliverable
                      )}
                    </td>
                    <td className="py-2 px-2">
                      {isEditing ? (
                        <input
                          type="text"
                          value={draft.owner}
                          onChange={(e) => setDraft({ ...draft, owner: e.target.value })}
                          className="w-28 rounded border border-teal-500 px-1.5 py-1 bg-white dark:bg-slate-800"
                        />
                      ) : (
                        ms.owner
                      )}
                    </td>
                    <td className={`py-2 px-2 text-right font-semibold whitespace-nowrap ${past ? 'text-slate-500' : 'text-teal-600 dark:text-teal-400'}`}>
                      {past ? 'Échéance passée' : 'À venir'}
                    </td>
                    {canEdit && (
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateMilestone(draft);
                                setEditingId(null);
                                setDraft(null);
                              }}
                              className="p-1 rounded bg-teal-600 text-white"
                              title="Enregistrer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setDraft(null);
                              }}
                              className="p-1 rounded bg-slate-200 dark:bg-slate-700"
                              title="Annuler"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(ms.id);
                                setDraft({ ...ms });
                              }}
                              className="p-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Éditer le jalon"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMilestone(ms.id)}
                              className="p-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="Supprimer le jalon"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={canEdit ? 7 : 6} className="py-6 px-3 text-center text-slate-500 dark:text-slate-400">
                  {canEdit
                    ? `Aucun jalon enregistré pour cet exercice (${activeYear}). Cliquez sur « Ajouter un jalon » pour commencer.`
                    : `Aucun jalon enregistré pour cet exercice (${activeYear}).`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
