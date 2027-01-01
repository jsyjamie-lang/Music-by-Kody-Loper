import { useState } from 'react';
import { AudioLines, Menu, X, Youtube } from 'lucide-react';
import { ARTIST_LINKS } from '../data/catalog';

export type PageRoute = 'home' | 'all-songs' | 'albums' | 'about' | 'studio';

interface HeaderProps {
  activePage: PageRoute;
  onNavigate: (page: PageRoute) => void;
}

const NAV_ITEMS: { id: PageRoute; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'all-songs', label: 'All Songs' },
  { id: 'albums', label: 'Albums' },
  { id: 'about', label: 'About the Artist' },
  { id: 'studio', label: 'Studio' },
];

export function Header({ activePage, onNavigate }: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelect = (page: PageRoute) => {
    onNavigate(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-30 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 md:h-20 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand mark */}
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="flex items-center gap-2.5 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-sm whitespace-nowrap shrink-0"
        >
          <span className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-primary-container text-on-primary-container transition-transform duration-150 ease-out group-hover:scale-105">
            <AudioLines className="w-5 h-5" aria-hidden="true" />
          </span>
          <span className="font-headline text-xl sm:text-2xl font-medium tracking-tight text-on-surface group-hover:text-primary transition-colors duration-150">
            Music by Kody Loper
          </span>
        </button>

        {/* Zone 2: Desktop Navigation */}
        <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`font-label text-sm font-semibold pb-1 border-b-2 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary ${
                  isActive
                    ? 'text-primary border-primary'
                    : 'text-on-surface-variant border-transparent hover:text-on-surface'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Channel Link + Mobile Menu Button */}
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={ARTIST_LINKS.youtubeChannel}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface-container-high text-secondary border border-outline-variant font-label text-xs font-medium hover:bg-surface-container-highest transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Youtube className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{ARTIST_LINKS.channelHandle}</span>
          </a>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors duration-150"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen ? (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden bg-surface-container-low border-t border-outline-variant px-4 py-3 flex flex-col gap-1"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full text-left px-4 py-3 rounded-lg font-label text-sm font-semibold transition-colors duration-150 ${
                  isActive
                    ? 'bg-surface-container-high text-primary'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <a
            href={ARTIST_LINKS.youtubeChannel}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-surface-container-high text-secondary border border-outline-variant font-label text-xs font-medium"
          >
            <Youtube className="w-4 h-4" aria-hidden="true" />
            <span>{ARTIST_LINKS.channelHandle}</span>
          </a>
        </nav>
      ) : null}
    </header>
  );
}
