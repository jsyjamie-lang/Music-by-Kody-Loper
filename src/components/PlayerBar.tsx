import {
  Heart,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import type { PlaybackSource } from '../audio/engine';
import { formatTime, type Track } from '../data/catalog';
import { CoverImage } from './CoverImage';

interface PlayerBarProps {
  track: Track;
  isPlaying: boolean;
  isBuffering: boolean;
  isPlayable: boolean;
  playbackSource: PlaybackSource;
  errorMessage: string | null;
  elapsedSeconds: number;
  durationSeconds: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: boolean;
  isFavorite: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (value: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleFavorite: (id: string) => void;
  onOpenTheater: () => void;
}

export function PlayerBar({
  track,
  isPlaying,
  isBuffering,
  isPlayable,
  playbackSource,
  errorMessage,
  elapsedSeconds,
  durationSeconds,
  volume,
  muted,
  shuffle,
  repeat,
  isFavorite,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onToggleRepeat,
  onToggleFavorite,
  onOpenTheater,
}: PlayerBarProps) {
  const effectiveDuration = durationSeconds > 0 ? durationSeconds : track.seconds;
  const clampedElapsed =
    effectiveDuration > 0 ? Math.min(elapsedSeconds, effectiveDuration) : Math.max(0, elapsedSeconds);
  const progressPct = effectiveDuration > 0 ? Math.min(100, (clampedElapsed / effectiveDuration) * 100) : 0;
  const sourceLabel =
    playbackSource === 'audio'
      ? 'Original Audio'
      : playbackSource === 'youtube'
        ? 'YouTube'
        : isPlayable
          ? 'Ready'
          : 'YouTube link only';

  return (
    <div
      role="region"
      aria-label="Media Player"
      className="fixed bottom-0 inset-x-0 z-40 bg-surface-container-low/95 backdrop-blur-md border-t border-outline-variant shadow-2xl"
    >
      {/* Mobile ultra-thin top progress line */}
      <div className="md:hidden absolute top-0 inset-x-0 h-[2px] bg-surface-container-highest">
        <div
          className="h-full bg-primary-container transition-[width] duration-200 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-8 h-16 md:h-[88px] flex items-center justify-between gap-3 sm:gap-6">
        {/* Left: Current Track Info */}
        <div className="flex items-center gap-3 min-w-0 flex-1 md:flex-none md:w-[30%]">
          <button
            type="button"
            onClick={onOpenTheater}
            aria-label={`Open theater view for ${track.title}`}
            className="shrink-0 rounded-md overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <CoverImage
              src={track.cover}
              alt={`${track.album} cover art`}
              zoom={track.coverZoom}
              label={track.title}
              className="w-10 h-10 md:w-12 md:h-12 rounded-md"
            />
          </button>

          <div className="flex flex-col min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpenTheater}
              className="text-left font-title text-sm md:text-base font-semibold text-on-surface hover:text-primary transition-colors duration-150 truncate"
            >
              {track.title}
            </button>
            <span
              title={errorMessage ?? undefined}
              className={`font-body text-xs md:text-sm truncate ${
                errorMessage ? 'text-error' : 'text-on-surface-variant'
              }`}
            >
              {errorMessage ? errorMessage : `Kody Loper · ${sourceLabel}`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onToggleFavorite(track.id)}
            aria-label={isFavorite ? `Remove ${track.title} from favorites` : `Save ${track.title} to favorites`}
            aria-pressed={isFavorite}
            className={`hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full transition-colors duration-150 shrink-0 ${
              isFavorite
                ? 'text-primary bg-surface-container-high'
                : 'text-outline hover:text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Center: Transport & Interactive Scrubber */}
        <div className="flex flex-col items-center gap-1 md:flex-1 md:max-w-md shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
              aria-pressed={shuffle}
              className={`hidden md:inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors duration-150 ${
                shuffle
                  ? 'text-primary bg-surface-container-high'
                  : 'text-outline hover:text-on-surface hover:bg-surface-container-high'
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous track"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150"
            >
              <SkipBack className="w-4 h-4 md:w-5 md:h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!isPlayable}
              title={
                !isPlayable
                  ? 'Inline playback is not available for this track yet. Open it on YouTube.'
                  : undefined
              }
              aria-label={
                !isPlayable
                  ? `${track.title} unavailable for inline playback`
                  : isPlaying
                    ? `Pause ${track.title}`
                    : `Play ${track.title}`
              }
              className={`inline-flex items-center justify-center w-10 h-10 md:w-11 md:h-11 rounded-full transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                isPlayable
                  ? 'bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary'
                  : 'bg-surface-container-high text-outline cursor-not-allowed opacity-60'
              }`}
            >
              {isBuffering ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current translate-x-[1px]" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Next track"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150"
            >
              <SkipForward className="w-4 h-4 md:w-5 md:h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={onToggleRepeat}
              aria-label={repeat ? 'Disable repeat' : 'Enable repeat'}
              aria-pressed={repeat}
              className={`hidden md:inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors duration-150 ${
                repeat
                  ? 'text-primary bg-surface-container-high'
                  : 'text-outline hover:text-on-surface hover:bg-surface-container-high'
              }`}
            >
              <Repeat className="w-4 h-4" />
            </button>
          </div>

          {/* Desktop interactive scrubber */}
          <div className="hidden md:flex w-full items-center gap-2.5">
            <span className="font-mono text-[11px] text-on-surface-variant tabular-nums w-9 text-right">
              {formatTime(clampedElapsed)}
            </span>
            <div className="relative flex-1 h-4 flex items-center group">
              <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden pointer-events-none">
                <div
                  className="h-full bg-primary-container group-hover:bg-primary rounded-full transition-colors duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={effectiveDuration > 0 ? effectiveDuration : 1}
                step={0.5}
                value={effectiveDuration > 0 ? clampedElapsed : 0}
                disabled={!isPlayable || effectiveDuration <= 0}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Seek track position"
                className="studio-range absolute inset-0 w-full h-full disabled:cursor-not-allowed"
              />
            </div>
            <span className="font-mono text-[11px] text-on-surface-variant tabular-nums w-9">
              {effectiveDuration > 0 ? formatTime(effectiveDuration) : '--:--'}
            </span>
          </div>
        </div>

        {/* Right: Volume, YouTube Link & Expand Theater */}
        <div className="flex items-center justify-end gap-2 md:w-[30%] shrink-0">
          <div className="hidden lg:flex items-center gap-2 mr-1">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150"
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <div className="relative w-20 h-4 flex items-center group">
              <div className="w-full h-1 rounded-full bg-surface-container-highest overflow-hidden pointer-events-none">
                <div
                  className="h-full bg-outline group-hover:bg-primary rounded-full transition-colors duration-150"
                  style={{ width: `${muted ? 0 : volume * 100}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="studio-range absolute inset-0 w-full h-full"
              />
            </div>
          </div>

          <a
            href={track.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-container-high text-on-surface font-label text-xs font-medium hover:bg-surface-container-highest transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            <Youtube className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>YouTube</span>
          </a>

          <button
            type="button"
            onClick={onOpenTheater}
            aria-label="Expand player theater"
            className="inline-flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors duration-150 shrink-0"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
