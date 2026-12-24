import { ensureDatabaseConnected } from '../config/database.js'
import { activityLevels, fitnessGoals, User, userGenders, type UserRecord } from '../models/User.js'
import type { AuthenticatedUser } from '../types/authenticatedUser.js'

export class ProfileServiceError extends Error {
  constructor(public readonly statusCode: number, public readonly code: string, message: string, public readonly currentSettings?: unknown, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'ProfileServiceError'
  }
}

const writableFields = new Set(['name', 'phoneNumber', 'age', 'gender', 'height', 'weight', 'fitnessGoal', 'activityLevel', 'goal', 'experience', 'workout', 'days', 'diet', 'profileComplete', 'settings'])
const stringLimits: Record<string, number> = { name: 120, phoneNumber: 32, goal: 160, experience: 80, workout: 120, diet: 100 }
const safeFields = ['name', 'email', 'phoneNumber', 'age', 'gender', 'height', 'weight', 'fitnessGoal', 'activityLevel', 'goal', 'experience', 'workout', 'days', 'diet', 'profileComplete', 'settings', 'createdAt', 'updatedAt'] as const

function invalid(message: string): never { throw new ProfileServiceError(400, 'INVALID_PROFILE_FIELD', message) }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value) }

function validateScalar(field: string, value: unknown): unknown {
  if (value === null) return null
  if (field in stringLimits) {
    if (typeof value !== 'string') invalid(`${field} must be a string.`)
    const trimmed = value.trim()
    if (trimmed.length > stringLimits[field]) invalid(`${field} is too long.`)
    if (field === 'name' && !trimmed) invalid('name cannot be blank.')
    return trimmed || null
  }
  if (field === 'gender') { if (typeof value !== 'string' || !userGenders.includes(value as typeof userGenders[number])) invalid('gender is invalid.'); return value }
  if (field === 'fitnessGoal') { if (typeof value !== 'string' || !fitnessGoals.includes(value as typeof fitnessGoals[number])) invalid('fitnessGoal is invalid.'); return value }
  if (field === 'activityLevel') { if (typeof value !== 'string' || !activityLevels.includes(value as typeof activityLevels[number])) invalid('activityLevel is invalid.'); return value }
  if (field === 'profileComplete') { if (typeof value !== 'boolean') invalid('profileComplete must be a boolean.'); return value }
  const ranges: Record<string, [number, number, boolean]> = { age: [13, 120, true], height: [70, 250, false], weight: [20, 500, false], days: [2, 6, true] }
  const range = ranges[field]
  if (!range || typeof value !== 'number' || !Number.isFinite(value) || value < range[0] || value > range[1] || (range[2] && !Number.isInteger(value))) invalid(`${field} is outside its allowed range.`)
  return value
}

function validateSettings(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) invalid('settings must be an object.')
  const allowed = new Set(['revision', 'theme', 'preferences', 'updatedByDeviceId'])
  for (const key of Object.keys(value)) if (!allowed.has(key)) invalid(`settings.${key} is not writable.`)
  if (!Number.isInteger(value.revision) || (value.revision as number) < 0) invalid('settings.revision must be a non-negative integer.')
  const patch: Record<string, unknown> = { revision: Number(value.revision) + 1, updatedAt: new Date() }
  if ('theme' in value) {
    if (value.theme !== 'light' && value.theme !== 'dark') invalid('settings.theme is invalid.')
    patch['settings.theme'] = value.theme
  }
  if ('updatedByDeviceId' in value) {
    if (typeof value.updatedByDeviceId !== 'string' || value.updatedByDeviceId.length > 128) invalid('settings.updatedByDeviceId is invalid.')
    patch['settings.updatedByDeviceId'] = value.updatedByDeviceId
  }
  if ('preferences' in value) {
    if (!isRecord(value.preferences)) invalid('settings.preferences must be an object.')
    for (const key of Object.keys(value.preferences)) {
      if (!['workout', 'progress', 'tips'].includes(key) || typeof value.preferences[key] !== 'boolean') invalid(`settings.preferences.${key} is invalid.`)
      patch[`settings.preferences.${key}`] = value.preferences[key]
    }
    if (Object.keys(value.preferences).length === 0) invalid('settings.preferences must contain a preference.')
  }
  if (!('theme' in value) && !('preferences' in value) && !('updatedByDeviceId' in value)) invalid('settings must include a setting to update.')
  return patch
}

export function validateProfilePatch(body: unknown): Record<string, unknown> {
  if (!isRecord(body) || Object.keys(body).length === 0) invalid('A non-empty profile object is required.')
  const normalized: Record<string, unknown> = {}
  for (const [field, value] of Object.entries(body)) {
    if (!writableFields.has(field)) invalid(`${field} is not writable.`)
    if (field === 'settings') {
      validateSettings(value)
      normalized.settings = value
    } else normalized[field] = validateScalar(field, value)
  }
  return normalized
}

function project(document: unknown): Record<string, unknown> | null {
  if (!document) return null
  const raw = typeof (document as { toObject?: unknown }).toObject === 'function'
    ? (document as { toObject: () => Record<string, unknown> }).toObject()
    : document as Record<string, unknown>
  return Object.fromEntries(safeFields.filter(field => raw[field] !== undefined).map(field => [field, raw[field]]))
}

async function ensureDatabase(): Promise<void> {
  try {
    await ensureDatabaseConnected()
  } catch (error) {
    throw new ProfileServiceError(503, 'DATABASE_UNAVAILABLE', 'Profile storage is temporarily unavailable.', undefined, error)
  }
}

export async function getProfileForUid(uid: string) {
  await ensureDatabase()
  return project(await User.findOne({ firebaseUid: uid }).select(safeFields.join(' ')).lean())
}

export async function patchProfileForUser(identity: AuthenticatedUser, body: unknown) {
  const validatedBody = validateProfilePatch(body)
  await ensureDatabase()

  const update: Record<string, unknown> = { $set: {}, $unset: {}, $setOnInsert: { firebaseUid: identity.uid, ...(identity.email ? { email: identity.email } : {}) } }
  for (const [field, value] of Object.entries(validatedBody)) {
    if (field === 'settings') continue
    const normalized = validateScalar(field, value)
    if (normalized === null) (update.$unset as Record<string, unknown>)[field] = 1
    else (update.$set as Record<string, unknown>)[field] = normalized
  }
  const current = 'settings' in validatedBody ? validateSettings(validatedBody.settings) : undefined
  const expectedRevision = isRecord(validatedBody.settings) ? validatedBody.settings.revision as number : undefined
  if (current) {
    const set = update.$set as Record<string, unknown>
    for (const [path, value] of Object.entries(current)) if (path !== 'revision' && path !== 'updatedAt') set[path] = value
  }
  if (current) {
    const set = update.$set as Record<string, unknown>
    set['settings.revision'] = Number(current.revision)
    set['settings.updatedAt'] = current.updatedAt
  }
  if (Object.keys(update.$unset as object).length === 0) delete update.$unset
  if (Object.keys(update.$set as object).length === 0) delete update.$set

  const filter: Record<string, unknown> = { firebaseUid: identity.uid }
  if (expectedRevision !== undefined) {
    filter.$or = expectedRevision === 0
      ? [{ 'settings.revision': 0 }, { 'settings.revision': { $exists: false } }]
      : [{ 'settings.revision': expectedRevision }]
  }
  try {
    const result = await User.findOneAndUpdate(filter, update, { new: true, upsert: expectedRevision === undefined || expectedRevision === 0, runValidators: true, setDefaultsOnInsert: false, context: 'query' })
    if (result) return project(result)
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error
  }
  const latest = await User.findOne({ firebaseUid: identity.uid }).select(safeFields.join(' '))
  const latestSettings = latest ? (latest as unknown as UserRecord).settings : undefined
  if (expectedRevision !== undefined) throw new ProfileServiceError(409, 'SETTINGS_REVISION_CONFLICT', 'Settings were updated on another device. Current settings are returned.', latestSettings ?? null)
  if (latest) return project(latest)
  throw new ProfileServiceError(503, 'PROFILE_WRITE_UNAVAILABLE', 'Profile update could not be confirmed.')
}
