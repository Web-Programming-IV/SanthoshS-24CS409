import { ensureDatabaseConnected } from '../config/database.js'
import type { PipelineStage } from 'mongoose'
import { ActivityLog } from '../models/ActivityLog.js'
import { NutritionLog } from '../models/NutritionLog.js'
import { Workout } from '../models/Workout.js'
import { TrackerServiceError } from './trackerService.js'

export type AnalyticsDateRange = { from?: string; to?: string }
export type AnalyticsKind = 'nutrition' | 'workouts' | 'activity'

function dateMatch(uid: string, range: AnalyticsDateRange) {
  const localDate: Record<string, unknown> = { $type: 'string' }
  if (range.from) localDate.$gte = range.from
  if (range.to) localDate.$lte = range.to
  return { firebaseUid: uid, localDate }
}

export function validateAnalyticsDateRange(from: unknown, to: unknown): AnalyticsDateRange {
  if (from === undefined && to === undefined) return {}
  const validDate = (value: unknown): value is string => typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
    && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
  if (!validDate(from) || !validDate(to) || from > to) {
    throw new TrackerServiceError(400, 'INVALID_DATE_RANGE', 'Provide a valid from and to date in YYYY-MM-DD order.')
  }
  return { from, to }
}

export function buildNutritionSummaryPipeline(uid: string, range: AnalyticsDateRange = {}): PipelineStage[] {
  return [
    { $match: dateMatch(uid, range) },
    { $group: {
      _id: '$localDate',
      mealCount: { $sum: 1 },
      totalCalories: { $sum: '$calories' },
      averageCalories: { $avg: '$calories' },
      totalProtein: { $sum: '$protein' },
      averageProtein: { $avg: '$protein' },
      totalCarbohydrates: { $sum: '$carbohydrates' },
      averageCarbohydrates: { $avg: '$carbohydrates' },
      totalFat: { $sum: '$fats' },
      averageFat: { $avg: '$fats' },
    } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: '$_id', mealCount: 1, totalCalories: 1, averageCalories: 1, totalProtein: 1, averageProtein: 1, totalCarbohydrates: 1, averageCarbohydrates: 1, totalFat: 1, averageFat: 1 } },
  ]
}

export function buildWorkoutSummaryPipeline(uid: string, range: AnalyticsDateRange = {}): PipelineStage[] {
  return [
    { $match: dateMatch(uid, range) },
    { $group: {
      _id: '$localDate',
      workoutCount: { $sum: 1 },
      completedCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
      totalMinutes: { $sum: { $ifNull: ['$duration', 0] } },
      averageMinutes: { $avg: '$duration' },
    } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: '$_id', workoutCount: 1, completedCount: 1, totalMinutes: 1, averageMinutes: 1 } },
  ]
}

export function buildActivitySummaryPipeline(uid: string, range: AnalyticsDateRange = {}): PipelineStage[] {
  return [
    { $match: { ...dateMatch(uid, range), steps: { $exists: true } } },
    { $group: {
      _id: '$localDate',
      logCount: { $sum: 1 },
      totalSteps: { $sum: '$steps' },
      averageSteps: { $avg: '$steps' },
      totalActiveMinutes: { $sum: { $ifNull: ['$activeMinutes', 0] } },
      totalCaloriesBurned: { $sum: { $ifNull: ['$caloriesBurned', 0] } },
    } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: '$_id', logCount: 1, totalSteps: 1, averageSteps: 1, totalActiveMinutes: 1, totalCaloriesBurned: 1 } },
  ]
}

function pipelineFor(kind: AnalyticsKind, uid: string, range: AnalyticsDateRange) {
  if (kind === 'nutrition') return { model: NutritionLog, pipeline: buildNutritionSummaryPipeline(uid, range) }
  if (kind === 'workouts') return { model: Workout, pipeline: buildWorkoutSummaryPipeline(uid, range) }
  return { model: ActivityLog, pipeline: buildActivitySummaryPipeline(uid, range) }
}

export async function getAnalyticsSummary(kind: AnalyticsKind, uid: string, range: AnalyticsDateRange) {
  try { await ensureDatabaseConnected() }
  catch (error) { throw new TrackerServiceError(503, 'DATABASE_UNAVAILABLE', 'Database storage is temporarily unavailable.', error) }
  const { model, pipeline } = pipelineFor(kind, uid, range)
  return model.aggregate(pipeline).exec()
}

export async function explainAnalytics(kind: AnalyticsKind, uid: string, range: AnalyticsDateRange) {
  try { await ensureDatabaseConnected() }
  catch (error) { throw new TrackerServiceError(503, 'DATABASE_UNAVAILABLE', 'Database storage is temporarily unavailable.', error) }
  const { model, pipeline } = pipelineFor(kind, uid, range)
  return model.aggregate(pipeline).explain('executionStats')
}
