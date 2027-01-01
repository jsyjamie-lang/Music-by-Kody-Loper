import { ArrowRight, ExternalLink, Pause, Play, Radio, Youtube } from 'lucide-react';
import { ARTIST_LINKS, ASSETS, type Album, type Track } from '../data/catalog';
import { CoverImage } from '../components/CoverImage';
import { EqualizerBars } from '../components/EqualizerBars';
import type { PageRoute } from '../components/Header';

interface HomePageProps {
  tracks: Track[];
  albums: Album[];
  currentTrack: Track;
  isPlaying: boolean;
  onPlayTrack: (trackId: string) => void;
  onNavigate: (page: PageRoute) => void;
}

export function HomePage({
  tracks,
  albums,
  currentTrack,
  isPlaying,
  onPlayTrack,
  onNavigate,
}: HomePageProps) {
  const featuredAlbums = albums.filter((a) => a.featured);
  const essentialTracks = tracks.filter((t) => t.featured);
  const latestYouTubeTracks = tracks.filter((t) => t.isFromYouTube).slice(0, 3);
  const isNothingsWrongPlaying = isPlaying && currentTrack.id === 'nothings-wrong';

  return (
    <div className="flex flex-col">
      {/* Atmospheric Stage Hero */}
      <section className="relative overflow-hidden bg-surface-container-lowest border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 sm:py-14 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center gap-6 z-10">
            <div className="inline-flex items-center gap-2 self-start font-mono text-xs text-secondary tracking-wide tabular-nums">
              <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Latest Release · 2026</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[64px] font-bold leading-[1.06] text-on-surface uppercase tracking-tight text-balance">
              Songs From The Late-Night Stage
            </h1>

            <p className="font-body text-base sm:text-lg leading-relaxed text-on-surface-variant max-w-prose text-pretty">
              Emotional country storytelling, dark pop, alternative rap, and instrumental visualizers written and recorded by Kody Loper.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onPlayTrack('nothings-wrong')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-primary-container text-on-primary-container font-label text-sm font-semibold hover:bg-primary hover:text-on-primary transition-colors duration-150 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {isNothingsWrongPlaying ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Pause Featured Track</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Play Featured Track</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('all-songs')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-surface-container-high text-on-surface border border-outline-variant font-label text-sm font-semibold hover:bg-surface-container-highest transition-colors duration-150 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>Explore All Songs</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-xl overflow-hidden bg-surface-container shadow-2xl border border-outline-variant flex flex-col justify-between">
              <CoverImage
                src={ASSETS.heroStage}
                alt="Kody Loper performing with acoustic guitar in warm terracotta studio light"
                label="Kody Loper Live Stage"
                className="w-full aspect-video lg:flex-1 lg:min-h-[280px]"
              />
              <div className="p-5 sm:p-6 bg-surface-container flex items-center justify-between gap-4">
                <div className="flex flex-col gap-1 min-w-0">
                  <span className="font-mono text-xs text-primary tracking-wide">
                    Now Featured
                  </span>
                  <h2 className="font-title text-lg sm:text-xl font-semibold text-on-surface truncate">
                    Nothing&apos;s Wrong — Original Country Song
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onPlayTrack('nothings-wrong')}
                  aria-label={isNothingsWrongPlaying ? "Pause Nothing's Wrong" : "Play Nothing's Wrong"}
                  className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary transition-colors duration-150 shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {isNothingsWrongPlaying ? (
                    <Pause className="w-5 h-5 fill-current" />
                  ) : (
                    <Play className="w-5 h-5 fill-current translate-x-[1px]" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Albums Shelf */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-3xl sm:text-[34px] font-semibold text-on-surface tracking-tight">
              Featured Collections
            </h2>
            <p className="font-body text-sm text-on-surface-variant">
              Curated EPs, acoustic sessions, and playlists from the catalog.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('albums')}
            className="font-label text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
          >
            <span>View All Albums</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {featuredAlbums.map((album) => {
            const leadTrackId = album.trackIds[0];
            const isAlbumPlaying = isPlaying && album.trackIds.includes(currentTrack.id);

            return (
              <article
                key={album.id}
                className="bg-surface-container rounded-lg p-5 shadow-lg border border-outline-variant/60 flex flex-col gap-4 h-full group hover:border-outline transition-colors duration-150"
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(leadTrackId)}
                  aria-label={`Play ${album.title}`}
                  className="relative block w-full rounded-md overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <CoverImage
                    src={album.cover}
                    alt={`${album.title} album cover`}
                    zoom={album.coverZoom}
                    label={album.title}
                    className="aspect-square w-full rounded-md"
                  />
                </button>

                <header className="flex flex-col gap-1">
                  <h3 className="font-title text-xl font-semibold text-on-surface">
                    {album.title}
                  </h3>
                  <p className="font-mono text-xs text-on-surface-variant tabular-nums">
                    {album.era} · {album.genreTag}
                  </p>
                </header>

                <p className="font-body text-sm leading-relaxed text-on-surface-variant flex-1">
                  {album.shortDescription}
                </p>

                <footer className="pt-1 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onPlayTrack(leadTrackId)}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                      isAlbumPlaying
                        ? 'bg-primary-container text-on-primary-container'
                        : 'bg-surface-container-high text-on-surface hover:bg-primary-container hover:text-on-primary-container'
                    }`}
                  >
                    {isAlbumPlaying ? (
                      <>
                        <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                        <span>Pause Release</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        <span>Play Release</span>
                      </>
                    )}
                  </button>

                  <span className="font-mono text-xs text-outline tabular-nums whitespace-nowrap">
                    {album.trackIds.length} {album.trackIds.length === 1 ? 'track' : 'tracks'}
                  </span>
                </footer>
              </article>
            );
          })}
        </div>
      </section>

      {/* Automatically Synced Latest Uploads */}
      {latestYouTubeTracks.length > 0 ? (
        <section className="max-w-7xl w-full mx-auto px-4 sm:px-8 pb-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-2xl sm:text-[30px] font-semibold text-on-surface tracking-tight">
                Latest From YouTube
              </h2>
              <p className="font-body text-sm text-on-surface-variant">
                New uploads from {ARTIST_LINKS.channelHandle} appear here automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('all-songs')}
              className="font-label text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
            >
              <span>See All {tracks.length} Songs</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {latestYouTubeTracks.map((track) => {
              const isCurrent = currentTrack.id === track.id;
              const isRowPlaying = isCurrent && isPlaying;
              return (
                <article
                  key={track.id}
                  className="bg-surface-container rounded-lg p-4 border border-outline-variant/60 hover:border-outline transition-colors duration-150 flex flex-col gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track.id)}
                    aria-label={`Play ${track.title}`}
                    className="block w-full rounded-md overflow-hidden"
                  >
                    <CoverImage
                      src={track.cover}
                      alt={track.title}
                      label={track.title}
                      className="w-full aspect-video rounded-md"
                    />
                  </button>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <span className="font-mono text-[11px] text-secondary tabular-nums">
                        {track.genreLabel} · {track.year}
                      </span>
                      <h3 className="font-title text-base font-semibold text-on-surface truncate">
                        {track.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track.id)}
                      aria-label={isRowPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                      className={`inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0 transition-colors duration-150 ${
                        isCurrent
                          ? 'bg-primary-container text-on-primary-container'
                          : 'bg-surface-container-high text-on-surface hover:bg-primary-container hover:text-on-primary-container'
                      }`}
                    >
                      {isRowPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Essential Tracks & YouTube Channel Strip */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-8 pb-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-headline text-2xl sm:text-[34px] font-semibold text-on-surface tracking-tight">
              Start Here — Essential Tracks
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('all-songs')}
              className="font-label text-sm font-semibold text-primary hover:underline whitespace-nowrap"
            >
              Full Catalog
            </button>
          </div>

          <ul className="divide-y divide-outline-variant bg-surface-container rounded-lg border border-outline-variant/60 px-4 sm:px-6 flex-1">
            {essentialTracks.map((track, idx) => {
              const isCurrent = currentTrack.id === track.id;
              const isRowPlaying = isCurrent && isPlaying;

              return (
                <li
                  key={track.id}
                  onClick={() => onPlayTrack(track.id)}
                  className="py-4 flex items-center justify-between gap-4 cursor-pointer group"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="w-6 flex items-center justify-center shrink-0">
                      {isCurrent ? (
                        <EqualizerBars active={isRowPlaying} />
                      ) : (
                        <span className="font-mono text-xs text-outline tabular-nums">
                          {`0${idx + 1}`}
                        </span>
                      )}
                    </span>

                    <div className="flex flex-col min-w-0">
                      <span
                        className={`font-title text-base font-semibold truncate transition-colors duration-150 ${
                          isCurrent ? 'text-primary' : 'text-on-surface group-hover:text-primary'
                        }`}
                      >
                        {track.title}
                      </span>
                      <span className="font-body text-sm text-on-surface-variant truncate">
                        {track.subtitle}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                    <span className="font-mono text-xs sm:text-[13px] text-on-surface-variant tabular-nums">
                      {track.isFromYouTube ? 'Video' : track.duration}
                    </span>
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
                          : 'bg-surface-container-high text-on-surface group-hover:bg-primary-container group-hover:text-on-primary-container'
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
        </div>

        {/* Official YouTube Channel Card */}
        <aside className="lg:col-span-4 flex flex-col justify-between bg-surface-container rounded-lg p-6 shadow-lg border border-outline-variant gap-6">
          <div className="flex flex-col gap-3">
            <span className="font-mono text-xs text-secondary tracking-wide">
              Auto-Synced Channel
            </span>
            <h3 className="font-headline text-2xl font-medium text-on-surface tracking-tight">
              Linked to {ARTIST_LINKS.channelHandle}
            </h3>
            <p className="font-body text-sm leading-relaxed text-on-surface-variant text-pretty">
              Every new song uploaded to {ARTIST_LINKS.channelHandle} is pulled in automatically and ready to watch or play right here on the site.
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <a
              href={ARTIST_LINKS.youtubeChannel}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-primary-container text-on-primary-container font-label text-sm font-semibold hover:bg-primary hover:text-on-primary transition-colors duration-150 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Open YouTube Channel</span>
            </a>
            <a
              href={ARTIST_LINKS.youtubeMusic}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-surface-container-high text-on-surface border border-outline-variant font-label text-sm font-medium hover:bg-surface-container-highest transition-colors duration-150 whitespace-nowrap"
            >
              <Youtube className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span>YouTube Music</span>
            </a>
          </div>
        </aside>
      </section>
    </div>
  );
}
