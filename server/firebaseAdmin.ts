import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const DEFAULT_ALLOWED_EMAILS = ['jsyjamie@gmail.com'];

let cachedConfig: FirebaseAppletConfig | null = null;
let cachedApp: App | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

function loadFirebaseConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;

  const envProjectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCLOUD_PROJECT?.trim() ||
    '';

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
    if (parsed.projectId && typeof parsed.projectId === 'string') {
      cachedConfig = {
        projectId: envProjectId || parsed.projectId,
        firestoreDatabaseId:
          process.env.FIRESTORE_DATABASE_ID?.trim() || parsed.firestoreDatabaseId || '(default)',
      };
      return cachedConfig;
    }
  }

  if (envProjectId) {
    cachedConfig = {
      projectId: envProjectId,
      firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID?.trim() || '(default)',
    };
    return cachedConfig;
  }

  throw new Error(
    'Firebase configuration not found. Ensure firebase-applet-config.json exists or FIREBASE_PROJECT_ID is set.',
  );
}

export function getFirebaseProjectId(): string {
  return loadFirebaseConfig().projectId;
}

export function getFirestoreDatabaseId(): string {
  return loadFirebaseConfig().firestoreDatabaseId || '(default)';
}

export function getAdminApp(): App {
  if (cachedApp) return cachedApp;
  const config = loadFirebaseConfig();
  // Explicitly use Application Default Credentials (no service account JSON keys).
  // Setting projectId ensures Auth ID tokens are verified against musicbykodyloper-519404.
  cachedApp =
    getApps().length > 0
      ? getApp()
      : initializeApp({
          credential: applicationDefault(),
          projectId: config.projectId,
        });
  return cachedApp;
}

export function getAdminAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(getAdminApp());
  return cachedAuth;
}

export function getAdminDb(): Firestore {
  if (cachedDb) return cachedDb;
  const app = getAdminApp();
  const databaseId = getFirestoreDatabaseId();
  // For Firestore Standard Edition "(default)" database, call getFirestore(app) with one arg.
  cachedDb =
    databaseId && databaseId !== '(default)' ? getFirestore(app, databaseId) : getFirestore(app);
  return cachedDb;
}

export function getAllowedUserEmails(): string[] {
  const raw = process.env.ALLOWED_USER_EMAILS?.trim();
  const list = raw
    ? raw
        .split(',')
        .map((entry) => entry.trim().toLowerCase())
        .filter((entry) => entry.includes('@'))
    : DEFAULT_ALLOWED_EMAILS;

  return Array.from(new Set(list));
}

export async function isAuthorizedUserEmail(
  email: string | undefined,
  emailVerified: boolean | undefined,
): Promise<boolean> {
  if (!email || emailVerified !== true) {
    return false;
  }

  const normalized = email.trim().toLowerCase();
  const allowlist = getAllowedUserEmails();
  if (allowlist.includes(normalized)) {
    return true;
  }

  // Optional Firestore allowlist lookup (safe fallback to env allowlist if IAM is not yet granted)
  try {
    const db = getAdminDb();
    const docSnap = await db.collection('authorized_users').doc(normalized).get();
    if (docSnap.exists) {
      const data = docSnap.data();
      return data?.role === 'admin' || data?.role === 'member';
    }
  } catch {
    return false;
  }

  return false;
}

export async function upsertVerifiedUserProfile(params: {
  uid: string;
  email: string;
  displayName?: string | null;
}): Promise<void> {
  const db = getAdminDb();
  const ref = db.collection('users').doc(params.uid);
  const safeDisplayName = (params.displayName || '').trim().slice(0, 120);
  const normalizedEmail = params.email.trim().toLowerCase();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      tx.set(ref, {
        uid: params.uid,
        email: normalizedEmail,
        displayName: safeDisplayName,
        role: 'user',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return;
    }

    const existing = snap.data();
    const currentDisplayName = typeof existing?.displayName === 'string' ? existing.displayName : '';
    if (safeDisplayName && safeDisplayName !== currentDisplayName) {
      tx.update(ref, {
        displayName: safeDisplayName,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  });
}
