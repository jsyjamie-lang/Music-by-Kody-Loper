import { useEffect, type RefObject } from 'react';
import { ExternalLink, Maximize2, Minimize2, Pause, Play, Repeat, Shuffle, Volume2, VolumeX, X, Youtube } from 'lucide-react';
import type { PlaybackState } from '../audio/engine';
import { formatTime, type Track } from '../data/catalog';
import { CoverImage } from './CoverImage';

interface TheaterModalProps {
  open: boolean;
  expanded: boolean;
  kind: 'youtube' | 'audio' | 'none';
  videoHostRef: RefObject<HTMLDivElement | null>;
  track: Track;
  playback: PlaybackState;
  shuffle: boolean;
  repeat: boolean;
  onClose: () => void;
  onResize: () => void;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (value: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
}

/** A single, persistent visible player. Expanding never creates a second iframe. */
export function TheaterModal({ open, expanded, kind, videoHostRef, track, playback, shuffle, repeat,
  onClose, onResize, onTogglePlay, onSeek, onVolumeChange, onToggleMute, onToggleShuffle, onToggleRepeat }: TheaterModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const active = ['playing', 'loading', 'buffering'].includes(playback.status);
  const video = kind === 'youtube';
  const control = 'inline-flex items-center justify-center w-8 h-8 rounded-full hover:bg-surface-container-highest transition-colors';
  const modeControl = (selected: boolean) => `${control} ${selected ? 'text-primary bg-surface-container-high' : 'text-on-surface-variant'}`;
  return (
    <section aria-label="Now playing" hidden={!open}
      className={`pointer-events-auto w-full ${expanded ? 'sm:max-w-3xl' : 'sm:max-w-[400px]'} bg-surface-container border border-outline-variant sm:rounded-t-xl shadow-2xl max-h-[calc(100dvh-64px)] md:max-h-[calc(100dvh-88px)] overflow-y-auto`}>
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-primary font-label">{video && <Youtube className="w-4 h-4" />} {video ? 'YouTube video' : kind === 'audio' ? 'Original recording' : 'Playback unavailable'}</div>
          <h2 className="font-title text-sm font-semibold truncate" title={track.title}>{track.title} · Kody Loper</h2>
        </div>
        <div className="flex items-center shrink-0">
          <button type="button" className={control} onClick={onResize} aria-label={expanded ? 'Reduce player size' : 'Expand player'}>{expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
          <button type="button" className={control} onClick={onClose} aria-label="Close player and stop playback" title="Close player and stop playback"><X className="w-5 h-5" /></button>
        </div>
      </div>
      {/* React owns this stable host, the playback engine owns its iframe child. */}
      <div hidden={!video} className="px-2">
        <div ref={videoHostRef} className={`w-full min-w-[200px] min-h-[200px] bg-black ${expanded ? 'h-[min(48dvh,420px)]' : 'h-[200px] sm:h-[218px]'}`} />
      </div>
      {kind === 'audio' && <div className="flex items-center gap-4 px-4 py-3">
        <CoverImage src={track.cover} alt={`${track.album} cover`} zoom={track.coverZoom} label={track.title} className={`${expanded ? 'w-28 h-28 sm:w-48 sm:h-48' : 'w-16 h-16'} rounded-lg shrink-0`} />
        <div className="min-w-0"><p className="text-xs text-primary">{track.album} · {track.year}</p><p className="font-headline text-xl font-semibold">{track.title}</p>{expanded && <p className="text-sm text-on-surface-variant mt-2">{track.notes}</p>}</div>
      </div>}
      <div className="px-3 pb-2 pt-1">
        {playback.message && <p role="status" className="text-xs text-on-surface-variant py-1">{playback.message}</p>}
        <div className="flex items-center gap-2">
          <button type="button" className={control} onClick={onTogglePlay} aria-label={active ? 'Pause' : 'Play'}>{active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</button>
          <span className="text-[11px] font-mono tabular-nums">{formatTime(playback.seconds)}</span>
          <input type="range" min={0} max={playback.duration || 1} value={Math.min(playback.seconds, playback.duration)} disabled={!playback.duration} onChange={e => onSeek(Number(e.target.value))} aria-label="Seek recording" className="min-w-0 flex-1 accent-primary" />
          <span className="text-[11px] font-mono tabular-nums">{playback.duration ? formatTime(playback.duration) : '--:--'}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button type="button" className={modeControl(shuffle)} aria-pressed={shuffle} aria-label="Shuffle" onClick={onToggleShuffle}><Shuffle className="w-4 h-4" /></button>
          <button type="button" className={modeControl(repeat)} aria-pressed={repeat} aria-label="Repeat current track" onClick={onToggleRepeat}><Repeat className="w-4 h-4" /></button>
          <button type="button" className={control} onClick={onToggleMute} aria-label={playback.muted ? 'Unmute' : 'Mute'}>{playback.muted || playback.volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}</button>
          <input type="range" min={0} max={1} step={0.01} value={playback.muted ? 0 : playback.volume} onChange={e => onVolumeChange(Number(e.target.value))} aria-label="Volume" className="w-16 accent-primary" />
          <a href={track.youtubeUrl} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs text-primary hover:underline">Watch on YouTube <ExternalLink className="w-3 h-3" /></a>
        </div>
      </div>
    </section>
  );
}
