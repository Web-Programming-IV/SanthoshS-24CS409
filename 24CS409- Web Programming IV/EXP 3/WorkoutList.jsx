import { useEffect, useState } from 'react'

export default function WorkoutList() {
  const [workouts, setWorkouts] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/workouts`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Request failed (${response.status})`)
        return response.json()
      })
      .then((data) => { setWorkouts(data); setStatus('ready') })
      .catch((error) => { if (error.name !== 'AbortError') setStatus(error.message) })
    return () => controller.abort()
  }, [])

  if (status === 'loading') return <p>Loading workouts…</p>
  if (status !== 'ready') return <p role="alert">Unable to load workouts: {status}</p>
  if (workouts.length === 0) return <p>No workout plans yet. Add one through the API.</p>

  return <section>
    <h2>Workout plans</h2>
    <ul>{workouts.map((workout) => <li key={workout._id}>
      <h3>{workout.title}</h3>
      <p>{workout.goal} · {workout.difficulty} · {workout.duration} min</p>
      <time dateTime={new Date(workout.scheduledDate).toISOString()}>
        {new Date(workout.scheduledDate).toLocaleDateString()}
      </time>
    </li>)}</ul>
  </section>
}
