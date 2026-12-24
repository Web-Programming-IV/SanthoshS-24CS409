import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth, type Auth } from 'firebase-admin/auth'

const adminAppName = 'fitlife-ai-backend'
let cachedAuth: Auth | undefined

export class FirebaseAdminConfigurationError extends Error {
  constructor() {
    super('Firebase Admin credentials are not configured correctly.')
    this.name = 'FirebaseAdminConfigurationError'
  }
}

type ServiceAccountEnvironment = {
  project_id?: string
  projectId?: string
  client_email?: string
  clientEmail?: string
  private_key?: string
  privateKey?: string
}

function loadServiceAccount() {
  let account: ServiceAccountEnvironment
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON

  if (json) {
    try {
      account = JSON.parse(json) as ServiceAccountEnvironment
    } catch {
      throw new FirebaseAdminConfigurationError()
    }
  } else {
    account = {
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY,
    }
  }

  const projectId = account.projectId ?? account.project_id
  const clientEmail = account.clientEmail ?? account.client_email
  const privateKey = account.privateKey ?? account.private_key

  if (!projectId || !clientEmail || !privateKey || (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID !== projectId)) {
    throw new FirebaseAdminConfigurationError()
  }

  return {
    projectId,
    clientEmail,
    privateKey: privateKey.replace(/\\n/g, '\n'),
  }
}

export function getFirebaseAdminAuth(): Auth {
  if (cachedAuth) return cachedAuth

  const serviceAccount = loadServiceAccount()
  const existingApp = getApps().find(candidate => candidate.name === adminAppName)
  if (existingApp && existingApp.options.projectId !== serviceAccount.projectId) {
    throw new FirebaseAdminConfigurationError()
  }
  const app = existingApp ?? initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId,
    }, adminAppName)

  cachedAuth = getAuth(app)
  return cachedAuth
}
