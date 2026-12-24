
import { initializeApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const firebaseProjectId = 'fitlife-ai-4a27d';
if (firebaseConfig.projectId !== firebaseProjectId) {
  throw new Error('The frontend Firebase project does not match the FitLife profile API project.');
}

const appName = 'fitlife-ai-client';
const existingApp = getApps().find(candidate => candidate.name === appName);
if (existingApp && existingApp.options.projectId !== firebaseProjectId) {
  throw new Error('The existing FitLife Firebase app uses a different project.');
}
const app = existingApp ?? initializeApp(firebaseConfig, appName);

export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
