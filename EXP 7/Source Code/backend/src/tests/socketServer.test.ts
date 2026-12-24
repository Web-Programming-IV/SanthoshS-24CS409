import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { io as connect, type Socket } from 'socket.io-client'
import { attachRealtime, validActivityUpdate } from '../realtime/socketServer.js'

const update = {
  sessionId: 'synthetic-session-1', status: 'progress', workoutName: 'Test workout',
  activity: 'Push-ups set completed', exerciseName: 'Push-ups', completedSets: 1,
  elapsedSeconds: 42, occurredAt: new Date().toISOString(),
}

function event<T>(socket: Socket, name: string, timeout = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${name}`)), timeout)
    socket.once(name, (payload: T) => { clearTimeout(timer); resolve(payload) })
  })
}

test('Socket.IO authenticates clients, validates activity, and isolates UID rooms', async () => {
  assert.equal(validActivityUpdate(update), true)
  assert.equal(validActivityUpdate({ ...update, uid: 'attacker' }), false)
  assert.equal(validActivityUpdate({ ...update, completedSets: -1 }), false)
  assert.equal(validActivityUpdate({ ...update, activity: 'x'.repeat(161) }), false)

  const httpServer = createServer()
  const io = attachRealtime(httpServer, async token => {
    if (token === 'token-user-a') return 'user-a'
    if (token === 'token-user-b') return 'user-b'
    throw new Error('invalid token')
  })
  await new Promise<void>(resolve => httpServer.listen(0, '127.0.0.1', resolve))
  const address = httpServer.address()
  assert.ok(address && typeof address !== 'string')
  const url = `http://127.0.0.1:${address.port}`
  const sockets: Socket[] = []
  const client = (token?: string) => {
    const socket = connect(url, { autoConnect: false, reconnection: false, ...(token ? { auth: { token } } : {}) })
    sockets.push(socket)
    return socket
  }
  const close = async (socket: Socket) => {
    socket.disconnect()
    await new Promise<void>(resolve => setTimeout(resolve, 20))
  }

  try {
    const missing = client()
    const missingRejected = event<Error>(missing, 'connect_error')
    missing.connect()
    assert.match((await missingRejected).message, /authentication/i)

    const invalid = client('expired-token')
    const invalidRejected = event<Error>(invalid, 'connect_error')
    invalid.connect()
    assert.match((await invalidRejected).message, /authentication/i)

    const sender = client('token-user-a')
    const sameUser = client('token-user-a')
    const otherUser = client('token-user-b')
    const connected = [event(sender, 'connect'), event(sameUser, 'connect'), event(otherUser, 'connect')]
    sender.connect(); sameUser.connect(); otherUser.connect()
    await Promise.all(connected)

    const received = event<typeof update>(sameUser, 'fitness:activity:updated')
    const invalidPayload = event<{ code: string }>(sender, 'fitness:activity:error')
    const otherReceived = new Promise<boolean>(resolve => {
      otherUser.once('fitness:activity:updated', () => resolve(true))
      setTimeout(() => resolve(false), 180)
    })
    sender.emit('fitness:activity:update', { ...update, extra: 'not-allowed' })
    assert.equal((await invalidPayload).code, 'INVALID_ACTIVITY_UPDATE')
    sender.emit('fitness:activity:update', update)
    assert.equal((await received).activity, update.activity)
    assert.equal(await otherReceived, false)

    const disconnectObserved = event<string>(sender, 'disconnect')
    await close(sender)
    assert.ok(await disconnectObserved)
    await close(sameUser)
    await close(otherUser)
    assert.equal(io.of('/').sockets.size, 0)
  } finally {
    for (const socket of sockets) socket.disconnect()
    await new Promise<void>(resolve => io.close(() => resolve()))
    if (httpServer.listening) await new Promise<void>(resolve => httpServer.close(() => resolve()))
  }
})
