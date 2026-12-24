import 'dotenv/config'
import mongoose from 'mongoose'
import { explainAnalytics, validateAnalyticsDateRange, type AnalyticsKind } from '../services/analyticsService.js'

const kindValue = process.env.ANALYTICS_EXPLAIN_KIND
const uid = process.env.ANALYTICS_EXPLAIN_UID
const kinds: AnalyticsKind[] = ['nutrition', 'workouts', 'activity']

if (!kindValue || !kinds.includes(kindValue as AnalyticsKind) || !uid) {
  console.error('Set ANALYTICS_EXPLAIN_KIND to nutrition, workouts, or activity and set ANALYTICS_EXPLAIN_UID in the environment.')
  process.exitCode = 2
} else {
  try {
    const range = validateAnalyticsDateRange(process.env.ANALYTICS_EXPLAIN_FROM, process.env.ANALYTICS_EXPLAIN_TO)
    const explanation = await explainAnalytics(kindValue as AnalyticsKind, uid, range)
    const findObject = (value: unknown, key: string): Record<string, unknown> | undefined => {
      if (!value || typeof value !== 'object') return undefined
      if (key in value && typeof (value as Record<string, unknown>)[key] === 'object') {
        return (value as Record<string, unknown>)[key] as Record<string, unknown>
      }
      for (const child of Object.values(value)) {
        const result = findObject(child, key)
        if (result) return result
      }
      return undefined
    }
    const executionStats = findObject(explanation, 'executionStats')
    const queryPlanner = findObject(explanation, 'queryPlanner')
    const planText = JSON.stringify(queryPlanner?.winningPlan ?? {})
    const stages = [...new Set(planText.match(/\b(?:IXSCAN|COLLSCAN|FETCH|PROJECTION|SORT)\b/g) ?? [])]
    console.log(JSON.stringify({
      kind: kindValue,
      mode: 'executionStats',
      winningPlanStages: stages,
      executionTimeMillis: executionStats?.executionTimeMillis ?? null,
      totalDocsExamined: executionStats?.totalDocsExamined ?? null,
      totalKeysExamined: executionStats?.totalKeysExamined ?? null,
      returnedRows: executionStats?.nReturned ?? null,
      note: 'No documents or UID are printed. Explain results depend on live MongoDB indexes and data.',
    }, null, 2))
  } catch (error) {
    console.error('Analytics explain failed:', error instanceof Error ? error.name : 'UnknownError')
    process.exitCode = 1
  } finally {
    await mongoose.disconnect()
  }
}
