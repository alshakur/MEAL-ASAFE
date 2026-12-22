import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Compass,
  Download,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderPlus,
  History,
  Info,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Moon,
  PlusCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Target,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  auth,
  registerWithEmailPassword,
  signInWithEmailPassword,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  ensureUserWorkspace,
  loadCloudPortfolio,
  resetCloudSessionCaches,
  saveHistoryVersionToCloud,
  saveProjectMetadataToCloud,
  saveYearDatasetToCloud,
  subscribeToActiveYearCloud,
  uploadPortfolioToCloud,
} from './services/cloudSync';
import {
  buildInitialPortfolio,
  cloneDatasetForNewYear,
  createEmptyDataset,
  INITIAL_WORKBOOK_DATA,
  OFFICIAL_GEO_COMMUNES,
  PORTFOLIO_STORAGE_KEY,
  REFERENCE_DATE,
  STORAGE_KEY,
} from './data/initialWorkbookData';
import {
  Activity,
  AuditChecklistItem,
  AuditPolicyMode,
  GeoCommune,
  GlobalFilters,
  HistoryVersion,
  Indicator,
  JournalEntry,
  MealDataset,
  MealProject,
  Milestone,
  ModuleId,
  ProjectYearData,
  RoleMode,
} from './types/meal';
import { computeMetrics, formatDateFr } from './utils/auditEngine';
import { downloadCsvTemplate, downloadExcelTemplate, exportToCsv, exportToExcel } from './utils/exportUtils';
import { ROLE_PERMISSIONS } from './utils/permissions';
import { readWorkbookFromFile } from './utils/workbookParser';
import { resolveApiUrl } from './utils/api';
import { AuthSession, LoginPage } from './components/LoginPage';
import { Module1Strategic } from './components/modules/Module1Strategic';
import { Module2Performance } from './components/modules/Module2Performance';
import { Module3Indicators } from './components/modules/Module3Indicators';
import { Module4Geography } from './components/modules/Module4Geography';
import { Module5Operational } from './components/modules/Module5Operational';
import { Module6Budget } from './components/modules/Module6Budget';
import { Module7Quality } from './components/modules/Module7Quality';
import { Module8Analysis } from './components/modules/Module8Analysis';
import {
  HistoryModal,
  ImportModal,
  NewActivityModal,
  NewProjectModal,
  NewYearModal,
  OfflineHelpModal,
  parseWorkbookToActivities,
  ReportModal,
} from './components/Modals';

const MODULE_META: Array<{ id: ModuleId; num: string; label: string; title: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'm1', num: '01', label: 'Vue Stratégique', title: 'Vue Stratégique & Synthèse', icon: LayoutDashboard },
  { id: 'm2', num: '02', label: 'Performance Activités', title: 'Performance par Activité', icon: ClipboardCheck },
  { id: 'm3', num: '03', label: 'Indicateurs GAR', title: 'Suivi des Indicateurs GAR', icon: Target },
  { id: 'm4', num: '04', label: 'Analyse Géographique', title: 'Cartographie & Zones d’Intervention', icon: MapPin },
  { id: 'm5', num: '05', label: 'Suivi Opérationnel', title: 'Chronogramme & Jalons Opérationnels', icon: CalendarClock },
  { id: 'm6', num: '06', label: 'Suivi Budgétaire', title: 'Exécution Budgétaire & Journal SUA', icon: Wallet },
  { id: 'm7', num: '07', label: 'Qualité & Redevabilité', title: 'Audit Qualité & Redevabilité', icon: ShieldAlert },
  { id: 'm8', num: '08', label: 'Analyse & Recommandations', title: 'Analyse Décisionnelle & Perspectives', icon: Compass },
];

interface PortfolioBootState {
  projects: MealProject[];
  activeProjectId: string;
  activeYear: number;
}

function loadInitialPortfolio(): PortfolioBootState {
  try {
    const rawPortfolio = localStorage.getItem(PORTFOLIO_STORAGE_KEY);
    if (rawPortfolio) {
      const parsed = JSON.parse(rawPortfolio);
      if (Array.isArray(parsed?.projects) && parsed.projects.length > 0) {
        const projects: MealProject[] = parsed.projects;
        const activeProject = projects.find((p) => p.id === parsed.activeProjectId) || projects[0];
        const activeYear =
          typeof parsed.activeYear === 'number' && activeProject.years[parsed.activeYear]
            ? parsed.activeYear
            : activeProject.availableYears[0];
        return { projects, activeProjectId: activeProject.id, activeYear };
      }
    }

    const legacyRaw = localStorage.getItem(STORAGE_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (parsed?.dataset && Array.isArray(parsed.dataset.activities)) {
        const migratedDataset: MealDataset = {
          ...INITIAL_WORKBOOK_DATA,
          ...parsed.dataset,
          auditChecklist: parsed.dataset.auditChecklist || INITIAL_WORKBOOK_DATA.auditChecklist,
        };
        const migratedHistory: HistoryVersion[] =
          Array.isArray(parsed.history) && parsed.history.length > 0
            ? parsed.history
            : [
                {
                  versionId: 'v1.0',
                  timestamp: migratedDataset.meta.importedAt,
                  sourceName: migratedDataset.meta.sourceName,
                  activitiesCount: migratedDataset.activities.length,
                  snapshot: JSON.parse(JSON.stringify(migratedDataset)),
                },
              ];
        const projects = buildInitialPortfolio(migratedDataset, migratedHistory);
        return { projects, activeProjectId: projects[0].id, activeYear: 2026 };
      }
    }
  } catch {
    // Ignore storage read error
  }

  const projects = buildInitialPortfolio();
  return { projects, activeProjectId: projects[0].id, activeYear: 2026 };
}

export default function App() {
  const boot = useMemo(() => loadInitialPortfolio(), []);
  const [projects, setProjects] = useState<MealProject[]>(boot.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(boot.activeProjectId);
  const [activeYear, setActiveYear] = useState<number>(boot.activeYear);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const activeYearData: ProjectYearData = useMemo(() => {
    return (
      activeProject.years[activeYear] ||
      activeProject.years[activeProject.availableYears[0]] || {
        year: activeYear,
        referenceDate: REFERENCE_DATE,
        dataset: createEmptyDataset(activeProject.name, activeYear),
        history: [],
      }
    );
  }, [activeProject, activeYear]);

  const dataset = activeYearData.dataset;
  const history = activeYearData.history;
  const referenceDate = activeYearData.referenceDate;

  const [currentModule, setCurrentModule] = useState<ModuleId>('m1');
  // Session token is kept strictly in React memory (never localStorage/sessionStorage)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const roleMode: RoleMode = authSession?.role ?? 'visitor';
  const [policyMode, setPolicyMode] = useState<AuditPolicyMode>('reinforced');
  const [selectedActivityId, setSelectedActivityId] = useState<string>(dataset.activities[0]?.id || 'VE-001');
  const [filters, setFilters] = useState<GlobalFilters>({
    region: 'ALL',
    dept: 'ALL',
    zone: 'ALL',
    activityId: 'ALL',
    period: 'ALL',
  });

  const [darkMode, setDarkMode] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<ReturnType<typeof parseWorkbookToActivities> | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [newActivityOpen, setNewActivityOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newYearOpen, setNewYearOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const perms = ROLE_PERMISSIONS[roleMode];
  const visibleModuleMeta = useMemo(
    () => MODULE_META.filter((m) => perms.visibleModules.includes(m.id)),
    [perms]
  );

  const handleLogoutSession = useCallback(
    async (reason?: string) => {
      const activeToken = authSession?.token;
      setAuthSession(null);
      setSidebarOpen(false);
      setExportMenuOpen(false);
      setImportOpen(false);
      setPendingPayload(null);
      setHistoryOpen(false);
      setReportOpen(false);
      setNewActivityOpen(false);
      setNewProjectOpen(false);
      setNewYearOpen(false);
      setDragOver(false);
      setCurrentModule('m1');
      if (reason) {
        setToastMsg(reason);
      }
      if (activeToken) {
        try {
          await fetch(resolveApiUrl('/api/auth/logout'), {
            method: 'POST',
            headers: { Authorization: `Bearer ${activeToken}` },
          });
        } catch {
          // Ignore network errors during logout cleanup
        }
      }
    },
    [authSession?.token]
  );

  useEffect(() => {
    if (!authSession?.expiresAt) return;
    const remainingMs = authSession.expiresAt - Date.now();
    if (remainingMs <= 0) {
      void handleLogoutSession('Session expirée. Veuillez vous reconnecter.');
      return;
    }
    const timer = window.setTimeout(() => {
      void handleLogoutSession('Session expirée. Veuillez vous reconnecter.');
    }, remainingMs);
    return () => window.clearTimeout(timer);
  }, [authSession, handleLogoutSession]);

  useEffect(() => {
    if (!perms.visibleModules.includes(currentModule)) {
      setCurrentModule('m1');
    }
    if (!perms.canImport) {
      setImportOpen(false);
      setPendingPayload(null);
      setDragOver(false);
    }
    if (!perms.canCreateProjectYear) {
      setNewProjectOpen(false);
      setNewYearOpen(false);
    }
    if (perms.activityAccess !== 'full') {
      setNewActivityOpen(false);
    }
    if (!perms.canViewHistory) {
      setHistoryOpen(false);
    }
  }, [roleMode, perms, currentModule]);

  // Firebase Auth & Cloud Sync state
  const [authReady, setAuthReady] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cloudFatalError, setCloudFatalError] = useState<Error | null>(null);
  const lastCloudSnapshotRef = useRef<string>('');
  const syncTimerRef = useRef<number | null>(null);
  const latestStateRef = useRef({ projects, activeProjectId, activeYear, activeYearData });
  latestStateRef.current = { projects, activeProjectId, activeYear, activeYearData };

  if (cloudFatalError) {
    throw cloudFatalError;
  }

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3400);
    return () => clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportMenuOpen]);

  const persistPortfolio = useCallback((nextProjects: MealProject[], nextProjId: string, nextYear: number) => {
    try {
      const sanitized = nextProjects.map((p) => {
        const nextYears: Record<number, ProjectYearData> = {};
        for (const yrKey of Object.keys(p.years)) {
          const yr = Number(yrKey);
          const yd = p.years[yr];
          nextYears[yr] = {
            ...yd,
            history: yd.history.slice(0, 10),
          };
        }
        return { ...p, years: nextYears };
      });
      localStorage.setItem(
        PORTFOLIO_STORAGE_KEY,
        JSON.stringify({
          projects: sanitized,
          activeProjectId: nextProjId,
          activeYear: nextYear,
        })
      );
    } catch {
      notify('Attention : capacité de stockage navigateur atteinte.');
    }
  }, [notify]);

  const computeYearFingerprint = (projId: string, yr: number, refDate: string, ds: MealDataset) =>
    `${projId}|${yr}|${refDate}|${JSON.stringify(ds)}`;

  // Monitor Firebase Auth state & hydrate/merge cloud portfolio on sign-in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthReady(true);

      if (user && !user.emailVerified) {
        setCloudUser(null);
        setCloudHydrated(false);
        setSyncStatus('local');
        setLastSyncedAt(null);
        resetCloudSessionCaches();
        return;
      }

      setCloudUser(user);
      if (!user) {
        setCloudHydrated(false);
        setSyncStatus('local');
        setLastSyncedAt(null);
        resetCloudSessionCaches();
        return;
      }

      setSyncStatus('syncing');
      setCloudHydrated(false);
      const displayName = user.displayName || user.email?.split('@')[0] || 'Utilisateur MEAL';

      try {
        const remote = await loadCloudPortfolio(user.uid);
        if (remote.projects.length === 0) {
          const snap = latestStateRef.current;
          // First-time cloud setup: push latest local portfolio (including edits made before login)
          await uploadPortfolioToCloud(
            user.uid,
            displayName,
            snap.projects,
            snap.activeProjectId,
            snap.activeYear
          );
          lastCloudSnapshotRef.current = computeYearFingerprint(
            snap.activeProjectId,
            snap.activeYear,
            snap.activeYearData.referenceDate,
            snap.activeYearData.dataset
          );
          setSyncStatus('synced');
          setLastSyncedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
          setCloudHydrated(true);
          notify('Portefeuille initial sauvegardé dans le cloud.');
        } else {
          const resolvedProj =
            remote.projects.find((p) => p.id === remote.workspace?.activeProjectId) || remote.projects[0];
          const resolvedYear =
            remote.workspace?.activeYear && resolvedProj.years[remote.workspace.activeYear]
              ? remote.workspace.activeYear
              : resolvedProj.availableYears[0];
          const resolvedYearData = resolvedProj.years[resolvedYear];
          if (resolvedYearData) {
            lastCloudSnapshotRef.current = computeYearFingerprint(
              resolvedProj.id,
              resolvedYear,
              resolvedYearData.referenceDate,
              resolvedYearData.dataset
            );
          }
          setProjects(remote.projects);
          setActiveProjectId(resolvedProj.id);
          setActiveYear(resolvedYear);
          setSelectedActivityId(resolvedYearData?.dataset.activities[0]?.id || '');
          persistPortfolio(remote.projects, resolvedProj.id, resolvedYear);
          setSyncStatus('synced');
          setLastSyncedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
          setCloudHydrated(true);
          notify(`Espace cloud chargé (${remote.projects.length} projet${remote.projects.length > 1 ? 's' : ''}).`);
        }
      } catch (err) {
        setSyncStatus('error');
        setCloudFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return () => unsubscribe();
  }, [notify, persistPortfolio]);

  // Live multi-device listener for the active project & year (gated on authReady + cloudHydrated)
  useEffect(() => {
    if (!authReady || !cloudUser || !cloudHydrated) return;

    const unsubscribe = subscribeToActiveYearCloud(
      cloudUser.uid,
      activeProject.id,
      activeYearData.year,
      (remoteYear) => {
        const remoteKey = computeYearFingerprint(
          activeProject.id,
          activeYearData.year,
          remoteYear.referenceDate,
          remoteYear.dataset
        );
        if (remoteKey === lastCloudSnapshotRef.current) return;

        lastCloudSnapshotRef.current = remoteKey;
        setProjects((prev) => {
          const updated = prev.map((p) => {
            if (p.id !== activeProject.id) return p;
            const existingYr = p.years[activeYearData.year];
            if (!existingYr) return p;
            return {
              ...p,
              years: {
                ...p.years,
                [activeYearData.year]: {
                  ...existingYr,
                  referenceDate: remoteYear.referenceDate,
                  dataset: remoteYear.dataset,
                },
              },
            };
          });
          persistPortfolio(updated, activeProject.id, activeYearData.year);
          return updated;
        });
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      }
    );

    return () => unsubscribe();
  }, [authReady, cloudUser, cloudHydrated, activeProject.id, activeYearData.year, persistPortfolio]);

  // Debounced auto-sync to Firestore on active dataset changes
  useEffect(() => {
    if (!authReady || !cloudUser || !cloudHydrated) return;

    const currentKey = computeYearFingerprint(
      activeProject.id,
      activeYearData.year,
      activeYearData.referenceDate,
      activeYearData.dataset
    );
    if (currentKey === lastCloudSnapshotRef.current) return;

    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }

    setSyncStatus('syncing');
    const targetProject = activeProject;
    const targetYearData = activeYearData;
    const displayName = cloudUser.displayName || cloudUser.email?.split('@')[0] || 'Utilisateur MEAL';

    syncTimerRef.current = window.setTimeout(async () => {
      try {
        await saveYearDatasetToCloud(cloudUser.uid, displayName, targetProject, targetYearData);
        if (targetYearData.history.length > 0) {
          await saveHistoryVersionToCloud(
            cloudUser.uid,
            displayName,
            targetProject,
            targetYearData,
            targetYearData.history[0]
          );
        }
        lastCloudSnapshotRef.current = currentKey;
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      } catch (err) {
        setSyncStatus('error');
        setCloudFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    }, 1100);

    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [authReady, cloudUser, cloudHydrated, activeProject, activeYearData]);

  const handleCloudSignIn = async () => {
    try {
      setSyncStatus('syncing');
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setSyncStatus(cloudUser ? 'synced' : 'local');
        notify('Connexion cloud annulée.');
        return;
      }
      setSyncStatus('error');
      notify(`Échec de connexion Google : ${(err as Error).message}`);
    }
  };

  const handleCloudEmailSignIn = async (email: string, password: string) => {
    try {
      setSyncStatus('syncing');
      await signInWithEmailPassword(email, password);
    } catch (err) {
      setSyncStatus('local');
      throw err;
    }
  };

  const handleCloudRegister = async (email: string, password: string) => {
    try {
      setSyncStatus('syncing');
      await registerWithEmailPassword(email, password);
      setSyncStatus('local');
    } catch (err) {
      setSyncStatus('local');
      throw err;
    }
  };

  const handleCloudSignOut = async () => {
    try {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      await signOutUser();
      notify('Déconnecté du cloud. Les modifications restent enregistrées localement.');
    } catch (err) {
      notify(`Erreur de déconnexion : ${(err as Error).message}`);
    }
  };

  const handleManualCloudSync = async () => {
    if (!cloudUser) {
      await handleCloudSignIn();
      return;
    }
    const displayName = cloudUser.displayName || cloudUser.email?.split('@')[0] || 'Utilisateur MEAL';
    try {
      setSyncStatus('syncing');
      const remote = await loadCloudPortfolio(cloudUser.uid);
      const localById = new Map(projects.map((p) => [p.id, p]));
      const mergedProjects: MealProject[] = [...projects];
      for (const rp of remote.projects) {
        if (!localById.has(rp.id)) {
          mergedProjects.push(rp);
        }
      }
      if (mergedProjects.length !== projects.length) {
        setProjects(mergedProjects);
        persistPortfolio(mergedProjects, activeProject.id, activeYearData.year);
      }
      await uploadPortfolioToCloud(
        cloudUser.uid,
        displayName,
        mergedProjects,
        activeProject.id,
        activeYearData.year
      );
      lastCloudSnapshotRef.current = computeYearFingerprint(
        activeProject.id,
        activeYearData.year,
        activeYearData.referenceDate,
        activeYearData.dataset
      );
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      notify('Synchronisation cloud complète effectuée.');
    } catch (err) {
      setSyncStatus('error');
      setCloudFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const updateActiveYearState = (nextDataset: MealDataset, nextHistory: HistoryVersion[] = history) => {
    const nextProjects = projects.map((p) => {
      if (p.id !== activeProject.id) return p;
      return {
        ...p,
        years: {
          ...p.years,
          [activeYearData.year]: {
            ...activeYearData,
            dataset: nextDataset,
            history: nextHistory,
          },
        },
      };
    });
    setProjects(nextProjects);
    persistPortfolio(nextProjects, activeProject.id, activeYearData.year);
  };

  const handleSelectProject = (newProjId: string) => {
    const target = projects.find((p) => p.id === newProjId);
    if (!target) return;
    const targetYear = Math.max(...target.availableYears);
    const targetActs = target.years[targetYear]?.dataset.activities || [];
    setActiveProjectId(target.id);
    setActiveYear(targetYear);
    setFilters({ region: 'ALL', dept: 'ALL', zone: 'ALL', activityId: 'ALL', period: 'ALL' });
    setSelectedActivityId(targetActs[0]?.id || '');
    persistPortfolio(projects, target.id, targetYear);
    if (cloudUser && cloudHydrated) {
      const targetYd = target.years[targetYear];
      if (targetYd) {
        lastCloudSnapshotRef.current = computeYearFingerprint(
          target.id,
          targetYear,
          targetYd.referenceDate,
          targetYd.dataset
        );
      }
      const displayName = cloudUser.displayName || cloudUser.email?.split('@')[0] || 'Utilisateur MEAL';
      void ensureUserWorkspace(cloudUser.uid, displayName, target.id, targetYear).catch((err) =>
        setCloudFatalError(err instanceof Error ? err : new Error(String(err)))
      );
    }
    notify(`Projet actif : ${target.name} (${targetYear}).`);
  };

  const handleSelectYear = (newYear: number) => {
    if (!activeProject.years[newYear]) return;
    const targetActs = activeProject.years[newYear].dataset.activities || [];
    setActiveYear(newYear);
    setFilters({ region: 'ALL', dept: 'ALL', zone: 'ALL', activityId: 'ALL', period: 'ALL' });
    setSelectedActivityId(targetActs[0]?.id || '');
    persistPortfolio(projects, activeProject.id, newYear);
    if (cloudUser && cloudHydrated) {
      const targetYd = activeProject.years[newYear];
      lastCloudSnapshotRef.current = computeYearFingerprint(
        activeProject.id,
        newYear,
        targetYd.referenceDate,
        targetYd.dataset
      );
      const displayName = cloudUser.displayName || cloudUser.email?.split('@')[0] || 'Utilisateur MEAL';
      void ensureUserWorkspace(cloudUser.uid, displayName, activeProject.id, newYear).catch((err) =>
        setCloudFatalError(err instanceof Error ? err : new Error(String(err)))
      );
    }
    notify(`Exercice ${newYear} chargé pour ${activeProject.name}.`);
  };

  const handleCreateProject = (payload: {
    name: string;
    code: string;
    organization: string;
    country: string;
    year: number;
    description: string;
    templateMode: 'empty' | 'clone_active';
  }) => {
    const slug = payload.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const newId = `proj-${slug || 'meal'}-${Date.now().toString(36)}`;
    const newDataset =
      payload.templateMode === 'clone_active'
        ? cloneDatasetForNewYear(dataset, payload.name, payload.year, true)
        : createEmptyDataset(payload.name, payload.year);
    const initialHistory: HistoryVersion[] = [
      {
        versionId: 'v1.0',
        timestamp: newDataset.meta.importedAt,
        sourceName:
          payload.templateMode === 'clone_active'
            ? `Création depuis trame ${activeProject.name}`
            : `Création vierge (${payload.year})`,
        activitiesCount: newDataset.activities.length,
        snapshot: JSON.parse(JSON.stringify(newDataset)),
      },
    ];
    const newProject: MealProject = {
      id: newId,
      name: payload.name,
      code: payload.code,
      organization: payload.organization,
      country: payload.country,
      description: payload.description,
      availableYears: [payload.year],
      years: {
        [payload.year]: {
          year: payload.year,
          referenceDate: `${payload.year}-12-31`,
          dataset: newDataset,
          history: initialHistory,
        },
      },
    };
    const nextProjects = [...projects, newProject];
    setProjects(nextProjects);
    setActiveProjectId(newProject.id);
    setActiveYear(payload.year);
    setFilters({ region: 'ALL', dept: 'ALL', zone: 'ALL', activityId: 'ALL', period: 'ALL' });
    setSelectedActivityId(newDataset.activities[0]?.id || '');
    setCurrentModule('m1');
    persistPortfolio(nextProjects, newProject.id, payload.year);
    if (cloudUser && cloudHydrated) {
      const displayName = cloudUser.displayName || cloudUser.email?.split('@')[0] || 'Utilisateur MEAL';
      const newYd = newProject.years[payload.year];
      lastCloudSnapshotRef.current = computeYearFingerprint(
        newProject.id,
        payload.year,
        newYd.referenceDate,
        newYd.dataset
      );
      setSyncStatus('syncing');
      void (async () => {
        try {
          await saveProjectMetadataToCloud(cloudUser.uid, displayName, newProject, payload.year);
          await saveYearDatasetToCloud(cloudUser.uid, displayName, newProject, newYd);
          await saveHistoryVersionToCloud(cloudUser.uid, displayName, newProject, newYd, initialHistory[0]);
          await ensureUserWorkspace(cloudUser.uid, displayName, newProject.id, payload.year);
          setSyncStatus('synced');
          setLastSyncedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
        } catch (err) {
          setSyncStatus('error');
          setCloudFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      })();
    }
    notify(`Nouveau projet « ${newProject.name} » (${payload.year}) créé.`);
  };

  const handleCreateYear = (payload: {
    projectId: string;
    year: number;
    referenceDate: string;
    initMode: 'rollover_reset' | 'empty' | 'clone_full';
    sourceYear?: number;
  }) => {
    const targetProj = projects.find((p) => p.id === payload.projectId);
    if (!targetProj) return;
    const srcYear = payload.sourceYear ?? targetProj.availableYears[0];
    const srcData = targetProj.years[srcYear]?.dataset;

    let nextDataset: MealDataset;
    let sourceLabel = `Initialisation vierge (${payload.year})`;
    if (payload.initMode === 'empty' || !srcData) {
      nextDataset = createEmptyDataset(targetProj.name, payload.year);
    } else if (payload.initMode === 'rollover_reset') {
      nextDataset = cloneDatasetForNewYear(srcData, targetProj.name, payload.year, true);
      sourceLabel = `Reconduction trame ${srcYear} → ${payload.year}`;
    } else {
      nextDataset = cloneDatasetForNewYear(srcData, targetProj.name, payload.year, false);
      sourceLabel = `Clonage complet ${srcYear} → ${payload.year}`;
    }

    const nextHistory: HistoryVersion[] = [
      {
        versionId: 'v1.0',
        timestamp: nextDataset.meta.importedAt,
        sourceName: sourceLabel,
        activitiesCount: nextDataset.activities.length,
        snapshot: JSON.parse(JSON.stringify(nextDataset)),
      },
    ];

    const nextProjects = projects.map((p) => {
      if (p.id !== targetProj.id) return p;
      const availableYears = [...p.availableYears, payload.year].sort((a, b) => a - b);
      return {
        ...p,
        availableYears,
        years: {
          ...p.years,
          [payload.year]: {
            year: payload.year,
            referenceDate: payload.referenceDate,
            dataset: nextDataset,
            history: nextHistory,
          },
        },
      };
    });

    setProjects(nextProjects);
    setActiveProjectId(targetProj.id);
    setActiveYear(payload.year);
    setFilters({ region: 'ALL', dept: 'ALL', zone: 'ALL', activityId: 'ALL', period: 'ALL' });
    setSelectedActivityId(nextDataset.activities[0]?.id || '');
    setCurrentModule('m1');
    persistPortfolio(nextProjects, targetProj.id, payload.year);
    if (cloudUser && cloudHydrated) {
      const updatedProj = nextProjects.find((p) => p.id === targetProj.id);
      const addedYd = updatedProj?.years[payload.year];
      if (updatedProj && addedYd) {
        const displayName = cloudUser.displayName || cloudUser.email?.split('@')[0] || 'Utilisateur MEAL';
        lastCloudSnapshotRef.current = computeYearFingerprint(
          updatedProj.id,
          payload.year,
          addedYd.referenceDate,
          addedYd.dataset
        );
        setSyncStatus('syncing');
        void (async () => {
          try {
            await saveProjectMetadataToCloud(cloudUser.uid, displayName, updatedProj, payload.year);
            await saveYearDatasetToCloud(cloudUser.uid, displayName, updatedProj, addedYd);
            await saveHistoryVersionToCloud(cloudUser.uid, displayName, updatedProj, addedYd, nextHistory[0]);
            await ensureUserWorkspace(cloudUser.uid, displayName, updatedProj.id, payload.year);
            setSyncStatus('synced');
            setLastSyncedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
          } catch (err) {
            setSyncStatus('error');
            setCloudFatalError(err instanceof Error ? err : new Error(String(err)));
          }
        })();
      }
    }
    notify(`Exercice ${payload.year} ajouté au projet « ${targetProj.name} ».`);
  };

  const metrics = useMemo(
    () => computeMetrics(dataset, filters, policyMode, referenceDate),
    [dataset, filters, policyMode, referenceDate]
  );

  const activeGeoSource = useMemo(
    () => (dataset.customCommunes !== undefined ? dataset.customCommunes : OFFICIAL_GEO_COMMUNES),
    [dataset.customCommunes]
  );

  const regions = useMemo(() => Array.from(new Set(activeGeoSource.map((c) => c.region))), [activeGeoSource]);
  const depts = useMemo(
    () =>
      Array.from(
        new Set(
          activeGeoSource.filter((c) => filters.region === 'ALL' || c.region === filters.region).map((c) => c.dept)
        )
      ),
    [activeGeoSource, filters.region]
  );
  const communes = useMemo(
    () =>
      activeGeoSource
        .filter(
          (c) => (filters.region === 'ALL' || c.region === filters.region) && (filters.dept === 'ALL' || c.dept === filters.dept)
        )
        .map((c) => c.name),
    [activeGeoSource, filters.region, filters.dept]
  );

  const contradictions = metrics.audit.anomalies.filter((a) => a.category === 'Progression incohérente');
  const overdueAsafe = metrics.acts.filter(
    (a) => /^\d{4}-\d{2}-\d{2}$/.test(a.echeanceAsafe) && a.echeanceAsafe < referenceDate && /planifiée|conception|préparation/i.test(a.statusAsafe)
  ).length;
  const overdueMilestones = metrics.milestones.filter((ms) => ms.isoDate < referenceDate).length;
  const navAlertCount = overdueAsafe + overdueMilestones;
  const forumSigned = Boolean(dataset.auditChecklist.find((c) => c.id === 'CHK-03')?.signed);

  const handleQuickFile = async (file: File) => {
    if (!perms.canImport) {
      notify('Import réservé au Chargé S&E.');
      return;
    }
    try {
      const wb = await readWorkbookFromFile(file);
      const payload = parseWorkbookToActivities(wb, file.name);
      const totalRecognized =
        payload.extractedActivities.length +
        payload.extractedIndicators.length +
        payload.extractedMilestones.length +
        payload.extractedJournal.length +
        payload.extractedChecklist.length +
        payload.extractedCommunes.length;

      if (totalRecognized > 0) {
        handleConfirmImport(payload, 'merge');
      } else {
        setPendingPayload(payload);
        setImportOpen(true);
        notify('Aucune donnée MEAL reconnue automatiquement — vérifiez les colonnes dans la fenêtre d’import.');
      }
    } catch (err) {
      notify(`Erreur de lecture (${file.name}) : ${(err as Error).message}`);
    }
  };

  const handleConfirmImport = (payload: ReturnType<typeof parseWorkbookToActivities>, mode: 'merge' | 'replace') => {
    if (!perms.canImport) {
      notify('Import réservé au Chargé S&E.');
      return;
    }
    try {
      const nextVer = `v${history.length + 1}.0`;
      const nextDataset: MealDataset = JSON.parse(JSON.stringify(dataset));
      nextDataset.meta = {
        sourceName: payload.fileName,
        importedAt: new Date().toISOString(),
        version: nextVer,
      };

      const pickNonEmpty = (incoming: string | undefined, fallback: string | undefined): string =>
        incoming && incoming.trim().length > 0 ? incoming : fallback || '';

      const stageProvidedSet = new Set(payload.activityStageProvidedIds || []);

      if (payload.extractedActivities.length > 0) {
        if (mode === 'replace') {
          nextDataset.activities = payload.extractedActivities.map((imp) => ({
            ...imp,
            objective: imp.objective || `Activité importée (${payload.fileName})`,
            targetDesc: imp.targetDesc || 'À préciser',
            responsableAsafe: imp.responsableAsafe || 'À assigner',
            responsableTracker: imp.responsableTracker || 'À assigner',
            statusAsafe: imp.statusAsafe || 'Planifiée',
            statusTracker: imp.statusTracker || 'Planifiée',
            zones: Array.isArray(imp.zones) && imp.zones.length > 0 ? imp.zones : ['Zone à préciser'],
            livrableTracker: imp.livrableTracker || imp.title,
          }));
        } else {
          const byId = new Map(nextDataset.activities.map((a) => [a.id, a]));
          const idByCode = new Map(
            nextDataset.activities
              .filter((a) => String(a.code || '').trim().length > 0)
              .map((a) => [String(a.code || '').trim().toLowerCase(), a.id])
          );
          payload.extractedActivities.forEach((imp) => {
            const codeKey = String(imp.code || '').trim().toLowerCase();
            const matchedId = byId.has(imp.id)
              ? imp.id
              : codeKey
              ? idByCode.get(codeKey)
              : undefined;
            const prev = matchedId ? byId.get(matchedId) : undefined;
          if (prev) {
            const hasStages = stageProvidedSet.has(imp.id);
            byId.set(prev.id, {
              ...prev,
              code: pickNonEmpty(imp.code, prev.code),
              title: pickNonEmpty(imp.title, prev.title),
              shortTitle: pickNonEmpty(imp.shortTitle, prev.shortTitle),
              objective: pickNonEmpty(imp.objective, prev.objective),
              targetDesc: pickNonEmpty(imp.targetDesc, prev.targetDesc),
              responsableAsafe: pickNonEmpty(imp.responsableAsafe, prev.responsableAsafe),
              responsableTracker: pickNonEmpty(imp.responsableTracker, prev.responsableTracker),
              statusAsafe: pickNonEmpty(imp.statusAsafe, prev.statusAsafe),
              statusTracker: pickNonEmpty(imp.statusTracker, prev.statusTracker),
              zones: imp.zones.length > 0 ? imp.zones : prev.zones,
              regionTracker: pickNonEmpty(imp.regionTracker, prev.regionTracker),
              echeanceAsafe: pickNonEmpty(imp.echeanceAsafe, prev.echeanceAsafe),
              dateDebut: pickNonEmpty(imp.dateDebut, prev.dateDebut),
              dateFin: pickNonEmpty(imp.dateFin, prev.dateFin),
              budgetPrevu: imp.budgetPrevu !== null ? imp.budgetPrevu : prev.budgetPrevu,
              budgetEngage: imp.budgetEngage !== null ? imp.budgetEngage : prev.budgetEngage,
              budgetExecute: imp.budgetExecute !== null ? imp.budgetExecute : prev.budgetExecute,
              beneficiairesPrevus:
                imp.beneficiairesPrevus !== null ? imp.beneficiairesPrevus : prev.beneficiairesPrevus,
              beneficiairesPrevusNote: pickNonEmpty(
                imp.beneficiairesPrevusNote,
                prev.beneficiairesPrevusNote
              ),
              beneficiairesTouches:
                imp.beneficiairesTouches !== null ? imp.beneficiairesTouches : prev.beneficiairesTouches,
              livrableTracker: pickNonEmpty(imp.livrableTracker, prev.livrableTracker),
              preuve: pickNonEmpty(imp.preuve, prev.preuve),
              risques: pickNonEmpty(imp.risques, prev.risques),
              prochaineAction: pickNonEmpty(imp.prochaineAction, prev.prochaineAction),
              stages: hasStages ? imp.stages : prev.stages,
            });
          } else {
            byId.set(imp.id, {
              ...imp,
              objective: imp.objective || `Activité importée (${payload.fileName})`,
              targetDesc: imp.targetDesc || 'À préciser',
              responsableAsafe: imp.responsableAsafe || 'À assigner',
              responsableTracker: imp.responsableTracker || 'À assigner',
              statusAsafe: imp.statusAsafe || 'Planifiée',
              statusTracker: imp.statusTracker || 'Planifiée',
              zones: imp.zones.length > 0 ? imp.zones : ['Zone à préciser'],
              livrableTracker: imp.livrableTracker || imp.title,
            });
          }
        });
        nextDataset.activities = Array.from(byId.values());
      }
    }

    if (payload.extractedIndicators.length > 0) {
      if (mode === 'replace') {
        nextDataset.indicators = payload.extractedIndicators;
      } else {
        const byId = new Map(nextDataset.indicators.map((i) => [i.id, i]));
        payload.extractedIndicators.forEach((ind) => {
          const prev = byId.get(ind.id);
          if (prev) {
            const nextRealized = ind.realized !== null ? ind.realized : prev.realized;
            byId.set(ind.id, {
              ...prev,
              activityId: pickNonEmpty(ind.activityId, prev.activityId),
              level: ind.level || prev.level,
              label: pickNonEmpty(ind.label, prev.label),
              baseline: ind.baseline !== null ? ind.baseline : prev.baseline,
              target: ind.target !== null ? ind.target : prev.target,
              unit: pickNonEmpty(ind.unit, prev.unit),
              realized: nextRealized,
              source: pickNonEmpty(ind.source, prev.source),
              verified: nextRealized !== null,
            });
          } else {
            byId.set(ind.id, ind);
          }
        });
        nextDataset.indicators = Array.from(byId.values());
      }
    }

    if (payload.extractedMilestones.length > 0) {
      if (mode === 'replace') {
        nextDataset.milestones = payload.extractedMilestones;
      } else {
        const byId = new Map(nextDataset.milestones.map((m) => [m.id, m]));
        payload.extractedMilestones.forEach((ms) => {
          const prev = byId.get(ms.id);
          if (prev) {
            byId.set(ms.id, {
              ...prev,
              monthGroup: pickNonEmpty(ms.monthGroup, prev.monthGroup),
              activityCode: pickNonEmpty(ms.activityCode, prev.activityCode),
              label: pickNonEmpty(ms.label, prev.label),
              dateText: pickNonEmpty(ms.dateText, prev.dateText),
              isoDate: pickNonEmpty(ms.isoDate, prev.isoDate),
              deliverable: pickNonEmpty(ms.deliverable, prev.deliverable),
              owner: pickNonEmpty(ms.owner, prev.owner),
              zone: pickNonEmpty(ms.zone, prev.zone),
              mismatchMonth: ms.mismatchMonth,
            });
          } else {
            byId.set(ms.id, ms);
          }
        });
        nextDataset.milestones = Array.from(byId.values());
      }
    }

    if (payload.extractedJournal.length > 0) {
      if (mode === 'replace') {
        nextDataset.journalEntries = payload.extractedJournal;
      } else {
        const byRow = new Map(nextDataset.journalEntries.map((j) => [j.row, j]));
        payload.extractedJournal.forEach((j) => {
          const prev = byRow.get(j.row);
          if (prev) {
            byRow.set(j.row, {
              ...prev,
              date: pickNonEmpty(j.date, prev.date),
              rubrique: pickNonEmpty(j.rubrique, prev.rubrique),
              libelleRubrique: pickNonEmpty(j.libelleRubrique, prev.libelleRubrique),
              beneficiaire: pickNonEmpty(j.beneficiaire, prev.beneficiaire),
              libelleDepense: pickNonEmpty(j.libelleDepense, prev.libelleDepense),
              refPiece: pickNonEmpty(j.refPiece, prev.refPiece),
              montant: j.montant,
              mode: pickNonEmpty(j.mode, prev.mode),
              commentaires: pickNonEmpty(j.commentaires, prev.commentaires),
            });
          } else {
            byRow.set(j.row, j);
          }
        });
        nextDataset.journalEntries = Array.from(byRow.values()).sort((a, b) => a.row - b.row);
      }
    }

    if (payload.extractedChecklist.length > 0) {
      if (mode === 'replace') {
        nextDataset.auditChecklist = payload.extractedChecklist;
      } else {
        const byId = new Map(nextDataset.auditChecklist.map((c) => [c.id, c]));
        payload.extractedChecklist.forEach((c) => byId.set(c.id, c));
        nextDataset.auditChecklist = Array.from(byId.values());
      }
    }

    if (payload.extractedCommunes.length > 0) {
      if (mode === 'replace') {
        nextDataset.customCommunes = payload.extractedCommunes;
      } else {
        const currentGeo =
          nextDataset.customCommunes !== undefined ? nextDataset.customCommunes : OFFICIAL_GEO_COMMUNES;
        const byName = new Map(currentGeo.map((g) => [g.name, g]));
        payload.extractedCommunes.forEach((g) => byName.set(g.name, g));
        nextDataset.customCommunes = Array.from(byName.values());
      }
    }

    const nextHistory: HistoryVersion[] = [
      {
        versionId: nextVer,
        timestamp: nextDataset.meta.importedAt,
        sourceName: nextDataset.meta.sourceName,
        activitiesCount: nextDataset.activities.length,
        snapshot: JSON.parse(JSON.stringify(nextDataset)),
      },
      ...history,
    ];
    updateActiveYearState(nextDataset, nextHistory);
    if (!nextDataset.activities.some((a) => a.id === selectedActivityId)) {
      setSelectedActivityId(nextDataset.activities[0]?.id || '');
    }
    setImportOpen(false);
    setPendingPayload(null);

    const updatedParts: string[] = [];
    if (payload.extractedActivities.length > 0) updatedParts.push(`${payload.extractedActivities.length} act.`);
    if (payload.extractedIndicators.length > 0) updatedParts.push(`${payload.extractedIndicators.length} ind.`);
    if (payload.extractedMilestones.length > 0) updatedParts.push(`${payload.extractedMilestones.length} jalons`);
    if (payload.extractedJournal.length > 0) updatedParts.push(`${payload.extractedJournal.length} écritures`);
    if (payload.extractedChecklist.length > 0) updatedParts.push(`${payload.extractedChecklist.length} pièces`);
    if (payload.extractedCommunes.length > 0) updatedParts.push(`${payload.extractedCommunes.length} zones`);

    notify(
      `Actualisation réussie (${nextVer} · ${payload.fileName}) : ${updatedParts.join(', ')} pris en charge.`
    );
    } catch (err) {
      notify(`Erreur lors de la mise à jour du tableau de bord : ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleAddNewActivity = (act: Activity) => {
    if (perms.activityAccess !== 'full') {
      notify('Création d’activité réservée au Chargé S&E.');
      return;
    }
    const nextVer = `v${history.length + 1}.0`;
    const nextDataset: MealDataset = {
      ...dataset,
      meta: { ...dataset.meta, version: nextVer },
      activities: [...dataset.activities, act],
    };
    const nextHistory: HistoryVersion[] = [
      {
        versionId: nextVer,
        timestamp: new Date().toISOString(),
        sourceName: `Saisie manuelle (${act.id})`,
        activitiesCount: nextDataset.activities.length,
        snapshot: JSON.parse(JSON.stringify(nextDataset)),
      },
      ...history,
    ];
    updateActiveYearState(nextDataset, nextHistory);
    setSelectedActivityId(act.id);
    notify(`Activité ${act.id} ajoutée (${nextVer}).`);
  };

  const handleUpdateActivity = (updated: Activity) => {
    if (perms.activityAccess === 'readonly') {
      notify('Mode lecture seule : aucune modification autorisée.');
      return;
    }
    const nextVer = `v${history.length + 1}.0`;
    const nextActivities = dataset.activities.map((a) => {
      if (a.id !== updated.id) return a;
      if (perms.activityAccess === 'restricted') {
        // Direction can only validate ASAFE status, risks, and recommendation.
        return {
          ...a,
          statusAsafe: updated.statusAsafe,
          risques: updated.risques,
          prochaineAction: updated.prochaineAction,
        };
      }
      return updated;
    });
    const nextDataset: MealDataset = {
      ...dataset,
      meta: { ...dataset.meta, version: nextVer },
      activities: nextActivities,
    };
    const nextHistory: HistoryVersion[] = [
      {
        versionId: nextVer,
        timestamp: new Date().toISOString(),
        sourceName:
          perms.activityAccess === 'restricted'
            ? `Annotation Direction ${updated.id}`
            : `Édition activité ${updated.id}`,
        activitiesCount: nextDataset.activities.length,
        snapshot: JSON.parse(JSON.stringify(nextDataset)),
      },
      ...history,
    ];
    updateActiveYearState(nextDataset, nextHistory);
    notify(
      perms.activityAccess === 'restricted'
        ? `Annotation Direction enregistrée pour ${updated.id}.`
        : `Activité ${updated.id} mise à jour.`
    );
  };

  const handleDeleteActivity = (activityId: string) => {
    if (perms.activityAccess !== 'full') {
      notify('Suppression d’activité réservée au Chargé S&E.');
      return;
    }
    const nextVer = `v${history.length + 1}.0`;
    const remaining = dataset.activities.filter((a) => a.id !== activityId);
    const nextDataset: MealDataset = {
      ...dataset,
      meta: { ...dataset.meta, version: nextVer },
      activities: remaining,
    };
    const nextHistory: HistoryVersion[] = [
      {
        versionId: nextVer,
        timestamp: new Date().toISOString(),
        sourceName: `Suppression activité ${activityId}`,
        activitiesCount: remaining.length,
        snapshot: JSON.parse(JSON.stringify(nextDataset)),
      },
      ...history,
    ];
    updateActiveYearState(nextDataset, nextHistory);
    if (selectedActivityId === activityId) {
      setSelectedActivityId(remaining[0]?.id || '');
    }
    notify(`Activité ${activityId} supprimée.`);
  };

  const handleAddIndicator = (ind: Indicator) => {
    if (!perms.canEditIndicators) {
      notify('Modification des indicateurs réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      indicators: [...dataset.indicators, ind],
    };
    updateActiveYearState(nextDataset, history);
    notify(`Indicateur ${ind.id} ajouté.`);
  };

  const handleUpdateIndicator = (ind: Indicator) => {
    if (!perms.canEditIndicators) {
      notify('Modification des indicateurs réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      indicators: dataset.indicators.map((i) => (i.id === ind.id ? ind : i)),
    };
    updateActiveYearState(nextDataset, history);
    notify(`Indicateur ${ind.id} mis à jour.`);
  };

  const handleDeleteIndicator = (indicatorId: string) => {
    if (!perms.canEditIndicators) {
      notify('Suppression d’indicateur réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      indicators: dataset.indicators.filter((i) => i.id !== indicatorId),
    };
    updateActiveYearState(nextDataset, history);
    notify(`Indicateur ${indicatorId} supprimé.`);
  };

  const handleAddCommune = (commune: GeoCommune) => {
    if (!perms.canEditGeography) {
      notify('Modification des zones géographiques réservée au Chargé S&E.');
      return;
    }
    const currentGeo = dataset.customCommunes !== undefined ? dataset.customCommunes : OFFICIAL_GEO_COMMUNES;
    const filtered = currentGeo.filter((c) => c.name.toLowerCase() !== commune.name.toLowerCase());
    const nextDataset: MealDataset = {
      ...dataset,
      customCommunes: [...filtered, commune],
    };
    updateActiveYearState(nextDataset, history);
    notify(`Zone « ${commune.name} » ajoutée à la cartographie.`);
  };

  const handleDeleteCommune = (name: string) => {
    if (!perms.canEditGeography) {
      notify('Suppression de zone géographique réservée au Chargé S&E.');
      return;
    }
    const currentGeo = dataset.customCommunes !== undefined ? dataset.customCommunes : OFFICIAL_GEO_COMMUNES;
    const nextDataset: MealDataset = {
      ...dataset,
      customCommunes: currentGeo.filter((c) => c.name !== name),
    };
    updateActiveYearState(nextDataset, history);
    notify(`Zone « ${name} » retirée.`);
  };

  const handleAddMilestone = (ms: Milestone) => {
    if (!perms.canEditMilestones) {
      notify('Modification du calendrier réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      milestones: [...dataset.milestones, ms],
    };
    updateActiveYearState(nextDataset, history);
    notify(`Jalon « ${ms.label} » ajouté.`);
  };

  const handleUpdateMilestone = (ms: Milestone) => {
    if (!perms.canEditMilestones) {
      notify('Modification du calendrier réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      milestones: dataset.milestones.map((m) => (m.id === ms.id ? ms : m)),
    };
    updateActiveYearState(nextDataset, history);
    notify(`Jalon ${ms.id} mis à jour.`);
  };

  const handleDeleteMilestone = (milestoneId: string) => {
    if (!perms.canEditMilestones) {
      notify('Suppression de jalon réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      milestones: dataset.milestones.filter((m) => m.id !== milestoneId),
    };
    updateActiveYearState(nextDataset, history);
    notify(`Jalon ${milestoneId} supprimé.`);
  };

  const handleAssignCommune = (actId: string, commune: string) => {
    if (!perms.canEditGeography) {
      notify('Rattachement géographique réservé au Chargé S&E.');
      return;
    }
    const nextVer = `v${history.length + 1}.0`;
    const nextDataset: MealDataset = {
      ...dataset,
      meta: { ...dataset.meta, version: nextVer },
      activities: dataset.activities.map((a) =>
        a.id === actId
          ? {
              ...a,
              communeAssignee: commune,
              zones: a.zones.includes(commune) ? a.zones : [...a.zones, commune],
            }
          : a
      ),
    };
    const nextHistory: HistoryVersion[] = [
      {
        versionId: nextVer,
        timestamp: new Date().toISOString(),
        sourceName: `Correction géo ${actId} → ${commune}`,
        activitiesCount: nextDataset.activities.length,
        snapshot: JSON.parse(JSON.stringify(nextDataset)),
      },
      ...history,
    ];
    updateActiveYearState(nextDataset, nextHistory);
    notify(`${actId} rattachée à ${commune} (${nextVer}).`);
  };

  const handleUpdateJournalEntry = (
    row: number,
    updates: Partial<Pick<JournalEntry, 'date' | 'beneficiaire' | 'commentaires'>>
  ) => {
    if (!perms.canEditBudget) {
      notify('Édition comptable réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      journalEntries: dataset.journalEntries.map((e) => (e.row === row ? { ...e, ...updates } : e)),
    };
    updateActiveYearState(nextDataset, history);
    notify(`Écriture #${row} mise à jour dans le Journal des dépenses.`);
  };

  const handleAddJournalEntry = (entryWithoutRow: Omit<JournalEntry, 'row'>) => {
    if (!perms.canEditBudget) {
      notify('Ajout d’écriture comptable réservé au Chargé S&E.');
      return;
    }
    const nextRow = dataset.journalEntries.reduce((max, j) => Math.max(max, j.row), 0) + 1;
    const nextEntry: JournalEntry = { ...entryWithoutRow, row: nextRow };
    const nextDataset: MealDataset = {
      ...dataset,
      journalEntries: [...dataset.journalEntries, nextEntry],
    };
    updateActiveYearState(nextDataset, history);
    notify(`Écriture #${nextRow} ajoutée au Journal des dépenses.`);
  };

  const handleDeleteJournalEntry = (row: number) => {
    if (!perms.canEditBudget) {
      notify('Suppression comptable réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      journalEntries: dataset.journalEntries.filter((e) => e.row !== row),
    };
    updateActiveYearState(nextDataset, history);
    notify(`Écriture #${row} supprimée.`);
  };

  const handleToggleChecklistSigned = (checklistId: string) => {
    if (!perms.canSignChecklist) {
      notify('Signature de pièces réservée à la Direction ou au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      auditChecklist: dataset.auditChecklist.map((c) =>
        c.id === checklistId
          ? {
              ...c,
              signed: !c.signed,
              status: !c.signed ? 'Archivé' : 'À signer (p.13)',
            }
          : c
      ),
    };
    updateActiveYearState(nextDataset, history);
    notify('Statut de signature mis à jour dans la checklist et le moteur d’audit.');
  };

  const handleAddChecklistItem = (itemWithoutId: Omit<AuditChecklistItem, 'id'>) => {
    if (!perms.canManageChecklist) {
      notify('Ajout de pièce justificative réservé au Chargé S&E.');
      return;
    }
    const nextNum = dataset.auditChecklist.length + 1;
    const id = `CHK-${String(nextNum).padStart(2, '0')}-${Date.now().toString(36).slice(-3)}`;
    const nextDataset: MealDataset = {
      ...dataset,
      auditChecklist: [...dataset.auditChecklist, { ...itemWithoutId, id }],
    };
    updateActiveYearState(nextDataset, history);
    notify('Pièce justificative ajoutée à la checklist.');
  };

  const handleDeleteChecklistItem = (checklistId: string) => {
    if (!perms.canManageChecklist) {
      notify('Suppression de pièce justificative réservée au Chargé S&E.');
      return;
    }
    const nextDataset: MealDataset = {
      ...dataset,
      auditChecklist: dataset.auditChecklist.filter((c) => c.id !== checklistId),
    };
    updateActiveYearState(nextDataset, history);
    notify('Pièce retirée de la checklist.');
  };

  const activeMeta = MODULE_META.find((m) => m.id === currentModule) || MODULE_META[0];

  const hasActiveFilters =
    filters.region !== 'ALL' ||
    filters.dept !== 'ALL' ||
    filters.zone !== 'ALL' ||
    filters.activityId !== 'ALL' ||
    filters.period !== 'ALL';

  if (!authSession) {
    return (
      <>
        <LoginPage
          projectName={activeProject.name}
          projectCode={activeProject.code}
          organization={activeProject.organization}
          country={activeProject.country}
          activeYear={activeYearData.year}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onAuthenticated={(session) => {
            setAuthSession(session);
            setCurrentModule('m1');
            const label = ROLE_PERMISSIONS[session.role].label;
            notify(`Connexion réussie — profil ${label}.`);
          }}
          onEnterVisitor={() => {
            setAuthSession({ role: 'visitor', token: null, expiresAt: null });
            setCurrentModule('m1');
            notify('Accès Visiteur activé (lecture seule).');
          }}
          cloudAuthReady={authReady}
          cloudUserEmail={cloudUser?.email || cloudUser?.displayName || null}
          cloudSyncing={syncStatus === 'syncing'}
          onCloudSignIn={() => void handleCloudSignIn()}
          onCloudSignOut={() => void handleCloudSignOut()}
          onCloudEmailSignIn={handleCloudEmailSignIn}
          onCloudRegister={handleCloudRegister}
        />
        {toastMsg && (
          <div className="no-print fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-[#091E3A] text-white text-xs font-medium shadow-xl border border-teal-500/40 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row ambient-grid-canvas text-slate-900 dark:text-slate-200">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-[1px] z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-60 bg-[#09121E] border-r border-slate-400/12 text-slate-300 flex flex-col shrink-0 transform transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Lockup */}
        <div className="px-3.5 py-3 border-b border-slate-400/12 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md bg-gradient-to-br from-[#0D9488] to-[#0369A1] border border-white/20 flex items-center justify-center text-white font-bold text-[11px] tracking-wider font-mono-num shrink-0">
              {activeProject.code.slice(0, 3)}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-bold text-white tracking-tight truncate" title={activeProject.name}>
                {activeProject.name}
              </div>
              <div className="text-[10px] text-slate-400 font-mono-num truncate">
                {activeProject.organization} · {activeProject.country} · <span className="text-teal-400">{activeYearData.year}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            className="lg:hidden p-1.5 rounded-md hover:bg-white/10 text-slate-300 shrink-0"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fermer le menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Portfolio Project & Year Switcher */}
        <div className="px-3.5 py-2.5 border-b border-slate-400/12 bg-white/[0.015] space-y-2">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                Portefeuille ({projects.length})
              </span>
              {perms.canCreateProjectYear && (
                <button
                  type="button"
                  onClick={() => setNewProjectOpen(true)}
                  className="inline-flex items-center gap-1 text-[10px] text-teal-400 hover:text-teal-300 font-semibold whitespace-nowrap shrink-0"
                >
                  <FolderPlus className="w-3 h-3" />
                  <span>+ Projet</span>
                </button>
              )}
            </div>
            <select
              aria-label="Sélectionner le projet actif"
              value={activeProject.id}
              onChange={(e) => handleSelectProject(e.target.value)}
              className="w-full rounded-md border border-slate-400/15 bg-[#060D17] text-slate-100 text-[11px] px-2 py-1.5 transition-colors hover:border-teal-400/40"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.organization})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                Exercice annuel
              </span>
              {perms.canCreateProjectYear && (
                <button
                  type="button"
                  onClick={() => setNewYearOpen(true)}
                  className="inline-flex items-center gap-1 text-[10px] text-teal-400 hover:text-teal-300 font-semibold whitespace-nowrap shrink-0"
                >
                  <CalendarPlus className="w-3 h-3" />
                  <span>+ Année</span>
                </button>
              )}
            </div>
            <select
              aria-label="Sélectionner l'exercice annuel"
              value={activeYearData.year}
              onChange={(e) => handleSelectYear(Number(e.target.value))}
              className="w-full rounded-md border border-slate-400/15 bg-[#060D17] text-slate-100 text-[11px] px-2 py-1.5 font-mono-num transition-colors hover:border-teal-400/40"
            >
              {activeProject.availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  Exercice {yr} ({activeProject.years[yr]?.dataset.activities.length || 0} act.)
                </option>
              ))}
            </select>
          </div>

          {/* Authenticated Profile Summary & Switch/Logout */}
          <div className="rounded-md border border-slate-400/15 bg-[#050B13] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-white truncate">
                  {perms.label}
                </div>
                <div
                  className={`text-[10px] font-mono-num ${
                    roleMode === 'me'
                      ? 'text-teal-400'
                      : roleMode === 'direction'
                      ? 'text-amber-400'
                      : 'text-sky-400'
                  }`}
                >
                  {perms.scopeBadge}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleLogoutSession('Déconnexion effectuée.')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-400/20 bg-white/[0.04] hover:bg-white/[0.1] text-slate-200 text-[10.5px] font-medium whitespace-nowrap shrink-0 transition-colors"
                title="Se déconnecter et revenir à l’écran de connexion"
              >
                <LogOut className="w-3 h-3" />
                <span>Changer</span>
              </button>
            </div>
            <p className="text-[10px] text-slate-400 leading-snug">{perms.summary}</p>
          </div>
        </div>

        {/* Module Navigation */}
        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5" aria-label="Modules MEAL">
          {visibleModuleMeta.map((mod) => {
            const Icon = mod.icon;
            const active = currentModule === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => {
                  setCurrentModule(mod.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left text-[11.5px] border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-600/12 border-teal-500/35 text-white font-semibold'
                    : 'border-transparent text-slate-400 hover:bg-white/[0.03] hover:text-white font-medium'
                }`}
              >
                <span className={`font-mono-num text-[10px] w-4 shrink-0 ${active ? 'text-teal-400 font-bold' : 'text-slate-600'}`}>
                  {mod.num}
                </span>
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-teal-400' : 'text-slate-500'}`} />
                <span className="truncate">{mod.label}</span>
                {mod.id === 'm5' && navAlertCount > 0 && (
                  <span className="ml-auto text-[10px] font-mono-num px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 font-semibold">
                    {navAlertCount}
                  </span>
                )}
                {mod.id === 'm7' && metrics.audit.anomalies.length > 0 && (
                  <span className="ml-auto text-[10px] font-mono-num px-1.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 font-semibold">
                    {metrics.audit.anomalies.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Workspace & Cloud Sync Tools */}
        <div className="p-3 border-t border-slate-400/12 space-y-2 bg-[#060D17]">
          {/* Cloud Account & Sync Card */}
          {perms.canShowCloudSync && (
            <div className="rounded-md border border-slate-400/15 bg-white/[0.02] p-2 space-y-1.5">
              {cloudUser ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {cloudUser.photoURL ? (
                        <img
                          src={cloudUser.photoURL}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-5 h-5 rounded-full border border-white/20 shrink-0"
                        />
                      ) : (
                        <div className="w-5 h-5 rounded-full bg-teal-500/25 border border-teal-400/40 flex items-center justify-center text-[10px] font-bold text-teal-300 shrink-0">
                          {(cloudUser.displayName || cloudUser.email || 'U').slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-white truncate">
                          {cloudUser.displayName || cloudUser.email}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-slate-400">
                          {syncStatus === 'syncing' ? (
                            <>
                              <Loader2 className="w-2.5 h-2.5 text-teal-400 animate-spin" />
                              <span className="text-teal-400">Synchronisation...</span>
                            </>
                          ) : syncStatus === 'error' ? (
                            <span className="text-rose-400">Erreur de synchro</span>
                          ) : (
                            <>
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                              <span className="truncate font-mono-num">
                                Synchronisé{lastSyncedAt ? ` · ${lastSyncedAt}` : ''}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={handleManualCloudSync}
                      disabled={syncStatus === 'syncing'}
                      className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/30 text-teal-300 text-[10.5px] font-medium transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                      <span>Sync</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCloudSignOut}
                      className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-slate-400/15 text-slate-300 text-[10.5px] font-medium transition-colors"
                    >
                      <LogOut className="w-3 h-3" />
                      <span>Quitter</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="flex items-center gap-1.5 font-medium">
                      <CloudOff className="w-3 h-3 text-slate-500" />
                      <span>Mode local actif</span>
                    </span>
                    <span className="font-mono-num text-teal-400">{dataset.meta.version}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloudSignIn}
                    disabled={!authReady || syncStatus === 'syncing'}
                    className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-slate-400/15 text-slate-200 text-[11px] font-semibold transition-colors disabled:opacity-50"
                  >
                    {syncStatus === 'syncing' ? (
                      <Loader2 className="w-3 h-3 animate-spin text-teal-400" />
                    ) : (
                      <Cloud className="w-3 h-3 text-teal-400" />
                    )}
                    <span>Connexion Cloud Google</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {perms.canImport && (
            <button
              type="button"
              onClick={() => {
                setPendingPayload(null);
                setImportOpen(true);
              }}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 border border-white/20 text-white text-[11.5px] font-semibold transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importer un classeur (.xlsx)</span>
            </button>
          )}
          <div className={`grid gap-1.5 ${perms.canViewHistory ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {perms.canViewHistory && (
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="flex items-center justify-center gap-1.5 px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.09] border border-slate-400/15 text-slate-300 text-[11px] font-medium transition-colors"
              >
                <History className="w-3 h-3" />
                <span>Historique</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="flex items-center justify-center gap-1.5 px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.09] border border-slate-400/15 text-slate-300 text-[11px] font-medium transition-colors"
            >
              <Info className="w-3 h-3" />
              <span>Aide</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/90 dark:bg-[#0E1726]/80 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-400/12">
          <div className="px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Context & Title */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                className="lg:hidden p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
                onClick={() => setSidebarOpen(true)}
                aria-label="Ouvrir le menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                <span className="text-[11px] font-mono-num font-bold text-teal-600 dark:text-teal-400 shrink-0">
                  {activeMeta.num} /
                </span>
                <h1 className="text-[15px] font-bold tracking-tight text-[#0B2545] dark:text-white truncate">
                  {activeMeta.title}
                </h1>
                <span className="hidden xl:inline text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
                  · {activeProject.organization} ({activeProject.country}) · Exercice {activeYearData.year} · Réf. {formatDateFr(referenceDate)}
                </span>
              </div>
            </div>

            {/* Primary Actions (Streamlined) */}
            <div className="flex items-center gap-1.5 shrink-0">
              {perms.canShowCloudSync && (
                <button
                  type="button"
                  onClick={cloudUser ? handleManualCloudSync : handleCloudSignIn}
                  disabled={!authReady || syncStatus === 'syncing'}
                  title={
                    cloudUser
                      ? `Connecté (${cloudUser.email || cloudUser.displayName}) — cliquer pour synchroniser`
                      : 'Connecter votre compte Google pour synchroniser entre appareils'
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    cloudUser
                      ? syncStatus === 'error'
                        ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        : 'border-emerald-300/80 dark:border-emerald-700/50 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                      : 'border-slate-300 dark:border-slate-400/15 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {syncStatus === 'syncing' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600 dark:text-teal-400" />
                  ) : cloudUser ? (
                    <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <CloudOff className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span className="hidden md:inline">
                    {syncStatus === 'syncing'
                      ? 'Synchro...'
                      : cloudUser
                      ? 'Cloud actif'
                      : 'Sync Cloud'}
                  </span>
                </button>
              )}

              {perms.activityAccess === 'full' && (
                <button
                  type="button"
                  onClick={() => setNewActivityOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-400/15 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-300 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span className="hidden sm:inline">Nouvelle activité</span>
                </button>
              )}

              {/* Consolidated Exports & Templates Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-400/15 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-300 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#134074] dark:text-teal-400" />
                  <span className="hidden sm:inline">
                    {perms.canExportRaw ? 'Exports & Modèles' : 'Imprimer / PDF'}
                  </span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>

                {exportMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setExportMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div className="absolute right-0 mt-1.5 w-60 z-30 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1726] shadow-lg py-1.5 text-xs">
                      {perms.canExportRaw && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              exportToExcel(metrics, dataset, activeProject.name, referenceDate);
                              setExportMenuOpen(false);
                              notify('Export Excel multi-feuilles généré.');
                            }}
                            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-700 dark:text-slate-200 font-medium"
                          >
                            <FileSpreadsheet className="w-4 h-4 text-teal-500" />
                            <span>Exporter Excel (.xlsx)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              exportToCsv(metrics);
                              setExportMenuOpen(false);
                              notify('Export CSV généré.');
                            }}
                            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-700 dark:text-slate-200 font-medium"
                          >
                            <Download className="w-4 h-4 text-slate-500" />
                            <span>Exporter Activités (.csv)</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          window.print();
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-700 dark:text-slate-200 font-medium"
                      >
                        <Printer className="w-4 h-4 text-slate-500" />
                        <span>Imprimer / Export PDF</span>
                      </button>
                      {perms.canExportRaw && (
                        <>
                          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                          <button
                            type="button"
                            onClick={() => {
                              downloadExcelTemplate(activeProject.code, activeYearData.year);
                              setExportMenuOpen(false);
                              notify('Modèle Excel multi-feuilles téléchargé.');
                            }}
                            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.05] text-teal-700 dark:text-teal-400 font-medium"
                          >
                            <FileDown className="w-4 h-4" />
                            <span>Modèle Excel vierge (.xlsx)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              downloadCsvTemplate();
                              setExportMenuOpen(false);
                              notify('Modèle CSV téléchargé.');
                            }}
                            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-600 dark:text-slate-400"
                          >
                            <FileDown className="w-4 h-4" />
                            <span>Modèle CSV simple (.csv)</span>
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 border border-white/20 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Rapport</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="p-1.5 rounded border border-slate-300 dark:border-slate-400/15 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-slate-600 dark:text-slate-300 transition-colors shrink-0"
                aria-label="Basculer thème clair/sombre"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => void handleLogoutSession('Session fermée.')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-400/15 bg-white dark:bg-white/[0.04] hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:border-rose-300 dark:hover:border-rose-800/60 text-slate-700 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                title="Verrouiller / Déconnexion"
                aria-label="Se déconnecter"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Déconnexion</span>
              </button>
            </div>
          </div>

          {/* Dedicated Precision Filter Strip */}
          <div className="px-4 lg:px-6 py-2 border-t border-slate-200/70 dark:border-slate-400/10 bg-slate-50/80 dark:bg-[#080F1A]/75 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={filters.region}
                onChange={(e) => setFilters((f) => ({ ...f, region: e.target.value, dept: 'ALL', zone: 'ALL' }))}
                className="text-[11px] rounded border border-slate-200 dark:border-slate-400/15 bg-white dark:bg-[#0B1320] text-slate-700 dark:text-slate-300 px-2 py-1"
              >
                <option value="ALL">Toutes zones ({regions.length} Région{regions.length > 1 ? 's' : ''})</option>
                {regions.map((r) => (
                  <option key={r} value={r}>
                    Région {r}
                  </option>
                ))}
              </select>

              <select
                value={filters.dept}
                onChange={(e) => setFilters((f) => ({ ...f, dept: e.target.value, zone: 'ALL' }))}
                className="text-[11px] rounded border border-slate-200 dark:border-slate-400/15 bg-white dark:bg-[#0B1320] text-slate-700 dark:text-slate-300 px-2 py-1"
              >
                <option value="ALL">Tous départements</option>
                {depts.map((d) => (
                  <option key={d} value={d}>
                    Dépt. {d}
                  </option>
                ))}
              </select>

              <select
                value={filters.zone}
                onChange={(e) => setFilters((f) => ({ ...f, zone: e.target.value }))}
                className="text-[11px] rounded border border-slate-200 dark:border-slate-400/15 bg-white dark:bg-[#0B1320] text-slate-700 dark:text-slate-300 px-2 py-1"
              >
                <option value="ALL">Toutes communes ({communes.length})</option>
                {communes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={filters.activityId}
                onChange={(e) => setFilters((f) => ({ ...f, activityId: e.target.value }))}
                className="text-[11px] rounded border border-slate-200 dark:border-slate-400/15 bg-white dark:bg-[#0B1320] text-slate-700 dark:text-slate-300 px-2 py-1"
              >
                <option value="ALL">Toutes activités ({dataset.activities.length})</option>
                {dataset.activities.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} — {a.code}
                  </option>
                ))}
              </select>

              <select
                value={filters.period}
                onChange={(e) => setFilters((f) => ({ ...f, period: e.target.value }))}
                className="text-[11px] rounded border border-slate-200 dark:border-slate-400/15 bg-white dark:bg-[#0B1320] text-slate-700 dark:text-slate-300 px-2 py-1"
              >
                <option value="ALL">Toutes périodes</option>
                <option value="T2">T2 (Avr – Juin)</option>
                <option value="T3">T3 (Juil – Sept)</option>
                <option value="T4">T4 (Oct – Déc)</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => setFilters({ region: 'ALL', dept: 'ALL', zone: 'ALL', activityId: 'ALL', period: 'ALL' })}
                  className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-slate-200 dark:border-slate-400/15 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Réinit.</span>
                </button>
              )}
            </div>

            {perms.canImport && (
              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="quickDropInput"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-dashed border-teal-500/50 text-teal-700 dark:text-teal-400 hover:bg-teal-50/70 dark:hover:bg-teal-950/30 text-[11px] font-mono-num font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  title="Vous pouvez aussi glisser-déposer un classeur .xlsx ou .csv n’importe où sur l’écran"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Actualiser (.xlsx / .csv)</span>
                </label>
                <input
                  id="quickDropInput"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleQuickFile(f);
                  }}
                  className="hidden"
                />
              </div>
            )}
          </div>
        </header>

        <main
          onDragOver={(e) => {
            if (!perms.canImport) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(e) => {
            if (!perms.canImport) return;
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setDragOver(false);
            }
          }}
          onDrop={(e) => {
            if (!perms.canImport) return;
            e.preventDefault();
            setDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleQuickFile(file);
          }}
          className="relative flex-1 p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto"
        >
          {perms.canImport && dragOver && (
            <div className="no-print fixed inset-0 z-50 bg-[#091E3A]/80 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
              <div className="rounded-2xl border-2 border-dashed border-teal-300 bg-[#091E3A]/95 px-10 py-8 text-center text-white shadow-2xl space-y-2">
                <FileUp className="w-10 h-10 text-teal-300 mx-auto" />
                <div className="text-base font-bold">Relâchez pour importer le classeur</div>
                <div className="text-xs text-slate-300">
                  Cible active : {activeProject.name} · Exercice {activeYearData.year}
                </div>
              </div>
            </div>
          )}

          {/* Active Role Scope Banner (Direction / Visiteur) */}
          {perms.bannerText && (
            <div
              className={`no-print rounded-lg border px-4 py-2.5 flex items-start gap-2.5 text-xs leading-relaxed ${
                roleMode === 'direction'
                  ? 'border-amber-300/80 dark:border-amber-700/50 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                  : 'border-sky-300/80 dark:border-sky-700/50 bg-sky-50/80 dark:bg-sky-950/30 text-sky-900 dark:text-sky-200'
              }`}
            >
              {roleMode === 'direction' ? (
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <Eye className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              )}
              <span>{perms.bannerText}</span>
            </div>
          )}

          {/* Contradiction Alert Banner (hidden for Visiteur or when 0 contradictions) */}
          {perms.canViewContradictions && contradictions.length > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  <strong>Alerte de cohérence inter-feuilles détectée :</strong> {contradictions.length} activité(s) sont déclarées à 100 % dans Traker alors qu'elles figurent encore en attente dans ASAFE.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurrentModule('m7')}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                Voir l'audit S&amp;E
              </button>
            </div>
          )}

          {currentModule === 'm1' && (
            <Module1Strategic
              metrics={metrics}
              darkMode={darkMode}
              forumSigned={forumSigned}
              projectName={activeProject.name}
              activeYear={activeYearData.year}
              canCreateActivity={perms.activityAccess === 'full'}
              canImport={perms.canImport}
              onOpenNewActivity={() => setNewActivityOpen(true)}
              onOpenImport={() => {
                setPendingPayload(null);
                setImportOpen(true);
              }}
              onSelectActivity={(id) => {
                if (!perms.visibleModules.includes('m2')) return;
                setSelectedActivityId(id);
                setCurrentModule('m2');
              }}
            />
          )}
          {currentModule === 'm2' && perms.visibleModules.includes('m2') && (
            <Module2Performance
              metrics={metrics}
              selectedActivityId={selectedActivityId}
              onSelectActivityId={setSelectedActivityId}
              schoolSessions={dataset.schoolSessions}
              accessLevel={perms.activityAccess}
              onUpdateActivity={handleUpdateActivity}
              onDeleteActivity={handleDeleteActivity}
              onOpenNewActivity={() => setNewActivityOpen(true)}
            />
          )}
          {currentModule === 'm3' && (
            <Module3Indicators
              metrics={metrics}
              activities={dataset.activities}
              canEdit={perms.canEditIndicators}
              onAddIndicator={handleAddIndicator}
              onUpdateIndicator={handleUpdateIndicator}
              onDeleteIndicator={handleDeleteIndicator}
            />
          )}
          {currentModule === 'm4' && (
            <Module4Geography
              dataset={dataset}
              activities={dataset.activities}
              filters={filters}
              darkMode={darkMode}
              projectName={activeProject.name}
              activeYear={activeYearData.year}
              canEdit={perms.canEditGeography}
              canExport={perms.canExportRaw}
              onSelectCommuneFilter={(region, dept, zone) => setFilters((f) => ({ ...f, region, dept, zone }))}
              onAssignCommune={handleAssignCommune}
              onAddCommune={handleAddCommune}
              onDeleteCommune={handleDeleteCommune}
            />
          )}
          {currentModule === 'm5' && perms.visibleModules.includes('m5') && (
            <Module5Operational
              metrics={metrics}
              activities={dataset.activities}
              referenceDate={referenceDate}
              activeYear={activeYearData.year}
              canEdit={perms.canEditMilestones}
              onAddMilestone={handleAddMilestone}
              onUpdateMilestone={handleUpdateMilestone}
              onDeleteMilestone={handleDeleteMilestone}
            />
          )}
          {currentModule === 'm6' && perms.visibleModules.includes('m6') && (
            <Module6Budget
              metrics={metrics}
              dataset={dataset}
              darkMode={darkMode}
              projectName={activeProject.name}
              activeYear={activeYearData.year}
              canEdit={perms.canEditBudget}
              canExport={perms.canExportRaw}
              onUpdateJournalEntry={handleUpdateJournalEntry}
              onAddJournalEntry={handleAddJournalEntry}
              onDeleteJournalEntry={handleDeleteJournalEntry}
            />
          )}
          {currentModule === 'm7' && perms.visibleModules.includes('m7') && (
            <Module7Quality
              metrics={metrics}
              dataset={dataset}
              policyMode={policyMode}
              canManage={perms.canManageChecklist}
              canSign={perms.canSignChecklist}
              onChangePolicyMode={(mode) => {
                if (!perms.canManageChecklist) return;
                setPolicyMode(mode);
              }}
              onToggleChecklistSigned={handleToggleChecklistSigned}
              onAddChecklistItem={handleAddChecklistItem}
              onDeleteChecklistItem={handleDeleteChecklistItem}
              onJumpToModule={(mod) => setCurrentModule(mod)}
              onNotify={notify}
            />
          )}
          {currentModule === 'm8' && (
            <Module8Analysis
              metrics={metrics}
              projectId={activeProject.id}
              projectName={activeProject.name}
              projectCode={activeProject.code}
              activeYear={activeYearData.year}
              isAuthenticated={Boolean(cloudUser)}
              canUseAi={perms.canUseAi}
              allowedAiFocus={perms.allowedAiFocus}
              onRequestSignIn={handleCloudSignIn}
              onOpenReportModal={() => setReportOpen(true)}
            />
          )}
        </main>

        {/* Quiet Variation 1 Footer Strip */}
        <footer className="no-print mt-auto px-4 lg:px-6 py-2.5 border-t border-slate-200/80 dark:border-slate-400/12 bg-white/60 dark:bg-[#070C14] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div>
            {activeProject.name} MEAL Framework · {activeProject.organization} {activeProject.country} · Coordination Nationale
          </div>
          <div className="font-mono-num text-teal-700 dark:text-teal-400">
            {activeProject.code} · {activeProject.country.toUpperCase()} · {activeYearData.year}
          </div>
        </footer>
      </div>

      {/* Modals */}
      <ImportModal
        open={importOpen}
        initialPayload={pendingPayload}
        projectCode={activeProject.code}
        activeYear={activeYearData.year}
        onClose={() => {
          setImportOpen(false);
          setPendingPayload(null);
        }}
        onConfirm={handleConfirmImport}
        onError={notify}
      />
      <HistoryModal
        open={historyOpen}
        history={history}
        readOnly={!perms.canRestoreHistory}
        onClose={() => setHistoryOpen(false)}
        onRestore={(idx) => {
          if (!perms.canRestoreHistory) {
            notify('Restauration de version réservée au Chargé S&E.');
            return;
          }
          const item = history[idx];
          if (!item) return;
          const snap = JSON.parse(JSON.stringify(item.snapshot)) as MealDataset;
          updateActiveYearState(snap, history);
          setHistoryOpen(false);
          notify(`Version ${item.versionId} restaurée.`);
        }}
        onResetInitial={() => {
          if (!perms.canRestoreHistory) {
            notify('Réinitialisation réservée au Chargé S&E.');
            return;
          }
          const fresh =
            activeProject.id === 'proj-ve-asafe' && activeYearData.year === 2026
              ? (JSON.parse(JSON.stringify(INITIAL_WORKBOOK_DATA)) as MealDataset)
              : createEmptyDataset(activeProject.name, activeYearData.year);
          updateActiveYearState(fresh, history);
          setHistoryOpen(false);
          notify(
            activeProject.id === 'proj-ve-asafe' && activeYearData.year === 2026
              ? 'Données initiales du classeur Excel restaurées.'
              : `Espace ${activeProject.name} (${activeYearData.year}) réinitialisé.`
          );
        }}
      />
      <ReportModal
        open={reportOpen}
        metrics={metrics}
        dataset={dataset}
        projectName={activeProject.name}
        activeYear={activeYearData.year}
        referenceDate={referenceDate}
        onClose={() => setReportOpen(false)}
      />
      <NewActivityModal
        open={newActivityOpen}
        projectCode={activeProject.code}
        activeYear={activeYearData.year}
        referenceDate={referenceDate}
        nextCodeIndex={dataset.activities.length + 1}
        onClose={() => setNewActivityOpen(false)}
        onSubmit={handleAddNewActivity}
      />
      <NewProjectModal
        open={newProjectOpen}
        existingProjects={projects}
        onClose={() => setNewProjectOpen(false)}
        onSubmit={handleCreateProject}
      />
      <NewYearModal
        open={newYearOpen}
        projects={projects}
        activeProjectId={activeProject.id}
        onClose={() => setNewYearOpen(false)}
        onSubmit={handleCreateYear}
      />
      <OfflineHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* Toast Notification */}
      {toastMsg && (
        <div className="no-print fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-[#091E3A] text-white text-xs font-medium shadow-xl border border-teal-500/40 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
