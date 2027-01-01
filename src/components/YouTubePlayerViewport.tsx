import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Maximize2, X, Youtube } from 'lucide-react';
import { mediaEngine } from '../audio/engine';
import type { Track } from '../data/catalog';

interface YouTubePlayerViewportProps {
  track: Track;
  visible: boolean;
  theaterOpen: boolean;
  theaterSlotEl: HTMLElement | null;
  onExpandTheater: () => void;
  onCloseDock: () => void;
}

interface SlotRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * Single persistent, visible, policy-compliant YouTube IFrame Player container.
 *
 * Uses one DOM node positioned smoothly over either:
 * - the TheaterModal's video frame slot (zero iframe reload on expand/collapse), or
 * - a compact bottom-right dock above the PlayerBar (strictly >= 200x200px viewport
 *   with unobstructed native YouTube controls per YouTube IFrame API Terms).
 */
export function YouTubePlayerViewport({
  track,
  visible,
  theaterOpen,
  theaterSlotEl,
  onExpandTheater,
  onCloseDock,
}: YouTubePlayerViewportProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [slotRect, setSlotRect] = useState<SlotRect | null>(null);

  useEffect(() => {
    if (!visible) return;
    mediaEngine.attachYouTubeContainer(hostRef.current);
    return () => {
      mediaEngine.attachYouTubeContainer(null);
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !theaterOpen || !theaterSlotEl) {
      setSlotRect(null);
      return;
    }

    const updateRect = () => {
      const r = theaterSlotEl.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      setSlotRect({
        top: Math.round(r.top),
        left: Math.round(r.left),
        width: Math.round(r.width),
        height: Math.round(r.height),
      });
    };

    updateRect();
    const observer = new ResizeObserver(updateRect);
    observer.observe(theaterSlotEl);
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [visible, theaterOpen, theaterSlotEl]);

  if (!visible) return null;

  const dockedInTheater = theaterOpen && slotRect !== null;

  const wrapperStyle: CSSProperties | undefined = dockedInTheater
    ? {
        top: slotRect.top,
        left: slotRect.left,
        width: slotRect.width,
        height: slotRect.height,
      }
    : undefined;

  return (
    <div
      style={wrapperStyle}
      aria-label={`YouTube player for ${track.title}`}
      className={
        dockedInTheater
          ? 'fixed z-[60] rounded-lg overflow-hidden bg-surface-container-lowest border border-outline-variant shadow-xl'
          : 'fixed z-30 bottom-[72px] md:bottom-[98px] right-3 sm:right-6 w-[280px] sm:w-[360px] rounded-xl overflow-hidden bg-surface-container border border-outline-variant shadow-2xl flex flex-col-reverse'
      }
    >
      {/* Strictly >= 200x200px unobstructed YouTube iframe container — always first child to prevent DOM remount */}
      <div
        key="yt-iframe-host"
        ref={hostRef}
        className={
          dockedInTheater
            ? 'w-full h-full min-w-[200px] min-h-[200px] bg-black'
            : 'w-full h-[200px] sm:h-[203px] min-w-[200px] min-h-[200px] bg-black'
        }
      />

      {!dockedInTheater ? (
        <div
          key="yt-dock-header"
          className="h-9 px-3 bg-surface-container-high border-b border-outline-variant flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Youtube className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span className="font-title text-xs font-medium text-on-surface truncate">
              {track.title}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onExpandTheater}
              aria-label="Expand video to theater mode"
              className="inline-flex items-center justify-center w-6 h-6 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-highest transition-colors duration-150"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onCloseDock}
              aria-label="Pause and close YouTube video dock"
              className="inline-flex items-center justify-center w-6 h-6 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-highest transition-colors duration-150"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
