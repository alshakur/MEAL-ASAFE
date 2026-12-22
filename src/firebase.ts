import { FirebaseApp, FirebaseOptions, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import localAppletConfig from '../firebase-applet-config.json';

interface ResolvedFirebaseConfig extends FirebaseOptions {
  projectId: string;
  firestoreDatabaseId: string;
}

function readEnv(key: string): string {
  const env = import.meta.env as Record<string, string | undefined>;
  return (env[key] ?? '').trim();
}

export const firebaseConfig: ResolvedFirebaseConfig = {
  apiKey: readEnv('VITE_FIREBASE_API_KEY') || localAppletConfig.apiKey,
  authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN') || localAppletConfig.authDomain,
  projectId: readEnv('VITE_FIREBASE_PROJECT_ID') || localAppletConfig.projectId,
  storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET') || localAppletConfig.storageBucket,
  messagingSenderId:
    readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') || localAppletConfig.messagingSenderId,
  appId: readEnv('VITE_FIREBASE_APP_ID') || localAppletConfig.appId,
  measurementId: readEnv('VITE_FIREBASE_MEASUREMENT_ID') || localAppletConfig.measurementId || undefined,
  firestoreDatabaseId:
    readEnv('VITE_FIREBASE_DATABASE_ID') || localAppletConfig.firestoreDatabaseId || '(default)',
};

// Singleton App instance to prevent duplicate-app initialization errors across HMR/re-imports
function getOrInitFirebaseApp(): FirebaseApp {
  if (getApps().length > 0) {
    return getApp();
  }
  return initializeApp(firebaseConfig);
}

let cachedFirestore: Firestore | null = null;
let cachedAuth: Auth | null = null;

function getOrInitFirestore(appInstance: FirebaseApp): Firestore {
  if (cachedFirestore) return cachedFirestore;
  const dbId = firebaseConfig.firestoreDatabaseId;
  try {
    cachedFirestore =
      dbId && dbId !== '(default)'
        ? initializeFirestore(appInstance, { experimentalForceLongPolling: true }, dbId)
        : initializeFirestore(appInstance, { experimentalForceLongPolling: true });
  } catch {
    cachedFirestore =
      dbId && dbId !== '(default)'
        ? getFirestore(appInstance, dbId)
        : getFirestore(appInstance);
  }
  return cachedFirestore;
}

function getOrInitAuth(appInstance: FirebaseApp): Auth {
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(appInstance);
  return cachedAuth;
}

export const firebaseApp: FirebaseApp = getOrInitFirebaseApp();
export const db: Firestore = getOrInitFirestore(firebaseApp);
export const auth: Auth = getOrInitAuth(firebaseApp);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_CONSOLE_DB_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/data?openUpgradeDialog=true`;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function registerWithEmailPassword(email: string, password: string): Promise<void> {
  const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    await sendEmailVerification(user);
  } catch (error) {
    await signOut(auth);
    throw error;
  }
  await signOut(auth);
}

export async function signInWithEmailPassword(email: string, password: string): Promise<void> {
  const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
  if (!user.emailVerified) {
    await signOut(auth);
    throw new Error('Veuillez vérifier votre adresse e-mail avant de vous connecter.');
  }
}

export async function signOutUser() {
  return signOut(auth);
}

export async function getFreshFirebaseIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}
