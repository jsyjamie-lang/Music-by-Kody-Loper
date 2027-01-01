/**
 * Official YouTube IFrame Player API loader and strict TypeScript types.
 * https://developers.google.com/youtube/iframe_api_reference
 */

export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

export type YTPlayerStateValue = (typeof YT_STATE)[keyof typeof YT_STATE];

export interface YTPlayerVars {
  autoplay?: 0 | 1;
  controls?: 0 | 1;
  enablejsapi?: 0 | 1;
  fs?: 0 | 1;
  origin?: string;
  playsinline?: 0 | 1;
  rel?: 0 | 1;
  start?: number;
}

export interface YTPlayerEvent {
  target: YTPlayer;
}

export interface YTOnStateChangeEvent extends YTPlayerEvent {
  data: YTPlayerStateValue;
}

export interface YTOnErrorEvent extends YTPlayerEvent {
  data: number;
}

export interface YTPlayerOptions {
  height?: string | number;
  width?: string | number;
  videoId?: string;
  host?: string;
  playerVars?: YTPlayerVars;
  events?: {
    onReady?: (event: YTPlayerEvent) => void;
    onStateChange?: (event: YTOnStateChangeEvent) => void;
    onError?: (event: YTOnErrorEvent) => void;
  };
}

export interface YTPlayer {
  loadVideoById(videoId: string, startSeconds?: number): void;
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  cueVideoById(videoId: string, startSeconds?: number): void;
  cueVideoById(options: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  setVolume(volume: number): void;
  getVolume(): number;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoData?(): { video_id?: string; title?: string };
  destroy(): void;
}

export interface YTNamespace {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayer;
  PlayerState: typeof YT_STATE;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

let apiPromise: Promise<YTNamespace> | null = null;

export function mapYouTubeErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'This YouTube video ID appears invalid.';
    case 5:
      return 'This video cannot be played in the embedded HTML5 player.';
    case 100:
      return 'This video was removed or marked private on YouTube.';
    case 101:
    case 150:
      return 'Playback on external websites is disabled by the video owner. Open it on YouTube to watch.';
    default:
      return 'Unable to play this YouTube video inline. Open it on YouTube to listen.';
  }
}

export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame Player API requires a browser environment.'));
  }

  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (apiPromise) {
    return apiPromise;
  }

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    let settled = false;

    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        apiPromise = null;
        reject(new Error('Timed out loading the YouTube IFrame Player API.'));
      }
    }, 15000);

    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReady === 'function') {
        try {
          previousReady();
        } catch {
          // Ignore errors from chained handlers
        }
      }
      if (!settled && window.YT && typeof window.YT.Player === 'function') {
        settled = true;
        window.clearTimeout(timeoutId);
        resolve(window.YT);
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_SRC}"]`,
    );
    if (existing) {
      if (window.YT && typeof window.YT.Player === 'function') {
        settled = true;
        window.clearTimeout(timeoutId);
        resolve(window.YT);
      }
      return;
    }

    const script = document.createElement('script');
    script.src = YOUTUBE_IFRAME_API_SRC;
    script.async = true;
    script.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        apiPromise = null;
        reject(new Error('Failed to load the YouTube IFrame Player API script.'));
      }
    };
    document.head.appendChild(script);
  });

  return apiPromise;
}
