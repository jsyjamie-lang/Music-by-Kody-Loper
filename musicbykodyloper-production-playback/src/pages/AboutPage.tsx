import { Library, Youtube } from 'lucide-react';
import { ARTIST_LINKS, ASSETS } from '../data/catalog';
import { CoverImage } from '../components/CoverImage';
import type { PageRoute } from '../components/Header';

interface AboutPageProps {
  onNavigate: (page: PageRoute) => void;
}

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-10 sm:py-12 flex flex-col gap-12">
      {/* Artist Bio Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-5 flex">
          <div className="w-full rounded-xl overflow-hidden bg-surface-container border border-outline-variant shadow-2xl">
            <CoverImage
              src={ASSETS.artistPortrait}
              alt="Portrait of Kody Loper"
              label="Kody Loper"
              className="w-full aspect-[3/4] lg:h-full"
              imgClassName="object-[15%_20%]"
            />
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-center gap-6">
          <div className="flex flex-col gap-2">
            <span className="font-mono text-xs text-secondary tracking-wide">
              Singer-Songwriter &amp; Producer
            </span>
            <h1 className="font-display text-4xl sm:text-[44px] font-semibold text-on-surface uppercase tracking-tight leading-tight">
              About Kody Loper
            </h1>
          </div>

          <p className="font-body text-base leading-relaxed text-on-surface max-w-prose text-pretty">
            Kody Loper writes songs that refuse to stay in one lane—bridging emotional country storytelling, dark pop, alternative rap, and theatrical drama. Every release begins with a candid lyric or late-night studio sketch and grows into a distinct sonic world.
          </p>

          <p className="font-body text-base leading-relaxed text-on-surface-variant max-w-prose text-pretty">
            From the acoustic vulnerability of &ldquo;Nothing&apos;s Wrong&rdquo; and &ldquo;Wild and Gone&rdquo; to the stark synth tension of &ldquo;Dead Space&rdquo; and the instrumental sweep of &ldquo;Waltz of Day,&rdquo; his catalog is built for listeners who care about story, atmosphere, and unexpected turns.
          </p>

          {/* Sound & Craft Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="bg-surface-container rounded-lg p-5 border border-outline-variant flex flex-col gap-1.5">
              <span className="font-mono text-xs text-primary tracking-wide">
                Signature Sound
              </span>
              <h2 className="font-title text-xl font-semibold text-on-surface">
                Genre-Crossing Craft
              </h2>
              <p className="font-body text-sm leading-relaxed text-on-surface-variant">
                Country acoustic roots meets dark pop production and alt-rap cadence.
              </p>
            </div>

            <div className="bg-surface-container rounded-lg p-5 border border-outline-variant flex flex-col gap-1.5">
              <span className="font-mono text-xs text-primary tracking-wide">
                Official Channel
              </span>
              <h2 className="font-title text-xl font-semibold text-on-surface">
                {ARTIST_LINKS.channelHandle}
              </h2>
              <p className="font-body text-sm leading-relaxed text-on-surface-variant">
                Lyric videos, official visualizers, and acoustic shorts on YouTube.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href={ARTIST_LINKS.youtubeChannel}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-primary-container text-on-primary-container font-label text-sm font-semibold hover:bg-primary hover:text-on-primary transition-colors duration-150 whitespace-nowrap"
            >
              <Youtube className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Visit YouTube Profile</span>
            </a>

            <button
              type="button"
              onClick={() => onNavigate('all-songs')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-surface-container-high text-on-surface border border-outline-variant font-label text-sm font-semibold hover:bg-surface-container-highest transition-colors duration-150 whitespace-nowrap"
            >
              <span>Listen to All Songs</span>
            </button>
          </div>
        </div>
      </section>

      {/* Streaming Banner */}
      <section className="bg-surface-container rounded-lg p-6 border border-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex flex-col gap-1.5 max-w-2xl">
          <span className="font-mono text-xs text-secondary tracking-wide">
            Streaming Catalog
          </span>
          <h2 className="font-headline text-2xl font-medium text-on-surface tracking-tight">
            Follow New Releases on YouTube Music
          </h2>
          <p className="font-body text-sm leading-relaxed text-on-surface-variant text-pretty">
            Catch every official single, instrumental visualizer, and late-night session directly on {ARTIST_LINKS.channelHandle} across YouTube and YouTube Music.
          </p>
        </div>

        <a
          href={ARTIST_LINKS.youtubeMusic}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-surface-container-high text-on-surface border border-outline-variant font-label text-sm font-semibold hover:bg-surface-container-highest transition-colors duration-150 self-start md:self-auto shrink-0 whitespace-nowrap"
        >
          <Library className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <span>YouTube Music</span>
        </a>
      </section>
    </div>
  );
}
