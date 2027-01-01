import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MediaEngine, getMediaSource, initialPlayback } from './audio/engine';
import { Header, type PageRoute } from './components/Header';
import { PlayerBar } from './components/PlayerBar';
import { TheaterModal } from './components/TheaterModal';
import { ARTIST_LINKS, type Track } from './data/catalog';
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

export default function App() {
  const { tracks, albums, isSyncing, newTracksCount, refresh } = useCatalog();
  const [activePage, setActivePage] = useState<PageRoute>(readInitialRoute);
  const [currentTrackId, setCurrentTrackId] = useState<string>('nothings-wrong');
  const [playback, setPlayback] = useState(initialPlayback);
  const engineRef = useRef<MediaEngine | null>(null);
  const videoHostRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const loadedRef = useRef<{ id: string; sourceKey: string } | null>(null);
  const endedRef = useRef<() => void>(() => {});
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelKind, setPanelKind] = useState<'youtube' | 'audio' | 'none'>('none');
  const [dockHeight, setDockHeight] = useState(96);
  const isPlaying = playback.status === 'playing';
  const playPending = playback.status === 'loading' || playback.status === 'buffering';
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<boolean>(false);
  const [theaterOpen, setTheaterOpen] = useState<boolean>(false);
  const [favorites, setFavorites] = useState<string[]>(readInitialFavorites);

  const currentIndex = useMemo(() => {
    const idx = tracks.findIndex((t) => t.id === currentTrackId);
    return idx >= 0 ? idx : 0;
  }, [tracks, currentTrackId]);

  const currentTrack = tracks[currentIndex] ?? tracks[0];


  const isFavorite = useMemo(
    () => favorites.includes(currentTrack.id),
    [favorites, currentTrack.id],
  );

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

  // The video host stays mounted across navigation and theater resizing.
  useEffect(() => {
    if (!videoHostRef.current) return;
    const engine = new MediaEngine();
    engineRef.current = engine;
    engine.connect(videoHostRef.current, setPlayback, () => endedRef.current());
    return () => { engine.disconnect(); engineRef.current = null; };
  }, []);

  useEffect(() => {
    if (!dockRef.current) return;
    const measure = () => setDockHeight(dockRef.current?.offsetHeight || 96);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(dockRef.current);
    return () => observer.disconnect();
  }, []);

  const sourceKey = (track: Track) => {
    const source = getMediaSource(track);
    return source ? `${source.kind}:${source.value}` : 'none';
  };

  const selectTrack = useCallback((track: Track, autoplay: boolean, expand = false) => {
    const source = getMediaSource(track);
    if (source?.kind === 'youtube' && readInitialRoute() === 'studio') handleNavigate('home');
    setCurrentTrackId(track.id);
    setPanelKind(source?.kind ?? 'none');
    setPanelOpen(source?.kind !== 'audio' || expand);
    if (expand) setTheaterOpen(true);
    loadedRef.current = { id: track.id, sourceKey: sourceKey(track) };
    engineRef.current?.load(source, autoplay);
  }, [handleNavigate]);

  const closePanel = useCallback(() => {
    engineRef.current?.reset();
    loadedRef.current = null;
    setPanelOpen(false);
    setPanelKind('none');
    setTheaterOpen(false);
  }, []);

  // The private Studio can open dialogs that cover the player. Stop YouTube
  // playback before entering it; never run an invisible video behind a dialog.
  useEffect(() => {
    if (activePage === 'studio' && panelKind === 'youtube') closePanel();
  }, [activePage, panelKind, closePanel]);

  useEffect(() => {
    if (panelKind === 'audio' && playback.message && ['error', 'paused'].includes(playback.status)) setPanelOpen(true);
  }, [panelKind, playback.message, playback.status]);

  useEffect(() => {
    if (loadedRef.current && loadedRef.current.id !== currentTrack.id) closePanel();
  }, [currentTrack.id, closePanel]);

  const advanceNext = useCallback((autoplay = isPlaying || playPending, skipUnavailable = false) => {
    if (!tracks.length) return;
    const candidates = Array.from({ length: tracks.length }, (_, i) => (currentIndex + i + 1) % tracks.length)
      .filter(i => !skipUnavailable || getMediaSource(tracks[i]) !== null);
    if (!candidates.length) return;
    const distinct = candidates.filter(i => i !== currentIndex);
    const pool = distinct.length ? distinct : candidates;
    if (skipUnavailable && pool[0] === currentIndex && pool.length === 1) return;
    const nextIdx = shuffle ? pool[Math.floor(Math.random() * pool.length)] : pool[0];
    selectTrack(tracks[nextIdx], autoplay, theaterOpen);
  }, [shuffle, tracks, currentIndex, isPlaying, playPending, selectTrack, theaterOpen]);

  const handleNext = useCallback(() => advanceNext(), [advanceNext]);
  const handlePrev = useCallback(() => {
    if (!tracks.length) return;
    if (playback.seconds > 4) { engineRef.current?.seek(0); return; }
    const prevIdx = (currentIndex - 1 + tracks.length) % tracks.length;
    selectTrack(tracks[prevIdx], isPlaying || playPending, theaterOpen);
  }, [playback.seconds, tracks, currentIndex, selectTrack, isPlaying, playPending, theaterOpen]);

  useEffect(() => {
    endedRef.current = () => {
      if (repeat) { engineRef.current?.seek(0); engineRef.current?.play(); }
      else advanceNext(true, true);
    };
  }, [repeat, advanceNext]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying || playPending) { engineRef.current?.pause(); return; }
    if (loadedRef.current?.id === currentTrack.id && loadedRef.current.sourceKey === sourceKey(currentTrack) && playback.status !== 'error') {
      engineRef.current?.play();
    } else selectTrack(currentTrack, true, theaterOpen);
  }, [isPlaying, playPending, currentTrack, playback.status, selectTrack, theaterOpen]);

  const handlePlayTrack = useCallback((trackId: string) => {
    const target = tracks.find(t => t.id === trackId);
    if (!target) return;
    if (target.id === currentTrack.id) handleTogglePlay();
    else selectTrack(target, true, theaterOpen);
  }, [tracks, currentTrack.id, handleTogglePlay, selectTrack, theaterOpen]);

  const handleSeek = useCallback((seconds: number) => engineRef.current?.seek(seconds), []);
  const handleVolumeChange = useCallback((value: number) => engineRef.current?.setVolume(value), []);
  const handleToggleMute = useCallback(() => engineRef.current?.setMuted(!playback.muted), [playback.muted]);

  const handleToggleFavorite = useCallback((trackId: string) => {
    setFavorites((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId],
    );
  }, []);

  const handleOpenTheater = useCallback(() => {
    if (panelOpen && theaterOpen) { setTheaterOpen(false); return; }
    if (loadedRef.current?.id !== currentTrack.id) selectTrack(currentTrack, false, true);
    else { setPanelOpen(true); setTheaterOpen(true); }
  }, [currentTrack, panelOpen, theaterOpen, selectTrack]);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Header activePage={activePage} onNavigate={handleNavigate} />

      <main className="flex-1" style={{ paddingBottom: dockHeight + 16 }}>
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

      <div ref={dockRef} className="fixed bottom-0 inset-x-0 z-40 pointer-events-none flex flex-col items-end">
        <TheaterModal
          open={panelOpen}
          expanded={theaterOpen}
          kind={panelKind}
          videoHostRef={videoHostRef}
          track={currentTrack}
          playback={playback}
          shuffle={shuffle}
          repeat={repeat}
          onClose={closePanel}
          onResize={() => setTheaterOpen(v => !v)}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onVolumeChange={handleVolumeChange}
          onToggleMute={handleToggleMute}
          onToggleShuffle={() => setShuffle(v => !v)}
          onToggleRepeat={() => setRepeat(v => !v)}
        />
        <PlayerBar
          track={currentTrack}
          isPlaying={isPlaying}
          playPending={playPending}
          elapsedSeconds={playback.seconds}
          mediaDuration={playback.duration}
          volume={playback.volume}
          muted={playback.muted}
          shuffle={shuffle}
          repeat={repeat}
          isFavorite={isFavorite}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={handleNext}
          onSeek={handleSeek}
          onVolumeChange={handleVolumeChange}
          onToggleMute={handleToggleMute}
          onToggleShuffle={() => setShuffle(v => !v)}
          onToggleRepeat={() => setRepeat(v => !v)}
          onToggleFavorite={handleToggleFavorite}
          onOpenTheater={handleOpenTheater}
        />
      </div>
    </div>
  );
}
