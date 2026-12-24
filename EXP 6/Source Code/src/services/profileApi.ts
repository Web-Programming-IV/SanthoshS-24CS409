import type { User } from 'firebase/auth'

export type ProfileRecord = Record<string, unknown> & { settings?: { theme?: 'light' | 'dark'; preferences?: { workout?: boolean; progress?: boolean; tips?: boolean }; revision?: number } }
export class ProfileApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly settings?: unknown
  constructor(message: string, status: number, code?: string, settings?: unknown) { super(message); this.name = 'ProfileApiError'; this.status = status; this.code = code; this.settings = settings }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalidProfileResponse(): ProfileApiError {
  return new ProfileApiError('The profile API returned an invalid response. Retry, and contact support if it continues.', 502, 'PROFILE_RESPONSE_INVALID')
}

const apiBaseUrl = (import.meta.env?.VITE_FITLIFE_API_BASE_URL?.trim() || 'http://localhost:5000/api').replace(/\/+$/, '')

async function request<T>(user: User, method: 'GET' | 'PATCH', body?: unknown): Promise<T> {
  const send = async (token: string): Promise<Response> => {
    try {
      return await fetch(`${apiBaseUrl}/profile`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    } catch {
      throw new ProfileApiError('FitLife profile service could not be reached. Check the backend connection and retry.', 0, 'PROFILE_NETWORK_ERROR')
    }
  }

  let response: Response
  try {
    response = await send(await user.getIdToken())
  } catch (error) {
    if (error instanceof ProfileApiError) throw error
    throw new ProfileApiError('Could not get a Firebase sign-in token. Sign in again and retry.', 0, 'FIREBASE_TOKEN_ERROR')
  }

  let decodedPayload: unknown = await response.json().catch(() => undefined)
  let payload = isRecord(decodedPayload) ? decodedPayload as { profile?: unknown; code?: string; message?: string; settings?: unknown } : {}
  if (response.status === 401 && ['AUTH_TOKEN_INVALID', 'AUTH_TOKEN_EXPIRED'].includes(payload.code ?? '')) {
    try {
      response = await send(await user.getIdToken(true))
      decodedPayload = await response.json().catch(() => undefined)
      payload = isRecord(decodedPayload) ? decodedPayload as { profile?: unknown; code?: string; message?: string; settings?: unknown } : {}
    } catch (error) {
      if (error instanceof ProfileApiError) throw error
      throw new ProfileApiError('Could not refresh the Firebase sign-in token. Sign in again and retry.', 0, 'FIREBASE_TOKEN_ERROR')
    }
  }
  if (!response.ok) {
    const authMessages: Record<string, string> = {
      AUTH_TOKEN_EXPIRED: 'Your Firebase sign-in expired. Sign out and sign in again.',
      AUTH_TOKEN_INVALID: 'Firebase rejected this sign-in token after refresh. Sign out and sign in again.',
      AUTH_TOKEN_REVOKED: 'Your Firebase sign-in was revoked. Sign out and sign in again.',
      AUTH_TOKEN_PROJECT_MISMATCH: 'This app and the profile API are configured for different Firebase projects.',
      AUTH_USER_DISABLED: 'This Firebase account is disabled. Contact support for help.',
      AUTH_SERVICE_UNAVAILABLE: 'Firebase token verification is temporarily unavailable. Retry in a moment.',
      DATABASE_UNAVAILABLE: 'Profile storage is unavailable. Retry when the backend database reconnects.',
      PROFILE_QUERY_TIMEOUT: 'The profile lookup timed out. Retry in a moment.',
    }
    throw new ProfileApiError(authMessages[payload.code ?? ''] || payload.message || 'Profile request failed.', response.status, payload.code, payload.settings)
  }
  if (!isRecord(decodedPayload)) throw invalidProfileResponse()
  return payload as T
}

export async function getProfile(user: User): Promise<ProfileRecord | null> {
  const result = await request<{ profile: ProfileRecord | null }>(user, 'GET')
  if (!Object.hasOwn(result, 'profile')) throw invalidProfileResponse()
  if (result.profile === null) return null
  if (!isRecord(result.profile)) throw invalidProfileResponse()
  return result.profile as ProfileRecord
}

export async function patchProfile(user: User, patch: Record<string, unknown>): Promise<ProfileRecord> {
  const result = await request<{ profile: ProfileRecord }>(user, 'PATCH', patch)
  if (!isRecord(result.profile)) throw invalidProfileResponse()
  return result.profile as ProfileRecord
}
