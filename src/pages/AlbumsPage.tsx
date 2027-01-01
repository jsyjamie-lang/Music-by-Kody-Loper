import { Pause, Play } from 'lucide-react';
import type { Album, Track } from '../data/catalog';
import { CoverImage } from '../components/CoverImage';
import { EqualizerBars } from '../components/EqualizerBars';

interface AlbumsPageProps {
  tracks: Track[];
  albums: Album[];
  currentTrack: Track;
  isPlaying: boolean;
  onPlayTrack: (trackId: string) => void;
}

export function AlbumsPage({
  tracks,
  albums,
  currentTrack,
  isPlaying,
  onPlayTrack,
}: AlbumsPageProps) {
  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-10 sm:py-12 flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <span className="font-mono text-xs text-secondary tracking-wide tabular-nums">
          EPs, Sessions &amp; Collections
        </span>
        <h1 className="font-display text-4xl sm:text-[44px] font-semibold text-on-surface uppercase tracking-tight leading-tight">
          Albums
        </h1>
        <p className="font-body text-base text-on-surface-variant max-w-prose text-pretty">
          Explore Kody Loper&apos;s releases grouped by era and sound—from intimate country storytelling to dark pop and instrumental studio works.
        </p>
      </header>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8 items-stretch">
        {albums.map((album) => {
          const albumTracks = album.trackIds
            .map((id) => tracks.find((t) => t.id === id))
            .filter((t): t is Track => Boolean(t));
          const leadTrack = albumTracks[0];
          const isAlbumPlaying = isPlaying && album.trackIds.includes(currentTrack.id);

          return (
            <article
              key={album.id}
              className="bg-surface-container rounded-lg p-5 sm:p-6 shadow-lg border border-outline-variant flex flex-col gap-6"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 sm:gap-6 items-center">
                <button
                  type="button"
                  onClick={() => leadTrack && onPlayTrack(leadTrack.id)}
                  aria-label={`Play ${album.title}`}
                  className="sm:col-span-5 rounded-md overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <CoverImage
                    src={album.cover}
                    alt={`${album.title} cover art`}
                    zoom={album.coverZoom}
                    label={album.title}
                    className="aspect-square w-full rounded-md"
                  />
                </button>

                <div className="sm:col-span-7 flex flex-col gap-2">
                  <span className="font-mono text-xs text-primary tabular-nums">
                    {album.era} · {album.genreTag}
                  </span>
                  <h2 className="font-headline text-3xl sm:text-[34px] font-semibold leading-tight text-on-surface">
                    {album.id === 'dead-space-ep' ? 'Dead Space (EP)' : album.title}
                  </h2>
                  <p className="font-body text-sm leading-relaxed text-on-surface-variant text-pretty">
                    {album.description}
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => leadTrack && onPlayTrack(leadTrack.id)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-container text-on-primary-container font-label text-sm font-semibold hover:bg-primary hover:text-on-primary transition-colors duration-150 whitespace-nowrap"
                    >
                      {isAlbumPlaying ? (
                        <>
                          <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                          <span>Pause Album</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                          <span>Play Album</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <ul className="divide-y divide-outline-variant border-t border-outline-variant pt-1 mt-auto">
                {albumTracks.map((track, idx) => {
                  const isCurrent = currentTrack.id === track.id;
                  const isRowPlaying = isCurrent && isPlaying;
                  const displayTitle =
                    track.id === 'war-inside-your-head'
                      ? `${track.title} (feat. Master Lexicon)`
                      : track.id === 'waltz-of-day'
                        ? `${track.title} (Official Instrumental Visualizer)`
                        : track.title;

                  return (
                    <li key={track.id}>
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track.id)}
                        className={`w-full py-2.5 px-2 -mx-2 rounded-md flex items-center justify-between gap-4 text-left transition-colors duration-150 ${
                          isCurrent
                            ? 'text-primary bg-surface-container-high/70'
                            : 'text-on-surface hover:bg-surface-container-high/50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0 font-body text-sm">
                          {isCurrent ? (
                            <EqualizerBars active={isRowPlaying} />
                          ) : (
                            <span className="font-mono text-xs text-outline tabular-nums w-5 shrink-0">
                              {`0${idx + 1}.`}
                            </span>
                          )}
                          <span className="truncate">{displayTitle}</span>
                        </span>
                        <span className="font-mono text-xs text-on-surface-variant tabular-nums shrink-0">
                          {track.isFromYouTube ? 'Video' : track.duration}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </section>
    </div>
  );
}
