import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mediaEngine, type PlaybackSnapshot } from './audio/engine';
import { Header, type PageRoute } from './components/Header';
import { PlayerBar } from './components/PlayerBar';
import { TheaterModal } from './components/TheaterModal';
import { YouTubePlayerViewport } from './components/YouTubePlayerViewport';
import {
  ARTIST_LINKS,
  getTrackAudioUrl,
  getTrackYouTubeVideoId,
  isTrackPlayable,
  type Track,
} from './data/catalog';
import { useCatalog } from './hooks/useCatalog';
import { AboutPage } from './pages/AboutPage';
import { AlbumsPage } from './pages/AlbumsPage';
import { AllSongsPage } from './pages/AllSongsPage';
import { HomePage } from './pages/HomePage';
import { YouTubeStudioPage } from './pages/YouTubeStudioPage';

const FAVORITES_KEY = 'kody-loper-favorites-v1';

const ROUTE_TO_HASH: Record<PageRoute, string> = {
  home: '#home',
  'all-songs': '#songs',
  albums: '#albums',
  about: '#about',
  studio: '#studio',
};

function readInitialRoute(): PageRoute {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash.toLowerCase();
  if (hash === '#songs' || hash === '#all-songs') return 'all-songs';
  if (hash === '#albums') return 'albums';
  if (hash === '#about') return 'about';
  if (hash === '#studio') return 'studio';
  return 'home';
}

function readInitialFavorites(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function pickNextTrack(
  tracks: Track[],
  currentIndex: number,
  shuffle: boolean,
  requirePlayable: boolean,
): Track | null {
  if (tracks.length === 0) return null;
  const candidates = requirePlayable ? tracks.filter(isTrackPlayable) : tracks;
  if (candidates.length === 0) return null;

  const currentTrack = tracks[currentIndex];
  if (shuffle && candidates.length > 1) {
    const pool = currentTrack ? candidates.filter((t) => t.id !== currentTrack.id) : candidates;
    if (pool.length > 0) {
      return pool[Math.floor(Math.random() * pool.length)];
    }
  }

  for (let offset = 1; offset <= tracks.length; offset += 1) {
    const candidate = tracks[(currentIndex + offset) % tracks.length];
    if (!requirePlayable || isTrackPlayable(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

function trackUsesYouTube(track: Track): boolean {
  return getTrackAudioUrl(track) === null && getTrackYouTubeVideoId(track) !== null;
}

export default function App() {
  const { tracks, albums, isSyncing, newTracksCount, refresh } = useCatalog();
  const [activePage, setActivePage] = useState<PageRoute>(readInitialRoute);
  const [currentTrackId, setCurrentTrackId] = useState<string>('nothings-wrong');
  const [playback, setPlayback] = useState<PlaybackSnapshot>(() => mediaEngine.getSnapshot());
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<boolean>(false);
  const [theaterOpen, setTheaterOpen] = useState<boolean>(false);
  const [youtubeDockVisible, setYoutubeDockVisible] = useState<boolean>(false);
  const [theaterVideoSlot, setTheaterVideoSlot] = useState<HTMLElement | null>(null);
  const [favorites, setFavorites] = useState<string[]>(readInitialFavorites);

  const currentIndex = useMemo(() => {
    const idx = tracks.findIndex((t) => t.id === currentTrackId);
    return idx >= 0 ? idx : 0;
  }, [tracks, currentTrackId]);

  const currentTrack = tracks[currentIndex] ?? tracks[0];
  const currentIsPlayable = isTrackPlayable(currentTrack);
  const isPlaying =
    playback.trackId === currentTrack.id && playback.status === 'playing';
  const isBuffering =
    playback.trackId === currentTrack.id &&
    (playback.status === 'buffering' || playback.status === 'loading');
  const elapsedSeconds = playback.trackId === currentTrack.id ? playback.currentTime : 0;
  const durationSeconds = playback.trackId === currentTrack.id ? playback.duration : 0;
  const playbackSource = playback.trackId === currentTrack.id ? playback.source : 'none';
  const errorMessage = playback.trackId === currentTrack.id ? playback.errorMessage : null;

  const isFavorite = useMemo(
    () => favorites.includes(currentTrack.id),
    [favorites, currentTrack.id],
  );

  // Refs for fresh state inside mediaEngine event callbacks
  const tracksRef = useRef(tracks);
  const currentIndexRef = useRef(currentIndex);
  const repeatRef = useRef(repeat);
  const shuffleRef = useRef(shuffle);
  const currentTrackRef = useRef(currentTrack);
  tracksRef.current = tracks;
  currentIndexRef.current = currentIndex;
  repeatRef.current = repeat;
  shuffleRef.current = shuffle;
  currentTrackRef.current = currentTrack;

  const startTrack = useCallback((track: Track, autoplay: boolean) => {
    setCurrentTrackId(track.id);
    if (trackUsesYouTube(track)) {
      setYoutubeDockVisible(true);
    } else {
      setYoutubeDockVisible(false);
    }
    mediaEngine.loadTrack(track, { autoplay, startSeconds: 0 });
  }, []);

  // Subscribe to real media events from YouTube IFrame Player API & HTMLAudioElement
  useEffect(() => {
    const unsubSnapshot = mediaEngine.subscribe(setPlayback);
    const unsubEnded = mediaEngine.onEnded(() => {
      const activeTrack = currentTrackRef.current;
      if (repeatRef.current && activeTrack && isTrackPlayable(activeTrack)) {
        mediaEngine.seekTo(0);
        mediaEngine.play(activeTrack);
        return;
      }
      const nextTrack = pickNextTrack(
        tracksRef.current,
        currentIndexRef.current,
        shuffleRef.current,
        true,
      );
      if (nextTrack) {
        startTrack(nextTrack, true);
      }
    });

    return () => {
      unsubSnapshot();
      unsubEnded();
      mediaEngine.destroy();
    };
  }, [startTrack]);

  // Sync URL hash with active page and support browser back/forward
  const handleNavigate = useCallback((page: PageRoute) => {
    setActivePage(page);
    if (typeof window !== 'undefined') {
      const targetHash = ROUTE_TO_HASH[page];
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setActivePage(readInitialRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Persist favorites in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage quota errors
    }
  }, [favorites]);

  const advanceNext = useCallback(() => {
    const shouldAutoplay =
      playback.status === 'playing' || playback.status === 'buffering' || playback.status === 'loading';
    const nextTrack = pickNextTrack(tracks, currentIndex, shuffle, shouldAutoplay);
    if (!nextTrack) return;
    startTrack(nextTrack, shouldAutoplay);
  }, [tracks, currentIndex, shuffle, playback.status, startTrack]);

  const handlePrev = useCallback(() => {
    if (tracks.length === 0) return;
    if (elapsedSeconds > 4 && isTrackPlayable(currentTrack)) {
      mediaEngine.seekTo(0);
      return;
    }
    const shouldAutoplay =
      playback.status === 'playing' || playback.status === 'buffering' || playback.status === 'loading';
    const prevIdx = (currentIndex - 1 + tracks.length) % tracks.length;
    startTrack(tracks[prevIdx], shouldAutoplay);
  }, [tracks, currentIndex, elapsedSeconds, currentTrack, playback.status, startTrack]);

  const handleTogglePlay = useCallback(() => {
    if (!isTrackPlayable(currentTrack)) return;
    if (isPlaying || isBuffering) {
      mediaEngine.pause();
    } else {
      if (trackUsesYouTube(currentTrack)) {
        setYoutubeDockVisible(true);
      }
      mediaEngine.play(currentTrack);
    }
  }, [currentTrack, isPlaying, isBuffering]);

  const handlePlayTrack = useCallback(
    (trackId: string) => {
      const target = tracks.find((t) => t.id === trackId);
      if (!target) return;

      if (!isTrackPlayable(target)) {
        setCurrentTrackId(target.id);
        setYoutubeDockVisible(false);
        mediaEngine.loadTrack(target, { autoplay: false });
        setTheaterOpen(true);
        return;
      }

      if (target.id === currentTrack.id) {
        if (isPlaying || isBuffering) {
          mediaEngine.pause();
        } else {
          if (trackUsesYouTube(target)) {
            setYoutubeDockVisible(true);
          }
          mediaEngine.play(target);
        }
      } else {
        startTrack(target, true);
      }
    },
    [tracks, currentTrack.id, isPlaying, isBuffering, startTrack],
  );

  const handleSeek = useCallback((seconds: number) => {
    mediaEngine.seekTo(seconds);
  }, []);

  const handleToggleFavorite = useCallback((trackId: string) => {
    setFavorites((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId],
    );
  }, []);

  const handleVolumeChange = useCallback((nextVal: number) => {
    mediaEngine.setVolume(nextVal);
    if (nextVal > 0 && playback.muted) {
      mediaEngine.setMuted(false);
    }
  }, [playback.muted]);

  const handleToggleMute = useCallback(() => {
    mediaEngine.setMuted(!playback.muted);
  }, [playback.muted]);

  const handleOpenTheater = useCallback(() => {
    if (trackUsesYouTube(currentTrack) && !youtubeDockVisible) {
      setYoutubeDockVisible(true);
      mediaEngine.loadTrack(currentTrack, { autoplay: false });
    }
    setTheaterOpen(true);
  }, [currentTrack, youtubeDockVisible]);

  const handleCloseTheater = useCallback(() => {
    setTheaterOpen(false);
    // Keep the visible YouTube mini dock open only if playback is active; otherwise collapse it
    if (
      trackUsesYouTube(currentTrack) &&
      playback.status !== 'playing' &&
      playback.status !== 'buffering'
    ) {
      mediaEngine.pause();
      setYoutubeDockVisible(false);
    }
  }, [currentTrack, playback.status]);

  const handleCloseYouTubeDock = useCallback(() => {
    // Never keep hidden YouTube playback running (complies with YouTube embedding policies)
    mediaEngine.pause();
    setYoutubeDockVisible(false);
  }, []);

  const handleVideoSlotChange = useCallback((el: HTMLElement | null) => {
    setTheaterVideoSlot(el);
  }, []);

  const showYouTubeViewport =
    youtubeDockVisible && trackUsesYouTube(currentTrack);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Header activePage={activePage} onNavigate={handleNavigate} />

      <main className={`flex-1 ${showYouTubeViewport && !theaterOpen ? 'pb-72 md:pb-80' : 'pb-24 md:pb-28'}`}>
        {activePage === 'home' ? (
          <HomePage
            tracks={tracks}
            albums={albums}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
            onNavigate={handleNavigate}
          />
        ) : null}

        {activePage === 'all-songs' ? (
          <AllSongsPage
            tracks={tracks}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            favorites={favorites}
            isSyncing={isSyncing}
            newTracksCount={newTracksCount}
            onRefresh={refresh}
            onPlayTrack={handlePlayTrack}
            onToggleFavorite={handleToggleFavorite}
          />
        ) : null}

        {activePage === 'albums' ? (
          <AlbumsPage
            tracks={tracks}
            albums={albums}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
          />
        ) : null}

        {activePage === 'about' ? <AboutPage onNavigate={handleNavigate} /> : null}

        {activePage === 'studio' ? <YouTubeStudioPage /> : null}

        {/* Quiet Editorial Footer */}
        <footer className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-6 pb-8 border-t border-outline-variant/60 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-outline">
          <span>© 2026 Music by Kody Loper · All Rights Reserved</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavigate('all-songs')}
              className="hover:text-on-surface transition-colors duration-150"
            >
              All Songs
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('albums')}
              className="hover:text-on-surface transition-colors duration-150"
            >
              Albums
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('about')}
              className="hover:text-on-surface transition-colors duration-150"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('studio')}
              className="hover:text-on-surface transition-colors duration-150"
            >
              Studio
            </button>
            <a
              href={ARTIST_LINKS.youtubeChannel}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-primary transition-colors duration-150"
            >
              YouTube
            </a>
          </div>
        </footer>
      </main>

      {/* Single persistent, visible YouTube IFrame Player API host */}
      <YouTubePlayerViewport
        track={currentTrack}
        visible={showYouTubeViewport}
        theaterOpen={theaterOpen}
        theaterSlotEl={theaterVideoSlot}
        onExpandTheater={handleOpenTheater}
        onCloseDock={handleCloseYouTubeDock}
      />

      <PlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        isBuffering={isBuffering}
        isPlayable={currentIsPlayable}
        playbackSource={playbackSource}
        errorMessage={errorMessage}
        elapsedSeconds={elapsedSeconds}
        durationSeconds={durationSeconds}
        volume={playback.volume}
        muted={playback.muted}
        shuffle={shuffle}
        repeat={repeat}
        isFavorite={isFavorite}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={advanceNext}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onToggleShuffle={() => setShuffle((prev) => !prev)}
        onToggleRepeat={() => setRepeat((prev) => !prev)}
        onToggleFavorite={handleToggleFavorite}
        onOpenTheater={handleOpenTheater}
      />

      <TheaterModal
        open={theaterOpen}
        track={currentTrack}
        isPlaying={isPlaying}
        isBuffering={isBuffering}
        isPlayable={currentIsPlayable}
        playbackSource={playbackSource}
        errorMessage={errorMessage}
        elapsedSeconds={elapsedSeconds}
        durationSeconds={durationSeconds}
        isFavorite={isFavorite}
        onVideoSlotChange={handleVideoSlotChange}
        onClose={handleCloseTheater}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={advanceNext}
        onSeek={handleSeek}
        onToggleFavorite={handleToggleFavorite}
      />
    </div>
  );
}
