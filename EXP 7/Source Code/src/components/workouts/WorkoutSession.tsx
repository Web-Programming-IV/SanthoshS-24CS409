import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Clock3, Minus, Pause, Play, Plus, SkipForward, X } from 'lucide-react'
import type { WorkoutImageRecord } from '../../data/workoutImages'
import { exerciseGuides } from '../../data/exerciseGuides'
import { ConfirmationDialog } from '../ui/Primitives'
import { resolveWorkoutImage } from '../../data/workoutImages'
import type { FitnessActivityUpdate } from '../../services/realtimeSocket'

type Props = { name: string; category: string; exercises: WorkoutImageRecord[]; onClose: () => void; onComplete: (seconds: number, sets: number, reps: number) => void; onActivity: (update: FitnessActivityUpdate) => void; onStatusChange: (status: 'started' | 'paused' | 'completed') => void }

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

export default function WorkoutSession({ name, category, exercises, onClose, onComplete, onActivity, onStatusChange }: Props) {
  const sessionId = useMemo(() => crypto.randomUUID(), [])
  const [startedAt, setStartedAt] = useState<number | null>(() => Date.now())
  const [elapsedBeforePause, setElapsedBeforePause] = useState(0)
  const [now, setNow] = useState(0)
  const [restUntil, setRestUntil] = useState<number | null>(null)
  const [index, setIndex] = useState(0)
  const [sets, setSets] = useState<Record<string, number>>({})
  const [reps, setReps] = useState<Record<string, number>>({})
  const [trackedReps, setTrackedReps] = useState<Record<string, number>>({})
  const [summary, setSummary] = useState<{ seconds: number; sets: number; reps: number } | null>(null)
  const [confirmExit, setConfirmExit] = useState(false)
  const didAnnounceStart = useRef(false)
  const running = startedAt !== null
  const exercise = exercises[index]
  const guide = exerciseGuides[exercise?.id]
  const elapsed = elapsedBeforePause + (startedAt === null ? 0 : Math.max(0, now - startedAt))
  const secondsElapsed = Math.floor(elapsed / 1000)
  const currentReps = exercise ? reps[exercise.id] ?? 0 : 0
  const currentSets = exercise ? sets[exercise.id] ?? 0 : 0
  const totalSets = Object.values(sets).reduce((sum, count) => sum + count, 0)
  const totalReps = Object.values(trackedReps).reduce((sum, count) => sum + count, 0) + Object.values(reps).reduce((sum, count) => sum + count, 0)
  const totalPrescriptionSets = exercises.reduce((sum, item) => sum + (exerciseGuides[item.id]?.sets ?? 0), 0)
  const progress = totalPrescriptionSets ? Math.round((totalSets / totalPrescriptionSets) * 100) : 0
  const restSeconds = restUntil ? Math.max(0, Math.ceil((restUntil - now) / 1000)) : 0
  const exerciseLabel = useMemo(() => exercise?.title ?? 'Workout', [exercise])

  const sendActivity = useCallback((status: FitnessActivityUpdate['status'], activity: string, extras: Partial<FitnessActivityUpdate> = {}) => onActivity({ sessionId, status, workoutName: name, activity, elapsedSeconds: secondsElapsed, occurredAt: new Date().toISOString(), ...extras }), [onActivity, name, secondsElapsed, sessionId])

  useEffect(() => {
    if (didAnnounceStart.current) return
    didAnnounceStart.current = true
    sendActivity('started', `${name} workout started`)
    onStatusChange('started')
  }, [name, onStatusChange, sendActivity])

  useEffect(() => {
    if (!running && !restUntil) return
    const timer = window.setInterval(() => {
      const tickTime = Date.now()
      setNow(tickTime)
      setRestUntil(current => current !== null && current <= tickTime ? null : current)
    }, 250)
    return () => window.clearInterval(timer)
  }, [running, restUntil])

  const toggleTimer = () => {
    if (running) {
      setElapsedBeforePause(value => value + Math.max(0, Date.now() - startedAt))
      setStartedAt(null)
      onStatusChange('paused')
      sendActivity('paused', `${name} workout paused`)
    } else { setStartedAt(Date.now()); onStatusChange('started'); sendActivity('resumed', `${name} workout resumed`) }
  }
  const finish = () => {
    const seconds = Math.max(0, Math.floor((elapsedBeforePause + (startedAt === null ? 0 : Date.now() - startedAt)) / 1000))
    const completed = { seconds, sets: totalSets, reps: totalReps }
    setRestUntil(null)
    setStartedAt(null)
    setSummary(completed)
    onStatusChange('completed')
    sendActivity('completed', `${name} workout completed`, { completedSets: totalSets, elapsedSeconds: seconds })
    onComplete(seconds, totalSets, totalReps)
  }
  const completeSet = () => {
    if (!exercise || !guide) return
    setSets(current => ({ ...current, [exercise.id]: (current[exercise.id] ?? 0) + 1 }))
    setTrackedReps(current => ({ ...current, [exercise.id]: (current[exercise.id] ?? 0) + currentReps }))
    setReps(current => ({ ...current, [exercise.id]: 0 }))
    setRestUntil(Date.now() + guide.restSeconds * 1000)
    sendActivity('progress', `${exercise.title} set completed`, { exerciseName: exercise.title, completedSets: totalSets + 1 })
  }

  return <div className="workout-detail-backdrop session-backdrop"><section className="workout-session-dialog" role="dialog" aria-modal="true" aria-labelledby="session-title">
    <header className="session-header"><div><span className="workout-eyebrow">ACTIVE WORKOUT</span><h2 id="session-title">{name}</h2><p>{category} · {exercises.length} movements</p></div><button type="button" className="workout-detail-close" onClick={() => setConfirmExit(true)} aria-label="Exit workout"><X size={19}/></button></header>
    {summary ? <div className="session-summary"><div className="session-summary-icon"><Check size={24}/></div><span className="workout-eyebrow">SESSION SAVED</span><h3>Nice work finishing your session.</h3><div className="session-summary-stats"><span><b>{clock(summary.seconds)}</b>Elapsed</span><span><b>{summary.sets}</b>Sets tracked</span><span><b>{summary.reps}</b>Reps counted</span></div><p>Completed workout added to your local workout history.</p><button className="workout-primary-button" onClick={onClose}>Back to planner</button></div> : <>
      <div className="session-timer-row"><div className="session-timer"><Clock3 size={17}/><span>{clock(secondsElapsed)}</span><small>{running ? 'Elapsed' : 'Paused'}</small></div><div className="session-controls"><button className="workout-secondary-button" onClick={toggleTimer}>{running ? <><Pause size={15}/> Pause</> : <><Play size={15}/> Resume</>}</button><button className="workout-primary-button" onClick={finish}><Check size={15}/> Finish workout</button></div></div>
      <div className="session-progress"><div><span>Workout progress</span><b>{progress}%</b></div><div className="workout-progress"><span style={{ width: `${progress}%` }}/></div></div>
      {exercise && guide ? <div className="session-exercise"><div className="session-exercise-photo"><img src={resolveWorkoutImage(exercise)} alt={exercise.alt} onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = resolveWorkoutImage({ ...exercise, imagePath: '' }) }}/><div><span>{exerciseLabel}</span><small>{guide.muscles}</small></div></div><div className="session-exercise-content"><div className="session-exercise-heading"><div><span className="workout-eyebrow">MOVEMENT {index + 1} OF {exercises.length}</span><h3>{exercise.title}</h3></div><span className="difficulty-badge">{guide.difficulty}</span></div><div className="exercise-prescription"><span><b>{guide.sets}</b> sets</span><span><b>{guide.reps}</b></span><span><b>{guide.restSeconds}s</b> rest</span><span><b>~{guide.minutes} min</b></span></div><ol className="exercise-steps">{guide.steps.map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}</ol><div className="exercise-coaching"><p><b>Breathing</b>{guide.breathing}</p><p><b>Watch for</b>{guide.mistakes}</p><p><b>Safety</b>{guide.safety}</p></div><div className="session-set-tracker"><div><span>Set {currentSets + 1} of {guide.sets}</span><b>{currentReps} reps / seconds tracked</b></div><div className="session-rep-buttons"><button type="button" aria-label="Decrease rep count" onClick={() => setReps(current => ({ ...current, [exercise.id]: Math.max(0, (current[exercise.id] ?? 0) - 1) }))}><Minus size={16}/></button><button type="button" aria-label="Add rep or second" onClick={() => setReps(current => ({ ...current, [exercise.id]: (current[exercise.id] ?? 0) + 1 }))}><Plus size={16}/></button><button type="button" className="workout-primary-button" disabled={currentSets >= guide.sets} onClick={completeSet}><Check size={15}/> Complete set</button></div></div>{restUntil && <div className="rest-countdown" role="timer">Rest · {clock(restSeconds)} <button type="button" onClick={() => setRestUntil(null)}><SkipForward size={14}/> Skip rest</button></div>}</div><nav className="session-exercise-nav" aria-label="Workout movements"><button type="button" className="workout-secondary-button" disabled={index === 0} onClick={() => setIndex(value => Math.max(0, value - 1))}><ArrowLeft size={15}/> Previous</button><span>{index + 1} / {exercises.length}</span><button type="button" className="workout-secondary-button" disabled={index >= exercises.length - 1} onClick={() => setIndex(value => Math.min(exercises.length - 1, value + 1))}>Next <ArrowRight size={15}/></button></nav></div> : <p>No exercise guide is available for this movement.</p>}
    </>}
  </section>{confirmExit && <ConfirmationDialog title="Leave this workout?" description="Your timer will stop and the unfinished session will not be added to your history." confirmLabel="Leave workout" danger onConfirm={onClose} onCancel={() => setConfirmExit(false)}/>}</div>
}
