import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { decryptJson, encryptJson, type EncryptedPayload } from './crypto.ts';
import { getAdminDb } from './firebaseAdmin.ts';

export const OAUTH_NONCE_COOKIE = 'yt_oauth_nonce';
const STATE_COLLECTION = 'youtube_oauth_states';
const STATE_TTL_MS = 10 * 60 * 1000;

export interface PendingOAuthState {
  uid: string;
  email: string;
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

interface StoredOAuthStateDoc {
  uid?: string;
  email?: string;
  nonceHash?: string;
  verifier?: EncryptedPayload;
  expiresAt?: number;
}

function sha256Base64Url(value: string): string {
  return crypto.createHash('sha256').update(value).digest('base64url');
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function stateDocRef(state: string) {
  // Store only the SHA-256 digest as the Firestore document ID so raw state values are never stored
  return getAdminDb().collection(STATE_COLLECTION).doc(sha256Hex(state));
}

export async function createOAuthState(params: {
  uid: string;
  email: string;
}): Promise<{
  state: string;
  nonceCookieValue: string;
  codeChallenge: string;
}> {
  const state = crypto.randomBytes(32).toString('base64url');
  const nonceCookieValue = crypto.randomBytes(32).toString('base64url');
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = sha256Base64Url(codeVerifier);
  const encryptedVerifier = encryptJson({ codeVerifier });

  await stateDocRef(state).set({
    uid: params.uid,
    email: params.email.trim().toLowerCase(),
    nonceHash: sha256Hex(nonceCookieValue),
    verifier: encryptedVerifier,
    expiresAt: Date.now() + STATE_TTL_MS,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { state, nonceCookieValue, codeChallenge };
}

export async function consumeOAuthState(
  state: string | undefined,
  nonceCookieValue: string | undefined,
): Promise<PendingOAuthState | null> {
  if (
    !state ||
    typeof state !== 'string' ||
    !nonceCookieValue ||
    typeof nonceCookieValue !== 'string'
  ) {
    return null;
  }

  const db = getAdminDb();
  const ref = stateDocRef(state);

  // Atomically read and delete so state tokens are strictly single-use across all Cloud Run instances
  const entry = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const data = snap.data() as StoredOAuthStateDoc | undefined;
    tx.delete(ref);
    return data ?? null;
  });

  if (
    !entry ||
    typeof entry.uid !== 'string' ||
    typeof entry.email !== 'string' ||
    typeof entry.nonceHash !== 'string' ||
    !entry.verifier ||
    typeof entry.expiresAt !== 'number' ||
    entry.expiresAt <= Date.now()
  ) {
    return null;
  }

  const expected = Buffer.from(entry.nonceHash, 'hex');
  const actual = Buffer.from(sha256Hex(nonceCookieValue), 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }

  try {
    const decrypted = decryptJson<{ codeVerifier?: string }>(entry.verifier);
    if (!decrypted.codeVerifier || typeof decrypted.codeVerifier !== 'string') {
      return null;
    }
    return {
      uid: entry.uid,
      email: entry.email,
      nonceHash: entry.nonceHash,
      codeVerifier: decrypted.codeVerifier,
      expiresAt: entry.expiresAt,
    };
  } catch {
    return null;
  }
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderOAuthCallbackHtml(
  result:
    | { ok: true; channelId: string; channelTitle?: string | null }
    | { ok: false; error: string },
): string {
  const safeMessage = result.ok
    ? {
        type: 'OAUTH_AUTH_SUCCESS',
        channelId: result.channelId,
        channelTitle: result.channelTitle ?? null,
      }
    : {
        type: 'OAUTH_AUTH_ERROR',
        error: result.error,
      };

  const payloadJson = JSON.stringify(safeMessage).replace(/</g, '\\u003c');
  const heading = result.ok ? 'YouTube Channel Authorized' : 'Authorization Rejected';
  const body = result.ok
    ? `Successfully verified and connected ${result.channelTitle ? `"${result.channelTitle}"` : result.channelId}. You can close this window.`
    : result.error;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(heading)}</title>
  </head>
  <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#161212;color:#eae0df;font-family:system-ui,-apple-system,sans-serif;padding:24px;box-sizing:border-box;">
    <div style="max-width:440px;width:100%;background:#231f1e;border:1px solid #56423d;border-radius:16px;padding:24px;text-align:center;">
      <h1 style="margin:0 0 8px;font-size:20px;color:${result.ok ? '#AAD0B1' : '#FFB4A1'};">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#dbc1ba;">${escapeHtml(body)}</p>
      <button type="button" onclick="window.close()" style="background:#de7255;color:#511303;border:none;border-radius:9999px;padding:10px 20px;font-size:13px;font-weight:600;cursor:pointer;">Close Window</button>
    </div>
    <script>
      (function () {
        var payload = ${payloadJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(payload, window.location.origin);
          }
        } catch (err) {
          // Ignore postMessage failure when opened directly without an opener
        }
        if (payload.type === 'OAUTH_AUTH_SUCCESS') {
          setTimeout(function () { window.close(); }, 600);
        }
      })();
    </script>
  </body>
</html>`;
}
