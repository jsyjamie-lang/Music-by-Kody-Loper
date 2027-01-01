import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Globe,
  History,
  KeyRound,
  Link2,
  Link2Off,
  ListMusic,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  ThumbsUp,
  Trash2,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  auth,
  getCurrentIdToken,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';

type PermissionKey =
  | 'view_channel'
  | 'view_playlists'
  | 'manage_playlists'
  | 'view_subscriptions'
  | 'manage_subscriptions'
  | 'view_liked'
  | 'view_audit_logs';

type ChannelPermissions = Record<PermissionKey, boolean>;
type ChannelRole = 'owner' | 'delegate' | 'user';
type StudioTab = 'channel' | 'playlists' | 'subscriptions' | 'liked' | 'access' | 'audit';
type PrivacyStatus = 'public' | 'unlisted' | 'private';

interface DelegateGrant {
  email: string;
  permissions: ChannelPermissions;
  updatedAt: string;
  updatedByEmail: string;
}

interface StatusApiResponse {
  user: {
    uid: string;
    email: string;
    role: ChannelRole;
    isOwner: boolean;
    permissions: ChannelPermissions;
  };
  targetChannel: {
    channelId: string;
    channelHandle: string;
  };
  connection: {
    connected: boolean;
    channelId: string;
    channelTitle: string | null;
    channelHandle: string | null;
    channelThumbnailUrl: string | null;
    ownerEmail: string | null;
    hasRefreshToken: boolean;
    connectedAt: string | null;
    updatedAt: string | null;
  };
  configured: {
    clientId: boolean;
    clientSecret: boolean;
    redirectUrl: boolean;
    encryptionKey: boolean;
    channelId: boolean;
    allReady: boolean;
  };
  callbackPath: string;
  redirectUrl: string | null;
  scope: string;
  firebaseProjectId: string;
  firestoreDatabaseId: string;
  storageError: string | null;
  permissionKeys: PermissionKey[];
  delegates: DelegateGrant[];
  allowedUsers: string[];
}

interface ChannelDetails {
  id: string;
  title: string;
  description: string;
  customUrl: string | null;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  subscriberCount: string | null;
  videoCount: string;
  viewCount: string;
  uploadsPlaylistId: string | null;
  likesPlaylistId: string | null;
}

interface PlaylistSummary {
  id: string;
  title: string;
  description: string;
  privacyStatus: PrivacyStatus;
  itemCount: number;
  publishedAt: string | null;
  thumbnailUrl: string | null;
}

interface PlaylistItem {
  id: string;
  videoId: string;
  title: string;
  channelTitle: string | null;
  position: number;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  youtubeUrl: string | null;
}

interface SubscriptionItem {
  id: string;
  channelId: string;
  title: string;
  description: string;
  publishedAt: string | null;
  totalItemCount: number;
  thumbnailUrl: string | null;
  channelUrl: string | null;
}

interface LikedVideo {
  id: string;
  title: string;
  channelTitle: string;
  publishedAt: string | null;
  duration: string | null;
  viewCount: string | null;
  thumbnailUrl: string | null;
  youtubeUrl: string | null;
}

interface AuditLogEntry {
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

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

const EMPTY_PERMISSIONS: ChannelPermissions = {
  view_channel: false,
  view_playlists: false,
  manage_playlists: false,
  view_subscriptions: false,
  manage_subscriptions: false,
  view_liked: false,
  view_audit_logs: false,
};

const PERMISSION_META: Array<{ key: PermissionKey; label: string; hint: string }> = [
  { key: 'view_channel', label: 'View Channel', hint: 'Read channel overview and statistics' },
  {
    key: 'view_playlists',
    label: 'View Playlists',
    hint: 'Read public, unlisted, and private playlists and items',
  },
  {
    key: 'manage_playlists',
    label: 'Manage Playlists',
    hint: 'Create, edit, delete playlists and add/remove items (includes View)',
  },
  {
    key: 'view_subscriptions',
    label: 'View Subscriptions',
    hint: 'Read channel subscriptions list',
  },
  {
    key: 'manage_subscriptions',
    label: 'Manage Subscriptions',
    hint: 'Subscribe and unsubscribe channels (includes View)',
  },
  { key: 'view_liked', label: 'View Liked Videos', hint: 'Read liked videos list' },
  {
    key: 'view_audit_logs',
    label: 'View Audit Log',
    hint: 'Inspect modification history for this channel',
  },
];

function formatCount(raw: string | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return 'Hidden';
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;
  return new Intl.NumberFormat('en-US').format(num);
}

function formatIsoDuration(iso: string | null): string {
  if (!iso) return '';
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return '';
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function formatDate(raw: string | null): string {
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(raw: string | null): string {
  if (!raw) return 'Pending';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function roleLabel(role: ChannelRole): string {
  if (role === 'owner') return 'Channel Owner';
  if (role === 'delegate') return 'Authorized Manager';
  return 'Signed In (No Channel Permissions)';
}

function PrivacyBadge({ status }: { status: PrivacyStatus }) {
  if (status === 'private') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-primary">
        <Lock className="w-3 h-3" aria-hidden="true" />
        Private
      </span>
    );
  }
  if (status === 'unlisted') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-on-surface-variant">
        <Link2 className="w-3 h-3" aria-hidden="true" />
        Unlisted
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-secondary">
      <Globe className="w-3 h-3" aria-hidden="true" />
      Public
    </span>
  );
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getCurrentIdToken();
  if (!token) {
    throw new Error('You must sign in with Google first.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`) as Error & {
      status?: number;
    };
    err.status = response.status;
    throw err;
  }
  return data;
}

export function YouTubeStudioPage() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [unauthorizedMessage, setUnauthorizedMessage] = useState<string | null>(null);

  const [statusData, setStatusData] = useState<StatusApiResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>('channel');
  const [banner, setBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [connecting, setConnecting] = useState(false);

  // Channel data
  const [channel, setChannel] = useState<ChannelDetails | null>(null);
  const [loadingChannel, setLoadingChannel] = useState(false);

  // Playlists
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [newPlaylistDescription, setNewPlaylistDescription] = useState('');
  const [newPlaylistPrivacy, setNewPlaylistPrivacy] = useState<PrivacyStatus>('private');
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);

  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<PrivacyStatus>('private');
  const [savingEdit, setSavingEdit] = useState(false);

  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [playlistItems, setPlaylistItems] = useState<Record<string, PlaylistItem[]>>({});
  const [loadingItemsFor, setLoadingItemsFor] = useState<string | null>(null);
  const [addVideoInput, setAddVideoInput] = useState<Record<string, string>>({});
  const [addingVideoFor, setAddingVideoFor] = useState<string | null>(null);

  // Subscriptions
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [loadingSubscriptions, setLoadingSubscriptions] = useState(false);
  const [newSubChannelId, setNewSubChannelId] = useState('');
  const [subscribing, setSubscribing] = useState(false);

  // Liked videos
  const [likedVideos, setLikedVideos] = useState<LikedVideo[]>([]);
  const [loadingLiked, setLoadingLiked] = useState(false);

  // Owner access management
  const [selectedDelegateEmail, setSelectedDelegateEmail] = useState('');
  const [draftPermissions, setDraftPermissions] = useState<ChannelPermissions>(EMPTY_PERMISSIONS);
  const [savingPermissions, setSavingPermissions] = useState(false);

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);

  // Confirmation modal
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const popupPollRef = useRef<number | null>(null);

  const clearPopupWatchers = useCallback(() => {
    if (popupPollRef.current !== null) {
      window.clearInterval(popupPollRef.current);
      popupPollRef.current = null;
    }
    popupRef.current = null;
    setConnecting(false);
  }, []);

  const loadStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoadingStatus(true);
    setUnauthorizedMessage(null);
    try {
      const data = await apiRequest<StatusApiResponse>('/api/youtube/status');
      setStatusData(data);
      if (data.user.isOwner && data.allowedUsers.length > 0) {
        setSelectedDelegateEmail((prev) =>
          prev && data.allowedUsers.includes(prev) ? prev : data.allowedUsers[0],
        );
      }
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      if (status === 403) {
        setUnauthorizedMessage(
          err instanceof Error
            ? err.message
            : 'This Google account is not authorized to access this dashboard.',
        );
        setStatusData(null);
      } else {
        setBanner({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Unable to load dashboard status.',
        });
      }
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (!statusData?.user.isOwner || !selectedDelegateEmail) return;
    const existing = statusData.delegates.find(
      (d) => d.email.toLowerCase() === selectedDelegateEmail.toLowerCase(),
    );
    setDraftPermissions(existing ? { ...existing.permissions } : { ...EMPTY_PERMISSIONS });
  }, [selectedDelegateEmail, statusData]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setUnauthorizedMessage(null);
      setStatusData(null);
      setChannel(null);
      setPlaylists([]);
      setSubscriptions([]);
      setLikedVideos([]);
      setAuditLogs([]);
      setPlaylistItems({});
      setExpandedPlaylistId(null);

      if (nextUser) {
        void loadStatus();
      }
    });
    return () => unsubscribe();
  }, [loadStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as {
        type?: string;
        channelId?: string;
        channelTitle?: string | null;
        error?: string;
      };

      if (data?.type === 'OAUTH_AUTH_SUCCESS') {
        clearPopupWatchers();
        setBanner({
          kind: 'success',
          text: `Verified and connected ${data.channelTitle ? `"${data.channelTitle}"` : data.channelId || 'target channel'}.`,
        });
        void loadStatus();
      } else if (data?.type === 'OAUTH_AUTH_ERROR') {
        clearPopupWatchers();
        setBanner({
          kind: 'error',
          text: data.error || 'Google authorization was rejected.',
        });
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearPopupWatchers();
    };
  }, [clearPopupWatchers, loadStatus]);

  const permissions = statusData?.user.permissions ?? EMPTY_PERMISSIONS;
  const isOwner = Boolean(statusData?.user.isOwner);
  const isConnected = Boolean(statusData?.connection.connected);

  const loadChannel = useCallback(async () => {
    setLoadingChannel(true);
    try {
      const data = await apiRequest<{ channel: ChannelDetails | null }>('/api/youtube/channel');
      setChannel(data.channel);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load YouTube channel.',
      });
    } finally {
      setLoadingChannel(false);
    }
  }, []);

  const loadPlaylists = useCallback(async () => {
    setLoadingPlaylists(true);
    try {
      const data = await apiRequest<{ playlists: PlaylistSummary[] }>('/api/youtube/playlists');
      setPlaylists(data.playlists);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load playlists.',
      });
    } finally {
      setLoadingPlaylists(false);
    }
  }, []);

  const loadPlaylistItems = useCallback(async (playlistId: string) => {
    setLoadingItemsFor(playlistId);
    try {
      const data = await apiRequest<{ items: PlaylistItem[] }>(
        `/api/youtube/playlists/${encodeURIComponent(playlistId)}/items`,
      );
      setPlaylistItems((prev) => ({ ...prev, [playlistId]: data.items }));
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load playlist items.',
      });
    } finally {
      setLoadingItemsFor(null);
    }
  }, []);

  const loadSubscriptions = useCallback(async () => {
    setLoadingSubscriptions(true);
    try {
      const data = await apiRequest<{ subscriptions: SubscriptionItem[] }>(
        '/api/youtube/subscriptions',
      );
      setSubscriptions(data.subscriptions);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load subscriptions.',
      });
    } finally {
      setLoadingSubscriptions(false);
    }
  }, []);

  const loadLikedVideos = useCallback(async () => {
    setLoadingLiked(true);
    try {
      const data = await apiRequest<{ videos: LikedVideo[] }>('/api/youtube/liked');
      setLikedVideos(data.videos);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load liked videos.',
      });
    } finally {
      setLoadingLiked(false);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    setLoadingAuditLogs(true);
    try {
      const data = await apiRequest<{ logs: AuditLogEntry[] }>('/api/youtube/audit-logs?limit=50');
      setAuditLogs(data.logs);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load audit log.',
      });
    } finally {
      setLoadingAuditLogs(false);
    }
  }, []);

  useEffect(() => {
    if (!isConnected) return;
    if (activeTab === 'channel' && permissions.view_channel) {
      void loadChannel();
    } else if (activeTab === 'playlists' && permissions.view_playlists) {
      void loadPlaylists();
    } else if (activeTab === 'subscriptions' && permissions.view_subscriptions) {
      void loadSubscriptions();
    } else if (activeTab === 'liked' && permissions.view_liked) {
      void loadLikedVideos();
    } else if (activeTab === 'audit' && permissions.view_audit_logs) {
      void loadAuditLogs();
    }
  }, [
    isConnected,
    activeTab,
    permissions.view_channel,
    permissions.view_playlists,
    permissions.view_subscriptions,
    permissions.view_liked,
    permissions.view_audit_logs,
    loadChannel,
    loadPlaylists,
    loadSubscriptions,
    loadLikedVideos,
    loadAuditLogs,
  ]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setBanner(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Google sign-in failed.',
      });
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    clearPopupWatchers();
    await signOutUser();
    setBanner(null);
  };

  const handleAuthorizeChannel = async () => {
    setBanner(null);
    setConnecting(true);
    try {
      const { url } = await apiRequest<{ url: string }>('/api/auth/google');
      const popup = window.open(
        url,
        'youtube_channel_oauth',
        'width=540,height=680,menubar=no,toolbar=no,status=no',
      );
      if (!popup) {
        clearPopupWatchers();
        setBanner({
          kind: 'error',
          text: 'Your browser blocked the authorization popup. Allow popups for this site and try again.',
        });
        return;
      }

      popupRef.current = popup;
      popupPollRef.current = window.setInterval(() => {
        if (popup.closed) {
          clearPopupWatchers();
        }
      }, 500);
    } catch (err) {
      clearPopupWatchers();
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to start YouTube authorization.',
      });
    }
  };

  const requestDisconnect = () => {
    setConfirmState({
      title: 'Disconnect Kody’s YouTube channel?',
      description:
        'This revokes the stored OAuth token with Google, removes encrypted credentials from the server database, and suspends all delegated management access until the channel owner re-authorizes.',
      confirmLabel: 'Disconnect Channel',
      onConfirm: async () => {
        const res = await apiRequest<{ warning: string | null }>('/api/youtube/disconnect', {
          method: 'POST',
        });
        setBanner({
          kind: res.warning ? 'error' : 'success',
          text: res.warning || 'YouTube channel disconnected and token revoked.',
        });
        await loadStatus();
      },
    });
  };

  const handleTogglePermission = (key: PermissionKey) => {
    setDraftPermissions((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (key === 'manage_playlists' && next.manage_playlists) next.view_playlists = true;
      if (key === 'view_playlists' && !next.view_playlists) next.manage_playlists = false;
      if (key === 'manage_subscriptions' && next.manage_subscriptions) {
        next.view_subscriptions = true;
      }
      if (key === 'view_subscriptions' && !next.view_subscriptions) {
        next.manage_subscriptions = false;
      }
      return next;
    });
  };

  const handleSavePermissions = async () => {
    if (!selectedDelegateEmail) return;
    setSavingPermissions(true);
    setBanner(null);
    try {
      await apiRequest('/api/youtube/permissions', {
        method: 'PUT',
        body: JSON.stringify({
          email: selectedDelegateEmail,
          permissions: draftPermissions,
        }),
      });
      setBanner({
        kind: 'success',
        text: `Updated delegated permissions for ${selectedDelegateEmail}.`,
      });
      await loadStatus();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to update permissions.',
      });
    } finally {
      setSavingPermissions(false);
    }
  };

  const requestRevokeDelegate = (email: string) => {
    setConfirmState({
      title: `Revoke all access for ${email}?`,
      description: `${email} will immediately lose all delegated permissions to manage Kody’s YouTube channel. They can still sign into the website if listed in ALLOWED_USER_EMAILS, but all YouTube endpoints will reject requests.`,
      confirmLabel: 'Revoke Access',
      onConfirm: async () => {
        await apiRequest(`/api/youtube/permissions/${encodeURIComponent(email)}`, {
          method: 'DELETE',
        });
        setBanner({ kind: 'success', text: `Revoked all access for ${email}.` });
        await loadStatus();
      },
    });
  };

  const handleCreatePlaylist = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newPlaylistTitle.trim()) return;
    setCreatingPlaylist(true);
    setBanner(null);
    try {
      await apiRequest('/api/youtube/playlists', {
        method: 'POST',
        body: JSON.stringify({
          title: newPlaylistTitle.trim(),
          description: newPlaylistDescription.trim(),
          privacyStatus: newPlaylistPrivacy,
        }),
      });
      setNewPlaylistTitle('');
      setNewPlaylistDescription('');
      setNewPlaylistPrivacy('private');
      setShowCreatePlaylist(false);
      setBanner({ kind: 'success', text: 'Playlist created on YouTube.' });
      await loadPlaylists();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to create playlist.',
      });
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const startEditPlaylist = (playlist: PlaylistSummary) => {
    setEditingPlaylistId(playlist.id);
    setEditTitle(playlist.title);
    setEditDescription(playlist.description);
    setEditPrivacy(playlist.privacyStatus);
  };

  const handleSaveEditPlaylist = async (playlistId: string) => {
    if (!editTitle.trim()) return;
    setSavingEdit(true);
    setBanner(null);
    try {
      await apiRequest(`/api/youtube/playlists/${encodeURIComponent(playlistId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription.trim(),
          privacyStatus: editPrivacy,
        }),
      });
      setEditingPlaylistId(null);
      setBanner({ kind: 'success', text: 'Playlist updated.' });
      await loadPlaylists();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to update playlist.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const requestDeletePlaylist = (playlist: PlaylistSummary) => {
    setConfirmState({
      title: `Delete "${playlist.title}"?`,
      description:
        'This permanently deletes the playlist from Kody’s YouTube channel. This action cannot be undone.',
      confirmLabel: 'Delete Playlist',
      onConfirm: async () => {
        await apiRequest(`/api/youtube/playlists/${encodeURIComponent(playlist.id)}`, {
          method: 'DELETE',
        });
        if (expandedPlaylistId === playlist.id) {
          setExpandedPlaylistId(null);
        }
        setBanner({ kind: 'success', text: `Deleted playlist "${playlist.title}".` });
        await loadPlaylists();
      },
    });
  };

  const toggleExpandPlaylist = (playlistId: string) => {
    if (expandedPlaylistId === playlistId) {
      setExpandedPlaylistId(null);
      return;
    }
    setExpandedPlaylistId(playlistId);
    if (!playlistItems[playlistId]) {
      void loadPlaylistItems(playlistId);
    }
  };

  const handleAddPlaylistItem = async (playlistId: string) => {
    const raw = (addVideoInput[playlistId] || '').trim();
    if (!raw) return;
    setAddingVideoFor(playlistId);
    setBanner(null);
    try {
      await apiRequest(`/api/youtube/playlists/${encodeURIComponent(playlistId)}/items`, {
        method: 'POST',
        body: JSON.stringify({ url: raw }),
      });
      setAddVideoInput((prev) => ({ ...prev, [playlistId]: '' }));
      setBanner({ kind: 'success', text: 'Video added to playlist.' });
      await Promise.all([loadPlaylistItems(playlistId), loadPlaylists()]);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to add video to playlist.',
      });
    } finally {
      setAddingVideoFor(null);
    }
  };

  const requestRemovePlaylistItem = (playlistId: string, item: PlaylistItem) => {
    setConfirmState({
      title: 'Remove video from playlist?',
      description: `Remove "${item.title}" from this playlist? The video itself will not be deleted from YouTube.`,
      confirmLabel: 'Remove Item',
      onConfirm: async () => {
        await apiRequest(`/api/youtube/playlist-items/${encodeURIComponent(item.id)}`, {
          method: 'DELETE',
        });
        setBanner({ kind: 'success', text: `Removed "${item.title}".` });
        await Promise.all([loadPlaylistItems(playlistId), loadPlaylists()]);
      },
    });
  };

  const handleSubscribe = async (event: React.FormEvent) => {
    event.preventDefault();
    const channelId = newSubChannelId.trim();
    if (!channelId) return;
    setSubscribing(true);
    setBanner(null);
    try {
      await apiRequest('/api/youtube/subscriptions', {
        method: 'POST',
        body: JSON.stringify({ channelId }),
      });
      setNewSubChannelId('');
      setBanner({ kind: 'success', text: 'Subscribed to channel.' });
      await loadSubscriptions();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to subscribe to channel.',
      });
    } finally {
      setSubscribing(false);
    }
  };

  const requestUnsubscribe = (sub: SubscriptionItem) => {
    setConfirmState({
      title: `Unsubscribe from ${sub.title}?`,
      description: `This removes ${sub.title} from Kody’s channel subscriptions.`,
      confirmLabel: 'Unsubscribe',
      onConfirm: async () => {
        await apiRequest(`/api/youtube/subscriptions/${encodeURIComponent(sub.id)}`, {
          method: 'DELETE',
        });
        setBanner({ kind: 'success', text: `Unsubscribed from ${sub.title}.` });
        await loadSubscriptions();
      },
    });
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const effectiveCallbackUrl =
    statusData?.redirectUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/api/auth/google/callback` : '');

  const handleCopyCallback = async () => {
    if (!effectiveCallbackUrl) return;
    try {
      await navigator.clipboard.writeText(effectiveCallbackUrl);
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (!authReady) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-8 py-16">
        <div className="rounded-2xl bg-surface-container border border-outline-variant p-10 text-center text-on-surface-variant">
          Checking website session...
        </div>
      </section>
    );
  }

  // Signed-out gate
  if (!user) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-8 py-14 sm:py-20">
        <div className="max-w-xl mx-auto rounded-2xl bg-surface-container border border-outline-variant p-8 sm:p-10 text-center">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-surface-container-high text-primary mb-5">
            <ShieldCheck className="w-6 h-6" aria-hidden="true" />
          </span>
          <h1 className="font-headline text-3xl sm:text-4xl font-medium tracking-tight text-on-surface">
            YouTube Channel Studio
          </h1>
          <p className="mt-3 text-sm sm:text-base leading-relaxed text-on-surface-variant">
            Private single-channel management dashboard for{' '}
            <span className="text-on-surface font-medium">@musicbykodyloper</span>. Sign in with an
            authorized Google account to continue.
          </p>

          {banner ? (
            <div className="mt-5 rounded-xl bg-error-container/60 border border-error/40 px-4 py-3 text-sm text-on-error-container">
              {banner.text}
            </div>
          ) : null}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleSignIn}
            className="mt-7 inline-flex items-center justify-center gap-3 px-6 py-3 rounded-full bg-on-surface text-surface font-label text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.1z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.28 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z"
              />
            </svg>
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </section>
    );
  }

  // Allowlist rejection screen
  if (unauthorizedMessage) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-8 py-14 sm:py-20">
        <div className="max-w-xl mx-auto rounded-2xl bg-surface-container border border-outline-variant p-8 sm:p-10 text-center">
          <h1 className="font-headline text-3xl font-medium tracking-tight text-on-surface">
            Access Denied
          </h1>
          <p className="mt-3 text-sm text-on-surface-variant">{unauthorizedMessage}</p>
          <p className="mt-2 font-mono text-xs text-outline">Signed in as {user.email}</p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-outline-variant text-on-surface text-sm font-label font-medium hover:bg-surface-container-high transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </section>
    );
  }

  const tabs: Array<{ id: StudioTab; label: string; icon: typeof Tv; visible: boolean }> = [
    { id: 'channel', label: 'Channel', icon: Tv, visible: true },
    { id: 'playlists', label: 'Playlists', icon: ListMusic, visible: true },
    { id: 'subscriptions', label: 'Subscriptions', icon: Users, visible: true },
    { id: 'liked', label: 'Liked Videos', icon: ThumbsUp, visible: true },
    { id: 'access', label: 'Access Control', icon: KeyRound, visible: isOwner },
    { id: 'audit', label: 'Audit Log', icon: History, visible: permissions.view_audit_logs },
  ];

  const activeTabAllowed =
    activeTab === 'access'
      ? isOwner
      : activeTab === 'audit'
        ? permissions.view_audit_logs
        : activeTab === 'channel'
          ? permissions.view_channel
          : activeTab === 'playlists'
            ? permissions.view_playlists
            : activeTab === 'subscriptions'
              ? permissions.view_subscriptions
              : permissions.view_liked;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-8 py-10 sm:py-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-outline-variant">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            Private Single-Channel Dashboard
          </p>
          <h1 className="mt-1 font-headline text-3xl sm:text-5xl font-medium tracking-tight text-on-surface">
            YouTube Studio
          </h1>
          <p className="mt-2 text-sm text-on-surface-variant">
            Signed in as <span className="text-on-surface font-medium">{user.email}</span>
            {statusData ? (
              <>
                {' '}
                · Role:{' '}
                <span className="text-primary font-medium">{roleLabel(statusData.user.role)}</span>
              </>
            ) : null}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loadingStatus}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface-container-high border border-outline-variant text-on-surface text-xs font-label font-medium hover:bg-surface-container-highest transition-colors disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh Status
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-outline-variant text-on-surface-variant text-xs font-label font-medium hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Feedback banner */}
      {banner ? (
        <div
          className={`mt-6 flex items-start justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${
            banner.kind === 'error'
              ? 'bg-error-container/40 border-error/50 text-on-error-container'
              : 'bg-surface-container-high border-secondary/40 text-secondary'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss message"
            className="shrink-0 opacity-80 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* Config readiness checklist */}
      {statusData && !statusData.configured.allReady ? (
        <div className="mt-6 rounded-2xl bg-surface-container-low border border-outline-variant p-5">
          <h2 className="font-headline text-lg font-medium text-primary">
            Server OAuth Setup Required
          </h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            Configure these server-side environment variables before the channel owner can authorize
            access:
          </p>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs font-mono">
            {[
              { name: 'GOOGLE_CLIENT_ID', ready: statusData.configured.clientId },
              { name: 'GOOGLE_CLIENT_SECRET', ready: statusData.configured.clientSecret },
              { name: 'GOOGLE_REDIRECT_URL', ready: statusData.configured.redirectUrl },
              { name: 'TOKEN_ENCRYPTION_KEY', ready: statusData.configured.encryptionKey },
              { name: 'YOUTUBE_CHANNEL_ID', ready: statusData.configured.channelId },
            ].map((item) => (
              <div
                key={item.name}
                className={`px-3 py-2 rounded-lg border ${
                  item.ready
                    ? 'border-secondary/40 text-secondary bg-surface-container'
                    : 'border-outline-variant text-on-surface-variant bg-surface-container-lowest'
                }`}
              >
                {item.ready ? 'READY' : 'MISSING'} · {item.name}
              </div>
            ))}
          </div>
          {effectiveCallbackUrl ? (
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
              <span className="text-on-surface-variant">Callback URL:</span>
              <code className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface break-all">
                {effectiveCallbackUrl}
              </code>
              <button
                type="button"
                onClick={handleCopyCallback}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors shrink-0 self-start sm:self-auto"
              >
                {copiedCallback ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCallback ? 'Copied' : 'Copy'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Storage error notice */}
      {statusData?.storageError ? (
        <div className="mt-6 rounded-xl bg-error-container/35 border border-error/45 px-4 py-3 text-sm text-on-error-container">
          <strong className="font-semibold">Database setup needed: </strong>
          {statusData.storageError}
        </div>
      ) : null}

      {/* Single Target Channel Authorization Card */}
      <div className="mt-8 rounded-2xl bg-surface-container border border-outline-variant p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            {statusData?.connection.channelThumbnailUrl ? (
              <img
                src={statusData.connection.channelThumbnailUrl}
                alt={statusData.connection.channelTitle || 'Connected Channel'}
                className="w-16 h-16 rounded-full object-cover border border-outline-variant shrink-0"
              />
            ) : (
              <span className="inline-flex w-16 h-16 rounded-full bg-surface-container-lowest border border-outline-variant items-center justify-center text-outline shrink-0">
                <Tv className="w-7 h-7" aria-hidden="true" />
              </span>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-headline text-2xl font-medium text-on-surface truncate">
                  {statusData?.connection.channelTitle ||
                    statusData?.targetChannel.channelHandle ||
                    '@musicbykodyloper'}
                </h2>
                <span
                  className={`font-mono text-xs uppercase tracking-wider ${
                    isConnected ? 'text-secondary' : 'text-outline'
                  }`}
                >
                  {isConnected ? 'Connected' : 'Disconnected'}
                </span>
              </div>

              <p className="mt-1 font-mono text-xs text-outline break-all">
                Target Channel ID: {statusData?.targetChannel.channelId || 'Loading...'}
              </p>

              {isConnected ? (
                <p className="mt-1.5 text-xs text-on-surface-variant">
                  Authorized by{' '}
                  <span className="text-on-surface font-medium">
                    {statusData?.connection.ownerEmail}
                  </span>
                  {statusData?.connection.hasRefreshToken
                    ? ' · Automatic token renewal enabled'
                    : ''}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-on-surface-variant">
                  Only the Google account owning this exact YouTube Channel ID will be accepted.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!isConnected ? (
              <button
                type="button"
                disabled={connecting || (statusData ? !statusData.configured.allReady : true)}
                onClick={() => void handleAuthorizeChannel()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-container text-on-primary-container text-sm font-label font-semibold hover:bg-primary hover:text-on-primary transition-colors disabled:opacity-50"
              >
                <Link2 className="w-4 h-4" aria-hidden="true" />
                {connecting ? 'Waiting for Google...' : 'Authorize YouTube Channel'}
              </button>
            ) : isOwner ? (
              <>
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => void handleAuthorizeChannel()}
                  className="px-4 py-2 rounded-full border border-outline-variant text-on-surface text-xs font-label font-medium hover:bg-surface-container-highest transition-colors disabled:opacity-60"
                >
                  {connecting ? 'Authorizing...' : 'Reconnect Channel'}
                </button>
                <button
                  type="button"
                  onClick={requestDisconnect}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-error/50 text-error text-xs font-label font-medium hover:bg-error-container/30 transition-colors"
                >
                  <Link2Off className="w-3.5 h-3.5" aria-hidden="true" />
                  Disconnect Channel
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="mt-8 rounded-2xl bg-surface-container border border-outline-variant overflow-hidden">
        <div className="flex flex-wrap items-center gap-1 border-b border-outline-variant px-4 sm:px-6 pt-3">
          {tabs
            .filter((t) => t.visible)
            .map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-label font-semibold border-b-2 transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-primary text-primary'
                      : 'border-transparent text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
        </div>

        <div className="p-5 sm:p-7">
          {!isConnected ? (
            <div className="py-12 text-center">
              <p className="font-headline text-2xl text-on-surface">
                Waiting for Channel Owner Authorization
              </p>
              <p className="mt-2 text-sm text-on-surface-variant max-w-lg mx-auto">
                Kody’s YouTube channel ({statusData?.targetChannel.channelHandle}) has not been
                authorized yet. Once Kody signs into this website and completes Google OAuth
                verification, he can delegate specific permissions to Jamie.
              </p>
            </div>
          ) : !activeTabAllowed ? (
            <div className="py-12 text-center">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-high text-primary mb-3">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </span>
              <p className="font-headline text-2xl text-on-surface">Permission Not Granted</p>
              <p className="mt-2 text-sm text-on-surface-variant max-w-md mx-auto">
                The verified channel owner ({statusData?.connection.ownerEmail}) has not granted you
                access to this section yet. Ask the channel owner to enable it in{' '}
                <strong className="text-on-surface">Access Control</strong>.
              </p>
            </div>
          ) : null}

          {/* CHANNEL TAB */}
          {isConnected && activeTab === 'channel' && permissions.view_channel ? (
            loadingChannel ? (
              <div className="py-10 text-center text-sm text-on-surface-variant">
                Loading channel details...
              </div>
            ) : channel ? (
              <div className="flex flex-col sm:flex-row gap-6 items-start">
                {channel.thumbnailUrl ? (
                  <img
                    src={channel.thumbnailUrl}
                    alt={channel.title}
                    className="w-24 h-24 rounded-full object-cover border border-outline-variant shrink-0"
                  />
                ) : null}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="font-headline text-3xl font-medium text-on-surface">
                      {channel.title}
                    </h3>
                    {channel.customUrl ? (
                      <span className="font-mono text-sm text-primary">{channel.customUrl}</span>
                    ) : null}
                  </div>
                  {channel.description ? (
                    <p className="mt-2 text-sm leading-relaxed text-on-surface-variant max-w-2xl whitespace-pre-line">
                      {channel.description}
                    </p>
                  ) : null}

                  <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-4 max-w-xl">
                    <div className="rounded-xl bg-surface-container-low border border-outline-variant p-4">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-outline">
                        Subscribers
                      </p>
                      <p className="mt-1 font-headline text-2xl text-on-surface">
                        {formatCount(channel.subscriberCount)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-container-low border border-outline-variant p-4">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-outline">
                        Videos
                      </p>
                      <p className="mt-1 font-headline text-2xl text-on-surface">
                        {formatCount(channel.videoCount)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-container-low border border-outline-variant p-4">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-outline">
                        Total Views
                      </p>
                      <p className="mt-1 font-headline text-2xl text-on-surface">
                        {formatCount(channel.viewCount)}
                      </p>
                    </div>
                  </div>

                  <a
                    href={`https://www.youtube.com/channel/${channel.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 inline-flex items-center gap-2 text-sm font-label font-medium text-primary hover:underline"
                  >
                    Open Channel on YouTube
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-on-surface-variant">
                No channel details returned.
              </div>
            )
          ) : null}

          {/* PLAYLISTS TAB */}
          {isConnected && activeTab === 'playlists' && permissions.view_playlists ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <div>
                  <h3 className="font-headline text-2xl text-on-surface">Playlists</h3>
                  <p className="text-xs text-on-surface-variant">
                    Public, unlisted, and private playlists
                    {!permissions.manage_playlists ? ' (Read-only access)' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadPlaylists()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-outline-variant text-xs font-label text-on-surface hover:bg-surface-container-high transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Refresh
                  </button>
                  {permissions.manage_playlists ? (
                    <button
                      type="button"
                      onClick={() => setShowCreatePlaylist((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-label font-semibold hover:bg-primary hover:text-on-primary transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      New Playlist
                    </button>
                  ) : null}
                </div>
              </div>

              {showCreatePlaylist && permissions.manage_playlists ? (
                <form
                  onSubmit={handleCreatePlaylist}
                  className="mb-6 rounded-xl bg-surface-container-low border border-outline-variant p-5 space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-mono uppercase tracking-wider text-on-surface-variant mb-1.5">
                        Title
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={150}
                        value={newPlaylistTitle}
                        onChange={(e) => setNewPlaylistTitle(e.target.value)}
                        placeholder="e.g. Acoustic Sessions"
                        className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant px-3.5 py-2 text-sm text-on-surface focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-mono uppercase tracking-wider text-on-surface-variant mb-1.5">
                        Visibility
                      </label>
                      <select
                        value={newPlaylistPrivacy}
                        onChange={(e) => setNewPlaylistPrivacy(e.target.value as PrivacyStatus)}
                        className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant px-3.5 py-2 text-sm text-on-surface focus:outline-none focus:border-primary"
                      >
                        <option value="private">Private</option>
                        <option value="unlisted">Unlisted</option>
                        <option value="public">Public</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-on-surface-variant mb-1.5">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      maxLength={5000}
                      value={newPlaylistDescription}
                      onChange={(e) => setNewPlaylistDescription(e.target.value)}
                      placeholder="Optional description"
                      className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant px-3.5 py-2 text-sm text-on-surface focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreatePlaylist(false)}
                      className="px-4 py-2 rounded-full border border-outline-variant text-xs font-label text-on-surface-variant hover:text-on-surface"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={creatingPlaylist}
                      className="px-5 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-label font-semibold disabled:opacity-60"
                    >
                      {creatingPlaylist ? 'Creating...' : 'Create Playlist'}
                    </button>
                  </div>
                </form>
              ) : null}

              {loadingPlaylists ? (
                <div className="py-10 text-center text-sm text-on-surface-variant">
                  Loading playlists...
                </div>
              ) : playlists.length === 0 ? (
                <div className="py-10 text-center text-sm text-on-surface-variant">
                  No playlists found on this channel.
                </div>
              ) : (
                <div className="space-y-4">
                  {playlists.map((pl) => {
                    const isEditing = editingPlaylistId === pl.id;
                    const isExpanded = expandedPlaylistId === pl.id;
                    const items = playlistItems[pl.id] || [];

                    return (
                      <div
                        key={pl.id}
                        className="rounded-xl bg-surface-container-low border border-outline-variant overflow-hidden"
                      >
                        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-start gap-4 min-w-0 flex-1">
                            {pl.thumbnailUrl ? (
                              <img
                                src={pl.thumbnailUrl}
                                alt={pl.title}
                                className="w-24 aspect-video rounded-lg object-cover border border-outline-variant shrink-0"
                              />
                            ) : (
                              <div className="w-24 aspect-video rounded-lg bg-surface-container-lowest border border-outline-variant flex items-center justify-center text-outline shrink-0">
                                <ListMusic className="w-5 h-5" aria-hidden="true" />
                              </div>
                            )}

                            {isEditing ? (
                              <div className="flex-1 space-y-2.5">
                                <input
                                  type="text"
                                  value={editTitle}
                                  maxLength={150}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant px-3 py-1.5 text-sm text-on-surface"
                                />
                                <textarea
                                  rows={2}
                                  value={editDescription}
                                  maxLength={5000}
                                  onChange={(e) => setEditDescription(e.target.value)}
                                  className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant px-3 py-1.5 text-sm text-on-surface"
                                />
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    value={editPrivacy}
                                    onChange={(e) => setEditPrivacy(e.target.value as PrivacyStatus)}
                                    className="rounded-lg bg-surface-container-lowest border border-outline-variant px-3 py-1.5 text-xs text-on-surface"
                                  >
                                    <option value="private">Private</option>
                                    <option value="unlisted">Unlisted</option>
                                    <option value="public">Public</option>
                                  </select>
                                  <button
                                    type="button"
                                    disabled={savingEdit}
                                    onClick={() => void handleSaveEditPlaylist(pl.id)}
                                    className="px-3.5 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-label font-semibold"
                                  >
                                    {savingEdit ? 'Saving...' : 'Save'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingPlaylistId(null)}
                                    className="px-3 py-1.5 rounded-full border border-outline-variant text-xs font-label text-on-surface-variant"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2.5">
                                  <h4 className="font-headline text-xl text-on-surface truncate">
                                    {pl.title}
                                  </h4>
                                  <PrivacyBadge status={pl.privacyStatus} />
                                </div>
                                {pl.description ? (
                                  <p className="mt-1 text-xs text-on-surface-variant line-clamp-2">
                                    {pl.description}
                                  </p>
                                ) : null}
                                <p className="mt-1.5 font-mono text-[11px] text-outline">
                                  {pl.itemCount} {pl.itemCount === 1 ? 'item' : 'items'}
                                  {pl.publishedAt ? ` · Created ${formatDate(pl.publishedAt)}` : ''}
                                </p>
                              </div>
                            )}
                          </div>

                          {!isEditing ? (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleExpandPlaylist(pl.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-outline-variant text-xs font-label text-on-surface hover:bg-surface-container-high"
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="w-3.5 h-3.5" />
                                    Hide Items
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="w-3.5 h-3.5" />
                                    Items
                                  </>
                                )}
                              </button>
                              {permissions.manage_playlists ? (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Edit ${pl.title}`}
                                    onClick={() => startEditPlaylist(pl)}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-outline-variant text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${pl.title}`}
                                    onClick={() => requestDeletePlaylist(pl)}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-error/40 text-error hover:bg-error-container/30"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </div>

                        {isExpanded ? (
                          <div className="border-t border-outline-variant bg-surface-container-lowest/70 p-4 space-y-4">
                            {permissions.manage_playlists ? (
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={addVideoInput[pl.id] || ''}
                                  onChange={(e) =>
                                    setAddVideoInput((prev) => ({
                                      ...prev,
                                      [pl.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Paste YouTube video URL or 11-character video ID"
                                  className="flex-1 rounded-lg bg-surface-container border border-outline-variant px-3.5 py-2 text-sm text-on-surface focus:outline-none focus:border-primary"
                                />
                                <button
                                  type="button"
                                  disabled={addingVideoFor === pl.id}
                                  onClick={() => void handleAddPlaylistItem(pl.id)}
                                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-label font-semibold disabled:opacity-60 shrink-0"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  {addingVideoFor === pl.id ? 'Adding...' : 'Add Video'}
                                </button>
                              </div>
                            ) : null}

                            {loadingItemsFor === pl.id ? (
                              <p className="text-xs text-on-surface-variant py-3">
                                Loading items...
                              </p>
                            ) : items.length === 0 ? (
                              <p className="text-xs text-on-surface-variant py-3">
                                This playlist is empty.
                              </p>
                            ) : (
                              <ul className="divide-y divide-outline-variant/60">
                                {items.map((item) => (
                                  <li
                                    key={item.id}
                                    className="py-2.5 flex items-center justify-between gap-3"
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      {item.thumbnailUrl ? (
                                        <img
                                          src={item.thumbnailUrl}
                                          alt={item.title}
                                          className="w-16 aspect-video rounded object-cover border border-outline-variant shrink-0"
                                        />
                                      ) : null}
                                      <div className="min-w-0">
                                        <p className="text-sm text-on-surface truncate">
                                          {item.title}
                                        </p>
                                        {item.channelTitle ? (
                                          <p className="text-xs text-outline truncate">
                                            {item.channelTitle}
                                          </p>
                                        ) : null}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      {item.youtubeUrl ? (
                                        <a
                                          href={item.youtubeUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-xs text-primary hover:underline"
                                        >
                                          Watch
                                        </a>
                                      ) : null}
                                      {permissions.manage_playlists ? (
                                        <button
                                          type="button"
                                          aria-label={`Remove ${item.title}`}
                                          onClick={() => requestRemovePlaylistItem(pl.id, item)}
                                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-error/40 text-error hover:bg-error-container/30"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      ) : null}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* SUBSCRIPTIONS TAB */}
          {isConnected && activeTab === 'subscriptions' && permissions.view_subscriptions ? (
            <div>
              {permissions.manage_subscriptions ? (
                <form
                  onSubmit={handleSubscribe}
                  className="mb-6 flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="text"
                    value={newSubChannelId}
                    onChange={(e) => setNewSubChannelId(e.target.value)}
                    placeholder="YouTube Channel ID (starts with UC..., 24 chars)"
                    className="flex-1 rounded-lg bg-surface-container-lowest border border-outline-variant px-3.5 py-2 text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    disabled={subscribing}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-label font-semibold disabled:opacity-60 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {subscribing ? 'Subscribing...' : 'Subscribe'}
                  </button>
                </form>
              ) : (
                <p className="mb-5 text-xs text-on-surface-variant">
                  Read-only subscriptions access. Modifying subscriptions requires channel owner
                  permission.
                </p>
              )}

              {loadingSubscriptions ? (
                <div className="py-10 text-center text-sm text-on-surface-variant">
                  Loading subscriptions...
                </div>
              ) : subscriptions.length === 0 ? (
                <div className="py-10 text-center text-sm text-on-surface-variant">
                  No subscriptions found on this channel.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {subscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-xl bg-surface-container-low border border-outline-variant p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {sub.thumbnailUrl ? (
                          <img
                            src={sub.thumbnailUrl}
                            alt={sub.title}
                            className="w-11 h-11 rounded-full object-cover border border-outline-variant shrink-0"
                          />
                        ) : null}
                        <div className="min-w-0">
                          <h4 className="font-headline text-lg text-on-surface truncate">
                            {sub.title}
                          </h4>
                          <p className="font-mono text-[11px] text-outline">
                            {sub.totalItemCount} videos
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {sub.channelUrl ? (
                          <a
                            href={sub.channelUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary hover:underline"
                          >
                            View
                          </a>
                        ) : null}
                        {permissions.manage_subscriptions ? (
                          <button
                            type="button"
                            onClick={() => requestUnsubscribe(sub)}
                            className="px-3 py-1 rounded-full border border-error/40 text-error text-xs font-label hover:bg-error-container/30"
                          >
                            Unsubscribe
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* LIKED VIDEOS TAB */}
          {isConnected && activeTab === 'liked' && permissions.view_liked ? (
            loadingLiked ? (
              <div className="py-10 text-center text-sm text-on-surface-variant">
                Loading liked videos...
              </div>
            ) : likedVideos.length === 0 ? (
              <div className="py-10 text-center text-sm text-on-surface-variant">
                No liked videos found for this channel.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {likedVideos.map((video) => (
                  <article
                    key={video.id}
                    className="rounded-xl bg-surface-container-low border border-outline-variant overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-video bg-surface-container-lowest">
                      {video.thumbnailUrl ? (
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          className="w-full h-full object-cover"
                        />
                      ) : null}
                      {video.duration ? (
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 font-mono text-[11px] text-on-surface">
                          {formatIsoDuration(video.duration)}
                        </span>
                      ) : null}
                    </div>
                    <div className="p-4 flex-1 flex flex-col">
                      <h4 className="font-headline text-lg leading-snug text-on-surface line-clamp-2">
                        {video.title}
                      </h4>
                      <p className="mt-1 text-xs text-on-surface-variant truncate">
                        {video.channelTitle}
                      </p>
                      <div className="mt-auto pt-3 flex items-center justify-between text-xs">
                        <span className="font-mono text-outline">
                          {video.viewCount ? `${formatCount(video.viewCount)} views` : ''}
                        </span>
                        {video.youtubeUrl ? (
                          <a
                            href={video.youtubeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                          >
                            Watch
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )
          ) : null}

          {/* OWNER-ONLY ACCESS CONTROL TAB */}
          {isConnected && activeTab === 'access' && isOwner ? (
            <div className="space-y-8">
              <div>
                <h3 className="font-headline text-2xl text-on-surface">
                  Delegated Channel Permissions
                </h3>
                <p className="mt-1 text-sm text-on-surface-variant">
                  Only allowlisted website users you explicitly grant permissions to here can read
                  or modify your YouTube channel. Every change is enforced on the backend and logged.
                </p>
              </div>

              {statusData && statusData.allowedUsers.length === 0 ? (
                <div className="rounded-xl bg-surface-container-low border border-outline-variant p-5 text-sm text-on-surface-variant">
                  No other emails are listed in <code className="text-on-surface">ALLOWED_USER_EMAILS</code>.
                  Add Jamie’s email to <code className="text-on-surface">ALLOWED_USER_EMAILS</code>{' '}
                  (comma-separated) on the server to delegate permissions.
                </div>
              ) : (
                <div className="rounded-xl bg-surface-container-low border border-outline-variant p-5 space-y-5">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-on-surface-variant mb-1.5">
                      Authorized Website User
                    </label>
                    <select
                      value={selectedDelegateEmail}
                      onChange={(e) => setSelectedDelegateEmail(e.target.value)}
                      className="w-full sm:max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant px-3.5 py-2 text-sm text-on-surface focus:outline-none focus:border-primary"
                    >
                      {statusData?.allowedUsers.map((email) => (
                        <option key={email} value={email}>
                          {email}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {PERMISSION_META.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-start gap-3 rounded-lg bg-surface-container border border-outline-variant p-3.5 cursor-pointer hover:border-primary/60 transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={draftPermissions[item.key]}
                          onChange={() => handleTogglePermission(item.key)}
                          className="mt-1 accent-[#DE7255]"
                        />
                        <span>
                          <span className="block text-sm font-medium text-on-surface">
                            {item.label}
                          </span>
                          <span className="block text-xs text-on-surface-variant">{item.hint}</span>
                        </span>
                      </label>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      disabled={
                        !selectedDelegateEmail ||
                        !statusData?.delegates.some(
                          (d) => d.email.toLowerCase() === selectedDelegateEmail.toLowerCase(),
                        )
                      }
                      onClick={() => requestRevokeDelegate(selectedDelegateEmail)}
                      className="px-4 py-2 rounded-full border border-error/50 text-error text-xs font-label font-medium hover:bg-error-container/30 disabled:opacity-40"
                    >
                      Revoke All Access
                    </button>
                    <button
                      type="button"
                      disabled={savingPermissions || !selectedDelegateEmail}
                      onClick={() => void handleSavePermissions()}
                      className="px-5 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-label font-semibold hover:bg-primary hover:text-on-primary transition-colors disabled:opacity-60"
                    >
                      {savingPermissions ? 'Saving...' : 'Save Permissions'}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <h4 className="font-headline text-xl text-on-surface mb-3">
                  Active Delegated Grants
                </h4>
                {statusData && statusData.delegates.length === 0 ? (
                  <p className="text-sm text-on-surface-variant">
                    No delegated access granted. Only you ({statusData.connection.ownerEmail}) can
                    access the channel right now.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {statusData?.delegates.map((grant) => {
                      const activeKeys = PERMISSION_META.filter(
                        (m) => grant.permissions[m.key],
                      ).map((m) => m.label);
                      return (
                        <div
                          key={grant.email}
                          className="rounded-xl bg-surface-container-low border border-outline-variant p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-on-surface truncate">
                              {grant.email}
                            </p>
                            <p className="mt-1 text-xs text-on-surface-variant">
                              {activeKeys.join(' · ')}
                            </p>
                            <p className="mt-1 font-mono text-[11px] text-outline">
                              Updated {formatDateTime(grant.updatedAt)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => requestRevokeDelegate(grant.email)}
                            className="px-3.5 py-1.5 rounded-full border border-error/50 text-error text-xs font-label font-medium hover:bg-error-container/30 shrink-0 self-start sm:self-auto"
                          >
                            Revoke Access
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* AUDIT LOG TAB */}
          {isConnected && activeTab === 'audit' && permissions.view_audit_logs ? (
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div>
                  <h3 className="font-headline text-2xl text-on-surface">Audit Log</h3>
                  <p className="text-xs text-on-surface-variant">
                    Server-recorded history identifying which website user performed each action
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadAuditLogs()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-outline-variant text-xs font-label text-on-surface hover:bg-surface-container-high"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Refresh
                </button>
              </div>

              {loadingAuditLogs ? (
                <div className="py-10 text-center text-sm text-on-surface-variant">
                  Loading audit log...
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="py-10 text-center text-sm text-on-surface-variant">
                  No audit events recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-outline-variant font-mono text-[11px] uppercase tracking-wider text-outline">
                        <th className="py-2.5 pr-4">When</th>
                        <th className="py-2.5 pr-4">User</th>
                        <th className="py-2.5 pr-4">Role</th>
                        <th className="py-2.5 pr-4">Action</th>
                        <th className="py-2.5">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/60">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="align-top">
                          <td className="py-3 pr-4 font-mono text-xs text-outline whitespace-nowrap">
                            {formatDateTime(log.createdAt)}
                          </td>
                          <td className="py-3 pr-4 text-xs text-on-surface whitespace-nowrap">
                            {log.actorEmail}
                          </td>
                          <td className="py-3 pr-4 font-mono text-[11px] uppercase text-on-surface-variant whitespace-nowrap">
                            {log.actorRole}
                          </td>
                          <td
                            className={`py-3 pr-4 font-mono text-xs whitespace-nowrap ${
                              log.status === 'rejected' ? 'text-error' : 'text-secondary'
                            }`}
                          >
                            {log.action}
                          </td>
                          <td className="py-3 text-xs text-on-surface-variant">{log.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
        onConfirm={() => void executeConfirm()}
      />
    </section>
  );
}
