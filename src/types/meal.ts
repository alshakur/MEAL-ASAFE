export interface ActivityStages {
  draftTdr: number;
  tdrValide: number;
  soumissionCsva: number;
  programmation: number;
  validation: number;
  execution: number;
  rapport: number;
}

export interface Activity {
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  objective: string;
  targetDesc: string;
  responsableAsafe: string;
  responsableTracker: string;
  statusAsafe: string;
  statusTracker: string;
  zones: string[];
  regionTracker: string;
  echeanceAsafe: string;
  dateDebut: string;
  dateFin: string;
  budgetPrevu: number | null;
  budgetEngage: number | null;
  budgetExecute: number | null;
  beneficiairesPrevus: number | null;
  beneficiairesPrevusNote: string;
  beneficiairesTouches: number | null;
  livrableTracker: string;
  preuve: string;
  risques: string;
  prochaineAction: string;
  stages: ActivityStages;
  communeAssignee?: string;
}

export type GarLevel = 'Activité' | 'Produit' | 'Résultat' | 'Effet / Impact';

export interface Indicator {
  id: string;
  activityId: string;
  level: GarLevel;
  label: string;
  baseline: number | null;
  target: number | null;
  unit: string;
  realized: number | null;
  source: string;
  verified: boolean;
}

export interface SchoolSession {
  n: string;
  date: string;
  etab: string;
  commune: string;
  g10_14: number;
  g15_18: number;
  g19_24: number;
  garcons: number;
  f10_14: number;
  f15_18: number;
  f19_24: number;
  filles: number;
  total: number;
  statut: string;
}

export interface JournalEntry {
  row: number;
  date: string;
  rubrique: string;
  libelleRubrique: string;
  beneficiaire: string;
  libelleDepense: string;
  refPiece: string;
  montant: number;
  mode: string;
  commentaires: string;
}

export interface StaffCostLine {
  code: string;
  label: string;
  budgetPrevu: number;
  budgetExecute: number;
  note: string;
}

export interface StaffCost {
  budgetPrevu: number;
  budgetExecute: number;
  lines: StaffCostLine[];
}

export interface Milestone {
  id: string;
  monthGroup: string;
  activityCode: string;
  label: string;
  dateText: string;
  isoDate: string;
  deliverable: string;
  owner: string;
  zone: string;
  mismatchMonth: boolean;
}

export interface AuditChecklistItem {
  id: string;
  activityId: string;
  activityLabel: string;
  document: string;
  status: 'Archivé' | 'Vérifié' | 'Complet / Joint' | 'À signer (p.13)';
  signed: boolean;
  notes?: string;
}

export interface DatasetMeta {
  sourceName: string;
  importedAt: string;
  version: string;
}

export interface MealDataset {
  meta: DatasetMeta;
  activities: Activity[];
  indicators: Indicator[];
  schoolSessions: SchoolSession[];
  journalEntries: JournalEntry[];
  staffCost: StaffCost;
  milestones: Milestone[];
  auditChecklist: AuditChecklistItem[];
  customCommunes?: GeoCommune[];
}

export interface GeoCommune {
  name: string;
  dept: string;
  region: string;
  lat: number;
  lng: number;
  color: string;
  sessionsA3: number;
  benefF: number | null;
  benefH: number | null;
  benefPrevusNote: string;
  activities: string[];
  partners: string[];
  budgetCommune: number | null;
  budgetNote: string;
}

export interface GeoSite {
  name: string;
  commune: string;
  dept: string;
  region: string;
  lat: number;
  lng: number;
  activity: string;
  detail: string;
}

export type AuditSeverity = 'Critique' | 'Majeure' | 'Mineure';
export type AuditPolicyMode = 'standard' | 'reinforced';

export interface AuditAnomaly {
  id: string;
  category: string;
  severity: AuditSeverity;
  target: string;
  source: string;
  detail: string;
  financialExposure?: number;
  actionHint?: string;
}

export interface AuditResult {
  anomalies: AuditAnomaly[];
  completenessScore: number;
  qualityScore: number;
  totalPenalty: number;
  criticalCount: number;
  majorCount: number;
  minorCount: number;
  totalRequiredFields: number;
  filledValidFields: number;
}

export interface HistoryVersion {
  versionId: string;
  timestamp: string;
  sourceName: string;
  activitiesCount: number;
  snapshot: MealDataset;
}

export type ModuleId = 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7' | 'm8';
export type RoleMode = 'me' | 'direction' | 'visitor';
export type AnalysisFocus = 'executive' | 'risks' | 'audit';

export interface GlobalFilters {
  region: string;
  dept: string;
  zone: string;
  activityId: string;
  period: string;
}

export interface ProjectYearData {
  year: number;
  referenceDate: string;
  dataset: MealDataset;
  history: HistoryVersion[];
}

export interface MealProject {
  id: string;
  name: string;
  code: string;
  organization: string;
  country: string;
  description?: string;
  years: Record<number, ProjectYearData>;
  availableYears: number[];
}

