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
  activityStageProvidedIds: string[];
  previewRows: Array<Record<string, unknown>>;
}

type SheetKind =
  | 'activities'
  | 'indicators'
  | 'milestones'
  | 'journal'
  | 'checklist'
  | 'communes'
  | 'unknown';

function formatCellString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const yyyy = val.getFullYear();
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const dd = String(val.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return String(val).trim();
}

function normalizeHeader(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function detectCsvDelimiter(firstLine: string): string {
  const counts: Record<string, number> = { ';': 0, ',': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && (ch === ';' || ch === ',' || ch === '\t')) {
      counts[ch] += 1;
    }
  }
  if (counts[';'] >= counts[','] && counts[';'] >= counts['\t'] && counts[';'] > 0) return ';';
  if (counts['\t'] > counts[','] && counts['\t'] > 0) return '\t';
  return ',';
}

export async function readWorkbookFromFile(file: File): Promise<XLSX.WorkBook> {
  const buffer = await file.arrayBuffer();
  const isCsv =
    file.name.toLowerCase().endsWith('.csv') || file.type.toLowerCase().includes('csv');

  if (isCsv) {
    let text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    if (text.includes('\uFFFD')) {
      text = new TextDecoder('windows-1252').decode(buffer);
    }
    text = text.replace(/^\uFEFF/, '');
    const firstNonEmptyLine =
      text.split(/\r?\n/).find((line) => line.trim().length > 0) ?? '';
    const delimiter = detectCsvDelimiter(firstNonEmptyLine);
    return XLSX.read(text, { type: 'string', FS: delimiter });
  }

  return XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true });
}

function hasAnyHeader(row: Record<string, unknown>, candidates: string[]): boolean {
  const normKeys = Object.keys(row).map(normalizeHeader);
  return candidates.some((cand) => {
    const nc = normalizeHeader(cand);
    return normKeys.some((k) => k === nc || k.includes(nc));
  });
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

function classifySheetByHeaders(rows: Array<Record<string, unknown>>): SheetKind {
  const sample = rows[0];
  if (!sample) return 'unknown';

  const hasMontant = hasAnyHeader(sample, ['Montant (FCFA)', 'Montant']);
  const hasJournalKeys = hasAnyHeader(sample, [
    'Rubrique',
    'Code rubrique',
    'Libellé Dépense',
    'Libelle Depense',
    'Bénéficiaire',
    'Beneficiaire',
  ]);
  if (hasMontant && hasJournalKeys) return 'journal';

  const hasIndicateur = hasAnyHeader(sample, ['Indicateur']);
  const hasIndMetrics = hasAnyHeader(sample, ['Cible', 'Réalisation', 'Realisation', 'Niveau GAR', 'Niveau']);
  if (hasIndicateur && hasIndMetrics) return 'indicators';

  if (
    hasAnyHeader(sample, ['Livrable / Jalon']) ||
    (hasAnyHeader(sample, ['Mois tableau', 'Date ISO']) && hasAnyHeader(sample, ['Jalon', 'Livrable']))
  ) {
    return 'milestones';
  }

  if (
    hasAnyHeader(sample, ['Pièce clé', 'Piece cle']) ||
    (hasAnyHeader(sample, ['Signé', 'Signed']) && hasAnyHeader(sample, ['Document', 'Activité ID']))
  ) {
    return 'checklist';
  }

  if (
    hasAnyHeader(sample, ['Commune']) &&
    hasAnyHeader(sample, ['Latitude', 'Longitude', 'Département', 'Departement', 'Séances', 'Sessions'])
  ) {
    return 'communes';
  }

  if (
    hasAnyHeader(sample, [
      'Activité',
      'Activite',
      'Objectif spécifique',
      'Avancement Traker (%)',
      'Budget Prévu (FCFA)',
      'Statut ASAFE',
    ])
  ) {
    return 'activities';
  }

  return 'unknown';
}

function findSheetByNameOrHeaders(
  wb: XLSX.WorkBook,
  namePatterns: RegExp[],
  expectedKind: SheetKind
): XLSX.WorkSheet | null {
  const byName = findSheet(wb, namePatterns);
  if (byName) return byName;

  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    if (classifySheetByHeaders(rows) === expectedKind) {
      return sheet;
    }
  }
  return null;
}

export function parseWorkbookMultiSheet(wb: XLSX.WorkBook, fileName: string): MultiSheetImportPayload {
  const sheetNames = wb.SheetNames;
  const firstSheet = wb.Sheets[sheetNames[0]];
  const firstRows = firstSheet
    ? XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' })
    : [];

  const activityStageProvidedIds: string[] = [];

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
          activityStageProvidedIds.push(idVal);
          extractedActivities.push({
            id: idVal,
            code: 'A' + (extractedActivities.length + 1),
            title: actVal,
            shortTitle: actVal,
            objective: formatCellString(r[hdr.indexOf('Résultat attendu / livrable')]) || 'Non renseigné',
            targetDesc: formatCellString(r[hdr.indexOf('Cible')]),
            responsableAsafe: formatCellString(r[hdr.indexOf('Responsable')]) || 'Non renseigné',
            responsableTracker: formatCellString(r[hdr.indexOf('Responsable')]) || 'Non renseigné',
            statusAsafe: formatCellString(r[hdr.indexOf('Statut')]) || 'Importé',
            statusTracker: formatCellString(r[hdr.indexOf('Statut')]) || 'Importé',
            zones: formatCellString(r[hdr.indexOf('Région')] || 'Dakar')
              .split(/[,;]/)
              .map((z) => z.trim())
              .filter(Boolean),
            regionTracker: formatCellString(r[hdr.indexOf('Région')]) || 'Dakar',
            echeanceAsafe: formatCellString(r[hdr.indexOf('Date fin')]),
            dateDebut: formatCellString(r[hdr.indexOf('Date début')]),
            dateFin: formatCellString(r[hdr.indexOf('Date fin')]),
            budgetPrevu: parseOptionalNum(r[hdr.indexOf('Budget')]),
            budgetEngage: parseOptionalNum(r[hdr.indexOf('Dépenses engagées')]),
            budgetExecute: parseOptionalNum(r[hdr.indexOf('Budget exécuté')] || r[hdr.indexOf('Dépenses exécutées')]),
            beneficiairesPrevus: null,
            beneficiairesPrevusNote: formatCellString(r[hdr.indexOf('Cible')]),
            beneficiairesTouches: null,
            livrableTracker: formatCellString(r[hdr.indexOf('Résultat attendu / livrable')]),
            preuve: formatCellString(r[hdr.indexOf('Éléments de preuve')]),
            risques: formatCellString(r[hdr.indexOf('Risques / blocages')]),
            prochaineAction: formatCellString(r[hdr.indexOf('Prochaine action')]),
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
    const actSheet = findSheetByNameOrHeaders(
      wb,
      [/^activit/i, /asafe/i, /traker/i],
      'activities'
    );
    const actRows = actSheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(actSheet, { defval: '' }) : [];
    const validActRows = actRows.filter((r) => {
      const title = formatCellString(pickField(r, ['Activité', 'Activite', 'Intitulé', 'title']));
      const id = formatCellString(pickField(r, ['ID', 'id']));
      return Boolean(title || id);
    });
    if (validActRows.length > 0) {
      extractedActivities = validActRows.slice(0, 200).map((r, idx) => {
        const idVal = formatCellString(pickField(r, ['ID', 'id'])) || `IMP-${String(idx + 1).padStart(3, '0')}`;
        const codeVal = formatCellString(pickField(r, ['Code'])) || `A${idx + 1}`;
        const titleVal =
          formatCellString(pickField(r, ['Activité', 'Activite', 'Intitulé', 'title'])) ||
          formatCellString(Object.values(r)[0]) ||
          `Activité ${idx + 1}`;
        const zonesRaw = formatCellString(pickField(r, ['Zones', 'Zone', 'Région', 'Commune']));
        const zones = zonesRaw
          ? zonesRaw
              .split(/[,;]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        const hasStageColumns = hasAnyHeader(r, [
          'Avancement Traker (%)',
          'Avancement',
          'Progression',
          'Draft TdR',
          'TdR validé',
          'Soumission CSVA',
          'Programmation',
          'Validation',
          'Exécution',
          'Rapport',
        ]);
        if (hasStageColumns) {
          activityStageProvidedIds.push(idVal);
        }

        const pctRaw = parseOptionalNum(pickField(r, ['Avancement Traker (%)', 'Avancement', 'Progression']));
        const allDone = pctRaw !== null && pctRaw >= 100;
        const stages = {
          draftTdr: parseStageVal(pickField(r, ['Draft TdR']) || (allDone || (pctRaw ?? 0) >= 15 ? 1 : 0)),
          tdrValide: parseStageVal(pickField(r, ['TdR validé', 'TDR valide']) || (allDone || (pctRaw ?? 0) >= 30 ? 1 : 0)),
          soumissionCsva: parseStageVal(pickField(r, ['Soumission CSVA']) || (allDone || (pctRaw ?? 0) >= 45 ? 1 : 0)),
          programmation: parseStageVal(pickField(r, ['Programmation']) || (allDone || (pctRaw ?? 0) >= 60 ? 1 : 0)),
          validation: parseStageVal(pickField(r, ['Validation']) || (allDone || (pctRaw ?? 0) >= 75 ? 1 : 0)),
          execution: parseStageVal(pickField(r, ['Exécution', 'Execution']) || (allDone || (pctRaw ?? 0) >= 90 ? 1 : 0)),
          rapport: parseStageVal(pickField(r, ['Rapport']) || (allDone ? 1 : 0)),
        };

        return {
          id: idVal,
          code: codeVal,
          title: titleVal,
          shortTitle: titleVal.slice(0, 85),
          objective: formatCellString(pickField(r, ['Objectif spécifique', 'Objectif'])),
          targetDesc: formatCellString(pickField(r, ['Cible'])),
          responsableAsafe: formatCellString(pickField(r, ['Responsable ASAFE', 'Responsable'])),
          responsableTracker: formatCellString(pickField(r, ['Responsable Tracker', 'Responsable'])),
          statusAsafe: formatCellString(pickField(r, ['Statut ASAFE', 'État d’avancement', 'Statut'])),
          statusTracker: formatCellString(pickField(r, ['Statut Traker', 'Statut Tracker', 'Statut'])),
          zones,
          regionTracker: formatCellString(pickField(r, ['Région', 'Zones', 'Zone'])) || zones[0] || '',
          echeanceAsafe: formatCellString(pickField(r, ['Échéance ASAFE', 'Échéance', 'Date fin'])),
          dateDebut: formatCellString(pickField(r, ['Date début', 'Date debut'])),
          dateFin: formatCellString(pickField(r, ['Date fin'])),
          budgetPrevu: parseOptionalNum(pickField(r, ['Budget Prévu (FCFA)', 'Budget prévu', 'Budget'])),
          budgetEngage: parseOptionalNum(pickField(r, ['Budget Engagé (FCFA)', 'Dépenses engagées'])),
          budgetExecute: parseOptionalNum(pickField(r, ['Budget Exécuté (FCFA)', 'Budget exécuté', 'Dépenses exécutées'])),
          beneficiairesPrevus: parseOptionalNum(pickField(r, ['Bénéficiaires prévus', 'Cible quantitative'])),
          beneficiairesPrevusNote: formatCellString(pickField(r, ['Note bénéficiaires', 'Cible'])),
          beneficiairesTouches: parseOptionalNum(pickField(r, ['Bénéficiaires touchés', 'Réalisé bénéficiaires'])),
          livrableTracker: formatCellString(pickField(r, ['Livrable', 'Résultat attendu / livrable'])),
          preuve: formatCellString(pickField(r, ['Preuve', 'Éléments de preuve'])),
          risques: formatCellString(pickField(r, ['Risques', 'Observations / Risques'])),
          prochaineAction: formatCellString(pickField(r, ['Prochaine action'])),
          stages,
        };
      });
    }
  }

  // 2. Indicators (GAR)
  let extractedIndicators: Indicator[] = [];
  const indSheet = findSheetByNameOrHeaders(wb, [/indicateur/i, /\bgar\b/i], 'indicators');
  if (indSheet) {
    const indRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(indSheet, { defval: '' });
    extractedIndicators = indRows
      .filter((r) => formatCellString(pickField(r, ['Indicateur', 'Libellé', 'label'])).length > 0)
      .map((r, idx) => {
        const realized = parseOptionalNum(pickField(r, ['Réalisation', 'Realisation', 'Réalisé']));
        return {
          id: formatCellString(pickField(r, ['ID', 'id'])) || `IND-${String(idx + 1).padStart(2, '0')}`,
          activityId: formatCellString(pickField(r, ['Activité', 'Activite', 'ActivityID'])) || extractedActivities[0]?.id || 'GEN',
          level: normalizeGarLevel(formatCellString(pickField(r, ['Niveau GAR', 'Niveau'])) || 'Produit'),
          label: formatCellString(pickField(r, ['Indicateur', 'Libellé', 'label'])),
          baseline: parseOptionalNum(pickField(r, ['Référence', 'Baseline', 'Base'])),
          target: parseOptionalNum(pickField(r, ['Cible', 'Target'])),
          unit: formatCellString(pickField(r, ['Unité', 'Unite', 'Unit'])),
          realized,
          source: formatCellString(pickField(r, ['Source', 'Vérification'])) || 'À documenter',
          verified: realized !== null,
        };
      });
  }

  // 3. Milestones (Programmation)
  let extractedMilestones: Milestone[] = [];
  const msSheet = findSheetByNameOrHeaders(wb, [/jalon/i, /programmation/i, /calendrier/i], 'milestones');
  if (msSheet) {
    const msRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(msSheet, { defval: '' });
    extractedMilestones = msRows
      .filter((r) => formatCellString(pickField(r, ['Livrable / Jalon', 'Livrable', 'Jalon', 'deliverable'])).length > 0)
      .map((r, idx) => {
        const isoDate = formatCellString(pickField(r, ['Date ISO', 'ISO', 'isoDate']));
        const dateText = formatCellString(pickField(r, ['Date proposée', 'Date', 'dateText'])) || isoDate;
        return {
          id: formatCellString(pickField(r, ['ID', 'id'])) || `JAL-${String(idx + 1).padStart(2, '0')}`,
          monthGroup: (formatCellString(pickField(r, ['Mois tableau', 'Mois', 'monthGroup'])) || 'MOIS').toUpperCase(),
          activityCode: formatCellString(pickField(r, ['Code activité', 'Activité', 'activityCode'])) || 'A1',
          label: formatCellString(pickField(r, ['Type', 'Libellé', 'Activité', 'label'])) || 'Jalon',
          dateText,
          isoDate: /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : '',
          deliverable: formatCellString(pickField(r, ['Livrable / Jalon', 'Livrable', 'Jalon', 'deliverable'])),
          owner: formatCellString(pickField(r, ['Responsable', 'Porteur', 'owner'])) || 'Équipe projet',
          zone: formatCellString(pickField(r, ['Zone', 'Commune'])),
          mismatchMonth: /oui|true|1/i.test(formatCellString(pickField(r, ['Décalage', 'mismatchMonth']))),
        };
      });
  }

  // 4. Journal des Dépenses
  let extractedJournal: JournalEntry[] = [];
  const jrnSheet = findSheetByNameOrHeaders(wb, [/journal/i, /depense/i, /dépense/i, /financier/i], 'journal');
  if (jrnSheet) {
    const jrnRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(jrnSheet, { defval: '' });
    extractedJournal = jrnRows
      .filter((r) => parseOptionalNum(pickField(r, ['Montant (FCFA)', 'Montant', 'montant'])) !== null)
      .map((r, idx) => {
        const rawDate = formatCellString(pickField(r, ['Date']));
        const rawBenef = formatCellString(pickField(r, ['Bénéficiaire', 'Beneficiaire', 'Prestataire']));
        return {
          row: parseOptionalNum(pickField(r, ['Ligne', 'L.', 'Row'])) ?? idx + 1,
          date: /manquant/i.test(rawDate) ? '' : rawDate,
          rubrique: formatCellString(pickField(r, ['Rubrique', 'Code rubrique'])) || `R.${idx + 1}`,
          libelleRubrique: formatCellString(pickField(r, ['Libellé Rubrique', 'Libelle Rubrique', 'Catégorie'])),
          beneficiaire: /manquant/i.test(rawBenef) ? '' : rawBenef,
          libelleDepense: formatCellString(pickField(r, ['Libellé Dépense', 'Libelle Depense', 'Libellé', 'Description'])),
          refPiece: formatCellString(pickField(r, ['Réf. pièce', 'Ref', 'Rubrique'])),
          montant: parseOptionalNum(pickField(r, ['Montant (FCFA)', 'Montant', 'montant'])) ?? 0,
          mode: formatCellString(pickField(r, ['Mode', 'Mode de paiement'])) || 'Espèces',
          commentaires: formatCellString(pickField(r, ['Commentaires', 'N° pièce / chèque', 'Observations'])),
        };
      });
  }

  // 5. Checklist d'audit
  let extractedChecklist: AuditChecklistItem[] = [];
  const chkSheet = findSheetByNameOrHeaders(wb, [/checklist/i, /piece/i, /pièce/i], 'checklist');
  if (chkSheet) {
    const chkRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(chkSheet, { defval: '' });
    extractedChecklist = chkRows
      .filter((r) => formatCellString(pickField(r, ['Pièce clé', 'Document', 'document'])).length > 0)
      .map((r, idx) => {
        const signedRaw = formatCellString(pickField(r, ['Signé', 'Signed']));
        const statusRaw = formatCellString(pickField(r, ['Statut', 'Status'])) || 'Archivé';
        const isSigned =
          /oui|true|1|sign[ée]|archiv|v[ée]rifi|complet/i.test(signedRaw || statusRaw) &&
          !/à signer/i.test(statusRaw) &&
          !/non|false|0/i.test(signedRaw);
        const status: AuditChecklistItem['status'] = /à signer/i.test(statusRaw)
          ? 'À signer (p.13)'
          : /v[ée]rifi/i.test(statusRaw)
          ? 'Vérifié'
          : /complet/i.test(statusRaw)
          ? 'Complet / Joint'
          : 'Archivé';
        return {
          id: formatCellString(pickField(r, ['ID', 'id'])) || `CHK-${String(idx + 1).padStart(2, '0')}`,
          activityId: formatCellString(pickField(r, ['Activité ID', 'ActivityID', 'Activité'])) || extractedActivities[0]?.id || 'GEN',
          activityLabel: formatCellString(pickField(r, ['Libellé Activité', 'Activité'])) || 'Document projet',
          document: formatCellString(pickField(r, ['Pièce clé', 'Document', 'document'])),
          status: isSigned ? status : 'À signer (p.13)',
          signed: isSigned,
          notes: formatCellString(pickField(r, ['Notes', 'Observations'])) || undefined,
        };
      });
  }

  // 6. Zones Géographiques
  let extractedCommunes: GeoCommune[] = [];
  const geoSheet = findSheetByNameOrHeaders(wb, [/zone/i, /geo/i, /géo/i, /commune/i], 'communes');
  if (geoSheet) {
    const geoRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(geoSheet, { defval: '' });
    extractedCommunes = geoRows
      .filter((r) => formatCellString(pickField(r, ['Commune', 'Nom', 'Zone'])).length > 0)
      .map((r) => {
        const lat = parseOptionalNum(pickField(r, ['Latitude', 'Lat'])) ?? 14.7167;
        const lng = parseOptionalNum(pickField(r, ['Longitude', 'Lng', 'Lon'])) ?? -17.4677;
        const actsRaw = formatCellString(pickField(r, ['Activités', 'Activites']));
        const partnersRaw = formatCellString(pickField(r, ['Partenaires']));
        return {
          name: formatCellString(pickField(r, ['Commune', 'Nom', 'Zone'])),
          dept: formatCellString(pickField(r, ['Département', 'Departement', 'Dept'])) || 'Non précisé',
          region: formatCellString(pickField(r, ['Région', 'Region'])) || 'Non précisée',
          lat,
          lng,
          color: '#0D9488',
          sessionsA3: parseOptionalNum(pickField(r, ['Séances', 'Sessions'])) ?? 0,
          benefF: parseOptionalNum(pickField(r, ['Femmes / Filles', 'Femmes', 'Filles'])),
          benefH: parseOptionalNum(pickField(r, ['Hommes / Garçons', 'Garçons', 'Hommes'])),
          benefPrevusNote: formatCellString(pickField(r, ['Note bénéficiaires', 'Note'])) || 'Zone importée',
          activities: actsRaw ? actsRaw.split(/[,;]/).map((s) => s.trim()).filter(Boolean) : [],
          partners: partnersRaw ? partnersRaw.split(/[,;]/).map((s) => s.trim()).filter(Boolean) : [],
          budgetCommune: parseOptionalNum(pickField(r, ['Budget (FCFA)', 'Budget'])),
          budgetNote: formatCellString(pickField(r, ['Note budget'])),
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
    activityStageProvidedIds,
    previewRows: firstRows.slice(0, 10),
  };
}
