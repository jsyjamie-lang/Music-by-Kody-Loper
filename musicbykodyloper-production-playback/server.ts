import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatAdminFirestoreError,
  getChannelAuthSummary,
  getTargetChannelId,
  listAuditLogs,
  PERMISSION_KEYS,
  removeDelegateAccess,
  resolveEffectiveAccess,
  sanitizePermissionsInput,
  upsertDelegatePermissions,
  writeAuditLog,
  type ChannelAuthSummary,
  type ChannelPermissions,
  type ChannelRole,
  type PermissionKey,
} from './server/channelStore.ts';
import {
  getAdminAuth,
  getAllowedUserEmails,
  getFirebaseProjectId,
  getFirestoreDatabaseId,
  isAuthorizedUserEmail,
  upsertVerifiedUserProfile,
} from './server/firebaseAdmin.ts';
import {
  consumeOAuthState,
  createOAuthState,
  OAUTH_NONCE_COOKIE,
  renderOAuthCallbackHtml,
} from './server/oauthState.ts';
import {
  buildYouTubeAuthUrl,
  ChannelMismatchError,
  getAuthorizedChannelYouTubeClient,
  getOAuthConfigReadiness,
  OAUTH_CALLBACK_PATH,
  revokeAndDisconnectChannel,
  verifyTargetChannelAndPersist,
  YOUTUBE_SCOPE,
} from './server/youtubeClient.ts';

const PORT = Number(process.env.PORT || 3000);
const CHANNEL_HANDLE = (process.env.YOUTUBE_CHANNEL_HANDLE || '@musicbykodyloper').replace(
  /^@?/,
  '@',
);
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY?.trim() || '';

const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;
const ITEM_ID_RE = /^[a-zA-Z0-9_.-]{2,120}$/;
const PAGE_TOKEN_RE = /^[a-zA-Z0-9_-]{1,200}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_PRIVACY = new Set(['public', 'unlisted', 'private']);

const CACHE_TTL_MS = 2 * 60 * 1000;
const MIN_MANUAL_REFRESH_MS = 15 * 1000;
const FETCH_TIMEOUT_MS = 8000;

interface AuthUser {
  uid: string;
  email: string;
  displayName?: string | null;
}

interface AccessContext {
  channelId: string;
  summary: ChannelAuthSummary;
  role: ChannelRole;
  permissions: ChannelPermissions;
  isOwner: boolean;
}

type AuthedRequest = Request & {
  authUser?: AuthUser;
  channelAccess?: AccessContext;
};

type InferredGenre = 'Country' | 'Dark Pop' | 'Alt-Rap' | 'Instrumental';

interface SyncedYouTubeTrack {
  videoId: string;
  title: string;
  rawTitle: string;
  subtitle: string;
  genre: InferredGenre;
  album: string;
  year: string;
  publishedAt: string;
  youtubeUrl: string;
  thumbnailUrl: string;
  notes: string;
  isShort: boolean;
}

interface SyncResponsePayload {
  channelId: string;
  channelHandle: string;
  channelUrl: string;
  source: 'youtube-api' | 'youtube-rss';
  syncedAt: string;
  tracks: SyncedYouTubeTrack[];
}

let cachedChannelId: string | null = getTargetChannelId();
let cachedPayload: SyncResponsePayload | null = null;
let lastFetchMs = 0;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
}

function isSafeHttpsYouTubeUrl(urlString: string, allowedHosts: string[]): boolean {
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' && allowedHosts.includes(parsed.hostname);
  } catch {
    return false;
  }
}

function isSafeHttpsThumbnail(urlString: string | null | undefined): string | null {
  if (!urlString) return null;
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function extractVideoId(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (VIDEO_ID_RE.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return VIDEO_ID_RE.test(id) ? id : null;
    }
    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') {
      const vParam = parsed.searchParams.get('v');
      if (vParam && VIDEO_ID_RE.test(vParam)) return vParam;
      const pathMatch = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (pathMatch && VIDEO_ID_RE.test(pathMatch[1])) return pathMatch[1];
    }
  } catch {
    return null;
  }

  return null;
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’"“”]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanSongTitle(rawTitle: string): {
  title: string;
  subtitle: string;
  albumHint: string | null;
  isShort: boolean;
} {
  const isShort = /#shorts\b/i.test(rawTitle);
  const withoutHashtags = rawTitle.replace(/#[a-zA-Z0-9_]+/g, '').trim();

  let albumHint: string | null = null;
  let subtitle = isShort ? 'YouTube Short' : 'Original Release';

  const pipeParts = withoutHashtags
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);
  let mainPart = pipeParts[0] || withoutHashtags;
  const tagPart = pipeParts.slice(1).join(' · ').trim();

  if (tagPart) {
    subtitle = tagPart;
    if (/carnival of the damned/i.test(tagPart)) {
      albumHint = 'Carnival of the Damned';
    }
  }

  mainPart = mainPart
    .replace(/\s*\((?:official\s+)?(?:lyric|music|instrumental)?\s*video\)\s*$/i, '')
    .replace(/\s*\(official\s+(?:instrumental\s+)?visualizer\)\s*$/i, '')
    .replace(/\s*[–—-]\s*(?:original\s+composition\s+by\s+|by\s+)?kody\s+loper\.?\s*$/i, '')
    .replace(/\s*[–—-]\s*master\s+lexicon\.?\s*$/i, '')
    .trim();

  mainPart = mainPart.replace(/^["“](.+)["”]$/, '$1').trim();

  if (!albumHint && /carnival of the damned/i.test(mainPart)) {
    albumHint = 'Carnival of the Damned';
  }

  if (/master lexicon/i.test(withoutHashtags) && !/master lexicon/i.test(subtitle)) {
    subtitle = `${subtitle} · Master Lexicon`;
  }

  return {
    title: mainPart || rawTitle.trim(),
    subtitle,
    albumHint,
    isShort,
  };
}

function inferGenre(rawTitle: string, description: string): InferredGenre {
  const combined = `${rawTitle} ${description}`.toLowerCase();
  if (/(instrumental|visualizer|piano|orchestral|waltz)/.test(combined)) {
    return 'Instrumental';
  }
  if (/(alternative rap|alt-rap|\brap\b|hip hop|hip-hop|master lexicon)/.test(combined)) {
    return 'Alt-Rap';
  }
  if (
    /(dark pop|dark theatrical|synth|gothic|shadow|costume|carnival|rust-blood|crown of thorns|dead space)/.test(
      combined,
    )
  ) {
    return 'Dark Pop';
  }
  return 'Country';
}

function extractNotes(description: string, fallbackTitle: string): string {
  const cleaned = description
    .replace(/#[a-zA-Z0-9_]+/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[🎵🎤💬❤️🔔🔁🌅✨🔥]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return `Uploaded to ${CHANNEL_HANDLE} on YouTube.`;
  }

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length > 18 &&
        !/subscribe|like if this|share this|tell me in the comments|join the conversation/i.test(s),
    );

  const snippet = sentences.slice(0, 2).join(' ') || cleaned.slice(0, 180);
  if (snippet.length > 220) {
    return `${snippet.slice(0, 217).trim()}...`;
  }
  return snippet || `Uploaded "${fallbackTitle}" on YouTube.`;
}

function deduplicateShorts(entries: SyncedYouTubeTrack[]): SyncedYouTubeTrack[] {
  const fullLengthKeys = new Set(entries.filter((e) => !e.isShort).map((e) => normalizeTitleKey(e.title)));
  return entries.filter((entry) => {
    if (!entry.isShort) return true;
    return !fullLengthKeys.has(normalizeTitleKey(entry.title));
  });
}

async function resolveChannelId(): Promise<string> {
  if (cachedChannelId && CHANNEL_ID_RE.test(cachedChannelId)) {
    return cachedChannelId;
  }

  const handleSlug = CHANNEL_HANDLE.replace(/^@/, '');
  if (!/^[a-zA-Z0-9._-]+$/.test(handleSlug)) {
    return getTargetChannelId();
  }

  const url = `https://www.youtube.com/@${handleSlug}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MusicSiteSync/1.0)' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`Failed to resolve channel handle (${res.status})`);
  }

  const html = await res.text();
  const match = html.match(/"(?:externalId|channelId)":"(UC[a-zA-Z0-9_-]{22})"/);
  if (!match || !CHANNEL_ID_RE.test(match[1])) {
    throw new Error('Could not find YouTube channel ID');
  }

  cachedChannelId = match[1];
  return cachedChannelId;
}

function parseAtomFeed(xml: string): SyncedYouTubeTrack[] {
  const entries: SyncedYouTubeTrack[] = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const videoIdRaw = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim() || '';
    if (!VIDEO_ID_RE.test(videoIdRaw)) continue;

    const rawTitle = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() || '');
    if (!rawTitle) continue;

    const publishedAt = block.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() || '';
    const rawDesc = decodeXmlEntities(
      block.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1]?.trim() || '',
    );
    const thumbRaw = block.match(/<media:thumbnail[^>]*url="([^"]+)"/)?.[1]?.trim() || '';
    const safeThumb = isSafeHttpsYouTubeUrl(thumbRaw, [
      'i.ytimg.com',
      'i1.ytimg.com',
      'i2.ytimg.com',
      'i3.ytimg.com',
      'i4.ytimg.com',
      'img.youtube.com',
    ])
      ? thumbRaw
      : `https://i.ytimg.com/vi/${videoIdRaw}/hqdefault.jpg`;

    const { title, subtitle, albumHint, isShort } = cleanSongTitle(rawTitle);
    const genre = inferGenre(rawTitle, rawDesc);
    const yearMatch = publishedAt.match(/^(\d{4})/);
    const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
    const watchUrl = isShort
      ? `https://www.youtube.com/shorts/${videoIdRaw}`
      : `https://www.youtube.com/watch?v=${videoIdRaw}`;

    entries.push({
      videoId: videoIdRaw,
      title,
      rawTitle,
      subtitle,
      genre,
      album: albumHint || 'YouTube Singles',
      year,
      publishedAt,
      youtubeUrl: watchUrl,
      thumbnailUrl: safeThumb,
      notes: extractNotes(rawDesc, title),
      isShort,
    });
  }

  return deduplicateShorts(entries);
}

async function fetchViaDataApi(channelId: string): Promise<SyncedYouTubeTrack[]> {
  const uploadsPlaylistId = `UU${channelId.slice(2)}`;
  const apiUrl = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
  apiUrl.searchParams.set('part', 'snippet');
  apiUrl.searchParams.set('maxResults', '50');
  apiUrl.searchParams.set('playlistId', uploadsPlaylistId);
  apiUrl.searchParams.set('key', YOUTUBE_API_KEY);

  const res = await fetch(apiUrl.toString(), {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`YouTube API returned ${res.status}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      snippet?: {
        title?: string;
        description?: string;
        publishedAt?: string;
        resourceId?: { videoId?: string };
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
    }>;
  };

  const entries: SyncedYouTubeTrack[] = [];
  for (const item of data.items || []) {
    const snippet = item.snippet;
    const videoIdRaw = snippet?.resourceId?.videoId?.trim() || '';
    const rawTitle = snippet?.title?.trim() || '';
    if (
      !VIDEO_ID_RE.test(videoIdRaw) ||
      !rawTitle ||
      rawTitle === 'Deleted video' ||
      rawTitle === 'Private video'
    ) {
      continue;
    }

    const rawDesc = snippet?.description?.trim() || '';
    const publishedAt = snippet?.publishedAt?.trim() || '';
    const candidateThumb =
      snippet?.thumbnails?.high?.url ||
      snippet?.thumbnails?.medium?.url ||
      snippet?.thumbnails?.default?.url ||
      '';
    const safeThumb = isSafeHttpsYouTubeUrl(candidateThumb, [
      'i.ytimg.com',
      'i1.ytimg.com',
      'i2.ytimg.com',
      'i3.ytimg.com',
      'i4.ytimg.com',
      'img.youtube.com',
    ])
      ? candidateThumb
      : `https://i.ytimg.com/vi/${videoIdRaw}/hqdefault.jpg`;

    const { title, subtitle, albumHint, isShort } = cleanSongTitle(rawTitle);
    const genre = inferGenre(rawTitle, rawDesc);
    const yearMatch = publishedAt.match(/^(\d{4})/);
    const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());

    entries.push({
      videoId: videoIdRaw,
      title,
      rawTitle,
      subtitle,
      genre,
      album: albumHint || 'YouTube Singles',
      year,
      publishedAt,
      youtubeUrl: isShort
        ? `https://www.youtube.com/shorts/${videoIdRaw}`
        : `https://www.youtube.com/watch?v=${videoIdRaw}`,
      thumbnailUrl: safeThumb,
      notes: extractNotes(rawDesc, title),
      isShort,
    });
  }

  return deduplicateShorts(entries);
}

async function fetchViaRss(channelId: string): Promise<SyncedYouTubeTrack[]> {
  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const res = await fetch(feedUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MusicSiteSync/1.0)' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`YouTube RSS feed returned ${res.status}`);
  }

  const xml = await res.text();
  return parseAtomFeed(xml);
}

async function getSyncedTracks(forceRefresh: boolean): Promise<SyncResponsePayload> {
  const now = Date.now();
  const cacheAge = now - lastFetchMs;

  if (cachedPayload) {
    if (!forceRefresh && cacheAge < CACHE_TTL_MS) {
      return cachedPayload;
    }
    if (forceRefresh && cacheAge < MIN_MANUAL_REFRESH_MS) {
      return cachedPayload;
    }
  }

  const channelId = await resolveChannelId();
  let tracks: SyncedYouTubeTrack[] = [];
  let source: 'youtube-api' | 'youtube-rss' = 'youtube-rss';

  if (YOUTUBE_API_KEY) {
    try {
      tracks = await fetchViaDataApi(channelId);
      source = 'youtube-api';
    } catch {
      tracks = await fetchViaRss(channelId);
      source = 'youtube-rss';
    }
  } else {
    tracks = await fetchViaRss(channelId);
    source = 'youtube-rss';
  }

  const payload: SyncResponsePayload = {
    channelId,
    channelHandle: CHANNEL_HANDLE,
    channelUrl: `https://www.youtube.com/${CHANNEL_HANDLE}`,
    source,
    syncedAt: new Date().toISOString(),
    tracks,
  };

  cachedPayload = payload;
  lastFetchMs = now;
  return payload;
}

function parsePageTokenParam(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const trimmed = raw.trim();
  return PAGE_TOKEN_RE.test(trimmed) ? trimmed : undefined;
}

function sendApiError(res: Response, err: unknown, fallbackMessage: string): void {
  const record = err as {
    statusCode?: number;
    code?: number | string;
    message?: string;
    response?: { status?: number; data?: { error?: { message?: string } | string } };
  };

  const message =
    (typeof record?.response?.data?.error === 'object' && record.response.data.error?.message) ||
    (typeof record?.response?.data?.error === 'string' && record.response.data.error) ||
    record?.message ||
    fallbackMessage;

  if (/invalid_grant/i.test(message)) {
    res.status(401).json({
      error:
        'The YouTube channel authorization expired or was revoked. The channel owner must reconnect the channel.',
    });
    return;
  }

  if (
    record?.code === 7 ||
    record?.code === 'PERMISSION_DENIED' ||
    /PERMISSION_DENIED|Could not load the default credentials/i.test(message)
  ) {
    res.status(503).json({ error: formatAdminFirestoreError(err) });
    return;
  }

  const rawStatus = record?.statusCode ?? record?.response?.status ?? Number(record?.code);
  const status =
    Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;

  res.status(status).json({ error: message });
}

const PERMISSION_LABELS: Record<PermissionKey, string> = {
  view_channel: 'View channel details',
  view_playlists: 'View playlists and items',
  manage_playlists: 'Create, edit, delete playlists and items',
  view_subscriptions: 'View subscriptions',
  manage_subscriptions: 'Subscribe and unsubscribe channels',
  view_liked: 'View liked videos',
  view_audit_logs: 'View audit log',
};

async function requireAuthorizedWebsiteUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Sign in with Google to continue.' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Missing Firebase ID token.' });
    return;
  }

  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    const email = decoded.email?.trim().toLowerCase() || '';
    const allowed = await isAuthorizedUserEmail(email, decoded.email_verified);

    if (!allowed) {
      res.status(403).json({
        error: `Access denied for "${email || 'this account'}". Only verified emails in ALLOWED_USER_EMAILS can access this private dashboard.`,
      });
      return;
    }

    const displayName = typeof decoded.name === 'string' ? decoded.name : null;
    req.authUser = { uid: decoded.uid, email, displayName };
    next();
  } catch {
    res.status(401).json({
      error: 'Invalid or expired website sign-in session. Please sign in again.',
    });
  }
}

function requireChannelPermission(permission: PermissionKey) {
  return async (req: AuthedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authUser = req.authUser!;
    const channelId = getTargetChannelId();
    const { summary, storageError } = await getChannelAuthSummary(channelId);

    if (storageError) {
      res.status(503).json({ error: storageError });
      return;
    }

    if (!summary.connected) {
      res.status(409).json({
        error: `Kody's YouTube channel (${CHANNEL_HANDLE}) is not authorized yet. Waiting for the channel owner to connect.`,
      });
      return;
    }

    const access = resolveEffectiveAccess(summary, authUser.uid, authUser.email);
    if (!access.permissions[permission]) {
      res.status(403).json({
        error: `Permission denied: "${PERMISSION_LABELS[permission]}" has not been granted by the channel owner (${summary.ownerEmail || 'Kody'}).`,
      });
      return;
    }

    req.channelAccess = {
      channelId,
      summary,
      role: access.role,
      permissions: access.permissions,
      isOwner: access.isOwner,
    };
    next();
  };
}

async function requireChannelOwner(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authUser = req.authUser!;
  const channelId = getTargetChannelId();
  const { summary, storageError } = await getChannelAuthSummary(channelId);

  if (storageError) {
    res.status(503).json({ error: storageError });
    return;
  }

  if (!summary.connected) {
    res.status(409).json({
      error: 'The target YouTube channel is not connected yet.',
    });
    return;
  }

  const access = resolveEffectiveAccess(summary, authUser.uid, authUser.email);
  if (!access.isOwner) {
    res.status(403).json({
      error: `Only the verified YouTube channel owner (${summary.ownerEmail}) can perform this action.`,
    });
    return;
  }

  req.channelAccess = {
    channelId,
    summary,
    role: access.role,
    permissions: access.permissions,
    isOwner: true,
  };
  next();
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // =========================================================================
  // Public artist website YouTube catalog sync (unchanged behavior)
  // =========================================================================
  app.get('/api/youtube/tracks', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    try {
      const data = await getSyncedTracks(forceRefresh);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      if (cachedPayload) {
        res.setHeader('Cache-Control', 'no-store');
        res.json(cachedPayload);
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to sync YouTube channel';
      res.status(502).json({ error: message, tracks: [] });
    }
  });

  // =========================================================================
  // Single-channel OAuth 2.0 Authorization Code Flow (PKCE + strict channel check)
  // =========================================================================
  app.get(
    '/api/auth/google',
    requireAuthorizedWebsiteUser,
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const readiness = getOAuthConfigReadiness();

      if (!readiness.allReady) {
        const missing: string[] = [];
        if (!readiness.clientId) missing.push('GOOGLE_CLIENT_ID');
        if (!readiness.clientSecret) missing.push('GOOGLE_CLIENT_SECRET');
        if (!readiness.redirectUrl) missing.push('GOOGLE_REDIRECT_URL');
        if (!readiness.encryptionKey) missing.push('TOKEN_ENCRYPTION_KEY');
        if (!readiness.channelId) missing.push('YOUTUBE_CHANNEL_ID');
        res.status(503).json({
          error: `Server OAuth configuration incomplete. Missing or invalid: ${missing.join(', ')}.`,
        });
        return;
      }

      const targetChannelId = getTargetChannelId();
      const { summary, storageError } = await getChannelAuthSummary(targetChannelId);
      if (storageError) {
        res.status(503).json({ error: storageError });
        return;
      }

      // If already connected, only the verified channel owner may re-authorize
      if (summary.connected) {
        const access = resolveEffectiveAccess(summary, authUser.uid, authUser.email);
        if (!access.isOwner) {
          res.status(403).json({
            error: `This channel is already authorized by ${summary.ownerEmail}. Only the channel owner can reconnect it.`,
          });
          return;
        }
      }

      try {
        const { state, nonceCookieValue, codeChallenge } = await createOAuthState({
          uid: authUser.uid,
          email: authUser.email,
        });

        const authUrl = buildYouTubeAuthUrl(state, codeChallenge);

        res.cookie(OAUTH_NONCE_COOKIE, nonceCookieValue, {
          httpOnly: true,
          secure: true,
          sameSite: 'none',
          path: OAUTH_CALLBACK_PATH,
          maxAge: 10 * 60 * 1000,
        });

        res.setHeader('Cache-Control', 'no-store');
        res.json({
          url: authUrl,
          targetChannelId,
          scope: YOUTUBE_SCOPE,
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to initialize Google OAuth flow.');
      }
    },
  );

  const handleOAuthCallback = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.clearCookie(OAUTH_NONCE_COOKIE, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: OAUTH_CALLBACK_PATH,
    });

    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    if (oauthError) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            error:
              oauthError === 'access_denied'
                ? 'Google authorization was cancelled before granting YouTube channel access.'
                : `Google returned an authorization error: ${oauthError}`,
          }),
        );
      return;
    }

    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const nonceCookie =
      typeof req.cookies?.[OAUTH_NONCE_COOKIE] === 'string'
        ? (req.cookies[OAUTH_NONCE_COOKIE] as string)
        : undefined;

    let pending: Awaited<ReturnType<typeof consumeOAuthState>> = null;
    try {
      pending = await consumeOAuthState(state, nonceCookie);
    } catch (err) {
      const friendly = formatAdminFirestoreError(err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            error: `Unable to validate OAuth session state against Firestore: ${friendly}`,
          }),
        );
      return;
    }
    if (!pending) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            error:
              'Invalid or expired OAuth session state. Close this window and try connecting again.',
          }),
        );
      return;
    }

    if (!code) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            error: 'Authorization code was missing from the Google callback.',
          }),
        );
      return;
    }

    const targetChannelId = getTargetChannelId();

    try {
      const meta = await verifyTargetChannelAndPersist({
        code,
        codeVerifier: pending.codeVerifier,
        ownerUid: pending.uid,
        ownerEmail: pending.email,
      });

      await writeAuditLog({
        channelId: targetChannelId,
        actorUid: pending.uid,
        actorEmail: pending.email,
        actorRole: 'owner',
        action: 'channel_connected',
        targetType: 'channel',
        targetId: targetChannelId,
        summary: `Verified and authorized YouTube channel "${meta.channelTitle || targetChannelId}".`,
        status: 'success',
      });

      res
        .status(200)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: true,
            channelId: meta.channelId,
            channelTitle: meta.channelTitle,
          }),
        );
    } catch (err) {
      if (err instanceof ChannelMismatchError) {
        await writeAuditLog({
          channelId: targetChannelId,
          actorUid: pending.uid,
          actorEmail: pending.email,
          actorRole: 'user',
          action: 'channel_connection_rejected',
          targetType: 'channel',
          targetId: err.actualChannelId,
          summary: err.message,
          status: 'rejected',
        });

        res
          .status(403)
          .type('html')
          .send(renderOAuthCallbackHtml({ ok: false, error: err.message }));
        return;
      }

      const friendly = formatAdminFirestoreError(err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            error: `Failed to store encrypted OAuth credentials: ${friendly}`,
          }),
        );
    }
  };

  app.get(OAUTH_CALLBACK_PATH, handleOAuthCallback);
  app.get(`${OAUTH_CALLBACK_PATH}/`, handleOAuthCallback);

  // =========================================================================
  // Dashboard status, role, configuration readiness & owner access management
  // =========================================================================
  app.get(
    '/api/youtube/status',
    requireAuthorizedWebsiteUser,
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const targetChannelId = getTargetChannelId();
      const readiness = getOAuthConfigReadiness();
      const { summary, storageError } = await getChannelAuthSummary(targetChannelId);
      if (!storageError) {
        void upsertVerifiedUserProfile({
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
        }).catch(() => {
          // Non-fatal profile sync error
        });
      }
      const access = resolveEffectiveAccess(summary, authUser.uid, authUser.email);
      const allowedUsers = access.isOwner ? getAllowedUserEmails() : [];

      res.json({
        user: {
          uid: authUser.uid,
          email: authUser.email,
          role: access.role,
          isOwner: access.isOwner,
          permissions: access.permissions,
        },
        targetChannel: {
          channelId: targetChannelId,
          channelHandle: CHANNEL_HANDLE,
        },
        connection: {
          connected: summary.connected,
          channelId: summary.channelId,
          channelTitle: summary.channelTitle,
          channelHandle: summary.channelHandle,
          channelThumbnailUrl: summary.channelThumbnailUrl,
          ownerEmail: summary.ownerEmail,
          hasRefreshToken: summary.hasRefreshToken,
          connectedAt: summary.connectedAt,
          updatedAt: summary.updatedAt,
        },
        configured: {
          clientId: readiness.clientId,
          clientSecret: readiness.clientSecret,
          redirectUrl: readiness.redirectUrl,
          encryptionKey: readiness.encryptionKey,
          channelId: readiness.channelId,
          allReady: readiness.allReady,
        },
        callbackPath: OAUTH_CALLBACK_PATH,
        redirectUrl: readiness.redirectUrlValue,
        scope: YOUTUBE_SCOPE,
        firebaseProjectId: getFirebaseProjectId(),
        firestoreDatabaseId: getFirestoreDatabaseId(),
        storageError,
        permissionKeys: PERMISSION_KEYS,
        // Owner-only visibility of delegated access grants and allowlisted emails
        delegates: access.isOwner ? summary.delegates : [],
        allowedUsers: access.isOwner
          ? allowedUsers.filter((email) => email.toLowerCase() !== authUser.email.toLowerCase())
          : [],
      });
    },
  );

  app.put(
    '/api/youtube/permissions',
    requireAuthorizedWebsiteUser,
    requireChannelOwner,
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;
      const targetEmail =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

      if (!EMAIL_RE.test(targetEmail) || targetEmail.length > 254) {
        res.status(400).json({ error: 'Provide a valid email address.' });
        return;
      }

      if (targetEmail === authUser.email.toLowerCase()) {
        res.status(400).json({ error: 'Channel owner permissions cannot be modified here.' });
        return;
      }

      const allowlist = getAllowedUserEmails();
      if (!allowlist.includes(targetEmail)) {
        res.status(400).json({
          error: `"${targetEmail}" must be listed in ALLOWED_USER_EMAILS before granting channel permissions.`,
        });
        return;
      }

      const permissions = sanitizePermissionsInput(req.body?.permissions);
      const grantedLabels = PERMISSION_KEYS.filter((k) => permissions[k]).join(', ') || 'none';

      try {
        const delegates = await upsertDelegatePermissions({
          channelId: access.channelId,
          targetEmail,
          permissions,
          actorEmail: authUser.email,
        });

        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: 'owner',
          action: grantedLabels === 'none' ? 'permissions_revoked' : 'permissions_updated',
          targetType: 'delegate',
          targetId: targetEmail,
          summary:
            grantedLabels === 'none'
              ? `Revoked all permissions for ${targetEmail}.`
              : `Updated permissions for ${targetEmail}: ${grantedLabels}.`,
        });

        res.json({ delegates });
      } catch (err) {
        sendApiError(res, err, 'Failed to update delegated permissions.');
      }
    },
  );

  app.delete(
    '/api/youtube/permissions/:email',
    requireAuthorizedWebsiteUser,
    requireChannelOwner,
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;
      const targetEmail = decodeURIComponent(req.params.email || '').trim().toLowerCase();

      if (!EMAIL_RE.test(targetEmail) || targetEmail.length > 254) {
        res.status(400).json({ error: 'Invalid delegate email.' });
        return;
      }

      try {
        const delegates = await removeDelegateAccess({
          channelId: access.channelId,
          targetEmail,
        });

        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: 'owner',
          action: 'permissions_revoked',
          targetType: 'delegate',
          targetId: targetEmail,
          summary: `Revoked all delegated YouTube access for ${targetEmail}.`,
        });

        res.json({ delegates, revoked: targetEmail });
      } catch (err) {
        sendApiError(res, err, 'Failed to revoke delegated access.');
      }
    },
  );

  app.get(
    '/api/youtube/audit-logs',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('view_audit_logs'),
    async (req: AuthedRequest, res: Response) => {
      const access = req.channelAccess!;
      const limitParam = Number(req.query.limit || 50);
      const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, limitParam)) : 50;

      try {
        const logs = await listAuditLogs(access.channelId, limit);
        res.json({ logs });
      } catch (err) {
        sendApiError(res, err, 'Failed to load audit log.');
      }
    },
  );

  app.post(
    '/api/youtube/disconnect',
    requireAuthorizedWebsiteUser,
    requireChannelOwner,
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;

      try {
        const result = await revokeAndDisconnectChannel(access.channelId);

        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: 'owner',
          action: 'channel_disconnected',
          targetType: 'channel',
          targetId: access.channelId,
          summary: result.revoked
            ? 'Revoked YouTube OAuth token with Google and removed stored authorization.'
            : 'Removed stored YouTube OAuth authorization.',
        });

        res.json({
          disconnected: true,
          revoked: result.revoked,
          warning: result.warning,
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to disconnect YouTube channel.');
      }
    },
  );

  // =========================================================================
  // Single-channel YouTube Data API v3 read/write endpoints (permission-gated + audited)
  // =========================================================================
  app.get(
    '/api/youtube/channel',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('view_channel'),
    async (req: AuthedRequest, res: Response) => {
      const access = req.channelAccess!;
      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const response = await youtube.channels.list({
          part: ['snippet', 'statistics', 'contentDetails'],
          id: [access.channelId],
        });

        const channel = response.data.items?.[0];
        if (!channel) {
          res.json({ channel: null });
          return;
        }

        res.json({
          channel: {
            id: channel.id ?? access.channelId,
            title: channel.snippet?.title ?? 'Untitled Channel',
            description: channel.snippet?.description ?? '',
            customUrl: channel.snippet?.customUrl ?? null,
            publishedAt: channel.snippet?.publishedAt ?? null,
            thumbnailUrl: isSafeHttpsThumbnail(
              channel.snippet?.thumbnails?.high?.url ||
                channel.snippet?.thumbnails?.medium?.url ||
                channel.snippet?.thumbnails?.default?.url,
            ),
            subscriberCount: channel.statistics?.hiddenSubscriberCount
              ? null
              : channel.statistics?.subscriberCount ?? null,
            videoCount: channel.statistics?.videoCount ?? '0',
            viewCount: channel.statistics?.viewCount ?? '0',
            uploadsPlaylistId: channel.contentDetails?.relatedPlaylists?.uploads ?? null,
            likesPlaylistId: channel.contentDetails?.relatedPlaylists?.likes ?? null,
          },
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to fetch YouTube channel details.');
      }
    },
  );

  app.get(
    '/api/youtube/playlists',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('view_playlists'),
    async (req: AuthedRequest, res: Response) => {
      const access = req.channelAccess!;
      const pageToken = parsePageTokenParam(req.query.pageToken);

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const response = await youtube.playlists.list({
          part: ['snippet', 'status', 'contentDetails'],
          mine: true,
          maxResults: 50,
          ...(pageToken ? { pageToken } : {}),
        });

        const playlists = (response.data.items || []).map((pl) => ({
          id: pl.id ?? '',
          title: pl.snippet?.title ?? 'Untitled Playlist',
          description: pl.snippet?.description ?? '',
          privacyStatus:
            pl.status?.privacyStatus === 'private' || pl.status?.privacyStatus === 'unlisted'
              ? pl.status.privacyStatus
              : 'public',
          itemCount: pl.contentDetails?.itemCount ?? 0,
          publishedAt: pl.snippet?.publishedAt ?? null,
          thumbnailUrl: isSafeHttpsThumbnail(
            pl.snippet?.thumbnails?.medium?.url ||
              pl.snippet?.thumbnails?.high?.url ||
              pl.snippet?.thumbnails?.default?.url,
          ),
        }));

        res.json({
          playlists,
          nextPageToken: response.data.nextPageToken ?? null,
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to load YouTube playlists.');
      }
    },
  );

  app.post(
    '/api/youtube/playlists',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('manage_playlists'),
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;

      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const privacyRaw =
        typeof req.body?.privacyStatus === 'string'
          ? req.body.privacyStatus.trim().toLowerCase()
          : 'private';

      if (!title || title.length > 150) {
        res.status(400).json({ error: 'Playlist title must be between 1 and 150 characters.' });
        return;
      }
      if (description.length > 5000) {
        res.status(400).json({ error: 'Playlist description must be 5,000 characters or fewer.' });
        return;
      }
      if (!ALLOWED_PRIVACY.has(privacyRaw)) {
        res.status(400).json({ error: 'Invalid privacyStatus. Use public, unlisted, or private.' });
        return;
      }

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const created = await youtube.playlists.insert({
          part: ['snippet', 'status'],
          requestBody: {
            snippet: { title, description },
            status: { privacyStatus: privacyRaw as 'public' | 'unlisted' | 'private' },
          },
        });

        const playlistId = created.data.id ?? '';
        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: access.role,
          action: 'playlist_created',
          targetType: 'playlist',
          targetId: playlistId,
          summary: `Created ${privacyRaw} playlist "${title}".`,
        });

        res.status(201).json({
          playlist: {
            id: playlistId,
            title: created.data.snippet?.title ?? title,
            description: created.data.snippet?.description ?? description,
            privacyStatus: created.data.status?.privacyStatus ?? privacyRaw,
            itemCount: 0,
            publishedAt: created.data.snippet?.publishedAt ?? null,
            thumbnailUrl: isSafeHttpsThumbnail(created.data.snippet?.thumbnails?.medium?.url),
          },
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to create playlist.');
      }
    },
  );

  app.patch(
    '/api/youtube/playlists/:playlistId',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('manage_playlists'),
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;
      const playlistId = req.params.playlistId?.trim() || '';
      if (!PLAYLIST_ID_RE.test(playlistId)) {
        res.status(400).json({ error: 'Invalid playlist ID.' });
        return;
      }

      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const privacyRaw =
        typeof req.body?.privacyStatus === 'string'
          ? req.body.privacyStatus.trim().toLowerCase()
          : 'private';

      if (!title || title.length > 150) {
        res.status(400).json({ error: 'Playlist title must be between 1 and 150 characters.' });
        return;
      }
      if (description.length > 5000) {
        res.status(400).json({ error: 'Playlist description must be 5,000 characters or fewer.' });
        return;
      }
      if (!ALLOWED_PRIVACY.has(privacyRaw)) {
        res.status(400).json({ error: 'Invalid privacyStatus. Use public, unlisted, or private.' });
        return;
      }

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const updated = await youtube.playlists.update({
          part: ['snippet', 'status'],
          requestBody: {
            id: playlistId,
            snippet: { title, description },
            status: { privacyStatus: privacyRaw as 'public' | 'unlisted' | 'private' },
          },
        });

        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: access.role,
          action: 'playlist_updated',
          targetType: 'playlist',
          targetId: playlistId,
          summary: `Updated playlist "${title}" (visibility: ${privacyRaw}).`,
        });

        res.json({
          playlist: {
            id: updated.data.id ?? playlistId,
            title: updated.data.snippet?.title ?? title,
            description: updated.data.snippet?.description ?? description,
            privacyStatus: updated.data.status?.privacyStatus ?? privacyRaw,
            publishedAt: updated.data.snippet?.publishedAt ?? null,
          },
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to update playlist.');
      }
    },
  );

  app.delete(
    '/api/youtube/playlists/:playlistId',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('manage_playlists'),
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;
      const playlistId = req.params.playlistId?.trim() || '';
      if (!PLAYLIST_ID_RE.test(playlistId)) {
        res.status(400).json({ error: 'Invalid playlist ID.' });
        return;
      }

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        await youtube.playlists.delete({ id: playlistId });

        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: access.role,
          action: 'playlist_deleted',
          targetType: 'playlist',
          targetId: playlistId,
          summary: `Deleted playlist ${playlistId}.`,
        });

        res.json({ deleted: true, playlistId });
      } catch (err) {
        sendApiError(res, err, 'Failed to delete playlist.');
      }
    },
  );

  app.get(
    '/api/youtube/playlists/:playlistId/items',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('view_playlists'),
    async (req: AuthedRequest, res: Response) => {
      const access = req.channelAccess!;
      const playlistId = req.params.playlistId?.trim() || '';
      if (!PLAYLIST_ID_RE.test(playlistId)) {
        res.status(400).json({ error: 'Invalid playlist ID.' });
        return;
      }
      const pageToken = parsePageTokenParam(req.query.pageToken);

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const response = await youtube.playlistItems.list({
          part: ['snippet', 'contentDetails'],
          playlistId,
          maxResults: 50,
          ...(pageToken ? { pageToken } : {}),
        });

        const items = (response.data.items || []).map((item) => {
          const videoId = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId ?? '';
          return {
            id: item.id ?? '',
            videoId,
            title: item.snippet?.title ?? 'Untitled Video',
            channelTitle: item.snippet?.videoOwnerChannelTitle ?? null,
            position: item.snippet?.position ?? 0,
            publishedAt: item.contentDetails?.videoPublishedAt ?? item.snippet?.publishedAt ?? null,
            thumbnailUrl: isSafeHttpsThumbnail(
              item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url,
            ),
            youtubeUrl: VIDEO_ID_RE.test(videoId)
              ? `https://www.youtube.com/watch?v=${videoId}`
              : null,
          };
        });

        res.json({
          playlistId,
          items,
          nextPageToken: response.data.nextPageToken ?? null,
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to load playlist items.');
      }
    },
  );

  app.post(
    '/api/youtube/playlists/:playlistId/items',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('manage_playlists'),
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;
      const playlistId = req.params.playlistId?.trim() || '';
      if (!PLAYLIST_ID_RE.test(playlistId)) {
        res.status(400).json({ error: 'Invalid playlist ID.' });
        return;
      }

      const videoId = extractVideoId(req.body?.videoId ?? req.body?.url);
      if (!videoId) {
        res.status(400).json({
          error: 'Provide a valid 11-character YouTube video ID or youtube.com / youtu.be URL.',
        });
        return;
      }

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const inserted = await youtube.playlistItems.insert({
          part: ['snippet'],
          requestBody: {
            snippet: {
              playlistId,
              resourceId: {
                kind: 'youtube#video',
                videoId,
              },
            },
          },
        });

        const itemTitle = inserted.data.snippet?.title ?? videoId;
        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: access.role,
          action: 'playlist_item_added',
          targetType: 'playlist_item',
          targetId: inserted.data.id ?? videoId,
          summary: `Added video "${itemTitle}" (${videoId}) to playlist ${playlistId}.`,
        });

        res.status(201).json({
          playlistId,
          item: {
            id: inserted.data.id ?? '',
            videoId,
            title: itemTitle,
            channelTitle: inserted.data.snippet?.videoOwnerChannelTitle ?? null,
            position: inserted.data.snippet?.position ?? 0,
            publishedAt: inserted.data.snippet?.publishedAt ?? null,
            thumbnailUrl: isSafeHttpsThumbnail(
              inserted.data.snippet?.thumbnails?.medium?.url ||
                inserted.data.snippet?.thumbnails?.default?.url,
            ),
            youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
          },
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to add video to playlist.');
      }
    },
  );

  app.delete(
    '/api/youtube/playlist-items/:itemId',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('manage_playlists'),
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;
      const itemId = req.params.itemId?.trim() || '';
      if (!ITEM_ID_RE.test(itemId)) {
        res.status(400).json({ error: 'Invalid playlist item ID.' });
        return;
      }

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        await youtube.playlistItems.delete({ id: itemId });

        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: access.role,
          action: 'playlist_item_removed',
          targetType: 'playlist_item',
          targetId: itemId,
          summary: `Removed playlist item ${itemId}.`,
        });

        res.json({ deleted: true, itemId });
      } catch (err) {
        sendApiError(res, err, 'Failed to remove item from playlist.');
      }
    },
  );

  app.get(
    '/api/youtube/subscriptions',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('view_subscriptions'),
    async (req: AuthedRequest, res: Response) => {
      const access = req.channelAccess!;
      const pageToken = parsePageTokenParam(req.query.pageToken);

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const response = await youtube.subscriptions.list({
          part: ['snippet', 'contentDetails'],
          mine: true,
          maxResults: 50,
          order: 'alphabetical',
          ...(pageToken ? { pageToken } : {}),
        });

        const subscriptions = (response.data.items || []).map((sub) => {
          const channelId = sub.snippet?.resourceId?.channelId ?? '';
          return {
            id: sub.id ?? '',
            channelId,
            title: sub.snippet?.title ?? 'Untitled Channel',
            description: sub.snippet?.description ?? '',
            publishedAt: sub.snippet?.publishedAt ?? null,
            totalItemCount: sub.contentDetails?.totalItemCount ?? 0,
            thumbnailUrl: isSafeHttpsThumbnail(
              sub.snippet?.thumbnails?.medium?.url || sub.snippet?.thumbnails?.default?.url,
            ),
            channelUrl: CHANNEL_ID_RE.test(channelId)
              ? `https://www.youtube.com/channel/${channelId}`
              : null,
          };
        });

        res.json({
          subscriptions,
          nextPageToken: response.data.nextPageToken ?? null,
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to load YouTube subscriptions.');
      }
    },
  );

  app.post(
    '/api/youtube/subscriptions',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('manage_subscriptions'),
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;
      const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : '';

      if (!CHANNEL_ID_RE.test(channelId)) {
        res.status(400).json({
          error: 'Provide a valid YouTube Channel ID starting with "UC" (24 characters total).',
        });
        return;
      }

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const inserted = await youtube.subscriptions.insert({
          part: ['snippet'],
          requestBody: {
            snippet: {
              resourceId: {
                kind: 'youtube#channel',
                channelId,
              },
            },
          },
        });

        const subTitle = inserted.data.snippet?.title ?? channelId;
        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: access.role,
          action: 'subscription_created',
          targetType: 'subscription',
          targetId: channelId,
          summary: `Subscribed to channel "${subTitle}" (${channelId}).`,
        });

        res.status(201).json({
          subscription: {
            id: inserted.data.id ?? '',
            channelId,
            title: subTitle,
            description: inserted.data.snippet?.description ?? '',
            publishedAt: inserted.data.snippet?.publishedAt ?? null,
            totalItemCount: 0,
            thumbnailUrl: isSafeHttpsThumbnail(
              inserted.data.snippet?.thumbnails?.medium?.url ||
                inserted.data.snippet?.thumbnails?.default?.url,
            ),
            channelUrl: `https://www.youtube.com/channel/${channelId}`,
          },
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to subscribe to channel.');
      }
    },
  );

  app.delete(
    '/api/youtube/subscriptions/:subscriptionId',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('manage_subscriptions'),
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const access = req.channelAccess!;
      const subscriptionId = req.params.subscriptionId?.trim() || '';
      if (!ITEM_ID_RE.test(subscriptionId)) {
        res.status(400).json({ error: 'Invalid subscription ID.' });
        return;
      }

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        await youtube.subscriptions.delete({ id: subscriptionId });

        await writeAuditLog({
          channelId: access.channelId,
          actorUid: authUser.uid,
          actorEmail: authUser.email,
          actorRole: access.role,
          action: 'subscription_deleted',
          targetType: 'subscription',
          targetId: subscriptionId,
          summary: `Removed subscription ${subscriptionId}.`,
        });

        res.json({ deleted: true, subscriptionId });
      } catch (err) {
        sendApiError(res, err, 'Failed to unsubscribe from channel.');
      }
    },
  );

  app.get(
    '/api/youtube/liked',
    requireAuthorizedWebsiteUser,
    requireChannelPermission('view_liked'),
    async (req: AuthedRequest, res: Response) => {
      const access = req.channelAccess!;
      const pageToken = parsePageTokenParam(req.query.pageToken);

      try {
        const { youtube } = await getAuthorizedChannelYouTubeClient(access.channelId);
        const response = await youtube.videos.list({
          part: ['snippet', 'contentDetails', 'statistics'],
          myRating: 'like',
          maxResults: 25,
          ...(pageToken ? { pageToken } : {}),
        });

        const videos = (response.data.items || []).map((video) => {
          const id = video.id ?? '';
          return {
            id,
            title: video.snippet?.title ?? 'Untitled Video',
            channelTitle: video.snippet?.channelTitle ?? 'Unknown Channel',
            publishedAt: video.snippet?.publishedAt ?? null,
            duration: video.contentDetails?.duration ?? null,
            viewCount: video.statistics?.viewCount ?? null,
            thumbnailUrl: isSafeHttpsThumbnail(
              video.snippet?.thumbnails?.medium?.url ||
                video.snippet?.thumbnails?.high?.url ||
                video.snippet?.thumbnails?.default?.url,
            ),
            youtubeUrl: VIDEO_ID_RE.test(id) ? `https://www.youtube.com/watch?v=${id}` : null,
          };
        });

        res.json({
          videos,
          nextPageToken: response.data.nextPageToken ?? null,
        });
      } catch (err) {
        sendApiError(res, err, 'Failed to load liked videos.');
      }
    },
  );

  // =========================================================================
  // Frontend dev middleware / production static serving
  // =========================================================================
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/.*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
