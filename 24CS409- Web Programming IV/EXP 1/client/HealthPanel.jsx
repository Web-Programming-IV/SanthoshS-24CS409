import { useEffect, useState } from 'react'

export default function HealthPanel() {
  const [health, setHealth] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/health`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`API returned ${response.status}`)
        return response.json()
      })
      .then(setHealth)
      .catch((reason) => {
        if (reason.name !== 'AbortError') setError(reason.message)
      })
    return () => controller.abort()
  }, [])

  return <section aria-labelledby="health-title">
    <h2 id="health-title">FitLife-AI system status</h2>
    {error && <p role="alert">Could not reach the API: {error}</p>}
    {!health && !error && <p>Checking services…</p>}
    {health && <dl>
      <dt>API</dt><dd>{health.status}</dd>
      <dt>MongoDB</dt><dd>{health.database}</dd>
      <dt>Checked at</dt><dd>{new Date(health.timestamp).toLocaleString()}</dd>
    </dl>}
  </section>
}
