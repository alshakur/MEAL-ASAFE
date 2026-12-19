import { AnalysisFocus, ModuleId, RoleMode } from '../types/meal';

export type ActivityAccessLevel = 'full' | 'restricted' | 'readonly';

export interface RolePermissions {
  id: RoleMode;
  label: string;
  shortLabel: string;
  scopeBadge: string;
  summary: string;
  bannerText: string;
  visibleModules: ModuleId[];
  canCreateProjectYear: boolean;
  canImport: boolean;
  canExportRaw: boolean;
  canViewHistory: boolean;
  canRestoreHistory: boolean;
  canShowCloudSync: boolean;
  canViewContradictions: boolean;
  canUseAi: boolean;
  allowedAiFocus: AnalysisFocus[];
  activityAccess: ActivityAccessLevel;
  canEditIndicators: boolean;
  canEditGeography: boolean;
  canEditMilestones: boolean;
  canEditBudget: boolean;
  canManageChecklist: boolean;
  canSignChecklist: boolean;
}

export const ROLE_STORAGE_KEY = 'meal_dashboard_role_mode_v1';

export const ROLE_ORDER: RoleMode[] = ['me', 'direction', 'visitor'];

export const ROLE_PERMISSIONS: Record<RoleMode, RolePermissions> = {
  me: {
    id: 'me',
    label: 'Chargé S&E',
    shortLabel: 'S&E',
    scopeBadge: 'Accès complet',
    summary: 'Accès complet : saisie, import, audit, IA & historique',
    bannerText: '',
    visibleModules: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'],
    canCreateProjectYear: true,
    canImport: true,
    canExportRaw: true,
    canViewHistory: true,
    canRestoreHistory: true,
    canShowCloudSync: true,
    canViewContradictions: true,
    canUseAi: true,
    allowedAiFocus: ['executive', 'risks', 'audit'],
    activityAccess: 'full',
    canEditIndicators: true,
    canEditGeography: true,
    canEditMilestones: true,
    canEditBudget: true,
    canManageChecklist: true,
    canSignChecklist: true,
  },
  direction: {
    id: 'direction',
    label: 'Direction',
    shortLabel: 'Direction',
    scopeBadge: 'Éditeur restreint',
    summary: 'Éditeur restreint : validation statuts, risques & signatures',
    bannerText:
      'Vue Direction (éditeur restreint) : validation des statuts, risques et recommandations d’activités, signature de la checklist d’audit et synthèse IA exécutive. Import, suppression et modifications comptables/techniques réservés au Chargé S&E.',
    visibleModules: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'],
    canCreateProjectYear: false,
    canImport: false,
    canExportRaw: true,
    canViewHistory: true,
    canRestoreHistory: false,
    canShowCloudSync: true,
    canViewContradictions: true,
    canUseAi: true,
    allowedAiFocus: ['executive', 'risks'],
    activityAccess: 'restricted',
    canEditIndicators: false,
    canEditGeography: false,
    canEditMilestones: false,
    canEditBudget: false,
    canManageChecklist: false,
    canSignChecklist: true,
  },
  visitor: {
    id: 'visitor',
    label: 'Visiteur',
    shortLabel: 'Visiteur',
    scopeBadge: 'Lecture seule',
    summary: 'Lecture seule : synthèse, indicateurs, carte & rapport PDF',
    bannerText:
      'Vue Visiteur (lecture seule) : consultation des synthèses publiques, indicateurs GAR, cartographie et rapport imprimable. Les modules internes (Suivi Traker, Programmation, Budget détaillé, Audit) et toutes les actions d’édition sont masqués.',
    visibleModules: ['m1', 'm3', 'm4', 'm8'],
    canCreateProjectYear: false,
    canImport: false,
    canExportRaw: false,
    canViewHistory: false,
    canRestoreHistory: false,
    canShowCloudSync: false,
    canViewContradictions: false,
    canUseAi: false,
    allowedAiFocus: [],
    activityAccess: 'readonly',
    canEditIndicators: false,
    canEditGeography: false,
    canEditMilestones: false,
    canEditBudget: false,
    canManageChecklist: false,
    canSignChecklist: false,
  },
};

export function loadSavedRoleMode(): RoleMode {
  try {
    const raw = window.localStorage.getItem(ROLE_STORAGE_KEY);
    if (raw === 'me' || raw === 'direction' || raw === 'visitor') {
      return raw;
    }
  } catch {
    // Ignore storage access errors in restricted iframe contexts.
  }
  return 'me';
}

export function saveRoleMode(role: RoleMode): void {
  try {
    window.localStorage.setItem(ROLE_STORAGE_KEY, role);
  } catch {
    // Ignore storage access errors.
  }
}
