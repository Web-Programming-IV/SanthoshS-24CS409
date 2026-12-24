import { useCallback, useMemo, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import { ArrowLeft, ArrowRight, Check, Clock3, Dumbbell, Flame, Heart, Play, Target, X } from 'lucide-react'
import { DifficultyBadge, EmptyState, ImageCard, PrimaryButton, ProgressBar, SectionHeader, SecondaryButton, WorkoutBadge } from './WorkoutDesignSystem'
import { resolveWorkoutImage, workoutImageList, type WorkoutImageRecord } from '../../data/workoutImages'
import WorkoutSession from './WorkoutSession'
import { exerciseGuides } from '../../data/exerciseGuides'
import RealtimeActivityPanel from './RealtimeActivityPanel'
import type { FitnessActivityUpdate } from '../../services/realtimeSocket'

type WorkoutItem = { id: string | number; name: string; category: string; duration: number; day: string; complete: boolean; completedAt?: string }
type FitnessProfile = { goal: string; experience: string; days: number }
type FeaturedDetail = { focus: string; duration: number; difficulty: string; description: string; workoutCategory: string }

const featuredDetails: Record<string, FeaturedDetail> = {
  athena: { focus: 'Core & lower body', duration: 30, difficulty: 'Intermediate', description: 'A focused lower-body session with core stability work.', workoutCategory: 'Strength' },
  morpheus: { focus: 'Full body', duration: 45, difficulty: 'All levels', description: 'A balanced full-body session with dynamic conditioning.', workoutCategory: 'Cardio' },
  'hybrid-strength': { focus: 'Cardio & muscle', duration: 45, difficulty: 'Intermediate', description: 'Blend strength movements with short conditioning intervals.', workoutCategory: 'Strength' },
  'fat-burn': { focus: 'Cardio · weight loss', duration: 30, difficulty: 'All levels', description: 'A lively cardio session designed to keep you moving.', workoutCategory: 'Cardio' },
  'power-build': { focus: 'Muscle development', duration: 50, difficulty: 'Advanced', description: 'A progressive strength session for building power and muscle.', workoutCategory: 'Strength' },
}

const goalCards = [
  { title: 'Weight loss', goal: 'Weight loss', imageId: 'fat-burn', icon: Flame },
  { title: 'Muscle building', goal: 'Muscle gain', imageId: 'power-build', icon: Dumbbell },
  { title: 'Six-pack abs', goal: 'Body recomposition', imageId: 'plank', icon: Target },
  { title: 'Strength development', goal: 'Build strength', imageId: 'bench-press', icon: Dumbbell },
  { title: 'Endurance', goal: 'Improve endurance', imageId: 'running', icon: Heart },
  { title: 'General fitness', goal: 'General fitness', imageId: 'morpheus', icon: Check },
]

const libraryCategories = [
  { id: 'strength', label: 'Strength' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'core', label: 'Core' },
  { id: 'full-body', label: 'Full body' },
] as const
const featuredSessionMap: Record<string, string[]> = {
  athena: ['lunges', 'squats', 'plank'],
  morpheus: ['push-ups', 'lunges', 'mountain-climbers', 'plank'],
  'hybrid-strength': ['deadlifts', 'shoulder-press', 'mountain-climbers'],
  'fat-burn': ['jumping-jacks', 'high-knees', 'burpees', 'mountain-climbers'],
  'power-build': ['deadlifts', 'bench-press', 'shoulder-press', 'squats'],
}

function goalForImage(image: WorkoutImageRecord): string {
  if (image.category === 'core') return 'Core strength and control'
  if (image.category === 'cardio') return 'Cardiovascular fitness'
  if (image.category === 'full-body') return 'Full-body strength and coordination'
  return 'Strength and muscle development'
}

export default function WorkoutDashboard({ user, workouts, profile, onAdd, onEdit, onToggle, onDelete, onGenerate, onAddWorkout, onCompleteWorkout, onSelectGoal, onRealtimeActivity }: {
  user: User
  workouts: WorkoutItem[]
  profile: FitnessProfile
  onAdd: () => void
  onEdit: (id: string | number) => void
  onToggle: (id: string | number) => void
  onDelete: (id: string | number) => void
  onGenerate: () => void
  onAddWorkout: (name: string, category: string, duration: number) => void
  onCompleteWorkout: (name: string, category: string, duration: number, sets: number, reps: number) => void
  onSelectGoal: (goal: string) => Promise<boolean>
  onRealtimeActivity: (update: FitnessActivityUpdate) => void
}) {
  const [tab, setTab] = useState<'My plan' | 'Exercise library'>('My plan')
  const [selectedImage, setSelectedImage] = useState<WorkoutImageRecord | null>(null)
  const [activeSession, setActiveSession] = useState<{ image: WorkoutImageRecord; exercises: WorkoutImageRecord[] } | null>(null)
  const [liveSession, setLiveSession] = useState<{ name: string; status: 'started' | 'paused' } | null>(null)
  const [pendingGoal, setPendingGoal] = useState('')
  const [goalError, setGoalError] = useState('')
  const [libraryCategory, setLibraryCategory] = useState('All')
  const [libraryDifficulty, setLibraryDifficulty] = useState('All')
  const featuredTrack = useRef<HTMLDivElement>(null)
  const featured = workoutImageList.filter(image => image.category === 'featured')
  const libraryImages = workoutImageList.filter(image => image.category !== 'featured').filter(image => libraryCategory === 'All' || image.category === libraryCategory).filter(image => {
    const level = exerciseGuides[image.id]?.difficulty ?? 'All levels'
    return libraryDifficulty === 'All' || level === libraryDifficulty
  })
  const recommendedIds = useMemo(() => {
    const goal = profile.goal.toLowerCase()
    if (/weight|loss/.test(goal)) return ['jumping-jacks', 'step-ups', 'shadow-boxing']
    if (/muscle|gain/.test(goal)) return ['deadlifts', 'bench-press', 'glute-bridge']
    if (/body|recomp|six|abs/.test(goal)) return ['plank', 'side-plank', 'bird-dog']
    if (/strength/.test(goal)) return ['bench-press', 'deadlifts', 'step-ups']
    if (/endurance/.test(goal)) return ['running', 'high-knees', 'shadow-boxing']
    return ['push-ups', 'glute-bridge', 'bird-dog']
  }, [profile.goal])
  const recommended = recommendedIds.map(workoutImagesById)
  const todayName = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(new Date()).toLowerCase()
  const todayItems = workouts.filter(workout => ['today', todayName].includes(workout.day.toLowerCase()))
  const todayDone = todayItems.filter(workout => workout.complete).length
  const todayProgress = todayItems.length ? todayDone / todayItems.length * 100 : 0
  const monday = new Date()
  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const weeklyDone = workouts.filter(workout => workout.complete && workout.completedAt && new Date(workout.completedAt) >= monday).length
  const weeklyProgress = Math.min(100, weeklyDone / Math.max(1, profile.days) * 100)
  const exerciseDuration = useMemo(() => ({ strength: 35, cardio: 25, core: 20, 'full-body': 30 }), [])
  const changeLiveStatus = useCallback((status: 'started' | 'paused' | 'completed') => {
    if (status === 'completed') setLiveSession(null)
    else if (activeSession) setLiveSession({ name: activeSession.image.title, status })
  }, [activeSession])

  const addSelectedWorkout = () => {
    if (!selectedImage) return
    const featuredDetail = featuredDetails[selectedImage.id]
    const category = featuredDetail?.workoutCategory ?? (selectedImage.category === 'cardio' ? 'Cardio' : 'Strength')
    const duration = featuredDetail?.duration ?? exerciseDuration[selectedImage.category as keyof typeof exerciseDuration] ?? 30
    onAddWorkout(selectedImage.title, category, duration)
    setSelectedImage(null)
  }

  const startSelectedWorkout = (image: WorkoutImageRecord) => {
    const ids = featuredSessionMap[image.id] ?? [image.id]
    const exercises = ids.map(id => workoutImagesById(id)).filter(item => item.category !== 'featured')
    setSelectedImage(null)
    setActiveSession({ image, exercises })
  }

  const exploreTraining = () => {
    onGenerate()
    window.setTimeout(() => document.getElementById('weekly-workout-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const selectGoal = async (goal: string) => {
    if (pendingGoal) return
    setPendingGoal(goal)
    setGoalError('')
    try {
      if (!await onSelectGoal(goal)) setGoalError('Your focus was not changed. Check your connection and try again.')
    } catch {
      setGoalError('Your focus was not changed. Check your connection and try again.')
    } finally {
      setPendingGoal('')
    }
  }

  return <div className="workout-design">
    <RealtimeActivityPanel user={user} session={liveSession}/>
    <SectionHeader eyebrow="SIGNATURE FITLIFE AI TRAINING" title="Workouts" subtitle={`Train at your ${profile.experience.toLowerCase()} level and work toward ${profile.goal.toLowerCase()}.`} action={<PrimaryButton onClick={onAdd}><Dumbbell size={16}/> Add workout</PrimaryButton>} />

    <section className="workout-daily-overview" aria-label="Your training overview">
      <div className="daily-overview-copy"><span className="workout-eyebrow">YOUR DAILY MOMENTUM</span><h2>{todayItems.length ? `${todayDone} of ${todayItems.length} workouts complete` : 'Your next session starts here'}</h2><p>{todayItems.length ? 'Every session moves you closer to your goal.' : `Your ${profile.days}-day weekly plan is ready when you are.`}</p><ProgressBar value={todayProgress} label="Today's workout progress" /></div>
      <div className="overview-stat"><span>FITNESS LEVEL</span><b>{profile.experience}</b><DifficultyBadge>{profile.days} days / week</DifficultyBadge></div>
      <div className="overview-stat"><span>CURRENT GOAL</span><b>{profile.goal}</b><WorkoutBadge><Target size={13}/> Your focus</WorkoutBadge></div>
    </section>

    <div className="workout-tab-row" role="tablist" aria-label="Workout sections">{(['My plan', 'Exercise library'] as const).map(value => <button role="tab" aria-selected={tab === value} className={tab === value ? 'selected' : ''} onClick={() => setTab(value)} key={value}>{value}</button>)}</div>

    {tab === 'My plan' ? <>
      <section className="workout-featured-section">
        <div className="workout-section-heading"><div><span className="workout-eyebrow">CHOOSE YOUR NEXT SESSION</span><h2>Featured workouts</h2><p>Signature sessions designed for different kinds of progress.</p></div><div className="carousel-controls"><button type="button" aria-label="Scroll featured workouts left" onClick={() => featuredTrack.current?.scrollBy({ left: -340, behavior: 'smooth' })}><ArrowLeft size={17}/></button><button type="button" aria-label="Scroll featured workouts right" onClick={() => featuredTrack.current?.scrollBy({ left: 340, behavior: 'smooth' })}><ArrowRight size={17}/></button></div></div>
        <div className="workout-featured-track" ref={featuredTrack}>{featured.map(image => { const detail = featuredDetails[image.id]; return <ImageCard key={image.id} image={resolveWorkoutImage(image)} fallback={resolveWorkoutImage({ ...image, imagePath: '' })} alt={image.alt} title={image.title} meta={`${detail.workoutCategory} · ${detail.focus} · ${detail.duration} min`} badge={detail.difficulty} onClick={() => setSelectedImage(image)} actionLabel={`View details for ${image.title}`} /> })}</div>
      </section>

      <section className="workout-featured-section goal-recommendations"><div className="workout-section-heading"><div><span className="workout-eyebrow">YOUR CURRENT FOCUS</span><h2>Recommended for {profile.goal}</h2><p>Choose a movement to see its guide or add it to your weekly plan.</p></div></div><div className="workout-featured-track goal-recommendation-track">{recommended.map(image => { const guide = exerciseGuides[image.id]; return <ImageCard key={image.id} image={resolveWorkoutImage(image)} fallback={resolveWorkoutImage({ ...image, imagePath: '' })} alt={image.alt} title={image.title} meta={guide ? `${guide.muscles} · ${guide.minutes} min` : goalForImage(image)} badge={guide?.difficulty ?? 'All levels'} onClick={() => setSelectedImage(image)} actionLabel={`View recommended ${image.title}`} /> })}</div></section>

      <section className="personalized-training-banner" style={{ backgroundImage: `linear-gradient(90deg, #101010ed 0%, #101010b5 53%, #10101025 100%), url("${resolveWorkoutImage(workoutImagesById('hybrid-strength'))}")` }}>
        <div><span className="workout-eyebrow">BUILT AROUND YOU</span><h2>Personalized training</h2><p>Your AI coach creates training journeys based on your goals.</p><PrimaryButton onClick={exploreTraining}><Play size={15} fill="currentColor"/> Explore my training</PrimaryButton></div>
      </section>

      <section className="workout-week-section" id="weekly-workout-plan">
        <div className="workout-section-heading"><div><span className="workout-eyebrow">YOUR PLAN</span><h2>This week</h2><p>{weeklyDone} of {profile.days} planned sessions completed</p></div><WorkoutBadge>{Math.round(weeklyProgress)}% complete</WorkoutBadge></div>
        <ProgressBar value={weeklyProgress} label="Weekly workout completion" />
        <div className="workout-week-grid"><section className="workout-surface workout-schedule"><div className="workout-surface-heading"><h3>Scheduled sessions</h3><SecondaryButton onClick={onAdd}><Dumbbell size={14}/> Add session</SecondaryButton></div><div className="workout-list">{workouts.map(workout => <div className="workout-row" key={workout.id}><button className={`check-circle ${workout.complete ? 'checked' : ''}`} aria-label={`Mark ${workout.name} ${workout.complete ? 'incomplete' : 'complete'}`} onClick={() => onToggle(workout.id)}>{workout.complete && <Check size={14}/>}</button><div className={`workout-icon ${workout.category === 'Cardio' ? 'cardio' : ''}`}><Dumbbell size={17}/></div><div className="workout-info"><b>{workout.name}</b><span>{workout.day} · {workout.category} · {workout.duration} min</span></div><button className="delete-button" aria-label={`Edit ${workout.name}`} onClick={() => onEdit(workout.id)}><span className="sr-only">Edit</span><Target size={15}/></button><button className="delete-button" aria-label={`Delete ${workout.name}`} onClick={() => onDelete(workout.id)}><X size={16}/></button></div>)}{workouts.length === 0 && <EmptyState title="No workouts planned yet">Add a session or generate a plan tailored to your profile.</EmptyState>}</div></section>
          <aside className="workout-surface weekly-plan-card"><span className="workout-eyebrow">YOUR PERSONALIZED PLAN</span><h3>Build a stronger you</h3><p>A {profile.experience.toLowerCase()} training rhythm that supports your goal to {profile.goal.toLowerCase()}.</p><div className="plan-tags"><WorkoutBadge><Dumbbell size={13}/> {profile.days} days / week</WorkoutBadge><WorkoutBadge><Clock3 size={13}/> 35–50 min</WorkoutBadge></div><SecondaryButton className="full-button" onClick={onGenerate}>Regenerate weekly plan</SecondaryButton></aside>
        </div>
      </section>

      <section className="workout-goals-section"><div className="workout-section-heading"><div><span className="workout-eyebrow">MAKE IT PERSONAL</span><h2>Training goals</h2><p>Choose a focus to update your FitLife profile and recommendations.</p></div></div><div className="workout-goals-grid">{goalCards.map(goal => { const image = workoutImagesById(goal.imageId); const Icon = goal.icon; const selected = profile.goal.toLowerCase() === goal.goal.toLowerCase(); return <button className={`workout-goal-card ${selected ? 'selected' : ''}`} type="button" key={goal.title} onClick={() => void selectGoal(goal.goal)} aria-pressed={selected} aria-busy={pendingGoal === goal.goal} disabled={Boolean(pendingGoal)}><img src={resolveWorkoutImage(image)} alt="" loading="lazy" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = resolveWorkoutImage({ ...image, imagePath: '' }) }}/><span className="goal-card-overlay"/><span className="goal-card-copy"><Icon size={16}/><b>{goal.title}</b><small>{pendingGoal === goal.goal ? 'Saving…' : selected ? 'Current focus' : 'Set as my focus'}</small></span></button> })}</div>{goalError && <p className="goal-save-error" role="alert">{goalError}</p>}</section>
    </> : <section className="workout-library-section"><div className="workout-section-heading"><div><span className="workout-eyebrow">MOVE WITH INTENTION</span><h2>Explore exercises</h2><p>Choose a movement to view its guide or add it to your plan.</p></div><div className="workout-library-filters"><label><span>Category</span><select value={libraryCategory} onChange={event => setLibraryCategory(event.target.value)}><option value="All">All categories</option>{libraryCategories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}</select></label><label><span>Difficulty</span><select value={libraryDifficulty} onChange={event => setLibraryDifficulty(event.target.value)}><option value="All">All levels</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label></div></div><section className="workout-library-category"><div className="workout-section-heading compact"><h3>{libraryImages.length} exercises</h3></div>{libraryImages.length ? <div className="workout-image-grid">{libraryImages.map(image => { const guide = exerciseGuides[image.id]; return <ImageCard key={image.id} image={resolveWorkoutImage(image)} fallback={resolveWorkoutImage({ ...image, imagePath: '' })} alt={image.alt} title={image.title} meta={guide ? `${guide.difficulty} · ${guide.minutes} min` : goalForImage(image)} badge={guide?.difficulty} onClick={() => setSelectedImage(image)} actionLabel={`View details for ${image.title}`} /> })}</div> : <EmptyState title="No exercises match those filters">Choose a different category or difficulty level.</EmptyState>}</section></section>}

    {selectedImage && <WorkoutImageDetails image={selectedImage} detail={featuredDetails[selectedImage.id]} onClose={() => setSelectedImage(null)} onAdd={addSelectedWorkout} onStart={() => startSelectedWorkout(selectedImage)} />}
    {activeSession && <WorkoutSession name={activeSession.image.title} category={featuredDetails[activeSession.image.id]?.workoutCategory ?? activeSession.image.category.replace('-', ' ')} exercises={activeSession.exercises} onActivity={onRealtimeActivity} onStatusChange={changeLiveStatus} onClose={() => { setLiveSession(null); setActiveSession(null) }} onComplete={(seconds, sets, reps) => onCompleteWorkout(activeSession.image.title, featuredDetails[activeSession.image.id]?.workoutCategory ?? activeSession.image.category.replace('-', ' '), Math.max(1, Math.ceil(seconds / 60)), sets, reps)} />}
  </div>
}

function workoutImagesById(id: string): WorkoutImageRecord {
  return workoutImageList.find(image => image.id === id) ?? workoutImageList[0]
}

function WorkoutImageDetails({ image, detail, onClose, onAdd, onStart }: { image: WorkoutImageRecord; detail?: FeaturedDetail; onClose: () => void; onAdd: () => void; onStart: () => void }) {
  const focus = detail?.focus ?? goalForImage(image)
  const duration = detail?.duration ?? ({ strength: 35, cardio: 25, core: 20, 'full-body': 30 }[image.category as 'strength' | 'cardio' | 'core' | 'full-body'] ?? 30)
  const guide = exerciseGuides[image.id]
  return <div className="workout-detail-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><section className="workout-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="workout-detail-title"><div className="workout-detail-photo"><img src={resolveWorkoutImage(image)} alt={image.alt} onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = resolveWorkoutImage({ ...image, imagePath: '' }) }}/><button type="button" className="workout-detail-close" onClick={onClose} aria-label="Close details"><X size={19}/></button></div><div className="workout-detail-copy"><span className="workout-eyebrow">{image.category.replace('-', ' ')}</span><h2 id="workout-detail-title">{image.title}</h2><p>{detail?.description ?? `${image.title} supports ${focus.toLowerCase()} in your training routine.`}</p><div className="workout-detail-meta"><WorkoutBadge><Target size={13}/> {focus}</WorkoutBadge><WorkoutBadge><Clock3 size={13}/> {duration} minutes</WorkoutBadge><DifficultyBadge>{guide?.difficulty ?? detail?.difficulty ?? 'All levels'}</DifficultyBadge></div>{guide && <div className="exercise-detail-guide"><h3>Movement guide</h3><p><b>Target muscles</b>{guide.muscles}</p><p><b>Plan</b>{guide.sets} sets · {guide.reps} · rest {guide.restSeconds}s · about {guide.minutes} min</p><ol>{guide.steps.map((step, index) => <li key={index}>{step}</li>)}</ol><p><b>Breathing</b>{guide.breathing}</p><p><b>Form and safety</b>{guide.mistakes} {guide.safety}</p><small>This is a written guide with a reference illustration or photo, not a video demonstration. Ask a qualified coach for hands-on technique guidance.</small></div>}<div className="workout-detail-actions"><SecondaryButton onClick={onClose}>Back to workouts</SecondaryButton><PrimaryButton onClick={onStart}><Play size={15} fill="currentColor"/> Start workout</PrimaryButton><PrimaryButton onClick={onAdd}><Dumbbell size={15}/> Add to my plan</PrimaryButton></div><small>{image.sourceUrl ? `Reference photo by ${image.photographer} · Pexels` : 'Exercise illustration by FitLife AI'}</small></div></section></div>
}
