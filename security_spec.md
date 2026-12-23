# LEQIR ALBUM — Security Specification (Phase 0)

## 1. Data Invariants

1. **Identity & PII Isolation**: A `users/{userId}` document contains PII (`email`) and may only be read by its owner (`request.auth.uid == userId`) or a verified administrator. Users cannot self-assign `plan` beyond `'personal'` or create entries in `admins/{userId}`.
2. **Project Ownership**: Every `projects/{projectId}` document belongs strictly to `ownerId == request.auth.uid`. Non-owners cannot read, list, update, or delete another user's project.
3. **Master Gate Relational Integrity**: A page in `projects/{projectId}/pages/{pageId}` cannot be created, read, or modified unless its parent `projects/{projectId}` exists and belongs to `request.auth.uid` (or the caller is a verified admin).
4. **Physical & Volumetric Bounds**: All strings have explicit `.size()` caps, IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), `pageCount` is bounded `2..200`, `dimensions.widthIn` & `heightIn` are bounded `4..24`, and `pages.objects` is capped at `<= 60` items.
5. **Temporal Integrity & Immutability**: `createdAt` and `updatedAt` must strictly equal `request.time` on creation/update; `ownerId`, `uid`, `projectId`, and `createdAt` are immutable after creation.
6. **Terminal State Locking**: Archived projects (`status == 'archived'`) and completed/failed export jobs (`status in ['completed', 'failed']`) cannot be mutated by non-admins.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Privilege Escalation on Profile Create**: `POST /users/{uid}` with `plan: "atelier"` instead of `"personal"`.
2. **Shadow Field Injection on Profile Update**: `PATCH /users/{uid}` adding ghost field `isAdmin: true`.
3. **Cross-User PII Read**: `GET /users/{otherUid}` by an authenticated non-admin user.
4. **Blanket Project List Scrape**: `LIST /projects` without scoping to `ownerId == request.auth.uid`.
5. **Identity Spoofing on Project Create**: `POST /projects/alb_spoof` with `ownerId: "victim_uid"`.
6. **ID Poisoning**: `POST /projects/bad..id$with$1kb` violating `^[a-zA-Z0-9_-]+$`.
7. **Timestamp Forgery**: `POST /projects/alb_1` with client-forged `createdAt` not equal to `request.time`.
8. **Orphaned Page Write**: `POST /projects/nonexistent/pages/page-001` where parent project does not exist.
9. **Cross-Tenant Page Hijack**: `POST /projects/{victimProjectId}/pages/page-001` by attacker.
10. **Denial-of-Wallet Oversized Title / Objects Array**: `POST /projects/alb_dos` with 500-char title or `pages.objects` > 60 entries.
11. **Terminal State Violation**: `PATCH /projects/{archivedId}` modifying `title` when `existing().status == 'archived'`.
12. **Unverified Admin Email Spoof**: Caller has `token.email == 'stagsyaqir@gmail.com'` with `token.email_verified == false` attempting `LIST /users`.
