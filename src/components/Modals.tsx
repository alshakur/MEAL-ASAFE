import React, { useEffect, useState } from 'react';
import { CalendarPlus, FileDown, FileUp, FolderPlus, UploadCloud, X } from 'lucide-react';
import { REFERENCE_DATE } from '../data/initialWorkbookData';
import { Activity, HistoryVersion, MealDataset, MealProject } from '../types/meal';
import { ComputedMealMetrics, formatDateFr, formatMoney } from '../utils/auditEngine';
import { downloadExcelTemplate, downloadPeriodicReportHtml } from '../utils/exportUtils';
import {
  buildPayloadFromManualMapping,
  ImportSheetKind,
  MultiSheetImportPayload,
  parseWorkbookMultiSheet,
  readWorkbookFromFile,
} from '../utils/workbookParser';

export type ImportPayload = MultiSheetImportPayload;
export const parseWorkbookToActivities = parseWorkbookMultiSheet;

interface ImportModalProps {
  open: boolean;
  initialPayload: ImportPayload | null;
  projectCode?: string;
  activeYear?: number;
  onClose: () => void;
  onConfirm: (payload: ImportPayload, mode: 'merge' | 'replace') => void;
  onError: (msg: string) => void;
}

function countPayloadItems(p: ImportPayload | null): number {
  if (!p) return 0;
  return (
    p.extractedActivities.length +
    p.extractedIndicators.length +
    p.extractedMilestones.length +
    p.extractedJournal.length +
    p.extractedChecklist.length +
    p.extractedCommunes.length
  );
}

const TARGET_KIND_LABELS: Record<Exclude<ImportSheetKind, 'unknown'>, string> = {
  activities: 'Activités MEAL',
  indicators: 'Indicateurs GAR',
  journal: 'Journal des dépenses',
  milestones: 'Jalons / Programmation',
  checklist: 'Checklist d’audit',
  communes: 'Zones géographiques',
};

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  initialPayload,
  projectCode = 'PRJ',
  activeYear = 2027,
  onClose,
  onConfirm,
  onError,
}) => {
  const [rawPayload, setRawPayload] = useState<ImportPayload | null>(initialPayload);
  const [payload, setPayload] = useState<ImportPayload | null>(initialPayload);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [useManualMapping, setUseManualMapping] = useState(false);
  const [manualSheet, setManualSheet] = useState('');
  const [manualKind, setManualKind] = useState<Exclude<ImportSheetKind, 'unknown'>>('activities');
  const [manualLabelCol, setManualLabelCol] = useState('');
  const [manualIdCol, setManualIdCol] = useState('');
  const [manualAmountCol, setManualAmountCol] = useState('');
  const [manualExtraCol, setManualExtraCol] = useState('');

  React.useEffect(() => {
    setRawPayload(initialPayload);
    setPayload(initialPayload);
    if (initialPayload && initialPayload.parsedSheets.length > 0) {
      const first = initialPayload.parsedSheets[0];
      setManualSheet(first.name);
      setManualLabelCol(first.headers[0] || '');
      setManualIdCol('');
      setManualAmountCol('');
      setManualExtraCol('');
      setUseManualMapping(countPayloadItems(initialPayload) === 0 && first.headers.length > 0);
    } else {
      setUseManualMapping(false);
      setManualSheet('');
      setManualLabelCol('');
    }
  }, [initialPayload, open]);

  const activeSheetMeta = rawPayload?.parsedSheets.find((s) => s.name === manualSheet) || rawPayload?.parsedSheets[0];

  React.useEffect(() => {
    if (!rawPayload || !useManualMapping || !activeSheetMeta || !manualLabelCol) return;
    const mapped = buildPayloadFromManualMapping(rawPayload, {
      sheetName: activeSheetMeta.name,
      targetKind: manualKind,
      labelColumn: manualLabelCol,
      idColumn: manualIdCol || undefined,
      amountOrValueColumn: manualAmountCol || undefined,
      statusOrZoneColumn: manualExtraCol || undefined,
    });
    setPayload(mapped);
  }, [rawPayload, useManualMapping, activeSheetMeta, manualKind, manualLabelCol, manualIdCol, manualAmountCol, manualExtraCol]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const wb = await readWorkbookFromFile(file);
      const parsed = parseWorkbookMultiSheet(wb, file.name);
      setRawPayload(parsed);
      setPayload(parsed);
      const first = parsed.parsedSheets[0];
      if (first) {
        setManualSheet(first.name);
        setManualLabelCol(first.headers[0] || '');
        setManualIdCol('');
        setManualAmountCol('');
        setManualExtraCol('');
        setUseManualMapping(countPayloadItems(parsed) === 0 && first.headers.length > 0);
      }
    } catch (err) {
      onError(`Erreur de lecture du fichier : ${(err as Error).message}`);
    }
  };

  const cols =
    payload && payload.previewRows.length > 0
      ? Object.keys(payload.previewRows[0]).slice(0, 7)
      : ['ID', 'Activité', 'Statut'];
  const totalRecognized = countPayloadItems(payload);

  const handleConfirmClick = () => {
    if (!payload) {
      onError('Veuillez d’abord sélectionner un fichier .xlsx ou .csv.');
      return;
    }
    if (totalRecognized === 0) {
      onError('Aucune ligne reconnue. Activez l’affectation manuelle des colonnes ci-dessus.');
      return;
    }
    onConfirm(payload, mode);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#091E3A] text-white">
          <div className="flex items-center gap-2.5">
            <UploadCloud className="w-5 h-5 text-teal-400" />
            <h3 className="text-sm font-bold">Importer &amp; Actualiser les données (Excel multi-feuilles ou CSV)</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10" aria-label="Fermer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          <div className="border-2 border-dashed border-teal-400/70 dark:border-teal-600 rounded-xl p-6 text-center bg-teal-50/40 dark:bg-teal-950/20 space-y-3">
            <input type="file" id="importFileInputModal" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
            <label htmlFor="importFileInputModal" className="cursor-pointer inline-flex flex-col items-center gap-2">
              <FileUp className="w-8 h-8 text-teal-600 dark:text-teal-400" />
              <span className="font-semibold text-sm text-[#0B2545] dark:text-white">Cliquez pour sélectionner un fichier (.xlsx, .xls, .csv)</span>
              <span className="text-slate-500 dark:text-slate-400">
                Reconnaissance multi-feuilles : Activités, Indicateurs GAR, Jalons, Journal des dépenses, Checklist &amp; Zones Géo
              </span>
            </label>
            <div>
              <button
                type="button"
                onClick={() => downloadExcelTemplate(projectCode, activeYear)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 text-xs font-semibold"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Télécharger le modèle Excel multi-feuilles (.xlsx)</span>
              </button>
            </div>
          </div>

          {payload && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                  <strong>Feuilles ({payload.sheetNames.length}) :</strong> {payload.sheetNames.join(', ')}
                </div>
                <div className="p-3 rounded-lg bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300">
                  <strong>Contenu extrait :</strong> {payload.extractedActivities.length} act. · {payload.extractedIndicators.length} ind. · {payload.extractedMilestones.length} jalons · {payload.extractedJournal.length} écritures
                </div>
                <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300">
                  <strong>Pièces &amp; Géo :</strong> {payload.extractedChecklist.length} pièce(s) · {payload.extractedCommunes.length} zone(s)
                </div>
              </div>

              {rawPayload && rawPayload.parsedSheets.some((s) => s.headers.length > 0) && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {totalRecognized === 0
                        ? 'Colonnes non reconnues automatiquement — choisissez votre correspondance :'
                        : 'Correspondance des colonnes (optionnel si détection automatique correcte)'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !useManualMapping;
                        setUseManualMapping(next);
                        if (!next && rawPayload) setPayload(rawPayload);
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-600 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      {useManualMapping ? 'Revenir à la détection auto' : 'Mapper manuellement'}
                    </button>
                  </div>

                  {useManualMapping && activeSheetMeta && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Feuille source</span>
                        <select
                          value={activeSheetMeta.name}
                          onChange={(e) => {
                            const s = rawPayload.parsedSheets.find((sh) => sh.name === e.target.value);
                            setManualSheet(e.target.value);
                            setManualLabelCol(s?.headers[0] || '');
                            setManualIdCol('');
                            setManualAmountCol('');
                            setManualExtraCol('');
                          }}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        >
                          {rawPayload.parsedSheets.map((s) => (
                            <option key={s.name} value={s.name}>
                              {s.name} ({s.rows.length} lignes)
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Type de données cible</span>
                        <select
                          value={manualKind}
                          onChange={(e) => setManualKind(e.target.value as Exclude<ImportSheetKind, 'unknown'>)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        >
                          {(Object.keys(TARGET_KIND_LABELS) as Array<Exclude<ImportSheetKind, 'unknown'>>).map((k) => (
                            <option key={k} value={k}>
                              {TARGET_KIND_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Colonne libellé / nom *</span>
                        <select
                          value={manualLabelCol}
                          onChange={(e) => setManualLabelCol(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        >
                          {activeSheetMeta.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Colonne ID / Rubrique (opt.)</span>
                        <select
                          value={manualIdCol}
                          onChange={(e) => setManualIdCol(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        >
                          <option value="">— Auto —</option>
                          {activeSheetMeta.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Colonne montant / valeur (opt.)</span>
                        <select
                          value={manualAmountCol}
                          onChange={(e) => setManualAmountCol(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        >
                          <option value="">— Aucune —</option>
                          {activeSheetMeta.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Colonne statut / cible / zone (opt.)</span>
                        <select
                          value={manualExtraCol}
                          onChange={(e) => setManualExtraCol(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        >
                          <option value="">— Aucune —</option>
                          {activeSheetMeta.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="font-semibold mb-1.5 text-slate-700 dark:text-slate-200">Mode d'intégration et gestion des doublons :</div>
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="radio" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                    <span>Fusionner intelligemment (mettre à jour les ID existants, ajouter les nouveaux éléments par feuille)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                    <span>Remplacer les sections importées (l'ancienne version reste sauvegardée dans l'historique)</span>
                  </label>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                <div className="bg-slate-50/90 dark:bg-slate-800/80 px-3 py-2 font-semibold border-b border-slate-200 dark:border-slate-700">
                  Prévisualisation des données (10 premières lignes)
                </div>
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {cols.map((c) => (
                          <th key={c} className="p-2 font-semibold">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {payload.previewRows.map((r, idx) => (
                        <tr key={idx}>
                          {cols.map((c) => (
                            <td key={c} className="p-2">
                              {String(r[c] ?? '').slice(0, 60)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/50">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {!payload
              ? 'Aucun fichier chargé.'
              : totalRecognized === 0
              ? 'Activez « Mapper manuellement » ci-dessus pour associer vos colonnes.'
              : `${totalRecognized} élément(s) prêt(s) à mettre à jour le tableau de bord.`}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
              Annuler
            </button>
            <button
              type="button"
              disabled={!payload || totalRecognized === 0}
              onClick={handleConfirmClick}
              className="px-4 py-2 rounded-lg bg-teal-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-teal-700 text-white text-xs font-semibold"
            >
              Valider et actualiser le tableau de bord
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface HistoryModalProps {
  open: boolean;
  history: HistoryVersion[];
  readOnly?: boolean;
  onClose: () => void;
  onRestore: (idx: number) => void;
  onResetInitial: () => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({
  open,
  history,
  readOnly = false,
  onClose,
  onRestore,
  onResetInitial,
}) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#091E3A] text-white">
          <h3 className="text-sm font-bold">
            {readOnly ? 'Historique des importations (consultation)' : 'Historique des importations & restauration de version'}
          </h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto space-y-3 text-xs">
          {readOnly && (
            <div className="p-3 rounded-lg border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200">
              Mode consultation : la restauration de versions antérieures et la réinitialisation sont réservées au Chargé S&amp;E.
            </div>
          )}
          {history.map((h, idx) => (
            <div key={`${h.versionId}-${idx}`} className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[#0B2545] dark:text-white">
                  {h.versionId} — {h.sourceName}
                </div>
                <div className="text-[11px] text-slate-500">
                  {new Date(h.timestamp).toLocaleString('fr-FR')} · {h.activitiesCount} activité(s)
                </div>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onRestore(idx)}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shrink-0"
                >
                  Restaurer
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-800/50">
          {!readOnly ? (
            <button
              type="button"
              onClick={onResetInitial}
              className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold"
            >
              Réinitialiser aux données initiales Excel
            </button>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {history.length} version(s) archivée(s)
            </span>
          )}
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-lg bg-[#0B2545] text-white text-xs font-semibold">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

interface ReportModalProps {
  open: boolean;
  metrics: ComputedMealMetrics;
  dataset: MealDataset;
  projectName: string;
  activeYear: number;
  referenceDate: string;
  onClose: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  open,
  metrics: m,
  dataset,
  projectName,
  activeYear,
  referenceDate,
  onClose,
}) => {
  if (!open) return null;
  const f = m.financial;

  const bodyHtml = `
    <div style="border-bottom:1px solid #E2E8F0;padding-bottom:12px;">
      <div style="font-size:16px;font-weight:700;color:#0B2545;">Rapport Périodique de Suivi-Évaluation — ${projectName} (${activeYear})</div>
      <div style="font-size:12px;color:#64748B;">Date d'édition : ${formatDateFr(referenceDate)} · Source active : ${dataset.meta.sourceName} (${dataset.meta.version})</div>
    </div>
    <p><strong>1. Situation opérationnelle :</strong> Sur les ${m.totalActs} activités du projet pour l'exercice ${activeYear}, le taux Traker est de ${m.execRateTracker}% et ${m.benefTouches} bénéficiaires touchés sont documentés sur ${m.benefPrevus} prévus.</p>
    <p><strong>2. Situation financière :</strong> Le budget prévisionnel s'élève à ${formatMoney(m.budgetPrevu)} avec ${formatMoney(m.budgetExecute)} exécutés (${m.budgetRate}%). ${f.incompleteEntries.length > 0 ? `${f.incompleteEntries.length} écritures du Journal (${formatMoney(f.incompleteAmount)}, soit ${f.incompleteSharePct} %) restent à compléter.` : 'Toutes les écritures comptables saisies sont complètes.'}</p>
    <p><strong>3. Contrôle qualité :</strong> ${m.audit.anomalies.length} anomalie(s) détectée(s) (${m.audit.criticalCount} critique(s), ${m.audit.majorCount} majeure(s), ${m.audit.minorCount} mineure(s)). Complétude documentaire : ${m.audit.completenessScore} %. Qualité &amp; cohérence : ${m.audit.qualityScore} %.</p>
  `;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#091E3A] text-white">
          <h3 className="text-sm font-bold">Rapport Périodique MEAL — {projectName} ({activeYear})</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto text-xs leading-relaxed space-y-4">
          <div className="border-b border-slate-200 dark:border-slate-700 pb-3">
            <div className="text-base font-bold text-[#0B2545] dark:text-white">
              Rapport Périodique de Suivi-Évaluation — {projectName} ({activeYear})
            </div>
            <div className="text-[11px] text-slate-500">
              Date d'édition : {formatDateFr(referenceDate)} · Source active : {dataset.meta.sourceName}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              <strong>Activités :</strong> {m.totalActs}
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              <strong>Traker :</strong> {m.execRateTracker}%
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono-num">
              <strong>Budget :</strong> {formatMoney(m.budgetPrevu)}
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              <strong>Qualité :</strong> {m.audit.qualityScore}%
            </div>
          </div>
          <p>
            <strong>1. Situation opérationnelle :</strong> Sur les {m.totalActs} activités du projet pour l'exercice {activeYear}, l'avancement Traker atteint {m.execRateTracker}% et {m.benefTouches} bénéficiaires touchés sont documentés (cible : {m.benefPrevus}).
          </p>
          <p>
            <strong>2. Situation financière :</strong> Le budget prévisionnel s'élève à {formatMoney(m.budgetPrevu)}, avec {formatMoney(m.budgetExecute)} exécutés ({m.budgetRate}%).{' '}
            {f.incompleteEntries.length > 0
              ? `${f.incompleteEntries.length} écritures (${formatMoney(f.incompleteAmount)}, soit ${f.incompleteSharePct} %) nécessitent un complément de traçabilité.`
              : 'Aucune écriture comptable incomplète.'}
          </p>
          <p>
            <strong>3. Contrôle qualité :</strong> {m.audit.anomalies.length} anomalie(s) détectée(s), dont {m.audit.criticalCount} critique(s). Score de complétude documentaire : {m.audit.completenessScore}%.
          </p>
        </div>
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-slate-800/50">
          <button
            type="button"
            onClick={() => downloadPeriodicReportHtml(bodyHtml)}
            className="px-4 py-2 rounded-lg bg-[#134074] text-white text-xs font-semibold"
          >
            Télécharger (.html)
          </button>
          <button type="button" onClick={() => window.print()} className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold">
            Imprimer / PDF
          </button>
        </div>
      </div>
    </div>
  );
};

interface NewActivityModalProps {
  open: boolean;
  projectCode: string;
  activeYear: number;
  referenceDate: string;
  nextCodeIndex: number;
  onClose: () => void;
  onSubmit: (act: Activity) => void;
}

export const NewActivityModal: React.FC<NewActivityModalProps> = ({
  open,
  projectCode,
  activeYear,
  referenceDate,
  nextCodeIndex,
  onClose,
  onSubmit,
}) => {
  const defaultId = `${projectCode}-${String(nextCodeIndex).padStart(3, '0')}`;
  const [id, setId] = useState(defaultId);
  const [owner, setOwner] = useState('Chargé de programme');
  const [title, setTitle] = useState('');
  const [zones, setZones] = useState('Guédiawaye, Dakar');
  const [budgetPrevu, setBudgetPrevu] = useState('0');
  const [benefPrevus, setBenefPrevus] = useState('0');
  const [preuve, setPreuve] = useState('');

  useEffect(() => {
    if (open) {
      setId(`${projectCode}-${String(nextCodeIndex).padStart(3, '0')}`);
      setTitle('');
      setPreuve('');
    }
  }, [open, projectCode, nextCodeIndex]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const zoneList = zones
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onSubmit({
      id: id.trim(),
      code: `A${nextCodeIndex}`,
      title: title.trim(),
      shortTitle: title.trim(),
      objective: title.trim(),
      targetDesc: 'Saisie manuelle',
      responsableAsafe: owner.trim(),
      responsableTracker: owner.trim(),
      statusAsafe: 'Planifiée',
      statusTracker: 'En cours',
      zones: zoneList.length ? zoneList : ['Dakar'],
      regionTracker: zoneList[0] || 'Dakar',
      echeanceAsafe: `${activeYear}-12-31`,
      dateDebut: referenceDate || REFERENCE_DATE,
      dateFin: '',
      budgetPrevu: Number(budgetPrevu) || 0,
      budgetEngage: null,
      budgetExecute: null,
      beneficiairesPrevus: Number(benefPrevus) || null,
      beneficiairesPrevusNote: 'Saisie directe',
      beneficiairesTouches: null,
      livrableTracker: title.trim(),
      preuve: preuve.trim() || 'À documenter',
      risques: '',
      prochaineAction: 'Compléter le suivi',
      stages: { draftTdr: 1, tdrValide: 0, soumissionCsva: 0, programmation: 0, validation: 0, execution: 0, rapport: 0 },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-xl w-full shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#091E3A] text-white">
          <h3 className="text-sm font-bold">Ajouter une nouvelle activité MEAL</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">ID (ex: VE-006)</label>
              <input required type="text" value={id} onChange={(e) => setId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Responsable</label>
              <input required type="text" value={owner} onChange={(e) => setOwner(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5" />
            </div>
          </div>
          <div>
            <label className="font-semibold block mb-1">Intitulé de l'activité</label>
            <input required type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Atelier de capitalisation..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold block mb-1">Zones (virgule)</label>
              <input required type="text" value={zones} onChange={(e) => setZones(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Budget prévu (FCFA)</label>
              <input required type="number" min="0" value={budgetPrevu} onChange={(e) => setBudgetPrevu(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Bénéficiaires prévus</label>
              <input required type="number" min="0" value={benefPrevus} onChange={(e) => setBenefPrevus(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5" />
            </div>
          </div>
          <div>
            <label className="font-semibold block mb-1">Preuve / Source attendue</label>
            <input type="text" value={preuve} onChange={(e) => setPreuve(e.target.value)} placeholder="Rapport d'activité, liste de présence..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5" />
          </div>
          <div className="pt-3 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">
              Annuler
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">
              Enregistrer l'activité
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const OfflineHelpModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-xl w-full shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#091E3A] text-white">
          <h3 className="text-sm font-bold">Informations techniques, stockage local &amp; traçabilité</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 text-xs space-y-3 text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>
            <strong>1. Multi-Projets &amp; Multi-Années :</strong> Chaque projet et chaque exercice annuel dispose de son propre jeu de données, de son journal des dépenses, de sa date de référence et de son historique de versions conservés localement dans <code>localStorage</code>.
          </p>
          <p>
            <strong>2. Modes d'audit (Module 7) :</strong> Le mode <em>Audit Bailleur Renforcé</em> élève automatiquement les écritures incomplètes du Journal et les pièces non signées au registre d'anomalies, tandis que le mode <em>Standard</em> reproduit le contrôle strict Activités/GAR.
          </p>
          <p>
            <strong>3. Intégrité :</strong> Aucune correction silencieuse n'est appliquée ; toute modification reste traçable dans l'historique des versions.
          </p>
        </div>
      </div>
    </div>
  );
};

interface NewProjectModalProps {
  open: boolean;
  existingProjects: MealProject[];
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    code: string;
    organization: string;
    country: string;
    year: number;
    description: string;
    templateMode: 'empty' | 'clone_active';
  }) => void;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({ open, existingProjects, onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [code, setCode] = useState('SL');
  const [organization, setOrganization] = useState('ASAFE');
  const [country, setCountry] = useState('Sénégal');
  const [year, setYear] = useState('2027');
  const [description, setDescription] = useState('');
  const [templateMode, setTemplateMode] = useState<'empty' | 'clone_active'>('empty');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setName('');
      setCode('PRJ');
      setOrganization('ASAFE');
      setCountry('Sénégal');
      setYear('2027');
      setDescription('');
      setTemplateMode('empty');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const yr = Number(year);
    if (!trimmedName) {
      setError('Veuillez saisir un nom de projet.');
      return;
    }
    if (existingProjects.some((p) => p.name.toLowerCase() === trimmedName.toLowerCase())) {
      setError('Un projet portant ce nom existe déjà.');
      return;
    }
    if (!Number.isInteger(yr) || yr < 2000 || yr > 2100) {
      setError('Veuillez saisir une année valide (2000–2100).');
      return;
    }
    onSubmit({
      name: trimmedName,
      code: (code.trim() || 'PRJ').toUpperCase(),
      organization: organization.trim() || 'ASAFE',
      country: country.trim() || 'Sénégal',
      year: yr,
      description: description.trim(),
      templateMode,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-xl w-full shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#091E3A] text-white">
          <div className="flex items-center gap-2.5">
            <FolderPlus className="w-5 h-5 text-teal-400" />
            <h3 className="text-sm font-bold">Ajouter un nouveau projet MEAL</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10" aria-label="Fermer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-3.5 text-xs">
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="font-semibold block mb-1">Nom du projet</label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex : Supreme Lifelines (Amref / ASAFE)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Code préfixe</label>
              <input
                required
                type="text"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="SL"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold block mb-1">Organisation / Bailleur</label>
              <input
                required
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Pays / Zone</label>
              <input
                required
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Année initiale</label>
              <input
                required
                type="number"
                min={2000}
                max={2100}
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold block mb-1">Description / Objectif global (optionnel)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Résumé du périmètre ou partenariat..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
            />
          </div>

          <div className="pt-1">
            <div className="font-semibold mb-1.5 text-slate-700 dark:text-slate-200">Initialisation des données :</div>
            <div className="space-y-2">
              <label
                className={`flex items-start gap-2 cursor-pointer p-2.5 rounded-lg border transition-colors ${
                  templateMode === 'empty'
                    ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <input
                  type="radio"
                  checked={templateMode === 'empty'}
                  onChange={() => setTemplateMode('empty')}
                  className="mt-0.5"
                />
                <span>
                  <strong>Espace vierge</strong> — Prêt pour importer un nouveau classeur Excel/CSV ou saisir de nouvelles activités.
                </span>
              </label>
              <label
                className={`flex items-start gap-2 cursor-pointer p-2.5 rounded-lg border transition-colors ${
                  templateMode === 'clone_active'
                    ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <input
                  type="radio"
                  checked={templateMode === 'clone_active'}
                  onChange={() => setTemplateMode('clone_active')}
                  className="mt-0.5"
                />
                <span>
                  <strong>Reprendre la trame du projet actif</strong> — Copie la structure des activités et indicateurs (statuts, réalisations et journal remis à zéro).
                </span>
              </label>
            </div>
          </div>

          <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">
              Annuler
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">
              Créer le projet
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface NewYearModalProps {
  open: boolean;
  projects: MealProject[];
  activeProjectId: string;
  onClose: () => void;
  onSubmit: (payload: {
    projectId: string;
    year: number;
    referenceDate: string;
    initMode: 'rollover_reset' | 'empty' | 'clone_full';
    sourceYear?: number;
  }) => void;
}

export const NewYearModal: React.FC<NewYearModalProps> = ({ open, projects, activeProjectId, onClose, onSubmit }) => {
  const [targetProjectId, setTargetProjectId] = useState(activeProjectId);
  const targetProject = projects.find((p) => p.id === targetProjectId) || projects[0];
  const maxExistingYear = targetProject ? Math.max(...targetProject.availableYears) : 2026;

  const [year, setYear] = useState(String(maxExistingYear + 1));
  const [sourceYear, setSourceYear] = useState<number>(maxExistingYear);
  const [referenceDate, setReferenceDate] = useState(`${maxExistingYear + 1}-12-31`);
  const [initMode, setInitMode] = useState<'rollover_reset' | 'empty' | 'clone_full'>('rollover_reset');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTargetProjectId(activeProjectId);
      const proj = projects.find((p) => p.id === activeProjectId) || projects[0];
      const maxY = proj ? Math.max(...proj.availableYears) : 2026;
      setYear(String(maxY + 1));
      setSourceYear(maxY);
      setReferenceDate(`${maxY + 1}-12-31`);
      setInitMode('rollover_reset');
      setError('');
    }
  }, [open, activeProjectId, projects]);

  if (!open || !targetProject) return null;

  const handleProjectChange = (newProjId: string) => {
    setTargetProjectId(newProjId);
    const proj = projects.find((p) => p.id === newProjId);
    if (proj) {
      const maxY = Math.max(...proj.availableYears);
      setYear(String(maxY + 1));
      setSourceYear(maxY);
      setReferenceDate(`${maxY + 1}-12-31`);
      setError('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const yr = Number(year);
    if (!Number.isInteger(yr) || yr < 2000 || yr > 2100) {
      setError('Veuillez saisir une année valide (2000–2100).');
      return;
    }
    if (targetProject.availableYears.includes(yr)) {
      setError(`L'exercice ${yr} existe déjà pour le projet ${targetProject.name}.`);
      return;
    }
    onSubmit({
      projectId: targetProject.id,
      year: yr,
      referenceDate: referenceDate || `${yr}-12-31`,
      initMode,
      sourceYear,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-xl w-full shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#091E3A] text-white">
          <div className="flex items-center gap-2.5">
            <CalendarPlus className="w-5 h-5 text-teal-400" />
            <h3 className="text-sm font-bold">Ajouter un nouvel exercice annuel</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10" aria-label="Fermer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-3.5 text-xs">
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Projet concerné</label>
              <select
                value={targetProjectId}
                onChange={(e) => handleProjectChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.organization})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Années déjà créées</label>
              <div className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono-num">
                {targetProject.availableYears.join(', ')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Nouvelle année</label>
              <input
                required
                type="number"
                min={2000}
                max={2100}
                value={year}
                onChange={(e) => {
                  setYear(e.target.value);
                  if (/^\d{4}$/.test(e.target.value)) {
                    setReferenceDate(`${e.target.value}-12-31`);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Date de référence de clôture</label>
              <input
                required
                type="date"
                value={referenceDate}
                onChange={(e) => setReferenceDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
          </div>

          {initMode !== 'empty' && (
            <div>
              <label className="font-semibold block mb-1">Année source à reconduire</label>
              <select
                value={sourceYear}
                onChange={(e) => setSourceYear(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              >
                {targetProject.availableYears.map((y) => (
                  <option key={y} value={y}>
                    Exercice {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <div className="font-semibold mb-1.5 text-slate-700 dark:text-slate-200">Méthode d'initialisation de l'exercice :</div>
            <div className="space-y-2">
              <label
                className={`flex items-start gap-2 cursor-pointer p-2.5 rounded-lg border transition-colors ${
                  initMode === 'rollover_reset'
                    ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <input
                  type="radio"
                  checked={initMode === 'rollover_reset'}
                  onChange={() => setInitMode('rollover_reset')}
                  className="mt-0.5"
                />
                <span>
                  <strong>Reconduire la trame (activités &amp; indicateurs)</strong> — Conserve les cibles et fiches d'activités, mais remet à zéro les avancements, réalisations et le Journal des dépenses pour la nouvelle année.
                </span>
              </label>
              <label
                className={`flex items-start gap-2 cursor-pointer p-2.5 rounded-lg border transition-colors ${
                  initMode === 'empty'
                    ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <input
                  type="radio"
                  checked={initMode === 'empty'}
                  onChange={() => setInitMode('empty')}
                  className="mt-0.5"
                />
                <span>
                  <strong>Exercice vierge</strong> — Démarre sans activité (prêt pour importer un nouveau classeur Excel/CSV).
                </span>
              </label>
              <label
                className={`flex items-start gap-2 cursor-pointer p-2.5 rounded-lg border transition-colors ${
                  initMode === 'clone_full'
                    ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <input
                  type="radio"
                  checked={initMode === 'clone_full'}
                  onChange={() => setInitMode('clone_full')}
                  className="mt-0.5"
                />
                <span>
                  <strong>Cloner intégralement l'année source</strong> — Copie toutes les données (y compris journal et jalons) pour archivage ou ajustement.
                </span>
              </label>
            </div>
          </div>

          <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">
              Annuler
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">
              Ajouter l'année {year}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface EditActivityModalProps {
  open: boolean;
  activity: Activity | null;
  onClose: () => void;
  onSave: (updated: Activity) => void;
}

export const EditActivityModal: React.FC<EditActivityModalProps> = ({ open, activity, onClose, onSave }) => {
  const [form, setForm] = useState<Activity | null>(activity);

  useEffect(() => {
    if (open && activity) {
      setForm(JSON.parse(JSON.stringify(activity)) as Activity);
    }
  }, [open, activity]);

  if (!open || !form) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...form,
      shortTitle: form.shortTitle.trim() || form.title.trim(),
    });
    onClose();
  };

  const stageList: Array<[keyof Activity['stages'], string]> = [
    ['draftTdr', 'Draft TdR'],
    ['tdrValide', 'TdR validé'],
    ['soumissionCsva', 'Soumission CSVA'],
    ['programmation', 'Programmation'],
    ['validation', 'Validation'],
    ['execution', 'Exécution'],
    ['rapport', 'Rapport'],
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#091E3A] text-white">
          <h3 className="text-sm font-bold">Modifier l'activité — {form.id}</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10" aria-label="Fermer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="font-semibold block mb-1">Code</label>
              <input
                required
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Statut ASAFE</label>
              <select
                value={form.statusAsafe}
                onChange={(e) => setForm({ ...form, statusAsafe: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              >
                <option value="Planifiée">Planifiée</option>
                <option value="En conception / préparation">En conception / préparation</option>
                <option value="En cours">En cours</option>
                <option value="Partiellement réalisée">Partiellement réalisée</option>
                <option value="Terminé">Terminé</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Statut Traker</label>
              <select
                value={form.statusTracker}
                onChange={(e) => setForm({ ...form, statusTracker: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              >
                <option value="Planifiée">Planifiée</option>
                <option value="En cours">En cours</option>
                <option value="✅ Terminé">✅ Terminé</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Responsable</label>
              <input
                type="text"
                value={form.responsableAsafe}
                onChange={(e) => setForm({ ...form, responsableAsafe: e.target.value, responsableTracker: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold block mb-1">Intitulé complet de l'activité</label>
            <input
              required
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value, shortTitle: e.target.value.slice(0, 90) })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Objectif spécifique</label>
              <input
                type="text"
                value={form.objective}
                onChange={(e) => setForm({ ...form, objective: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Zones / Communes (séparées par virgule)</label>
              <input
                type="text"
                value={form.zones.join(', ')}
                onChange={(e) =>
                  setForm({
                    ...form,
                    zones: e.target.value
                      .split(',')
                      .map((z) => z.trim())
                      .filter(Boolean),
                  })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold block mb-1">Échéance ASAFE (AAAA-MM-JJ)</label>
              <input
                type="text"
                value={form.echeanceAsafe}
                onChange={(e) => setForm({ ...form, echeanceAsafe: e.target.value })}
                placeholder="2027-06-30"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Date début (Tracker)</label>
              <input
                type="date"
                value={/^\d{4}-\d{2}-\d{2}$/.test(form.dateDebut) ? form.dateDebut : ''}
                onChange={(e) => setForm({ ...form, dateDebut: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Date fin (Tracker)</label>
              <input
                type="date"
                value={/^\d{4}-\d{2}-\d{2}$/.test(form.dateFin) ? form.dateFin : ''}
                onChange={(e) => setForm({ ...form, dateFin: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="font-semibold block mb-1">Budget prévu (FCFA)</label>
              <input
                type="number"
                min={0}
                value={form.budgetPrevu ?? ''}
                onChange={(e) => setForm({ ...form, budgetPrevu: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Budget exécuté (FCFA)</label>
              <input
                type="number"
                min={0}
                value={form.budgetExecute ?? ''}
                onChange={(e) => setForm({ ...form, budgetExecute: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Bénéficiaires prévus</label>
              <input
                type="number"
                min={0}
                value={form.beneficiairesPrevus ?? ''}
                onChange={(e) => setForm({ ...form, beneficiairesPrevus: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Bénéficiaires touchés</label>
              <input
                type="number"
                min={0}
                value={form.beneficiairesTouches ?? ''}
                onChange={(e) => setForm({ ...form, beneficiairesTouches: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Cibles &amp; note quantitative</label>
              <input
                type="text"
                value={form.targetDesc}
                onChange={(e) => setForm({ ...form, targetDesc: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Livrable attendu</label>
              <input
                type="text"
                value={form.livrableTracker}
                onChange={(e) => setForm({ ...form, livrableTracker: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Preuves / Sources de vérification</label>
              <input
                type="text"
                value={form.preuve}
                onChange={(e) => setForm({ ...form, preuve: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Risques / Observations</label>
              <input
                type="text"
                value={form.risques}
                onChange={(e) => setForm({ ...form, risques: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold block mb-1.5">Jalons administratifs Traker (7 étapes)</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {stageList.map(([key, label]) => (
                <label
                  key={key}
                  className={`flex flex-col items-center gap-1 p-2 rounded-lg border cursor-pointer text-center transition-colors ${
                    form.stages[key] >= 1
                      ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/30'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={form.stages[key] >= 1}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        stages: { ...form.stages, [key]: e.target.checked ? 1 : 0 },
                      })
                    }
                  />
                  <span className="text-[11px] font-medium">{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">
              Annuler
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">
              Enregistrer les modifications
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};


