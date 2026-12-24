import mongoose from 'mongoose'
import { ensureDatabaseConnected } from '../config/database.js'
import { ActivityLog } from '../models/ActivityLog.js'
import { AIConversation } from '../models/AIConversation.js'
import { mealTypes, NutritionLog } from '../models/NutritionLog.js'
import { ProgressLog } from '../models/ProgressLog.js'
import { SleepLog } from '../models/SleepLog.js'
import { WaterLog } from '../models/WaterLog.js'
import { WellnessLog } from '../models/WellnessLog.js'
import { Workout } from '../models/Workout.js'

export class TrackerServiceError extends Error {
  constructor(public readonly statusCode: number, public readonly code: string, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'TrackerServiceError'
  }
}

export type WorkoutDto = {
  id: string
  name: string
  category: string
  duration: number
  day: string
  complete: boolean
  completedAt?: string
  setsCompleted?: number
  repsTracked?: number
}

export type MealDto = {
  id: string
  name: string
  meal: string
  calories: number
  protein: number
  carbs: number
  fat: number
  date?: string
}

export type StepLogDto = {
  id: string
  date: string
  steps: number
}

export type WeightLogDto = {
  id: string
  date: string
  weight: number
}

export type RecoveryLogDto = {
  id: string
  date: string
  minutes: number
  mindfulMinutes: number
}

export type ChatMessageDto = {
  role: 'assistant' | 'user'
  text: string
}

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(message: string): never {
  throw new TrackerServiceError(400, 'INVALID_INPUT', message)
}

function assertObjectId(id: string, label: string): mongoose.Types.ObjectId {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new TrackerServiceError(400, 'INVALID_ID', `Invalid ${label} id.`)
  }
  return new mongoose.Types.ObjectId(id)
}

function todayLocalDate(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function normalizeDateKey(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00.000Z`)
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value) return value
  }
  return todayLocalDate()
}

function normalizeTimezone(value: unknown): { timezone?: string; timezoneStatus: 'known' | 'unknown' } {
  if (typeof value === 'string' && value.trim()) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value.trim() })
      return { timezone: value.trim(), timezoneStatus: 'known' }
    } catch {
      return { timezoneStatus: 'unknown' }
    }
  }
  return { timezoneStatus: 'unknown' }
}

function requireString(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string') invalid(`${field} must be a string.`)
  const trimmed = value.trim()
  if (!trimmed) invalid(`${field} is required.`)
  if (trimmed.length > maxLength) invalid(`${field} is too long.`)
  return trimmed
}

function requireNumber(value: unknown, field: string, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    invalid(`${field} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}.`)
  }
  return value
}

function optionalNumber(value: unknown, field: string, min: number, max: number, integer = false): number | undefined {
  if (value === undefined || value === null) return undefined
  return requireNumber(value, field, min, max, integer)
}

async function ensureDatabase(): Promise<void> {
  try {
    await ensureDatabaseConnected()
  } catch (error) {
    throw new TrackerServiceError(503, 'DATABASE_UNAVAILABLE', 'Database storage is temporarily unavailable.', error)
  }
}

function mapWorkout(doc: {
  _id: unknown
  title: string
  category?: string
  duration?: number
  scheduledWeekday?: string
  status?: string
  completedAt?: Date
  setsCompleted?: number
  repsTracked?: number
}): WorkoutDto {
  return {
    id: String(doc._id),
    name: doc.title,
    category: doc.category || 'Strength',
    duration: doc.duration ?? 30,
    day: doc.scheduledWeekday || 'Today',
    complete: doc.status === 'completed',
    ...(doc.completedAt ? { completedAt: new Date(doc.completedAt).toISOString() } : {}),
    ...(doc.setsCompleted !== undefined ? { setsCompleted: doc.setsCompleted } : {}),
    ...(doc.repsTracked !== undefined ? { repsTracked: doc.repsTracked } : {}),
  }
}

function mapMeal(doc: {
  _id: unknown
  foodName: string
  mealType: string
  calories: number
  protein: number
  carbohydrates: number
  fats: number
  localDate?: string
  loggedAt?: Date
}): MealDto {
  const date = doc.localDate ?? (doc.loggedAt ? new Date(doc.loggedAt).toISOString().slice(0, 10) : undefined)
  return {
    id: String(doc._id),
    name: doc.foodName,
    meal: doc.mealType,
    calories: doc.calories,
    protein: doc.protein,
    carbs: doc.carbohydrates,
    fat: doc.fats,
    ...(date ? { date } : {}),
  }
}

export function validateWorkoutCreate(body: unknown) {
  if (!isRecord(body)) invalid('A workout object is required.')
  const name = requireString(body.name, 'name', 160)
  const category = requireString(body.category ?? 'Strength', 'category', 120)
  const duration = requireNumber(body.duration, 'duration', 1, 1440)
  const day = typeof body.day === 'string' && body.day.trim() ? body.day.trim() : 'Today'
  const scheduledWeekday = weekdays.find(weekday => weekday.toLowerCase() === day.toLowerCase())
  const complete = Boolean(body.complete)
  const completedAt = complete
    ? (typeof body.completedAt === 'string' && Number.isFinite(Date.parse(body.completedAt)) ? new Date(body.completedAt) : new Date())
    : undefined
  const setsCompleted = optionalNumber(body.setsCompleted, 'setsCompleted', 0, 10000, true)
  const repsTracked = optionalNumber(body.repsTracked, 'repsTracked', 0, 100000, true)
  const localDate = normalizeDateKey(body.date)
  const tz = normalizeTimezone(body.timezone)

  return {
    title: name,
    category,
    duration,
    ...(scheduledWeekday ? { scheduledWeekday } : {}),
    status: complete ? 'completed' as const : 'planned' as const,
    ...(completedAt ? { completedAt } : {}),
    ...(setsCompleted !== undefined ? { setsCompleted } : {}),
    ...(repsTracked !== undefined ? { repsTracked } : {}),
    localDate,
    ...tz,
  }
}

export function validateMealInput(body: unknown) {
  if (!isRecord(body)) invalid('A meal object is required.')
  const foodName = requireString(body.name, 'name', 180)
  const mealType = requireString(body.meal, 'meal', 40)
  if (!mealTypes.includes(mealType as typeof mealTypes[number])) invalid('meal type is invalid.')
  const calories = requireNumber(body.calories, 'calories', 0, 100000)
  const protein = requireNumber(body.protein ?? 0, 'protein', 0, 10000)
  const carbohydrates = requireNumber(body.carbs ?? 0, 'carbs', 0, 10000)
  const fats = requireNumber(body.fat ?? 0, 'fat', 0, 10000)
  const localDate = normalizeDateKey(body.date)
  const tz = normalizeTimezone(body.timezone)

  return {
    foodName,
    mealType: mealType as typeof mealTypes[number],
    calories,
    protein,
    carbohydrates,
    fats,
    loggedAt: new Date(),
    localDate,
    ...tz,
  }
}

export function validateWaterInput(body: unknown): number {
  if (!isRecord(body)) invalid('A water object is required.')
  return requireNumber(body.glasses, 'glasses', 0, 8, true)
}

export function validateStepsInput(body: unknown) {
  if (!isRecord(body)) invalid('A steps object is required.')
  return {
    steps: requireNumber(body.steps, 'steps', 0, 200000, true),
    localDate: normalizeDateKey(body.date),
    ...normalizeTimezone(body.timezone),
    recordedAt: new Date(),
  }
}

export function validateWeightInput(body: unknown) {
  if (!isRecord(body)) invalid('A weight object is required.')
  return {
    weight: requireNumber(body.weight, 'weight', 20, 500),
    localDate: normalizeDateKey(body.date),
    ...normalizeTimezone(body.timezone),
    recordedAt: new Date(),
  }
}

export function validateRecoveryInput(body: unknown) {
  if (!isRecord(body)) invalid('A recovery entry object is required.')
  const minutes = requireNumber(body.minutes ?? 0, 'minutes', 0, 1440, true)
  const mindfulMinutes = requireNumber(body.mindfulMinutes ?? 0, 'mindfulMinutes', 0, 1440, true)
  if (minutes === 0 && mindfulMinutes === 0) invalid('Provide sleep minutes or mindfulness minutes.')
  return {
    minutes,
    mindfulMinutes,
    localDate: normalizeDateKey(body.date),
    ...normalizeTimezone(body.timezone),
    recordedAt: new Date(),
  }
}

export function validateChatMessagesInput(body: unknown): ChatMessageDto[] {
  if (!isRecord(body) || !Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 50) {
    invalid('messages must be a non-empty array of up to 50 items.')
  }
  return body.messages.map(item => {
    if (!isRecord(item) || (item.role !== 'user' && item.role !== 'assistant') || typeof item.text !== 'string' || !item.text.trim()) {
      invalid('Each message must include role (user or assistant) and non-empty text.')
    }
    return {
      role: item.role,
      text: item.text.slice(0, 8000),
    }
  })
}

// Workouts
export async function listWorkouts(uid: string): Promise<WorkoutDto[]> {
  await ensureDatabase()
  const docs = await Workout.find({ firebaseUid: uid }).sort({ createdAt: -1 }).lean()
  return docs.map(mapWorkout)
}

export async function createWorkout(uid: string, body: unknown): Promise<WorkoutDto> {
  const payload = validateWorkoutCreate(body)
  await ensureDatabase()
  const created = await Workout.create({ firebaseUid: uid, ...payload })
  return mapWorkout(created)
}

export async function updateWorkout(uid: string, id: string, body: unknown): Promise<WorkoutDto> {
  const objectId = assertObjectId(id, 'workout')
  if (!isRecord(body)) invalid('A workout patch object is required.')
  const set: Record<string, unknown> = {}
  const unset: Record<string, unknown> = {}

  if ('name' in body) set.title = requireString(body.name, 'name', 160)
  if ('category' in body) set.category = requireString(body.category, 'category', 120)
  if ('duration' in body) set.duration = requireNumber(body.duration, 'duration', 1, 1440)
  if ('day' in body) {
    const day = typeof body.day === 'string' ? body.day.trim() : ''
    const weekday = weekdays.find(item => item.toLowerCase() === day.toLowerCase())
    if (weekday) set.scheduledWeekday = weekday
    else unset.scheduledWeekday = 1
  }
  if ('complete' in body) {
    if (typeof body.complete !== 'boolean') invalid('complete must be a boolean.')
    set.status = body.complete ? 'completed' : 'planned'
    if (body.complete) {
      set.completedAt = typeof body.completedAt === 'string' && Number.isFinite(Date.parse(body.completedAt))
        ? new Date(body.completedAt)
        : new Date()
    } else {
      unset.completedAt = 1
    }
  }
  if ('setsCompleted' in body) {
    const value = optionalNumber(body.setsCompleted, 'setsCompleted', 0, 10000, true)
    if (value !== undefined) set.setsCompleted = value
  }
  if ('repsTracked' in body) {
    const value = optionalNumber(body.repsTracked, 'repsTracked', 0, 100000, true)
    if (value !== undefined) set.repsTracked = value
  }

  const update: Record<string, unknown> = {}
  if (Object.keys(set).length) update.$set = set
  if (Object.keys(unset).length) update.$unset = unset
  if (!Object.keys(update).length) invalid('No valid workout fields provided.')

  await ensureDatabase()
  const updated = await Workout.findOneAndUpdate(
    { _id: objectId, firebaseUid: uid },
    update,
    { new: true, runValidators: true, context: 'query' },
  ).lean()
  if (!updated) throw new TrackerServiceError(404, 'WORKOUT_NOT_FOUND', 'Workout not found.')
  return mapWorkout(updated)
}

export async function deleteWorkout(uid: string, id: string): Promise<void> {
  const objectId = assertObjectId(id, 'workout')
  await ensureDatabase()
  const deleted = await Workout.findOneAndDelete({ _id: objectId, firebaseUid: uid }).lean()
  if (!deleted) throw new TrackerServiceError(404, 'WORKOUT_NOT_FOUND', 'Workout not found.')
}

export async function replacePlannedWorkouts(uid: string, body: unknown): Promise<WorkoutDto[]> {
  if (!isRecord(body) || !Array.isArray(body.workouts) || body.workouts.length > 21) {
    invalid('workouts must be an array of up to 21 planned items.')
  }
  const payloads = body.workouts.map(item => {
    const parsed = validateWorkoutCreate(item)
    return { firebaseUid: uid, ...parsed, status: 'planned' as const }
  })
  await ensureDatabase()
  await Workout.deleteMany({ firebaseUid: uid, status: { $ne: 'completed' } })
  if (payloads.length) await Workout.insertMany(payloads)
  return listWorkouts(uid)
}

// Nutrition meals
export async function listMeals(uid: string): Promise<MealDto[]> {
  await ensureDatabase()
  const docs = await NutritionLog.find({ firebaseUid: uid }).sort({ loggedAt: -1, createdAt: -1 }).lean()
  return docs.map(mapMeal)
}

export async function createMeal(uid: string, body: unknown): Promise<MealDto> {
  const payload = validateMealInput(body)
  await ensureDatabase()
  const created = await NutritionLog.create({ firebaseUid: uid, ...payload })
  return mapMeal(created)
}

export async function updateMeal(uid: string, id: string, body: unknown): Promise<MealDto> {
  const objectId = assertObjectId(id, 'meal')
  const payload = validateMealInput(body)
  await ensureDatabase()
  const updated = await NutritionLog.findOneAndUpdate(
    { _id: objectId, firebaseUid: uid },
    { $set: payload },
    { new: true, runValidators: true, context: 'query' },
  ).lean()
  if (!updated) throw new TrackerServiceError(404, 'MEAL_NOT_FOUND', 'Meal not found.')
  return mapMeal(updated)
}

export async function deleteMeal(uid: string, id: string): Promise<void> {
  const objectId = assertObjectId(id, 'meal')
  await ensureDatabase()
  const deleted = await NutritionLog.findOneAndDelete({ _id: objectId, firebaseUid: uid }).lean()
  if (!deleted) throw new TrackerServiceError(404, 'MEAL_NOT_FOUND', 'Meal not found.')
}

// Water snapshot
export async function getWater(uid: string): Promise<number> {
  await ensureDatabase()
  const doc = await WaterLog.findOne({ firebaseUid: uid, recordKind: 'snapshot', snapshotKey: 'singleton' }).lean()
  return doc?.glassCount ?? 0
}

export async function setWater(uid: string, body: unknown): Promise<number> {
  const glasses = validateWaterInput(body)
  await ensureDatabase()
  const updated = await WaterLog.findOneAndUpdate(
    { firebaseUid: uid, recordKind: 'snapshot', snapshotKey: 'singleton' },
    {
      $set: { glassCount: glasses, millilitres: glasses * 250 },
      $setOnInsert: { firebaseUid: uid, recordKind: 'snapshot', snapshotKey: 'singleton' },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: false },
  ).lean()
  return updated?.glassCount ?? glasses
}

// Activity steps
export async function listSteps(uid: string): Promise<StepLogDto[]> {
  await ensureDatabase()
  const docs = await ActivityLog.find({ firebaseUid: uid, steps: { $exists: true } }).sort({ recordedAt: 1, createdAt: 1 }).lean()
  return docs.map(doc => ({
    id: String(doc._id),
    date: doc.localDate ?? (doc.recordedAt ? new Date(doc.recordedAt).toISOString().slice(0, 10) : todayLocalDate()),
    steps: doc.steps ?? 0,
  }))
}

export async function logSteps(uid: string, body: unknown): Promise<StepLogDto> {
  const payload = validateStepsInput(body)
  await ensureDatabase()
  const created = await ActivityLog.create({ firebaseUid: uid, ...payload })
  return {
    id: String(created._id),
    date: created.localDate ?? payload.localDate,
    steps: created.steps ?? payload.steps,
  }
}

// Progress weight
export async function listWeightLogs(uid: string): Promise<WeightLogDto[]> {
  await ensureDatabase()
  const docs = await ProgressLog.find({ firebaseUid: uid }).sort({ recordedAt: 1, createdAt: 1 }).lean()
  return docs.map(doc => ({
    id: String(doc._id),
    date: doc.localDate ?? (doc.recordedAt ? new Date(doc.recordedAt).toISOString().slice(0, 10) : todayLocalDate()),
    weight: doc.weight,
  }))
}

export async function logWeight(uid: string, body: unknown): Promise<WeightLogDto> {
  const payload = validateWeightInput(body)
  await ensureDatabase()
  const created = await ProgressLog.create({ firebaseUid: uid, ...payload })
  return {
    id: String(created._id),
    date: created.localDate ?? payload.localDate,
    weight: created.weight,
  }
}

// Sleep & Wellness combined recovery history
export async function listRecoveryLogs(uid: string): Promise<RecoveryLogDto[]> {
  await ensureDatabase()
  const [sleeps, wellness] = await Promise.all([
    SleepLog.find({ firebaseUid: uid }).sort({ recordedAt: 1, createdAt: 1 }).lean(),
    WellnessLog.find({ firebaseUid: uid }).sort({ recordedAt: 1, createdAt: 1 }).lean(),
  ])
  const entries: Array<RecoveryLogDto & { sortTime: number }> = [
    ...sleeps.map(doc => ({
      id: `sleep-${String(doc._id)}`,
      date: doc.localDate ?? (doc.recordedAt ? new Date(doc.recordedAt).toISOString().slice(0, 10) : todayLocalDate()),
      minutes: doc.sleepDuration,
      mindfulMinutes: 0,
      sortTime: (doc.recordedAt ?? doc.createdAt ?? new Date(0)).getTime(),
    })),
    ...wellness.map(doc => ({
      id: `wellness-${String(doc._id)}`,
      date: doc.localDate ?? (doc.recordedAt ? new Date(doc.recordedAt).toISOString().slice(0, 10) : todayLocalDate()),
      minutes: 0,
      mindfulMinutes: doc.meditationDuration ?? 0,
      sortTime: (doc.recordedAt ?? doc.createdAt ?? new Date(0)).getTime(),
    })),
  ]
  return entries.sort((a, b) => a.sortTime - b.sortTime).map(({ sortTime: _sortTime, ...rest }) => rest)
}

export async function logRecovery(uid: string, body: unknown): Promise<RecoveryLogDto[]> {
  const payload = validateRecoveryInput(body)
  await ensureDatabase()
  const created: RecoveryLogDto[] = []
  if (payload.minutes > 0) {
    const sleep = await SleepLog.create({
      firebaseUid: uid,
      sleepDuration: payload.minutes,
      recordedAt: payload.recordedAt,
      localDate: payload.localDate,
      ...(payload.timezone ? { timezone: payload.timezone } : {}),
      timezoneStatus: payload.timezoneStatus,
    })
    created.push({
      id: `sleep-${String(sleep._id)}`,
      date: payload.localDate,
      minutes: sleep.sleepDuration,
      mindfulMinutes: 0,
    })
  }
  if (payload.mindfulMinutes > 0) {
    const mindful = await WellnessLog.create({
      firebaseUid: uid,
      meditationDuration: payload.mindfulMinutes,
      activityType: 'breathing',
      recordedAt: payload.recordedAt,
      localDate: payload.localDate,
      ...(payload.timezone ? { timezone: payload.timezone } : {}),
      timezoneStatus: payload.timezoneStatus,
    })
    created.push({
      id: `wellness-${String(mindful._id)}`,
      date: payload.localDate,
      minutes: 0,
      mindfulMinutes: mindful.meditationDuration ?? payload.mindfulMinutes,
    })
  }
  return created
}

// AI Assistant chat history
export async function getChatHistory(uid: string): Promise<ChatMessageDto[]> {
  await ensureDatabase()
  const doc = await AIConversation.findOne({ firebaseUid: uid, formatVersion: 1 }).sort({ updatedAt: -1 }).lean()
  if (!doc?.messages?.length) return []
  return doc.messages.map(message => ({
    role: message.role,
    text: message.content,
  }))
}

export async function saveChatMessages(uid: string, body: unknown): Promise<ChatMessageDto[]> {
  const incoming = validateChatMessagesInput(body)
  await ensureDatabase()
  const mapped = incoming.map(item => ({
    role: item.role,
    content: item.text,
    timestamp: new Date(),
    timestampStatus: 'original' as const,
  }))
  const existing = await AIConversation.findOne({ firebaseUid: uid, formatVersion: 1 }).sort({ updatedAt: -1 })
  if (existing && (existing.messages?.length ?? 0) + mapped.length <= 500) {
    existing.messages.push(...mapped)
    await existing.save()
    return existing.messages.map(message => ({ role: message.role, text: message.content }))
  }
  if (existing) {
    existing.messages = [...existing.messages, ...mapped].slice(-500)
    await existing.save()
    return existing.messages.map(message => ({ role: message.role, text: message.content }))
  }
  const created = await AIConversation.create({
    firebaseUid: uid,
    conversationTitle: 'FitLife Coach',
    formatVersion: 1,
    messages: mapped,
  })
  return created.messages.map(message => ({ role: message.role, text: message.content }))
}

export async function clearChatHistory(uid: string): Promise<void> {
  await ensureDatabase()
  await AIConversation.deleteMany({ firebaseUid: uid, formatVersion: 1 })
}
