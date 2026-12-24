import type { Request, RequestHandler, Response } from 'express'
import {
  clearChatHistory,
  createMeal,
  createWorkout,
  deleteMeal,
  deleteWorkout,
  getChatHistory,
  getWater,
  listMeals,
  listRecoveryLogs,
  listSteps,
  listWeightLogs,
  listWorkouts,
  logRecovery,
  logSteps,
  logWeight,
  replacePlannedWorkouts,
  saveChatMessages,
  setWater,
  TrackerServiceError,
  updateMeal,
  updateWorkout,
} from '../services/trackerService.js'

function requireUid(request: Request, response: Response): string | null {
  const uid = request.authenticatedUser?.uid
  if (!uid) {
    response.status(401).json({ status: 'error', code: 'AUTH_TOKEN_REQUIRED', message: 'A Firebase ID token is required.' })
    return null
  }
  return uid
}

function routeParam(request: Request, name: string): string {
  const raw = request.params[name]
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? ''
}

function sendTrackerError(response: Response, error: unknown, context: string) {
  if (error instanceof TrackerServiceError) {
    response.status(error.statusCode).json({ status: 'error', code: error.code, message: error.message })
    return
  }
  const errorName = typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string' ? error.name : 'UnknownError'
  const rawCode = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  console.error('Tracker API operation failed.', { context, errorName, ...(rawCode === undefined ? {} : { errorCode: rawCode }) })

  if (errorName === 'ValidationError' || errorName === 'CastError') {
    response.status(400).json({ status: 'error', code: 'INVALID_INPUT', message: 'Submitted values are invalid.' })
    return
  }
  if (errorName === 'MongoServerError' && (rawCode === 8000 || rawCode === 13)) {
    response.status(503).json({ status: 'error', code: 'DATABASE_PERMISSION_DENIED', message: 'Database user does not have permission to access this collection.' })
    return
  }
  const isMongoConnectionError = ['MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoServerSelectionError', 'MongooseServerSelectionError', 'MongoTopologyClosedError', 'MongoWaitQueueTimeoutError', 'MongoNotConnectedError'].includes(errorName)
  const isBufferTimeout = errorName === 'MongooseError' && error instanceof Error && /buffering timed out/i.test(error.message)
  if (isMongoConnectionError || isBufferTimeout) {
    response.status(503).json({ status: 'error', code: 'DATABASE_UNAVAILABLE', message: 'Database storage is temporarily unavailable.' })
    return
  }
  if (errorName === 'MongoOperationTimeoutError' || rawCode === 50) {
    response.status(504).json({ status: 'error', code: 'QUERY_TIMEOUT', message: 'Database query timed out. Retry in a moment.' })
    return
  }
  response.status(500).json({ status: 'error', code: 'TRACKER_API_ERROR', message: 'Service is temporarily unavailable.' })
}

function wrap(context: string, handler: (uid: string, request: Request, response: Response) => Promise<void>): RequestHandler {
  return async (request, response) => {
    const uid = requireUid(request, response)
    if (!uid) return
    try {
      await handler(uid, request, response)
    } catch (error) {
      sendTrackerError(response, error, context)
    }
  }
}

// Workouts
export const getWorkouts = wrap('workouts:list', async (uid, _req, res) => {
  res.status(200).json({ workouts: await listWorkouts(uid) })
})
export const postWorkout = wrap('workouts:create', async (uid, req, res) => {
  res.status(201).json({ workout: await createWorkout(uid, req.body) })
})
export const patchWorkout = wrap('workouts:update', async (uid, req, res) => {
  res.status(200).json({ workout: await updateWorkout(uid, routeParam(req, 'id'), req.body) })
})
export const removeWorkout = wrap('workouts:delete', async (uid, req, res) => {
  await deleteWorkout(uid, routeParam(req, 'id'))
  res.status(200).json({ deleted: true })
})
export const putWorkoutPlan = wrap('workouts:replacePlan', async (uid, req, res) => {
  res.status(200).json({ workouts: await replacePlannedWorkouts(uid, req.body) })
})

// Nutrition
export const getMeals = wrap('nutrition:meals:list', async (uid, _req, res) => {
  res.status(200).json({ meals: await listMeals(uid) })
})
export const postMeal = wrap('nutrition:meals:create', async (uid, req, res) => {
  res.status(201).json({ meal: await createMeal(uid, req.body) })
})
export const patchMeal = wrap('nutrition:meals:update', async (uid, req, res) => {
  res.status(200).json({ meal: await updateMeal(uid, routeParam(req, 'id'), req.body) })
})
export const removeMeal = wrap('nutrition:meals:delete', async (uid, req, res) => {
  await deleteMeal(uid, routeParam(req, 'id'))
  res.status(200).json({ deleted: true })
})
export const getWaterIntake = wrap('nutrition:water:get', async (uid, _req, res) => {
  res.status(200).json({ glasses: await getWater(uid) })
})
export const putWaterIntake = wrap('nutrition:water:set', async (uid, req, res) => {
  res.status(200).json({ glasses: await setWater(uid, req.body) })
})

// Activity
export const getStepLogs = wrap('activity:steps:list', async (uid, _req, res) => {
  res.status(200).json({ steps: await listSteps(uid) })
})
export const postStepLog = wrap('activity:steps:create', async (uid, req, res) => {
  res.status(201).json({ entry: await logSteps(uid, req.body) })
})

// Progress
export const getWeightHistory = wrap('progress:weight:list', async (uid, _req, res) => {
  res.status(200).json({ weights: await listWeightLogs(uid) })
})
export const postWeightEntry = wrap('progress:weight:create', async (uid, req, res) => {
  res.status(201).json({ entry: await logWeight(uid, req.body) })
})

// Sleep & Wellness
export const getRecoveryHistory = wrap('wellness:recovery:list', async (uid, _req, res) => {
  res.status(200).json({ entries: await listRecoveryLogs(uid) })
})
export const postRecoveryEntry = wrap('wellness:recovery:create', async (uid, req, res) => {
  res.status(201).json({ entries: await logRecovery(uid, req.body) })
})

// AI Chat History
export const getChat = wrap('chat:get', async (uid, _req, res) => {
  res.status(200).json({ messages: await getChatHistory(uid) })
})
export const postChat = wrap('chat:append', async (uid, req, res) => {
  res.status(201).json({ messages: await saveChatMessages(uid, req.body) })
})
export const deleteChat = wrap('chat:clear', async (uid, _req, res) => {
  await clearChatHistory(uid)
  res.status(200).json({ cleared: true })
})
