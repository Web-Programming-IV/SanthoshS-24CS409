import { useState } from 'react'

const initial = { title: '', goal: '', difficulty: 'Beginner', scheduledDate: '', duration: '' }

export default function WorkoutForm({ onCreated = () => {} }) {
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  function validate() {
    const next = {}
    if (!form.title.trim()) next.title = 'Enter a workout title.'
    else if (form.title.trim().length > 120) next.title = 'Use at most 120 characters.'
    if (!form.goal.trim()) next.goal = 'Enter a fitness goal.'
    if (!form.scheduledDate || Number.isNaN(Date.parse(form.scheduledDate))) next.scheduledDate = 'Choose a valid date.'
    const duration = Number(form.duration)
    if (!Number.isInteger(duration) || duration < 1 || duration > 1440) next.duration = 'Duration must be a whole number from 1 to 1440 minutes.'
    return next
  }

  function update(event) {
    setForm({ ...form, [event.target.name]: event.target.value })
    setErrors({ ...errors, [event.target.name]: '' })
    setMessage('')
  }

  async function submit(event) {
    event.preventDefault()
    const found = validate()
    setErrors(found)
    setMessage('')
    if (Object.keys(found).length) return
    setSaving(true)
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/workouts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, title: form.title.trim(), goal: form.goal.trim(), duration: Number(form.duration) }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`)
      onCreated(data)
      setForm(initial)
      setMessage('Workout plan saved.')
    } catch (error) {
      setMessage(`Could not save workout: ${error.message}`)
    } finally { setSaving(false) }
  }

  return <form onSubmit={submit} noValidate>
    <h2>Create a workout plan</h2>
    <label>Title
      <input name="title" value={form.title} onChange={update} maxLength={120} aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'title-error' : undefined} />
    </label>{errors.title && <p id="title-error" role="alert">{errors.title}</p>}
    <label>Goal
      <input name="goal" value={form.goal} onChange={update} aria-invalid={Boolean(errors.goal)} aria-describedby={errors.goal ? 'goal-error' : undefined} />
    </label>{errors.goal && <p id="goal-error" role="alert">{errors.goal}</p>}
    <label>Difficulty
      <select name="difficulty" value={form.difficulty} onChange={update}>
        <option>Beginner</option><option>Intermediate</option><option>Advanced</option>
      </select>
    </label>
    <label>Scheduled date
      <input type="date" name="scheduledDate" value={form.scheduledDate} onChange={update} aria-invalid={Boolean(errors.scheduledDate)} />
    </label>{errors.scheduledDate && <p role="alert">{errors.scheduledDate}</p>}
    <label>Duration (minutes)
      <input type="number" name="duration" min="1" max="1440" step="1" value={form.duration} onChange={update} aria-invalid={Boolean(errors.duration)} />
    </label>{errors.duration && <p role="alert">{errors.duration}</p>}
    <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save workout'}</button>
    {message && <p role="status">{message}</p>}
  </form>
}
