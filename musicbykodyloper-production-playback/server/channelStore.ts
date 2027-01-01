import { FieldValue } from 'firebase-admin/firestore';
import { decryptJson, encryptJson, type EncryptedPayload } from './crypto.ts';
import { getAdminDb, getFirebaseProjectId, getFirestoreDatabaseId } from './firebaseAdmin.ts';

export const DEFAULT_TARGET_CHANNEL_ID = 'UCW5uKVnN1pODlYELG5dMksg';

export const PERMISSION_KEYS = [
  'view_channel',
  'view_playlists',
  'manage_playlists',
  'view_subscriptions',
  'manage_subscriptions',
  'view_liked',
  'view_audit_logs',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export type ChannelPermissions = Record<PermissionKey, boolean>;
export type ChannelRole = 'owner' | 'delegate' | 'user';

export const EMPTY_PERMISSIONS: ChannelPermissions = {
  view_channel: false,
  view_playlists: false,
  manage_playlists: false,
  view_subscriptions: false,
  manage_subscriptions: false,
  view_liked: false,
  view_audit_logs: false,
};

export const ALL_PERMISSIONS: ChannelPermissions = {
  view_channel: true,
  view_playlists: true,
  manage_playlists: true,
  view_subscriptions: true,
  manage_subscriptions: true,
  view_liked: true,
  view_audit_logs: true,
};

export function getTargetChannelId(): string {
  const configured = process.env.YOUTUBE_CHANNEL_ID?.trim();
  return configured && /^UC[a-zA-Z0-9_-]{22}$/.test(configured)
    ? configured
    : DEFAULT_TARGET_CHANNEL_ID;
}

export function sanitizePermissionsInput(raw: unknown): ChannelPermissions {
  const out: ChannelPermissions = { ...EMPTY_PERMISSIONS };
  if (!raw || typeof raw !== 'object') return out;
  const record = raw as Record<string, unknown>;
  for (const key of PERMISSION_KEYS) {
    out[key] = record[key] === true;
  }
  // Write permissions automatically imply their corresponding read permissions
  if (out.manage_playlists) out.view_playlists = true;
  if (out.manage_subscriptions) out.view_subscriptions = true;
  return out;
}

export interface StoredOAuthTokens {
  access_token?: string | null;
  refresh_token?: string | null;
  scope?: string | null;
  token_type?: string | null;
  expiry_date?: number | null;
}

export interface ConnectedChannelMeta {
  channelId: string;
  channelTitle: string | null;
  channelHandle: string | null;
  channelThumbnailUrl: string | null;
  scope: string | null;
}

export interface DelegateGrant {
  email: string;
  permissions: ChannelPermissions;
  updatedAt: string;
  updatedByEmail: string;
}

export interface ChannelAuthSummary {
  connected: boolean;
  channelId: string;
  channelTitle: string | null;
  channelHandle: string | null;
  channelThumbnailUrl: string | null;
  ownerUid: string | null;
  ownerEmail: string | null;
  scope: string | null;
  hasRefreshToken: boolean;
  connectedAt: string | null;
  updatedAt: string | null;
  delegates: DelegateGrant[];
}

interface ChannelAuthDocument extends EncryptedPayload {
  channelId?: string;
  channelTitle?: string | null;
  channelHandle?: string | null;
  channelThumbnailUrl?: string | null;
  ownerUid?: string;
  ownerEmail?: string;
  scope?: string | null;
  hasRefreshToken?: boolean;
  delegates?: DelegateGrant[];
  connectedAt?: { toDate?: () => Date } | string | null;
  updatedAt?: { toDate?: () => Date } | string | null;
}

export interface AuditLogEntry {
  id: string;
  channelId: string;
  actorUid: string;
  actorEmail: string;
  actorRole: ChannelRole;
  action: string;
  targetType: string | null;
  targetId: string | null;
  summary: string;
  status: 'success' | 'rejected';
  createdAt: string | null;
}

function channelDocRef(channelId: string) {
  return getAdminDb().collection('youtube_channel_auth').doc(channelId);
}

function toIsoString(value: { toDate?: () => Date } | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  return null;
}

function isFirestorePermissionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  const code = record.code;
  const message = typeof record.message === 'string' ? record.message : '';
  return (
    code === 7 ||
    code === 'permission-denied' ||
    code === 'PERMISSION_DENIED' ||
    /PERMISSION_DENIED|Missing or insufficient permissions|Could not load the default credentials/i.test(
      message,
    )
  );
}

export function formatAdminFirestoreError(err: unknown): string {
  if (isFirestorePermissionError(err)) {
    return `Server database access denied on project "${getFirebaseProjectId()}" (database "${getFirestoreDatabaseId()}"). Grant Cloud Datastore User (roles/datastore.user) to the runtime service account in Google Cloud IAM, and ensure the database is active.`;
  }
  return err instanceof Error ? err.message : 'Database operation failed.';
}

export function emptyChannelSummary(channelId: string): ChannelAuthSummary {
  return {
    connected: false,
    channelId,
    channelTitle: null,
    channelHandle: null,
    channelThumbnailUrl: null,
    ownerUid: null,
    ownerEmail: null,
    scope: null,
    hasRefreshToken: false,
    connectedAt: null,
    updatedAt: null,
    delegates: [],
  };
}

function normalizeDelegates(raw: unknown): DelegateGrant[] {
  if (!Array.isArray(raw)) return [];
  const out: DelegateGrant[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<DelegateGrant>;
    if (typeof rec.email !== 'string' || !rec.email.includes('@')) continue;
    out.push({
      email: rec.email.trim().toLowerCase(),
      permissions: sanitizePermissionsInput(rec.permissions),
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
      updatedByEmail:
        typeof rec.updatedByEmail === 'string' ? rec.updatedByEmail.trim().toLowerCase() : '',
    });
  }
  return out;
}

function docToSummary(channelId: string, data: ChannelAuthDocument | undefined): ChannelAuthSummary {
  if (!data || !data.ciphertext || !data.iv || !data.authTag) {
    return emptyChannelSummary(channelId);
  }
  return {
    connected: true,
    channelId: data.channelId || channelId,
    channelTitle: data.channelTitle ?? null,
    channelHandle: data.channelHandle ?? null,
    channelThumbnailUrl: data.channelThumbnailUrl ?? null,
    ownerUid: data.ownerUid ?? null,
    ownerEmail: data.ownerEmail ?? null,
    scope: data.scope ?? null,
    hasRefreshToken: Boolean(data.hasRefreshToken),
    connectedAt: toIsoString(data.connectedAt),
    updatedAt: toIsoString(data.updatedAt),
    delegates: normalizeDelegates(data.delegates),
  };
}

export function resolveEffectiveAccess(
  summary: ChannelAuthSummary,
  uid: string,
  email: string,
): { role: ChannelRole; permissions: ChannelPermissions; isOwner: boolean } {
  const normalizedEmail = email.trim().toLowerCase();
  if (
    summary.connected &&
    ((summary.ownerUid && summary.ownerUid === uid) ||
      (summary.ownerEmail && summary.ownerEmail.trim().toLowerCase() === normalizedEmail))
  ) {
    return { role: 'owner', permissions: { ...ALL_PERMISSIONS }, isOwner: true };
  }

  const grant = summary.delegates.find((d) => d.email.toLowerCase() === normalizedEmail);
  if (grant) {
    return {
      role: 'delegate',
      permissions: sanitizePermissionsInput(grant.permissions),
      isOwner: false,
    };
  }

  return { role: 'user', permissions: { ...EMPTY_PERMISSIONS }, isOwner: false };
}

export function hasAnyPermission(permissions: ChannelPermissions): boolean {
  return PERMISSION_KEYS.some((key) => permissions[key]);
}

export async function getChannelAuthSummary(channelId: string): Promise<{
  summary: ChannelAuthSummary;
  storageError: string | null;
}> {
  try {
    const snap = await channelDocRef(channelId).get();
    if (!snap.exists) {
      return { summary: emptyChannelSummary(channelId), storageError: null };
    }
    return {
      summary: docToSummary(channelId, snap.data() as ChannelAuthDocument),
      storageError: null,
    };
  } catch (err) {
    return {
      summary: emptyChannelSummary(channelId),
      storageError: formatAdminFirestoreError(err),
    };
  }
}

export async function saveChannelAuthorization(params: {
  channelId: string;
  tokens: StoredOAuthTokens;
  meta: ConnectedChannelMeta;
  ownerUid: string;
  ownerEmail: string;
}): Promise<void> {
  const db = getAdminDb();
  const ref = channelDocRef(params.channelId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    let existingRefreshToken: string | null = null;
    let existingDelegates: DelegateGrant[] = [];
    let hasConnectedAt = false;

    if (snap.exists) {
      const existingData = snap.data() as ChannelAuthDocument | undefined;
      hasConnectedAt = Boolean(existingData?.connectedAt);
      existingDelegates = normalizeDelegates(existingData?.delegates);
      if (
        !params.tokens.refresh_token &&
        existingData?.ciphertext &&
        existingData.iv &&
        existingData.authTag
      ) {
        try {
          const prev = decryptJson<StoredOAuthTokens>({
            algorithm: 'aes-256-gcm',
            ciphertext: existingData.ciphertext,
            iv: existingData.iv,
            authTag: existingData.authTag,
          });
          existingRefreshToken = prev.refresh_token ?? null;
        } catch {
          existingRefreshToken = null;
        }
      }
    }

    const mergedTokens: StoredOAuthTokens = {
      access_token: params.tokens.access_token ?? null,
      refresh_token: params.tokens.refresh_token ?? existingRefreshToken,
      scope: params.tokens.scope ?? params.meta.scope ?? null,
      token_type: params.tokens.token_type ?? 'Bearer',
      expiry_date: params.tokens.expiry_date ?? null,
    };

    const encrypted = encryptJson(mergedTokens);

    const payload: Record<string, unknown> = {
      channelId: params.channelId,
      channelTitle: params.meta.channelTitle ?? null,
      channelHandle: params.meta.channelHandle ?? null,
      channelThumbnailUrl: params.meta.channelThumbnailUrl ?? null,
      ownerUid: params.ownerUid,
      ownerEmail: params.ownerEmail.trim().toLowerCase(),
      algorithm: encrypted.algorithm,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      scope: mergedTokens.scope,
      hasRefreshToken: Boolean(mergedTokens.refresh_token),
      // Keep explicit grants intact on token refresh/reconnect; default empty on first connect
      delegates: existingDelegates,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (!hasConnectedAt) {
      payload.connectedAt = FieldValue.serverTimestamp();
    }

    tx.set(ref, payload, { merge: true });
  });
}

export async function updateRotatedChannelTokens(
  channelId: string,
  updates: StoredOAuthTokens,
): Promise<void> {
  const db = getAdminDb();
  const ref = channelDocRef(channelId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;

    const data = snap.data() as ChannelAuthDocument | undefined;
    if (!data?.ciphertext || !data.iv || !data.authTag) return;

    const current = decryptJson<StoredOAuthTokens>({
      algorithm: 'aes-256-gcm',
      ciphertext: data.ciphertext,
      iv: data.iv,
      authTag: data.authTag,
    });

    const merged: StoredOAuthTokens = {
      access_token: updates.access_token ?? current.access_token ?? null,
      refresh_token: updates.refresh_token ?? current.refresh_token ?? null,
      scope: updates.scope ?? current.scope ?? null,
      token_type: updates.token_type ?? current.token_type ?? 'Bearer',
      expiry_date: updates.expiry_date ?? current.expiry_date ?? null,
    };

    const encrypted = encryptJson(merged);
    tx.update(ref, {
      algorithm: encrypted.algorithm,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      scope: merged.scope,
      hasRefreshToken: Boolean(merged.refresh_token),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

export async function getDecryptedChannelAuth(
  channelId: string,
): Promise<{ tokens: StoredOAuthTokens; summary: ChannelAuthSummary } | null> {
  const snap = await channelDocRef(channelId).get();
  if (!snap.exists) return null;

  const data = snap.data() as ChannelAuthDocument | undefined;
  if (!data?.ciphertext || !data.iv || !data.authTag) return null;

  const tokens = decryptJson<StoredOAuthTokens>({
    algorithm: 'aes-256-gcm',
    ciphertext: data.ciphertext,
    iv: data.iv,
    authTag: data.authTag,
  });

  return {
    tokens,
    summary: docToSummary(channelId, data),
  };
}

export async function upsertDelegatePermissions(params: {
  channelId: string;
  targetEmail: string;
  permissions: ChannelPermissions;
  actorEmail: string;
}): Promise<DelegateGrant[]> {
  const db = getAdminDb();
  const ref = channelDocRef(params.channelId);
  const normalizedTarget = params.targetEmail.trim().toLowerCase();
  const sanitized = sanitizePermissionsInput(params.permissions);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new Error('YouTube channel is not connected.');
    }
    const data = snap.data() as ChannelAuthDocument;
    const current = normalizeDelegates(data.delegates).filter(
      (entry) => entry.email.toLowerCase() !== normalizedTarget,
    );

    if (hasAnyPermission(sanitized)) {
      current.push({
        email: normalizedTarget,
        permissions: sanitized,
        updatedAt: new Date().toISOString(),
        updatedByEmail: params.actorEmail.trim().toLowerCase(),
      });
    }

    current.sort((a, b) => a.email.localeCompare(b.email));
    tx.update(ref, {
      delegates: current,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return current;
  });
}

export async function removeDelegateAccess(params: {
  channelId: string;
  targetEmail: string;
}): Promise<DelegateGrant[]> {
  const db = getAdminDb();
  const ref = channelDocRef(params.channelId);
  const normalizedTarget = params.targetEmail.trim().toLowerCase();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new Error('YouTube channel is not connected.');
    }
    const data = snap.data() as ChannelAuthDocument;
    const updated = normalizeDelegates(data.delegates).filter(
      (entry) => entry.email.toLowerCase() !== normalizedTarget,
    );
    tx.update(ref, {
      delegates: updated,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return updated;
  });
}

export async function deleteChannelAuthorization(channelId: string): Promise<void> {
  await channelDocRef(channelId).delete();
}

export async function writeAuditLog(entry: {
  channelId: string;
  actorUid: string;
  actorEmail: string;
  actorRole: ChannelRole;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  summary: string;
  status?: 'success' | 'rejected';
}): Promise<void> {
  try {
    await getAdminDb()
      .collection('youtube_audit_logs')
      .add({
        channelId: entry.channelId,
        actorUid: entry.actorUid,
        actorEmail: entry.actorEmail.trim().toLowerCase(),
        actorRole: entry.actorRole,
        action: entry.action.slice(0, 80),
        targetType: entry.targetType ? entry.targetType.slice(0, 40) : null,
        targetId: entry.targetId ? entry.targetId.slice(0, 160) : null,
        summary: entry.summary.slice(0, 500),
        status: entry.status ?? 'success',
        createdAt: FieldValue.serverTimestamp(),
      });
  } catch (err) {
    console.error('Failed to write audit log:', err instanceof Error ? err.message : err);
  }
}

export async function listAuditLogs(channelId: string, maxItems = 50): Promise<AuditLogEntry[]> {
  const safeLimit = Math.max(1, Math.min(100, maxItems));
  const col = getAdminDb().collection('youtube_audit_logs');

  const mapDoc = (docSnap: FirebaseFirestore.QueryDocumentSnapshot): AuditLogEntry => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      channelId: typeof d.channelId === 'string' ? d.channelId : channelId,
      actorUid: typeof d.actorUid === 'string' ? d.actorUid : '',
      actorEmail: typeof d.actorEmail === 'string' ? d.actorEmail : '',
      actorRole: d.actorRole === 'owner' || d.actorRole === 'delegate' ? d.actorRole : 'user',
      action: typeof d.action === 'string' ? d.action : 'unknown',
      targetType: typeof d.targetType === 'string' ? d.targetType : null,
      targetId: typeof d.targetId === 'string' ? d.targetId : null,
      summary: typeof d.summary === 'string' ? d.summary : '',
      status: d.status === 'rejected' ? 'rejected' : 'success',
      createdAt: toIsoString(d.createdAt),
    };
  };

  try {
    const snap = await col
      .where('channelId', '==', channelId)
      .orderBy('createdAt', 'desc')
      .limit(safeLimit)
      .get();
    return snap.docs.map(mapDoc);
  } catch {
    // Fallback without requiring a composite Firestore index on (channelId, createdAt)
    const snap = await col.orderBy('createdAt', 'desc').limit(100).get();
    return snap.docs
      .map(mapDoc)
      .filter((item) => item.channelId === channelId)
      .slice(0, safeLimit);
  }
}
