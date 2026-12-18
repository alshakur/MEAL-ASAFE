import {
  collection,
  doc,
  type DocumentData,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  type Query,
  query,
  type QuerySnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  HistoryVersion,
  MealDataset,
  MealProject,
  ProjectYearData,
} from '../types/meal';
import { createEmptyDataset, REFERENCE_DATE } from '../data/initialWorkbookData';

export interface CloudWorkspaceMeta {
  uid: string;
  displayName: string;
  activeProjectId: string;
  activeYear: number;
}

export interface LoadedCloudPortfolio {
  workspace: CloudWorkspaceMeta | null;
  projects: MealProject[];
}

// Track created parents in this runtime session to respect parent-before-child rules without extra reads
const verifiedUsers = new Set<string>();
const verifiedProjects = new Set<string>();
const verifiedYears = new Set<string>();
const uploadedVersionKeys = new Set<string>();

export function sanitizeDocId(raw: string, fallback = 'id'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips undefined keys from plain objects so Firestore never rejects writes
 * and never stores partial/invalid fields.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : stripUndefined(item))) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function normalizeReferenceDate(refDate: string | undefined, fallbackYear: number): string {
  const candidate = String(refDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    return candidate;
  }
  return `${clampYear(fallbackYear)}-12-31`;
}

export function clampYear(yr: number): number {
  const n = Math.trunc(Number(yr) || 2026);
  return Math.min(2100, Math.max(2000, n));
}

/**
 * Normalizes a MealDataset to satisfy the strict isValidDatasetMap schema in firestore.rules
 * and volumetric caps defined in firebase-blueprint.json.
 */
export function normalizeDatasetForCloud(ds: MealDataset): MealDataset {
  const cleaned = stripUndefined({
    meta: {
      sourceName: String(ds.meta?.sourceName || 'Classeur MEAL').slice(0, 200),
      importedAt: String(ds.meta?.importedAt || new Date().toISOString()).slice(0, 64),
      version: String(ds.meta?.version || 'v1.0').slice(0, 40),
    },
    activities: Array.isArray(ds.activities) ? ds.activities.slice(0, 500) : [],
    indicators: Array.isArray(ds.indicators) ? ds.indicators.slice(0, 1000) : [],
    schoolSessions: Array.isArray(ds.schoolSessions) ? ds.schoolSessions.slice(0, 500) : [],
    journalEntries: Array.isArray(ds.journalEntries) ? ds.journalEntries.slice(0, 1000) : [],
    staffCost: isPlainObject(ds.staffCost)
      ? ds.staffCost
      : { budgetPrevu: 0, budgetExecute: 0, lines: [] },
    milestones: Array.isArray(ds.milestones) ? ds.milestones.slice(0, 500) : [],
    auditChecklist: Array.isArray(ds.auditChecklist) ? ds.auditChecklist.slice(0, 500) : [],
    ...(ds.customCommunes !== undefined
      ? {
          customCommunes: Array.isArray(ds.customCommunes)
            ? ds.customCommunes.slice(0, 300)
            : [],
        }
      : {}),
  }) as MealDataset;

  return cleaned;
}

function normalizeProjectPayload(uid: string, project: MealProject) {
  const projectId = sanitizeDocId(project.id, 'proj-meal');
  const years = (project.availableYears || [2026])
    .map(clampYear)
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .sort((a, b) => a - b)
    .slice(0, 50);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    projectId,
    name: (String(project.name || 'Projet MEAL').trim() || 'Projet MEAL').slice(0, 160),
    code: (String(project.code || 'MEAL').trim() || 'MEAL').slice(0, 16),
    organization: (String(project.organization || 'ASAFE').trim() || 'ASAFE').slice(0, 120),
    country: (String(project.country || 'Sénégal').trim() || 'Sénégal').slice(0, 80),
    availableYears: years.length > 0 ? years : [2026],
  };

  if (project.description && project.description.trim().length > 0) {
    payload.description = project.description.trim().slice(0, 1000);
  }
  return { projectId, payload };
}

export async function ensureUserWorkspace(
  uid: string,
  displayName: string,
  activeProjectId: string,
  activeYear: number
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const safeProjId = sanitizeDocId(activeProjectId, 'proj-ve-asafe');
  const safeName = (displayName || 'Utilisateur MEAL').trim().slice(0, 120);
  const safeYear = clampYear(activeYear);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: safeUid,
        displayName: safeName,
        activeProjectId: safeProjId,
        activeYear: safeYear,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (
        existing.displayName !== safeName ||
        existing.activeProjectId !== safeProjId ||
        existing.activeYear !== safeYear
      ) {
        await updateDoc(ref, {
          displayName: safeName,
          activeProjectId: safeProjId,
          activeYear: safeYear,
          updatedAt: serverTimestamp(),
        });
      }
    }
    verifiedUsers.add(safeUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveProjectMetadataToCloud(
  uid: string,
  displayName: string,
  project: MealProject,
  fallbackActiveYear?: number
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const { projectId, payload } = normalizeProjectPayload(safeUid, project);

  if (!verifiedUsers.has(safeUid)) {
    await ensureUserWorkspace(
      safeUid,
      displayName,
      projectId,
      fallbackActiveYear ?? project.availableYears[0] ?? 2026
    );
  }

  const path = `users/${safeUid}/projects/${projectId}`;
  const ref = doc(db, 'users', safeUid, 'projects', projectId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        name: payload.name,
        code: payload.code,
        organization: payload.organization,
        country: payload.country,
        availableYears: payload.availableYears,
        updatedAt: serverTimestamp(),
      };
      if (payload.description !== undefined) {
        updatePayload.description = payload.description;
      }
      await updateDoc(ref, updatePayload);
    }
    verifiedProjects.add(`${safeUid}:${projectId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveYearDatasetToCloud(
  uid: string,
  displayName: string,
  project: MealProject,
  yearData: ProjectYearData
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeProjId = sanitizeDocId(project.id, 'proj-meal');
  const safeYear = clampYear(yearData.year);
  const yearId = String(safeYear);

  if (!verifiedProjects.has(`${safeUid}:${safeProjId}`)) {
    await saveProjectMetadataToCloud(safeUid, displayName, project, safeYear);
  }

  const path = `users/${safeUid}/projects/${safeProjId}/years/${yearId}`;
  const ref = doc(db, 'users', safeUid, 'projects', safeProjId, 'years', yearId);
  const referenceDate = normalizeReferenceDate(yearData.referenceDate, safeYear);
  const normalizedDataset = normalizeDatasetForCloud(yearData.dataset);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: safeUid,
        projectId: safeProjId,
        year: safeYear,
        referenceDate,
        dataset: normalizedDataset,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        referenceDate,
        dataset: normalizedDataset,
        updatedAt: serverTimestamp(),
      });
    }
    verifiedYears.add(`${safeUid}:${safeProjId}:${yearId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveHistoryVersionToCloud(
  uid: string,
  displayName: string,
  project: MealProject,
  yearData: ProjectYearData,
  version: HistoryVersion
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeProjId = sanitizeDocId(project.id, 'proj-meal');
  const safeYear = clampYear(yearData.year);
  const yearId = String(safeYear);
  const versionDocId = sanitizeDocId(
    `v_${version.versionId}_${version.timestamp.slice(0, 19)}`,
    `v_${Date.now()}`
  );
  const cacheKey = `${safeUid}:${safeProjId}:${yearId}:${versionDocId}`;

  if (uploadedVersionKeys.has(cacheKey)) return;

  if (!verifiedYears.has(`${safeUid}:${safeProjId}:${yearId}`)) {
    await saveYearDatasetToCloud(safeUid, displayName, project, yearData);
  }

  const path = `users/${safeUid}/projects/${safeProjId}/years/${yearId}/versions/${versionDocId}`;
  const ref = doc(
    db,
    'users',
    safeUid,
    'projects',
    safeProjId,
    'years',
    yearId,
    'versions',
    versionDocId
  );

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const normalizedSnap = normalizeDatasetForCloud(version.snapshot);
      await setDoc(ref, {
        ownerId: safeUid,
        projectId: safeProjId,
        year: safeYear,
        versionId: String(version.versionId || 'v1.0').slice(0, 40),
        timestamp: String(version.timestamp || new Date().toISOString()).slice(0, 64),
        sourceName: (String(version.sourceName || 'Instantané MEAL').trim() || 'Instantané MEAL').slice(
          0,
          200
        ),
        activitiesCount: Math.min(500, Math.max(0, normalizedSnap.activities.length)),
        snapshot: normalizedSnap,
        createdAt: serverTimestamp(),
      });
    }
    uploadedVersionKeys.add(cacheKey);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function uploadPortfolioToCloud(
  uid: string,
  displayName: string,
  projects: MealProject[],
  activeProjectId: string,
  activeYear: number
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  await ensureUserWorkspace(safeUid, displayName, activeProjectId, activeYear);

  for (const project of projects) {
    await saveProjectMetadataToCloud(safeUid, displayName, project, activeYear);
    for (const yr of project.availableYears) {
      const yd = project.years[yr];
      if (!yd) continue;
      await saveYearDatasetToCloud(safeUid, displayName, project, yd);
      // Sync up to 3 most recent versions sequentially on initial portfolio push to preserve quota
      for (const ver of yd.history.slice(0, 3)) {
        await saveHistoryVersionToCloud(safeUid, displayName, project, yd, ver);
      }
    }
  }
}

async function getDocsWithIndexFallback(
  indexedQuery: Query<DocumentData>,
  fallbackQuery: Query<DocumentData>
): Promise<QuerySnapshot<DocumentData>> {
  try {
    return await getDocs(indexedQuery);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'failed-precondition' || msg.includes('requires an index')) {
      return await getDocs(fallbackQuery);
    }
    throw err;
  }
}

export async function loadCloudPortfolio(uid: string): Promise<LoadedCloudPortfolio> {
  const safeUid = sanitizeDocId(uid);
  const userPath = `users/${safeUid}`;
  let workspace: CloudWorkspaceMeta | null = null;

  try {
    const userSnap = await getDoc(doc(db, 'users', safeUid));
    if (userSnap.exists()) {
      verifiedUsers.add(safeUid);
      const d = userSnap.data();
      workspace = {
        uid: safeUid,
        displayName: String(d.displayName || ''),
        activeProjectId: String(d.activeProjectId || ''),
        activeYear: Number(d.activeYear || 2026),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const projectsPath = `users/${safeUid}/projects`;
  let projectDocs: Array<Record<string, unknown>> = [];
  try {
    const baseProjectsRef = collection(db, 'users', safeUid, 'projects');
    const indexedPq = query(
      baseProjectsRef,
      where('ownerId', '==', safeUid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const fallbackPq = query(baseProjectsRef, where('ownerId', '==', safeUid), limit(50));
    const snap = await getDocsWithIndexFallback(indexedPq, fallbackPq);
    projectDocs = snap.docs.map((d) => ({ ...d.data(), _docId: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, projectsPath);
  }

  const loadedProjects: MealProject[] = [];

  for (const pDoc of projectDocs) {
    const projectId = String(pDoc.projectId || pDoc._docId);
    verifiedProjects.add(`${safeUid}:${projectId}`);

    const yearsPath = `users/${safeUid}/projects/${projectId}/years`;
    const yearsRecord: Record<number, ProjectYearData> = {};

    try {
      const baseYearsRef = collection(db, 'users', safeUid, 'projects', projectId, 'years');
      const indexedYq = query(
        baseYearsRef,
        where('ownerId', '==', safeUid),
        orderBy('year', 'asc'),
        limit(25)
      );
      const fallbackYq = query(baseYearsRef, where('ownerId', '==', safeUid), limit(25));
      const ySnap = await getDocsWithIndexFallback(indexedYq, fallbackYq);

      for (const yDocSnap of ySnap.docs) {
        const yd = yDocSnap.data();
        const yearNum = clampYear(Number(yd.year || yDocSnap.id));
        verifiedYears.add(`${safeUid}:${projectId}:${yearNum}`);

        // Fetch recent bounded history snapshots for this year
        const versionsPath = `users/${safeUid}/projects/${projectId}/years/${yearNum}/versions`;
        let history: HistoryVersion[] = [];
        try {
          const baseVersionsRef = collection(
            db,
            'users',
            safeUid,
            'projects',
            projectId,
            'years',
            String(yearNum),
            'versions'
          );
          const indexedVq = query(
            baseVersionsRef,
            where('ownerId', '==', safeUid),
            orderBy('timestamp', 'desc'),
            limit(10)
          );
          const fallbackVq = query(baseVersionsRef, where('ownerId', '==', safeUid), limit(10));
          const vSnap = await getDocsWithIndexFallback(indexedVq, fallbackVq);
          history = vSnap.docs
            .map((vDoc) => {
              const vd = vDoc.data();
              uploadedVersionKeys.add(`${safeUid}:${projectId}:${yearNum}:${vDoc.id}`);
              return {
                versionId: String(vd.versionId || 'v1.0'),
                timestamp: String(vd.timestamp || new Date().toISOString()),
                sourceName: String(vd.sourceName || 'Instantané Cloud'),
                activitiesCount: Number(vd.activitiesCount || 0),
                snapshot: vd.snapshot as MealDataset,
              };
            })
            .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, versionsPath);
        }

        const ds = yd.dataset as MealDataset;
        if (history.length === 0 && ds) {
          history = [
            {
              versionId: ds.meta?.version || 'v1.0',
              timestamp: ds.meta?.importedAt || new Date().toISOString(),
              sourceName: ds.meta?.sourceName || 'Synchronisation Cloud',
              activitiesCount: ds.activities?.length || 0,
              snapshot: JSON.parse(JSON.stringify(ds)) as MealDataset,
            },
          ];
        }

        yearsRecord[yearNum] = {
          year: yearNum,
          referenceDate: String(yd.referenceDate || REFERENCE_DATE),
          dataset: ds || createEmptyDataset(String(pDoc.name || 'Projet'), yearNum),
          history,
        };
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, yearsPath);
    }

    const availableYears = Array.isArray(pDoc.availableYears)
      ? (pDoc.availableYears as number[]).map(clampYear).sort((a, b) => a - b)
      : Object.keys(yearsRecord).map(Number).sort((a, b) => a - b);

    const safeYears = availableYears.length > 0 ? availableYears : [2026];
    for (const yr of safeYears) {
      if (!yearsRecord[yr]) {
        const empty = createEmptyDataset(String(pDoc.name || 'Projet'), yr);
        yearsRecord[yr] = {
          year: yr,
          referenceDate: `${yr}-12-31`,
          dataset: empty,
          history: [],
        };
      }
    }

    loadedProjects.push({
      id: projectId,
      name: String(pDoc.name || 'Projet MEAL'),
      code: String(pDoc.code || 'MEAL'),
      organization: String(pDoc.organization || 'ASAFE'),
      country: String(pDoc.country || 'Sénégal'),
      description: typeof pDoc.description === 'string' ? pDoc.description : undefined,
      availableYears: safeYears,
      years: yearsRecord,
    });
  }

  return {
    workspace,
    projects: loadedProjects,
  };
}

export function subscribeToActiveYearCloud(
  uid: string,
  projectId: string,
  year: number,
  onRemoteUpdate: (payload: { referenceDate: string; dataset: MealDataset }) => void
): () => void {
  const safeUid = sanitizeDocId(uid);
  const safeProjId = sanitizeDocId(projectId, 'proj-meal');
  const safeYear = clampYear(year);
  const yearPath = `users/${safeUid}/projects/${safeProjId}/years/${safeYear}`;
  const yearRef = doc(db, 'users', safeUid, 'projects', safeProjId, 'years', String(safeYear));

  return onSnapshot(
    yearRef,
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites || !snapshot.exists()) return;
      const data = snapshot.data();
      if (data && data.dataset) {
        onRemoteUpdate({
          referenceDate: String(data.referenceDate || REFERENCE_DATE),
          dataset: data.dataset as MealDataset,
        });
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, yearPath);
    }
  );
}

export function resetCloudSessionCaches() {
  verifiedUsers.clear();
  verifiedProjects.clear();
  verifiedYears.clear();
  uploadedVersionKeys.clear();
}
