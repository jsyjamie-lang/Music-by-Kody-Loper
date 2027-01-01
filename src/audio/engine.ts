import type { Track } from '../data/catalog';

export type MediaSource = { kind: 'youtube' | 'audio'; value: string };
export interface PlaybackState {
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'ended' | 'error';
  seconds: number;
  duration: number;
  message: string;
  volume: number;
  muted: boolean;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export function getVideoId(track: Pick<Track, 'youtubeVideoId' | 'youtubeUrl'>): string | null {
  if (track.youtubeVideoId && VIDEO_ID.test(track.youtubeVideoId)) return track.youtubeVideoId;
  try {
    const url = new URL(track.youtubeUrl);
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    let id: string | null = null;
    if (host === 'youtu.be') id = url.pathname.split('/')[1];
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else if (/^\/(shorts|embed|live)\//.test(url.pathname)) id = url.pathname.split('/')[2];
    }
    return id && VIDEO_ID.test(id) ? id : null;
  } catch { return null; }
}

export function getMediaSource(track: Track): MediaSource | null {
  if (track.audioUrl) {
    try {
      const url = new URL(track.audioUrl);
      // Only explicitly supplied HTTPS recordings. Never treat a YouTube URL as an audio file.
      if (url.protocol === 'https:' && !url.username && !url.password &&
          !/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com)$/.test(url.hostname)) {
        return { kind: 'audio', value: url.href };
      }
    } catch { /* fall through to a valid video */ }
  }
  const id = getVideoId(track);
  return id ? { kind: 'youtube', value: id } : null;
}

interface YouTubePlayer {
  playVideo(): void; pauseVideo(): void; seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number; getDuration(): number; getVolume(): number; isMuted(): boolean;
  setVolume(volume: number): void; mute(): void; unMute(): void; destroy(): void;
  getIframe(): HTMLIFrameElement;
}
interface YouTubeEvent { target: YouTubePlayer; data: number }
interface YouTubeAPI {
  Player: new (element: HTMLElement, config: {events: {
    onReady: (event: YouTubeEvent) => void;
    onStateChange: (event: YouTubeEvent) => void;
    onError: (event: YouTubeEvent) => void;
    onAutoplayBlocked: () => void;
  }}) => YouTubePlayer;
}
type YouTubeWindow = Window & { YT?: YouTubeAPI; onYouTubeIframeAPIReady?: () => void };
let apiPromise: Promise<YouTubeAPI> | undefined;
function loadYouTubeAPI(): Promise<YouTubeAPI> {
  const w = window as YouTubeWindow;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<YouTubeAPI>((resolve, reject) => {
    const script = document.createElement('script');
    const previous = w.onYouTubeIframeAPIReady;
    let timer = 0;
    const cleanup = () => { window.clearTimeout(timer); w.onYouTubeIframeAPIReady = previous; };
    const fail = () => { cleanup(); script.remove(); reject(new Error('YouTube player could not load. Check your network or content blocker, or watch on YouTube.')); };
    w.onYouTubeIframeAPIReady = () => {
      try { previous?.(); } catch { /* unrelated listeners must not block playback */ }
      if (w.YT?.Player) { cleanup(); resolve(w.YT); } else fail();
    };
    timer = window.setTimeout(fail, 15000);
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch(error => { apiPromise = undefined; throw error; });
  return apiPromise;
}

export const initialPlayback: PlaybackState = { status: 'idle', seconds: 0, duration: 0, message: '', volume: 0.6, muted: false };
const errorMessages: Record<number, string> = {
  2: 'This video ID is invalid.', 5: 'YouTube could not play this video in your browser.',
  100: 'This video is private, removed, or unavailable.', 101: 'The owner does not allow embedded playback.',
  150: 'The owner does not allow embedded playback.', 153: 'YouTube could not identify this website. Try opening the video on YouTube.',
};

/** One real media source at a time; no synthesized or simulated playback. */
export class MediaEngine {
  private host: HTMLElement | null = null;
  private player: YouTubePlayer | null = null;
  private audio: HTMLAudioElement | null = null;
  private ready = false;
  private desiredPlay = false;
  private generation = 0;
  private timer: number | undefined;
  private readyTimer: number | undefined;
  private observer: IntersectionObserver | null = null;
  private visible = false;
  private source: MediaSource | null = null;
  private state = { ...initialPlayback };
  private listener: (state: PlaybackState) => void = () => {};
  private ended: () => void = () => {};

  connect(host: HTMLElement, listener: (state: PlaybackState) => void, ended: () => void) {
    this.host = host; this.listener = listener; this.ended = ended;
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
    if (typeof IntersectionObserver !== 'undefined') {
      this.observer = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        this.visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.5);
        if (!this.visible && this.source?.kind === 'youtube' && ['playing', 'buffering'].includes(this.state.status)) this.pause();
      }, { threshold: [0, 0.5, 1] });
      this.observer.observe(host);
    } else this.visible = true;
  }
  private onVisibility = () => {
    if (document.hidden && this.source?.kind === 'youtube') this.pause();
  };
  private onPageHide = () => { this.pause(); };
  private canPlayVideo() {
    if (document.hidden || !this.host) return false;
    const r = this.host.getBoundingClientRect();
    if (r.width < 200 || r.height < 200) return false;
    const visibleWidth = Math.max(0, Math.min(r.right, window.innerWidth) - Math.max(r.left, 0));
    const visibleHeight = Math.max(0, Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0));
    return visibleWidth * visibleHeight >= r.width * r.height * 0.5;
  }
  private publish(patch: Partial<PlaybackState>) {
    this.state = { ...this.state, ...patch };
    this.listener({ ...this.state });
  }
  private release() {
    this.generation++;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    if (this.readyTimer !== undefined) window.clearTimeout(this.readyTimer);
    this.timer = this.readyTimer = undefined;
    if (this.player) { try { this.player.destroy(); } catch { /* already removed */ } }
    this.player = null;
    if (this.audio) { this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); }
    this.audio = null; this.ready = false; this.desiredPlay = false;
    this.host?.replaceChildren();
  }
  reset() {
    this.release(); this.source = null;
    this.publish({ status: 'idle', seconds: 0, duration: 0, message: '' });
  }
  disconnect() {
    this.release(); this.observer?.disconnect(); this.observer = null;
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onPageHide);
    this.host = null; this.source = null; this.listener = () => {}; this.ended = () => {};
  }
  load(source: MediaSource | null, autoplay: boolean) {
    this.release(); this.source = source; this.desiredPlay = autoplay;
    const token = this.generation;
    this.publish({ status: source ? 'loading' : 'error', seconds: 0, duration: 0,
      message: source ? 'Loading media…' : 'No playable recording is available for this track. Try another song or visit YouTube.' });
    if (!source) return;
    if (source.kind === 'audio') {
      const audio = new Audio(); this.audio = audio; audio.preload = 'metadata';
      const alive = () => token === this.generation;
      const sync = () => { if (alive()) this.publish({ seconds: audio.currentTime || 0, duration: Number.isFinite(audio.duration) ? audio.duration : 0, volume: audio.volume, muted: audio.muted }); };
      audio.addEventListener('loadedmetadata', () => { if (alive()) { this.ready = true; sync(); if (!this.desiredPlay) this.publish({ status: 'paused', message: '' }); } });
      audio.addEventListener('timeupdate', sync); audio.addEventListener('durationchange', sync); audio.addEventListener('volumechange', sync);
      audio.addEventListener('playing', () => { if (alive()) { this.desiredPlay = true; this.publish({ status: 'playing', message: '' }); } });
      audio.addEventListener('pause', () => { if (alive() && !audio.ended && this.state.status !== 'error') { this.desiredPlay = false; this.publish({ status: 'paused', message: '' }); } });
      audio.addEventListener('waiting', () => { if (alive() && this.desiredPlay) this.publish({ status: 'buffering', message: 'Buffering…' }); });
      audio.addEventListener('ended', () => { if (alive()) this.finish(); });
      audio.addEventListener('error', () => { if (alive()) this.fail('The original audio file could not be loaded.'); });
      audio.volume = this.state.volume; audio.muted = this.state.muted; audio.src = source.value;
      if (autoplay) this.play();
      return;
    }
    if (!this.host) { this.fail('The video player is unavailable.'); return; }
    void loadYouTubeAPI().then(api => {
      if (token !== this.generation || !this.host) return;
      const iframe = document.createElement('iframe');
      const params = new URLSearchParams({ enablejsapi: '1', origin: window.location.origin, playsinline: '1', controls: '1', rel: '0' });
      iframe.src = `https://www.youtube.com/embed/${source.value}?${params}`;
      iframe.title = 'YouTube music video player';
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      iframe.allowFullscreen = true; iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.style.cssText = 'display:block;width:100%;height:100%;border:0';
      this.host.replaceChildren(iframe);
      this.readyTimer = window.setTimeout(() => { if (token === this.generation && !this.ready) this.fail('The YouTube player is taking too long to respond. Try again or watch on YouTube.'); }, 20000);
      this.player = new api.Player(iframe, { events: {
        onReady: ({target}) => {
          if (token !== this.generation) return;
          this.player = target; this.ready = true; window.clearTimeout(this.readyTimer);
          this.applyVolume(); this.syncVideo();
          if (this.desiredPlay && this.canPlayVideo()) this.play();
          else { this.desiredPlay = false; this.publish({ status: 'paused', message: 'Press Play on the video to listen.' }); }
          this.timer = window.setInterval(() => this.syncVideo(), 500);
        },
        onStateChange: ({data}) => {
          if (token !== this.generation) return;
          if (this.state.status === 'error' && data !== 1) return;
          this.syncVideo();
          if (data === 1) {
            if (!this.canPlayVideo()) { this.pause(); return; }
            this.desiredPlay = true; this.publish({ status: 'playing', message: '' });
          } else if (data === 0) this.finish();
          else if (data === 2) { this.desiredPlay = false; this.publish({ status: 'paused', message: '' }); }
          else if (data === 3) this.publish({ status: 'buffering', message: 'Buffering…' });
          else if (data === 5 && !this.desiredPlay) this.publish({ status: 'paused', message: '' });
        },
        onError: ({data}) => { if (token === this.generation) this.fail(errorMessages[data] || `YouTube playback failed (${data}).`); },
        onAutoplayBlocked: () => { if (token === this.generation) { this.desiredPlay = false; this.publish({ status: 'paused', message: 'Your browser blocked automatic playback. Press Play inside the YouTube player.' }); } },
      }});
    }).catch(error => { if (token === this.generation) this.fail(String(error.message || error)); });
  }
  private syncVideo() {
    if (!this.player || !this.ready) return;
    try {
      const seconds = this.player.getCurrentTime(); const duration = this.player.getDuration();
      const volume = this.player.getVolume();
      this.publish({ seconds: Number.isFinite(seconds) ? seconds : 0, duration: Number.isFinite(duration) ? duration : 0,
        volume: Number.isFinite(volume) ? volume / 100 : this.state.volume, muted: this.player.isMuted() });
    } catch { /* iframe is transitioning */ }
  }
  private fail(message: string) {
    this.desiredPlay = false;
    if (this.readyTimer !== undefined) window.clearTimeout(this.readyTimer);
    this.publish({ status: 'error', message });
  }
  private finish() {
    if (this.state.status === 'ended' || this.state.status === 'error') return;
    this.desiredPlay = false; this.publish({ status: 'ended', message: '' }); this.ended();
  }
  play() {
    this.desiredPlay = true;
    if (this.audio) {
      const token = this.generation;
      void this.audio.play().catch(error => { if (token === this.generation && this.desiredPlay) { this.desiredPlay = false; this.publish({ status: 'paused', message: error.name === 'NotAllowedError' ? 'Press Play again to start audio.' : 'Audio could not start. Check the recording URL.' }); } });
    } else if (this.ready && this.player) {
      if (!this.canPlayVideo()) { this.desiredPlay = false; this.publish({ status: 'paused', message: 'Keep the YouTube video visible to play it.' }); return; }
      this.player.playVideo();
    }
  }
  pause() {
    this.desiredPlay = false;
    if (this.ready && this.player) this.player.pauseVideo();
    this.audio?.pause();
    if (this.state.status === 'playing' || this.state.status === 'buffering' || this.state.status === 'loading') this.publish({ status: 'paused', message: '' });
  }
  seek(seconds: number) {
    if (!this.ready || this.state.duration <= 0 || !Number.isFinite(seconds)) return;
    const next = Math.min(this.state.duration, Math.max(0, seconds));
    if (this.player) this.player.seekTo(next, true);
    if (this.audio) this.audio.currentTime = next;
    this.publish({ seconds: next });
  }
  setVolume(volume: number) { this.publish({ volume: Math.max(0, Math.min(1, volume)), muted: volume > 0 ? false : this.state.muted }); this.applyVolume(); }
  setMuted(muted: boolean) { this.publish({ muted }); this.applyVolume(); }
  private applyVolume() {
    if (this.ready && this.player) { this.player.setVolume(this.state.volume * 100); if (this.state.muted) this.player.mute(); else this.player.unMute(); }
    if (this.audio) { this.audio.volume = this.state.volume; this.audio.muted = this.state.muted; }
  }
}
