import { useEffect } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Heart,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
  Youtube,
} from 'lucide-react';
import type { PlaybackSource } from '../audio/engine';
import {
  ARTIST_LINKS,
  formatTime,
  getTrackAudioUrl,
  getTrackYouTubeVideoId,
  type Track,
} from '../data/catalog';
import { CoverImage } from './CoverImage';

interface TheaterModalProps {
  open: boolean;
  track: Track;
  isPlaying: boolean;
  isBuffering: boolean;
  isPlayable: boolean;
  playbackSource: PlaybackSource;
  errorMessage: string | null;
  elapsedSeconds: number;
  durationSeconds: number;
  isFavorite: boolean;
  onVideoSlotChange: (el: HTMLElement | null) => void;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onToggleFavorite: (id: string) => void;
}

export function TheaterModal({
  open,
  track,
  isPlaying,
  isBuffering,
  isPlayable,
  playbackSource,
  errorMessage,
  elapsedSeconds,
  durationSeconds,
  isFavorite,
  onVideoSlotChange,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleFavorite,
}: TheaterModalProps) {
  const audioUrl = getTrackAudioUrl(track);
  const validVideoId = getTrackYouTubeVideoId(track);
  const usesYouTube = !audioUrl && validVideoId !== null;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !usesYouTube) {
      onVideoSlotChange(null);
    }
  }, [open, usesYouTube, onVideoSlotChange]);

  if (!open) return null;

  const effectiveDuration = durationSeconds > 0 ? durationSeconds : track.seconds;
  const clampedElapsed =
    effectiveDuration > 0 ? Math.min(elapsedSeconds, effectiveDuration) : Math.max(0, elapsedSeconds);
  const progressPct = effectiveDuration > 0 ? Math.min(100, (clampedElapsed / effectiveDuration) * 100) : 0;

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
        className="bg-surface-container rounded-xl max-w-4xl w-full p-5 sm:p-8 shadow-2xl border border-outline-variant flex flex-col gap-6 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-4">
          <span className="font-mono text-xs text-secondary tracking-wide truncate">
            {usesYouTube
              ? `YouTube Theater · ${ARTIST_LINKS.channelHandle}`
              : audioUrl
                ? `Original Recording · ${ARTIST_LINKS.channelHandle}`
                : `Track Details · ${ARTIST_LINKS.channelHandle}`}
          </span>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close theater"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors duration-150 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {usesYouTube ? (
          <div className="flex flex-col gap-5">
            {/* Anchor slot where the persistent YouTubePlayerViewport aligns seamlessly with zero reload */}
            <div
              ref={onVideoSlotChange}
              className="w-full aspect-video min-h-[200px] rounded-lg bg-surface-container-lowest border border-outline-variant"
              aria-hidden="true"
            />

            {errorMessage ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-surface-container-low border border-error/40 text-sm text-error">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
                <a
                  href={track.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-primary-container text-on-primary-container font-label text-xs font-semibold hover:bg-primary hover:text-on-primary transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  <span>Open on YouTube</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : null}

            {/* Real scrubber synced with YouTube IFrame Player API */}
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-on-surface-variant tabular-nums w-10 text-right">
                {formatTime(clampedElapsed)}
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
                  max={effectiveDuration > 0 ? effectiveDuration : 1}
                  step={0.5}
                  value={effectiveDuration > 0 ? clampedElapsed : 0}
                  disabled={effectiveDuration <= 0}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Seek theater track position"
                  className="studio-range studio-range-always absolute inset-0 w-full h-full disabled:cursor-not-allowed"
                />
              </div>
              <span className="font-mono text-xs text-on-surface-variant tabular-nums w-10">
                {effectiveDuration > 0 ? formatTime(effectiveDuration) : '--:--'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="font-mono text-xs text-primary tabular-nums">
                  {track.album} · {track.year}
                </span>
                <h2
                  id="theater-title"
                  className="font-headline text-2xl sm:text-3xl font-semibold text-on-surface tracking-tight truncate"
                >
                  {track.title}
                </h2>
                <p className="font-body text-sm text-on-surface-variant text-pretty">
                  {track.notes}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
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
                  aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                  className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary transition-colors duration-150"
                >
                  {isBuffering ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current translate-x-[1px]" />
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
                  <span>YouTube</span>
                  <ExternalLink className="w-3.5 h-3.5 text-outline" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        ) : (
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

              {!isPlayable ? (
                <div className="flex items-start gap-2.5 p-4 rounded-lg bg-surface-container-low border border-outline-variant text-sm text-on-surface-variant">
                  <AlertCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Inline playback is not available for this track yet because no direct recording URL or synced YouTube video ID is linked. Listen directly on YouTube.
                  </span>
                </div>
              ) : errorMessage ? (
                <div className="flex items-start gap-2.5 p-4 rounded-lg bg-surface-container-low border border-error/40 text-sm text-error">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-on-surface-variant tabular-nums w-10 text-right">
                    {formatTime(clampedElapsed)}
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
                      max={effectiveDuration > 0 ? effectiveDuration : 1}
                      step={0.5}
                      value={effectiveDuration > 0 ? clampedElapsed : 0}
                      disabled={effectiveDuration <= 0 || playbackSource !== 'audio'}
                      onChange={(e) => onSeek(Number(e.target.value))}
                      aria-label="Seek theater track position"
                      className="studio-range studio-range-always absolute inset-0 w-full h-full disabled:cursor-not-allowed"
                    />
                  </div>
                  <span className="font-mono text-xs text-on-surface-variant tabular-nums w-10">
                    {effectiveDuration > 0 ? formatTime(effectiveDuration) : '--:--'}
                  </span>
                </div>
              )}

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
                    disabled={!isPlayable}
                    className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-full font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                      isPlayable
                        ? 'bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary'
                        : 'bg-surface-container-high text-outline cursor-not-allowed opacity-60'
                    }`}
                  >
                    {isBuffering ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Loading</span>
                      </>
                    ) : isPlaying ? (
                      <>
                        <Pause className="w-4 h-4 fill-current" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>Play Track</span>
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
        )}
      </div>
    </div>
  );
}
