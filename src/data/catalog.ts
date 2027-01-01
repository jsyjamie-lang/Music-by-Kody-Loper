export type Genre = 'Country' | 'Dark Pop' | 'Alt-Rap' | 'Instrumental';

export type GenreFilter = 'All' | Genre;

export interface Track {
  id: string;
  num: string;
  title: string;
  subtitle: string;
  genre: Genre;
  genreLabel: string;
  albumId: string;
  album: string;
  year: string;
  duration: string;
  seconds: number;
  cover: string;
  coverZoom?: boolean;
  youtubeUrl: string;
  youtubeVideoId?: string;
  audioUrl?: string;
  isFromYouTube?: boolean;
  publishedAt?: string;
  notes: string;
  featured?: boolean;
  bpm: number;
  keySignature: string;
}

export interface Album {
  id: string;
  title: string;
  era: string;
  genreTag: string;
  description: string;
  shortDescription: string;
  cover: string;
  coverZoom?: boolean;
  trackIds: string[];
  featured: boolean;
}

export const ASSETS = {
  heroStage: '/src/assets/images/hero_stage_1798509819163.jpg',
  wildAndGone: '/src/assets/images/album_wild_and_gone_1798509821122.jpg',
  deadSpace: '/src/assets/images/album_dead_space_1798509819993.jpg',
  coastalBreeze: '/src/assets/images/album_coastal_breeze_1798509821733.jpg',
  waltzOfDay: '/src/assets/images/album_waltz_of_day_1798509820980.jpg',
  artistPortrait: '/assets/aistudio/IMG_1011_5a62ed6f.JPG',
} as const;

export const ARTIST_LINKS = {
  channelHandle: '@musicbykodyloper',
  youtubeChannel: 'https://www.youtube.com/@musicbykodyloper',
  youtubeMusic: 'https://music.youtube.com/@musicbykodyloper',
} as const;

export const TRACKS: Track[] = [
  {
    id: 'nothings-wrong',
    num: '01',
    title: "Nothing's Wrong",
    subtitle: 'Original Country Song',
    genre: 'Country',
    genreLabel: 'Country',
    albumId: 'wild-and-gone',
    album: 'Wild and Gone',
    year: '2026',
    duration: '3:24',
    seconds: 204,
    cover: ASSETS.wildAndGone,
    youtubeUrl: 'https://www.youtube.com/shorts/GETVAny11Uw',
    youtubeVideoId: 'GETVAny11Uw',
    notes: '"Nothing\'s wrong, that\'s what scares me / nothing\'s gone, I just miss me..."',
    featured: true,
    bpm: 82,
    keySignature: 'G Major',
  },
  {
    id: 'wild-and-gone',
    num: '02',
    title: 'Wild and Gone',
    subtitle: 'Original Country Song',
    genre: 'Country',
    genreLabel: 'Country',
    albumId: 'wild-and-gone',
    album: 'Wild and Gone',
    year: '2026',
    duration: '3:41',
    seconds: 221,
    cover: ASSETS.wildAndGone,
    youtubeUrl: ARTIST_LINKS.youtubeMusic,
    notes: 'Acoustic storytelling from the late-night Wild and Gone sessions.',
    bpm: 76,
    keySignature: 'D Major',
  },
  {
    id: 'dead-space',
    num: '03',
    title: 'Dead Space',
    subtitle: 'Dark Pop Lyric Video',
    genre: 'Dark Pop',
    genreLabel: 'Dark Pop',
    albumId: 'dead-space-ep',
    album: 'Dead Space EP',
    year: '2026',
    duration: '3:18',
    seconds: 198,
    cover: ASSETS.deadSpace,
    coverZoom: true,
    youtubeUrl: 'https://www.youtube.com/watch?v=tBceTlnCfO8',
    youtubeVideoId: 'tBceTlnCfO8',
    notes: '"There\'s a dead space where the post used to be..."',
    featured: true,
    bpm: 94,
    keySignature: 'A Minor',
  },
  {
    id: 'im-not-slowing',
    num: '04',
    title: "I'm Not Slowing",
    subtitle: 'Dark Pop Single',
    genre: 'Dark Pop',
    genreLabel: 'Dark Pop',
    albumId: 'dead-space-ep',
    album: 'Dead Space EP',
    year: '2026',
    duration: '3:05',
    seconds: 185,
    cover: ASSETS.deadSpace,
    coverZoom: true,
    youtubeUrl: ARTIST_LINKS.youtubeMusic,
    notes: 'Shadowy synth architecture paired with urgent, theatrical vocal tension.',
    bpm: 108,
    keySignature: 'C Minor',
  },
  {
    id: 'waltz-of-day',
    num: '05',
    title: 'Waltz of Day',
    subtitle: 'Official Instrumental Visualizer',
    genre: 'Instrumental',
    genreLabel: 'Instrumental',
    albumId: 'studio-visualizers',
    album: 'Studio Visualizers',
    year: '2026',
    duration: '3:48',
    seconds: 228,
    cover: ASSETS.waltzOfDay,
    youtubeUrl: ARTIST_LINKS.youtubeMusic,
    notes: 'Cinematic instrumental piece blending warm upright piano and atmospheric strings.',
    featured: true,
    bpm: 112,
    keySignature: 'F Major',
  },
  {
    id: 'war-inside-your-head',
    num: '06',
    title: 'War Inside Your Head',
    subtitle: 'Alternative Rap • Master Lexicon',
    genre: 'Alt-Rap',
    genreLabel: 'Alt-Rap',
    albumId: 'dead-space-ep',
    album: 'Dead Space EP',
    year: '2026',
    duration: '2:56',
    seconds: 176,
    cover: ASSETS.deadSpace,
    coverZoom: true,
    youtubeUrl: ARTIST_LINKS.youtubeMusic,
    notes: 'High-intensity alternative rap collaboration featuring Master Lexicon with driving percussion.',
    featured: true,
    bpm: 132,
    keySignature: 'E Minor',
  },
  {
    id: 'golden-moments',
    num: '07',
    title: 'Golden Moments by the Lake',
    subtitle: 'Acoustic Lake Session',
    genre: 'Country',
    genreLabel: 'Country',
    albumId: 'coastal-lake-sessions',
    album: 'Coastal & Lake Sessions',
    year: '2025',
    duration: '3:32',
    seconds: 212,
    cover: ASSETS.coastalBreeze,
    youtubeUrl: ARTIST_LINKS.youtubeMusic,
    notes: 'Warm water horizons and unhurried acoustic chords captured at dusk.',
    bpm: 84,
    keySignature: 'C Major',
  },
  {
    id: 'wherever-i-lay',
    num: '08',
    title: 'Wherever I Lay My Anchor',
    subtitle: 'Coastal Storytelling',
    genre: 'Country',
    genreLabel: 'Country',
    albumId: 'coastal-lake-sessions',
    album: 'Coastal & Lake Sessions',
    year: '2026',
    duration: '3:29',
    seconds: 209,
    cover: ASSETS.coastalBreeze,
    youtubeUrl: 'https://www.youtube.com/watch?v=MXKsMmRST5I',
    youtubeVideoId: 'MXKsMmRST5I',
    notes: 'Southern coastal reflection on home, drift, and holding steady through shifting tides.',
    bpm: 88,
    keySignature: 'G Major',
  },
  {
    id: 'florida-breeze',
    num: '09',
    title: 'Florida Breeze',
    subtitle: 'Coastal Acoustic',
    genre: 'Country',
    genreLabel: 'Country',
    albumId: 'coastal-lake-sessions',
    album: 'Coastal & Lake Sessions',
    year: '2025',
    duration: '3:12',
    seconds: 192,
    cover: ASSETS.coastalBreeze,
    youtubeUrl: 'https://www.youtube.com/watch?v=XXeXo_ds1Oo',
    youtubeVideoId: 'XXeXo_ds1Oo',
    notes: '"Orange blossoms in the warm night air, no matter where I go I\'ll always be there."',
    bpm: 92,
    keySignature: 'A Major',
  },
];

export const ALBUMS: Album[] = [
  {
    id: 'wild-and-gone',
    title: 'Wild and Gone',
    era: '2026',
    genreTag: 'Country Storytelling',
    shortDescription: 'Candid acoustic ballads anchored by "Wild and Gone" and "Nothing\'s Wrong."',
    description: 'Acoustic guitar and raw emotional honesty recorded in late-night sessions.',
    cover: ASSETS.wildAndGone,
    trackIds: ['nothings-wrong', 'wild-and-gone'],
    featured: true,
  },
  {
    id: 'dead-space-ep',
    title: 'Dead Space',
    era: '2026',
    genreTag: 'Dark Pop & Alt-Rap',
    shortDescription: 'Shadowy synth textures and sharp lyricism featuring "Dead Space" and "I\'m Not Slowing."',
    description: 'Moody synth architecture and theatrical vocal contrast.',
    cover: ASSETS.deadSpace,
    coverZoom: true,
    trackIds: ['dead-space', 'im-not-slowing', 'war-inside-your-head'],
    featured: true,
  },
  {
    id: 'coastal-lake-sessions',
    title: 'Coastal & Lake Sessions',
    era: '2025–2026',
    genreTag: 'Summer & Acoustic',
    shortDescription: 'Warm coastal melodies including "Florida Breeze" and "Golden Moments by the Lake."',
    description: 'Warm water horizons, summer love songs, and southern coastal nostalgia.',
    cover: ASSETS.coastalBreeze,
    trackIds: ['golden-moments', 'wherever-i-lay', 'florida-breeze'],
    featured: true,
  },
  {
    id: 'studio-visualizers',
    title: 'Studio Visualizers',
    era: '2026',
    genreTag: 'Instrumental',
    shortDescription: 'Cinematic instrumental compositions crafted for headphone listening.',
    description: 'Cinematic instrumental compositions crafted for headphone listening.',
    cover: ASSETS.waltzOfDay,
    trackIds: ['waltz-of-day'],
    featured: false,
  },
];

export const GENRE_FILTERS: { value: GenreFilter; label: string }[] = [
  { value: 'All', label: 'All Genres' },
  { value: 'Country', label: 'Country' },
  { value: 'Dark Pop', label: 'Dark Pop' },
  { value: 'Alt-Rap', label: 'Alternative Rap' },
  { value: 'Instrumental', label: 'Instrumental' },
];

export const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function isValidYouTubeVideoId(value?: string | null): value is string {
  return typeof value === 'string' && YOUTUBE_VIDEO_ID_RE.test(value);
}

export function extractYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return isValidYouTubeVideoId(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (isValidYouTubeVideoId(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && isValidYouTubeVideoId(parts[1])) {
        return parts[1];
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafeAudioUrl(value?: string | null): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    return new URL(trimmed).protocol === 'https:';
  } catch {
    return false;
  }
}

export function getTrackAudioUrl(track: Track): string | null {
  return isSafeAudioUrl(track.audioUrl) ? track.audioUrl.trim() : null;
}

export function getTrackYouTubeVideoId(track: Track): string | null {
  if (isValidYouTubeVideoId(track.youtubeVideoId)) {
    return track.youtubeVideoId;
  }
  return extractYouTubeVideoId(track.youtubeUrl);
}

export function isTrackPlayable(track: Track): boolean {
  return getTrackAudioUrl(track) !== null || getTrackYouTubeVideoId(track) !== null;
}

export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function getTrackById(id: string): Track | undefined {
  return TRACKS.find((t) => t.id === id);
}
