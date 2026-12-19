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

export type ImportSheetKind =
  | 'activities'
  | 'indicators'
  | 'milestones'
  | 'journal'
  | 'checklist'
  | 'communes'
  | 'unknown';

export interface ParsedSheetData {
  name: string;
  headers: string[];
  rows: Array<Record<string, unknown>>;
  headerRowIndex: number;
  detectedKind: ImportSheetKind;
}

export interface ManualMappingConfig {
  sheetName: string;
  targetKind: Exclude<ImportSheetKind, 'unknown'>;
  labelColumn: string;
  idColumn?: string;
  amountOrValueColumn?: string;
  statusOrZoneColumn?: string;
  dateColumn?: string;
  ownerOrSourceColumn?: string;
}

export interface MultiSheetImportPayload {
  fileName: string;
  sheetNames: string[];
  parsedSheets: ParsedSheetData[];
  extractedActivities: Activity[];
  extractedIndicators: Indicator[];
  extractedMilestones: Milestone[];
  extractedJournal: JournalEntry[];
  extractedChecklist: AuditChecklistItem[];
  extractedCommunes: GeoCommune[];
  activityStageProvidedIds: string[];
  previewRows: Array<Record<string, unknown>>;
}

const HEADER_KEYWORDS = [
  'id',
  'code',
  'activite',
  'activity',
  'intitule',
  'libelle',
  'designation',
  'description',
  'titre',
  'title',
  'action',
  'tache',
  'objectif',
  'statut',
  'status',
  'etat',
  'avancement',
  'progression',
  'budget',
  'montant',
  'amount',
  'cout',
  'cost',
  'depense',
  'execute',
  'engage',
  'prevu',
  'rubrique',
  'beneficiaire',
  'prestataire',
  'indicateur',
  'indicator',
  'cible',
  'target',
  'realisation',
  'realise',
  'reference',
  'baseline',
  'unite',
  'unit',
  'niveau',
  'gar',
  'source',
  'jalon',
  'livrable',
  'milestone',
  'echeance',
  'date',
  'mois',
  'responsable',
  'porteur',
  'owner',
  'zone',
  'region',
  'departement',
  'commune',
  'localite',
  'lieu',
  'latitude',
  'longitude',
  'seances',
  'sessions',
  'piece',
  'document',
  'signe',
  'preuve',
  'risques',
  'draft tdr',
  'tdr valide',
];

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

function detectCsvDelimiter(sampleText: string): string {
  const lines = sampleText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 8);
  const counts: Record<string, number> = { ';': 0, ',': 0, '\t': 0 };
  for (const line of lines) {
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes && (ch === ';' || ch === ',' || ch === '\t')) {
        counts[ch] += 1;
      }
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
    const delimiter = detectCsvDelimiter(text);
    return XLSX.read(text, { type: 'string', FS: delimiter });
  }

  return XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true });
}

function scoreHeaderRow(row: unknown[]): number {
  const cells = row
    .map((c) => formatCellString(c))
    .filter((c) => c.length > 0 && c.length <= 90);
  if (cells.length === 0) return -1;

  let keywordHits = 0;
  let numericCount = 0;
  for (const cell of cells) {
    if (/^\d+([.,]\d+)?$/.test(cell.replace(/\s+/g, ''))) {
      numericCount += 1;
      continue;
    }
    const norm = normalizeHeader(cell);
    if (HEADER_KEYWORDS.some((kw) => norm === kw || norm.includes(kw))) {
      keywordHits += 1;
    }
  }
  // Prefer rows with recognized MEAL keywords and multiple text headers
  return keywordHits * 10 + Math.min(cells.length, 15) - numericCount * 3;
}

function extractSheetWithAutoHeader(sheet: XLSX.WorkSheet, name: string): ParsedSheetData {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length === 0) {
    return { name, headers: [], rows: [], headerRowIndex: 0, detectedKind: 'unknown' };
  }

  const scanLimit = Math.min(25, matrix.length);
  let bestIdx = 0;
  let bestScore = -Infinity;

  for (let i = 0; i < scanLimit; i++) {
    const row = matrix[i] || [];
    const nonEmptyCount = row.filter((c) => formatCellString(c).length > 0).length;
    if (nonEmptyCount < 1) continue;
    const score = scoreHeaderRow(row);
    // Require >= 2 columns if available to skip single-cell title banners
    const adjustedScore = nonEmptyCount === 1 && matrix.length > 1 ? score - 20 : score;
    if (adjustedScore > bestScore) {
      bestScore = adjustedScore;
      bestIdx = i;
    }
  }

  const rawHeaders = matrix[bestIdx] || [];
  const usedNames = new Map<string, number>();
  const colMapping: Array<{ colIdx: number; key: string }> = [];

  for (let c = 0; c < rawHeaders.length; c++) {
    const base = formatCellString(rawHeaders[c]) || `Colonne_${c + 1}`;
    const count = (usedNames.get(base) || 0) + 1;
    usedNames.set(base, count);
    const key = count > 1 ? `${base}_${count}` : base;
    // Keep only named columns or columns that actually have data below
    const hasData = matrix
      .slice(bestIdx + 1)
      .some((r) => formatCellString((r || [])[c]).length > 0);
    if (formatCellString(rawHeaders[c]).length > 0 || hasData) {
      colMapping.push({ colIdx: c, key });
    }
  }

  const rows: Array<Record<string, unknown>> = [];
  for (let rIdx = bestIdx + 1; rIdx < matrix.length; rIdx++) {
    const rawRow = matrix[rIdx] || [];
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    for (const { colIdx, key } of colMapping) {
      const val = rawRow[colIdx] ?? '';
      if (formatCellString(val).length > 0) hasValue = true;
      obj[key] = val;
    }
    if (hasValue) rows.push(obj);
  }

  const headers = colMapping.map((m) => m.key);
  const detectedKind = classifySheetByNameAndHeaders(name, headers);

  return {
    name,
    headers,
    rows,
    headerRowIndex: bestIdx,
    detectedKind,
  };
}

function hasAnyHeader(headers: string[], candidates: string[]): boolean {
  const normKeys = headers.map(normalizeHeader);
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

function classifySheetByNameAndHeaders(sheetName: string, headers: string[]): ImportSheetKind {
  if (headers.length === 0) return 'unknown';

  if (/tracker se ong/i.test(sheetName)) return 'activities';
  if (/journal|depense|dépense|financier/i.test(sheetName)) return 'journal';
  if (/indicateur|\bgar\b/i.test(sheetName)) return 'indicators';
  if (/jalon|programmation|calendrier/i.test(sheetName)) return 'milestones';
  if (/checklist|piece|pièce/i.test(sheetName)) return 'checklist';
  if (/zone|geo|géo|commune/i.test(sheetName)) return 'communes';
  if (/^activit|asafe|traker|tracker/i.test(sheetName)) return 'activities';

  const hasMontant = hasAnyHeader(headers, ['Montant (FCFA)', 'Montant', 'Amount', 'Coût', 'Cout', 'Cost']);
  const hasJournalKeys = hasAnyHeader(headers, [
    'Rubrique',
    'Code rubrique',
    'Libellé Dépense',
    'Libelle Depense',
    'Bénéficiaire',
    'Beneficiaire',
    'Prestataire',
  ]);
  if (hasMontant && hasJournalKeys) return 'journal';

  const hasIndicateur = hasAnyHeader(headers, ['Indicateur', 'Indicator']);
  const hasIndMetrics = hasAnyHeader(headers, ['Cible', 'Target', 'Réalisation', 'Realisation', 'Niveau GAR', 'Niveau']);
  if (hasIndicateur && hasIndMetrics) return 'indicators';

  if (
    hasAnyHeader(headers, ['Livrable / Jalon', 'Milestone']) ||
    (hasAnyHeader(headers, ['Mois tableau', 'Date ISO', 'Date proposée']) &&
      hasAnyHeader(headers, ['Jalon', 'Livrable']))
  ) {
    return 'milestones';
  }

  if (
    hasAnyHeader(headers, ['Pièce clé', 'Piece cle']) ||
    (hasAnyHeader(headers, ['Signé', 'Signed']) && hasAnyHeader(headers, ['Document', 'Activité ID']))
  ) {
    return 'checklist';
  }

  if (
    hasAnyHeader(headers, ['Commune', 'Localité', 'Localite']) &&
    hasAnyHeader(headers, ['Latitude', 'Longitude', 'Département', 'Departement', 'Séances', 'Sessions'])
  ) {
    return 'communes';
  }

  if (
    hasAnyHeader(headers, [
      'Activité',
      'Activite',
      'Activity',
      'Objectif spécifique',
      'Avancement Traker (%)',
      'Avancement',
      'Budget Prévu (FCFA)',
      'Budget',
      'Statut ASAFE',
      'Statut',
      'Status',
      'Responsable',
    ])
  ) {
    return 'activities';
  }

  return 'unknown';
}

function buildActivitiesFromRows(
  rows: Array<Record<string, unknown>>,
  fileName: string,
  activityStageProvidedIds: string[]
): Activity[] {
  const validActRows = rows.filter((r) => {
    const title = formatCellString(
      pickField(r, [
        'Activité',
        'Activite',
        'Activity',
        'Intitulé',
        'Intitule',
        'Libellé',
        'Libelle',
        'Désignation',
        'Designation',
        'Description',
        'Action',
        'Tâche',
        'Tache',
        'Titre',
        'Title',
        'Nom',
        'Name',
      ])
    );
    const id = formatCellString(pickField(r, ['ID', 'id', 'Code']));
    return Boolean(title || id);
  });

  return validActRows.slice(0, 200).map((r, idx) => {
    const idVal =
      formatCellString(pickField(r, ['ID', 'id', 'Référence', 'Reference'])) ||
      `IMP-${String(idx + 1).padStart(3, '0')}`;
    const codeVal = formatCellString(pickField(r, ['Code', 'code'])) || `A${idx + 1}`;
    const titleVal =
      formatCellString(
        pickField(r, [
          'Activité',
          'Activite',
          'Activity',
          'Intitulé',
          'Intitule',
          'Libellé',
          'Libelle',
          'Désignation',
          'Designation',
          'Description',
          'Action',
          'Tâche',
          'Tache',
          'Titre',
          'Title',
          'Nom',
          'Name',
        ])
      ) ||
      formatCellString(Object.values(r).find((v) => formatCellString(v).length > 0)) ||
      `Activité ${idx + 1}`;
    const zonesRaw = formatCellString(
      pickField(r, ['Zones', 'Zone', 'Région', 'Region', 'Commune', 'Localité', 'Localite', 'Lieu'])
    );
    const zones = zonesRaw
      ? zonesRaw
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const hasStageColumns = hasAnyHeader(Object.keys(r), [
      'Avancement Traker (%)',
      'Avancement',
      'Progression',
      'Progress',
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

    const pctRaw = parseOptionalNum(
      pickField(r, ['Avancement Traker (%)', 'Avancement', 'Progression', 'Progress'])
    );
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
      objective: formatCellString(pickField(r, ['Objectif spécifique', 'Objectif', 'Objective'])),
      targetDesc: formatCellString(pickField(r, ['Cible', 'Target', 'Public cible'])),
      responsableAsafe: formatCellString(
        pickField(r, ['Responsable ASAFE', 'Responsable', 'Owner', 'Porteur', 'Chargé'])
      ),
      responsableTracker: formatCellString(
        pickField(r, ['Responsable Tracker', 'Responsable', 'Owner', 'Porteur', 'Chargé'])
      ),
      statusAsafe: formatCellString(
        pickField(r, ['Statut ASAFE', 'État d’avancement', 'Statut', 'Status', 'État', 'Etat'])
      ),
      statusTracker: formatCellString(
        pickField(r, ['Statut Traker', 'Statut Tracker', 'Statut', 'Status', 'État', 'Etat'])
      ),
      zones,
      regionTracker: formatCellString(pickField(r, ['Région', 'Region', 'Zones', 'Zone'])) || zones[0] || '',
      echeanceAsafe: formatCellString(pickField(r, ['Échéance ASAFE', 'Échéance', 'Echeance', 'Date fin', 'Deadline'])),
      dateDebut: formatCellString(pickField(r, ['Date début', 'Date debut', 'Début', 'Start'])),
      dateFin: formatCellString(pickField(r, ['Date fin', 'Fin', 'End'])),
      budgetPrevu: parseOptionalNum(
        pickField(r, ['Budget Prévu (FCFA)', 'Budget prévu', 'Budget', 'Montant prévu', 'Coût', 'Cost'])
      ),
      budgetEngage: parseOptionalNum(
        pickField(r, ['Budget Engagé (FCFA)', 'Budget engagé', 'Dépenses engagées'])
      ),
      budgetExecute: parseOptionalNum(
        pickField(r, ['Budget Exécuté (FCFA)', 'Budget exécuté', 'Dépenses exécutées', 'Montant exécuté'])
      ),
      beneficiairesPrevus: parseOptionalNum(
        pickField(r, ['Bénéficiaires prévus', 'Cible quantitative', 'Bénéficiaires cible'])
      ),
      beneficiairesPrevusNote: formatCellString(pickField(r, ['Note bénéficiaires', 'Cible'])),
      beneficiairesTouches: parseOptionalNum(
        pickField(r, ['Bénéficiaires touchés', 'Réalisé bénéficiaires', 'Participants'])
      ),
      livrableTracker: formatCellString(pickField(r, ['Livrable', 'Résultat attendu / livrable'])),
      preuve: formatCellString(pickField(r, ['Preuve', 'Éléments de preuve'])),
      risques: formatCellString(pickField(r, ['Risques', 'Observations / Risques', 'Blocages'])),
      prochaineAction: formatCellString(pickField(r, ['Prochaine action', 'Suivi'])),
      stages,
    };
  });
}

function buildIndicatorsFromRows(
  rows: Array<Record<string, unknown>>,
  fallbackActivityId: string
): Indicator[] {
  return rows
    .filter((r) => formatCellString(pickField(r, ['Indicateur', 'Indicator', 'Libellé', 'label'])).length > 0)
    .map((r, idx) => {
      const realized = parseOptionalNum(
        pickField(r, ['Réalisation', 'Realisation', 'Réalisé', 'Realise', 'Actual', 'Valeur actuelle'])
      );
      return {
        id: formatCellString(pickField(r, ['ID', 'id'])) || `IND-${String(idx + 1).padStart(2, '0')}`,
        activityId:
          formatCellString(pickField(r, ['Activité', 'Activite', 'ActivityID', 'Activity'])) ||
          fallbackActivityId ||
          'GEN',
        level: normalizeGarLevel(formatCellString(pickField(r, ['Niveau GAR', 'Niveau', 'Level'])) || 'Produit'),
        label: formatCellString(pickField(r, ['Indicateur', 'Indicator', 'Libellé', 'label'])),
        baseline: parseOptionalNum(pickField(r, ['Référence', 'Baseline', 'Base'])),
        target: parseOptionalNum(pickField(r, ['Cible', 'Target'])),
        unit: formatCellString(pickField(r, ['Unité', 'Unite', 'Unit'])),
        realized,
        source: formatCellString(pickField(r, ['Source', 'Vérification'])) || 'À documenter',
        verified: realized !== null,
      };
    });
}

function buildMilestonesFromRows(rows: Array<Record<string, unknown>>): Milestone[] {
  return rows
    .filter(
      (r) =>
        formatCellString(pickField(r, ['Livrable / Jalon', 'Livrable', 'Jalon', 'Milestone', 'deliverable'])).length >
        0
    )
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
        deliverable: formatCellString(
          pickField(r, ['Livrable / Jalon', 'Livrable', 'Jalon', 'Milestone', 'deliverable'])
        ),
        owner: formatCellString(pickField(r, ['Responsable', 'Porteur', 'owner'])) || 'Équipe projet',
        zone: formatCellString(pickField(r, ['Zone', 'Commune'])),
        mismatchMonth: /oui|true|1/i.test(formatCellString(pickField(r, ['Décalage', 'mismatchMonth']))),
      };
    });
}

function buildJournalFromRows(rows: Array<Record<string, unknown>>): JournalEntry[] {
  return rows
    .filter((r) => parseOptionalNum(pickField(r, ['Montant (FCFA)', 'Montant', 'Amount', 'montant'])) !== null)
    .map((r, idx) => {
      const rawDate = formatCellString(pickField(r, ['Date']));
      const rawBenef = formatCellString(pickField(r, ['Bénéficiaire', 'Beneficiaire', 'Prestataire']));
      return {
        row: parseOptionalNum(pickField(r, ['Ligne', 'L.', 'Row'])) ?? idx + 1,
        date: /manquant/i.test(rawDate) ? '' : rawDate,
        rubrique: formatCellString(pickField(r, ['Rubrique', 'Code rubrique', 'Catégorie'])) || `R.${idx + 1}`,
        libelleRubrique: formatCellString(pickField(r, ['Libellé Rubrique', 'Libelle Rubrique', 'Catégorie'])),
        beneficiaire: /manquant/i.test(rawBenef) ? '' : rawBenef,
        libelleDepense: formatCellString(
          pickField(r, ['Libellé Dépense', 'Libelle Depense', 'Libellé', 'Description'])
        ),
        refPiece: formatCellString(pickField(r, ['Réf. pièce', 'Ref', 'Rubrique'])),
        montant: parseOptionalNum(pickField(r, ['Montant (FCFA)', 'Montant', 'Amount', 'montant'])) ?? 0,
        mode: formatCellString(pickField(r, ['Mode', 'Mode de paiement'])) || 'Espèces',
        commentaires: formatCellString(pickField(r, ['Commentaires', 'N° pièce / chèque', 'Observations'])),
      };
    });
}

function buildChecklistFromRows(
  rows: Array<Record<string, unknown>>,
  fallbackActivityId: string
): AuditChecklistItem[] {
  return rows
    .filter((r) => formatCellString(pickField(r, ['Pièce clé', 'Piece cle', 'Document', 'document'])).length > 0)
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
        activityId:
          formatCellString(pickField(r, ['Activité ID', 'ActivityID', 'Activité'])) ||
          fallbackActivityId ||
          'GEN',
        activityLabel: formatCellString(pickField(r, ['Libellé Activité', 'Activité'])) || 'Document projet',
        document: formatCellString(pickField(r, ['Pièce clé', 'Piece cle', 'Document', 'document'])),
        status: isSigned ? status : 'À signer (p.13)',
        signed: isSigned,
        notes: formatCellString(pickField(r, ['Notes', 'Observations'])) || undefined,
      };
    });
}

function buildCommunesFromRows(rows: Array<Record<string, unknown>>): GeoCommune[] {
  return rows
    .filter((r) => formatCellString(pickField(r, ['Commune', 'Nom', 'Zone', 'Localité', 'Localite'])).length > 0)
    .map((r) => {
      const lat = parseOptionalNum(pickField(r, ['Latitude', 'Lat'])) ?? 14.7167;
      const lng = parseOptionalNum(pickField(r, ['Longitude', 'Lng', 'Lon'])) ?? -17.4677;
      const actsRaw = formatCellString(pickField(r, ['Activités', 'Activites']));
      const partnersRaw = formatCellString(pickField(r, ['Partenaires']));
      return {
        name: formatCellString(pickField(r, ['Commune', 'Nom', 'Zone', 'Localité', 'Localite'])),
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

export function buildPayloadFromManualMapping(
  basePayload: MultiSheetImportPayload,
  mapping: ManualMappingConfig
): MultiSheetImportPayload {
  const sheet = basePayload.parsedSheets.find((s) => s.name === mapping.sheetName);
  if (!sheet || !mapping.labelColumn) {
    return basePayload;
  }

  const next: MultiSheetImportPayload = {
    ...basePayload,
    extractedActivities: [],
    extractedIndicators: [],
    extractedMilestones: [],
    extractedJournal: [],
    extractedChecklist: [],
    extractedCommunes: [],
    activityStageProvidedIds: [],
    previewRows: sheet.rows.slice(0, 10),
  };

  const rows = sheet.rows.slice(0, 200);
  if (mapping.targetKind === 'activities') {
    next.extractedActivities = rows
      .filter((r) => formatCellString(r[mapping.labelColumn]).length > 0)
      .map((r, idx) => {
        const title = formatCellString(r[mapping.labelColumn]);
        const idVal =
          (mapping.idColumn && formatCellString(r[mapping.idColumn])) ||
          `IMP-${String(idx + 1).padStart(3, '0')}`;
        const zoneOrStatus = mapping.statusOrZoneColumn
          ? formatCellString(r[mapping.statusOrZoneColumn])
          : '';
        return {
          id: idVal,
          code: `A${idx + 1}`,
          title,
          shortTitle: title.slice(0, 85),
          objective: `Activité importée (${basePayload.fileName})`,
          targetDesc: 'À préciser',
          responsableAsafe:
            (mapping.ownerOrSourceColumn && formatCellString(r[mapping.ownerOrSourceColumn])) ||
            'À assigner',
          responsableTracker:
            (mapping.ownerOrSourceColumn && formatCellString(r[mapping.ownerOrSourceColumn])) ||
            'À assigner',
          statusAsafe: zoneOrStatus || 'Planifiée',
          statusTracker: zoneOrStatus || 'Planifiée',
          zones: ['Zone à préciser'],
          regionTracker: '',
          echeanceAsafe: mapping.dateColumn ? formatCellString(r[mapping.dateColumn]) : '',
          dateDebut: '',
          dateFin: mapping.dateColumn ? formatCellString(r[mapping.dateColumn]) : '',
          budgetPrevu: mapping.amountOrValueColumn
            ? parseOptionalNum(r[mapping.amountOrValueColumn])
            : null,
          budgetEngage: null,
          budgetExecute: null,
          beneficiairesPrevus: null,
          beneficiairesPrevusNote: '',
          beneficiairesTouches: null,
          livrableTracker: title,
          preuve: '',
          risques: '',
          prochaineAction: '',
          stages: {
            draftTdr: 0,
            tdrValide: 0,
            soumissionCsva: 0,
            programmation: 0,
            validation: 0,
            execution: 0,
            rapport: 0,
          },
        };
      });
  } else if (mapping.targetKind === 'indicators') {
    next.extractedIndicators = rows
      .filter((r) => formatCellString(r[mapping.labelColumn]).length > 0)
      .map((r, idx) => {
        const realized = mapping.amountOrValueColumn
          ? parseOptionalNum(r[mapping.amountOrValueColumn])
          : null;
        return {
          id:
            (mapping.idColumn && formatCellString(r[mapping.idColumn])) ||
            `IND-${String(idx + 1).padStart(2, '0')}`,
          activityId: 'GEN',
          level: 'Produit',
          label: formatCellString(r[mapping.labelColumn]),
          baseline: null,
          target: mapping.statusOrZoneColumn ? parseOptionalNum(r[mapping.statusOrZoneColumn]) : null,
          unit: '',
          realized,
          source:
            (mapping.ownerOrSourceColumn && formatCellString(r[mapping.ownerOrSourceColumn])) ||
            basePayload.fileName,
          verified: realized !== null,
        };
      });
  } else if (mapping.targetKind === 'journal') {
    next.extractedJournal = rows
      .map((r, idx) => {
        const montant = mapping.amountOrValueColumn
          ? parseOptionalNum(r[mapping.amountOrValueColumn])
          : parseOptionalNum(r[mapping.labelColumn]);
        if (montant === null) return null;
        return {
          row: idx + 1,
          date: mapping.dateColumn ? formatCellString(r[mapping.dateColumn]) : '',
          rubrique:
            (mapping.idColumn && formatCellString(r[mapping.idColumn])) || `R.${idx + 1}`,
          libelleRubrique: '',
          beneficiaire: mapping.ownerOrSourceColumn
            ? formatCellString(r[mapping.ownerOrSourceColumn])
            : '',
          libelleDepense: formatCellString(r[mapping.labelColumn]),
          refPiece: '',
          montant,
          mode: mapping.statusOrZoneColumn
            ? formatCellString(r[mapping.statusOrZoneColumn]) || 'Espèces'
            : 'Espèces',
          commentaires: '',
        };
      })
      .filter((item): item is JournalEntry => item !== null);
  } else if (mapping.targetKind === 'milestones') {
    next.extractedMilestones = rows
      .filter((r) => formatCellString(r[mapping.labelColumn]).length > 0)
      .map((r, idx) => {
        const dateText = mapping.dateColumn ? formatCellString(r[mapping.dateColumn]) : '';
        return {
          id:
            (mapping.idColumn && formatCellString(r[mapping.idColumn])) ||
            `JAL-${String(idx + 1).padStart(2, '0')}`,
          monthGroup: 'MOIS',
          activityCode: 'A1',
          label: formatCellString(r[mapping.labelColumn]).slice(0, 48),
          dateText,
          isoDate: /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? dateText : '',
          deliverable: formatCellString(r[mapping.labelColumn]),
          owner:
            (mapping.ownerOrSourceColumn && formatCellString(r[mapping.ownerOrSourceColumn])) ||
            'Équipe projet',
          zone: mapping.statusOrZoneColumn ? formatCellString(r[mapping.statusOrZoneColumn]) : '',
          mismatchMonth: false,
        };
      });
  } else if (mapping.targetKind === 'checklist') {
    next.extractedChecklist = rows
      .filter((r) => formatCellString(r[mapping.labelColumn]).length > 0)
      .map((r, idx) => {
        const statusRaw = mapping.statusOrZoneColumn
          ? formatCellString(r[mapping.statusOrZoneColumn])
          : 'Archivé';
        const isSigned = !/à signer|non|false/i.test(statusRaw);
        return {
          id:
            (mapping.idColumn && formatCellString(r[mapping.idColumn])) ||
            `CHK-${String(idx + 1).padStart(2, '0')}`,
          activityId: 'GEN',
          activityLabel:
            (mapping.ownerOrSourceColumn && formatCellString(r[mapping.ownerOrSourceColumn])) ||
            'Document projet',
          document: formatCellString(r[mapping.labelColumn]),
          status: isSigned ? 'Archivé' : 'À signer (p.13)',
          signed: isSigned,
        };
      });
  } else if (mapping.targetKind === 'communes') {
    next.extractedCommunes = rows
      .filter((r) => formatCellString(r[mapping.labelColumn]).length > 0)
      .map((r) => ({
        name: formatCellString(r[mapping.labelColumn]),
        dept: mapping.statusOrZoneColumn
          ? formatCellString(r[mapping.statusOrZoneColumn]) || 'Non précisé'
          : 'Non précisé',
        region: mapping.ownerOrSourceColumn
          ? formatCellString(r[mapping.ownerOrSourceColumn]) || 'Non précisée'
          : 'Non précisée',
        lat: 14.7167,
        lng: -17.4677,
        color: '#0D9488',
        sessionsA3: 0,
        benefF: null,
        benefH: null,
        benefPrevusNote: 'Zone importée',
        activities: [],
        partners: [],
        budgetCommune: mapping.amountOrValueColumn
          ? parseOptionalNum(r[mapping.amountOrValueColumn])
          : null,
        budgetNote: '',
      }));
  }

  return next;
}

export function parseWorkbookMultiSheet(wb: XLSX.WorkBook, fileName: string): MultiSheetImportPayload {
  const sheetNames = wb.SheetNames || [];
  const parsedSheets = sheetNames.map((name) =>
    extractSheetWithAutoHeader(wb.Sheets[name], name)
  );
  const firstSheetRows = parsedSheets[0]?.rows || [];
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
    const actSheet = parsedSheets.find((s) => s.detectedKind === 'activities');
    if (actSheet) {
      extractedActivities = buildActivitiesFromRows(actSheet.rows, fileName, activityStageProvidedIds);
    }
  }

  // 2. Indicators (GAR)
  const indSheet = parsedSheets.find((s) => s.detectedKind === 'indicators');
  const extractedIndicators = indSheet
    ? buildIndicatorsFromRows(indSheet.rows, extractedActivities[0]?.id || 'GEN')
    : [];

  // 3. Milestones
  const msSheet = parsedSheets.find((s) => s.detectedKind === 'milestones');
  const extractedMilestones = msSheet ? buildMilestonesFromRows(msSheet.rows) : [];

  // 4. Journal des Dépenses
  const jrnSheet = parsedSheets.find((s) => s.detectedKind === 'journal');
  const extractedJournal = jrnSheet ? buildJournalFromRows(jrnSheet.rows) : [];

  // 5. Checklist d'audit
  const chkSheet = parsedSheets.find((s) => s.detectedKind === 'checklist');
  const extractedChecklist = chkSheet
    ? buildChecklistFromRows(chkSheet.rows, extractedActivities[0]?.id || 'GEN')
    : [];

  // 6. Zones Géographiques
  const geoSheet = parsedSheets.find((s) => s.detectedKind === 'communes');
  const extractedCommunes = geoSheet ? buildCommunesFromRows(geoSheet.rows) : [];

  return {
    fileName,
    sheetNames,
    parsedSheets,
    extractedActivities,
    extractedIndicators,
    extractedMilestones,
    extractedJournal,
    extractedChecklist,
    extractedCommunes,
    activityStageProvidedIds,
    previewRows: firstSheetRows.slice(0, 10),
  };
}
