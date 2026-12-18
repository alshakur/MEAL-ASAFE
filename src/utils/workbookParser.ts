import * as XLSX from 'xlsx';
import {
  Activity,
  AuditChecklistItem,
  GarLevel,
  GeoCommune,
  Indicator,
  JournalEntry,
  Milestone,
} from '../types/meal';

export interface MultiSheetImportPayload {
  fileName: string;
  sheetNames: string[];
  extractedActivities: Activity[];
  extractedIndicators: Indicator[];
  extractedMilestones: Milestone[];
  extractedJournal: JournalEntry[];
  extractedChecklist: AuditChecklistItem[];
  extractedCommunes: GeoCommune[];
  previewRows: Array<Record<string, unknown>>;
}

function normalizeHeader(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const normCand = normalizeHeader(cand);
    const exact = entries.find(([k]) => normalizeHeader(k) === normCand);
    if (exact && exact[1] !== '' && exact[1] !== undefined && exact[1] !== null) return exact[1];
  }
  for (const cand of candidates) {
    const normCand = normalizeHeader(cand);
    const partial = entries.find(([k]) => normalizeHeader(k).includes(normCand));
    if (partial && partial[1] !== '' && partial[1] !== undefined && partial[1] !== null) return partial[1];
  }
  return '';
}

function parseOptionalNum(val: unknown): number | null {
  if (val === '' || val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const str = String(val).trim();
  if (!str || /non renseign|sans cible|n\/d|manquant/i.test(str)) return null;
  const cleaned = str.replace(/\s+/g, '').replace(',', '.').replace(/[^\d.-]/g, '');
  if (!cleaned || cleaned === '-') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function normalizeGarLevel(val: string): GarLevel {
  const low = val.toLowerCase();
  if (/produit|output/i.test(low)) return 'Produit';
  if (/r[ée]sultat|outcome/i.test(low)) return 'Résultat';
  if (/effet|impact/i.test(low)) return 'Effet / Impact';
  return 'Activité';
}

function parseStageVal(val: unknown): number {
  const n = parseOptionalNum(val);
  if (n === null) return 0;
  if (n > 1) return Math.min(1, n / 100);
  return Math.max(0, Math.min(1, n));
}

function findSheet(wb: XLSX.WorkBook, patterns: RegExp[]): XLSX.WorkSheet | null {
  for (const pat of patterns) {
    const name = wb.SheetNames.find((n) => pat.test(n));
    if (name) return wb.Sheets[name];
  }
  return null;
}

export function parseWorkbookMultiSheet(wb: XLSX.WorkBook, fileName: string): MultiSheetImportPayload {
  const sheetNames = wb.SheetNames;
  const firstSheet = wb.Sheets[sheetNames[0]];
  const firstRows = firstSheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' }) : [];

  // 1. Activities
  let extractedActivities: Activity[] = [];
  const seSheetName = sheetNames.find((n) => /tracker se ong/i.test(n));
  if (seSheetName) {
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[seSheetName], { header: 1, defval: '' });
    const headerIdx = rawRows.findIndex(
      (r) => r.some((c) => String(c).trim() === 'ID') && r.some((c) => String(c).includes('Activité'))
    );
    if (headerIdx >= 0) {
      const hdr = rawRows[headerIdx].map((h) => String(h).trim());
      for (let i = headerIdx + 1; i < rawRows.length; i++) {
        const r = rawRows[i];
        const idVal = String(r[hdr.indexOf('ID')] || '').trim();
        const actVal = String(r[hdr.indexOf('Activité')] || '').trim();
        if (idVal && actVal && !/^1\.|^2\.|^3\./.test(idVal)) {
          extractedActivities.push({
            id: idVal,
            code: 'A' + (extractedActivities.length + 1),
            title: actVal,
            shortTitle: actVal,
            objective: String(r[hdr.indexOf('Résultat attendu / livrable')] || 'Non renseigné'),
            targetDesc: String(r[hdr.indexOf('Cible')] || ''),
            responsableAsafe: String(r[hdr.indexOf('Responsable')] || 'Non renseigné'),
            responsableTracker: String(r[hdr.indexOf('Responsable')] || 'Non renseigné'),
            statusAsafe: String(r[hdr.indexOf('Statut')] || 'Importé'),
            statusTracker: String(r[hdr.indexOf('Statut')] || 'Importé'),
            zones: String(r[hdr.indexOf('Région')] || 'Dakar')
              .split(/[,;]/)
              .map((z) => z.trim())
              .filter(Boolean),
            regionTracker: String(r[hdr.indexOf('Région')] || 'Dakar'),
            echeanceAsafe: String(r[hdr.indexOf('Date fin')] || ''),
            dateDebut: String(r[hdr.indexOf('Date début')] || ''),
            dateFin: String(r[hdr.indexOf('Date fin')] || ''),
            budgetPrevu: parseOptionalNum(r[hdr.indexOf('Budget')]),
            budgetEngage: parseOptionalNum(r[hdr.indexOf('Dépenses engagées')]),
            budgetExecute: parseOptionalNum(r[hdr.indexOf('Budget exécuté')] || r[hdr.indexOf('Dépenses exécutées')]),
            beneficiairesPrevus: null,
            beneficiairesPrevusNote: String(r[hdr.indexOf('Cible')] || ''),
            beneficiairesTouches: null,
            livrableTracker: String(r[hdr.indexOf('Résultat attendu / livrable')] || ''),
            preuve: String(r[hdr.indexOf('Éléments de preuve')] || ''),
            risques: String(r[hdr.indexOf('Risques / blocages')] || ''),
            prochaineAction: String(r[hdr.indexOf('Prochaine action')] || ''),
            stages: {
              draftTdr: parseStageVal(r[hdr.indexOf('Draft TdR')]),
              tdrValide: parseStageVal(r[hdr.indexOf('TdR validé')]),
              soumissionCsva: parseStageVal(r[hdr.indexOf('Soumission CSVA')]),
              programmation: parseStageVal(r[hdr.indexOf('Programmation')]),
              validation: parseStageVal(r[hdr.indexOf('Validation')]),
              execution: parseStageVal(r[hdr.indexOf('Exécution')]),
              rapport: parseStageVal(r[hdr.indexOf('Rapport')]),
            },
          });
        }
      }
    }
  }

  if (extractedActivities.length === 0) {
    const actSheet = findSheet(wb, [/^activit/i, /asafe/i, /traker/i]) || firstSheet;
    const actRows = actSheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(actSheet, { defval: '' }) : [];
    const validActRows = actRows.filter((r) => {
      const title = String(pickField(r, ['Activité', 'Activite', 'Intitulé', 'title']) || '').trim();
      const id = String(pickField(r, ['ID', 'id']) || '').trim();
      return Boolean(title || id);
    });
    if (validActRows.length > 0) {
      extractedActivities = validActRows.slice(0, 200).map((r, idx) => {
        const idVal = String(pickField(r, ['ID', 'id']) || `IMP-${String(idx + 1).padStart(3, '0')}`).trim();
        const codeVal = String(pickField(r, ['Code']) || `A${idx + 1}`).trim();
        const titleVal = String(
          pickField(r, ['Activité', 'Activite', 'Intitulé', 'title']) || Object.values(r)[0] || `Activité ${idx + 1}`
        ).trim();
        const zonesRaw = String(pickField(r, ['Zones', 'Zone', 'Région', 'Commune']) || '').trim();
        const zones = zonesRaw
          ? zonesRaw
              .split(/[,;]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : ['Zone à préciser'];
        const pctRaw = parseOptionalNum(pickField(r, ['Avancement Traker (%)', 'Avancement', 'Progression']));
        const allDone = pctRaw !== null && pctRaw >= 100;
        const stages = {
          draftTdr: parseStageVal(pickField(r, ['Draft TdR']) ?? (allDone || (pctRaw ?? 0) >= 15 ? 1 : 0)),
          tdrValide: parseStageVal(pickField(r, ['TdR validé', 'TDR valide']) ?? (allDone || (pctRaw ?? 0) >= 30 ? 1 : 0)),
          soumissionCsva: parseStageVal(pickField(r, ['Soumission CSVA']) ?? (allDone || (pctRaw ?? 0) >= 45 ? 1 : 0)),
          programmation: parseStageVal(pickField(r, ['Programmation']) ?? (allDone || (pctRaw ?? 0) >= 60 ? 1 : 0)),
          validation: parseStageVal(pickField(r, ['Validation']) ?? (allDone || (pctRaw ?? 0) >= 75 ? 1 : 0)),
          execution: parseStageVal(pickField(r, ['Exécution', 'Execution']) ?? (allDone || (pctRaw ?? 0) >= 90 ? 1 : 0)),
          rapport: parseStageVal(pickField(r, ['Rapport']) ?? (allDone ? 1 : 0)),
        };

        return {
          id: idVal,
          code: codeVal,
          title: titleVal,
          shortTitle: titleVal.slice(0, 85),
          objective: String(pickField(r, ['Objectif spécifique', 'Objectif']) || `Activité importée (${fileName})`),
          targetDesc: String(pickField(r, ['Cible']) || 'À préciser'),
          responsableAsafe: String(pickField(r, ['Responsable ASAFE', 'Responsable']) || 'À assigner'),
          responsableTracker: String(pickField(r, ['Responsable Tracker', 'Responsable']) || 'À assigner'),
          statusAsafe: String(pickField(r, ['Statut ASAFE', 'État d’avancement', 'Statut']) || 'Planifiée'),
          statusTracker: String(pickField(r, ['Statut Traker', 'Statut Tracker', 'Statut']) || 'Planifiée'),
          zones,
          regionTracker: String(pickField(r, ['Région', 'Zones', 'Zone']) || zones[0] || ''),
          echeanceAsafe: String(pickField(r, ['Échéance ASAFE', 'Échéance', 'Date fin']) || ''),
          dateDebut: String(pickField(r, ['Date début', 'Date debut']) || ''),
          dateFin: String(pickField(r, ['Date fin']) || ''),
          budgetPrevu: parseOptionalNum(pickField(r, ['Budget Prévu (FCFA)', 'Budget prévu', 'Budget'])) ?? 0,
          budgetEngage: parseOptionalNum(pickField(r, ['Budget Engagé (FCFA)', 'Dépenses engagées'])),
          budgetExecute: parseOptionalNum(pickField(r, ['Budget Exécuté (FCFA)', 'Budget exécuté', 'Dépenses exécutées'])),
          beneficiairesPrevus: parseOptionalNum(pickField(r, ['Bénéficiaires prévus', 'Cible quantitative'])),
          beneficiairesPrevusNote: String(pickField(r, ['Note bénéficiaires', 'Cible']) || ''),
          beneficiairesTouches: parseOptionalNum(pickField(r, ['Bénéficiaires touchés', 'Réalisé bénéficiaires'])),
          livrableTracker: String(pickField(r, ['Livrable', 'Résultat attendu / livrable']) || titleVal),
          preuve: String(pickField(r, ['Preuve', 'Éléments de preuve']) || ''),
          risques: String(pickField(r, ['Risques', 'Observations / Risques']) || ''),
          prochaineAction: String(pickField(r, ['Prochaine action']) || ''),
          stages,
        };
      });
    }
  }

  // 2. Indicators (GAR)
  let extractedIndicators: Indicator[] = [];
  const indSheet = findSheet(wb, [/indicateur/i, /\bgar\b/i]);
  if (indSheet) {
    const indRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(indSheet, { defval: '' });
    extractedIndicators = indRows
      .filter((r) => String(pickField(r, ['Indicateur', 'Libellé', 'label']) || '').trim())
      .map((r, idx) => {
        const realized = parseOptionalNum(pickField(r, ['Réalisation', 'Realisation', 'Réalisé']));
        return {
          id: String(pickField(r, ['ID', 'id']) || `IND-${String(idx + 1).padStart(2, '0')}`).trim(),
          activityId: String(pickField(r, ['Activité', 'Activite', 'ActivityID']) || extractedActivities[0]?.id || 'GEN').trim(),
          level: normalizeGarLevel(String(pickField(r, ['Niveau GAR', 'Niveau']) || 'Produit')),
          label: String(pickField(r, ['Indicateur', 'Libellé', 'label']) || '').trim(),
          baseline: parseOptionalNum(pickField(r, ['Référence', 'Baseline', 'Base'])),
          target: parseOptionalNum(pickField(r, ['Cible', 'Target'])),
          unit: String(pickField(r, ['Unité', 'Unite', 'Unit']) || '').trim(),
          realized,
          source: String(pickField(r, ['Source', 'Vérification']) || 'À documenter').trim(),
          verified: realized !== null,
        };
      });
  }

  // 3. Milestones (Programmation)
  let extractedMilestones: Milestone[] = [];
  const msSheet = findSheet(wb, [/jalon/i, /programmation/i, /calendrier/i]);
  if (msSheet) {
    const msRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(msSheet, { defval: '' });
    extractedMilestones = msRows
      .filter((r) => String(pickField(r, ['Livrable / Jalon', 'Livrable', 'Jalon', 'deliverable']) || '').trim())
      .map((r, idx) => {
        const isoDate = String(pickField(r, ['Date ISO', 'ISO', 'isoDate']) || '').trim();
        const dateText = String(pickField(r, ['Date proposée', 'Date', 'dateText']) || isoDate).trim();
        return {
          id: String(pickField(r, ['ID', 'id']) || `JAL-${String(idx + 1).padStart(2, '0')}`).trim(),
          monthGroup: String(pickField(r, ['Mois tableau', 'Mois', 'monthGroup']) || 'MOIS').trim().toUpperCase(),
          activityCode: String(pickField(r, ['Code activité', 'Activité', 'activityCode']) || 'A1').trim(),
          label: String(pickField(r, ['Type', 'Libellé', 'Activité', 'label']) || 'Jalon').trim(),
          dateText,
          isoDate: /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : '',
          deliverable: String(pickField(r, ['Livrable / Jalon', 'Livrable', 'Jalon', 'deliverable']) || '').trim(),
          owner: String(pickField(r, ['Responsable', 'Porteur', 'owner']) || 'Équipe projet').trim(),
          zone: String(pickField(r, ['Zone', 'Commune']) || '').trim(),
          mismatchMonth: /oui|true|1/i.test(String(pickField(r, ['Décalage', 'mismatchMonth']) || '')),
        };
      });
  }

  // 4. Journal des Dépenses
  let extractedJournal: JournalEntry[] = [];
  const jrnSheet = findSheet(wb, [/journal/i, /depense/i, /dépense/i, /financier/i]);
  if (jrnSheet) {
    const jrnRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(jrnSheet, { defval: '' });
    extractedJournal = jrnRows
      .filter((r) => parseOptionalNum(pickField(r, ['Montant (FCFA)', 'Montant', 'montant'])) !== null)
      .map((r, idx) => {
        const rawDate = String(pickField(r, ['Date']) || '').trim();
        const rawBenef = String(pickField(r, ['Bénéficiaire', 'Beneficiaire', 'Prestataire']) || '').trim();
        return {
          row: parseOptionalNum(pickField(r, ['Ligne', 'L.', 'Row'])) ?? idx + 1,
          date: /manquant/i.test(rawDate) ? '' : rawDate,
          rubrique: String(pickField(r, ['Rubrique', 'Code rubrique']) || `R.${idx + 1}`).trim(),
          libelleRubrique: String(pickField(r, ['Libellé Rubrique', 'Libelle Rubrique', 'Catégorie']) || '').trim(),
          beneficiaire: /manquant/i.test(rawBenef) ? '' : rawBenef,
          libelleDepense: String(pickField(r, ['Libellé Dépense', 'Libelle Depense', 'Libellé', 'Description']) || '').trim(),
          refPiece: String(pickField(r, ['Réf. pièce', 'Ref', 'Rubrique']) || '').trim(),
          montant: parseOptionalNum(pickField(r, ['Montant (FCFA)', 'Montant', 'montant'])) ?? 0,
          mode: String(pickField(r, ['Mode', 'Mode de paiement']) || 'Espèces').trim(),
          commentaires: String(pickField(r, ['Commentaires', 'N° pièce / chèque', 'Observations']) || '').trim(),
        };
      });
  }

  // 5. Checklist d'audit
  let extractedChecklist: AuditChecklistItem[] = [];
  const chkSheet = findSheet(wb, [/checklist/i, /piece/i, /pièce/i]);
  if (chkSheet) {
    const chkRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(chkSheet, { defval: '' });
    extractedChecklist = chkRows
      .filter((r) => String(pickField(r, ['Pièce clé', 'Document', 'document']) || '').trim())
      .map((r, idx) => {
        const signedRaw = String(pickField(r, ['Signé', 'Signed']) || '');
        const statusRaw = String(pickField(r, ['Statut', 'Status']) || 'Archivé').trim();
        const isSigned = /oui|true|1|sign[ée]|archiv|v[ée]rifi|complet/i.test(signedRaw || statusRaw) && !/à signer/i.test(statusRaw);
        const status: AuditChecklistItem['status'] = /à signer/i.test(statusRaw)
          ? 'À signer (p.13)'
          : /v[ée]rifi/i.test(statusRaw)
          ? 'Vérifié'
          : /complet/i.test(statusRaw)
          ? 'Complet / Joint'
          : 'Archivé';
        return {
          id: String(pickField(r, ['ID', 'id']) || `CHK-${String(idx + 1).padStart(2, '0')}`).trim(),
          activityId: String(pickField(r, ['Activité ID', 'ActivityID', 'Activité']) || extractedActivities[0]?.id || 'GEN').trim(),
          activityLabel: String(pickField(r, ['Libellé Activité', 'Activité']) || 'Document projet').trim(),
          document: String(pickField(r, ['Pièce clé', 'Document', 'document']) || '').trim(),
          status: isSigned ? status : 'À signer (p.13)',
          signed: isSigned,
          notes: String(pickField(r, ['Notes', 'Observations']) || '').trim() || undefined,
        };
      });
  }

  // 6. Zones Géographiques
  let extractedCommunes: GeoCommune[] = [];
  const geoSheet = findSheet(wb, [/zone/i, /geo/i, /géo/i, /commune/i]);
  if (geoSheet) {
    const geoRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(geoSheet, { defval: '' });
    extractedCommunes = geoRows
      .filter((r) => String(pickField(r, ['Commune', 'Nom', 'Zone']) || '').trim())
      .map((r) => {
        const lat = parseOptionalNum(pickField(r, ['Latitude', 'Lat'])) ?? 14.7167;
        const lng = parseOptionalNum(pickField(r, ['Longitude', 'Lng', 'Lon'])) ?? -17.4677;
        const actsRaw = String(pickField(r, ['Activités', 'Activites']) || '').trim();
        const partnersRaw = String(pickField(r, ['Partenaires']) || '').trim();
        return {
          name: String(pickField(r, ['Commune', 'Nom', 'Zone']) || '').trim(),
          dept: String(pickField(r, ['Département', 'Departement', 'Dept']) || 'Non précisé').trim(),
          region: String(pickField(r, ['Région', 'Region']) || 'Non précisée').trim(),
          lat,
          lng,
          color: '#0D9488',
          sessionsA3: parseOptionalNum(pickField(r, ['Séances', 'Sessions'])) ?? 0,
          benefF: parseOptionalNum(pickField(r, ['Femmes / Filles', 'Femmes', 'Filles'])),
          benefH: parseOptionalNum(pickField(r, ['Hommes / Garçons', 'Garçons', 'Hommes'])),
          benefPrevusNote: String(pickField(r, ['Note bénéficiaires', 'Note']) || 'Zone importée').trim(),
          activities: actsRaw ? actsRaw.split(/[,;]/).map((s) => s.trim()).filter(Boolean) : [],
          partners: partnersRaw ? partnersRaw.split(/[,;]/).map((s) => s.trim()).filter(Boolean) : [],
          budgetCommune: parseOptionalNum(pickField(r, ['Budget (FCFA)', 'Budget'])),
          budgetNote: String(pickField(r, ['Note budget']) || '').trim(),
        };
      });
  }

  return {
    fileName,
    sheetNames,
    extractedActivities,
    extractedIndicators,
    extractedMilestones,
    extractedJournal,
    extractedChecklist,
    extractedCommunes,
    previewRows: firstRows.slice(0, 10),
  };
}
