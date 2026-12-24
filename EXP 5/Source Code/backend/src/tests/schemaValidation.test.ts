import test from 'node:test'
import assert from 'node:assert/strict'
import { Types } from 'mongoose'
import NutritionLog from '../models/NutritionLog.js'
import Workout from '../models/Workout.js'
import WorkoutSession from '../models/WorkoutSession.js'
import WaterLog from '../models/WaterLog.js'
import AIConversation from '../models/AIConversation.js'
import AIConversationChunk from '../models/AIConversationChunk.js'
import MigrationReceipt from '../models/MigrationReceipt.js'
import User from '../models/User.js'
import ActivityLog from '../models/ActivityLog.js'
import ProgressLog from '../models/ProgressLog.js'
import SleepLog from '../models/SleepLog.js'
import WellnessLog from '../models/WellnessLog.js'
import HealthMetric from '../models/HealthMetric.js'
import MigrationBatch from '../models/MigrationBatch.js'
import { buildConversationChunks, reconstructChunkMessages, verifyConversationChunk } from '../services/conversationChunking.js'
import { assertNoDuplicateJsonKeys, canonicalPayloadHash, classifyIdentityReplay, createSourceRecordKey, parseAndHashPayload } from '../services/migrationIdentity.js'
import { validateLegacyImportContext } from '../services/legacyImportValidation.js'
import { newWriteValidation, resolveOwnerFirebaseUid } from '../services/writeValidation.js'
import { decryptReceiptPayload, encryptReceiptPayload } from '../services/receiptEncryption.js'
import {
  appendMigrationBatchConflict,
  assertMigrationBatchCountInvariant,
  assertMigrationBatchTransition,
  calculateMigrationBatchHash,
  claimMigrationBatchLease,
  classifyMigrationBatchReplay,
  createMigrationBatchId,
  finalizeMigrationBatchLease,
  heartbeatMigrationBatchLease,
  moveMigrationBatchRecordCount,
  resolveMigrationBatchConflict,
  type MigrationBatchShape,
} from '../services/migrationBatch.js'

function makeBatch(overrides: Partial<MigrationBatchShape> = {}): MigrationBatchShape {
  const input = {
    firebaseUid: 'synthetic-uid',
    migrationId: 'campaign-2026',
    batchId: createMigrationBatchId(),
    sourceSystem: 'firestore' as const,
    sourceDeviceId: 'executor-device-a',
    mappingVersion: 'phase4-v1',
    batchHashVersion: 1,
    records: [
      { sourceRecordKey: 'a'.repeat(64), payloadHash: '1'.repeat(64) },
      { sourceRecordKey: 'b'.repeat(64), payloadHash: '2'.repeat(64) },
    ],
  }
  const counts = { recordCount: input.records.length, pendingCount: input.records.length, importedCount: 0, rejectedCount: 0, needsReviewCount: 0 }
  const base = {
    ...input,
    ...counts,
    status: 'pending' as const,
    attemptCount: 0,
    fencingToken: 0,
    conflicts: [],
  }
  return { ...base, batchHash: calculateMigrationBatchHash(base), ...overrides }
}

test('JCS hash ignores object key order, but distinguishes missing and null', () => {
  assert.equal(canonicalPayloadHash({ name: 'A', count: 2 }), canonicalPayloadHash({ count: 2, name: 'A' }))
  assert.notEqual(canonicalPayloadHash({ count: 2 }), canonicalPayloadHash({ count: 2, note: null }))
  assert.notEqual(canonicalPayloadHash({ text: 'CafÃ©' }), canonicalPayloadHash({ text: 'Cafe\u0301' }))
})

test('duplicate JSON keys, including escaped-equivalent names, are rejected before parse', () => {
  assert.throws(() => parseAndHashPayload('{"a":1,"a":2}'), /Duplicate JSON property/)
  assert.throws(() => assertNoDuplicateJsonKeys('{"a":1,"\\u0061":2}'), /Duplicate JSON property/)
  assert.throws(() => assertNoDuplicateJsonKeys('{"counter":9007199254740993}'), /Unsafe integer literal/)
  assert.deepEqual(parseAndHashPayload('{"b":2,"a":1}').payload, { b: 2, a: 1 })
})

test('source identity is deterministic and scoped by device and record', () => {
  const base = { sourceSystem: 'localStorage' as const, firebaseUid: 'u1', sourceDeviceId: 'd1', sourceStorageKey: 'meals', originalRecordId: '42' }
  const key = createSourceRecordKey(base)
  assert.equal(key, createSourceRecordKey({ ...base }))
  assert.notEqual(key, createSourceRecordKey({ ...base, sourceDeviceId: 'd2' }))
  assert.notEqual(key, createSourceRecordKey({ ...base, originalRecordId: '43' }))
  assert.notEqual(key, createSourceRecordKey({ ...base, originalRecordId: undefined }))
  assert.equal(classifyIdentityReplay(key, key), 'idempotent')
  assert.equal(classifyIdentityReplay(key, 'f'.repeat(64)), 'needs-review')
  assert.equal(resolveOwnerFirebaseUid('u1', 'u1'), 'u1')
  assert.throws(() => resolveOwnerFirebaseUid('u1', 'u2'), /does not match/)
  assert.throws(() => resolveOwnerFirebaseUid(undefined), /Verified Firebase authentication/)
  assert.throws(() => validateLegacyImportContext({ authenticatedUid: 'other', sourceIdentity: base, sourceRecordKey: key, migrationReceiptId: 'r1' }), /verified Firebase UID/)
  assert.doesNotThrow(() => validateLegacyImportContext({ authenticatedUid: 'u1', sourceIdentity: base, sourceRecordKey: key, migrationReceiptId: 'r1' }))
})

test('missing versus null quantity is retained and loggedAt is not fabricated', async () => {
  const legacy = new NutritionLog({ firebaseUid: 'u1', foodName: 'Rice', calories: 100, protein: 2, carbohydrates: 20, fats: 1, mealType: 'Lunch', localDate: '2026-12-18', timezoneStatus: 'unknown' })
  assert.equal(legacy.validateSync(), undefined)
  assert.equal(legacy.quantity, undefined)
  assert.equal(legacy.loggedAt, undefined)
  const explicitNull = new NutritionLog({ firebaseUid: 'u1', foodName: 'Rice', quantity: null, calories: 100, protein: 2, carbohydrates: 20, fats: 1, mealType: 'Lunch', localDate: '2026-12-18', timezoneStatus: 'unknown' })
  assert.equal(explicitNull.quantity, null)
})

test('local date is retained when timezone is unknown; invalid dates and zones fail', async () => {
  const valid = new NutritionLog({ firebaseUid: 'u1', foodName: 'Food', calories: 1, protein: 0, carbohydrates: 0, fats: 0, mealType: 'Snack', localDate: '2024-02-29', timezoneStatus: 'unknown' })
  await valid.validate()
  const badDate = new NutritionLog({ firebaseUid: 'u1', foodName: 'Food', calories: 1, protein: 0, carbohydrates: 0, fats: 0, mealType: 'Snack', localDate: '2023-02-29', timezoneStatus: 'unknown' })
  assert.ok(badDate.validateSync())
  const badZone = new NutritionLog({ firebaseUid: 'u1', foodName: 'Food', calories: 1, protein: 0, carbohydrates: 0, fats: 0, mealType: 'Snack', localDate: '2024-02-29', timezone: 'Not/AZone', timezoneStatus: 'known' })
  assert.ok(badZone.validateSync())
  const timezoneOnly = new NutritionLog({ firebaseUid: 'u1', foodName: 'Food', calories: 1, protein: 0, carbohydrates: 0, fats: 0, mealType: 'Snack', timezone: 'Asia/Kolkata' })
  await assert.rejects(timezoneOnly.validate())
})

test('strict new workout validation is separate from permissive legacy plan validation', () => {
  const legacy = new Workout({ firebaseUid: 'u1', title: 'Walk', category: 'Cardio', duration: 30, scheduledWeekday: 'Monday' })
  assert.equal(legacy.validateSync(), undefined)
  assert.throws(() => newWriteValidation.workout({ firebaseUid: 'u1', title: 'Walk', category: 'Cardio', duration: 30 }), /Missing required fields/)
  const unknownStatus = new Workout({ firebaseUid: 'u1', title: 'Walk', status: 'finished' })
  assert.ok(unknownStatus.validateSync())
})

test('WorkoutSession cannot silently invent a relationship or completion instant', async () => {
  const noEvidence = new WorkoutSession({ firebaseUid: 'u1', duration: 30 })
  await assert.rejects(noEvidence.validate())
  assert.throws(() => newWriteValidation.workoutSession({ firebaseUid: 'u1', duration: 30 }), /Missing required fields/)
})

test('WaterLog distinguishes undated snapshots from dated entries and enforces 250 ml/glass', async () => {
  const snapshot = new WaterLog({ firebaseUid: 'u1', recordKind: 'snapshot', snapshotKey: 'singleton', glassCount: 3, millilitres: 750 })
  await snapshot.validate()
  const datedSnapshot = new WaterLog({ firebaseUid: 'u1', recordKind: 'snapshot', snapshotKey: 'singleton', glassCount: 3, localDate: '2026-12-18' })
  await assert.rejects(datedSnapshot.validate())
  const entry = new WaterLog({ firebaseUid: 'u1', recordKind: 'entry', glassCount: 2, millilitres: 500, localDate: '2026-12-18', timezoneStatus: 'unknown' })
  await entry.validate()
  const mismatch = new WaterLog({ firebaseUid: 'u1', recordKind: 'entry', glassCount: 2, millilitres: 400, localDate: '2026-12-18', timezoneStatus: 'unknown' })
  await assert.rejects(mismatch.validate())
  const sourceIndexes = WaterLog.schema.indexes().filter(([keys]) => 'snapshotKey' in keys)
  assert.ok(sourceIndexes.some(([, options]) => options.unique === true))
})

test('AI chunking preserves order, missing timestamps and long Unicode text exactly', () => {
  const messages = Array.from({ length: 501 }, (_, index) => ({ role: index % 2 ? 'user' as const : 'assistant' as const, content: index === 0 ? 'ðŸ™‚'.repeat(8001) : `m${index}` }))
  const chunks = buildConversationChunks(messages)
  assert.equal(chunks.length, 2)
  assert.equal(chunks[0]!.messages.length, 500)
  assert.equal(chunks[1]!.messages[0]!.messageOrder, 500)
  assert.ok(chunks[0]!.messages[0]!.segments.every(segment => segment.content.length <= 8000))
  assert.equal(verifyConversationChunk(chunks[0]!), true)
  assert.equal(verifyConversationChunk({ ...chunks[0]!, chunkHash: 'f'.repeat(64) }), false)
  const restored = reconstructChunkMessages(chunks)
  assert.deepEqual(restored.map(message => [message.role, message.content]), messages.map(message => [message.role, message.content]))
  assert.equal(restored[0]!.timestampStatus, 'unknown')
  assert.equal(AIConversation.schema.path('messages.0.timestamp')?.options.default, undefined)
})

test('AI chunk schema enforces maximum size, ordering and UID-scoped keys', () => {
  const conversationId = new Types.ObjectId()
  const base = { firebaseUid: 'u1', conversationId, conversationKey: 'a'.repeat(64), chunkIndex: 0, chunkHash: 'b'.repeat(64), messages: [{ messageOrder: 0, role: 'user', segments: [{ segmentIndex: 0, segmentCount: 1, content: 'hi' }], timestampStatus: 'unknown' }] }
  assert.equal(new AIConversationChunk(base).validateSync(), undefined)
  const tooMany = new AIConversationChunk({ ...base, messages: Array.from({ length: 501 }, (_, messageOrder) => ({ ...base.messages[0], messageOrder })) })
  assert.ok(tooMany.validateSync())
  assert.ok(AIConversationChunk.schema.indexes().some(([keys]) => keys.firebaseUid === 1 && keys.conversationId === 1 && keys.chunkIndex === 1))
})

test('legacy embedded AI format remains valid and message content is not trimmed', () => {
  const conversation = new AIConversation({ firebaseUid: 'u1', messages: [{ role: 'user', content: '  exact  ', messageOrder: 0, timestampStatus: 'unknown' }] })
  assert.equal(conversation.validateSync(), undefined)
  assert.equal(conversation.messages[0]!.content, '  exact  ')
})

test('receipt requires encrypted payload/reference and stable unique owner identity', async () => {
  const encryptedPayload = encryptReceiptPayload('{"synthetic":true}', Buffer.alloc(32, 4), 'synthetic-key-ref')
  const receipt = new MigrationReceipt({ sourceSystem: 'localStorage', firebaseUid: 'u1', sourceDeviceId: 'dev', sourceStorageKey: 'meals', sourceRecordKey: 'a'.repeat(64), identityVersion: 1, payloadHash: 'b'.repeat(64), payloadCanonicalization: 'RFC8785-JCS', payloadHashVersion: 1, encryptedPayload, mappingVersion: '1', importStatus: 'pending' })
  await receipt.validate()
  const missingProtection = new MigrationReceipt({ sourceSystem: 'firestore', firebaseUid: 'u1', sourceStorageKey: 'users/u1', sourceRecordKey: 'a'.repeat(64), identityVersion: 1, payloadHash: 'b'.repeat(64), payloadCanonicalization: 'RFC8785-JCS', payloadHashVersion: 1, mappingVersion: '1' })
  await assert.rejects(missingProtection.validate())
  assert.ok(MigrationReceipt.schema.indexes().some(([keys, options]) => keys.firebaseUid === 1 && keys.sourceRecordKey === 1 && options.unique === true))
  assert.equal(decryptReceiptPayload(encryptedPayload, Buffer.alloc(32, 4)), '{"synthetic":true}')
  assert.throws(() => decryptReceiptPayload(encryptedPayload, Buffer.alloc(32, 5)))
})

test('all baseline models retain UID ownership and avoid historical event-time defaults', () => {
  const models = [User, NutritionLog, Workout, WorkoutSession, ActivityLog, HealthMetric, SleepLog, WellnessLog, ProgressLog, AIConversation, WaterLog, AIConversationChunk, MigrationReceipt, MigrationBatch]
  assert.equal(models.length, 14)
  for (const model of models) {
    const schema = model.schema as unknown as { obj: Record<string, unknown> }
    assert.ok(Object.hasOwn(schema.obj, 'firebaseUid') || model === AIConversationChunk)
  }
  for (const model of [NutritionLog, ActivityLog, ProgressLog, SleepLog, WellnessLog, HealthMetric]) {
    const schema = model.schema as unknown as { path(name: string): { options?: { default?: unknown } } | undefined }
    assert.equal(schema.path('recordedAt')?.options?.default, undefined)
  }
  const nutritionSchema = NutritionLog.schema as unknown as { path(name: string): { options?: { default?: unknown } } | undefined }
  assert.equal(nutritionSchema.path('loggedAt')?.options?.default, undefined)
  const messageSchema = (AIConversation.schema.path('messages') as unknown as { schema: { path(name: string): { options?: { default?: unknown } } | undefined } }).schema
  assert.equal(messageSchema.path('timestamp')?.options?.default, undefined)
})

test('User keeps original profile names distinct from compatibility fields and settings unset', async () => {
  const user = new User({ firebaseUid: 'u1', goal: 'Future goal', experience: 'New level', fitnessGoal: 'General fitness', activityLevel: 'Beginner', name: '   ', settings: undefined })
  await user.validate()
  assert.equal(user.goal, 'Future goal')
  assert.equal(user.experience, 'New level')
  assert.equal(user.fitnessGoal, 'General fitness')
  assert.equal(user.activityLevel, 'Beginner')
  assert.equal(user.name, undefined)
  assert.equal(user.settings, undefined)
  const placeholder = new User({ firebaseUid: 'u1', age: 0, height: 0, weight: 0 })
  assert.ok(placeholder.validateSync())
})

test('measurement models validate their minimum evidence and established ranges', async () => {
  await assert.rejects(new ActivityLog({ firebaseUid: 'u1' }).validate())
  await assert.rejects(new HealthMetric({ firebaseUid: 'u1', heartRate: 80, systolicBP: 120 }).validate())
  assert.ok(new SleepLog({ firebaseUid: 'u1', sleepDuration: 0, localDate: '2026-12-18' }).validateSync())
  assert.ok(new WellnessLog({ firebaseUid: 'u1', activityType: 'unknown', localDate: '2026-12-18' }).validateSync())
  assert.ok(new ProgressLog({ firebaseUid: 'u1', weight: 0, localDate: '2026-12-18' }).validateSync())
  assert.ok(new HealthMetric({ firebaseUid: 'u1', heartRate: 80, recordedAt: new Date() }).validateSync() === undefined)
})

test('MigrationBatch accepts valid initial records and rejects invalid states or membership', async () => {
  const batch = makeBatch()
  const document = new MigrationBatch(batch)
  await document.validate()
  assert.equal(document.status, 'pending')
  const invalidState = new MigrationBatch({ ...batch, status: 'unknown' })
  await assert.rejects(invalidState.validate())
  const badHash = new MigrationBatch({ ...batch, batchHash: 'f'.repeat(64) })
  await assert.rejects(badHash.validate(), /Batch hash does not match/)
  const badCounts = new MigrationBatch({ ...batch, pendingCount: 1 })
  await assert.rejects(badCounts.validate(), /recordCount must equal/)
  const duplicateRecords = [...batch.records, batch.records[0]!]
  const duplicateInput = { ...batch, records: duplicateRecords, recordCount: duplicateRecords.length, pendingCount: duplicateRecords.length }
  await assert.rejects(Promise.resolve().then(() => calculateMigrationBatchHash(duplicateInput)), /duplicate sourceRecordKey/)
  assert.ok(MigrationBatch.schema.indexes().some(([keys, options]) => keys.firebaseUid === 1 && keys.migrationId === 1 && keys.batchId === 1 && options.unique === true))
  const immutableFields = ['firebaseUid', 'migrationId', 'batchId', 'sourceSystem', 'sourceDeviceId', 'mappingVersion', 'batchHash', 'records', 'recordCount']
  for (const field of immutableFields) assert.equal((MigrationBatch.schema.path(field) as unknown as { options: { immutable?: boolean } }).options.immutable, true)
  const firestoreReceipt = new MigrationReceipt({ sourceSystem: 'firestore', firebaseUid: 'synthetic-uid', sourceStorageKey: 'users/synthetic-uid', sourceRecordKey: 'c'.repeat(64), identityVersion: 1, payloadHash: 'd'.repeat(64), payloadCanonicalization: 'RFC8785-JCS', payloadHashVersion: 1, encryptedObjectRef: 'encrypted-object-ref', mappingVersion: 'phase4-v1', importStatus: 'pending' })
  await firestoreReceipt.validate()
  assert.equal(firestoreReceipt.sourceDeviceId, undefined)
})

test('MigrationBatch enforces the complete approved transition table', () => {
  const allowed: Record<string, string[]> = {
    pending: ['writing', 'rejected', 'needs-review'],
    writing: ['completed', 'partial', 'retryable-error', 'needs-review', 'rejected'],
    'retryable-error': ['writing', 'needs-review', 'rejected'],
    partial: ['writing', 'completed', 'needs-review'],
    'needs-review': ['writing', 'completed', 'partial', 'rejected'],
    completed: [],
    rejected: [],
  }
  const states = Object.keys(allowed)
  for (const current of states) {
    for (const next of states) {
      const permitted = allowed[current]!.includes(next)
      const options = current === 'needs-review' && current !== next
        ? { authorizedMigrationOperation: true, resolverIdentity: 'operator-test' }
        : {}
      if (current === next) {
        if (current === 'completed' || current === 'rejected') {
          assert.throws(() => assertMigrationBatchTransition(current as never, next as never, { sameStateOperation: 'counter-update' }), /Terminal batch state/)
        } else {
          assert.doesNotThrow(() => assertMigrationBatchTransition(current as never, next as never, { sameStateOperation: 'counter-update' }), `${current} counter update`)
        }
      } else if (permitted) assert.doesNotThrow(() => assertMigrationBatchTransition(current as never, next as never, options), `${current} -> ${next}`)
      else assert.throws(() => assertMigrationBatchTransition(current as never, next as never, options), /Invalid MigrationBatch state transition|Terminal batch state/)
    }
  }
  assert.throws(() => assertMigrationBatchTransition('needs-review', 'completed'), /authorized migration operation/)
  assert.throws(() => assertMigrationBatchTransition('pending', 'pending'), /Same-state batch updates/)
  assert.doesNotThrow(() => assertMigrationBatchTransition('writing', 'writing', { sameStateOperation: 'lease-heartbeat' }))
  assert.doesNotThrow(() => assertMigrationBatchTransition('partial', 'partial', { sameStateOperation: 'counter-update' }))
  assert.throws(() => assertMigrationBatchTransition('completed', 'completed', { sameStateOperation: 'counter-update' }), /Terminal batch state/)
})

test('MigrationBatch lease reclaim increments fencing and blocks stale workers', () => {
  const now = new Date('2026-12-22T10:00:00.000Z')
  const first = claimMigrationBatchLease(makeBatch(), 'worker-a', now, 1000)
  assert.equal(first.status, 'writing')
  assert.equal(first.fencingToken, 1)
  assert.throws(() => claimMigrationBatchLease(first, 'worker-b', new Date(now.getTime() + 500), 1000), /active writing lease/)
  const heartbeat = heartbeatMigrationBatchLease(first, 'worker-a', 1, new Date(now.getTime() + 500), new Date(now.getTime() + 2000))
  assert.equal(heartbeat.leaseExpiresAt?.getTime(), now.getTime() + 2000)
  const reclaimed = claimMigrationBatchLease(first, 'worker-b', new Date(now.getTime() + 1000), 1000)
  assert.equal(reclaimed.fencingToken, 2)
  assert.throws(() => finalizeMigrationBatchLease(reclaimed, 'worker-a', 1, 'completed', new Date(now.getTime() + 1100)), /stale/)
  assert.throws(() => finalizeMigrationBatchLease(reclaimed, 'worker-b', 2, 'completed', new Date(now.getTime() + 2000)), /Expired lease/)
  const finalized = finalizeMigrationBatchLease(reclaimed, 'worker-b', 2, 'partial', new Date(now.getTime() + 1500))
  assert.equal(finalized.status, 'partial')
  assert.equal(finalized.leaseOwner, undefined)
  const terminal = finalizeMigrationBatchLease(first, 'worker-a', 1, 'completed', new Date(now.getTime() + 500))
  assert.equal(terminal.completedAt?.getTime(), now.getTime() + 500)
})

test('MigrationBatch IDs, replay classification and deterministic JCS batch hashes', () => {
  const batch = makeBatch()
  assert.match(batch.batchId, /^[0-9a-f-]{36}$/i)
  assert.equal(classifyMigrationBatchReplay(batch, { ...batch }), 'idempotent')
  assert.equal(classifyMigrationBatchReplay(batch, { ...batch, batchHash: 'f'.repeat(64) }), 'conflict')
  assert.equal(classifyMigrationBatchReplay(batch, { ...batch, batchId: createMigrationBatchId() }), 'different-identity')
  assert.equal(calculateMigrationBatchHash(batch), calculateMigrationBatchHash({ ...batch, records: [...batch.records].reverse() }))
  const changedPayload = { ...batch, records: [{ ...batch.records[0]!, payloadHash: 'f'.repeat(64) }, batch.records[1]!] }
  assert.notEqual(calculateMigrationBatchHash(batch), calculateMigrationBatchHash(changedPayload))
  assert.throws(() => calculateMigrationBatchHash({ ...batch, records: [] }), /at least one/)
  assert.throws(() => calculateMigrationBatchHash({ ...batch, mappingVersion: '' }), /mapping version/)
})

test('MigrationBatch conflict revisions are sequential, append-only and duplicate delivery is idempotent', () => {
  const batch = { ...makeBatch(), conflicts: [] as ReturnType<typeof appendMigrationBatchConflict>['revision'][] }
  const first = appendMigrationBatchConflict(batch, 'f'.repeat(64), ['receipt-a'], new Date('2026-12-22T10:00:00Z'))
  assert.equal(first.created, true)
  assert.equal(first.revision.revision, 1)
  const repeat = appendMigrationBatchConflict(first.batch, 'f'.repeat(64), ['receipt-a'], new Date('2026-12-22T10:01:00Z'))
  assert.equal(repeat.created, false)
  assert.equal(repeat.revision.revision, 1)
  const second = appendMigrationBatchConflict(first.batch, 'e'.repeat(64), ['receipt-b'], new Date('2026-12-22T10:02:00Z'))
  assert.equal(second.revision.revision, 2)
  assert.equal(second.batch.batchHash, batch.batchHash)
  assert.throws(() => resolveMigrationBatchConflict(second.batch, 1, { authorizedMigrationOperation: false, resolverIdentity: 'operator', resolutionDetails: 'reviewed', resolvedAt: new Date() }), /authorized migration operation/)
  const resolved = resolveMigrationBatchConflict(second.batch, 1, { authorizedMigrationOperation: true, resolverIdentity: 'operator-test', resolutionDetails: 'Synthetic resolution', resolvedAt: new Date('2026-12-22T11:00:00Z') })
  assert.equal(resolved.conflicts[0]!.resolutionStatus, 'resolved')
  assert.equal(resolved.conflicts[0]!.resolverIdentity, 'operator-test')
  assert.equal(resolved.conflicts[1]!.resolutionStatus, 'pending')
  assert.throws(() => resolveMigrationBatchConflict(resolved, 1, { authorizedMigrationOperation: true, resolverIdentity: 'operator-test', resolutionDetails: 'again', resolvedAt: new Date() }), /immutable/)
})

test('MigrationBatch count invariant and retries prevent duplicate imported increments', () => {
  const counts = { recordCount: 3, pendingCount: 3, importedCount: 0, rejectedCount: 0, needsReviewCount: 0 }
  assert.doesNotThrow(() => assertMigrationBatchCountInvariant(counts))
  const imported = moveMigrationBatchRecordCount(counts, 'pendingCount', 'importedCount')
  assert.deepEqual(imported, { recordCount: 3, pendingCount: 2, importedCount: 1, rejectedCount: 0, needsReviewCount: 0 })
  const replay = moveMigrationBatchRecordCount(imported, 'importedCount', 'importedCount')
  assert.equal(replay.importedCount, 1)
  const reviewed = moveMigrationBatchRecordCount(imported, 'pendingCount', 'needsReviewCount')
  assert.equal(reviewed.needsReviewCount, 1)
  assert.throws(() => assertMigrationBatchCountInvariant({ ...counts, pendingCount: 2 }), /recordCount must equal/)
  assert.throws(() => assertMigrationBatchCountInvariant({ ...counts, pendingCount: -1 }), /nonnegative integers/)
  assert.throws(() => moveMigrationBatchRecordCount(counts, 'importedCount', 'pendingCount'), /Cannot decrement empty/)
})
