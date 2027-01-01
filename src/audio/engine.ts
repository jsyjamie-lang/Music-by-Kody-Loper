import {
  getTrackAudioUrl,
  getTrackYouTubeVideoId,
  type Track,
} from '../data/catalog';
import {
  loadYouTubeIframeApi,
  mapYouTubeErrorMessage,
  YT_STATE,
  type YTPlayer,
} from './youtubeApi';

export type PlaybackSource = 'none' | 'youtube' | 'audio';

export type PlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error'
  | 'unavailable';

export interface PlaybackSnapshot {
  source: PlaybackSource;
  trackId: string | null;
  status: PlaybackStatus;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  errorMessage: string | null;
  youtubeErrorCode: number | null;
}

type SnapshotListener = (snapshot: PlaybackSnapshot) => void;
type EndedListener = (trackId: string) => void;

const YOUTUBE_POLL_INTERVAL_MS = 250;

/**
 * Real media playback controller supporting:
 * 1. Independently hosted original audio files via HTMLAudioElement (track.audioUrl).
 * 2. Official, visible YouTube IFrame Player API playback (track.youtubeVideoId).
 *
 * Uses actual media events and read-only player time queries — zero synthetic audio
 * synthesis and zero simulated playback timers.
 */
class MediaPlaybackEngine {
  private audioEl: HTMLAudioElement | null = null;
  private ytContainer: HTMLElement | null = null;
  private ytMountNode: HTMLElement | null = null;
  private ytPlayer: YTPlayer | null = null;
  private ytReady = false;
  private ytCreating = false;
  private ytPendingCommand: {
    videoId: string;
    autoplay: boolean;
    startSeconds: number;
  } | null = null;
  private ytPollTimer: number | null = null;
  private activeYouTubeVideoId: string | null = null;
  private activeAudioUrl: string | null = null;
  private currentTrack: Track | null = null;

  private listeners = new Set<SnapshotListener>();
  private endedListeners = new Set<EndedListener>();

  private state: PlaybackSnapshot = {
    source: 'none',
    trackId: null,
    status: 'idle',
    currentTime: 0,
    duration: 0,
    volume: 0.6,
    muted: false,
    errorMessage: null,
    youtubeErrorCode: null,
  };

  public getSnapshot(): PlaybackSnapshot {
    return { ...this.state };
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onEnded(listener: EndedListener): () => void {
    this.endedListeners.add(listener);
    return () => {
      this.endedListeners.delete(listener);
    };
  }

  private emit(patch: Partial<PlaybackSnapshot>): void {
    this.state = { ...this.state, ...patch };
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private notifyEnded(): void {
    if (!this.state.trackId) return;
    const endedId = this.state.trackId;
    for (const listener of this.endedListeners) {
      listener(endedId);
    }
  }

  // ---------------------------------------------------------------------------
  // HTMLAudioElement lifecycle (for independently hosted original recordings)
  // ---------------------------------------------------------------------------
  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (this.audioEl) return this.audioEl;

    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = this.state.volume;
    audio.muted = this.state.muted;

    audio.addEventListener('loadedmetadata', () => {
      if (this.state.source !== 'audio') return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      this.emit({ duration: dur, currentTime: audio.currentTime || 0 });
    });

    audio.addEventListener('durationchange', () => {
      if (this.state.source !== 'audio') return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      this.emit({ duration: dur });
    });

    audio.addEventListener('timeupdate', () => {
      if (this.state.source !== 'audio') return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : this.state.duration;
      this.emit({ currentTime: audio.currentTime || 0, duration: dur });
    });

    audio.addEventListener('waiting', () => {
      if (this.state.source !== 'audio') return;
      this.emit({ status: 'buffering' });
    });

    audio.addEventListener('canplay', () => {
      if (this.state.source !== 'audio') return;
      if (this.state.status === 'loading' || this.state.status === 'buffering') {
        this.emit({ status: audio.paused ? 'paused' : 'playing', errorMessage: null });
      }
    });

    audio.addEventListener('playing', () => {
      if (this.state.source !== 'audio') return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : this.state.duration;
      this.emit({
        status: 'playing',
        currentTime: audio.currentTime || 0,
        duration: dur,
        errorMessage: null,
        youtubeErrorCode: null,
      });
    });

    audio.addEventListener('pause', () => {
      if (this.state.source !== 'audio') return;
      if (audio.ended) return;
      this.emit({ status: 'paused', currentTime: audio.currentTime || 0 });
    });

    audio.addEventListener('seeked', () => {
      if (this.state.source !== 'audio') return;
      this.emit({ currentTime: audio.currentTime || 0 });
    });

    audio.addEventListener('volumechange', () => {
      this.emit({ volume: audio.volume, muted: audio.muted });
    });

    audio.addEventListener('ended', () => {
      if (this.state.source !== 'audio') return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : this.state.duration;
      this.emit({ status: 'ended', currentTime: dur, duration: dur });
      this.notifyEnded();
    });

    audio.addEventListener('error', () => {
      if (this.state.source !== 'audio') return;
      this.emit({
        status: 'error',
        errorMessage: 'Unable to play this audio recording. Verify the audio URL is accessible.',
      });
    });

    this.audioEl = audio;
    return audio;
  }

  private stopAudioElement(): void {
    if (!this.audioEl) return;
    try {
      this.audioEl.pause();
    } catch {
      // Ignore pause errors
    }
  }

  // ---------------------------------------------------------------------------
  // Official YouTube IFrame Player API lifecycle
  // ---------------------------------------------------------------------------
  public attachYouTubeContainer(container: HTMLElement | null): void {
    if (this.ytContainer === container) return;
    this.ytContainer = container;

    if (!container) {
      this.destroyYouTubePlayer();
      return;
    }

    if (this.ytPendingCommand) {
      const { videoId, autoplay, startSeconds } = this.ytPendingCommand;
      this.ensureYouTubePlayer(videoId, autoplay, startSeconds);
    }
  }

  private destroyYouTubePlayer(): void {
    this.stopYouTubePolling();
    if (this.ytPlayer) {
      try {
        this.ytPlayer.destroy();
      } catch {
        // Ignore teardown errors
      }
      this.ytPlayer = null;
    }
    if (this.ytMountNode && this.ytMountNode.parentElement) {
      this.ytMountNode.parentElement.removeChild(this.ytMountNode);
    }
    this.ytMountNode = null;
    this.ytReady = false;
    this.ytCreating = false;
    this.activeYouTubeVideoId = null;
  }

  private stopYouTubePolling(): void {
    if (this.ytPollTimer !== null) {
      window.clearInterval(this.ytPollTimer);
      this.ytPollTimer = null;
    }
  }

  /**
   * Read-only polling of real YouTube player playback time & duration.
   * Only active while the YouTube player itself reports YT.PlayerState.PLAYING.
   */
  private startYouTubePolling(): void {
    this.stopYouTubePolling();
    this.ytPollTimer = window.setInterval(() => {
      if (!this.ytPlayer || !this.ytReady || this.state.source !== 'youtube') {
        this.stopYouTubePolling();
        return;
      }
      try {
        const playerState = this.ytPlayer.getPlayerState();
        if (playerState !== YT_STATE.PLAYING) {
          this.stopYouTubePolling();
          return;
        }
        const currentTime = this.ytPlayer.getCurrentTime();
        const duration = this.ytPlayer.getDuration();
        this.emit({
          currentTime: Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0,
          duration: Number.isFinite(duration) && duration > 0 ? duration : this.state.duration,
        });
      } catch {
        // Player may be transitioning
      }
    }, YOUTUBE_POLL_INTERVAL_MS);
  }

  private applyVolumeToYouTube(): void {
    if (!this.ytPlayer || !this.ytReady) return;
    try {
      this.ytPlayer.setVolume(Math.round(this.state.volume * 100));
      if (this.state.muted || this.state.volume === 0) {
        this.ytPlayer.mute();
      } else {
        this.ytPlayer.unMute();
      }
    } catch {
      // Ignore volume errors during initialization
    }
  }

  private ensureYouTubePlayer(videoId: string, autoplay: boolean, startSeconds = 0): void {
    this.ytPendingCommand = { videoId, autoplay, startSeconds };

    if (!this.ytContainer) {
      return;
    }

    if (this.ytPlayer && this.ytReady) {
      this.executeYouTubeCommand(videoId, autoplay, startSeconds);
      return;
    }

    if (this.ytCreating) {
      return;
    }

    this.ytCreating = true;
    loadYouTubeIframeApi()
      .then((YT) => {
        if (!this.ytContainer) {
          this.ytCreating = false;
          return;
        }

        const cmd = this.ytPendingCommand ?? { videoId, autoplay, startSeconds };
        // Fresh child element so YT.Player replaces it safely without colliding with React DOM
        this.ytContainer.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.style.width = '100%';
        mountNode.style.height = '100%';
        this.ytContainer.appendChild(mountNode);
        this.ytMountNode = mountNode;

        this.activeYouTubeVideoId = cmd.videoId;

        this.ytPlayer = new YT.Player(mountNode, {
          width: '100%',
          height: '100%',
          host: 'https://www.youtube-nocookie.com',
          videoId: cmd.videoId,
          playerVars: {
            autoplay: cmd.autoplay ? 1 : 0,
            controls: 1,
            enablejsapi: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
            start: cmd.startSeconds > 0 ? Math.floor(cmd.startSeconds) : undefined,
          },
          events: {
            onReady: () => {
              this.ytReady = true;
              this.ytCreating = false;
              this.applyVolumeToYouTube();

              const pending = this.ytPendingCommand;
              this.ytPendingCommand = null;

              if (pending && this.state.source === 'youtube') {
                if (pending.videoId !== this.activeYouTubeVideoId) {
                  this.executeYouTubeCommand(pending.videoId, pending.autoplay, pending.startSeconds);
                } else {
                  const dur = this.readYouTubeDuration();
                  this.emit({ duration: dur > 0 ? dur : this.state.duration });
                  if (pending.autoplay) {
                    try {
                      this.ytPlayer?.playVideo();
                    } catch {
                      // Browser may require direct click on the visible YouTube player
                    }
                  } else {
                    this.emit({ status: 'paused' });
                  }
                }
              }
            },
            onStateChange: (event) => {
              if (this.state.source !== 'youtube') return;
              const duration = this.readYouTubeDuration();
              const currentTime = this.readYouTubeCurrentTime();

              switch (event.data) {
                case YT_STATE.PLAYING:
                  this.emit({
                    status: 'playing',
                    currentTime,
                    duration: duration > 0 ? duration : this.state.duration,
                    errorMessage: null,
                    youtubeErrorCode: null,
                  });
                  this.startYouTubePolling();
                  break;
                case YT_STATE.PAUSED:
                  this.stopYouTubePolling();
                  this.emit({
                    status: 'paused',
                    currentTime,
                    duration: duration > 0 ? duration : this.state.duration,
                  });
                  break;
                case YT_STATE.BUFFERING:
                  this.emit({
                    status: 'buffering',
                    currentTime,
                    duration: duration > 0 ? duration : this.state.duration,
                  });
                  break;
                case YT_STATE.CUED:
                  this.stopYouTubePolling();
                  this.emit({
                    status: 'paused',
                    currentTime: 0,
                    duration: duration > 0 ? duration : this.state.duration,
                    errorMessage: null,
                    youtubeErrorCode: null,
                  });
                  break;
                case YT_STATE.ENDED:
                  this.stopYouTubePolling();
                  this.emit({
                    status: 'ended',
                    currentTime: duration > 0 ? duration : currentTime,
                    duration: duration > 0 ? duration : this.state.duration,
                  });
                  this.notifyEnded();
                  break;
                default:
                  break;
              }
            },
            onError: (event) => {
              if (this.state.source !== 'youtube') return;
              this.stopYouTubePolling();
              this.emit({
                status: 'error',
                errorMessage: mapYouTubeErrorMessage(event.data),
                youtubeErrorCode: event.data,
              });
            },
          },
        });
      })
      .catch((err: unknown) => {
        this.ytCreating = false;
        if (this.state.source !== 'youtube') return;
        this.emit({
          status: 'error',
          errorMessage:
            err instanceof Error
              ? err.message
              : 'Unable to load the YouTube player. Open the track directly on YouTube.',
        });
      });
  }

  private executeYouTubeCommand(videoId: string, autoplay: boolean, startSeconds = 0): void {
    if (!this.ytPlayer || !this.ytReady) return;
    this.ytPendingCommand = null;

    const isSameVideo = this.activeYouTubeVideoId === videoId;
    this.activeYouTubeVideoId = videoId;

    try {
      if (isSameVideo) {
        if (startSeconds > 0) {
          this.ytPlayer.seekTo(startSeconds, true);
        }
        if (autoplay) {
          this.ytPlayer.playVideo();
        } else {
          this.ytPlayer.pauseVideo();
        }
      } else if (autoplay) {
        this.ytPlayer.loadVideoById({ videoId, startSeconds });
      } else {
        this.ytPlayer.cueVideoById({ videoId, startSeconds });
      }
      this.applyVolumeToYouTube();
    } catch {
      this.emit({
        status: 'error',
        errorMessage: 'Unable to start this YouTube video. Try pressing play inside the player.',
      });
    }
  }

  private readYouTubeCurrentTime(): number {
    if (!this.ytPlayer || !this.ytReady) return 0;
    try {
      const t = this.ytPlayer.getCurrentTime();
      return Number.isFinite(t) && t >= 0 ? t : 0;
    } catch {
      return 0;
    }
  }

  private readYouTubeDuration(): number {
    if (!this.ytPlayer || !this.ytReady) return 0;
    try {
      const d = this.ytPlayer.getDuration();
      return Number.isFinite(d) && d > 0 ? d : 0;
    } catch {
      return 0;
    }
  }

  private pauseYouTubePlayer(): void {
    this.stopYouTubePolling();
    this.ytPendingCommand = null;
    if (this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // Ignore pause errors
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Public control API
  // ---------------------------------------------------------------------------
  public loadTrack(track: Track, options: { autoplay: boolean; startSeconds?: number }): void {
    const startSeconds = Math.max(0, options.startSeconds ?? 0);
    const audioUrl = getTrackAudioUrl(track);
    const videoId = getTrackYouTubeVideoId(track);
    this.currentTrack = track;

    if (audioUrl) {
      this.pauseYouTubePlayer();
      const audio = this.ensureAudioElement();
      if (!audio) {
        this.emit({
          source: 'none',
          trackId: track.id,
          status: 'error',
          currentTime: 0,
          duration: 0,
          errorMessage: 'Audio playback is not supported in this browser.',
          youtubeErrorCode: null,
        });
        return;
      }

      const changedSrc = this.activeAudioUrl !== audioUrl;
      this.activeAudioUrl = audioUrl;

      this.emit({
        source: 'audio',
        trackId: track.id,
        status: options.autoplay ? 'loading' : 'paused',
        currentTime: changedSrc ? startSeconds : audio.currentTime || 0,
        duration: changedSrc
          ? 0
          : Number.isFinite(audio.duration)
            ? audio.duration
            : 0,
        errorMessage: null,
        youtubeErrorCode: null,
      });

      if (changedSrc) {
        audio.src = audioUrl;
        audio.load();
      }
      if (startSeconds > 0 && changedSrc) {
        const applyStart = () => {
          try {
            audio.currentTime = startSeconds;
          } catch {
            // Wait until seekable
          }
          audio.removeEventListener('loadedmetadata', applyStart);
        };
        audio.addEventListener('loadedmetadata', applyStart);
      } else if (startSeconds > 0) {
        try {
          audio.currentTime = startSeconds;
        } catch {
          // Ignore seek errors
        }
      }

      if (options.autoplay) {
        audio.play().catch(() => {
          this.emit({
            status: 'paused',
            errorMessage: 'Playback was blocked by the browser. Click Play to start listening.',
          });
        });
      }
      return;
    }

    if (videoId) {
      this.stopAudioElement();
      this.activeAudioUrl = null;

      this.emit({
        source: 'youtube',
        trackId: track.id,
        status: options.autoplay ? 'loading' : 'paused',
        currentTime: this.activeYouTubeVideoId === videoId ? this.readYouTubeCurrentTime() : startSeconds,
        duration: this.activeYouTubeVideoId === videoId ? this.readYouTubeDuration() : 0,
        errorMessage: null,
        youtubeErrorCode: null,
      });

      this.ensureYouTubePlayer(videoId, options.autoplay, startSeconds);
      return;
    }

    // No hosted audioUrl and no embeddable YouTube video ID yet
    this.stopAudioElement();
    this.pauseYouTubePlayer();
    this.activeAudioUrl = null;
    this.emit({
      source: 'none',
      trackId: track.id,
      status: 'unavailable',
      currentTime: 0,
      duration: 0,
      errorMessage: 'Inline playback is not available for this track yet. Open it on YouTube.',
      youtubeErrorCode: null,
    });
  }

  public play(track?: Track): void {
    const target = track ?? this.currentTrack;
    if (!target) return;

    const isSameTrack = this.state.trackId === target.id;
    if (isSameTrack && this.state.source === 'audio' && this.audioEl) {
      this.audioEl.play().catch(() => {
        this.emit({
          status: 'paused',
          errorMessage: 'Playback was blocked by the browser. Click Play to start listening.',
        });
      });
      return;
    }

    if (isSameTrack && this.state.source === 'youtube' && this.ytPlayer && this.ytReady) {
      try {
        this.emit({ errorMessage: null, youtubeErrorCode: null });
        this.ytPlayer.playVideo();
      } catch {
        this.emit({
          status: 'error',
          errorMessage: 'Unable to resume YouTube playback. Press play inside the player.',
        });
      }
      return;
    }

    this.loadTrack(target, { autoplay: true });
  }

  public pause(): void {
    if (this.state.source === 'audio' && this.audioEl) {
      this.audioEl.pause();
      return;
    }
    if (this.state.source === 'youtube') {
      this.pauseYouTubePlayer();
      if (this.state.status === 'playing' || this.state.status === 'buffering' || this.state.status === 'loading') {
        this.emit({
          status: 'paused',
          currentTime: this.readYouTubeCurrentTime(),
        });
      }
    }
  }

  public stop(): void {
    this.stopAudioElement();
    this.pauseYouTubePlayer();
    this.emit({
      status: this.state.source === 'none' ? 'idle' : 'paused',
      currentTime: 0,
    });
  }

  public seekTo(seconds: number): void {
    const target = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    if (this.state.source === 'audio' && this.audioEl) {
      try {
        this.audioEl.currentTime = target;
        this.emit({ currentTime: target });
      } catch {
        // Ignore seek errors before metadata is loaded
      }
      return;
    }
    if (this.state.source === 'youtube' && this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.seekTo(target, true);
        this.emit({ currentTime: target });
      } catch {
        // Ignore seek errors
      }
    }
  }

  public setVolume(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    this.emit({ volume: clamped });
    if (this.audioEl) {
      this.audioEl.volume = clamped;
    }
    this.applyVolumeToYouTube();
  }

  public setMuted(muted: boolean): void {
    this.emit({ muted });
    if (this.audioEl) {
      this.audioEl.muted = muted;
    }
    this.applyVolumeToYouTube();
  }

  public destroy(): void {
    this.stopAudioElement();
    this.activeAudioUrl = null;
    this.destroyYouTubePlayer();
  }
}

export const mediaEngine = new MediaPlaybackEngine();
