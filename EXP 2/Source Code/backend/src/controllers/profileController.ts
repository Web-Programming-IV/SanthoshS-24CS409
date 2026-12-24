import type { RequestHandler, Response } from 'express'
import { getDatabaseStatus } from '../config/database.js'
import { getProfileForUid, patchProfileForUser, ProfileServiceError } from '../services/profileService.js'
import type { AuthenticatedUser } from '../types/authenticatedUser.js'

export type ProfileService = {
  get: (uid: string) => Promise<unknown>
  patch: (identity: AuthenticatedUser, body: unknown) => Promise<unknown>
}

export type ProfileFailureLogger = (event: string, details: { operation: 'get' | 'patch'; errorName: string; errorCode?: string | number; databaseReadyState?: number }) => void
export type ProfileDiagnosticLogger = (event: string, details: Record<string, string | number | boolean | null>) => void

export function logProfileDiagnostic(event: string, details: Record<string, string | number | boolean | null>) {
  if (process.env.NODE_ENV !== 'production' && process.env.PROFILE_DIAGNOSTICS === 'true') {
    console.info(event, details)
  }
}

export function createProfileHandlers(options: { service?: ProfileService; logger?: ProfileFailureLogger; diagnostic?: ProfileDiagnosticLogger } = {}) {
  const service = options.service ?? { get: getProfileForUid, patch: patchProfileForUser }
  const logger = options.logger ?? ((event, details) => console.error(event, details))
  const diagnostic = options.diagnostic ?? logProfileDiagnostic

  const getProfile: RequestHandler = async (request, response) => {
    diagnostic('Profile request reached route.', { operation: 'get', authenticatedUidPresent: Boolean(request.authenticatedUser), databaseReadyState: getDatabaseStatus().status })
    try {
      const identity = request.authenticatedUser
      if (!identity) { response.status(401).json({ status: 'error', code: 'AUTH_TOKEN_REQUIRED', message: 'A Firebase ID token is required.' }); return }
      const profile = await service.get(identity.uid)
      diagnostic('Profile query completed.', { operation: 'get', profileFound: profile !== null && profile !== undefined })
      response.status(200).json({ profile })
      diagnostic('Profile response sent.', { operation: 'get', httpStatus: 200, profileFound: profile !== null && profile !== undefined })
    } catch (error) {
      sendProfileError(response, error, 'get', logger)
      diagnostic('Profile request failed.', { operation: 'get', httpStatus: response.statusCode, errorCode: error instanceof ProfileServiceError ? error.code : 'PROFILE_API_ERROR' })
    }
  }

  const updateProfile: RequestHandler = async (request, response) => {
    try {
      const identity = request.authenticatedUser
      if (!identity) { response.status(401).json({ status: 'error', code: 'AUTH_TOKEN_REQUIRED', message: 'A Firebase ID token is required.' }); return }
      const profile = await service.patch(identity, request.body)
      response.status(200).json({ profile })
      diagnostic('Profile response sent.', { operation: 'patch', httpStatus: 200, profileFound: profile !== null && profile !== undefined })
    } catch (error) {
      sendProfileError(response, error, 'patch', logger)
      diagnostic('Profile request failed.', { operation: 'patch', httpStatus: response.statusCode, errorCode: error instanceof ProfileServiceError ? error.code : 'PROFILE_API_ERROR' })
    }
  }

  return { getProfile, updateProfile }
}

function sendProfileError(response: Response, error: unknown, operation: 'get' | 'patch', logger: ProfileFailureLogger) {
  if (error instanceof ProfileServiceError) {
    if (error.code === 'DATABASE_UNAVAILABLE') {
      const cause = error.cause
      const underlying = typeof cause === 'object' && cause !== null && 'cause' in cause ? cause.cause : cause
      const details = typeof underlying === 'object' && underlying !== null ? underlying as { name?: unknown; code?: unknown } : undefined
      const errorName = typeof details?.name === 'string' ? details.name : cause instanceof Error ? cause.name : 'DatabaseUnavailableError'
      const rawCode = details?.code ?? (cause instanceof Error && 'code' in cause ? (cause as Error & { code?: unknown }).code : error.code)
      const errorCode = typeof rawCode === 'number' || (typeof rawCode === 'string' && /^[A-Z0-9_/-]{1,64}$/.test(rawCode)) ? rawCode : error.code
      const databaseReadyState = typeof cause === 'object' && cause !== null && 'readyState' in cause && typeof cause.readyState === 'number' ? cause.readyState : undefined
      logger('Profile API database connection unavailable.', { operation, errorName, errorCode, ...(databaseReadyState === undefined ? {} : { databaseReadyState }) })
    }
    response.status(error.statusCode).json({ status: 'error', code: error.code, message: error.message, ...(error.statusCode === 409 ? { settings: error.currentSettings } : {}) })
    return
  }
  const errorName = typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string' ? error.name : 'UnknownError'
  const rawCode = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  const errorCode = typeof rawCode === 'number' || (typeof rawCode === 'string' && /^[A-Z0-9_/-]{1,64}$/.test(rawCode)) ? rawCode : undefined
  logger('Profile API operation failed.', { operation, errorName, ...(errorCode === undefined ? {} : { errorCode }) })

  if (errorName === 'ValidationError') {
    response.status(400).json({ status: 'error', code: 'INVALID_PROFILE_FIELD', message: 'Profile values are invalid.' })
    return
  }
  const isMongoAuthError = errorName === 'MongoServerError' && (rawCode === 8000 || rawCode === 13)
  if (isMongoAuthError) {
    response.status(503).json({ status: 'error', code: 'DATABASE_PERMISSION_DENIED', message: 'Database user does not have permission to access profile storage. Check MongoDB Atlas Database Access roles for fitlife_ai.' })
    return
  }
  const isMongoConnectionError = ['MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoServerSelectionError', 'MongooseServerSelectionError', 'MongoTopologyClosedError', 'MongoWaitQueueTimeoutError', 'MongoNotConnectedError'].includes(errorName)
  const isMongooseBufferTimeout = errorName === 'MongooseError' && error instanceof Error && /buffering timed out/i.test(error.message)
  if (isMongoConnectionError || isMongooseBufferTimeout) {
    response.status(503).json({ status: 'error', code: 'DATABASE_UNAVAILABLE', message: 'Profile storage is temporarily unavailable.' })
    return
  }
  if (errorName === 'MongoOperationTimeoutError' || rawCode === 50) {
    response.status(504).json({ status: 'error', code: 'PROFILE_QUERY_TIMEOUT', message: 'The profile database query timed out. Retry in a moment.' })
    return
  }
  response.status(500).json({ status: 'error', code: 'PROFILE_API_ERROR', message: 'Profile service is temporarily unavailable.' })
}
