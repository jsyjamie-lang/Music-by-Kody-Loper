import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from './audio/engine';
import { Header, type PageRoute } from './components/Header';
import { PlayerBar } from './components/PlayerBar';
import { TheaterModal } from './components/TheaterModal';
import { ARTIST_LINKS, TRACKS } from './data/catalog';
import { AboutPage } from './pages/AboutPage';
import { AlbumsPage } from './pages/AlbumsPage';
import { AllSongsPage } from './pages/AllSongsPage';
import { HomePage } from './pages/HomePage';

const FAVORITES_KEY = 'kody-loper-favorites-v1';

const ROUTE_TO_HASH: Record<PageRoute, string> = {
  home: '#home',
  'all-songs': '#songs',
  albums: '#albums',
  about: '#about',
};

function readInitialRoute(): PageRoute {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash.toLowerCase();
  if (hash === '#songs' || hash === '#all-songs') return 'all-songs';
  if (hash === '#albums') return 'albums';
  if (hash === '#about') return 'about';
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
  const [activePage, setActivePage] = useState<PageRoute>(readInitialRoute);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(36);
  const [volume, setVolume] = useState<number>(0.6);
  const [muted, setMuted] = useState<boolean>(false);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<boolean>(false);
  const [theaterOpen, setTheaterOpen] = useState<boolean>(false);
  const [favorites, setFavorites] = useState<string[]>(readInitialFavorites);

  const currentTrack = TRACKS[currentIndex] ?? TRACKS[0];
  const timerRef = useRef<number | null>(null);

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

  // Sync volume & mute state with audio engine
  useEffect(() => {
    audioEngine.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    audioEngine.setMuted(muted);
  }, [muted]);

  const advanceNext = useCallback(() => {
    setCurrentIndex((prev) => {
      if (shuffle && TRACKS.length > 1) {
        let next = prev;
        while (next === prev) {
          next = Math.floor(Math.random() * TRACKS.length);
        }
        return next;
      }
      return (prev + 1) % TRACKS.length;
    });
    setElapsedSeconds(0);
  }, [shuffle]);

  const handlePrev = useCallback(() => {
    if (elapsedSeconds > 4) {
      setElapsedSeconds(0);
      return;
    }
    setCurrentIndex((prev) => (prev - 1 + TRACKS.length) % TRACKS.length);
    setElapsedSeconds(0);
  }, [elapsedSeconds]);

  // Start / stop Web Audio engine & elapsed timer whenever playing state or track changes
  useEffect(() => {
    if (isPlaying) {
      audioEngine.start(currentTrack);
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => {
          if (prev + 1 >= currentTrack.seconds) {
            if (repeat) return 0;
            // Defer track advance outside state updater cleanly
            window.setTimeout(advanceNext, 0);
            return 0;
          }
          return prev + 1;
        });
      }, 1000);
    } else {
      audioEngine.stop();
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPlaying, currentTrack, repeat, advanceNext]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => audioEngine.stop();
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, []);

  const handlePlayTrack = useCallback(
    (trackId: string) => {
      const idx = TRACKS.findIndex((t) => t.id === trackId);
      if (idx === -1) return;
      if (idx === currentIndex) {
        setIsPlaying((prev) => !prev);
      } else {
        setCurrentIndex(idx);
        setElapsedSeconds(0);
        setIsPlaying(true);
      }
    },
    [currentIndex],
  );

  const handleToggleFavorite = useCallback((trackId: string) => {
    setFavorites((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId],
    );
  }, []);

  const handleVolumeChange = useCallback((nextVal: number) => {
    setVolume(nextVal);
    if (nextVal > 0) setMuted(false);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Header activePage={activePage} onNavigate={handleNavigate} />

      <main className="flex-1 pb-24 md:pb-28">
        {activePage === 'home' ? (
          <HomePage
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
            onNavigate={handleNavigate}
          />
        ) : null}

        {activePage === 'all-songs' ? (
          <AllSongsPage
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            favorites={favorites}
            onPlayTrack={handlePlayTrack}
            onToggleFavorite={handleToggleFavorite}
          />
        ) : null}

        {activePage === 'albums' ? (
          <AlbumsPage
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
          />
        ) : null}

        {activePage === 'about' ? <AboutPage onNavigate={handleNavigate} /> : null}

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

      <PlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        elapsedSeconds={elapsedSeconds}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeat={repeat}
        isFavorite={isFavorite}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={advanceNext}
        onSeek={setElapsedSeconds}
        onVolumeChange={handleVolumeChange}
        onToggleMute={() => setMuted((prev) => !prev)}
        onToggleShuffle={() => setShuffle((prev) => !prev)}
        onToggleRepeat={() => setRepeat((prev) => !prev)}
        onToggleFavorite={handleToggleFavorite}
        onOpenTheater={() => setTheaterOpen(true)}
      />

      <TheaterModal
        open={theaterOpen}
        track={currentTrack}
        isPlaying={isPlaying}
        elapsedSeconds={elapsedSeconds}
        isFavorite={isFavorite}
        onClose={() => setTheaterOpen(false)}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={advanceNext}
        onSeek={setElapsedSeconds}
        onToggleFavorite={handleToggleFavorite}
      />
    </div>
  );
}
