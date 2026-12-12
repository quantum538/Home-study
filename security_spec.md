# Security Specification — Home Study (Uganda O-Level)

## 1. Data Invariants
1. Every document lives under `/users/{userId}/...` and is strictly isolated to the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. Every child record (`StudyPlanItem`, `TimetableSlot`, `StudyThread`, `StudyMessage`, `StudyNote`, `LearnerNote`, `SavedVideoCard`) must carry `ownerId == request.auth.uid` and `ownerId == userId`.
3. `StudyMessage` records under `/users/{userId}/studyThreads/{threadId}/messages/{messageId}` must verify via `exists()` that the parent `StudyThread` exists and `threadId == incoming().threadId`.
4. All IDs (`userId`, `itemId`, `slotId`, `threadId`, `messageId`, `noteId`, `videoId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
5. `createdAt` and `updatedAt` timestamps must strictly equal `request.time`; `createdAt` and `ownerId` are immutable after creation.
6. Every string field enforces explicit `.size()` bounds; array fields (`attachmentNames`) enforce `.size() <= 5` and element type check on index 0 when non-empty.
7. Updates use action-based allowlists (`affectedKeys().hasOnly(...)`) and validate the full resulting object with `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated read**: Unauthenticated client attempts `get` or `list` on `/users/u1/studyPlanItems`. Expected: `PERMISSION_DENIED`.
2. **Unverified email write**: Authenticated user with `email_verified: false` creates `/users/u1/studyNotes/n1`. Expected: `PERMISSION_DENIED`.
3. **Cross-user read (PII leak)**: User `u2` attempts `get` on `/users/u1`. Expected: `PERMISSION_DENIED`.
4. **Cross-user list**: User `u2` attempts `list` on `/users/u1/learnerNotes`. Expected: `PERMISSION_DENIED`.
5. **Identity spoofing**: User `u1` creates a `StudyPlanItem` under `/users/u1/studyPlanItems/p1` with `ownerId: "u2"`. Expected: `PERMISSION_DENIED`.
6. **Shadow field injection**: User `u1` creates a `UserProfile` with an extra field `{ role: "admin" }`. Expected: `PERMISSION_DENIED`.
7. **ID poisoning**: User `u1` creates `/users/u1/studyNotes/bad$id..with.dots` or a 200-char ID. Expected: `PERMISSION_DENIED`.
8. **Timestamp forgery**: User `u1` creates a `StudyPlanItem` with `createdAt` set to a client-chosen past date instead of `request.time`. Expected: `PERMISSION_DENIED`.
9. **Immutable owner mutation**: User `u1` updates a `StudyPlanItem` changing `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
10. **Value / type poisoning**: User `u1` updates `StudyPlanItem.durationMinutes` to `9999` or `"forty"`. Expected: `PERMISSION_DENIED`.
11. **Orphan message write**: User `u1` creates a `StudyMessage` under a non-existent `threadId` or mismatched `threadId`. Expected: `PERMISSION_DENIED`.
12. **Unbounded array / giant payload**: User `u1` creates a `StudyMessage` with 20 `attachmentNames` or a `content` string > 25,000 chars. Expected: `PERMISSION_DENIED`.
