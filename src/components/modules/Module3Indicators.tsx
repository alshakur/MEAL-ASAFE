import React, { useState } from 'react';
import { Check, Edit3, PlusCircle, Trash2, X } from 'lucide-react';
import { Activity, GarLevel, Indicator } from '../../types/meal';
import { ComputedMealMetrics } from '../../utils/auditEngine';

interface Module3IndicatorsProps {
  metrics: ComputedMealMetrics;
  activities: Activity[];
  onAddIndicator: (ind: Indicator) => void;
  onUpdateIndicator: (ind: Indicator) => void;
  onDeleteIndicator: (indicatorId: string) => void;
  canEdit?: boolean;
}

const LEVELS: GarLevel[] = ['Activité', 'Produit', 'Résultat', 'Effet / Impact'];

export const Module3Indicators: React.FC<Module3IndicatorsProps> = ({
  metrics: m,
  activities,
  onAddIndicator,
  onUpdateIndicator,
  onDeleteIndicator,
  canEdit = true,
}) => {
  const [levelFilter, setLevelFilter] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [newActivityId, setNewActivityId] = useState<string>(activities[0]?.id || 'GEN');
  const [newLevel, setNewLevel] = useState<GarLevel>('Produit');
  const [newLabel, setNewLabel] = useState('');
  const [newBaseline, setNewBaseline] = useState('0');
  const [newTarget, setNewTarget] = useState('');
  const [newRealized, setNewRealized] = useState('');
  const [newUnit, setNewUnit] = useState('personnes');
  const [newSource, setNewSource] = useState('Rapport d’activité');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Indicator | null>(null);

  const filtered = m.indicators.filter((i) => {
    if (levelFilter !== 'ALL' && i.level !== levelFilter) return false;
    if (search && !i.label.toLowerCase().includes(search.toLowerCase()) && !i.activityId.toLowerCase().includes(search.toLowerCase())) {
      return false;
    }
    return true;
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    const realizedVal = newRealized === '' ? null : Number(newRealized);
    const created: Indicator = {
      id: `IND-${Date.now().toString(36).toUpperCase()}`,
      activityId: newActivityId || activities[0]?.id || 'GEN',
      level: newLevel,
      label: newLabel.trim(),
      baseline: newBaseline === '' ? null : Number(newBaseline),
      target: newTarget === '' ? null : Number(newTarget),
      unit: newUnit.trim(),
      realized: realizedVal,
      source: newSource.trim() || 'À documenter',
      verified: realizedVal !== null,
    };
    onAddIndicator(created);
    setNewLabel('');
    setNewTarget('');
    setNewRealized('');
    setShowCreateForm(false);
  };

  const startEdit = (ind: Indicator) => {
    setEditingId(ind.id);
    setEditDraft({ ...ind });
  };

  const saveEdit = () => {
    if (!editDraft) return;
    onUpdateIndicator({
      ...editDraft,
      verified: editDraft.realized !== null,
    });
    setEditingId(null);
    setEditDraft(null);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {LEVELS.map((l) => {
          const sub = m.indicators.filter((i) => i.level === l);
          const verified = sub.filter((i) => i.realized !== null).length;
          return (
            <div key={l} className="meal-card p-4">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">{l}</div>
              <div className="mt-1.5 text-2xl font-bold text-[#0B2545] dark:text-white tabular-nums">{sub.length}</div>
              <div className="mt-1 text-xs text-teal-700 dark:text-teal-400 tabular-nums">{verified} réalisation(s) documentée(s)</div>
            </div>
          );
        })}
      </div>

      <div className="meal-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-bold text-[#0B2545] dark:text-white">Cadre de suivi des indicateurs (Chaîne GAR)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ajout et mise à jour directe des cibles, réalisations et sources de vérification
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            >
              <option value="ALL">Tous niveaux GAR</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un indicateur..."
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 w-48"
            />
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setNewActivityId(activities[0]?.id || 'GEN');
                  setShowCreateForm((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Nouvel indicateur</span>
              </button>
            )}
          </div>
        </div>

        {canEdit && showCreateForm && (
          <form
            onSubmit={handleCreate}
            className="mb-5 p-4 rounded-xl border border-teal-200/80 dark:border-teal-800/60 bg-slate-50/80 dark:bg-slate-800/40 space-y-3 text-xs"
          >
            <div className="font-bold text-[#0B2545] dark:text-white">Ajouter un indicateur GAR</div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="font-semibold block mb-1">Activité liée</label>
                {activities.length > 0 ? (
                  <select
                    value={newActivityId}
                    onChange={(e) => setNewActivityId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  >
                    {activities.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.id} — {a.shortTitle.slice(0, 28)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={newActivityId}
                    onChange={(e) => setNewActivityId(e.target.value)}
                    placeholder="Ex: PRJ-001"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                )}
              </div>
              <div>
                <label className="font-semibold block mb-1">Niveau GAR</label>
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value as GarLevel)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Libellé de l'indicateur</label>
                <input
                  required
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Ex : Nombre de filles sensibilisées aux droits SSR"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="font-semibold block mb-1">Référence</label>
                <input
                  type="number"
                  value={newBaseline}
                  onChange={(e) => setNewBaseline(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Cible</label>
                <input
                  type="number"
                  value={newTarget}
                  onChange={(e) => setNewTarget(e.target.value)}
                  placeholder="Ex: 500"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Réalisation</label>
                <input
                  type="number"
                  value={newRealized}
                  onChange={(e) => setNewRealized(e.target.value)}
                  placeholder="Optionnel"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Unité</label>
                <input
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Source</label>
                <input
                  type="text"
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Annuler
              </button>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">
                Enregistrer l'indicateur
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3 font-semibold">Activité</th>
                <th className="py-2.5 px-3 font-semibold">Niveau GAR</th>
                <th className="py-2.5 px-3 font-semibold">Indicateur</th>
                <th className="py-2.5 px-3 font-semibold text-right">Cible</th>
                <th className="py-2.5 px-3 font-semibold text-right">Réalisation</th>
                <th className="py-2.5 px-3 font-semibold text-right">Écart</th>
                <th className="py-2.5 px-3 font-semibold text-right">Taux</th>
                <th className="py-2.5 px-3 font-semibold">Source</th>
                {canEdit && <th className="py-2.5 px-3 font-semibold text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((i) => {
                const isEditing = canEdit && editingId === i.id && editDraft;
                const hasBoth = i.target !== null && i.realized !== null;
                const gap = hasBoth ? (i.realized ?? 0) - (i.target ?? 0) : null;
                const rate = hasBoth && (i.target ?? 0) > 0 ? Math.round(((i.realized ?? 0) / (i.target ?? 1)) * 100) : null;
                return (
                  <tr key={i.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-bold text-[#134074] dark:text-teal-400 font-mono-num whitespace-nowrap">
                      {i.activityId}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {isEditing ? (
                        <select
                          value={editDraft.level}
                          onChange={(e) => setEditDraft({ ...editDraft, level: e.target.value as GarLevel })}
                          className="rounded border border-teal-500 bg-white dark:bg-slate-800 px-1.5 py-1 text-xs"
                        >
                          {LEVELS.map((l) => (
                            <option key={l} value={l}>
                              {l}
                            </option>
                          ))}
                        </select>
                      ) : (
                        i.level
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDraft.label}
                          onChange={(e) => setEditDraft({ ...editDraft, label: e.target.value })}
                          className="w-full min-w-[200px] rounded border border-teal-500 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                        />
                      ) : (
                        i.label
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          value={editDraft.target ?? ''}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, target: e.target.value === '' ? null : Number(e.target.value) })
                          }
                          className="w-20 text-right rounded border border-teal-500 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono-num"
                        />
                      ) : i.target !== null ? (
                        `${i.target} ${i.unit}`
                      ) : (
                        <span className="text-rose-600 font-medium">Sans cible</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          value={editDraft.realized ?? ''}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, realized: e.target.value === '' ? null : Number(e.target.value) })
                          }
                          className="w-20 text-right rounded border border-teal-500 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono-num"
                        />
                      ) : i.realized !== null ? (
                        `${i.realized} ${i.unit}`
                      ) : (
                        <span className="text-amber-600">Non documentée</span>
                      )}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-semibold whitespace-nowrap ${gap !== null && gap < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {gap !== null ? (gap >= 0 ? `+${gap}` : gap) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{rate !== null ? `${rate}%` : 'N/D'}</td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDraft.source}
                          onChange={(e) => setEditDraft({ ...editDraft, source: e.target.value })}
                          className="w-36 rounded border border-teal-500 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                        />
                      ) : (
                        i.source
                      )}
                    </td>
                    {canEdit && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={saveEdit}
                              className="p-1 rounded bg-teal-600 text-white hover:bg-teal-700"
                              title="Enregistrer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditDraft(null);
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
                              onClick={() => startEdit(i)}
                              className="p-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Éditer l'indicateur"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteIndicator(i.id)}
                              className="p-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="Supprimer l'indicateur"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={canEdit ? 9 : 8} className="py-8 text-center text-slate-500">
                    {canEdit
                      ? 'Aucun indicateur enregistré pour ces critères. Cliquez sur « Nouvel indicateur » pour en ajouter un.'
                      : 'Aucun indicateur enregistré pour ces critères.'}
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
