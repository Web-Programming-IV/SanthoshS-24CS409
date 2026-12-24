import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import { allowedOrigins } from '../app.js'
import { getFirebaseAdminAuth } from '../config/firebaseAdmin.js'

type ActivityStatus = 'started' | 'progress' | 'paused' | 'resumed' | 'completed'
type ActivityUpdate = {
  sessionId: string
  status: ActivityStatus
  workoutName: string
  activity: string
  exerciseName?: string
  completedSets?: number
  elapsedSeconds?: number
  occurredAt: string
}
type AuthenticatedSocket = Socket & { data: { uid?: string } }
type TokenVerifier = (token: string) => Promise<string>

const verifyFirebaseToken: TokenVerifier = async token => (await getFirebaseAdminAuth().verifyIdToken(token)).uid
const uidRoom = (uid: string) => `user:${uid}`

export function validActivityUpdate(value: unknown): value is ActivityUpdate {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const data = value as Record<string, unknown>
  const keys = ['sessionId', 'status', 'workoutName', 'activity', 'exerciseName', 'completedSets', 'elapsedSeconds', 'occurredAt']
  if (Object.keys(data).some(key => !keys.includes(key))) return false
  return typeof data.sessionId === 'string' && /^[\w-]{1,80}$/.test(data.sessionId)
    && ['started', 'progress', 'paused', 'resumed', 'completed'].includes(String(data.status))
    && typeof data.workoutName === 'string' && data.workoutName.trim().length > 0 && data.workoutName.length <= 100
    && typeof data.activity === 'string' && data.activity.trim().length > 0 && data.activity.length <= 160
    && (data.exerciseName === undefined || (typeof data.exerciseName === 'string' && data.exerciseName.length <= 100))
    && (data.completedSets === undefined || (Number.isInteger(data.completedSets) && Number(data.completedSets) >= 0 && Number(data.completedSets) <= 1000))
    && (data.elapsedSeconds === undefined || (Number.isInteger(data.elapsedSeconds) && Number(data.elapsedSeconds) >= 0 && Number(data.elapsedSeconds) <= 86400))
    && typeof data.occurredAt === 'string' && Number.isFinite(Date.parse(data.occurredAt))
}

export function attachRealtime(httpServer: HttpServer, verifyToken: TokenVerifier = verifyFirebaseToken) {
  const io = new Server(httpServer, {
    cors: { origin: (origin, callback) => !origin || allowedOrigins.includes(origin) ? callback(null, true) : callback(new Error('Origin not allowed by CORS.')) },
  })

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token
    if (typeof token !== 'string' || !token || token.length > 8192) return next(new Error('Authentication required.'))
    try {
      const uid = await verifyToken(token)
      if (!uid || typeof uid !== 'string') return next(new Error('Authentication failed.'))
      ;(socket as AuthenticatedSocket).data.uid = uid
      next()
    } catch {
      next(new Error('Authentication failed.'))
    }
  })

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as AuthenticatedSocket
    const uid = socket.data.uid
    if (!uid) return socket.disconnect(true)
    void socket.join(uidRoom(uid))
    socket.on('fitness:activity:update', (payload: unknown) => {
      if (!validActivityUpdate(payload)) {
        socket.emit('fitness:activity:error', { code: 'INVALID_ACTIVITY_UPDATE', message: 'The activity update was invalid.' })
        return
      }
      const update: ActivityUpdate = { ...payload, occurredAt: new Date(payload.occurredAt).toISOString() }
      socket.to(uidRoom(uid)).emit('fitness:activity:updated', update)
    })
    socket.on('disconnect', () => undefined)
  })

  return io
}
