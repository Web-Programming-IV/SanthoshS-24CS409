import { useEffect, useState } from 'react'
import { Activity, Radio, Wifi, WifiOff } from 'lucide-react'
import type { User } from 'firebase/auth'
import { connectRealtime, type FitnessActivityUpdate } from '../../services/realtimeSocket'

type Connection = 'connecting' | 'connected' | 'disconnected' | 'reconnecting'
type Entry = FitnessActivityUpdate & { receivedAt: number }

export default function RealtimeActivityPanel({ user, session }: { user: User; session: { name: string; status: 'started' | 'paused' } | null }) {
  const [connection, setConnection] = useState<Connection>('connecting')
  const [entries, setEntries] = useState<Entry[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let mounted = true
    let cleanupListeners = () => undefined
    void connectRealtime(user).then(connectedSocket => {
      if (!mounted) return
      const onConnect = () => { setConnection('connected'); setError('') }
      const onDisconnect = () => setConnection('reconnecting')
      const onConnectError = () => { setConnection('reconnecting'); setError('Live activity is reconnecting. Check the API connection.') }
      const onActivity = (update: FitnessActivityUpdate) => setEntries(current => [{ ...update, receivedAt: Date.now() }, ...current].slice(0, 6))
      const onActivityError = (payload: { message?: string }) => setError(payload?.message || 'The activity update could not be sent.')
      connectedSocket.on('connect', onConnect)
      connectedSocket.on('disconnect', onDisconnect)
      connectedSocket.on('connect_error', onConnectError)
      connectedSocket.on('fitness:activity:updated', onActivity)
      connectedSocket.on('fitness:activity:error', onActivityError)
      if (connectedSocket.connected) onConnect()
      else setConnection('reconnecting')
      cleanupListeners = () => {
        connectedSocket.off('connect', onConnect)
        connectedSocket.off('disconnect', onDisconnect)
        connectedSocket.off('connect_error', onConnectError)
        connectedSocket.off('fitness:activity:updated', onActivity)
        connectedSocket.off('fitness:activity:error', onActivityError)
      }
    }).catch(() => { if (mounted) { setConnection('disconnected'); setError('Live activity authentication could not be started. Please sign in again.') } })
    return () => {
      mounted = false
      cleanupListeners()
    }
  }, [user])

  const label = connection === 'connected' ? 'Connected' : connection === 'disconnected' ? 'Disconnected' : connection === 'reconnecting' ? 'Reconnecting' : 'Connecting'
  const icon = connection === 'connected' ? <Wifi size={15}/> : connection === 'disconnected' ? <WifiOff size={15}/> : <Radio size={15}/> 
  const remoteEntry = entries[0]
  const visibleSession = session ?? (remoteEntry && remoteEntry.status !== 'completed' ? { name: remoteEntry.workoutName, status: remoteEntry.status === 'paused' ? 'paused' as const : 'started' as const } : null)
  const stamp = (date: string) => new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

  return <section className="realtime-activity-panel" aria-live="polite">
    <div className="realtime-panel-heading"><div className="realtime-title"><span className="realtime-icon"><Activity size={18}/></span><div><span className="workout-eyebrow">LIVE SYNC</span><h2>Real-time fitness activity</h2></div></div><span className={`realtime-connection ${connection}`}>{icon}{label}</span></div>
    <div className="realtime-panel-grid">
      <div className="realtime-session"><span className="realtime-label">Workout session</span><strong>{visibleSession?.name ?? 'No active session'}</strong><span>{visibleSession ? `${visibleSession.status === 'paused' ? 'Paused' : 'In progress'}${session ? ' on this device' : ' in another session'}` : 'Start a workout to share session status'}</span></div>
      <div className="realtime-latest"><span className="realtime-label">Latest activity update</span><strong>{entries[0]?.activity ?? (session ? `${session.name} ${session.status}` : 'Waiting for an activity update')}</strong><span>{entries[0] ? `Updated ${stamp(entries[0].occurredAt)}` : 'Updates appear here when a session changes'}</span></div>
      <div className="realtime-events"><span className="realtime-label">Recent activity events</span>{entries.length ? <ul>{entries.map((entry, index) => <li key={`${entry.sessionId}-${entry.occurredAt}-${index}`}><span><b>{entry.activity}</b>{entry.exerciseName ? ` · ${entry.exerciseName}` : ''}</span><time>{stamp(entry.occurredAt)}</time></li>)}</ul> : <p>Another authenticated session’s updates will show here.</p>}</div>
    </div>
    {error && <p className="realtime-error" role="status">{error}</p>}
  </section>
}
