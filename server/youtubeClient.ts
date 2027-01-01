import { Auth, google, type youtube_v3 } from 'googleapis';
import {
  deleteChannelAuthorization,
  getDecryptedChannelAuth,
  getTargetChannelId,
  saveChannelAuthorization,
  updateRotatedChannelTokens,
  type ChannelAuthSummary,
  type ConnectedChannelMeta,
} from './channelStore.ts';
import { isEncryptionKeyConfigured } from './crypto.ts';

export const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube';
export const OAUTH_CALLBACK_PATH = '/api/auth/google/callback';

export interface OAuthConfigReadiness {
  clientId: boolean;
  clientSecret: boolean;
  redirectUrl: boolean;
  encryptionKey: boolean;
  channelId: boolean;
  allReady: boolean;
  redirectUrlValue: string | null;
}

export class ChannelMismatchError extends Error {
  statusCode: number;
  actualChannelId: string | null;
  actualChannelTitle: string | null;
  expectedChannelId: string;

  constructor(params: {
    expectedChannelId: string;
    actualChannelId: string | null;
    actualChannelTitle: string | null;
  }) {
    const desc = params.actualChannelId
      ? `Authorized channel "${params.actualChannelTitle || 'Unknown'}" (${params.actualChannelId}) does not match the required target channel (${params.expectedChannelId}). Authorization rejected and no tokens were saved.`
      : `The selected Google account does not own the required YouTube channel (${params.expectedChannelId}). Authorization rejected and no tokens were saved.`;
    super(desc);
    this.name = 'ChannelMismatchError';
    this.statusCode = 403;
    this.expectedChannelId = params.expectedChannelId;
    this.actualChannelId = params.actualChannelId;
    this.actualChannelTitle = params.actualChannelTitle;
  }
}

export function getResolvedRedirectUrl(): string | null {
  const explicit =
    process.env.GOOGLE_REDIRECT_URL?.trim() || process.env.GOOGLE_REDIRECT_URI?.trim() || '';
  if (explicit) return explicit;

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    return `${appUrl.replace(/\/+$/, '')}${OAUTH_CALLBACK_PATH}`;
  }

  return null;
}

export function getOAuthConfigReadiness(): OAuthConfigReadiness {
  const clientId = Boolean(process.env.GOOGLE_CLIENT_ID?.trim());
  const clientSecret = Boolean(process.env.GOOGLE_CLIENT_SECRET?.trim());
  const redirectUrlValue = getResolvedRedirectUrl();
  const redirectUrl = Boolean(redirectUrlValue);
  const encryptionKey = isEncryptionKeyConfigured();
  const channelId = /^UC[a-zA-Z0-9_-]{22}$/.test(getTargetChannelId());

  return {
    clientId,
    clientSecret,
    redirectUrl,
    encryptionKey,
    channelId,
    allReady: clientId && clientSecret && redirectUrl && encryptionKey && channelId,
    redirectUrlValue,
  };
}

export function createOAuthClient(): Auth.OAuth2Client {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  const redirectUrl = getResolvedRedirectUrl() || '';

  if (!clientId || !clientSecret || !redirectUrl) {
    throw new Error(
      'Google OAuth is not fully configured on the server. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URL (or APP_URL).',
    );
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUrl);
}

export function buildYouTubeAuthUrl(state: string, codeChallenge: string): string {
  const oauth2Client = createOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: false,
    scope: [YOUTUBE_SCOPE],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: Auth.CodeChallengeMethod.S256,
  });
}

function isSafeHttpsUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export async function verifyTargetChannelAndPersist(params: {
  code: string;
  codeVerifier: string;
  ownerUid: string;
  ownerEmail: string;
}): Promise<ConnectedChannelMeta> {
  const targetChannelId = getTargetChannelId();
  const oauth2Client = createOAuthClient();
  const { tokens } = await oauth2Client.getToken({
    code: params.code,
    codeVerifier: params.codeVerifier,
  });

  oauth2Client.setCredentials(tokens);

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
  const channelRes = await youtube.channels.list({
    part: ['snippet'],
    mine: true,
    maxResults: 50,
  });

  const items = channelRes.data.items || [];
  const matched = items.find((item) => item.id === targetChannelId);

  if (!matched) {
    // Revoke the freshly issued grant so unauthorized accounts leave zero active tokens
    const tokenToRevoke = tokens.refresh_token || tokens.access_token;
    if (tokenToRevoke) {
      try {
        await oauth2Client.revokeToken(tokenToRevoke);
      } catch {
        // Best-effort revocation
      }
    }
    const first = items[0];
    throw new ChannelMismatchError({
      expectedChannelId: targetChannelId,
      actualChannelId: first?.id ?? null,
      actualChannelTitle: first?.snippet?.title ?? null,
    });
  }

  const meta: ConnectedChannelMeta = {
    channelId: targetChannelId,
    channelTitle: matched.snippet?.title ?? null,
    channelHandle: matched.snippet?.customUrl ?? null,
    channelThumbnailUrl: isSafeHttpsUrl(
      matched.snippet?.thumbnails?.medium?.url ||
        matched.snippet?.thumbnails?.default?.url ||
        matched.snippet?.thumbnails?.high?.url,
    ),
    scope: tokens.scope ?? YOUTUBE_SCOPE,
  };

  await saveChannelAuthorization({
    channelId: targetChannelId,
    tokens: {
      access_token: tokens.access_token ?? null,
      refresh_token: tokens.refresh_token ?? null,
      scope: tokens.scope ?? YOUTUBE_SCOPE,
      token_type: tokens.token_type ?? 'Bearer',
      expiry_date: tokens.expiry_date ?? null,
    },
    meta,
    ownerUid: params.ownerUid,
    ownerEmail: params.ownerEmail,
  });

  return meta;
}

export async function getAuthorizedChannelYouTubeClient(channelId: string): Promise<{
  youtube: youtube_v3.Youtube;
  oauth2Client: Auth.OAuth2Client;
  summary: ChannelAuthSummary;
}> {
  const stored = await getDecryptedChannelAuth(channelId);
  if (!stored) {
    const err = new Error(
      'The target YouTube channel is not connected yet. The channel owner must authorize access first.',
    );
    (err as Error & { statusCode?: number }).statusCode = 409;
    throw err;
  }

  const oauth2Client = createOAuthClient();
  oauth2Client.setCredentials({
    access_token: stored.tokens.access_token ?? undefined,
    refresh_token: stored.tokens.refresh_token ?? undefined,
    scope: stored.tokens.scope ?? undefined,
    token_type: stored.tokens.token_type ?? undefined,
    expiry_date: stored.tokens.expiry_date ?? undefined,
  });

  oauth2Client.on('tokens', (rotated) => {
    void updateRotatedChannelTokens(channelId, {
      access_token: rotated.access_token ?? null,
      refresh_token: rotated.refresh_token ?? null,
      scope: rotated.scope ?? null,
      token_type: rotated.token_type ?? null,
      expiry_date: rotated.expiry_date ?? null,
    }).catch((err) => {
      console.error(
        'Failed to persist automatically renewed YouTube OAuth token:',
        err instanceof Error ? err.message : err,
      );
    });
  });

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
  return { youtube, oauth2Client, summary: stored.summary };
}

export async function revokeAndDisconnectChannel(
  channelId: string,
): Promise<{ revoked: boolean; warning: string | null }> {
  let revoked = false;
  let warning: string | null = null;

  const stored = await getDecryptedChannelAuth(channelId);
  if (stored) {
    const tokenToRevoke = stored.tokens.refresh_token || stored.tokens.access_token;
    if (tokenToRevoke) {
      try {
        const oauth2Client = createOAuthClient();
        await oauth2Client.revokeToken(tokenToRevoke);
        revoked = true;
      } catch (err) {
        warning =
          err instanceof Error
            ? `Stored credentials deleted, though Google token revocation returned: ${err.message}`
            : 'Stored credentials deleted, though remote revocation did not complete.';
      }
    }
  }

  await deleteChannelAuthorization(channelId);
  return { revoked, warning };
}
