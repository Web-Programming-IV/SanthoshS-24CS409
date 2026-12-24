import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import type { AnalyticsKind } from '../services/analyticsService.js'

const uri = process.env.MONGODB_URI
if (!uri) {
  console.log('SKIP: MONGODB_URI is not configured; no database was contacted.')
  process.exitCode = 2
} else {
  const suffix = randomUUID()
  const ownerUid = `fitlife-exp9-test-owner-${suffix}`
  const otherUid = `fitlife-exp9-test-other-${suffix}`
  let safeToClean = false

  try {
    await mongoose.connect(uri, { dbName: 'fitlife_ai', serverSelectionTimeoutMS: 5000, autoIndex: false })
    const [{ NutritionLog }, { Workout }, { ActivityLog }, analytics] = await Promise.all([
      import('../models/NutritionLog.js'),
      import('../models/Workout.js'),
      import('../models/ActivityLog.js'),
      import('../services/analyticsService.js'),
    ])
    const models = [NutritionLog, Workout, ActivityLog]
    const existing = await Promise.all(models.flatMap(model => [ownerUid, otherUid].map(firebaseUid => model.countDocuments({ firebaseUid }))))
    assert.ok(existing.every(count => count === 0), 'Unique synthetic test identities already have records; stopped without modifying them.')
    safeToClean = true

    await NutritionLog.create([
      { firebaseUid: ownerUid, foodName: 'Synthetic boundary meal before', mealType: 'Breakfast', calories: 100, protein: 5, carbohydrates: 10, fats: 2, loggedAt: new Date('2026-04-30T18:29:00.000Z'), localDate: '2026-04-30', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
      { firebaseUid: ownerUid, foodName: 'Synthetic boundary meal in range', mealType: 'Lunch', calories: 300, protein: 30, carbohydrates: 40, fats: 10, loggedAt: new Date('2026-04-30T18:30:00.000Z'), localDate: '2026-05-01', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
      { firebaseUid: ownerUid, foodName: 'Synthetic boundary meal after', mealType: 'Dinner', calories: 500, protein: 50, carbohydrates: 60, fats: 15, loggedAt: new Date('2026-05-01T18:30:00.000Z'), localDate: '2026-05-02', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
      { firebaseUid: otherUid, foodName: 'Synthetic other-owner meal', mealType: 'Lunch', calories: 999, protein: 99, carbohydrates: 99, fats: 99, loggedAt: new Date('2026-04-30T18:30:00.000Z'), localDate: '2026-05-01', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
    ])
    await Workout.create([
      { firebaseUid: ownerUid, title: 'Synthetic completed workout', duration: 45, status: 'completed', localDate: '2026-05-01', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
      { firebaseUid: ownerUid, title: 'Synthetic planned workout', duration: 20, status: 'planned', localDate: '2026-05-01', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
      { firebaseUid: otherUid, title: 'Synthetic other-owner workout', duration: 90, status: 'completed', localDate: '2026-05-01', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
    ])
    await ActivityLog.create([
      { firebaseUid: ownerUid, steps: 4500, activeMinutes: 20, caloriesBurned: 120, recordedAt: new Date('2026-04-30T18:30:00.000Z'), localDate: '2026-05-01', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
      { firebaseUid: otherUid, steps: 9500, activeMinutes: 60, caloriesBurned: 400, recordedAt: new Date('2026-04-30T18:30:00.000Z'), localDate: '2026-05-01', timezone: 'Asia/Kolkata', timezoneStatus: 'known' },
    ])

    const range = analytics.validateAnalyticsDateRange('2026-05-01', '2026-05-01')
    const [nutrition, workouts, activity] = await Promise.all([
      analytics.getAnalyticsSummary('nutrition', ownerUid, range),
      analytics.getAnalyticsSummary('workouts', ownerUid, range),
      analytics.getAnalyticsSummary('activity', ownerUid, range),
    ])
    assert.equal(nutrition.length, 1)
    assert.equal(nutrition[0]?.date, '2026-05-01')
    assert.equal(nutrition[0]?.mealCount, 1)
    assert.equal(nutrition[0]?.totalCalories, 300)
    assert.equal(workouts.length, 1)
    assert.equal(workouts[0]?.workoutCount, 2)
    assert.equal(workouts[0]?.completedCount, 1)
    assert.equal(workouts[0]?.totalMinutes, 65)
    assert.equal(activity.length, 1)
    assert.equal(activity[0]?.totalSteps, 4500)
    assert.equal(activity[0]?.totalActiveMinutes, 20)

    const planSummaries: Record<string, { stages: string[]; executionTimeMillis: unknown; totalDocsExamined: unknown; totalKeysExamined: unknown; returnedRows: unknown }> = {}
    for (const kind of ['nutrition', 'workouts', 'activity'] satisfies AnalyticsKind[]) {
      const explanation = await analytics.explainAnalytics(kind, ownerUid, range)
      const findObject = (value: unknown, key: string): Record<string, unknown> | undefined => {
        if (!value || typeof value !== 'object') return undefined
        if (key in value && typeof (value as Record<string, unknown>)[key] === 'object') return (value as Record<string, unknown>)[key] as Record<string, unknown>
        for (const child of Object.values(value)) { const found = findObject(child, key); if (found) return found }
        return undefined
      }
      const stats = findObject(explanation, 'executionStats')
      const planner = findObject(explanation, 'queryPlanner')
      const plan = JSON.stringify(planner?.winningPlan ?? {})
      planSummaries[kind] = {
        stages: [...new Set(plan.match(/\b(?:IXSCAN|COLLSCAN|FETCH|PROJECTION|SORT)\b/g) ?? [])],
        executionTimeMillis: stats?.executionTimeMillis ?? null,
        totalDocsExamined: stats?.totalDocsExamined ?? null,
        totalKeysExamined: stats?.totalKeysExamined ?? null,
        returnedRows: stats?.nReturned ?? null,
      }
    }
    const indexKeys: Record<string, unknown[]> = {}
    for (const [name, model] of [['nutrition', NutritionLog], ['workouts', Workout], ['activity', ActivityLog]] as const) {
      indexKeys[name] = (await model.collection.indexes()).map(index => index.key)
    }
    console.log(JSON.stringify({
      result: 'PASS',
      dataset: 'synthetic, isolated UIDs; no existing records selected',
      dateBoundary: 'inclusive localDate 2026-05-01; adjacent dates excluded; UTC instant near midnight retained under stored Asia/Kolkata localDate',
      ownerIsolation: 'other synthetic UID rows excluded from all three summaries',
      summaries: { nutrition: nutrition[0], workouts: workouts[0], activity: activity[0] },
      liveIndexKeys: indexKeys,
      executionStats: planSummaries,
      note: 'UIDs, connection values, and source documents are not printed. autoIndex was disabled for this verification process.',
    }, null, 2))
  } catch (error) {
    console.error('MongoDB analytics verification failed:', error instanceof Error ? `${error.name}: ${error.message}` : 'UnknownError')
    process.exitCode = 1
  } finally {
    if (safeToClean) {
      const [{ NutritionLog }, { Workout }, { ActivityLog }] = await Promise.all([
        import('../models/NutritionLog.js'), import('../models/Workout.js'), import('../models/ActivityLog.js'),
      ])
      const cleanupUids = [ownerUid, otherUid]
      for (const firebaseUid of cleanupUids) {
        await NutritionLog.deleteMany({ firebaseUid })
        await Workout.deleteMany({ firebaseUid })
        await ActivityLog.deleteMany({ firebaseUid })
      }
      const remaining = [
        ...await Promise.all(cleanupUids.map(firebaseUid => NutritionLog.countDocuments({ firebaseUid }))),
        ...await Promise.all(cleanupUids.map(firebaseUid => Workout.countDocuments({ firebaseUid }))),
        ...await Promise.all(cleanupUids.map(firebaseUid => ActivityLog.countDocuments({ firebaseUid }))),
      ]
      if (remaining.some(count => count !== 0)) {
        console.error('Synthetic cleanup verification failed; one or more synthetic test rows remain.')
        process.exitCode = 1
      }
    }
    await mongoose.disconnect()
  }
}
