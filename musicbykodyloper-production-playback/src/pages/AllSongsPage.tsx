import { useMemo, useState } from 'react';
import { Heart, Pause, Play, RefreshCw, Search, Youtube } from 'lucide-react';
import { GENRE_FILTERS, type GenreFilter, type Track } from '../data/catalog';
import { CoverImage } from '../components/CoverImage';
import { EqualizerBars } from '../components/EqualizerBars';

interface AllSongsPageProps {
  tracks: Track[];
  currentTrack: Track;
  isPlaying: boolean;
  favorites: string[];
  isSyncing: boolean;
  newTracksCount: number;
  onRefresh: () => void;
  onPlayTrack: (trackId: string) => void;
  onToggleFavorite: (trackId: string) => void;
}

export function AllSongsPage({
  tracks,
  currentTrack,
  isPlaying,
  favorites,
  isSyncing,
  newTracksCount,
  onRefresh,
  onPlayTrack,
  onToggleFavorite,
}: AllSongsPageProps) {
  const [activeGenre, setActiveGenre] = useState<GenreFilter>('All');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTracks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return tracks.filter((track) => {
      if (activeGenre !== 'All' && track.genre !== activeGenre) return false;
      if (showFavoritesOnly && !favorites.includes(track.id)) return false;
      if (!query) return true;
      return (
        track.title.toLowerCase().includes(query) ||
        track.album.toLowerCase().includes(query) ||
        track.genreLabel.toLowerCase().includes(query)
      );
    });
  }, [tracks, activeGenre, showFavoritesOnly, favorites, searchQuery]);

  const handlePlayAll = () => {
    const target = filteredTracks[0] ?? tracks[0];
    if (target) onPlayTrack(target.id);
  };

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-10 sm:py-12 flex flex-col gap-8">
      {/* Page Header + Filter Controls */}
      <section className="flex flex-col gap-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-xs text-secondary tracking-wide tabular-nums">
              Complete Discography · {tracks.length} Tracks
              {newTracksCount > 0 ? ` · ${newTracksCount} Auto-Synced` : ''}
            </span>
            <h1 className="font-display text-4xl sm:text-[44px] font-semibold text-on-surface uppercase tracking-tight leading-tight">
              All Songs
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-surface-container-high text-on-surface border border-outline-variant font-label text-sm font-medium hover:bg-surface-container-highest transition-colors duration-150 whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isSyncing ? 'Syncing…' : 'Sync YouTube'}</span>
            </button>

            <button
              type="button"
              onClick={handlePlayAll}
              disabled={filteredTracks.length === 0}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-primary-container text-on-primary-container font-label text-sm font-semibold hover:bg-primary hover:text-on-primary transition-colors duration-150 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Play All Tracks</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Interactive Genre Filter Buttons */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter songs by genre">
            {GENRE_FILTERS.map((filter) => {
              const selected = activeGenre === filter.value && !showFavoritesOnly;
              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => {
                    setActiveGenre(filter.value);
                    setShowFavoritesOnly(false);
                  }}
                  aria-pressed={selected}
                  className={`px-4 py-2 rounded-full font-label text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    selected
                      ? 'bg-secondary-container text-on-secondary-container border border-secondary-container'
                      : 'bg-surface-container-high text-on-surface-variant border border-outline-variant hover:bg-surface-container-highest hover:text-on-surface'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowFavoritesOnly((prev) => !prev)}
              aria-pressed={showFavoritesOnly}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full font-label text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                showFavoritesOnly
                  ? 'bg-primary-container text-on-primary-container border border-primary-container'
                  : 'bg-surface-container-high text-on-surface-variant border border-outline-variant hover:bg-surface-container-highest hover:text-on-surface'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${showFavoritesOnly ? 'fill-current' : ''}`} aria-hidden="true" />
              <span>Saved ({favorites.length})</span>
            </button>
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-64">
            <Search
              className="w-4 h-4 text-outline absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search songs or albums..."
              aria-label="Search songs or albums"
              className="w-full pl-10 pr-4 py-2 rounded-full bg-surface-container border border-outline-variant text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary transition-colors duration-150"
            />
          </div>
        </div>
      </section>

      {/* Tracklist Table Container */}
      <section className="bg-surface-container rounded-lg border border-outline-variant overflow-hidden shadow-lg">
        <div className="hidden md:grid px-6 py-3.5 border-b border-outline-variant grid-cols-12 gap-4 text-outline font-mono text-xs tracking-wide">
          <div className="col-span-1">#</div>
          <div className="col-span-5">Title</div>
          <div className="col-span-3">Genre / Release</div>
          <div className="col-span-1 text-right">Time</div>
          <div className="col-span-2 text-right">Listen</div>
        </div>

        {filteredTracks.length === 0 ? (
          <div className="px-6 py-14 text-center flex flex-col items-center gap-3">
            <p className="font-title text-lg font-semibold text-on-surface">
              No tracks match your filter
            </p>
            <p className="font-body text-sm text-on-surface-variant max-w-sm">
              {showFavoritesOnly
                ? 'Tap the heart icon on any song to save it to your listening list.'
                : 'Try clearing your search or selecting another genre.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveGenre('All');
                setShowFavoritesOnly(false);
                setSearchQuery('');
              }}
              className="mt-1 px-5 py-2 rounded-full bg-surface-container-high text-on-surface border border-outline-variant font-label text-xs font-medium hover:bg-surface-container-highest transition-colors duration-150"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {filteredTracks.map((track) => {
              const isCurrent = currentTrack.id === track.id;
              const isRowPlaying = isCurrent && isPlaying;
              const isFav = favorites.includes(track.id);

              return (
                <li
                  key={track.id}
                  onClick={() => onPlayTrack(track.id)}
                  className={`px-4 sm:px-6 py-4 grid grid-cols-12 gap-3 sm:gap-4 items-center cursor-pointer transition-colors duration-150 ${
                    isCurrent ? 'bg-surface-container-high/80' : 'hover:bg-surface-container-high/60'
                  }`}
                >
                  <div className="col-span-1 hidden md:flex items-center">
                    {isCurrent ? (
                      <EqualizerBars active={isRowPlaying} />
                    ) : (
                      <span className="font-mono text-xs text-outline tabular-nums">
                        {track.num}
                      </span>
                    )}
                  </div>

                  <div className="col-span-8 md:col-span-5 flex items-center gap-3.5 min-w-0">
                    <CoverImage
                      src={track.cover}
                      alt={`${track.album} artwork`}
                      zoom={track.coverZoom}
                      label={track.title}
                      className="w-11 h-11 rounded-sm shrink-0"
                    />
                    <div className="flex flex-col min-w-0">
                      <span
                        className={`font-title text-sm sm:text-base font-semibold truncate ${
                          isCurrent ? 'text-primary' : 'text-on-surface'
                        }`}
                      >
                        {track.title}
                      </span>
                      <span className="font-body text-xs sm:text-sm text-on-surface-variant truncate">
                        {track.album}
                        {track.isFromYouTube ? (
                          <span className="text-secondary"> · From YouTube</span>
                        ) : null}
                        <span className="md:hidden"> · {track.genreLabel}</span>
                      </span>
                    </div>
                  </div>

                  <div className="hidden md:flex col-span-3 items-center gap-2 text-xs text-on-surface-variant font-mono tabular-nums">
                    <span>{track.genreLabel}</span>
                    <span className="text-outline" aria-hidden="true">·</span>
                    <span className="text-outline">{track.year}</span>
                  </div>

                  <div className="hidden md:block col-span-1 text-right font-mono text-[13px] text-on-surface-variant tabular-nums">
                    {track.isFromYouTube ? 'Video' : track.duration}
                  </div>

                  <div className="col-span-4 md:col-span-2 flex items-center justify-end gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(track.id);
                      }}
                      aria-label={isFav ? `Remove ${track.title} from saved` : `Save ${track.title}`}
                      aria-pressed={isFav}
                      className={`inline-flex items-center justify-center w-9 h-9 rounded-full transition-colors duration-150 ${
                        isFav
                          ? 'text-primary bg-surface-container-highest'
                          : 'text-outline hover:text-on-surface hover:bg-surface-container-highest'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>

                    <a
                      href={track.youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Watch ${track.title} on YouTube`}
                      className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-highest text-on-surface-variant hover:text-on-surface transition-colors duration-150"
                    >
                      <Youtube className="w-4 h-4" />
                    </a>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayTrack(track.id);
                      }}
                      aria-label={isRowPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                      className={`inline-flex items-center justify-center w-9 h-9 rounded-full transition-colors duration-150 ${
                        isCurrent
                          ? 'bg-primary-container text-on-primary-container'
                          : 'bg-primary-container/90 text-on-primary-container hover:bg-primary hover:text-on-primary'
                      }`}
                    >
                      {isRowPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
