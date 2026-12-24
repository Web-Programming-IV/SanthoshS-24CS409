import assert from 'node:assert/strict'
import test from 'node:test'
import express, { type RequestHandler } from 'express'
import mongoose from 'mongoose'
import User from '../models/User.js'
import { createProfileRouter } from '../routes/profile.js'
import healthRouter from '../routes/health.js'
import { classifyFirebaseTokenError, verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'
import { ProfileServiceError, validateProfilePatch } from '../services/profileService.js'
import { getProfileForUid } from '../services/profileService.js'
import { DatabaseUnavailableError, ensureDatabaseConnected, getDatabaseStatus } from '../config/database.js'
import type { AuthenticatedUser } from '../types/authenticatedUser.js'

const userA: AuthenticatedUser = { uid: 'synthetic-user-a', email: 'a@example.test', emailVerified: true }
const userB: AuthenticatedUser = { uid: 'synthetic-user-b', emailVerified: false }

test('profile User model and health check share the default Mongoose connection', async () => {
  assert.equal(User.db, mongoose.connection)
  assert.equal(User.collection.collectionName, 'users')
  const app = express()
  app.use('/api', healthRouter)
  const server = app.listen(0)
  await new Promise<void>(resolve => server.once('listening', resolve))
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`)
    const payload = await response.json() as { database: ReturnType<typeof getDatabaseStatus> }
    assert.equal(payload.database.connected, getDatabaseStatus().connected)
    assert.equal(payload.database.status, getDatabaseStatus().status)
    assert.equal(payload.database.configuredName, 'fitlife_ai')
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
})

test('Firebase token failures distinguish expired, revoked, invalid and wrong-project tokens', () => {
  assert.equal(classifyFirebaseTokenError(Object.assign(new Error('expired'), { code: 'auth/id-token-expired' })).code, 'AUTH_TOKEN_EXPIRED')
  assert.equal(classifyFirebaseTokenError(Object.assign(new Error('revoked'), { code: 'auth/id-token-revoked' })).code, 'AUTH_TOKEN_REVOKED')
  assert.equal(classifyFirebaseTokenError(Object.assign(new Error('bad token'), { code: 'auth/invalid-id-token' })).code, 'AUTH_TOKEN_INVALID')
  assert.equal(classifyFirebaseTokenError(Object.assign(new Error('Firebase ID token has incorrect "aud" (audience) claim.'), { code: 'auth/argument-error' })).code, 'AUTH_TOKEN_PROJECT_MISMATCH')
  assert.equal(classifyFirebaseTokenError(Object.assign(new Error('disabled'), { code: 'auth/user-disabled' })).status, 403)
})

function authAs(identity?: AuthenticatedUser, status = 401): RequestHandler {
  return (request, response, next) => {
    if (!identity) { response.status(status).json({ status: 'error', code: 'AUTH_TOKEN_INVALID', message: 'Invalid synthetic token.' }); return }
    request.authenticatedUser = identity
    next()
  }
}

async function appRequest(method: 'GET' | 'PATCH', path: string, options: { identity?: AuthenticatedUser; body?: unknown; authenticate?: RequestHandler; logger?: (event: string, details: { operation: 'get' | 'patch'; errorName: string; errorCode?: string | number; databaseReadyState?: number }) => void; diagnostic?: (event: string, details: Record<string, string | number | boolean | null>) => void; service?: { get: (uid: string) => Promise<unknown>; patch: (identity: AuthenticatedUser, body: unknown) => Promise<unknown> } } = {}) {
  const app = express()
  app.use(express.json())
  app.use(createProfileRouter({ authenticate: options.authenticate ?? authAs(options.identity), service: options.service, logger: options.logger, diagnostic: options.diagnostic }))
  const server = app.listen(0)
  await new Promise<void>(resolve => server.once('listening', resolve))
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    return await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    })
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
}

test('profile patch validation rejects owner and unknown fields and preserves separate goal fields', () => {
  assert.deepEqual(validateProfilePatch({ goal: 'Build strength', fitnessGoal: 'Muscle gain', age: 36 }), { goal: 'Build strength', fitnessGoal: 'Muscle gain', age: 36 })
  assert.throws(() => validateProfilePatch({ firebaseUid: userB.uid }), (error: unknown) => error instanceof ProfileServiceError && error.code === 'INVALID_PROFILE_FIELD')
  assert.throws(() => validateProfilePatch({ email: 'spoof@example.test' }))
  assert.throws(() => validateProfilePatch({ fitnessGoal: 'Unknown enum' }))
  assert.throws(() => validateProfilePatch({ age: 0 }))
  assert.deepEqual(validateProfilePatch({ phoneNumber: '  ' }), { phoneNumber: null })
})

test('settings patches require revision, valid fields and preserve caller supplied revision for CAS', () => {
  assert.deepEqual(validateProfilePatch({ settings: { revision: 3, preferences: { workout: false } } }), { settings: { revision: 3, preferences: { workout: false } } })
  assert.throws(() => validateProfilePatch({ settings: { revision: 1, preferences: { workout: 'false' } } }))
  assert.throws(() => validateProfilePatch({ settings: { revision: 1, admin: true } }))
})

test('GET and PATCH pass only verified middleware identity to the profile service', async () => {
  const calls: string[] = []
  const service = {
    get: async (uid: string) => { calls.push(`get:${uid}`); return { name: 'Synthetic A' } },
    patch: async (identity: AuthenticatedUser, body: unknown) => { calls.push(`patch:${identity.uid}:${JSON.stringify(body)}`); return { goal: (body as { goal: string }).goal } },
  }
  const getResponse = await appRequest('GET', '/profile', { identity: userA, service })
  assert.equal(getResponse.status, 200)
  assert.deepEqual(await getResponse.json(), { profile: { name: 'Synthetic A' } })
  const patchResponse = await appRequest('PATCH', '/profile', { identity: userA, body: { goal: 'Build strength', firebaseUid: userB.uid }, service })
  assert.equal(patchResponse.status, 200)
  assert.deepEqual(await patchResponse.json(), { profile: { goal: 'Build strength' } })
  assert.deepEqual(calls, ['get:synthetic-user-a', `patch:synthetic-user-a:{"goal":"Build strength","firebaseUid":"${userB.uid}"}`])
  assert.notEqual(userA.uid, userB.uid)
})

test('verified user with no stored profile receives null for onboarding', async () => {
  const response = await appRequest('GET', '/profile', { identity: userA, service: { get: async () => null, patch: async () => ({}) } })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { profile: null })
})

test('profile diagnostics record safe request and query outcomes without exposing UID or profile data', async () => {
  const events: Array<{ event: string; details: Record<string, string | number | boolean | null> }> = []
  const response = await appRequest('GET', '/profile', {
    identity: userA,
    service: { get: async () => ({ name: 'Private synthetic name' }), patch: async () => ({}) },
    diagnostic: (event, details) => events.push({ event, details }),
  })
  assert.equal(response.status, 200)
  assert.deepEqual(events.map(item => item.event), ['Profile request reached route.', 'Profile query completed.', 'Profile response sent.'])
  assert.equal(events[0]?.details['authenticatedUidPresent'], true)
  assert.equal(events[1]?.details['profileFound'], true)
  assert.equal(events[2]?.details['httpStatus'], 200)
  assert.equal(JSON.stringify(events).includes(userA.uid), false)
  assert.equal(JSON.stringify(events).includes('Private synthetic name'), false)
})

test('existing incomplete and legacy profile fields are returned without being discarded', async () => {
  const profile = { name: 'Synthetic A', goal: 'Legacy goal', experience: 'Intermediate', profileComplete: false }
  const response = await appRequest('GET', '/profile', { identity: userA, service: { get: async () => profile, patch: async () => ({}) } })
  assert.equal(response.status, 200)
  assert.deepEqual((await response.json()).profile, profile)
})

test('database service errors keep their status and code at the profile route', async () => {
  const response = await appRequest('GET', '/profile', {
    identity: userA,
    service: { get: async () => { throw new ProfileServiceError(503, 'DATABASE_UNAVAILABLE', 'Profile storage is temporarily unavailable.') }, patch: async () => ({}) },
    logger: () => undefined,
  })
  assert.equal(response.status, 503)
  assert.equal((await response.json()).code, 'DATABASE_UNAVAILABLE')
})

test('MongoDB server-selection exceptions become a safe database 503', async () => {
  const response = await appRequest('GET', '/profile', {
    identity: userA,
    service: { get: async () => { throw Object.assign(new Error('private database diagnostic'), { name: 'MongooseServerSelectionError' }) }, patch: async () => ({}) },
    logger: () => undefined,
  })
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { status: 'error', code: 'DATABASE_UNAVAILABLE', message: 'Profile storage is temporarily unavailable.' })
})

test('Mongoose query-buffer timeout is a database availability 503', async () => {
  const response = await appRequest('GET', '/profile', {
    identity: userA,
    service: { get: async () => { throw Object.assign(new Error('Operation buffering timed out'), { name: 'MongooseError' }) }, patch: async () => ({}) },
    logger: () => undefined,
  })
  assert.equal(response.status, 503)
  assert.equal((await response.json()).code, 'DATABASE_UNAVAILABLE')
})

test('MongoDB operation timeout is reported as 504 instead of connection unavailable', async () => {
  const response = await appRequest('GET', '/profile', {
    identity: userA,
    service: { get: async () => { throw Object.assign(new Error('query timeout'), { name: 'MongoOperationTimeoutError' }) }, patch: async () => ({}) },
    logger: () => undefined,
  })
  assert.equal(response.status, 504)
  assert.equal((await response.json()).code, 'PROFILE_QUERY_TIMEOUT')
})

test('disconnected MongoDB connection is re-established before profile reads', async () => {
  let readyState = 0
  let attempts = 0
  await ensureDatabaseConnected(() => readyState, async () => { attempts++; readyState = 1 })
  assert.equal(readyState, 1)
  assert.equal(attempts, 1)
})

test('MongoDB reconnect failure retains safe underlying exception metadata', async () => {
  const failure = Object.assign(new Error('private connection detail'), { code: 'ECONNREFUSED' })
  await assert.rejects(
    () => ensureDatabaseConnected(() => 0, async () => { throw failure }),
    (error: unknown) => error instanceof DatabaseUnavailableError && error.cause === failure && error.readyState === 0,
  )
})

test('database-unavailable diagnostics include safe query operation and underlying connection type', async () => {
  const diagnostics: Array<{ event: string; details: { operation: string; errorName: string; errorCode?: string | number; databaseReadyState?: number } }> = []
  const cause = new DatabaseUnavailableError(0, Object.assign(new Error('private network detail'), { name: 'MongooseServerSelectionError', code: 'ECONNREFUSED' }))
  const response = await appRequest('GET', '/profile', {
    identity: userA,
    service: { get: async () => { throw new ProfileServiceError(503, 'DATABASE_UNAVAILABLE', 'Profile storage is temporarily unavailable.', undefined, cause) }, patch: async () => ({}) },
    logger: (event, details) => diagnostics.push({ event, details }),
  })
  assert.equal(response.status, 503)
  assert.deepEqual(diagnostics, [{ event: 'Profile API database connection unavailable.', details: { operation: 'get', errorName: 'MongooseServerSelectionError', errorCode: 'ECONNREFUSED', databaseReadyState: 0 } }])
})

test('unexpected profile exceptions return a safe response and log only exception metadata', async () => {
  const diagnostics: Array<{ event: string; details: { operation: 'get' | 'patch'; errorName: string; errorCode?: string | number; databaseReadyState?: number } }> = []
  const response = await appRequest('GET', '/profile', {
    identity: userA,
    service: { get: async () => { throw Object.assign(new TypeError('private diagnostic detail'), { code: 'SYNTHETIC_FAILURE' }) }, patch: async () => ({}) },
    logger: (event, details) => diagnostics.push({ event, details }),
  })
  assert.equal(response.status, 500)
  assert.deepEqual(await response.json(), { status: 'error', code: 'PROFILE_API_ERROR', message: 'Profile service is temporarily unavailable.' })
  assert.deepEqual(diagnostics, [{ event: 'Profile API operation failed.', details: { operation: 'get', errorName: 'TypeError', errorCode: 'SYNTHETIC_FAILURE' } }])
})

test('malformed circular profile data is contained and logged as a serialization exception', async () => {
  const profile: Record<string, unknown> = { name: 'Synthetic A' }
  profile['legacy'] = profile
  const diagnostics: Array<{ errorName: string }> = []
  const response = await appRequest('GET', '/profile', {
    identity: userA,
    service: { get: async () => profile, patch: async () => ({}) },
    logger: (_event, details) => diagnostics.push({ errorName: details.errorName }),
  })
  assert.equal(response.status, 500)
  assert.equal((await response.json()).code, 'PROFILE_API_ERROR')
  assert.deepEqual(diagnostics, [{ errorName: 'TypeError' }])
})

test('MongoDB unavailable is reported as DATABASE_UNAVAILABLE', async () => {
  await assert.rejects(
    () => getProfileForUid('synthetic-user-a'),
    (error: unknown) => error instanceof ProfileServiceError && error.statusCode === 503 && error.code === 'DATABASE_UNAVAILABLE',
  )
})

test('missing and invalid synthetic tokens are rejected by the route guard', async () => {
  const missing = await appRequest('GET', '/profile')
  assert.equal(missing.status, 401)
  const invalid = await appRequest('GET', '/profile', { identity: undefined })
  assert.equal(invalid.status, 401)
})

test('default profile verification reports unavailable when Firebase Admin credentials are absent', async () => {
  const names = ['FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'] as const
  const previous = names.map(name => process.env[name])
  for (const name of names) delete process.env[name]
  try {
    const app = express()
    app.use(express.json())
    app.use(createProfileRouter({ authenticate: verifyFirebaseToken }))
    const server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', resolve))
    try {
      const address = server.address()
      assert.ok(address && typeof address !== 'string')
      const response = await fetch(`http://127.0.0.1:${address.port}/profile`, { headers: { Authorization: 'Bearer synthetic-id-token' } })
      assert.equal(response.status, 503)
      assert.deepEqual(await response.json(), { status: 'error', code: 'AUTH_SERVICE_UNAVAILABLE', message: 'Authentication verification is not configured.' })
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    }
  } finally {
    names.forEach((name, index) => { if (previous[index] === undefined) delete process.env[name]; else process.env[name] = previous[index] })
  }
})
