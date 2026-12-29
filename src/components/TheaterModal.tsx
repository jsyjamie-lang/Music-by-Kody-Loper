import { useEffect, useState } from 'react';
import {
  ExternalLink,
  Heart,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
  Youtube,
} from 'lucide-react';
import { audioEngine } from '../audio/engine';
import { ARTIST_LINKS, formatTime, type Track } from '../data/catalog';
import { CoverImage } from './CoverImage';

interface TheaterModalProps {
  open: boolean;
  track: Track;
  isPlaying: boolean;
  elapsedSeconds: number;
  isFavorite: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onToggleFavorite: (id: string) => void;
}

const BAR_COUNT = 24;

export function TheaterModal({
  open,
  track,
  isPlaying,
  elapsedSeconds,
  isFavorite,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleFavorite,
}: TheaterModalProps) {
  const [bars, setBars] = useState<number[]>(() => Array(BAR_COUNT).fill(18));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!isPlaying || prefersReduced) {
      setBars(
        Array.from({ length: BAR_COUNT }, (_, i) =>
          Math.round(22 + Math.sin(i * 0.65) * 14 + (isPlaying ? 18 : 0)),
        ),
      );
      return;
    }

    let rafId = 0;
    const sample = () => {
      const freq = audioEngine.getFrequencyData();
      if (freq && freq.length > 0) {
        const next = Array.from({ length: BAR_COUNT }, (_, i) => {
          const bin = freq[i % Math.min(18, freq.length)] ?? 0;
          const base = 14 + (bin / 255) * 86;
          return Math.max(12, Math.min(100, Math.round(base)));
        });
        setBars(next);
      }
      rafId = window.requestAnimationFrame(sample);
    };
    rafId = window.requestAnimationFrame(sample);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, isPlaying]);

  if (!open) return null;

  const progressPct = track.seconds > 0 ? Math.min(100, (elapsedSeconds / track.seconds) * 100) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="theater-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-scrim/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface-container rounded-xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-outline-variant flex flex-col gap-6 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-4">
          <span className="font-mono text-xs text-secondary tracking-wide">
            Theater Player · {ARTIST_LINKS.channelHandle}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close theater"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors duration-150"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center">
          <div className="md:col-span-5">
            <CoverImage
              src={track.cover}
              alt={`${track.album} artwork`}
              zoom={track.coverZoom}
              label={track.title}
              className="w-full aspect-square rounded-lg shadow-xl border border-outline-variant"
            />
          </div>

          <div className="md:col-span-7 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 font-mono text-xs text-primary tabular-nums">
                <span>{track.album}</span>
                <span aria-hidden="true">·</span>
                <span>{track.year}</span>
              </div>
              <h2
                id="theater-title"
                className="font-headline text-3xl sm:text-4xl font-semibold text-on-surface tracking-tight"
              >
                {track.title}
              </h2>
              <p className="font-body text-sm text-on-surface-variant">
                {track.subtitle} · {track.keySignature} · {track.bpm} BPM
              </p>
            </div>

            <div className="p-4 rounded-lg bg-surface-container-low border border-outline-variant">
              <p className="font-body text-sm leading-relaxed text-on-surface-variant text-pretty">
                {track.notes}
              </p>
            </div>

            {/* Live frequency visualizer driven by Web Audio API */}
            <div
              className="h-12 flex items-end gap-1 px-1"
              aria-hidden="true"
            >
              {bars.map((heightPct, idx) => (
                <div
                  key={idx}
                  className="flex-1 rounded-t-sm bg-primary-container/85 transition-transform duration-100 ease-out origin-bottom"
                  style={{
                    height: '100%',
                    transform: `scaleY(${Math.max(0.12, heightPct / 100)})`,
                  }}
                />
              ))}
            </div>

            {/* Interactive scrubber */}
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-on-surface-variant tabular-nums w-9 text-right">
                {formatTime(elapsedSeconds)}
              </span>
              <div className="relative flex-1 h-4 flex items-center group">
                <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden pointer-events-none">
                  <div
                    className="h-full bg-primary-container rounded-full"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={track.seconds}
                  value={elapsedSeconds}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Seek theater track position"
                  className="studio-range studio-range-always absolute inset-0 w-full h-full"
                />
              </div>
              <span className="font-mono text-xs text-on-surface-variant tabular-nums w-9">
                {track.duration}
              </span>
            </div>

            {/* Transport & Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous track"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors duration-150"
                >
                  <SkipBack className="w-4 h-4 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-primary-container text-on-primary-container font-label text-sm font-semibold hover:bg-primary hover:text-on-primary transition-colors duration-150 whitespace-nowrap"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-current" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Play Preview</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next track"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors duration-150"
                >
                  <SkipForward className="w-4 h-4 fill-current" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onToggleFavorite(track.id)}
                aria-label={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
                aria-pressed={isFavorite}
                className={`inline-flex items-center justify-center w-10 h-10 rounded-full border border-outline-variant transition-colors duration-150 ${
                  isFavorite
                    ? 'bg-surface-container-high text-primary'
                    : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
              </button>

              <a
                href={track.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-surface-container-high text-on-surface font-label text-sm font-medium hover:bg-surface-container-highest transition-colors duration-150 whitespace-nowrap"
              >
                <Youtube className="w-4 h-4 text-primary" aria-hidden="true" />
                <span>Watch on YouTube</span>
                <ExternalLink className="w-3.5 h-3.5 text-outline" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
