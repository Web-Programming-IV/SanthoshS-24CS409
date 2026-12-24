import type { ProfileRecord } from './profileApi'

export type ProfileDestination = 'dashboard' | 'onboarding'
export type UserProfile = {
  name: string
  age: number
  gender: string
  height: number
  weight: number
  goal: string
  experience: string
  activityLevel?: string
  workout: string
  days: number
  diet: string
  profileComplete?: boolean
}

export const defaultUserProfile: UserProfile = {
  name: '', age: 0, gender: 'Prefer not to say', height: 0, weight: 0,
  goal: 'General fitness', experience: 'Beginner', workout: 'Mixed training', days: 3, diet: 'Balanced',
}

export function getProfileDestination(profile: ProfileRecord | null): ProfileDestination {
  return profile === null || profile.profileComplete === false ? 'onboarding' : 'dashboard'
}

export function normalizeUserProfile(profile: unknown, fallbackName = ''): UserProfile {
  const data = typeof profile === 'object' && profile !== null && !Array.isArray(profile)
    ? profile as Record<string, unknown>
    : {}
  const stringValue = (...values: unknown[]): string | undefined => {
    const value = values.find(candidate => typeof candidate === 'string' && candidate.trim().length > 0)
    return typeof value === 'string' ? value.trim() : undefined
  }
  const numberValue = (value: unknown, minimum: number, maximum: number, integer = false): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum && (!integer || Number.isInteger(value)) ? value : undefined
  const goal = stringValue(data['goal'], data['fitnessGoal']) ?? defaultUserProfile.goal
  const experience = stringValue(data['experience'], data['activityLevel']) ?? defaultUserProfile.experience
  const profileComplete = typeof data['profileComplete'] === 'boolean' ? data['profileComplete'] : undefined

  return {
    name: stringValue(data['name'], fallbackName) ?? defaultUserProfile.name,
    age: numberValue(data['age'], 13, 120, true) ?? defaultUserProfile.age,
    gender: stringValue(data['gender']) ?? defaultUserProfile.gender,
    height: numberValue(data['height'], 70, 250) ?? defaultUserProfile.height,
    weight: numberValue(data['weight'], 20, 500) ?? defaultUserProfile.weight,
    goal,
    experience,
    ...(stringValue(data['activityLevel']) ? { activityLevel: stringValue(data['activityLevel']) } : {}),
    workout: stringValue(data['workout']) ?? defaultUserProfile.workout,
    days: numberValue(data['days'], 2, 6, true) ?? defaultUserProfile.days,
    diet: stringValue(data['diet']) ?? defaultUserProfile.diet,
    ...(profileComplete === undefined ? {} : { profileComplete }),
  }
}

export function createProfileLoadRequestGate() {
  let active = true
  let latestRequest = 0

  return {
    begin: () => ++latestRequest,
    isCurrent: (requestId: number) => active && requestId === latestRequest,
    close: () => { active = false; latestRequest++ },
  }
}
