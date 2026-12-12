// Security Rule Verification Harness for Home Study (Uganda O-Level)
// Verifies the Dirty Dozen payloads against firestore.rules when run with @firebase/rules-unit-testing.

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read on /users/u1/studyPlanItems', op: 'list', auth: null, expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email write on /users/u1/studyNotes/n1', op: 'create', auth: { uid: 'u1', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read on /users/u1', op: 'get', auth: { uid: 'u2', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user list on /users/u1/learnerNotes', op: 'list', auth: { uid: 'u2', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Identity spoofing ownerId=u2 inside u1 collection', op: 'create', auth: { uid: 'u1', email_verified: true }, payload: { ownerId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field role=admin in UserProfile', op: 'create', auth: { uid: 'u1', email_verified: true }, payload: { role: 'admin' }, expected: 'PERMISSION_DENIED' },
  { name: 'ID poisoning with invalid characters', op: 'create', auth: { uid: 'u1', email_verified: true }, docId: 'bad$id.dot', expected: 'PERMISSION_DENIED' },
  { name: 'Client-forged createdAt timestamp', op: 'create', auth: { uid: 'u1', email_verified: true }, payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Immutable ownerId/createdAt mutation on update', op: 'update', auth: { uid: 'u1', email_verified: true }, payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Duration bounds violation (9999 min)', op: 'update', auth: { uid: 'u1', email_verified: true }, payload: { durationMinutes: 9999 }, expected: 'PERMISSION_DENIED' },
  { name: 'Orphan StudyMessage without parent StudyThread', op: 'create', auth: { uid: 'u1', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Oversized attachmentNames array (>5)', op: 'create', auth: { uid: 'u1', email_verified: true }, payload: { attachmentNames: ['1', '2', '3', '4', '5', '6'] }, expected: 'PERMISSION_DENIED' },
];
