import type { User } from 'firebase/auth'

export type ApiWorkout = {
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

export type ApiMeal = {
  id: string
  name: string
  meal: string
  calories: number
  protein: number
  carbs: number
  fat: number
  date?: string
}

export type ApiStepLog = {
  id: string
  date: string
  steps: number
}

export type ApiWeightLog = {
  id: string
  date: string
  weight: number
}

export type ApiRecoveryLog = {
  id: string
  date: string
  minutes: number
  mindfulMinutes: number
}

export type ApiChatMessage = {
  role: 'assistant' | 'user'
  text: string
}

/** Merge server records with the browser cache without discarding local-only records. */
export function mergeTrackerRecords<T extends { id: string | number }>(cached: T[], remote: T[]): T[] {
  const records = new Map<string, T>()
  for (const item of cached) records.set(String(item.id), item)
  for (const item of remote) records.set(String(item.id), item)
  return [...records.values()]
}

export class FitnessApiError extends Error {
  readonly status: number
  readonly code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'FitnessApiError'
    this.status = status
    this.code = code
  }
}

const apiBaseUrl = (import.meta.env?.VITE_FITLIFE_API_BASE_URL?.trim() || 'http://localhost:5000/api').replace(/\/+$/, '')

function browserTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
  } catch {
    return undefined
  }
}

async function apiRequest<T>(user: User, path: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  const send = async (token: string): Promise<Response> => {
    try {
      return await fetch(`${apiBaseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      })
    } catch {
      throw new FitnessApiError('FitLife backend could not be reached. Check your connection and retry.', 0, 'API_NETWORK_ERROR')
    }
  }

  let response: Response
  try {
    response = await send(await user.getIdToken())
  } catch (error) {
    if (error instanceof FitnessApiError) throw error
    throw new FitnessApiError('Could not get a Firebase sign-in token. Sign in again.', 0, 'FIREBASE_TOKEN_ERROR')
  }

  let payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (response.status === 401 && ['AUTH_TOKEN_INVALID', 'AUTH_TOKEN_EXPIRED'].includes(String(payload.code ?? ''))) {
    response = await send(await user.getIdToken(true))
    payload = await response.json().catch(() => ({})) as Record<string, unknown>
  }

  if (!response.ok) {
    const message = typeof payload.message === 'string' && payload.message ? payload.message : 'Request failed.'
    const code = typeof payload.code === 'string' ? payload.code : undefined
    throw new FitnessApiError(message, response.status, code)
  }

  return payload as T
}

export async function loadAllTrackerData(user: User) {
  const [workoutsRes, mealsRes, waterRes, stepsRes, weightsRes, recoveryRes] = await Promise.all([
    apiRequest<{ workouts: ApiWorkout[] }>(user, '/workouts', 'GET'),
    apiRequest<{ meals: ApiMeal[] }>(user, '/nutrition/meals', 'GET'),
    apiRequest<{ glasses: number }>(user, '/nutrition/water', 'GET'),
    apiRequest<{ steps: ApiStepLog[] }>(user, '/activity/steps', 'GET'),
    apiRequest<{ weights: ApiWeightLog[] }>(user, '/progress/weight', 'GET'),
    apiRequest<{ entries: ApiRecoveryLog[] }>(user, '/wellness/recovery', 'GET'),
  ])

  return {
    workouts: workoutsRes.workouts ?? [],
    meals: mealsRes.meals ?? [],
    water: typeof waterRes.glasses === 'number' ? waterRes.glasses : 0,
    stepHistory: stepsRes.steps ?? [],
    weightHistory: weightsRes.weights ?? [],
    sleepHistory: recoveryRes.entries ?? [],
  }
}

// Workouts
export async function createWorkoutApi(user: User, workout: Omit<ApiWorkout, 'id'> & { date?: string }): Promise<ApiWorkout> {
  const res = await apiRequest<{ workout: ApiWorkout }>(user, '/workouts', 'POST', { ...workout, timezone: browserTimezone() })
  return res.workout
}

export async function updateWorkoutApi(user: User, id: string, patch: Partial<Omit<ApiWorkout, 'id'>>): Promise<ApiWorkout> {
  const res = await apiRequest<{ workout: ApiWorkout }>(user, `/workouts/${encodeURIComponent(id)}`, 'PATCH', patch)
  return res.workout
}

export async function deleteWorkoutApi(user: User, id: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(user, `/workouts/${encodeURIComponent(id)}`, 'DELETE')
}

export async function replaceWorkoutPlanApi(user: User, workouts: Array<Omit<ApiWorkout, 'id'>>): Promise<ApiWorkout[]> {
  const timezone = browserTimezone()
  const res = await apiRequest<{ workouts: ApiWorkout[] }>(user, '/workouts/plan', 'PUT', {
    workouts: workouts.map(item => ({ ...item, timezone })),
  })
  return res.workouts
}

// Meals & Water
export async function createMealApi(user: User, meal: Omit<ApiMeal, 'id'>): Promise<ApiMeal> {
  const res = await apiRequest<{ meal: ApiMeal }>(user, '/nutrition/meals', 'POST', { ...meal, timezone: browserTimezone() })
  return res.meal
}

export async function updateMealApi(user: User, id: string, meal: Omit<ApiMeal, 'id'>): Promise<ApiMeal> {
  const res = await apiRequest<{ meal: ApiMeal }>(user, `/nutrition/meals/${encodeURIComponent(id)}`, 'PATCH', { ...meal, timezone: browserTimezone() })
  return res.meal
}

export async function deleteMealApi(user: User, id: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(user, `/nutrition/meals/${encodeURIComponent(id)}`, 'DELETE')
}

export async function setWaterApi(user: User, glasses: number): Promise<number> {
  const res = await apiRequest<{ glasses: number }>(user, '/nutrition/water', 'PUT', { glasses })
  return res.glasses
}

// Steps
export async function logStepsApi(user: User, steps: number, date: string): Promise<ApiStepLog> {
  const res = await apiRequest<{ entry: ApiStepLog }>(user, '/activity/steps', 'POST', { steps, date, timezone: browserTimezone() })
  return res.entry
}

// Weight
export async function logWeightApi(user: User, weight: number, date: string): Promise<ApiWeightLog> {
  const res = await apiRequest<{ entry: ApiWeightLog }>(user, '/progress/weight', 'POST', { weight, date, timezone: browserTimezone() })
  return res.entry
}

// Sleep & Wellness
export async function logRecoveryApi(user: User, entry: { minutes: number; mindfulMinutes: number; date: string }): Promise<ApiRecoveryLog[]> {
  const res = await apiRequest<{ entries: ApiRecoveryLog[] }>(user, '/wellness/recovery', 'POST', { ...entry, timezone: browserTimezone() })
  return res.entries
}

// AI Chat
export async function saveChatMessagesApi(user: User, messages: ApiChatMessage[]): Promise<ApiChatMessage[]> {
  const res = await apiRequest<{ messages: ApiChatMessage[] }>(user, '/chat', 'POST', { messages })
  return res.messages
}

export async function clearChatApi(user: User): Promise<void> {
  await apiRequest<{ cleared: boolean }>(user, '/chat', 'DELETE')
}
