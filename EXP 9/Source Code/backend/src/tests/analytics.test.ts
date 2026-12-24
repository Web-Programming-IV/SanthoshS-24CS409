import assert from 'node:assert/strict'
import test from 'node:test'
import express, { type RequestHandler } from 'express'
import { Workout } from '../models/Workout.js'
import { ActivityLog } from '../models/ActivityLog.js'
import { NutritionLog } from '../models/NutritionLog.js'
import { createAnalyticsRouter } from '../routes/analytics.js'
import { validateMealInput, validateStepsInput } from '../services/trackerService.js'
import {
  buildActivitySummaryPipeline,
  buildNutritionSummaryPipeline,
  buildWorkoutSummaryPipeline,
  validateAnalyticsDateRange,
} from '../services/analyticsService.js'
import type { AnalyticsKind } from '../services/analyticsService.js'
import type { AuthenticatedUser } from '../types/authenticatedUser.js'

function stageAt(pipeline: unknown[], index: number): Record<string, unknown> {
  return pipeline[index] as Record<string, unknown>
}

const identityA: AuthenticatedUser = { uid: 'analytics-user-a', emailVerified: true }
const identityB: AuthenticatedUser = { uid: 'analytics-user-b', emailVerified: true }

function authAs(identity?: AuthenticatedUser): RequestHandler {
  return (request, response, next) => {
    if (!identity) { response.status(401).json({ code: 'AUTH_TOKEN_REQUIRED' }); return }
    request.authenticatedUser = identity
    next()
  }
}

async function requestAnalytics(path: string, options: { identity?: AuthenticatedUser; summary?: (kind: AnalyticsKind, uid: string, range: { from?: string; to?: string }) => Promise<unknown> } = {}) {
  const app = express()
  app.use(createAnalyticsRouter({ authenticate: authAs(options.identity), summary: options.summary }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    return await fetch(`http://127.0.0.1:${address.port}${path}`)
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
}

test('nutrition summary matches one verified UID and groups daily sums and averages in date order', () => {
  const pipeline = buildNutritionSummaryPipeline(identityA.uid, { from: '2026-01-01', to: '2026-01-07' })
  assert.deepEqual(pipeline[0], { $match: { firebaseUid: identityA.uid, localDate: { $type: 'string', $gte: '2026-01-01', $lte: '2026-01-07' } } })
  const group = stageAt(pipeline, 1).$group as Record<string, unknown>
  assert.equal(group._id, '$localDate')
  assert.deepEqual(group.totalCalories, { $sum: '$calories' })
  assert.deepEqual(group.averageCalories, { $avg: '$calories' })
  assert.deepEqual(pipeline[2], { $sort: { _id: 1 } })
})

test('workout and activity summaries use sums, averages, owner scoping, and daily sorting', () => {
  const workout = buildWorkoutSummaryPipeline(identityB.uid)
  const activity = buildActivitySummaryPipeline(identityB.uid)
  assert.equal((stageAt(workout, 0).$match as Record<string, unknown>).firebaseUid, identityB.uid)
  const workoutGroup = stageAt(workout, 1).$group as Record<string, unknown>
  assert.deepEqual(workoutGroup.completedCount, { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } })
  assert.deepEqual(workoutGroup.averageMinutes, { $avg: '$duration' })
  assert.equal((stageAt(activity, 0).$match as Record<string, unknown>).firebaseUid, identityB.uid)
  const activityGroup = stageAt(activity, 1).$group as Record<string, unknown>
  assert.deepEqual(activityGroup.totalSteps, { $sum: '$steps' })
  assert.deepEqual(activityGroup.averageSteps, { $avg: '$steps' })
  assert.deepEqual(activity[2], { $sort: { _id: 1 } })
})

test('date ranges require a valid ordered pair', () => {
  assert.deepEqual(validateAnalyticsDateRange(undefined, undefined), {})
  assert.deepEqual(validateAnalyticsDateRange('2026-01-01', '2026-01-07'), { from: '2026-01-01', to: '2026-01-07' })
  assert.throws(() => validateAnalyticsDateRange('2026-02-30', '2026-03-02'))
  assert.throws(() => validateAnalyticsDateRange('2026-01-07', '2026-01-01'))
  assert.throws(() => validateAnalyticsDateRange('2026-01-01', undefined))
})

test('inclusive date summaries use stored localDate and preserve the submitted timezone', () => {
  const pipeline = buildNutritionSummaryPipeline(identityA.uid, { from: '2026-05-01', to: '2026-05-01' })
  assert.deepEqual((stageAt(pipeline, 0).$match as Record<string, unknown>).localDate, {
    $type: 'string', $gte: '2026-05-01', $lte: '2026-05-01',
  })
  assert.equal((stageAt(pipeline, 1).$group as Record<string, unknown>)._id, '$localDate')
  const meal = validateMealInput({ name: 'Oats', meal: 'Breakfast', calories: 200, protein: 8, carbs: 30, fat: 5, date: '2026-05-01', timezone: 'Asia/Kolkata' })
  assert.equal(meal.localDate, '2026-05-01')
  assert.equal(meal.timezone, 'Asia/Kolkata')
  assert.equal(meal.timezoneStatus, 'known')
  const steps = validateStepsInput({ steps: 4000, date: '2026-05-01', timezone: 'Invalid/Zone' })
  assert.equal(steps.localDate, '2026-05-01')
  assert.equal(steps.timezone, undefined)
  assert.equal(steps.timezoneStatus, 'unknown')
})

test('authenticated analytics route passes only middleware UID to summary service', async () => {
  const calls: Array<{ kind: AnalyticsKind; uid: string; range: { from?: string; to?: string } }> = []
  const response = await requestAnalytics('/analytics/nutrition?from=2026-01-01&to=2026-01-07', {
    identity: identityA,
    summary: async (kind, uid, range) => { calls.push({ kind, uid, range }); return [{ date: '2026-01-02', totalCalories: 200 }] },
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { summary: [{ date: '2026-01-02', totalCalories: 200 }] })
  assert.deepEqual(calls, [{ kind: 'nutrition', uid: identityA.uid, range: { from: '2026-01-01', to: '2026-01-07' } }])
  assert.notEqual(calls[0]?.uid, identityB.uid)
})

test('all analytics endpoints use the verified UID and ignore a caller-supplied UID', async () => {
  const calls: Array<{ kind: AnalyticsKind; uid: string }> = []
  for (const kind of ['nutrition', 'workouts', 'activity'] as const) {
    const response = await requestAnalytics(`/analytics/${kind}?firebaseUid=${identityB.uid}`, {
      identity: identityA,
      summary: async (calledKind, uid) => { calls.push({ kind: calledKind, uid }); return [] },
    })
    assert.equal(response.status, 200)
  }
  assert.deepEqual(calls, [
    { kind: 'nutrition', uid: identityA.uid },
    { kind: 'workouts', uid: identityA.uid },
    { kind: 'activity', uid: identityA.uid },
  ])
  assert.ok(calls.every(call => call.uid !== identityB.uid))
})

test('analytics endpoints reject unauthenticated requests and invalid date ranges', async () => {
  const unauthenticated = await requestAnalytics('/analytics/activity')
  assert.equal(unauthenticated.status, 401)
  const invalid = await requestAnalytics('/analytics/workouts?from=2026-01-05&to=2026-01-01', { identity: identityA })
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).code, 'INVALID_DATE_RANGE')
})

test('existing user/date indexes support nutrition, workout, and activity summary filters', () => {
  const hasCompoundIndex = (indexes: unknown[], fields: Record<string, 1 | -1>) => indexes
    .some(index => Array.isArray(index) && JSON.stringify(index[0]) === JSON.stringify(fields))
  assert.equal(hasCompoundIndex(NutritionLog.schema.indexes(), { firebaseUid: 1, localDate: -1 }), true)
  assert.equal(hasCompoundIndex(Workout.schema.indexes(), { firebaseUid: 1, localDate: -1 }), true)
  assert.equal(hasCompoundIndex(ActivityLog.schema.indexes(), { firebaseUid: 1, localDate: -1 }), true)
})
