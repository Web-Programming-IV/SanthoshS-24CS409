const prefix = 'fitlife-'
let userScope: string | null = null

/** Scope local app data to the authenticated account before reading or writing it. */
export function setDemoDataUser(uid: string | null): void {
  userScope = uid
}

function storageKey(key: string): string | null {
  if (!userScope) return null
  return `${prefix}${userScope}-${key}`
}

export function loadDemoData<T>(key: string, fallback: T): T {
  try {
    const scopedKey = storageKey(key)
    if (!scopedKey) return fallback
    const raw = localStorage.getItem(scopedKey)
    return raw ? JSON.parse(raw) as T : fallback
  } catch {
    return fallback
  }
}

export function saveDemoData<T>(key: string, value: T): boolean {
  try {
    const scopedKey = storageKey(key)
    if (!scopedKey) return false
    localStorage.setItem(scopedKey, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
