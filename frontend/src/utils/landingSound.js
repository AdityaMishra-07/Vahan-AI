import programSfx from '../assets/sounds/program.mp3';
import snapSfx from '../assets/sounds/snap.mp3';

// ============================================================================
// LANDING PAGE COUNTDOWN & SOUND CONFIGURATION
// Decide the total dashboard countdown duration here (in seconds).
// Example:
//   LANDING_COUNTDOWN_SECONDS = 4  -> 3s program.mp3, then 1s snap.mp3 -> open dashboard
//   LANDING_COUNTDOWN_SECONDS = 10 -> 9s program.mp3, then 1s snap.mp3 -> open dashboard
//   LANDING_COUNTDOWN_SECONDS = 3  -> 2s program.mp3, then 1s snap.mp3 -> open dashboard
// ============================================================================
export const LANDING_COUNTDOWN_SECONDS = 5;
export const SNAP_DURATION_SECONDS = 1;
export const LANDING_SOUND_DEFAULT_ENABLED = false;

const SOUND_STORAGE_KEY = 'vahan_landing_sound';
const PROGRAM_VOLUME = 0.65;
const SNAP_VOLUME = 0.85;

/**
 * Compute synchronized landing timing phases for any countdown duration.
 */
export function getLandingTimingConfig(countdownSeconds = LANDING_COUNTDOWN_SECONDS) {
  const totalSeconds = Math.max(0, Math.round(Number(countdownSeconds) || 0));
  const snapDurationMs = SNAP_DURATION_SECONDS * 1000;
  const programSeconds = Math.max(0, totalSeconds - SNAP_DURATION_SECONDS);
  const snapTriggerSecondsLeft = totalSeconds >= 2 ? SNAP_DURATION_SECONDS : 0;

  return {
    totalSeconds,
    programSeconds,
    snapSeconds: SNAP_DURATION_SECONDS,
    snapDurationMs,
    snapTriggerSecondsLeft,
  };
}

export function readLandingSoundPreference() {
  // Always reset sound state to OFF on every fresh page load / reload
  try {
    window.localStorage.removeItem(SOUND_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted environments
  }
  return LANDING_SOUND_DEFAULT_ENABLED;
}

export function saveLandingSoundPreference() {
  // Intentionally no cross-reload persistence so sound resets OFF after every reload
}

class LandingSoundController {
  constructor() {
    this.ctx = null;
    this.buffers = { program: null, snap: null };
    this.loadPromise = null;

    this.programSource = null;
    this.snapSource = null;
    this.programFallback = null;
    this.snapFallback = null;

    this.wantProgram = false;
    this.wantSnap = false;
    this.sessionToken = 0;
    this.autoplayListeners = new Set();
  }

  onAutoplayChange(cb) {
    this.autoplayListeners.add(cb);
    return () => this.autoplayListeners.delete(cb);
  }

  notifyAutoplayBlocked(blocked) {
    this.autoplayListeners.forEach((cb) => {
      try {
        cb(blocked);
      } catch {
        // Ignore listener errors
      }
    });
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    return this.ctx;
  }

  async ensureBuffersLoaded() {
    if (this.buffers.program && this.buffers.snap) {
      return true;
    }
    if (this.loadPromise) {
      return this.loadPromise;
    }

    const ctx = this.ensureContext();
    if (!ctx) return false;

    this.loadPromise = (async () => {
      try {
        const [progResp, snapResp] = await Promise.all([
          fetch(programSfx),
          fetch(snapSfx),
        ]);
        const [progArr, snapArr] = await Promise.all([
          progResp.arrayBuffer(),
          snapResp.arrayBuffer(),
        ]);
        const [progBuf, snapBuf] = await Promise.all([
          ctx.decodeAudioData(progArr),
          ctx.decodeAudioData(snapArr),
        ]);
        this.buffers.program = progBuf;
        this.buffers.snap = snapBuf;
        return true;
      } catch {
        this.loadPromise = null;
        return false;
      }
    })();

    return this.loadPromise;
  }

  stopProgram() {
    this.wantProgram = false;

    if (this.programSource) {
      try {
        this.programSource.onended = null;
        this.programSource.stop();
        this.programSource.disconnect();
      } catch {
        // Already stopped
      }
      this.programSource = null;
    }

    if (this.programFallback) {
      try {
        this.programFallback.pause();
        this.programFallback.currentTime = 0;
      } catch {
        // Ignore media teardown errors
      }
    }
  }

  stopSnap() {
    this.wantSnap = false;

    if (this.snapSource) {
      try {
        this.snapSource.onended = null;
        this.snapSource.stop();
        this.snapSource.disconnect();
      } catch {
        // Already stopped
      }
      this.snapSource = null;
    }

    if (this.snapFallback) {
      try {
        this.snapFallback.pause();
        this.snapFallback.currentTime = 0;
      } catch {
        // Ignore media teardown errors
      }
    }
  }

  stopAll() {
    this.sessionToken += 1;
    this.stopProgram();
    this.stopSnap();
  }

  async resumeContextSafely(ctx) {
    if (!ctx || ctx.state !== 'suspended') {
      return !ctx || ctx.state === 'running';
    }
    try {
      // Bound wait to 80ms so non-activating events (e.g. mousemove) never leave a dangling await
      await Promise.race([
        ctx.resume(),
        new Promise((resolve) => setTimeout(resolve, 80)),
      ]);
    } catch {
      // Still blocked or unavailable
    }
    return ctx.state === 'running';
  }

  async unlockFromGesture() {
    const ctx = this.ensureContext();
    const isRunning = await this.resumeContextSafely(ctx);

    if (isRunning) {
      this.notifyAutoplayBlocked(false);
    }

    if (this.wantProgram && !this.programSource && isRunning) {
      await this.startProgram({ enabled: true });
    }
    return isRunning;
  }

  async startProgram({ enabled = true } = {}) {
    if (!enabled) {
      this.stopProgram();
      this.notifyAutoplayBlocked(false);
      return false;
    }

    if (this.programSource) {
      this.wantProgram = true;
      return true;
    }

    const token = this.sessionToken;
    this.wantProgram = true;

    const ctx = this.ensureContext();
    if (ctx) {
      const isRunning = await this.resumeContextSafely(ctx);
      if (!isRunning) {
        this.notifyAutoplayBlocked(true);
        // Kick off decode in background so first activation plays immediately with zero lag
        this.ensureBuffersLoaded();
        return false;
      }

      const loaded = await this.ensureBuffersLoaded();
      if (
        !this.wantProgram ||
        token !== this.sessionToken ||
        this.programSource ||
        ctx.state !== 'running'
      ) {
        return false;
      }

      if (loaded && this.buffers.program) {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = this.buffers.program;
        src.loop = true; // Supports any configured loading duration cleanly (3s, 4s, 10s, or slow backend)
        gain.gain.setValueAtTime(PROGRAM_VOLUME, ctx.currentTime);
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
        this.programSource = src;
        this.notifyAutoplayBlocked(false);
        return true;
      }
    }

    // Fallback HTMLAudio if Web Audio API cannot decode
    return this.playFallbackAudio('program', PROGRAM_VOLUME, true);
  }

  async playSnap({ enabled = true, durationSeconds = SNAP_DURATION_SECONDS } = {}) {
    this.stopProgram();
    if (!enabled) {
      this.stopSnap();
      return false;
    }

    this.stopSnap();
    const token = this.sessionToken;
    this.wantSnap = true;

    const ctx = this.ensureContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // Will report below
        }
      }

      if (ctx.state !== 'running') {
        this.notifyAutoplayBlocked(true);
        return false;
      }

      const loaded = await this.ensureBuffersLoaded();
      if (!this.wantSnap || token !== this.sessionToken || ctx.state !== 'running') {
        return false;
      }

      if (loaded && this.buffers.snap) {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = this.buffers.snap;
        src.loop = false;
        gain.gain.setValueAtTime(SNAP_VOLUME, ctx.currentTime);
        src.connect(gain);
        gain.connect(ctx.destination);
        const clipDuration = Math.min(this.buffers.snap.duration, durationSeconds);
        src.start(0, 0, clipDuration);
        src.onended = () => {
          if (this.snapSource === src) {
            this.snapSource = null;
          }
          try {
            src.disconnect();
            gain.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        };
        this.snapSource = src;
        this.notifyAutoplayBlocked(false);
        return true;
      }
    }

    return this.playFallbackAudio('snap', SNAP_VOLUME, false);
  }

  async playFallbackAudio(kind, volume, loop) {
    try {
      const src = kind === 'program' ? programSfx : snapSfx;
      const key = kind === 'program' ? 'programFallback' : 'snapFallback';
      if (!this[key]) {
        this[key] = new Audio(src);
      }
      const el = this[key];
      el.loop = loop;
      el.volume = volume;
      el.currentTime = 0;
      await el.play();
      this.notifyAutoplayBlocked(false);
      return true;
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        this.notifyAutoplayBlocked(true);
      }
      return false;
    }
  }
}

export const landingSound = new LandingSoundController();
