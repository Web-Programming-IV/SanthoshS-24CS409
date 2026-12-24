import type { RequestHandler } from 'express'
import { FirebaseAdminConfigurationError, getFirebaseAdminAuth } from '../config/firebaseAdmin.js'
import type { AuthenticatedUser } from '../types/authenticatedUser.js'

type FirebaseTokenError = Error & { code?: string }

function logAuthDiagnostic(event: string, details: Record<string, string | number | boolean>) {
  if (process.env.NODE_ENV !== 'production' && process.env.PROFILE_DIAGNOSTICS === 'true') {
    console.info(event, details)
  }
}

function firebaseError(error: unknown): { code?: string; message: string } {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const firebaseError = error as FirebaseTokenError
    return { code: typeof firebaseError.code === 'string' ? firebaseError.code : undefined, message: firebaseError.message }
  }
  return { message: error instanceof Error ? error.message : '' }
}

export function classifyFirebaseTokenError(error: unknown): { status: number; code: string; message: string } {
  const failure = firebaseError(error)
  if (failure.code === 'auth/id-token-expired') return { status: 401, code: 'AUTH_TOKEN_EXPIRED', message: 'The Firebase ID token expired.' }
  if (failure.code === 'auth/id-token-revoked') return { status: 401, code: 'AUTH_TOKEN_REVOKED', message: 'The Firebase ID token was revoked. Sign in again.' }
  if (failure.code === 'auth/user-disabled') return { status: 403, code: 'AUTH_USER_DISABLED', message: 'This Firebase account is disabled.' }
  if (failure.code === 'auth/argument-error' && /incorrect\s+["'](?:aud|iss)["']|audience|issuer/i.test(failure.message)) {
    return { status: 401, code: 'AUTH_TOKEN_PROJECT_MISMATCH', message: 'The Firebase ID token does not match this API project.' }
  }
  if (failure.code === 'auth/argument-error' || failure.code === 'auth/invalid-id-token') {
    return { status: 401, code: 'AUTH_TOKEN_INVALID', message: 'The Firebase ID token is invalid.' }
  }
  return { status: 503, code: 'AUTH_SERVICE_UNAVAILABLE', message: 'Authentication verification is temporarily unavailable.' }
}

function sendAuthError(response: Parameters<RequestHandler>[1], statusCode: number, code: string, message: string) {
  response.status(statusCode).json({ status: 'error', code, message })
}

export const verifyFirebaseToken: RequestHandler = async (request, response, next) => {
  const authorization = request.get('authorization')
  if (!authorization) {
    logAuthDiagnostic('Profile authentication rejected.', { reason: 'token_missing' })
    sendAuthError(response, 401, 'AUTH_TOKEN_REQUIRED', 'A Firebase ID token is required.')
    return
  }

  const parts = authorization.trim().split(/\s+/)
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    logAuthDiagnostic('Profile authentication rejected.', { reason: 'header_invalid' })
    sendAuthError(response, 401, 'AUTH_HEADER_INVALID', 'Use Authorization: Bearer <token>.')
    return
  }

  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(parts[1], true)
    const identity: AuthenticatedUser = {
      uid: decoded.uid,
      ...(decoded.email ? { email: decoded.email } : {}),
      emailVerified: decoded.email_verified === true,
    }
    request.authenticatedUser = identity
    logAuthDiagnostic('Profile authentication verified.', { verifiedUidPresent: Boolean(identity.uid) })
    next()
  } catch (error) {
    if (error instanceof FirebaseAdminConfigurationError) {
      sendAuthError(response, 503, 'AUTH_SERVICE_UNAVAILABLE', 'Authentication verification is not configured.')
      return
    }

    const failure = classifyFirebaseTokenError(error)
    logAuthDiagnostic('Profile authentication failed.', { errorCode: failure.code, httpStatus: failure.status })
    sendAuthError(response, failure.status, failure.code, failure.message)
  }
}
