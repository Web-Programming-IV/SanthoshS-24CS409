import { Router, type RequestHandler } from 'express'
import { createAnalyticsHandlers } from '../controllers/analyticsController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

export function createAnalyticsRouter(options: { authenticate?: RequestHandler; summary?: Parameters<typeof createAnalyticsHandlers>[0] } = {}) {
  const router = Router()
  const authenticate = options.authenticate ?? verifyFirebaseToken
  const handlers = createAnalyticsHandlers(options.summary)
  router.get('/analytics/nutrition', authenticate, handlers.getNutritionSummary)
  router.get('/analytics/workouts', authenticate, handlers.getWorkoutSummary)
  router.get('/analytics/activity', authenticate, handlers.getActivitySummary)
  return router
}

export default createAnalyticsRouter()
