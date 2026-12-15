# Security Specification & Red-Team Payloads

## Data Invariants
1. **Default-Deny Baseline**: Every path not explicitly matched is denied (`allow read, write: if false`).
2. **Owner-Only PII Isolation**: `users/{userId}` contains `email` and `apiKey` profiles under `keyProfiles`; only `request.auth.uid == userId` with `request.auth.token.email_verified == true` may read or write.
3. **Immutable Ownership & Creation Timestamps**: `uid`, `id`, `conversationId`, and `createdAt` cannot change after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create/update.
4. **Master Gate Subcollection Integrity**: Writing a message under `/users/{userId}/conversations/{chatId}/messages/{messageId}` requires `exists(/databases/$(database)/documents/users/$(userId)/conversations/$(chatId))` and `conversationId == chatId`.
5. **Bounded Types & Sizes**: All string fields have explicit `.size()` ceilings and ID fields match `^[a-zA-Z0-9_\\-]+$`.

## Dirty Dozen Red-Team Payloads
1. Unauthenticated read/write to `/users/{uid}` -> `PERMISSION_DENIED`
2. Cross-user read/write (`uid_A` accessing `/users/uid_B/...`) -> `PERMISSION_DENIED`
3. Unverified email token (`email_verified: false`) writing `/users/{uid}` -> `PERMISSION_DENIED`
4. Shadow field (`isAdmin: true`) injected on `/users/{uid}` create/update -> `PERMISSION_DENIED`
5. Spoofed `uid` (`uid: "victim"`) inside `/users/attacker/keyProfiles/k1` -> `PERMISSION_DENIED`
6. Forged past/future timestamp (`createdAt: 0`) on create -> `PERMISSION_DENIED`
7. Mutating immutable `createdAt` or `uid` on update -> `PERMISSION_DENIED`
8. Invalid path variable ID (`../etc/passwd` or >128 chars) -> `PERMISSION_DENIED`
9. Oversized payload string (>512 chars in `apiKey` or >100k in `content`) -> `PERMISSION_DENIED`
10. Orphaned message created when parent `/users/{uid}/conversations/{chatId}` does not exist -> `PERMISSION_DENIED`
11. Message `conversationId` mismatch (`conversationId != chatId`) -> `PERMISSION_DENIED`
12. Blanket `list` query on `/users` collection -> `PERMISSION_DENIED`
