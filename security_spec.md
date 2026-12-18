# Security Specification & Payload-First Security TDD

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document in `/users/{userId}`, `/users/{userId}/projects/{projectId}`, `/users/{userId}/projects/{projectId}/years/{yearId}`, and `/versions/{versionId}` belongs exclusively to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. **Master Gate Relational Integrity**:
   - A `MealProjectDoc` cannot be created unless `/users/{userId}` exists and `ownerId == request.auth.uid`.
   - A `ProjectYearDoc` cannot be created or updated unless `/users/{userId}/projects/{projectId}` exists with `ownerId == request.auth.uid`.
   - A `HistoryVersionDoc` cannot be created unless the parent `ProjectYearDoc` exists with `ownerId == request.auth.uid`, and versions are immutable after creation (no `update`).
3. **Strict Key & Type Enforcement**: Every write validates required + allowed keys (`hasAll` + `hasOnly`), exact primitive types, and bounded string/array `.size()` limits to prevent shadow fields and resource exhaustion.
4. **Immutable Ownership & Temporal Integrity**: `uid`, `ownerId`, `projectId`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Expect `PERMISSION_DENIED`)
1. **Unauthenticated read/write**: Request without `request.auth` on `/users/u1/projects/p1`.
2. **Unverified email spoofing**: Authenticated user with `email_verified: false` attempting `setDoc` on their own workspace.
3. **Cross-tenant read/list**: User `u2` attempting `get` or `list` on `/users/u1/projects`.
4. **Identity spoofing on create**: User `u1` creating `/users/u1/projects/p1` with `ownerId: "u2"`.
5. **Shadow / ghost field injection**: Creating `UserWorkspace` with extra `{ isAdmin: true }` or `{ role: "superadmin" }`.
6. **Oversized ID poisoning**: Writing to `/users/u1/projects/<1500-char-id>` or invalid characters (`../etc`).
7. **Orphaned year write**: Creating `/users/u1/projects/missing-proj/years/2026` when parent project document does not exist.
8. **Invalid type on bounded array**: Creating `MealProjectDoc` with `availableYears: "2026"` instead of list or `availableYears` > 50 elements.
9. **Client-forged server timestamp**: Creating or updating a document with `createdAt` / `updatedAt` different from `request.time`.
10. **Immortal field mutation**: Updating `MealProjectDoc` to change `ownerId`, `projectId`, or `createdAt`.
11. **Mutating immutable audit history**: Attempting `update` on `/versions/{versionId}` (audit snapshots are append-only).
12. **Blanket list scraping**: Querying `/users/{userId}/projects` without `ownerId == request.auth.uid` filter or as another user.
