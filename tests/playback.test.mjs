import test from 'node:test';
import assert from 'node:assert/strict';
import { getVideoId, getMediaSource, MediaEngine } from '../src/audio/engine.ts';

const id = 'GETVAny11Uw';
const track = (extra = {}) => ({ youtubeUrl: 'https://www.youtube.com/@musicbykodyloper', ...extra });

test('maps only actual YouTube video IDs, including Shorts and Music links', () => {
  for (const youtubeUrl of [`https://www.youtube.com/watch?v=${id}`, `https://www.youtube.com/shorts/${id}`, `https://youtu.be/${id}`, `https://music.youtube.com/watch?v=${id}`]) {
    assert.equal(getVideoId(track({ youtubeUrl })), id);
  }
  assert.equal(getVideoId(track({ youtubeVideoId: id })), id);
  assert.equal(getVideoId(track()), null);
  assert.equal(getVideoId(track({ youtubeUrl: `https://youtube.com.evil.test/watch?v=${id}` })), null);
  assert.equal(getVideoId(track({ youtubeVideoId: 'bad-id' })), null);
});

test('explicit original audio takes priority, never YouTube media extraction', () => {
  assert.deepEqual(getMediaSource(track({ youtubeVideoId: id, audioUrl: 'https://storage.googleapis.com/music/original.mp3' })), { kind: 'audio', value: 'https://storage.googleapis.com/music/original.mp3' });
  assert.deepEqual(getMediaSource(track({ youtubeVideoId: id, audioUrl: 'https://r1.googlevideo.com/file' })), { kind: 'youtube', value: id });
  assert.equal(getMediaSource(track({ audioUrl: 'http://example.com/song.mp3' })), null);
  assert.equal(getMediaSource(track()), null);
});

function browser() {
  let player, audio;
  const document = new EventTarget();
  document.hidden = false;
  document.createElement = () => ({ style: {}, remove() {} });
  const host = { children: [], replaceChildren(...nodes) { this.children = nodes; }, getBoundingClientRect: () => ({ width: 400, height: 225, left: 0, right: 400, top: 0, bottom: 225 }) };
  const window = new EventTarget();
  Object.assign(window, { innerWidth: 1000, innerHeight: 800, location: { origin: 'https://artist.example' }, setTimeout, clearTimeout, setInterval, clearInterval });
  class Player {
    constructor(iframe, config) { this.iframe = iframe; this.events = config.events; this.time = 0; this.volume = 100; this.muted = false; this.duration = 180; this.destroyed = false; player = this; }
    fire(name, data) { this.events[name]({ target: this, data }); }
    playVideo() { this.fire('onStateChange', 1); }
    pauseVideo() { this.fire('onStateChange', 2); }
    seekTo(value) { this.time = value; }
    getCurrentTime() { return this.time; }
    getDuration() { return this.duration; }
    getVolume() { return this.volume; }
    isMuted() { return this.muted; }
    setVolume(value) { this.volume = value; }
    mute() { this.muted = true; }
    unMute() { this.muted = false; }
    destroy() { this.destroyed = true; }
  }
  window.YT = { Player };
  class FakeAudio extends EventTarget {
    constructor() { super(); this.currentTime = 0; this.duration = 100; this.volume = 1; this.muted = false; this.ended = false; audio = this; }
    play() { this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
    pause() { this.dispatchEvent(new Event('pause')); }
    removeAttribute() {}
    load() {}
  }
  globalThis.document = document; globalThis.window = window; globalThis.Audio = FakeAudio;
  let latest; let ended = 0;
  const engine = new MediaEngine();
  engine.connect(host, state => latest = state, () => ended++);
  return { engine, document, host, get player() { return player; }, get audio() { return audio; }, get state() { return latest; }, get ended() { return ended; } };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('YouTube lifecycle uses player events, actual duration, seek, volume, end and hidden-tab pause', async () => {
  const b = browser();
  try {
    b.engine.load({ kind: 'youtube', value: id }, true);
    assert.equal(b.state.status, 'loading');
    await flush();
    assert.equal(b.host.children.length, 1);
    assert.match(b.player.iframe.src, /enablejsapi=1/);
    assert.match(b.player.iframe.src, /origin=https%3A%2F%2Fartist.example/);
    b.player.fire('onReady');
    assert.equal(b.state.status, 'playing');
    assert.equal(b.state.duration, 180);
    b.engine.seek(37); assert.equal(b.player.time, 37); assert.equal(b.state.seconds, 37);
    b.engine.setVolume(.3); assert.equal(b.player.volume, 30);
    b.engine.setMuted(true); assert.equal(b.player.muted, true);
    b.document.hidden = true; b.document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(b.state.status, 'paused');
    b.engine.play(); assert.equal(b.state.status, 'paused');
    b.document.hidden = false; b.engine.play(); assert.equal(b.state.status, 'playing');
    b.player.fire('onStateChange', 0); assert.equal(b.ended, 1); assert.equal(b.state.status, 'ended');
    b.player.fire('onStateChange', 0); assert.equal(b.ended, 1);
    b.engine.reset(); assert.equal(b.host.children.length, 0); assert.equal(b.player.destroyed, true);
  } finally { b.engine.disconnect(); }
});

test('blocked autoplay, embed errors and stale callbacks do not simulate playback', async () => {
  const b = browser();
  try {
    b.engine.load({ kind: 'youtube', value: id }, false); await flush();
    const first = b.player; first.fire('onReady');
    assert.equal(b.state.status, 'paused');
    first.events.onAutoplayBlocked(); assert.match(b.state.message, /blocked/);
    first.fire('onError', 150); assert.equal(b.state.status, 'error'); assert.match(b.state.message, /does not allow/);
    b.engine.load({ kind: 'youtube', value: 'tBceTlnCfO8' }, false); await flush();
    assert.equal(first.destroyed, true);
    first.fire('onStateChange', 1); assert.equal(b.state.status, 'loading');
    b.player.fire('onReady'); assert.equal(b.state.status, 'paused');
    b.engine.load(null, true); assert.equal(b.state.status, 'error'); assert.match(b.state.message, /No playable recording/);
  } finally { b.engine.disconnect(); }
});

test('independent audio reports actual native media events and never creates a YouTube iframe', () => {
  const b = browser();
  try {
    b.engine.load({ kind: 'audio', value: 'https://example.com/song.mp3' }, true);
    assert.equal(b.state.status, 'playing');
    b.audio.dispatchEvent(new Event('loadedmetadata')); assert.equal(b.state.duration, 100);
    b.engine.seek(12); assert.equal(b.audio.currentTime, 12);
    b.engine.pause(); assert.equal(b.state.status, 'paused');
    b.engine.play(); b.audio.ended = true; b.audio.dispatchEvent(new Event('ended')); assert.equal(b.ended, 1);
    assert.equal(b.host.children.length, 0);
  } finally { b.engine.disconnect(); }
});
