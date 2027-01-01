import { useCallback, useEffect, useState } from 'react';
import {
  ALBUMS,
  isSafeAudioUrl,
  isValidYouTubeVideoId,
  TRACKS,
  type Album,
  type Genre,
  type Track,
} from '../data/catalog';

interface SyncedYouTubeTrack {
  videoId: string;
  title: string;
  rawTitle: string;
  subtitle: string;
  genre: Genre;
  album: string;
  year: string;
  publishedAt: string;
  youtubeUrl: string;
  thumbnailUrl: string;
  audioUrl?: string;
  notes: string;
  isShort: boolean;
}

interface SyncResponse {
  channelId: string;
  channelHandle: string;
  channelUrl: string;
  source: 'youtube-api' | 'youtube-rss';
  syncedAt: string;
  tracks: SyncedYouTubeTrack[];
}

const SYNC_INTERVAL_MS = 2 * 60 * 1000;

const GENRE_DEFAULTS: Record<Genre, { bpm: number; keySignature: string }> = {
  Country: { bpm: 84, keySignature: 'G Major' },
  'Dark Pop': { bpm: 98, keySignature: 'A Minor' },
  'Alt-Rap': { bpm: 128, keySignature: 'E Minor' },
  Instrumental: { bpm: 108, keySignature: 'F Major' },
};

function normalizeKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’"“”]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isSafeHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function mergeCatalog(synced: SyncedYouTubeTrack[]): {
  tracks: Track[];
  albums: Album[];
  newTracksCount: number;
} {
  const byTitle = new Map<string, SyncedYouTubeTrack>();
  for (const item of synced) {
    const key = normalizeKey(item.title);
    if (!byTitle.has(key)) {
      byTitle.set(key, item);
    }
  }

  const matchedKeys = new Set<string>();

  // Enrich curated tracks with live YouTube video IDs & full-length watch URLs
  const curatedMerged: Track[] = TRACKS.map((track) => {
    const key = normalizeKey(track.title);
    const liveMatch = byTitle.get(key);
    if (!liveMatch) return track;
    matchedKeys.add(key);
    return {
      ...track,
      youtubeVideoId: isValidYouTubeVideoId(liveMatch.videoId)
        ? liveMatch.videoId
        : track.youtubeVideoId,
      youtubeUrl: isSafeHttpsUrl(liveMatch.youtubeUrl) ? liveMatch.youtubeUrl : track.youtubeUrl,
      audioUrl: isSafeAudioUrl(liveMatch.audioUrl) ? liveMatch.audioUrl : track.audioUrl,
      publishedAt: liveMatch.publishedAt || track.publishedAt,
    };
  });

  // Automatically prepend brand-new songs uploaded to YouTube (newest first)
  const newTracks: Track[] = [];
  const dynamicAlbumMap = new Map<string, { title: string; year: string; cover: string; genreTag: string; trackIds: string[] }>();

  for (const item of synced) {
    const key = normalizeKey(item.title);
    if (matchedKeys.has(key)) continue;
    matchedKeys.add(key);

    const defaults = GENRE_DEFAULTS[item.genre];
    const id = `yt-${item.videoId}`;
    const albumName = item.album || 'YouTube Singles';

    newTracks.push({
      id,
      num: '00',
      title: item.title,
      subtitle: item.subtitle,
      genre: item.genre,
      genreLabel: item.genre,
      albumId: slugify(albumName),
      album: albumName,
      year: item.year,
      duration: '--:--',
      seconds: 0,
      cover: isSafeHttpsUrl(item.thumbnailUrl) ? item.thumbnailUrl : TRACKS[0].cover,
      youtubeUrl: isSafeHttpsUrl(item.youtubeUrl) ? item.youtubeUrl : TRACKS[0].youtubeUrl,
      youtubeVideoId: isValidYouTubeVideoId(item.videoId) ? item.videoId : undefined,
      audioUrl: isSafeAudioUrl(item.audioUrl) ? item.audioUrl : undefined,
      isFromYouTube: true,
      publishedAt: item.publishedAt,
      notes: item.notes,
      bpm: defaults.bpm,
      keySignature: defaults.keySignature,
    });

    const albumKey = slugify(albumName);
    const existingAlbum = dynamicAlbumMap.get(albumKey);
    if (existingAlbum) {
      existingAlbum.trackIds.push(id);
    } else {
      dynamicAlbumMap.set(albumKey, {
        title: albumName,
        year: item.year,
        cover: isSafeHttpsUrl(item.thumbnailUrl) ? item.thumbnailUrl : TRACKS[0].cover,
        genreTag: item.genre,
        trackIds: [id],
      });
    }
  }

  // Sort newly synced tracks newest-first by publish date
  newTracks.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));

  // Re-number sequentially across the merged catalog
  const mergedTracks: Track[] = [...newTracks, ...curatedMerged].map((track, index) => ({
    ...track,
    num: String(index + 1).padStart(2, '0'),
  }));

  // Append any newly detected YouTube collections (e.g. Carnival of the Damned, YouTube Singles)
  const dynamicAlbums: Album[] = Array.from(dynamicAlbumMap.entries()).map(([id, meta]) => ({
    id,
    title: meta.title,
    era: meta.year,
    genreTag: id === 'youtube-singles' ? 'Latest YouTube Releases' : meta.genreTag,
    shortDescription: `Automatically synced from @musicbykodyloper on YouTube.`,
    description:
      id === 'youtube-singles'
        ? 'New originals uploaded directly to @musicbykodyloper on YouTube.'
        : `Tracks from ${meta.title}, synced automatically from YouTube.`,
    cover: meta.cover,
    trackIds: meta.trackIds,
    featured: false,
  }));

  return {
    tracks: mergedTracks,
    albums: [...ALBUMS, ...dynamicAlbums],
    newTracksCount: newTracks.length,
  };
}

export function useCatalog() {
  const [tracks, setTracks] = useState<Track[]>(TRACKS);
  const [albums, setAlbums] = useState<Album[]>(ALBUMS);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [newTracksCount, setNewTracksCount] = useState<number>(0);

  const sync = useCallback(async (force = false) => {
    setIsSyncing(true);
    try {
      const url = force ? '/api/youtube/tracks?refresh=1' : '/api/youtube/tracks';
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as SyncResponse;
      if (!Array.isArray(data.tracks) || data.tracks.length === 0) return;

      const merged = mergeCatalog(data.tracks);
      setTracks(merged.tracks);
      setAlbums(merged.albums);
      setNewTracksCount(merged.newTracksCount);
      setSyncedAt(data.syncedAt);
    } catch {
      // Keep curated catalog intact if offline or temporarily unreachable
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    sync(false);

    const intervalId = window.setInterval(() => {
      sync(false);
    }, SYNC_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        sync(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sync]);

  return {
    tracks,
    albums,
    isSyncing,
    syncedAt,
    newTracksCount,
    refresh: () => sync(true),
  };
}
