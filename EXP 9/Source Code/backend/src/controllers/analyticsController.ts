import type { RequestHandler } from 'express'
import { TrackerServiceError } from '../services/trackerService.js'
import { getAnalyticsSummary, validateAnalyticsDateRange, type AnalyticsKind } from '../services/analyticsService.js'

type SummaryService = (kind: AnalyticsKind, uid: string, range: { from?: string; to?: string }) => Promise<unknown>

export function createAnalyticsHandlers(summary: SummaryService = getAnalyticsSummary) {
  const getSummary = (kind: AnalyticsKind): RequestHandler => async (request, response) => {
    const uid = request.authenticatedUser?.uid
    if (!uid) {
      response.status(401).json({ status: 'error', code: 'AUTH_TOKEN_REQUIRED', message: 'A Firebase ID token is required.' })
      return
    }
    try {
      const range = validateAnalyticsDateRange(request.query.from, request.query.to)
      response.status(200).json({ summary: await summary(kind, uid, range) })
    } catch (error) {
      if (error instanceof TrackerServiceError) {
        response.status(error.statusCode).json({ status: 'error', code: error.code, message: error.message })
        return
      }
      response.status(500).json({ status: 'error', code: 'ANALYTICS_UNAVAILABLE', message: 'Analytics are temporarily unavailable.' })
    }
  }
  return {
    getNutritionSummary: getSummary('nutrition'),
    getWorkoutSummary: getSummary('workouts'),
    getActivitySummary: getSummary('activity'),
  }
}
