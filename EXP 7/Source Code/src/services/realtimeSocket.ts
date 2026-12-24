import { io, type Socket } from 'socket.io-client'
import type { User } from 'firebase/auth'

export type FitnessActivityUpdate = {
  sessionId: string
  status: 'started' | 'progress' | 'paused' | 'resumed' | 'completed'
  workoutName: string
  activity: string
  exerciseName?: string
  completedSets?: number
  elapsedSeconds?: number
  occurredAt: string
}

const apiBaseUrl = (import.meta.env.VITE_FITLIFE_API_BASE_URL?.trim() || 'http://localhost:5000/api').replace(/\/+$/, '')
const socketUrl = apiBaseUrl.replace(/\/api$/, '')
let socket: Socket | null = null
let activeUid: string | null = null
let connecting: Promise<Socket> | null = null

export async function connectRealtime(user: User): Promise<Socket> {
  if (socket && activeUid === user.uid) {
    if (!socket.connected) socket.connect()
    return socket
  }
  if (connecting && activeUid === user.uid) return connecting

  socket?.disconnect()
  socket = null
  activeUid = user.uid
  connecting = Promise.resolve().then(() => {
    if (activeUid !== user.uid) throw new Error('Account changed while connecting.')
    const next = io(socketUrl, {
      autoConnect: false,
      auth: callback => { void user.getIdToken().then(token => callback({ token })).catch(() => callback({ token: '' })) },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
    })
    socket = next
    next.connect()
    return next
  }).finally(() => { connecting = null })
  return connecting
}

export function publishFitnessActivity(update: FitnessActivityUpdate) {
  if (socket?.connected) socket.emit('fitness:activity:update', update)
}

export function disconnectRealtime() {
  socket?.disconnect()
  socket = null
  activeUid = null
  connecting = null
}
