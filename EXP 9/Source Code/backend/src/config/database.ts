import mongoose from 'mongoose'

const stateNames: Record<number, string> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
}
const databaseName = 'fitlife_ai'

let connectionAttempt: Promise<void> | null = null

export class DatabaseUnavailableError extends Error {
  constructor(public readonly readyState: number, cause?: unknown) {
    super('MongoDB is not connected.', { cause })
    this.name = 'DatabaseUnavailableError'
  }
}

export function getDatabaseStatus() {
  const state = mongoose.connection.readyState
  return {
    connected: state === 1,
    status: stateNames[state] ?? 'unknown',
    name: mongoose.connection.name || null,
    configuredName: databaseName,
  }
}

export function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) return Promise.resolve()

  const uri = process.env.MONGODB_URI
  if (!uri) {
    console.warn('MONGODB_URI is not configured; the API will run without a database connection.')
    return Promise.resolve()
  }

  if (!connectionAttempt) {
    connectionAttempt = mongoose.connect(uri, {
      dbName: databaseName,
      serverSelectionTimeoutMS: 5000,
    }).then(() => {
      console.info(`Connected to MongoDB database ${databaseName}.`)
    }).finally(() => {
      connectionAttempt = null
    })
  }
  return connectionAttempt
}

export async function ensureDatabaseConnected(
  getReadyState: () => number = () => mongoose.connection.readyState,
  connect: () => Promise<void> = connectDatabase,
): Promise<void> {
  if (getReadyState() === 1) return
  try {
    await connect()
  } catch (error) {
    throw new DatabaseUnavailableError(getReadyState(), error)
  }
  const readyState = getReadyState()
  if (readyState !== 1) throw new DatabaseUnavailableError(readyState)
}
