import { OFFICIAL_GEO_COMMUNES, REFERENCE_DATE } from '../data/initialWorkbookData';
import {
  Activity,
  AuditAnomaly,
  AuditChecklistItem,
  AuditPolicyMode,
  AuditResult,
  GeoCommune,
  GlobalFilters,
  Indicator,
  JournalEntry,
  MealDataset,
  Milestone,
} from '../types/meal';

export function computeStageAvg(act: Activity): number {
  const s = act.stages;
  const vals = [
    s.draftTdr,
    s.tdrValide,
    s.soumissionCsva,
    s.programmation,
    s.validation,
    s.execution,
    s.rapport,
  ].map((v) => Number(v) || 0);
  return vals.reduce((a, b) => a + b, 0) / 7;
}

export function formatMoney(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return 'Non renseigné';
  return new Intl.NumberFormat('fr-FR').format(Math.round(n)) + ' FCFA';
}

export function formatDateFr(str: string | null | undefined): string {
  if (!str) return 'Non renseigné';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-');
    return `${d}/${m}/${y}`;
  }
  return str;
}

export function getFilteredCommunes(filters: GlobalFilters, dataset?: MealDataset): GeoCommune[] {
  const source = dataset?.customCommunes !== undefined ? dataset.customCommunes : OFFICIAL_GEO_COMMUNES;
  return source.filter((c) => {
    if (filters.region !== 'ALL' && c.region !== filters.region) return false;
    if (filters.dept !== 'ALL' && c.dept !== filters.dept) return false;
    if (filters.zone !== 'ALL' && c.name !== filters.zone) return false;
    if (filters.activityId !== 'ALL' && !c.activities.includes(filters.activityId)) return false;
    return true;
  });
}

export function getFilteredActivities(dataset: MealDataset, filters: GlobalFilters): Activity[] {
  const allowedCommunes = new Set(getFilteredCommunes(filters, dataset).map((c) => c.name));
  const geoActive = filters.region !== 'ALL' || filters.dept !== 'ALL' || filters.zone !== 'ALL';

  return dataset.activities.filter((a) => {
    if (filters.activityId !== 'ALL' && a.id !== filters.activityId) return false;
    if (geoActive) {
      const matchCommune = a.zones.some((z) => allowedCommunes.has(z));
      const matchCorrected = Boolean(a.communeAssignee && allowedCommunes.has(a.communeAssignee));
      if (!matchCommune && !matchCorrected) return false;
    }
    if (filters.period !== 'ALL') {
      const d = (a.dateFin || a.dateDebut || '') + ' ' + a.echeanceAsafe;
      if (filters.period === 'T2' && !/\d{4}-0[456]|Avr|Mai|Juin/i.test(d)) return false;
      if (filters.period === 'T3' && !/\d{4}-0[789]|Juil|Ao[uû]t|Sept/i.test(d)) return false;
      if (filters.period === 'T4' && !/\d{4}-1[012]|Oct|Nov|D[eé]c/i.test(d)) return false;
    }
    return true;
  });
}

export function getFilteredIndicators(dataset: MealDataset, acts: Activity[]): Indicator[] {
  const actIds = new Set(acts.map((a) => a.id));
  return dataset.indicators.filter((ind) => actIds.has(ind.activityId));
}

export function getFilteredMilestones(dataset: MealDataset, acts: Activity[], filters: GlobalFilters): Milestone[] {
  const codes = new Set(acts.map((a) => a.code));
  return dataset.milestones.filter((m) => {
    const matchCode = codes.has(m.activityCode) || (m.activityCode === 'CLÔTURE' && filters.activityId === 'ALL');
    const matchZone = filters.zone === 'ALL' || m.zone === filters.zone;
    return matchCode && matchZone;
  });
}

export function runQualityAudit(
  acts: Activity[],
  indicators: Indicator[],
  milestones: Milestone[],
  journalEntries: JournalEntry[],
  auditChecklist: AuditChecklistItem[],
  policyMode: AuditPolicyMode = 'reinforced',
  referenceDate: string = REFERENCE_DATE
): AuditResult {
  const anomalies: AuditAnomaly[] = [];
  let totalRequiredFields = 0;
  let filledValidFields = 0;

  acts.forEach((a) => {
    const checks: Array<{ key: string; label: string; val: string | number | null | undefined }> = [
      { key: 'objective', label: 'Objectif spécifique', val: a.objective },
      { key: 'responsable', label: 'Responsable', val: a.responsableAsafe },
      { key: 'targetDesc', label: 'Cible', val: a.targetDesc },
      { key: 'dateDebut', label: 'Date début', val: a.dateDebut },
      { key: 'dateFin', label: 'Date fin', val: a.dateFin },
      { key: 'livrableTracker', label: 'Résultat attendu / livrable', val: a.livrableTracker },
      { key: 'preuve', label: 'Preuve documentaire', val: a.preuve },
      { key: 'budgetPrevu', label: 'Budget prévu', val: a.budgetPrevu },
      { key: 'risques', label: 'Observations / Risques', val: a.risques },
    ];

    checks.forEach((c) => {
      totalRequiredFields++;
      const str = c.val === null || c.val === undefined ? '' : String(c.val).trim();
      const invalidPlaceholder = c.key !== 'risques' && /à préciser|à renseigner|à assigner/i.test(str);
      if (str && !invalidPlaceholder) {
        filledValidFields++;
      } else {
        anomalies.push({
          id: `ANM-FLD-${a.id}-${c.key}`,
          category: invalidPlaceholder ? 'Livrable non documenté' : 'Donnée manquante',
          severity: invalidPlaceholder ? 'Majeure' : 'Mineure',
          target: a.id,
          source: 'Tracker SE ONG / ASAFE',
          detail: `${c.label} absent ou non précisé (${str || 'vide'}).`,
          actionHint: `Compléter le champ « ${c.label} » pour ${a.id}.`,
        });
      }
    });

    const trakerDone = computeStageAvg(a) >= 1;
    const asafePending = /planifiée|conception|préparation|partiellement|en cours/i.test(a.statusAsafe || '');
    if (trakerDone && asafePending) {
      anomalies.push({
        id: `ANM-COH-${a.id}`,
        category: 'Progression incohérente',
        severity: 'Critique',
        target: a.id,
        source: 'ASAFE vs Traker',
        detail: `Écart inter-sources : statut réel documenté « ${a.statusAsafe} » face à « ${a.statusTracker} (100%) » dans Traker / Tracker SE ONG.`,
        actionHint: 'Aligner le statut ASAFE après vérification des pièces justificatives.',
      });
    }

    if (a.dateDebut && !/^\d{4}-\d{2}-\d{2}$/.test(a.dateDebut)) {
      anomalies.push({
        id: `ANM-DAT-${a.id}`,
        category: 'Incohérence de date',
        severity: 'Majeure',
        target: a.id,
        source: 'Tracker SE ONG',
        detail: `Date début saisie en texte libre (« ${a.dateDebut} ») au lieu d'une date normalisée YYYY-MM-DD.`,
        actionHint: 'Normaliser la date au format AAAA-MM-JJ.',
      });
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(a.echeanceAsafe) && a.echeanceAsafe < referenceDate && asafePending) {
      anomalies.push({
        id: `ANM-ECH-${a.id}`,
        category: 'Échéance dépassée (ASAFE)',
        severity: 'Majeure',
        target: a.id,
        source: 'ASAFE (col. G)',
        detail: `Échéance ASAFE (${formatDateFr(a.echeanceAsafe)}) dépassée au ${formatDateFr(referenceDate)} avec statut ASAFE « ${a.statusAsafe} ».`,
        actionHint: 'Mettre à jour le statut ou documenter le report.',
      });
    }

    if (a.budgetPrevu !== null && (a.budgetExecute === null || a.budgetExecute === undefined)) {
      anomalies.push({
        id: `ANM-FIN-${a.id}`,
        category: 'Donnée financière manquante',
        severity: 'Majeure',
        target: a.id,
        source: 'ASAFE (Budget)',
        detail: `Budget prévu (${formatMoney(a.budgetPrevu)}) renseigné, mais dépenses engagées et exécutées absentes.`,
        actionHint: 'Rapprocher avec le Journal des dépenses SUA.',
      });
    }
  });

  indicators.forEach((ind) => {
    if ((ind.target === null || ind.target === undefined) && !['IND-13', 'IND-14', 'IND-18', 'IND-19', 'IND-24'].includes(ind.id)) {
      anomalies.push({
        id: `ANM-IND-${ind.id}`,
        category: 'Indicateur sans cible',
        severity: 'Majeure',
        target: ind.activityId,
        source: ind.source,
        detail: `L'indicateur « ${ind.label} » ne comporte pas de cible chiffrée.`,
        actionHint: 'Définir une cible quantitative dans le cadre GAR.',
      });
    }
  });

  milestones.forEach((m) => {
    if (m.mismatchMonth) {
      anomalies.push({
        id: `ANM-MIL-${m.id}`,
        category: 'Incohérence de date',
        severity: 'Mineure',
        target: m.activityCode,
        source: 'Programmation',
        detail: `Jalon « ${m.deliverable} » classé sous le mois « ${m.monthGroup} » avec une date proposée en « ${m.dateText} ».`,
      });
    }
  });

  const dupMilestones = milestones.filter((ms) => (ms.deliverable || '').includes('[Libellé dupliqué]'));
  if (dupMilestones.length > 0) {
    anomalies.push({
      id: 'ANM-DUP-MIL',
      category: 'Doublon potentiel',
      severity: 'Mineure',
      target: 'VE-004 (Programmation)',
      source: 'Programmation (L20–L21)',
      detail: 'Les jalons NOV. et DÉC. reprennent un libellé déjà présent en JUIN.',
    });
  }

  const seenIds = new Set<string>();
  acts.forEach((a) => {
    if (seenIds.has(a.id)) {
      anomalies.push({
        id: `ANM-DUP-${a.id}`,
        category: 'Doublon potentiel',
        severity: 'Critique',
        target: a.id,
        source: 'Jeu actif',
        detail: `Identifiant dupliqué détecté : ${a.id}.`,
      });
    }
    seenIds.add(a.id);
  });

  // =========================================================================
  // EXTENSION AUDIT BAILLEUR RENFORCÉ (Module 6 Journal + Checklist p.13 + DQA)
  // =========================================================================
  if (policyMode === 'reinforced') {
    const noDateAndBenef = journalEntries.filter((e) => !e.date.trim() && !e.beneficiaire.trim());
    if (noDateAndBenef.length > 0) {
      const amount = noDateAndBenef.reduce((s, e) => s + e.montant, 0);
      anomalies.push({
        id: 'ANM-JRN-52-BOTH',
        category: 'Traçabilité financière (Journal)',
        severity: 'Critique',
        target: 'VE-004 · Rubrique 5.2',
        source: 'Module 6 (Journal SUA)',
        financialExposure: amount,
        detail: `${noDateAndBenef.length} écriture(s) en espèces sans date ni bénéficiaire (${formatMoney(amount)}) — impossible de retracer le destinataire final.`,
        actionHint: 'Reconstituer les dates et bénéficiaires depuis les décharges signées.',
      });
    }

    const noDateOnly = journalEntries.filter((e) => !e.date.trim() && Boolean(e.beneficiaire.trim()));
    if (noDateOnly.length > 0) {
      const amount = noDateOnly.reduce((s, e) => s + e.montant, 0);
      anomalies.push({
        id: 'ANM-JRN-STAFF-DATE',
        category: 'Pièce financière incomplète',
        severity: 'Critique',
        target: 'Staff · S.1 & S.2 (3e tranche)',
        source: 'Module 6 (Journal SUA)',
        financialExposure: amount,
        detail: `${noDateOnly.length} écriture(s) de prestataires sans date de paiement ni n° de chèque (${formatMoney(amount)}).`,
        actionHint: 'Ajouter la date de paiement, le n° de chèque et joindre les quittances.',
      });
    }

    const noBenefOnly = journalEntries.filter((e) => Boolean(e.date.trim()) && !e.beneficiaire.trim());
    if (noBenefOnly.length > 0) {
      const amount = noBenefOnly.reduce((s, e) => s + e.montant, 0);
      const rubriques = Array.from(new Set(noBenefOnly.map((e) => e.rubrique))).join(', ');
      anomalies.push({
        id: 'ANM-JRN-BENEF',
        category: 'Bénéficiaire manquant (Journal)',
        severity: 'Majeure',
        target: `Rubriques ${rubriques}`,
        source: 'Module 6 (Journal SUA)',
        financialExposure: amount,
        detail: `${noBenefOnly.length} écriture(s) datées mais sans nom de bénéficiaire / prestataire (${formatMoney(amount)}).`,
        actionHint: 'Identifier le fournisseur ou joindre la liste de décharge nominative.',
      });
    }

    auditChecklist
      .filter((chk) => !chk.signed)
      .forEach((chk) => {
        anomalies.push({
          id: `ANM-SIG-${chk.id}`,
          category: 'Pièce justificative non signée',
          severity: 'Majeure',
          target: chk.activityId,
          source: 'Checklist d’audit',
          detail: `${chk.document} — statut actuel « ${chk.status} ». Validation formelle requise avant audit externe.`,
          actionHint: 'Faire signer la page de validation et archiver la version signée.',
        });
      });

    acts.forEach((a) => {
      if (a.echeanceAsafe && !/^\d{4}-\d{2}-\d{2}$/.test(a.echeanceAsafe)) {
        anomalies.push({
          id: `ANM-TXT-ECH-${a.id}`,
          category: 'Échéance non normalisée',
          severity: 'Mineure',
          target: a.id,
          source: 'ASAFE (col. G)',
          detail: `Échéance saisie en texte libre (« ${a.echeanceAsafe} ») — échappe au contrôle automatique de retard ISO.`,
          actionHint: 'Convertir en date de clôture ISO (AAAA-MM-JJ).',
        });
      }
      if (a.id === 'VE-004' && a.beneficiairesPrevus === 500) {
        anomalies.push({
          id: 'ANM-PERF-VE004',
          category: 'Écart de cible quantitatif',
          severity: 'Mineure',
          target: 'VE-004 (IND-16)',
          source: 'Sensibilisation scolaire',
          detail: 'Cible 500 filles vs 413 filles touchées (−87 filles ; +73 garçons en écoles mixtes = 486 total).',
          actionHint: 'Planifier 3–4 séances complémentaires ciblées filles (feuille de route 2027).',
        });
      }
    });
  }

  const completenessScore = totalRequiredFields > 0 ? Math.round((filledValidFields / totalRequiredFields) * 100) : 100;
  let totalPenalty = 0;
  let criticalCount = 0;
  let majorCount = 0;
  let minorCount = 0;

  anomalies.forEach((an) => {
    if (an.severity === 'Critique') {
      totalPenalty += 12;
      criticalCount++;
    } else if (an.severity === 'Majeure') {
      totalPenalty += 4;
      majorCount++;
    } else {
      totalPenalty += 2;
      minorCount++;
    }
  });

  const qualityScore = Math.max(0, Math.min(100, Math.round(100 - Math.min(85, totalPenalty * 0.65))));

  return {
    anomalies,
    completenessScore,
    qualityScore,
    totalPenalty,
    criticalCount,
    majorCount,
    minorCount,
    totalRequiredFields,
    filledValidFields,
  };
}

export interface FinancialReconciliationGroup {
  group: string;
  rubriques: string;
  count: number;
  journalAmount: number;
  declaredBudget: number;
  variance: number;
}

export interface FinancialAuditSummary {
  totalBudgetDeclared: number;
  totalActivitiesBudget: number;
  totalStaffBudget: number;
  totalJournalAmount: number;
  totalEntriesCount: number;
  globalVariance: number;
  groups: FinancialReconciliationGroup[];
  paymentModes: Array<{ mode: string; count: number; amount: number; share: number }>;
  incompleteEntries: JournalEntry[];
  incompleteAmount: number;
  incompleteSharePct: number;
  noDateAndBenef: { count: number; amount: number; rubriques: string };
  noDateOnly: { count: number; amount: number; rubriques: string };
  noBenefOnly: { count: number; amount: number; rubriques: string };
}

export function computeFinancialAudit(dataset: MealDataset): FinancialAuditSummary {
  const entries = dataset.journalEntries || [];
  const totalJournalAmount = entries.reduce((s, e) => s + (Number(e.montant) || 0), 0);
  const totalActivitiesBudget = dataset.activities.reduce((s, a) => s + (Number(a.budgetExecute ?? a.budgetPrevu) || 0), 0);
  const totalStaffBudget = dataset.staffCost?.budgetExecute || 0;
  const totalBudgetDeclared = totalActivitiesBudget + totalStaffBudget;

  const sumByPrefix = (prefixes: string[]) =>
    entries.filter((e) => prefixes.some((p) => e.rubrique === p || e.rubrique.startsWith(p + '.')));
  const countAndSum = (list: JournalEntry[]) => ({
    count: list.length,
    amount: list.reduce((s, e) => s + (Number(e.montant) || 0), 0),
  });

  const g1 = countAndSum(entries.filter((e) => /^1\./.test(e.rubrique)));
  const g2 = countAndSum(entries.filter((e) => /^2\./.test(e.rubrique)));
  const g3 = countAndSum(entries.filter((e) => /^3\./.test(e.rubrique)));
  const g5 = countAndSum(entries.filter((e) => /^5\./.test(e.rubrique)));
  const g4 = countAndSum(entries.filter((e) => /^4\./.test(e.rubrique)));
  const gs = countAndSum(sumByPrefix(['S.1', 'S.2', 'S.3']));

  const getActBudget = (id: string) => {
    const act = dataset.activities.find((a) => a.id === id);
    return Number(act?.budgetExecute ?? act?.budgetPrevu ?? 0);
  };

  const isVoixEssentielles = dataset.activities.some((a) => /^VE-00[1-5]$/.test(a.id));
  const groups: FinancialReconciliationGroup[] = isVoixEssentielles
    ? [
        { group: 'VE-001 (Atelier Pété / Galoya)', rubriques: '1.1 → 1.5', count: g1.count, journalAmount: g1.amount, declaredBudget: getActBudget('VE-001'), variance: g1.amount - getActBudget('VE-001') },
        { group: 'VE-002 (Atelier Guédiawaye)', rubriques: '2.1 → 2.5', count: g2.count, journalAmount: g2.amount, declaredBudget: getActBudget('VE-002'), variance: g2.amount - getActBudget('VE-002') },
        { group: 'VE-003 (Forum JIF)', rubriques: '3.1 → 3.12', count: g3.count, journalAmount: g3.amount, declaredBudget: getActBudget('VE-003'), variance: g3.amount - getActBudget('VE-003') },
        { group: 'VE-004 (Sessions scolaires)', rubriques: '5.1 + 5.2', count: g5.count, journalAmount: g5.amount, declaredBudget: getActBudget('VE-004'), variance: g5.amount - getActBudget('VE-004') },
        { group: 'VE-005 (Réseau RVES)', rubriques: '4.1', count: g4.count, journalAmount: g4.amount, declaredBudget: getActBudget('VE-005'), variance: g4.amount - getActBudget('VE-005') },
        { group: 'Staff / Prestataires', rubriques: 'S.1 + S.2 + S.3', count: gs.count, journalAmount: gs.amount, declaredBudget: totalStaffBudget, variance: gs.amount - totalStaffBudget },
      ]
    : (() => {
        const dynGroups: FinancialReconciliationGroup[] = dataset.activities.map((act, idx) => {
          const prefixNum = String(idx + 1);
          const matched = entries.filter(
            (e) =>
              e.rubrique.startsWith(prefixNum + '.') ||
              e.rubrique.toUpperCase().startsWith(act.code.toUpperCase()) ||
              e.rubrique.toUpperCase().startsWith(act.id.toUpperCase())
          );
          const stats = countAndSum(matched);
          const declared = Number(act.budgetExecute ?? act.budgetPrevu ?? 0);
          return {
            group: `${act.id} (${act.shortTitle.slice(0, 26)})`,
            rubriques: `${prefixNum}.x / ${act.code}`,
            count: stats.count,
            journalAmount: stats.amount,
            declaredBudget: declared,
            variance: stats.amount - declared,
          };
        });
        if (gs.count > 0 || totalStaffBudget > 0) {
          dynGroups.push({
            group: 'Staff / Prestataires',
            rubriques: 'S.x',
            count: gs.count,
            journalAmount: gs.amount,
            declaredBudget: totalStaffBudget,
            variance: gs.amount - totalStaffBudget,
          });
        }
        return dynGroups;
      })();

  const modeMap = new Map<string, { count: number; amount: number }>();
  entries.forEach((e) => {
    const mode = e.mode || 'Autre';
    const cur = modeMap.get(mode) || { count: 0, amount: 0 };
    cur.count += 1;
    cur.amount += Number(e.montant) || 0;
    modeMap.set(mode, cur);
  });
  const paymentModes = Array.from(modeMap.entries())
    .map(([mode, stats]) => ({
      mode,
      count: stats.count,
      amount: stats.amount,
      share: totalJournalAmount > 0 ? Number(((stats.amount / totalJournalAmount) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const noDateAndBenefList = entries.filter((e) => !e.date.trim() && !e.beneficiaire.trim());
  const noDateOnlyList = entries.filter((e) => !e.date.trim() && Boolean(e.beneficiaire.trim()));
  const noBenefOnlyList = entries.filter((e) => Boolean(e.date.trim()) && !e.beneficiaire.trim());
  const incompleteEntries = entries.filter((e) => !e.date.trim() || !e.beneficiaire.trim());
  const incompleteAmount = incompleteEntries.reduce((s, e) => s + (Number(e.montant) || 0), 0);

  return {
    totalBudgetDeclared,
    totalActivitiesBudget,
    totalStaffBudget,
    totalJournalAmount,
    totalEntriesCount: entries.length,
    globalVariance: totalJournalAmount - totalBudgetDeclared,
    groups,
    paymentModes,
    incompleteEntries,
    incompleteAmount,
    incompleteSharePct: totalBudgetDeclared > 0 ? Number(((incompleteAmount / totalBudgetDeclared) * 100).toFixed(1)) : 0,
    noDateAndBenef: {
      count: noDateAndBenefList.length,
      amount: noDateAndBenefList.reduce((s, e) => s + e.montant, 0),
      rubriques: Array.from(new Set(noDateAndBenefList.map((e) => e.rubrique))).join(', ') || '—',
    },
    noDateOnly: {
      count: noDateOnlyList.length,
      amount: noDateOnlyList.reduce((s, e) => s + e.montant, 0),
      rubriques: Array.from(new Set(noDateOnlyList.map((e) => e.rubrique))).join(', ') || '—',
    },
    noBenefOnly: {
      count: noBenefOnlyList.length,
      amount: noBenefOnlyList.reduce((s, e) => s + e.montant, 0),
      rubriques: Array.from(new Set(noBenefOnlyList.map((e) => e.rubrique))).join(', ') || '—',
    },
  };
}

export interface ComputedMealMetrics {
  acts: Activity[];
  indicators: Indicator[];
  milestones: Milestone[];
  audit: AuditResult;
  financial: FinancialAuditSummary;
  totalActs: number;
  trackerDone: number;
  trackerInProgress: number;
  trackerNotStarted: number;
  asafeDone: number;
  asafeInProgress: number;
  asafePlanned: number;
  execRateTracker: number;
  physicalRate: number;
  indicatorRate: number | null;
  measurableCount: number;
  budgetPrevu: number;
  budgetPrevuActivites: number;
  staffCostPrevu: number;
  staffCostExecute: number;
  budgetEngage: number;
  budgetExecute: number;
  budgetRate: number;
  hasFinancialExecution: boolean;
  benefPrevus: number;
  benefTouches: number;
  deliverablesDocumented: number;
}

export function computeMetrics(
  dataset: MealDataset,
  filters: GlobalFilters,
  policyMode: AuditPolicyMode = 'reinforced',
  referenceDate: string = REFERENCE_DATE
): ComputedMealMetrics {
  const acts = getFilteredActivities(dataset, filters);
  const indicators = getFilteredIndicators(dataset, acts);
  const milestones = getFilteredMilestones(dataset, acts, filters);
  const audit = runQualityAudit(acts, indicators, milestones, dataset.journalEntries, dataset.auditChecklist, policyMode, referenceDate);
  const financial = computeFinancialAudit(dataset);

  const totalActs = acts.length;
  const trackerDone = acts.filter((a) => computeStageAvg(a) >= 1).length;
  const trackerInProgress = acts.filter((a) => {
    const v = computeStageAvg(a);
    return v > 0 && v < 1;
  }).length;
  const trackerNotStarted = acts.filter((a) => computeStageAvg(a) <= 0).length;

  const asafeDone = acts.filter((a) => /terminé|réalisée|clôturé/i.test(a.statusAsafe)).length;
  const asafeInProgress = acts.filter((a) => /cours|conception/i.test(a.statusAsafe)).length;
  const asafePlanned = acts.filter((a) => /planifiée|non démarrée/i.test(a.statusAsafe)).length;

  const execRateTracker = totalActs > 0 ? Math.round((acts.reduce((s, a) => s + computeStageAvg(a), 0) / totalActs) * 100) : 0;

  const physicalIndicators = indicators.filter((i) => i.level === 'Activité' || i.level === 'Produit');
  const physicalMeasurable = physicalIndicators.filter((i) => (i.target ?? 0) > 0 && i.realized !== null);
  const physicalRate =
    physicalIndicators.length > 0
      ? Math.round(
          (physicalMeasurable.reduce((s, i) => s + Math.min(1, (i.realized ?? 0) / (i.target ?? 1)), 0) / physicalIndicators.length) * 100
        )
      : 0;

  const measurableInds = indicators.filter((i) => (i.target ?? 0) > 0 && i.realized !== null);
  const indicatorRate =
    measurableInds.length > 0
      ? Math.round(
          (measurableInds.reduce((s, i) => s + Math.min(1, (i.realized ?? 0) / (i.target ?? 1)), 0) / measurableInds.length) * 100
        )
      : null;

  const includeStaff = filters.activityId === 'ALL' && filters.zone === 'ALL' && filters.region === 'ALL' && filters.dept === 'ALL';
  const staffCostPrevu = includeStaff ? dataset.staffCost?.budgetPrevu || 0 : 0;
  const staffCostExecute = includeStaff ? dataset.staffCost?.budgetExecute || 0 : 0;
  const budgetPrevuActivites = acts.reduce((s, a) => s + (Number(a.budgetPrevu) || 0), 0);
  const budgetPrevu = budgetPrevuActivites + staffCostPrevu;
  const budgetEngage = acts.reduce((s, a) => s + (Number(a.budgetEngage) || 0), 0) + staffCostExecute;
  const budgetExecute = acts.reduce((s, a) => s + (Number(a.budgetExecute) || 0), 0) + staffCostExecute;
  const hasFinancialExecution = acts.some((a) => a.budgetExecute !== null && a.budgetExecute !== undefined);
  const budgetRate = budgetPrevu > 0 && hasFinancialExecution ? Math.round((budgetExecute / budgetPrevu) * 100) : 0;

  const benefPrevus = acts.reduce((s, a) => s + (Number(a.beneficiairesPrevus) || 0), 0);
  const benefTouches = acts.reduce((s, a) => s + (Number(a.beneficiairesTouches) || 0), 0);
  const deliverablesDocumented = acts.filter((a) => a.preuve && !/à renseigner|à préciser/i.test(a.preuve)).length;

  return {
    acts,
    indicators,
    milestones,
    audit,
    financial,
    totalActs,
    trackerDone,
    trackerInProgress,
    trackerNotStarted,
    asafeDone,
    asafeInProgress,
    asafePlanned,
    execRateTracker,
    physicalRate,
    indicatorRate,
    measurableCount: measurableInds.length,
    budgetPrevu,
    budgetPrevuActivites,
    staffCostPrevu,
    staffCostExecute,
    budgetEngage,
    budgetExecute,
    budgetRate,
    hasFinancialExecution,
    benefPrevus,
    benefTouches,
    deliverablesDocumented,
  };
}
