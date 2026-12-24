import { Router, type RequestHandler } from 'express'
import {
  createProfileHandlers,
  type ProfileDiagnosticLogger,
  type ProfileFailureLogger,
  type ProfileService,
} from '../controllers/profileController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

export function createProfileRouter(options: { authenticate?: RequestHandler; service?: ProfileService; logger?: ProfileFailureLogger; diagnostic?: ProfileDiagnosticLogger } = {}) {
  const router = Router()
  const authenticate = options.authenticate ?? verifyFirebaseToken
  const { getProfile, updateProfile } = createProfileHandlers(options)

  router.get('/profile', authenticate, getProfile)
  router.patch('/profile', authenticate, updateProfile)
  return router
}

export default createProfileRouter()
