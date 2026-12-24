import { useCallback, useEffect, useRef, useState } from 'react'
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, ArrowRight, Bell,
  Brain, CalendarDays, Check, ChevronDown, ChevronRight,
  CircleHelp, Clock3, Dumbbell, Flame, Footprints, Heart, Home, LogOut,
  Menu, Moon, MoreHorizontal, Plus, Salad, Settings, Sparkles, Target,
  TrendingUp, UserRound, Droplets, Pencil, X,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip,
  XAxis, YAxis,
} from 'recharts'
import './App.css'
import { fitnessCoach } from './services/coach'
import { loadDemoData, saveDemoData, setDemoDataUser } from './services/demoStorage'
import { auth } from './firebase'
import { onAuthStateChanged, signOut, type User } from 'firebase/auth'
import { getProfile, patchProfile, ProfileApiError, type ProfileRecord } from './services/profileApi'
import { createMealApi, createWorkoutApi, deleteMealApi, deleteWorkoutApi, loadAllTrackerData, logRecoveryApi, logStepsApi, logWeightApi, mergeTrackerRecords, setWaterApi, updateMealApi, updateWorkoutApi } from './services/fitnessApi'
import { createProfileLoadRequestGate, defaultUserProfile, getProfileDestination, normalizeUserProfile, type UserProfile } from './services/profileFlow'
import AuthPage from './Auth'
import WorkoutDashboard from './components/workouts/WorkoutDashboard'
import { disconnectRealtime, publishFitnessActivity } from './services/realtimeSocket'
import { estimateNutrition, parseFoodQuantity } from './services/nutritionEstimator'
import { ConfirmationDialog, EmptyState as AppEmptyState, PageHeader, ProgressCard, SectionHeader, StatCard } from './components/ui/Primitives'
import { foodIllustration, getFoodRecommendations } from './services/recommendations'

type Section = 'Dashboard' | 'My Profile' | 'Workout Planner' | 'Nutrition' | 'Activity Tracker' | 'Sleep & Wellness' | 'Progress Reports' | 'AI Assistant' | 'Settings'
type Meal = { id: string | number; name: string; meal: string; calories: number; protein: number; carbs: number; fat: number; date?: string }
type Workout = { id: string | number; name: string; category: string; duration: number; day: string; complete: boolean; completedAt?: string; setsCompleted?: number; repsTracked?: number }
type StepLog = { id: string | number; date: string; steps: number }
type WeightLog = { id: string | number; date: string; weight: number }
type SleepLog = { id: string | number; date: string; minutes: number; mindfulMinutes: number }
type MealPrefill = { name: string; meal: string; calories?: number; protein?: number; carbs?: number; fat?: number }
const navGroups: { label: string; items: { name: Section; icon: typeof Home }[] }[] = [
  { label: 'MENU', items: [{ name: 'Dashboard', icon: Home }, { name: 'My Profile', icon: UserRound }, { name: 'Workout Planner', icon: Dumbbell }, { name: 'Nutrition', icon: Salad }, { name: 'Activity Tracker', icon: Activity }, { name: 'Sleep & Wellness', icon: Moon }, { name: 'Progress Reports', icon: TrendingUp }] },
  { label: 'SUPPORT', items: [{ name: 'AI Assistant', icon: Brain }, { name: 'Settings', icon: Settings }] },
]
const dateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
function activityData(records: StepLog[], period: string) {
  const count = period === 'This month' ? 30 : 7
  const offset = period === 'Last week' ? 7 : 0
  return Array.from({ length: count }, (_, index) => {
    const day = new Date()
    day.setHours(0, 0, 0, 0)
    day.setDate(day.getDate() - offset - (count - index - 1))
    const key = dateKey(day)
    const latest = records.filter(record => record.date === key).at(-1)
    return { day: period === 'This month' ? String(day.getDate()) : day.toLocaleDateString(undefined, { weekday: 'short' }), steps: latest?.steps ?? 0, goal: 10000 }
  })
}
const defaults = defaultUserProfile
function App() {
  return <BrowserRouter><AppContent /></BrowserRouter>
}
export default App
const sectionPaths: Record<Section, string> = { 'Dashboard': '/', 'My Profile': '/profile', 'Workout Planner': '/workouts', 'Nutrition': '/nutrition', 'Activity Tracker': '/activity', 'Sleep & Wellness': '/wellness', 'Progress Reports': '/progress', 'AI Assistant': '/assistant', 'Settings': '/settings' }
function getSection(pathname: string): Section { return (Object.entries(sectionPaths).find(([, path]) => path === pathname)?.[0] as Section | undefined) ?? 'Dashboard' }
function AppContent() {
  const location = useLocation()
  const navigate = useNavigate()
  const section = getSection(location.pathname)
  const [profile, setProfile] = useState<UserProfile>(defaults)
  const [meals, setMeals] = useState(() => loadDemoData<Meal[]>('meals', []))
  const [workouts, setWorkouts] = useState(() => loadDemoData<Workout[]>('workouts', []))
  const [water, setWater] = useState(() => loadDemoData('water', 0))
  const [steps, setSteps] = useState(() => loadDemoData('steps', 0))
  const [stepHistory, setStepHistory] = useState(() => loadDemoData<StepLog[]>('step-history', []))
  const [weightHistory, setWeightHistory] = useState(() => loadDemoData<WeightLog[]>('weight-history', []))
  const [sleepHistory, setSleepHistory] = useState(() => loadDemoData<SleepLog[]>('sleep-history', []))
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadDemoData('theme', 'light'))
  const [preferences, setPreferences] = useState(() => loadDemoData('preferences', { workout: true, progress: true, tips: false }))
  const [modal, setModal] = useState<'meal' | 'workout' | 'weight' | null>(null)
  const [mealPrefill, setMealPrefill] = useState<MealPrefill | null>(null)
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null)
  const [editingWorkout, setEditingWorkout] = useState<Workout | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [onboarding, setOnboarding] = useState(false)
  const [profileLoadError, setProfileLoadError] = useState<Error | null>(null)
  const [profileRetry, setProfileRetry] = useState(0)
  const [settingsRevision, setSettingsRevision] = useState(0)
  const [trackerBackendReady, setTrackerBackendReady] = useState(false)
  const trackerWriteInProgress = useRef(false)
  const activeTrackerUid = useRef<string | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login')
  const [chat, setChat] = useState<{ role: 'assistant' | 'user'; text: string }[]>(() => loadDemoData('chat', [{ role: 'assistant', text: 'I’m your FitLife coach. Ask about workouts, nutrition, recovery, or your goals. I use a local knowledge fallback, not a live AI model.' }]))
  const [chatInput, setChatInput] = useState('')
  const [chatPending, setChatPending] = useState(false)
  const [period, setPeriod] = useState('This week')
  const [confirmation, setConfirmation] = useState<{ title: string; description: string; confirmLabel: string; danger?: boolean; action: () => void } | null>(null)
  const bmi = profile.height > 0 && profile.weight > 0 ? (profile.weight / ((profile.height / 100) ** 2)).toFixed(1) : 'Not set'
  const mealsToday = meals.filter(meal => meal.date === dateKey())
  const calories = mealsToday.reduce((sum, meal) => sum + meal.calories, 0)
  const protein = mealsToday.reduce((sum, meal) => sum + meal.protein, 0)
  const avatarInitials = profile.name.split(' ').filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'FL'
  const flash = useCallback((message: string) => { setToast(message); window.setTimeout(() => setToast(''), 2600) }, [])
  const changeProfile = async (next: UserProfile) => {
    if (!user) return false
    const requestUid = user.uid
    const patch: Record<string, unknown> = { profileComplete: true }
    for (const [key, value] of Object.entries(next)) {
      if (key === 'age' || key === 'height' || key === 'weight') { if (typeof value === 'number' && value > 0) patch[key] = value }
      else if (key === 'days') { if (typeof value === 'number' && value >= 2 && value <= 6) patch[key] = value }
      else if (typeof value === 'string' && value.trim()) patch[key] = value
    }
    let savedProfile: ProfileRecord
    try { savedProfile = await patchProfile(user, patch) }
    catch (error) { flash(error instanceof Error ? error.message : 'Could not save your profile. Check your connection and try again.'); return false }
    if (activeTrackerUid.current !== requestUid) return false
    if (next.weight !== profile.weight) {
      let weightEntry: WeightLog = { id: Date.now(), date: dateKey(), weight: next.weight }
      if (trackerBackendReady && user) {
        try { weightEntry = await logWeightApi(user, next.weight, dateKey()) }
        catch (error) { flash(error instanceof Error ? `Profile weight saved, but progress history could not sync: ${error.message}` : 'Profile weight saved, but progress history could not sync.') }
      }
      if (activeTrackerUid.current !== requestUid) return false
      const nextHistory = [...weightHistory, weightEntry]
      setWeightHistory(nextHistory); saveDemoData('weight-history', nextHistory)
    }
    setProfile(normalizeUserProfile(savedProfile, next.name || 'FitLife member'))
    return true
  }
  const changeSettings = async (change: { theme?: 'light' | 'dark'; preferences?: { workout?: boolean; progress?: boolean; tips?: boolean } }) => {
    if (!user) return false
    const requestUid = user.uid
    try {
      const saved = await patchProfile(user, { settings: { revision: settingsRevision, ...change } })
      if (activeTrackerUid.current !== requestUid) return false
      const settings = saved.settings
      setSettingsRevision(settings?.revision ?? settingsRevision + 1)
      if (settings?.theme) { setTheme(settings.theme); saveDemoData('theme', settings.theme) }
      if (settings?.preferences) { const next = { ...preferences, ...settings.preferences }; setPreferences(next); saveDemoData('preferences', next) }
      return true
    } catch (error) {
      if (error instanceof ProfileApiError && error.status === 409) {
        const current = error.settings as ProfileRecord['settings'] | null | undefined
        setSettingsRevision(current?.revision ?? 0)
        if (current?.theme) setTheme(current.theme)
        if (current?.preferences) setPreferences(previous => ({ ...previous, ...current.preferences }))
      }
      flash(error instanceof Error ? error.message : 'Could not save settings. Try again.')
      return false
    }
  }
  const isRemoteId = (id: string | number) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)
  const changeMeals = async (next: Meal[]) => {
    if (trackerBackendReady && trackerWriteInProgress.current) { flash('A save is still in progress. Try again in a moment.'); return false }
    if (trackerBackendReady) trackerWriteInProgress.current = true
    try {
      let reconciled = [...next]
      if (user && trackerBackendReady) {
        for (const previous of meals) {
          if (isRemoteId(previous.id) && !next.some(item => String(item.id) === String(previous.id))) await deleteMealApi(user, String(previous.id))
        }
        for (const item of next) {
          const previous = meals.find(candidate => String(candidate.id) === String(item.id))
          if (!previous && !isRemoteId(item.id)) {
            const created = await createMealApi(user, { name: item.name, meal: item.meal, calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat, ...(item.date ? { date: item.date } : {}) })
            reconciled = reconciled.map(candidate => candidate === item ? { ...item, id: created.id } : candidate)
          } else if (previous && isRemoteId(item.id) && JSON.stringify(previous) !== JSON.stringify(item)) {
            await updateMealApi(user, String(item.id), { name: item.name, meal: item.meal, calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat, ...(item.date ? { date: item.date } : {}) })
          }
        }
      }
      if (activeTrackerUid.current !== (user?.uid ?? null)) return false
      if (!saveDemoData('meals', reconciled)) { flash('The API save completed, but the browser cache could not be updated.'); return false }
      setMeals(reconciled)
      return true
    } catch (error) { flash(error instanceof Error ? error.message : 'Could not save the food log.'); return false }
    finally { trackerWriteInProgress.current = false }
  }
  const changeWorkouts = async (next: Workout[]) => {
    if (trackerBackendReady && trackerWriteInProgress.current) { flash('A save is still in progress. Try again in a moment.'); return false }
    if (trackerBackendReady) trackerWriteInProgress.current = true
    try {
      let reconciled = [...next]
      if (user && trackerBackendReady) {
        for (const previous of workouts) {
          if (isRemoteId(previous.id) && !next.some(item => String(item.id) === String(previous.id))) await deleteWorkoutApi(user, String(previous.id))
        }
        for (const item of next) {
          const previous = workouts.find(candidate => String(candidate.id) === String(item.id))
          if (!previous && !isRemoteId(item.id)) {
            const created = await createWorkoutApi(user, { name: item.name, category: item.category, duration: item.duration, day: item.day, complete: item.complete, ...(item.completedAt ? { completedAt: item.completedAt } : {}), ...(item.setsCompleted !== undefined ? { setsCompleted: item.setsCompleted } : {}), ...(item.repsTracked !== undefined ? { repsTracked: item.repsTracked } : {}) })
            reconciled = reconciled.map(candidate => candidate === item ? { ...item, id: created.id } : candidate)
          } else if (previous && isRemoteId(item.id) && JSON.stringify(previous) !== JSON.stringify(item)) {
            await updateWorkoutApi(user, String(item.id), { name: item.name, category: item.category, duration: item.duration, day: item.day, complete: item.complete, completedAt: item.completedAt, setsCompleted: item.setsCompleted, repsTracked: item.repsTracked })
          }
        }
      }
      if (activeTrackerUid.current !== (user?.uid ?? null)) return false
      if (!saveDemoData('workouts', reconciled)) { flash('The API save completed, but the browser cache could not be updated.'); return false }
      setWorkouts(reconciled)
      return true
    } catch (error) { flash(error instanceof Error ? error.message : 'Could not save the workout list.'); return false }
    finally { trackerWriteInProgress.current = false }
  }
  const changeWater = async (next: number) => {
    const safeNext = Math.max(0, Math.min(8, Math.floor(next)))
    if (trackerWriteInProgress.current) { flash('A save is still in progress. Try again in a moment.'); return false }
    trackerWriteInProgress.current = true
    try {
      if (user && trackerBackendReady) await setWaterApi(user, safeNext)
      if (activeTrackerUid.current !== (user?.uid ?? null)) return false
      if (!saveDemoData('water', safeNext)) { flash('Could not save hydration in this browser.'); return false }
      setWater(safeNext)
      return true
    } catch (error) { flash(error instanceof Error ? error.message : 'Could not save hydration.'); return false }
    finally { trackerWriteInProgress.current = false }
  }
  const changeSteps = async (next: number) => {
    const safeNext = Math.max(0, Math.floor(next))
    if (trackerWriteInProgress.current) { flash('A save is still in progress. Try again in a moment.'); return false }
    trackerWriteInProgress.current = true
    let entry: StepLog = { id: Date.now(), date: dateKey(), steps: safeNext }
    try {
      if (user && trackerBackendReady) entry = await logStepsApi(user, safeNext, dateKey())
      if (activeTrackerUid.current !== (user?.uid ?? null)) return false
      const nextHistory = [...stepHistory, entry]
      if (!saveDemoData('steps', safeNext) || !saveDemoData('step-history', nextHistory)) { flash('The API save completed, but the browser cache could not be updated.'); return false }
      setSteps(safeNext); setStepHistory(nextHistory); return true
    } catch (error) { flash(error instanceof Error ? error.message : 'Could not save activity.'); return false }
    finally { trackerWriteInProgress.current = false }
  }
  const saveRecovery = async (entry: { minutes: number; mindfulMinutes: number }): Promise<boolean> => {
    if (trackerWriteInProgress.current) { flash('A save is still in progress. Try again in a moment.'); return false }
    trackerWriteInProgress.current = true
    try {
      const remoteEntries = user && trackerBackendReady ? await logRecoveryApi(user, { ...entry, date: dateKey() }) : []
      if (activeTrackerUid.current !== (user?.uid ?? null)) return false
      const records: SleepLog[] = remoteEntries.length
        ? remoteEntries
        : [{ ...entry, id: Date.now(), date: dateKey() }]
      const next = mergeTrackerRecords(sleepHistory, records)
      if (!saveDemoData('sleep-history', next)) { flash('The API save completed, but the browser cache could not be updated.'); return false }
      setSleepHistory(next)
      flash('Sleep and mindfulness entry saved')
      return true
    } catch (error) { flash(error instanceof Error ? error.message : 'Could not save sleep and mindfulness entry.'); return false }
    finally { trackerWriteInProgress.current = false }
  }
  const generateWorkoutPlan = async () => {
    const goal = profile.goal.toLowerCase()
    const yogaPlan = profile.workout.toLowerCase().includes('yoga')
    const names = yogaPlan ? ['Mobility & yoga', 'Gentle flow', 'Core & balance', 'Recovery yoga', 'Full body flow', 'Stretch & breathe']
      : /weight|loss/.test(goal) ? ['Full-body circuit', 'Brisk cardio intervals', 'Lower-body conditioning', 'Core and mobility', 'Steady cardio', 'Low-impact circuit']
        : /muscle|gain/.test(goal) ? ['Upper-body strength', 'Lower-body strength', 'Push and pull', 'Recovery and mobility', 'Full-body resistance', 'Core stability']
          : /body|recomp|six|abs/.test(goal) ? ['Core stability', 'Full-body strength', 'Core and conditioning', 'Recovery and mobility', 'Lower-body strength', 'Core control']
            : /strength/.test(goal) ? ['Compound strength', 'Lower-body strength', 'Upper-body strength', 'Mobility and recovery', 'Full-body strength', 'Core stability']
              : /endurance/.test(goal) ? ['Steady cardio', 'Lower-body endurance', 'Intervals at your pace', 'Recovery and mobility', 'Full-body conditioning', 'Easy cardio']
                : ['Full-body strength', 'Cardio and core', 'Lower-body strength', 'Active recovery', 'Upper-body strength', 'Light cardio']
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    const plan = days.slice(0, profile.days).map((day, i) => ({ id: Date.now() + i, name: names[i], category: yogaPlan ? 'Mobility' : i === 1 || i === 5 ? 'Cardio' : 'Strength', duration: 40, day, complete: false }))
    const completed = workouts.filter(workout => workout.complete)
    if (await changeWorkouts([...completed, ...plan])) flash(`A ${profile.goal.toLowerCase()} plan was generated; completed sessions were kept.`)
  }
  const closeModal = () => { setModal(null); setEditingMeal(null); setEditingWorkout(null); setMealPrefill(null) }
  const saveEntry = async (data: Record<string, string | number>) => {
    let saved = true
    if (modal === 'meal') {
      const record = { ...data, date: dateKey() } as Omit<Meal, 'id'>
      saved = await changeMeals(editingMeal ? meals.map(meal => meal.id === editingMeal.id ? { ...record, id: meal.id } : meal) : [...meals, { ...record, id: Date.now() }])
    }
    if (modal === 'workout') {
      const record = data as Omit<Workout, 'id' | 'complete'>
      saved = await changeWorkouts(editingWorkout ? workouts.map(workout => workout.id === editingWorkout.id ? { ...record, id: workout.id, complete: workout.complete } : workout) : [{ ...record, id: Date.now(), complete: false }, ...workouts])
    }
    if (modal === 'weight') saved = await changeProfile({ ...profile, weight: (data as { weight: number }).weight })
    if (!saved) return false
    closeModal()
    flash('Your update has been saved')
    return true
  }
  const clearChat = () => { const fresh = [{ role: 'assistant' as const, text: 'Chat cleared. What fitness or wellness question can I help with?' }]; setChat(fresh); saveDemoData('chat', fresh) }
  const openSection = (name: Section) => { setSidebarOpen(false); navigate(sectionPaths[name]) }

  useEffect(() => {
    const requests = createProfileLoadRequestGate()
    const unsubscribe = onAuthStateChanged(auth, async currentUser => {
      const requestId = requests.begin()
      activeTrackerUid.current = currentUser?.uid ?? null
      setUser(currentUser)
      setOnboarding(false)
      setProfileLoadError(null)
      setSettingsRevision(0)
      setDemoDataUser(currentUser?.uid ?? null)
      setMeals(loadDemoData<Meal[]>('meals', []))
      setWorkouts(loadDemoData<Workout[]>('workouts', []))
      setWater(loadDemoData('water', 0))
      setSteps(loadDemoData('steps', 0))
      setStepHistory(loadDemoData<StepLog[]>('step-history', []))
      setWeightHistory(loadDemoData<WeightLog[]>('weight-history', []))
      setSleepHistory(loadDemoData<SleepLog[]>('sleep-history', []))
      setTrackerBackendReady(false)
      setTheme(loadDemoData('theme', 'light'))
      setPreferences(loadDemoData('preferences', { workout: true, progress: true, tips: false }))
      setChat(loadDemoData('chat', [{ role: 'assistant', text: 'I’m your FitLife coach. Ask about workouts, nutrition, recovery, or your goals. I use a local knowledge fallback, not a live AI model.' }]))
      if (!currentUser) { setProfile(defaults); setAuthLoading(false); return }
      setProfile(defaults)
      setAuthLoading(true)
      void loadAllTrackerData(currentUser).then(remote => {
        if (!requests.isCurrent(requestId)) return
        const cachedMeals = loadDemoData<Meal[]>('meals', [])
        const cachedWorkouts = loadDemoData<Workout[]>('workouts', [])
        const cachedSteps = loadDemoData<StepLog[]>('step-history', [])
        const cachedWeights = loadDemoData<WeightLog[]>('weight-history', [])
        const cachedRecovery = loadDemoData<SleepLog[]>('sleep-history', [])
        const mergedMeals = mergeTrackerRecords(cachedMeals, remote.meals)
        const mergedWorkouts = mergeTrackerRecords(cachedWorkouts, remote.workouts)
        const mergedSteps = mergeTrackerRecords(cachedSteps, remote.stepHistory)
        const mergedWeights = mergeTrackerRecords(cachedWeights, remote.weightHistory)
        const mergedRecovery = mergeTrackerRecords(cachedRecovery, remote.sleepHistory)
        const latestToday = cachedSteps.filter(entry => entry.date === dateKey()).at(-1)?.steps
          ?? remote.stepHistory.filter(entry => entry.date === dateKey()).at(-1)?.steps
        const cachedWater = loadDemoData<number>('water', 0)
        const mergedWater = remote.water > 0 ? remote.water : cachedWater
        setMeals(mergedMeals); setWorkouts(mergedWorkouts); setWater(mergedWater)
        setSteps(latestToday ?? loadDemoData<number>('steps', 0))
        setStepHistory(mergedSteps); setWeightHistory(mergedWeights); setSleepHistory(mergedRecovery)
        saveDemoData('meals', mergedMeals); saveDemoData('workouts', mergedWorkouts); saveDemoData('water', mergedWater)
        saveDemoData('steps', latestToday ?? loadDemoData<number>('steps', 0)); saveDemoData('step-history', mergedSteps)
        saveDemoData('weight-history', mergedWeights); saveDemoData('sleep-history', mergedRecovery)
        setTrackerBackendReady(true)
        flash('Fitness tracker data synced with your account.')
      }).catch(error => {
        if (requests.isCurrent(requestId)) {
          setTrackerBackendReady(false)
          flash(error instanceof Error ? `Tracker backend unavailable; existing browser data is preserved. ${error.message}` : 'Tracker backend unavailable; existing browser data is preserved and new entries will remain in this browser.')
        }
      })
      try {
        const existing = await getProfile(currentUser)
        if (!requests.isCurrent(requestId)) return
        if (existing) {
          const data = existing
          setProfile(normalizeUserProfile(data, currentUser.displayName || currentUser.email?.split('@')[0] || 'FitLife member'))
          setOnboarding(getProfileDestination(data) === 'onboarding')
          const savedSettings = data.settings
          if (savedSettings?.revision !== undefined) setSettingsRevision(savedSettings.revision)
          if (savedSettings?.theme) { setTheme(savedSettings.theme); saveDemoData('theme', savedSettings.theme) }
          if (savedSettings?.preferences) setPreferences(previous => ({ ...previous, ...savedSettings.preferences }))
        }
        else {
          const initial = { ...normalizeUserProfile(null, currentUser.displayName || currentUser.email?.split('@')[0] || 'FitLife member'), profileComplete: false }
          setProfile(initial)
          setOnboarding(getProfileDestination(null) === 'onboarding')
        }
      } catch (error) { if (requests.isCurrent(requestId)) setProfileLoadError(error instanceof Error ? error : new Error('Unable to load your profile. Please retry.')) }
      finally { if (requests.isCurrent(requestId)) setAuthLoading(false) }
    })
    return () => { requests.close(); unsubscribe() }
  }, [flash, profileRetry])

  useEffect(() => {
    if (!user) disconnectRealtime()
  }, [user])

  if (location.pathname === '/welcome') return <Landing onStart={() => { setAuthMode('register'); navigate('/login') }} onLogin={() => { setAuthMode('login'); navigate('/login') }} />
  if (authLoading) return <div className="auth-page"><div className="auth-content"><div className="auth-card">Loading your FitLife account…</div></div></div>
  if (user && profileLoadError) {
    const errorCode = profileLoadError instanceof ProfileApiError ? profileLoadError.code : undefined
    const errorTitle = errorCode?.startsWith('AUTH_TOKEN_') || errorCode === 'AUTH_USER_DISABLED'
      ? 'Sign-in needs attention'
      : errorCode === 'AUTH_SERVICE_UNAVAILABLE'
        ? 'Authentication service unavailable'
        : errorCode === 'DATABASE_UNAVAILABLE'
          ? 'Profile storage unavailable'
          : errorCode === 'PROFILE_NETWORK_ERROR'
            ? 'Backend connection unavailable'
            : 'Could not load your profile'
    return <div className="auth-page"><div className="auth-content"><div className="auth-card"><h1>{errorTitle}</h1><p role="alert">{profileLoadError.message}</p><button className="button button-primary auth-submit" onClick={() => { setAuthLoading(true); setProfileRetry(value => value + 1) }}>Retry profile load</button><button className="auth-option" onClick={() => signOut(auth)}>Sign out</button></div></div></div>
  }
  if (onboarding) return <Onboarding initialProfile={profile} onComplete={async next => { if (await changeProfile(next)) { setOnboarding(false); return true } return false }} />
  if (!user) return <AuthPage mode={authMode} setMode={setAuthMode} />
  return <div className={`app-shell ${theme === 'dark' ? 'dark-theme' : ''} ${section === 'Workout Planner' ? 'workout-shell' : ''}`}>
    {sidebarOpen && <button aria-label="Close navigation" className="mobile-scrim" onClick={() => setSidebarOpen(false)} />}
    <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
      <button className="brand" onClick={() => openSection('Dashboard')} aria-label="FitLife home"><div className="brand-mark"><Activity size={21} strokeWidth={2.5} /></div><span>fitlife<span className="brand-light">.ai</span></span></button>
      <div className="workspace"><span className="workspace-dot"/> Personal workspace <ChevronDown size={14}/></div>
      {navGroups.map(group => <div className="nav-group" key={group.label}><div className="nav-label">{group.label}</div>{group.items.map(({ name, icon: Icon }) => <button key={name} className={`nav-item ${section === name ? 'active' : ''}`} onClick={() => openSection(name)}><Icon size={18}/><span>{name}</span>{name === 'AI Assistant' && <span className="new-pill">NEW</span>}</button>)}</div>)}
      <div className="sidebar-bottom"><div className="coach-card"><div className="coach-spark"><Sparkles size={16}/></div><b>Your weekly check-in</b><p>Keep your routine moving. Every logged session counts.</p><button onClick={() => openSection('Progress Reports')}>See your progress <ArrowRight size={14}/></button></div><div className="sidebar-user"><div className="avatar">{avatarInitials}</div><div className="user-meta"><b>{profile.name || 'FitLife member'}</b><span>Personal account</span></div><button aria-label="Open settings" onClick={() => openSection('Settings')}><MoreHorizontal size={19}/></button></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={21}/></button><div className="breadcrumb">Workspace <ChevronRight size={14}/> <b>{section}</b></div><div className="topbar-actions"><span className="today-date"><CalendarDays size={15}/> {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span><button className="icon-button" aria-label="Help" onClick={() => flash('Help center is coming soon')}><CircleHelp size={18}/></button><button className="icon-button notification" aria-label="Notifications" onClick={() => flash('You’re all caught up')}><Bell size={18}/><i/></button><div className="top-avatar">{avatarInitials}</div></div></header>
      <div className={`page-content ${section === 'Workout Planner' ? 'workout-page' : ''}`}>{section === 'Dashboard' && <Dashboard profile={profile} steps={steps} meals={mealsToday} water={water} calories={calories} protein={protein} workouts={workouts} stepHistory={stepHistory} onNavigate={openSection} onAdd={() => setModal('workout')} period={period} setPeriod={setPeriod} />}
        {section === 'My Profile' && <Profile profile={profile} bmi={bmi} onSave={changeProfile} flash={flash}/>}
        {section === 'Workout Planner' && <WorkoutDashboard user={user} workouts={workouts} onAdd={() => setModal('workout')} onEdit={id => { setEditingWorkout(workouts.find(w => w.id === id) ?? null); setModal('workout') }} onToggle={id => changeWorkouts(workouts.map(w => w.id === id ? { ...w, complete: !w.complete, completedAt: !w.complete ? new Date().toISOString() : undefined } : w))} onDelete={id => setConfirmation({ title: 'Delete this workout?', description: 'This removes it from your schedule.', confirmLabel: 'Delete workout', danger: true, action: () => changeWorkouts(workouts.filter(w => w.id !== id)) })} onGenerate={generateWorkoutPlan} profile={profile} onAddWorkout={async (name, category, duration) => { if (await changeWorkouts([{ id: Date.now(), name, category, duration, day: 'Today', complete: false }, ...workouts])) flash(`${name} added to your plan`) }} onCompleteWorkout={async (name, category, duration, setsCompleted, repsTracked) => { if (await changeWorkouts([{ id: Date.now(), name, category, duration, day: 'Today', complete: true, completedAt: new Date().toISOString(), setsCompleted, repsTracked }, ...workouts])) flash(`${name} session saved to your history`) }} onSelectGoal={async goal => { const saved = await changeProfile({ ...profile, goal }); if (saved) flash(`Training focus updated to ${goal}`); return saved }} onRealtimeActivity={publishFitnessActivity} />}
        {section === 'Nutrition' && <Nutrition meals={meals} workouts={workouts} calories={calories} protein={protein} carbs={mealsToday.reduce((sum, meal) => sum + meal.carbs, 0)} fat={mealsToday.reduce((sum, meal) => sum + meal.fat, 0)} water={water} profile={profile} onAdd={suggestion => { setMealPrefill(suggestion ?? null); setModal('meal') }} onEdit={id => { setEditingMeal(meals.find(m => m.id === id) ?? null); setModal('meal') }} onDelete={id => setConfirmation({ title: 'Delete this food entry?', description: 'This removes the entry and updates today’s totals.', confirmLabel: 'Delete entry', danger: true, action: () => changeMeals(meals.filter(m => m.id !== id)) })} onWater={changeWater} />}
        {section === 'Activity Tracker' && <ActivityPage steps={steps} stepHistory={stepHistory} workouts={workouts} onSteps={changeSteps} />}
        {section === 'Sleep & Wellness' && <SleepPage history={sleepHistory} onSave={saveRecovery} />}
        {section === 'Progress Reports' && <ProgressPage profile={profile} bmi={bmi} workouts={workouts} meals={meals} weightHistory={weightHistory} onWeight={() => setModal('weight')} />}
        {section === 'AI Assistant' && <Assistant chat={chat} input={chatInput} setInput={setChatInput} pending={chatPending} mode={fitnessCoach.mode} onClear={clearChat} onSend={async () => { const message = chatInput.trim(); if (!message || chatPending) return; setChatInput(''); setChatPending(true); try { const history = [...chat, { role: 'user' as const, text: message }]; const answer = await fitnessCoach.respond(message, { ...profile, history }); setChat(current => { const next = [...current, { role: 'user' as const, text: message }, { role: 'assistant' as const, text: answer }]; saveDemoData('chat', next); return next }) } catch (error) { const detail = error instanceof Error ? error.message : 'The assistant could not respond. Please try again.'; setChat(current => { const next = [...current, { role: 'user' as const, text: message }, { role: 'assistant' as const, text: detail }]; saveDemoData('chat', next); return next }) } finally { setChatPending(false) } }} />}
        {section === 'Settings' && <SettingsPage profile={profile} email={user.email || user.phoneNumber || ''} theme={theme} onTheme={next => { void changeSettings({ theme: next }) }} preferences={preferences} onPreferences={next => { void changeSettings({ preferences: next }) }} onLogout={() => signOut(auth)} onEditProfile={() => openSection('My Profile')}/>}</div>
    </main>
    <nav className="mobile-bottom-nav" aria-label="Main navigation">{([{ label: 'Home', section: 'Dashboard' as Section, icon: Home }, { label: 'Workouts', section: 'Workout Planner' as Section, icon: Dumbbell }, { label: 'AI Coach', section: 'AI Assistant' as Section, icon: Brain }, { label: 'Progress', section: 'Progress Reports' as Section, icon: TrendingUp }, { label: 'Profile', section: 'My Profile' as Section, icon: UserRound }]).map(({ label, section: target, icon: Icon }) => <button key={label} className={section === target ? 'active' : ''} aria-current={section === target ? 'page' : undefined} onClick={() => openSection(target)}><Icon size={19} strokeWidth={section === target ? 2.4 : 1.8}/><span>{label}</span></button>)}</nav>
    {modal && <EntryModal type={modal} initialMeal={editingMeal} initialWorkout={editingWorkout} mealPrefill={mealPrefill} onClose={closeModal} onSave={saveEntry} />}
    {confirmation && <ConfirmationDialog {...confirmation} onConfirm={() => { confirmation.action(); setConfirmation(null) }} onCancel={() => setConfirmation(null)} />}
    {toast && <div className="toast"><Check size={17}/>{toast}</div>}
  </div>
}

function PageTitle({ eyebrow, title, subtitle, action }: { eyebrow?: string; title: string; subtitle?: string; action?: React.ReactNode }) { return <PageHeader eyebrow={eyebrow} title={title} description={subtitle} action={action}/> }
function Landing({ onStart, onLogin }: { onStart: () => void; onLogin: () => void }) {
  return <div className="landing-page"><header className="landing-nav"><div className="brand"><div className="brand-mark"><Activity size={21}/></div><span>fitlife<span className="brand-light">.ai</span></span></div><nav><a href="#features">Features</a><a href="#how-it-works">How it works</a></nav><div><button className="landing-login" onClick={onLogin}>Log in</button><button className="button button-primary" onClick={onStart}>Get started <ArrowRight size={15}/></button></div></header><main><section className="landing-hero"><div className="landing-copy"><span className="landing-kicker"><Sparkles size={13}/> YOUR PERSONAL WELLNESS COMPANION</span><h1>A healthier you,<br/>on <em>your terms.</em></h1><p>Make fitness feel more personal. FitLife AI brings your movement, nutrition, rest, and progress into one encouraging space.</p><div className="landing-actions"><button className="button button-primary" onClick={onStart}>Start your journey <ArrowRight size={16}/></button><span><i/> Free to explore · No card required</span></div><div className="landing-social-proof"><div className="proof-avatars"><i>J</i><i>M</i><i>A</i><i>+</i></div><div><b>A little progress, every day</b><span>Build habits that fit your life</span></div></div></div><div className="landing-preview"><div className="preview-orbit orbit-a"/><div className="preview-orbit orbit-b"/><div className="preview-card"><div className="preview-top"><div><span>SAMPLE DASHBOARD PREVIEW</span><b>Good morning, FitLife member 👋</b></div><div className="preview-avatar">FL</div></div><div className="preview-goal"><div><Target size={18}/></div><span><small>YOUR FOCUS THIS WEEK</small><b>Build strength</b></span><span className="preview-streak">🔥 4 days</span></div><div className="preview-metrics"><div><span>Steps</span><b>7,824</b><i style={{width:'78%'}}/></div><div><span>Active calories</span><b>486</b><i style={{width:'68%'}}/></div><div><span>Sleep</span><b>7h 24m</b><i style={{width:'86%'}}/></div></div><div className="preview-chart-title"><b>Your weekly movement</b><span>↗ 8.4%</span></div><div className="preview-bars">{[37,58,47,83,66,42,58].map((h,i)=><span key={i} style={{height:`${h}%`}}><i/></span>)}</div><div className="preview-days"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div></div><div className="float-note note-workout"><div><Dumbbell size={16}/></div><span><b>Workout complete</b><small>45 min · Strength</small></span><Check size={16}/></div><div className="float-note note-water"><div><Droplets size={16}/></div><span><b>Hydration on track</b><small>5 of 8 glasses</small></span></div></div></section><section className="landing-trust"><span>YOUR WELLNESS, ALL IN ONE PLACE</span><div><i/><b>Move</b><i/><b>Eat well</b><i/><b>Rest</b><i/><b>Grow</b></div></section><section className="landing-features" id="features"><div className="landing-section-heading"><span className="landing-kicker">A ROUTINE THAT WORKS FOR YOU</span><h2>Wellness that meets you<br/>where you are.</h2><p>Find your rhythm with simple tools and small steps that add up over time.</p></div><div className="feature-cards"><div><span className="feature-icon mint"><Dumbbell size={19}/></span><b>Move with intention</b><p>Build a workout plan around your goals, schedule, and experience.</p></div><div><span className="feature-icon peach"><Salad size={19}/></span><b>Find your balance</b><p>Keep track of the meals, macros, and hydration that fuel your day.</p></div><div><span className="feature-icon lilac"><Moon size={19}/></span><b>Make room to recover</b><p>Notice your sleep and wellness habits with gentle guidance.</p></div><div><span className="feature-icon blue"><TrendingUp size={19}/></span><b>Celebrate your progress</b><p>See your consistency over time and recognize how far you’ve come.</p></div></div></section><section className="landing-how" id="how-it-works"><div><span className="landing-kicker">GET STARTED IN A FEW STEPS</span><h2>A plan that starts<br/>with <em>you.</em></h2><p>Tell us what you want to work toward. Then shape a steady routine that feels realistic for the life you have.</p><button className="button button-primary" onClick={onStart}>Build my routine <ArrowRight size={15}/></button></div><div className="how-steps"><div><span>01</span><div><b>Set your direction</b><p>Choose a goal that feels meaningful to you right now.</p></div></div><div><span>02</span><div><b>Make a plan</b><p>Explore workouts, meals, and habits that fit your week.</p></div></div><div><span>03</span><div><b>Keep showing up</b><p>Track your progress and adjust as you learn what works.</p></div></div></div></section></main><footer className="landing-footer"><div className="brand"><div className="brand-mark"><Activity size={18}/></div><span>fitlife<span className="brand-light">.ai</span></span></div><span>Progress at your pace. Wellness on your terms.</span><span>© 2026 FitLife AI</span></footer></div>
}
function Dashboard({ profile, steps, meals, water, calories, protein, workouts, stepHistory, onNavigate, onAdd, period, setPeriod }: { profile: UserProfile; steps: number; meals: Meal[]; water: number; calories: number; protein: number; workouts: Workout[]; stepHistory: StepLog[]; onNavigate: (section: Section) => void; onAdd: () => void; period: string; setPeriod: (value: string) => void }) {
  const progress = Math.min(100, Math.round(steps / 10000 * 100))
  const loggedCalories = meals.reduce((sum, meal) => sum + meal.calories, 0)
  const doneToday = workouts.filter(workout => workout.complete && workout.completedAt?.slice(0, 10) === dateKey()).length
  const chartData = activityData(stepHistory, period)
  return <><PageTitle eyebrow={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()} title={`Good morning, ${profile.name.split(' ')[0]}`} subtitle="Your logged activity and daily plan, in one place." action={<button className="button button-primary" onClick={onAdd}><Plus size={17}/> Log a workout</button>}/>
    <section className="goal-banner"><div className="goal-icon"><Target size={21}/></div><div className="goal-copy"><span className="banner-label">YOUR FOCUS THIS WEEK</span><b>{profile.goal}</b><p>Small, consistent actions can support your goals.</p></div><div className="goal-streak"><span className="streak-number">{doneToday}</span><span>workouts logged today</span></div><button className="banner-link" onClick={() => onNavigate('Progress Reports')}>View progress <ArrowRight size={15}/></button></section>
    <div className="metric-grid"><StatCard label="Steps logged today" value={steps.toLocaleString()} detail="Manual activity log" icon={<Footprints size={18}/>} /><StatCard label="Workouts completed" value={String(doneToday)} detail="Today" icon={<Dumbbell size={18}/>} tone="orange"/><StatCard label="Meals logged" value={String(meals.length)} detail={`${loggedCalories.toLocaleString()} kcal recorded`} icon={<Salad size={18}/>} tone="blue"/><StatCard label="Water logged" value={`${water} glasses`} detail="250 ml per glass" icon={<Droplets size={18}/>} tone="purple"/></div>
    <div className="dashboard-grid"><section className="card activity-card"><div className="card-head"><div><h2>Activity overview</h2><p>Steps from your manual logs</p></div><select className="select-small" value={period} onChange={e => setPeriod(e.target.value)}><option>This week</option><option>Last week</option><option>This month</option></select></div>{stepHistory.length ? <><div className="chart-legend"><span><i className="legend-green"/> Logged steps</span><span><i className="legend-gray"/> Daily goal</span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 12, right: 8, bottom: 0, left: -18 }}><defs><linearGradient id="stepsGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#35c993" stopOpacity={0.19}/><stop offset="100%" stopColor="#35c993" stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf0ee" strokeDasharray="4 5"/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#89928d', fontSize: 11 }}/><YAxis axisLine={false} tickLine={false} tick={{ fill: '#89928d', fontSize: 11 }} tickFormatter={v => `${v / 1000}k`}/><Tooltip contentStyle={{ border: '1px solid #e8eeea', borderRadius: 12, fontSize: 12 }}/><Area type="monotone" dataKey="goal" stroke="#cbd7d0" strokeDasharray="5 5" strokeWidth={1.5} fill="transparent"/><Area type="monotone" dataKey="steps" stroke="#2abb84" strokeWidth={2.5} fill="url(#stepsGradient)" activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }}/></AreaChart></ResponsiveContainer></div><div className="chart-foot"><span><b>{chartData.reduce((sum, entry) => sum + entry.steps, 0).toLocaleString()}</b> <span>logged steps in view</span></span><span className="subtle-label">Daily target: 10,000</span></div></> : <AppEmptyState title="No step history yet">Use Activity Tracker to record steps. Charts appear once you have entries.</AppEmptyState>}</section>
      <section className="card nutrition-card"><div className="card-head"><div><h2>Nutrition today</h2><p>Totals from entries you logged</p></div><button className="text-button" onClick={() => onNavigate('Nutrition')}>Details <ArrowRight size={14}/></button></div><div className="calorie-total"><b>{calories}</b><span> kcal logged</span></div><ProgressBar value={Math.min(100, calories / 2200 * 100)} /><div className="macro-list"><Macro name="Protein" value={`${protein}g`} total="150g target" progress={protein / 150 * 100} color="green"/><Macro name="Carbs" value={`${meals.reduce((sum, meal) => sum + meal.carbs, 0)}g`} total="220g target" progress={meals.reduce((sum, meal) => sum + meal.carbs, 0) / 220 * 100} color="amber"/><Macro name="Fat" value={`${meals.reduce((sum, meal) => sum + meal.fat, 0)}g`} total="70g target" progress={meals.reduce((sum, meal) => sum + meal.fat, 0) / 70 * 100} color="violet"/></div><button className="soft-button full-button" onClick={() => onNavigate('Nutrition')}><Plus size={16}/> Log a meal</button></section>
      <section className="card workouts-card"><div className="card-head"><div><h2>Recent workouts</h2><p>Your scheduled and completed sessions</p></div><button className="text-button" onClick={() => onNavigate('Workout Planner')}>View all <ArrowRight size={14}/></button></div>{workouts.length ? <div className="workout-list">{workouts.slice(0, 3).map(w => <div className="workout-row" key={w.id}><div className={`workout-icon ${w.category === 'Cardio' ? 'cardio' : ''}`}><Dumbbell size={17}/></div><div className="workout-info"><b>{w.name}</b><span>{w.day} · {w.duration} min</span></div><span className={`status-pill ${w.complete ? 'done' : 'planned'}`}>{w.complete ? 'Completed' : 'Planned'}</span></div>)}</div> : <AppEmptyState title="No workouts yet">Add a workout to start building your schedule.</AppEmptyState>}</section>
      <section className="card progress-card"><div className="card-head"><div><h2>Today’s movement goal</h2><p>Based on manually logged steps</p></div><button className="more-button" aria-label="Open activity tracker" onClick={() => onNavigate('Activity Tracker')}><MoreHorizontal size={20}/></button></div><ProgressCard label="Steps" value={steps.toLocaleString()} target="of 10,000 step goal" progress={progress} icon={<Footprints size={16}/>} /><div className="quick-action"><div className="quick-icon"><Droplets size={17}/></div><div><b>Water intake</b><span>{water} of 8 glasses logged</span></div><button onClick={() => onNavigate('Nutrition')} aria-label="Track water"><Plus size={17}/></button></div></section></div>
  </>
}function ProgressBar({ value, color = 'green' }: { value: number; color?: string }) { return <div className={`progress-track ${color}`}><span style={{ width: `${Math.min(100, value)}%` }}/></div> }
function Macro({ name, value, total, progress, color }: { name: string; value: string; total: string; progress: number; color: string }) { return <div className="macro-row"><div><b>{name}</b><span>{value} <i>/ {total}</i></span></div><ProgressBar value={progress} color={color}/></div> }

function Profile({ profile, bmi, onSave, flash }: { profile: UserProfile; bmi: string; onSave: (p: UserProfile) => Promise<boolean>; flash: (s: string) => void }) {
  const [draft, setDraft] = useState(profile)
  const [saving, setSaving] = useState(false)
  const set = (key: keyof UserProfile, value: string | number) => setDraft(current => ({ ...current, [key]: value }))
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving || !draft.name.trim() || draft.age < 13 || draft.height < 90 || draft.weight < 30) { flash('Check your name, age, height, and weight before saving.'); return }
    setSaving(true)
    try { if (await onSave(draft)) flash('Profile saved to your FitLife account.') }
    finally { setSaving(false) }
  }
  const initials = profile.name.split(' ').filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'FL'
  return <><PageTitle eyebrow="YOUR ACCOUNT" title="My profile" subtitle="Manage the details used to personalize your routine."/><form className="card form-card profile-form" onSubmit={event => void submit(event)}><div className="profile-cover"><div className="profile-photo">{initials}</div><div><b>{profile.name || 'FitLife member'}</b><span>Profile details saved to your account</span></div><span className="profile-badge"><Check size={13}/> Personal profile</span></div><div className="form-section"><h2>Personal details and fitness preferences</h2><div className="form-grid"><Field label="Full name"><input value={draft.name} onChange={event => set('name', event.target.value)} required/></Field><Field label="Age"><input type="number" min="13" max="100" value={draft.age || ''} onChange={event => set('age', Number(event.target.value))} required/></Field><Field label="Gender"><select value={draft.gender} onChange={event => set('gender', event.target.value)}><option>Prefer not to say</option><option>Female</option><option>Male</option><option>Non-binary</option></select></Field><Field label="Height (cm)"><input type="number" min="90" max="250" value={draft.height || ''} onChange={event => set('height', Number(event.target.value))} required/></Field><Field label="Weight (kg)"><input type="number" min="30" max="300" step="0.1" value={draft.weight || ''} onChange={event => set('weight', Number(event.target.value))} required/></Field><Field label="Fitness goal"><select value={draft.goal} onChange={event => set('goal', event.target.value)}>{['Build strength','Weight loss','Muscle gain','Body recomposition','General fitness','Improve endurance'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Experience"><select value={draft.experience} onChange={event => set('experience', event.target.value)}>{['Beginner','Intermediate','Advanced'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Preferred workout"><select value={draft.workout} onChange={event => set('workout', event.target.value)}>{['Strength training','Walking','Running','Yoga','Cycling','Mixed training'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label="Workout days per week"><select value={draft.days} onChange={event => set('days', Number(event.target.value))}>{[2,3,4,5,6].map(value => <option key={value} value={value}>{value} days</option>)}</select></Field><Field label="Dietary preference"><select value={draft.diet} onChange={event => set('diet', event.target.value)}>{['Balanced','Vegetarian','Vegan','Keto','Pescatarian'].map(value => <option key={value}>{value}</option>)}</select></Field></div></div><div className="bmi-note"><div className="metric-icon mint"><Heart size={18}/></div><div><b>{bmi === 'Not set' ? 'BMI unavailable' : `Your BMI is ${bmi}`}</b><span>BMI is a screening measure and does not account for individual differences in body composition.</span></div>{bmi !== 'Not set' && <span className="bmi-label">Screening estimate</span>}</div><div className="form-actions"><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div></form></>
}
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="field"><span>{label}</span>{children}</label> }

function Nutrition({ meals, workouts, calories, protein, carbs, fat, water, profile, onAdd, onEdit, onDelete, onWater }: { meals: Meal[]; workouts: Workout[]; calories: number; protein: number; carbs: number; fat: number; water: number; profile: UserProfile; onAdd: (suggestion?: MealPrefill) => void; onEdit: (id: string | number) => void; onDelete: (id: string | number) => void; onWater: (n: number) => void }) {
  const groups = ['Breakfast', 'Morning snack', 'Lunch', 'Evening snack', 'Dinner', 'Snack']
  const plannedWorkouts = workouts.filter(workout => !workout.complete)
  const ideas = getFoodRecommendations({ ...profile, plannedSessionCount: plannedWorkouts.length || profile.days, plannedMinutes: plannedWorkouts.reduce((sum, workout) => sum + workout.duration, 0) })
  return <>
    <PageTitle eyebrow="FUEL YOUR DAY" title="Nutrition" subtitle="Review food and hydration entries you have recorded." action={<button className="button button-primary" onClick={() => onAdd()}><Plus size={17}/> Log food</button>} />
    <div className="nutrition-summary-grid">
      <section className="card nutrition-overview">
        <SectionHeader title="Your recorded nutrition" description="Today's totals from dated food entries" />
        <div className="calorie-ring-row"><div className="calorie-ring"><svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="61"/><circle className="ring-value" cx="75" cy="75" r="61" strokeDasharray={`${Math.min(100, calories / 2200 * 100) * 3.83} 383`}/></svg><div><Flame size={17}/><b>{calories}</b><span>kcal logged</span></div></div><div className="calorie-details"><span>Daily reference</span><b>2,200 <small>kcal</small></b><span>Remaining to reference</span><b className="green-text">{Math.max(0, 2200 - calories)} <small>kcal</small></b><ProgressBar value={calories / 2200 * 100}/><span className="subtle-label">Reference only; needs vary by person.</span></div></div>
        <div className="macro-grid"><Macro name="Protein" value={`${protein}g`} total="150g reference" progress={protein / 150 * 100} color="green"/><Macro name="Carbs" value={`${carbs}g`} total="220g reference" progress={carbs / 220 * 100} color="amber"/><Macro name="Fat" value={`${fat}g`} total="70g reference" progress={fat / 70 * 100} color="violet"/></div>
      </section>
      <section className="card water-card"><SectionHeader title="Hydration" description="One glass is counted as 250 ml"/><div className="water-amount"><b>{water * 250}</b><span> ml logged</span></div><ProgressBar value={water / 8 * 100}/><div className="water-cups">{Array.from({ length: 8 }, (_, index) => <button key={index} type="button" title={`Log ${index + 1} glasses`} aria-label={`Log ${index + 1} glasses`} onClick={() => onWater(index + 1)} className={index < water ? 'filled' : ''}><Droplets size={18}/></button>)}</div><span className="subtle-label">{water} of 8 glasses · 2,000 ml reference</span><button className="soft-button full-button" onClick={() => onWater(Math.min(8, water + 1))} disabled={water >= 8}><Plus size={16}/> Add a glass</button></section>
    </div>
    <section className="card recommendation-card"><SectionHeader title={`Meal ideas for ${profile.goal}`} description={ideas[0]?.contextNote ?? 'Suggestions reflect your goal and saved diet preference.'}/><div className="food-recommendation-grid">{ideas.map(idea => <article className="food-recommendation-card" key={idea.id}><img src={foodIllustration(idea.image, idea.name)} alt={`Illustration of ${idea.name}`} loading="lazy" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = foodIllustration(idea.image, 'Food illustration') }}/><div className="food-recommendation-copy"><span className="food-meal-tag">{idea.meal}</span><h3>{idea.name}</h3><p>{idea.description}</p><b className="food-serving">Serving: {idea.serving}</b><div className="food-macro-row"><span>{idea.calories} kcal*</span><span>{idea.protein}g protein</span><span>{idea.carbs}g carbs</span><span>{idea.fat}g fat</span></div><button className="soft-button" onClick={() => onAdd({ name: `${idea.name} (${idea.serving})`, meal: idea.meal, calories: idea.calories, protein: idea.protein, carbs: idea.carbs, fat: idea.fat })}>Log estimate</button></div></article>)}</div><p className="wellness-note">* Approximate values for the listed serving; recipes, brands and cooking methods vary. Review ingredients for allergies and adjust portions to your needs. These ideas are general information, not medical nutrition advice.</p></section>
    <section className="card meals-card"><SectionHeader title="Food log" description={`${meals.length} saved ${meals.length === 1 ? 'entry' : 'entries'}`} action={<button className="text-button" onClick={() => onAdd()}><Plus size={15}/> Add food</button>}/>{groups.map(type => { const list = meals.filter(meal => meal.meal === type); return <div className="meal-group" key={type}><div className="meal-label">{type}<span>{list.reduce((sum, meal) => sum + meal.calories, 0)} kcal</span></div>{list.length ? list.map(meal => <div className="meal-row" key={meal.id}><div className="meal-dot"/><div className="meal-name"><b>{meal.name}</b><span>{meal.protein}g protein · {meal.carbs}g carbs · {meal.fat}g fat</span></div><b className="meal-calories">{meal.calories} <small>kcal</small></b><button className="delete-button" aria-label={`Edit ${meal.name}`} onClick={() => onEdit(meal.id)}><Pencil size={15}/></button><button className="delete-button" aria-label={`Delete ${meal.name}`} onClick={() => onDelete(meal.id)}><X size={16}/></button></div>) : <button className="add-meal-row" onClick={() => onAdd({ name: '', meal: type })}><Plus size={15}/> Add {type.toLowerCase()}</button>}</div> })}{!meals.length && <AppEmptyState title="Your food log is empty">Add a food entry to build nutrition totals from your own records.</AppEmptyState>}</section>
  </>
}
function ActivityPage({ steps, stepHistory, workouts, onSteps }: { steps: number; stepHistory: StepLog[]; workouts: Workout[]; onSteps: (n: number) => void }) {
  const [period, setPeriod] = useState<'Week' | 'Month'>('Week')
  const [stepInput, setStepInput] = useState(steps ? String(steps) : '')
  const chartData = activityData(stepHistory, period === 'Month' ? 'This month' : 'This week')
  const completed = workouts.filter(workout => workout.complete)
  const totalMinutes = completed.reduce((sum, workout) => sum + workout.duration, 0)
  return <><PageTitle eyebrow="EVERY MOVE COUNTS" title="Activity tracker" subtitle="Record your movement and review the history you have logged." action={<button className="button button-secondary" onClick={() => document.getElementById('step-count-input')?.focus()}><Plus size={16}/> Log steps</button>}/><section className="card step-entry-card"><form onSubmit={event => { event.preventDefault(); if (!stepInput || Number(stepInput) < 0 || Number(stepInput) > 50000) return; onSteps(Number(stepInput)) }}><Field label="Total steps today"><input id="step-count-input" type="number" min="0" max="50000" value={stepInput} onChange={event => setStepInput(event.target.value)} placeholder="Enter a step count" required/></Field><button className="button button-primary"><Check size={15}/> Save today’s steps</button></form><small>Steps sync to your account when the backend is available; no device is connected.</small></section><div className="metric-grid activity-metrics"><StatCard label="Steps today" value={steps.toLocaleString()} detail="Manually recorded" icon={<Footprints size={18}/>} /><StatCard label="Completed workouts" value={String(completed.length)} detail="From your workout plan" icon={<Dumbbell size={18}/>} tone="orange"/><StatCard label="Workout minutes" value={`${totalMinutes} min`} detail="Completed sessions" icon={<Clock3 size={18}/>} tone="blue"/><StatCard label="Heart rate" value="Not connected" detail="No heart-rate source available" icon={<Heart size={18}/>} tone="purple"/></div><section className="card activity-detail"><div className="card-head"><div><h2>Movement over time</h2><p>Steps from manual daily logs</p></div><div className="segmented">{(['Week','Month'] as const).map(x => <button type="button" onClick={() => setPeriod(x)} className={period === x ? 'active' : ''} key={x}>{x}</button>)}</div></div>{stepHistory.length ? <div className="chart-wrap large-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 15, right: 15, left: -10, bottom: 0 }}><defs><linearGradient id="activityGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#35c993" stopOpacity={0.2}/><stop offset="100%" stopColor="#35c993" stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf0ee" strokeDasharray="4 5"/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#89928d', fontSize: 12 }}/><YAxis axisLine={false} tickLine={false} tick={{ fill: '#89928d', fontSize: 12 }} tickFormatter={value => `${value / 1000}k`}/><Tooltip/><Area type="monotone" dataKey="goal" stroke="#cbd7d0" strokeDasharray="5 5" fill="transparent"/><Area type="monotone" dataKey="steps" stroke="#2abb84" strokeWidth={2.5} fill="url(#activityGradient)"/></AreaChart></ResponsiveContainer></div> : <AppEmptyState title="No activity history yet">Record steps to start a personal activity trend.</AppEmptyState>}</section><section className="card activity-detail"><div className="card-head"><div><h2>Completed sessions</h2><p>Workouts marked complete in your plan</p></div></div>{completed.length ? <div className="workout-list">{completed.map(workout => <div className="workout-row" key={workout.id}><div className="workout-icon"><Dumbbell size={17}/></div><div className="workout-info"><b>{workout.name}</b><span>{workout.category} · {workout.duration} minutes</span></div></div>)}</div> : <AppEmptyState title="No completed workouts yet">Mark a session complete in Workout Planner to see it here.</AppEmptyState>}</section></>
}

function SleepPage({ history, onSave }: { history: SleepLog[]; onSave: (entry: Omit<SleepLog, 'id' | 'date'>) => Promise<boolean> }) {
  const [hours, setHours] = useState('')
  const [mindful, setMindful] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [meditationEnd, setMeditationEnd] = useState<number | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(300)
  const saveRecoveryEntry = async (entry: { minutes: number; mindfulMinutes: number }) => {
    if (saving) return false
    setSaving(true); setSaveError('')
    try {
      const saved = await onSave(entry)
      if (!saved) setSaveError('Could not save this entry. Retry when storage is available.')
      return saved
    } catch {
      setSaveError('Could not save this entry. Retry when storage is available.')
      return false
    } finally { setSaving(false) }
  }
  useEffect(() => {
    if (!meditationEnd) return
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((meditationEnd - Date.now()) / 1000))
      setSecondsLeft(remaining)
      if (remaining === 0) { setMeditationEnd(null); onSave({ minutes: 0, mindfulMinutes: 5 }) }
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [meditationEnd, onSave])
  const todaySleep = history.filter(entry => entry.date === dateKey()).reduce((sum, entry) => sum + entry.minutes, 0)
  const mindfulTotal = history.reduce((sum, entry) => sum + entry.mindfulMinutes, 0)
  const chartEntries = [...history].slice(-7)
  return <><PageTitle eyebrow="REST & RESET" title="Sleep & wellness" subtitle="Track the recovery and mindfulness details you choose to record."/><div className="metric-grid"><StatCard label="Sleep logged today" value={todaySleep ? `${(todaySleep / 60).toFixed(1)} hrs` : 'Not logged'} detail="Manual entry" icon={<Moon size={18}/>} tone="purple"/><StatCard label="Mindfulness logged" value={`${mindfulTotal} min`} detail="Saved sessions" icon={<Brain size={18}/>} tone="mint"/><StatCard label="Heart rate" value="Not connected" detail="No device or measurement source" icon={<Heart size={18}/>} tone="blue"/><StatCard label="Blood pressure" value="Not recorded" detail="Not a medical monitor" icon={<Activity size={18}/>} tone="orange"/></div><div className="content-grid wellness-grid"><section className="card sleep-card"><div className="card-head"><div><h2>Sleep history</h2><p>Only entries you have saved appear here</p></div></div>{chartEntries.length ? <div className="sleep-week">{chartEntries.map(entry => <div key={entry.id}><div className="sleep-column"><span style={{ height: `${Math.min(135, entry.minutes / 600 * 135)}px` }}/></div><small>{new Date(`${entry.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</small><b>{(entry.minutes / 60).toFixed(1)}h</b></div>)}</div> : <AppEmptyState title="No sleep entries yet">Use the form below to start a private recovery log.</AppEmptyState>}<form className="wellness-entry-form" onSubmit={event => { event.preventDefault(); const minutes = Math.round(Number(hours) * 60); if (!minutes || saving) return; void saveRecoveryEntry({ minutes, mindfulMinutes: Number(mindful) || 0 }).then(saved => { if (saved) { setHours(''); setMindful('') } }) }}><h3>Log recovery</h3><div className="form-grid"><Field label="Sleep duration (hours)"><input type="number" min="0.25" max="24" step="0.25" value={hours} onChange={event => setHours(event.target.value)} placeholder="e.g. 8" required/></Field><Field label="Mindfulness minutes"><input type="number" min="0" max="1440" value={mindful} onChange={event => setMindful(event.target.value)} placeholder="Optional"/></Field></div>{saveError && <p role="alert">{saveError}</p>}<button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : <><Check size={15}/> Save recovery log</>}</button></form></section><section className="wellness-prompt"><div className="prompt-stars"><Sparkles size={18}/></div><span className="banner-label">A MOMENT FOR YOU</span><h2>Make space to reset</h2><p>A short, optional breathing break with a clear timer. Stop whenever you like.</p>{meditationEnd ? <><div className="meditation-timer" role="timer">{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</div><button className="button button-light" onClick={() => { const elapsed = Math.max(1, Math.floor((300 - secondsLeft) / 60)); void saveRecoveryEntry({ minutes: 0, mindfulMinutes: elapsed }).then(saved => { if (saved) { setMeditationEnd(null); setSecondsLeft(300) } }) }}>Finish and save session</button></> : <button className="button button-light" onClick={() => { setSecondsLeft(300); setMeditationEnd(Date.now() + 300000) }}>Start 5-minute breathing timer <ArrowRight size={15}/></button>}<div className="prompt-decoration"><Moon size={78}/></div></section></div><section className="card recommendation-card"><div className="card-head"><div><h2>Wellness tracking</h2><p>Health readings require a trusted measurement device.</p></div></div><p className="wellness-note">FitLife does not infer sleep quality, heart rate, or blood pressure. You can record sleep duration and mindfulness above; this page does not provide medical assessment.</p></section></>
}

function ProgressPage({ profile, bmi, workouts, meals, weightHistory, onWeight }: { profile: UserProfile; bmi: string; workouts: Workout[]; meals: Meal[]; weightHistory: WeightLog[]; onWeight: () => void }) {
  const completed = workouts.filter(workout => workout.complete)
  const datedWeights = weightHistory.slice(-12)
  const currentMonth = dateKey().slice(0, 7)
  const completedThisMonth = completed.filter(workout => workout.completedAt?.startsWith(currentMonth)).length
  const points = datedWeights.map(entry => ({ day: new Date(`${entry.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), weight: entry.weight }))
  const nutritionPoints = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() - (6 - index))
    const key = dateKey(day)
    const dayMeals = meals.filter(meal => meal.date === key)
    return dayMeals.length ? { day: day.toLocaleDateString(undefined, { weekday: 'short' }), calories: dayMeals.reduce((sum, meal) => sum + meal.calories, 0) } : null
  }).filter((point): point is { day: string; calories: number } => point !== null)
  return <><PageTitle eyebrow="YOUR JOURNEY SO FAR" title="Progress reports" subtitle="A clear view of the information you have recorded." action={<button className="button button-primary" onClick={onWeight}><Plus size={16}/> Log weight</button>}/><div className="metric-grid"><StatCard label="Profile weight" value={profile.weight > 0 ? `${profile.weight} kg` : 'Not set'} detail="Current profile measurement" icon={<TrendingUp size={18}/>} /><StatCard label="BMI" value={bmi} detail="Screening estimate from profile height and weight" icon={<Heart size={18}/>} tone="blue"/><StatCard label="Completed sessions" value={String(completed.length)} detail="All time, from your workout list" icon={<Dumbbell size={18}/>} tone="orange"/><StatCard label="This month" value={String(completedThisMonth)} detail="Completed sessions with a saved date" icon={<CalendarDays size={18}/>} tone="purple"/></div><div className="content-grid"><section className="card progress-chart-card"><div className="card-head"><div><h2>Weight history</h2><p>Measurements entered in your profile</p></div></div>{points.length > 1 ? <div className="chart-wrap large-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{ top: 12, right: 10, left: -18, bottom: 0 }}><defs><linearGradient id="weightGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#35c993" stopOpacity={0.19}/><stop offset="100%" stopColor="#35c993" stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf0ee" strokeDasharray="4 5"/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill:'#89928d',fontSize:11 }}/><YAxis domain={['dataMin - 1','dataMax + 1']} axisLine={false} tickLine={false} tick={{ fill:'#89928d',fontSize:11 }}/><Tooltip/><Area type="monotone" dataKey="weight" stroke="#2abb84" strokeWidth={2.5} fill="url(#weightGradient)"/></AreaChart></ResponsiveContainer></div> : <AppEmptyState title={points.length ? 'One weight entry saved' : 'No weight history yet'}>Add another dated weight entry to create a trend chart. Your current profile weight remains available above.</AppEmptyState>}</section><section className="card consistency-card"><div className="card-head"><div><h2>Workout consistency</h2><p>Completed sessions in your workout list</p></div></div>{completed.length ? <><div className="consistency-number"><b>{completed.length}</b><span>completed sessions</span></div><div className="workout-list">{completed.slice(-5).map(workout => <div className="workout-row" key={workout.id}><div className="workout-icon"><Check size={16}/></div><div className="workout-info"><b>{workout.name}</b><span>{workout.completedAt ? new Date(workout.completedAt).toLocaleDateString() : 'Completion date not recorded'} · {workout.setsCompleted ?? 0} sets · {workout.repsTracked ?? 0} reps logged</span></div></div>)}</div></> : <AppEmptyState title="No completed sessions yet">Completed sessions will appear here from Workout Planner.</AppEmptyState>}</section></div><section className="card progress-chart-card nutrition-trend-card"><div className="card-head"><div><h2>Nutrition trend</h2><p>Calories from dated food entries only</p></div></div>{nutritionPoints.length ? <div className="chart-wrap large-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={nutritionPoints} margin={{ top: 12, right: 10, left: -18, bottom: 0 }}><defs><linearGradient id="nutritionGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a7d84d" stopOpacity={0.24}/><stop offset="100%" stopColor="#a7d84d" stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf0ee" strokeDasharray="4 5"/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill:'#89928d',fontSize:11 }}/><YAxis axisLine={false} tickLine={false} tick={{ fill:'#89928d',fontSize:11 }}/><Tooltip/><Area type="monotone" dataKey="calories" stroke="#86b72c" strokeWidth={2.5} fill="url(#nutritionGradient)"/></AreaChart></ResponsiveContainer></div> : <AppEmptyState title="No nutrition trend yet">Date-stamped meal logs will show here after you add food.</AppEmptyState>}</section><section className="card milestone-card"><div className="milestone-icon"><Target size={20}/></div><div><b>Your goal: {profile.goal}</b><p>Progress summaries use your saved profile and logged sessions. No unrecorded measurements are estimated.</p></div></section></>
}
function CoachText({ text }: { text: string }) {
  return <>{text.split('\n').map((line, index) => <span key={index}>{index > 0 && <br/>}{line.split(/(\*\*[^*]+\*\*)/g).map((part, partIndex) => part.startsWith('**') && part.endsWith('**') ? <strong key={partIndex}>{part.slice(2, -2)}</strong> : part)}</span>)}</>
}

function Assistant({ chat, input, setInput, onSend, onClear, pending, mode }: { chat: { role: 'assistant'|'user'; text: string }[]; input: string; setInput: (s: string) => void; onSend: () => void; onClear: () => void; pending: boolean; mode: 'live'|'local' }) {
  const [confirmClear, setConfirmClear] = useState(false)
  return <><PageTitle eyebrow="YOUR PERSONAL WELLNESS GUIDE" title="AI fitness assistant" subtitle="Ask about routines, nutrition, recovery, or general wellness."/><div className="assistant-shell"><aside className="assistant-aside"><div className="assistant-orb"><Sparkles size={26}/></div><h2>Your FitLife coach</h2><p>General guidance for building routines that fit your life.</p><div className="coach-topics"><span>Suggested topics</span>{['How do I build a workout habit?','What should I eat after training?','How can I improve my sleep?'].map(question => <button type="button" onClick={() => setInput(question)} key={question}>{question}<ArrowRight size={14}/></button>)}</div><div className="ai-disclaimer">General wellness information only, not medical advice. Ask a qualified professional about personal health concerns.</div></aside><div className="chat-panel"><div className="chat-header"><div className="assistant-mini"><Sparkles size={15}/></div><div><b>FitLife coach</b><span><i/> {mode === 'live' ? 'Connected AI service' : 'Local knowledge · Not live AI'}</span></div><button className="more-button" aria-label="Clear chat" title="Clear chat" onClick={() => setConfirmClear(true)}><X size={17}/></button></div><div className="chat-messages" aria-live="polite">{chat.map((item, index) => <div key={index} className={`chat-row ${item.role}`}><div className="chat-avatar">{item.role === 'assistant' ? <Sparkles size={14}/> : 'You'}</div><div className="chat-bubble"><CoachText text={item.text}/></div></div>)}{pending && <div className="chat-row assistant" role="status"><div className="chat-avatar"><Sparkles size={14}/></div><div className="chat-bubble">Thinking through your question…</div></div>}<div className="suggestion-label">TRY ASKING</div><div className="suggestion-chips">{['Quick 20-minute workout','Easy protein-rich breakfast','Tips for better sleep'].map(question => <button type="button" key={question} onClick={() => setInput(question)}>{question}</button>)}</div></div><form className="chat-composer" onSubmit={event => { event.preventDefault(); onSend() }}><input value={input} onChange={event => setInput(event.target.value)} placeholder="Ask a general fitness or wellness question" aria-label="Message FitLife coach"/><button disabled={!input.trim() || pending} aria-label="Send message">{pending ? '…' : <ArrowRight size={18}/>}</button></form><div className="chat-footnote">{mode === 'local' ? 'Local fallback answers general fitness questions. Configure a backend endpoint for live AI responses.' : 'AI responses are for general informational purposes.'}</div></div></div>{confirmClear && <ConfirmationDialog title="Clear this conversation?" description="This removes saved messages from this browser." confirmLabel="Clear chat" danger onConfirm={() => { onClear(); setConfirmClear(false) }} onCancel={() => setConfirmClear(false)}/>}</>
}
function SettingsPage({ profile, email, theme, onTheme, preferences, onPreferences, onLogout, onEditProfile }: { profile: UserProfile; email: string; theme: 'light' | 'dark'; onTheme: (theme: 'light' | 'dark') => void; preferences: { workout: boolean; progress: boolean; tips: boolean }; onPreferences: (preferences: { workout: boolean; progress: boolean; tips: boolean }) => void; onLogout: () => Promise<void>; onEditProfile: () => void }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const initials = profile.name.split(' ').filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'FL'
  const logout = async () => { if (pending) return; setPending(true); setError(''); try { await onLogout() } catch { setError('Could not sign out. Check your connection and try again.') } finally { setPending(false) } }
  return <><PageTitle eyebrow="MAKE IT YOURS" title="Settings" subtitle="Manage your account and saved preferences."/><div className="settings-layout"><section className="card settings-card"><h2>Preferences</h2><p>Your theme and notification preferences sync to your FitLife account. Notification delivery is not connected yet.</p>{([['workout','Workout reminders','Saved preference; no reminders are sent yet.'],['progress','Weekly progress summary','Saved preference; email delivery is not connected.'],['tips','Wellness tips','Saved preference for future in-app tips.']] as const).map(([key,title,description])=><div className="setting-row" key={key}><div><b>{title}</b><span>{description}</span></div><button type="button" className={`toggle ${preferences[key] ? 'on' : ''}`} onClick={() => onPreferences({ ...preferences, [key]: !preferences[key] })} aria-pressed={preferences[key]} aria-label={`Toggle ${title}`}><i/></button></div>)}<div className="setting-row"><div><b>Appearance</b><span>Choose your preferred theme.</span></div><select className="select-small" value={theme} onChange={event => onTheme(event.target.value as 'light' | 'dark')}><option value="light">Light</option><option value="dark">Dark</option></select></div><div className="setting-row"><div><b>Units</b><span>Imperial display conversion is unavailable; profile data is stored in metric units.</span></div><select className="select-small" value="metric" disabled aria-label="Measurement units"><option value="metric">Metric</option></select></div></section><section className="card settings-card"><h2>Account</h2><p>Your FitLife account details.</p><div className="account-profile"><div className="avatar">{initials}</div><div><b>{profile.name || 'FitLife member'}</b><span>{email || 'No email or phone on file'}</span></div><button className="text-button" onClick={onEditProfile}>Edit profile</button></div><div className="account-note"><Settings size={17}/><span>Your personal fitness profile and settings are stored in MongoDB via the FitLife API.</span></div>{error && <div className="form-message" role="alert">{error}</div>}<button className="logout-button" disabled={pending} onClick={() => void logout()}><LogOut size={16}/> {pending ? 'Signing out…' : 'Sign out'}</button></section></div></>
}
function Onboarding({ initialProfile, onComplete }: { initialProfile: UserProfile; onComplete: (profile: UserProfile) => Promise<boolean> }) {
  const [draft, setDraft] = useState<UserProfile>({ ...defaults, ...initialProfile })
  const [saving, setSaving] = useState(false)
  const update = <K extends keyof UserProfile,>(key: K, value: UserProfile[K]) => setDraft({ ...draft, [key]: value })
  const bmi = draft.height > 0 && draft.weight > 0 ? (draft.weight / ((draft.height / 100) ** 2)).toFixed(1) : 'Not set'
  return <div className="onboarding-page"><div className="onboarding-brand"><div className="brand-mark"><Activity size={20}/></div><span>fitlife<span className="brand-light">.ai</span></span></div><div className="onboarding-card"><div className="onboarding-progress"><span>STEP 1 OF 1</span><div><i/></div></div><span className="landing-kicker"><Sparkles size={13}/> YOUR ROUTINE STARTS WITH YOU</span><h1>Let’s make this personal.</h1><p>Share a few details so your FitLife dashboard feels more like yours.</p><form onSubmit={e => { e.preventDefault(); if (saving) return; setSaving(true); void onComplete(draft).finally(() => setSaving(false)) }}><div className="form-grid"><Field label="Full name"><input value={draft.name} onChange={e => update('name', e.target.value)} required/></Field><Field label="Age"><input type="number" min="13" max="100" value={draft.age || ''} onChange={e => update('age', +e.target.value)} required/></Field><Field label="Gender"><select value={draft.gender} onChange={e => update('gender', e.target.value)}><option>Prefer not to say</option><option>Female</option><option>Male</option><option>Non-binary</option></select></Field><Field label="Height (cm)"><input type="number" min="90" max="250" value={draft.height || ''} onChange={e => update('height', +e.target.value)} required/></Field><Field label="Weight (kg)"><input type="number" min="30" max="300" step="0.1" value={draft.weight || ''} onChange={e => update('weight', +e.target.value)} required/></Field><Field label="Fitness experience"><select value={draft.experience} onChange={e => update('experience', e.target.value)}><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></Field><Field label="Your main goal"><select value={draft.goal} onChange={e => update('goal', e.target.value)}>{['Weight loss','Muscle gain','Body recomposition','General fitness','Improve endurance','Build strength'].map(x => <option key={x}>{x}</option>)}</select></Field><Field label="Preferred workout"><select value={draft.workout} onChange={e => update('workout', e.target.value)}>{['Strength training','Walking','Running','Yoga','Cycling','Mixed training'].map(x => <option key={x}>{x}</option>)}</select></Field><Field label="Workout days per week"><select value={draft.days} onChange={e => update('days', +e.target.value)}>{[2,3,4,5,6].map(n => <option value={n} key={n}>{n} days</option>)}</select></Field><Field label="Dietary preference"><select value={draft.diet} onChange={e => update('diet', e.target.value)}>{['Balanced','Vegetarian','Vegan','Keto','Pescatarian'].map(x => <option key={x}>{x}</option>)}</select></Field></div><div className="bmi-note"><div className="metric-icon mint"><Heart size={18}/></div><div><b>Your BMI is {bmi}</b><span>BMI is a screening measure and does not account for individual differences in body composition.</span></div></div><button className="button button-primary onboarding-submit" disabled={saving}>{saving ? 'Saving profile…' : 'Create my plan'} <ArrowRight size={16}/></button></form></div><span className="onboarding-foot">You can update these details any time in your profile.</span></div>
}

function EntryModal({ type, initialMeal, initialWorkout, mealPrefill, onClose, onSave }: { type: 'meal'|'workout'|'weight'; initialMeal: Meal | null; initialWorkout: Workout | null; mealPrefill: MealPrefill | null; onClose:()=>void; onSave:(data:Record<string,string|number>)=>Promise<boolean> }) {
  const [name,setName]=useState(initialMeal?.name ?? mealPrefill?.name ?? initialWorkout?.name ?? '')
  const [meal,setMeal]=useState(initialMeal?.meal ?? mealPrefill?.meal ?? 'Breakfast')
  const [calories,setCalories]=useState(initialMeal?.calories.toString() ?? mealPrefill?.calories?.toString() ?? '')
  const [protein,setProtein]=useState(initialMeal?.protein.toString() ?? mealPrefill?.protein?.toString() ?? '')
  const [carbs,setCarbs]=useState(initialMeal?.carbs.toString() ?? mealPrefill?.carbs?.toString() ?? '')
  const [fat,setFat]=useState(initialMeal?.fat.toString() ?? mealPrefill?.fat?.toString() ?? '')
  const [quantity,setQuantity]=useState(() => String(parseFoodQuantity(initialMeal?.name ?? mealPrefill?.name ?? '').quantity))
  const [estimateEnabled,setEstimateEnabled]=useState(false)
  const [estimating,setEstimating]=useState(false)
  const [estimateMessage,setEstimateMessage]=useState('')
  const [category,setCategory]=useState(initialWorkout?.category ?? 'Strength')
  const [duration,setDuration]=useState(initialWorkout?.duration.toString() ?? '')
  const [weight,setWeight]=useState('')
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  useEffect(() => {
    if (type !== 'meal' || !estimateEnabled) return
    const timer = window.setTimeout(() => {
      const result = estimateNutrition(name, Number(quantity))
      if (result) {
        setCalories(String(result.calories)); setProtein(String(result.protein)); setCarbs(String(result.carbs)); setFat(String(result.fat))
        setEstimateMessage(`Estimated for ${result.serving}. You can edit these values.`)
      } else {
        setCalories(''); setProtein(''); setCarbs(''); setFat('')
        setEstimateMessage(name.trim() ? 'No estimate found. Enter nutrition values manually.' : '')
      }
      setEstimating(false)
    }, 120)
    return () => window.clearTimeout(timer)
  }, [type, estimateEnabled, name, quantity])
  const title=initialMeal?'Update meal':initialWorkout?'Update workout':type==='meal'?'Log a meal':type==='workout'?'Add a workout':'Update your weight'
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    if (type !== 'weight' && !name.trim()) { setError('Enter a name before saving.'); return }
    setSaving(true); setError('')
    try {
      let data: Record<string,string|number>
      if (type === 'meal') data = { name: name.trim(), meal, calories: Number(calories), protein: Number(protein || 0), carbs: Number(carbs || 0), fat: Number(fat || 0) }
      else if (type === 'workout') data = { name: name.trim(), category, duration: Number(duration), day: 'Today' }
      else data = { weight: Number(weight) }
      if (!await onSave(data)) setError('This entry could not be saved. Check available storage or your connection and try again.')
    } catch { setError('This entry could not be saved. Try again.') }
    finally { setSaving(false) }
  }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose() }}>
    <form className="modal-card" onSubmit={event => void submit(event)}>
      <div className="modal-head"><div><span className="eyebrow">YOUR JOURNEY, YOUR PACE</span><h2>{title}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close" disabled={saving}><X size={19}/></button></div>
      {type === 'meal' && <>
        <Field label="Food item"><input value={name} onChange={event => { const value = event.target.value; setName(value); setQuantity(String(parseFoodQuantity(value).quantity)); setEstimateEnabled(true); setEstimating(true) }} placeholder="e.g. Idli, 2 idli, masala dosa" required/></Field>
        <Field label="Number of servings"><input type="number" min="0.25" max="50" step="0.25" value={quantity} onChange={event => { setQuantity(event.target.value); setEstimateEnabled(true); setEstimating(true) }}/></Field>
        <div className="form-grid">
          <Field label="Meal"><select value={meal} onChange={event => setMeal(event.target.value)}>{['Breakfast','Morning snack','Lunch','Evening snack','Dinner','Snack'].map(value => <option key={value}>{value}</option>)}</select></Field>
          <Field label="Calories"><input type="number" min="0" value={calories} onChange={event => setCalories(event.target.value)} required/></Field>
          <Field label="Protein (g)"><input type="number" min="0" value={protein} onChange={event => setProtein(event.target.value)}/></Field>
          <Field label="Carbs (g)"><input type="number" min="0" value={carbs} onChange={event => setCarbs(event.target.value)}/></Field>
          <Field label="Fat (g)"><input type="number" min="0" value={fat} onChange={event => setFat(event.target.value)}/></Field>
        </div>
        <p className="form-hint" role={estimating ? 'status' : undefined}>{estimating ? 'Calculating estimate…' : estimateMessage || 'Nutrition values are estimates for a standard serving. You can adjust the serving count and edit each value.'}</p>
      </>}
      {type === 'workout' && <>
        <Field label="Workout name"><input value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Morning run" required/></Field>
        <div className="form-grid"><Field label="Workout type"><select value={category} onChange={event => setCategory(event.target.value)}><option>Strength</option><option>Cardio</option><option>Mobility</option><option>Yoga</option></select></Field><Field label="Duration (minutes)"><input type="number" min="1" max="300" value={duration} onChange={event => setDuration(event.target.value)} required/></Field></div>
      </>}
      {type === 'weight' && <Field label="Current weight (kg)"><input type="number" min="30" max="300" step="0.1" value={weight} onChange={event => setWeight(event.target.value)} placeholder="Enter your measurement" required/></Field>}
      {error && <div className="form-message" role="alert">{error}</div>}
      <div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose} disabled={saving}>Cancel</button><button className="button button-primary" disabled={saving || (type === 'meal' && estimating)}><Check size={16}/>{saving?'Saving…':'Save entry'}</button></div>
    </form>
  </div>
}
