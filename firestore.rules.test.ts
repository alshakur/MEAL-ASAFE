/**
 * Payload-First Security TDD specification for Firestore rules ("Dirty Dozen").
 * Verifies every adversarial vector is rejected by firestore.rules invariants.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read/write',
    operation: 'get',
    path: '/users/user1/projects/proj-ve-asafe',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) -> request.auth != null',
  },
  {
    id: 2,
    name: 'Unverified email spoofing',
    operation: 'create',
    path: '/users/user1',
    auth: { uid: 'user1', email_verified: false },
    payload: { uid: 'user1', displayName: 'Attacker', activeProjectId: 'p1', activeYear: 2026 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() -> request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Cross-tenant read/list',
    operation: 'list',
    path: '/users/user1/projects',
    auth: { uid: 'user2', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) && resource.data.ownerId == request.auth.uid',
  },
  {
    id: 4,
    name: 'Identity spoofing on project create',
    operation: 'create',
    path: '/users/user1/projects/proj-1',
    auth: { uid: 'user1', email_verified: true },
    payload: { ownerId: 'user2', projectId: 'proj-1', name: 'Spoof' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidMealProject() -> data.ownerId == userId && data.ownerId == request.auth.uid',
  },
  {
    id: 5,
    name: 'Shadow / ghost field injection (isAdmin)',
    operation: 'create',
    path: '/users/user1',
    auth: { uid: 'user1', email_verified: true },
    payload: { uid: 'user1', displayName: 'U1', activeProjectId: 'p1', activeYear: 2026, isAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "isValidUserWorkspace() -> data.keys().hasOnly(['uid', 'displayName', 'activeProjectId', 'activeYear', 'createdAt', 'updatedAt'])",
  },
  {
    id: 6,
    name: 'Oversized / malformed document ID poisoning',
    operation: 'create',
    path: `/users/user1/projects/${'a'.repeat(200)}`,
    auth: { uid: 'user1', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(projectId) -> id.size() <= 128 && id.matches(...)',
  },
  {
    id: 7,
    name: 'Orphaned year write without parent project',
    operation: 'create',
    path: '/users/user1/projects/nonexistent/years/2026',
    auth: { uid: 'user1', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'get(/databases/$(database)/documents/users/$(userId)/projects/$(projectId)).data.ownerId == request.auth.uid',
  },
  {
    id: 8,
    name: 'Invalid type / unbounded array on availableYears',
    operation: 'create',
    path: '/users/user1/projects/proj-1',
    auth: { uid: 'user1', email_verified: true },
    payload: { availableYears: Array.from({ length: 60 }, (_, i) => 2000 + i) },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidMealProject() -> data.availableYears.size() <= 50 && data.availableYears[0] is int',
  },
  {
    id: 9,
    name: 'Client-forged server timestamp',
    operation: 'update',
    path: '/users/user1/projects/proj-1',
    auth: { uid: 'user1', email_verified: true },
    payload: { updatedAt: '1999-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().updatedAt == request.time',
  },
  {
    id: 10,
    name: 'Immortal field mutation (createdAt / ownerId)',
    operation: 'update',
    path: '/users/user1/projects/proj-1',
    auth: { uid: 'user1', email_verified: true },
    payload: { ownerId: 'user2' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().ownerId == existing().ownerId && affectedKeys().hasOnly(...)',
  },
  {
    id: 11,
    name: 'Mutating immutable audit history version',
    operation: 'update',
    path: '/users/user1/projects/proj-1/years/2026/versions/v1',
    auth: { uid: 'user1', email_verified: true },
    payload: { sourceName: 'Tampered' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'allow update: if false;',
  },
  {
    id: 12,
    name: 'Blanket list query on root user collection',
    operation: 'list',
    path: '/users',
    auth: { uid: 'user1', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'allow list: if false; on /users/{userId}',
  },
];
