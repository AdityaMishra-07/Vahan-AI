import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import '../styles/landing.css';
import {
  LANDING_COUNTDOWN_SECONDS,
  getLandingTimingConfig,
  readLandingSoundPreference,
  saveLandingSoundPreference,
  landingSound,
} from '../utils/landingSound';
import {
  checkHealth,
  fetchVehicles,
  fetchScenarios,
  fetchMlInfo,
  predictHealth,
  getDashboardData,
  buildVehiclePayload,
} from '../services/evApi';

const FADE_DURATION_MS = 350;
const RETRY_INTERVAL_MS = 4000;

const LandingPage = ({ onReady, countdownSeconds = LANDING_COUNTDOWN_SECONDS }) => {
  const timing = getLandingTimingConfig(countdownSeconds);
  const totalCountdown = timing.totalSeconds;

  const [secondsLeft, setSecondsLeft] = useState(totalCountdown);
  const [dots, setDots] = useState('...');
  const [backendStatus, setBackendStatus] = useState('online'); // 'online' | 'offline'
  const [preloadedData, setPreloadedData] = useState(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => readLandingSoundPreference());
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const canvasRef = useRef(null);
  const onReadyRef = useRef(onReady);
  const isMountedRef = useRef(true);
  const soundEnabledRef = useRef(soundEnabled);
  const backendStatusRef = useRef(backendStatus);

  const transitionStartedRef = useRef(false);
  const manualMutedRef = useRef(false);
  const lastMoveCheckRef = useRef(0);
  const fadeTimerRef = useRef(null);
  const completeTimerRef = useRef(null);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    backendStatusRef.current = backendStatus;
  }, [backendStatus]);

  const clearTransitionTimers = useCallback(() => {
    if (fadeTimerRef.current) {
      clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (completeTimerRef.current) {
      clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
    }
  }, []);

  // Keep secondsLeft synced if countdownSeconds configuration updates
  useEffect(() => {
    if (!transitionStartedRef.current) {
      setSecondsLeft(totalCountdown);
    }
  }, [totalCountdown]);

  // Subscribe to Web Audio autoplay state & cleanup all audio/timers on unmount
  useEffect(() => {
    isMountedRef.current = true;
    const unsubscribe = landingSound.onAutoplayChange((blocked) => {
      if (isMountedRef.current) {
        setAutoplayBlocked(blocked);
      }
    });

    landingSound.ensureBuffersLoaded();

    return () => {
      isMountedRef.current = false;
      unsubscribe();
      clearTransitionTimers();
      landingSound.stopAll();
    };
  }, [clearTransitionTimers]);

  // Control program.mp3 playback based on sound preference and backend status
  useEffect(() => {
    if (!soundEnabled || backendStatus === 'offline') {
      landingSound.stopAll();
      setAutoplayBlocked(false);
      if (backendStatus === 'offline') {
        clearTransitionTimers();
        transitionStartedRef.current = false;
        setIsLeaving(false);
      }
      return;
    }

    if (backendStatus === 'online' && !transitionStartedRef.current) {
      landingSound.startProgram({ enabled: true });
    }
  }, [soundEnabled, backendStatus, clearTransitionTimers]);

  // Automatically turn sound ON when user moves mouse/cursor, taps/clicks, or tabs/presses a key
  useEffect(() => {
    if (soundEnabled || backendStatus !== 'online') {
      return undefined;
    }

    const handleUserInteraction = async (event) => {
      if (
        !isMountedRef.current ||
        soundEnabledRef.current ||
        manualMutedRef.current ||
        backendStatusRef.current !== 'online'
      ) {
        return;
      }

      if (event?.target?.closest?.('.lp-sound-btn')) {
        if (event.type !== 'keydown' || event.key === 'Enter' || event.key === ' ') {
          return;
        }
      }

      if (event.type === 'mousemove' || event.type === 'pointermove') {
        const now = Date.now();
        if (now - lastMoveCheckRef.current < 250) {
          return;
        }
        lastMoveCheckRef.current = now;
      }

      const unlocked = await landingSound.unlockFromGesture();
      if (
        !unlocked ||
        !isMountedRef.current ||
        soundEnabledRef.current ||
        manualMutedRef.current ||
        backendStatusRef.current !== 'online'
      ) {
        return;
      }

      soundEnabledRef.current = true;
      setSoundEnabled(true);
      saveLandingSoundPreference(true);

      if (!transitionStartedRef.current) {
        await landingSound.startProgram({ enabled: true });
      } else {
        await landingSound.playSnap({
          enabled: true,
          durationSeconds: timing.snapSeconds,
        });
      }
    };

    window.addEventListener('mousemove', handleUserInteraction, { passive: true });
    window.addEventListener('pointermove', handleUserInteraction, { passive: true });
    window.addEventListener('pointerdown', handleUserInteraction, { passive: true });
    window.addEventListener('touchstart', handleUserInteraction, { passive: true });
    window.addEventListener('keydown', handleUserInteraction);

    return () => {
      window.removeEventListener('mousemove', handleUserInteraction);
      window.removeEventListener('pointermove', handleUserInteraction);
      window.removeEventListener('pointerdown', handleUserInteraction);
      window.removeEventListener('touchstart', handleUserInteraction);
      window.removeEventListener('keydown', handleUserInteraction);
    };
  }, [soundEnabled, backendStatus, timing.snapSeconds]);

  const handleSoundButtonClick = async () => {
    const next = !soundEnabled;
    manualMutedRef.current = !next;
    setSoundEnabled(next);
    soundEnabledRef.current = next;
    saveLandingSoundPreference(next);

    if (!next) {
      setAutoplayBlocked(false);
      landingSound.stopAll();
      return;
    }

    await landingSound.unlockFromGesture();
    if (backendStatusRef.current === 'online') {
      if (!transitionStartedRef.current) {
        await landingSound.startProgram({ enabled: true });
      } else {
        await landingSound.playSnap({
          enabled: true,
          durationSeconds: timing.snapSeconds,
        });
      }
    }
  };

  const preloadBackendData = useCallback(async () => {
    const [healthRes, vehRes, scenRes, mlRes] = await Promise.all([
      checkHealth(),
      fetchVehicles(),
      fetchScenarios(),
      fetchMlInfo(),
    ]);

    if (!healthRes?.models_loaded) {
      throw new Error('Backend running, but ML models failed to load on the server.');
    }

    const vehiclesCatalog = vehRes?.vehicles;
    if (!vehiclesCatalog) {
      throw new Error('Vehicle catalog missing from Flask backend.');
    }

    const initialVehicle =
      vehiclesCatalog.car?.[0] ||
      vehiclesCatalog.bike?.[0] ||
      vehiclesCatalog.truck?.[0] ||
      vehiclesCatalog.custom?.[0];

    if (!initialVehicle) {
      throw new Error('No vehicles returned from Flask backend.');
    }

    const payload = buildVehiclePayload(initialVehicle);
    const [pd, dd] = await Promise.all([
      predictHealth(payload),
      getDashboardData(payload),
    ]);

    if (!pd?.success || !pd?.prediction || !pd?.components) {
      throw new Error(pd?.error || 'Invalid prediction response from Flask backend.');
    }

    return {
      vehiclesCatalog,
      initialVehicle,
      pred: pd,
      dash: dd?.success ? dd : null,
      scenarios: scenRes?.scenarios || [],
      mlInfo: mlRes || null,
    };
  }, []);

  // 1. Immediate initial preload on mount
  useEffect(() => {
    let cancelled = false;

    const runInitialPreload = async () => {
      try {
        const data = await preloadBackendData();
        if (!cancelled) {
          setPreloadedData(data);
          setBackendStatus('online');
        }
      } catch {
        if (!cancelled) {
          setPreloadedData(null);
          setBackendStatus('offline');
        }
      }
    };

    runInitialPreload();

    return () => {
      cancelled = true;
    };
  }, [preloadBackendData]);

  // 2. Periodic background recovery check when Flask backend is offline
  useEffect(() => {
    if (backendStatus !== 'offline') return undefined;

    let cancelled = false;
    let retrying = false;

    const retryConnect = async () => {
      if (retrying || cancelled) return;
      retrying = true;
      try {
        const data = await preloadBackendData();
        if (!cancelled) {
          transitionStartedRef.current = false;
          setIsLeaving(false);
          setPreloadedData(data);
          setSecondsLeft(totalCountdown);
          setBackendStatus('online');
        }
      } catch {
        // Backend still offline; remain on landing page and retry next interval
      } finally {
        retrying = false;
      }
    };

    const pollId = setInterval(retryConnect, RETRY_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(pollId);
    };
  }, [backendStatus, preloadBackendData, totalCountdown]);

  // 3. Animated ellipsis dots & synchronized countdown while online
  useEffect(() => {
    if (backendStatus !== 'online') return undefined;

    let dotCount = 3;
    const dotsTimer = setInterval(() => {
      dotCount = (dotCount % 3) + 1;
      setDots('.'.repeat(dotCount));
    }, 450);

    const countdownTimer = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => {
      clearInterval(dotsTimer);
      clearInterval(countdownTimer);
    };
  }, [backendStatus]);

  // 4. Sequenced Audio (program.mp3 -> 1s snap.mp3) & Dashboard Handoff
  useEffect(() => {
    if (
      backendStatus !== 'online' ||
      secondsLeft > timing.snapTriggerSecondsLeft ||
      !preloadedData ||
      transitionStartedRef.current
    ) {
      return;
    }

    transitionStartedRef.current = true;

    const runFinalCheckAndTransition = async () => {
      try {
        const health = await checkHealth();
        if (!health?.models_loaded) {
          throw new Error('Models not loaded');
        }
      } catch {
        if (isMountedRef.current) {
          transitionStartedRef.current = false;
          landingSound.stopAll();
          setPreloadedData(null);
          setBackendStatus('offline');
        }
        return;
      }

      if (!isMountedRef.current || backendStatusRef.current !== 'online') {
        transitionStartedRef.current = false;
        return;
      }

      const skipSilentWait = secondsLeft === 0 && !soundEnabledRef.current;
      if (soundEnabledRef.current) {
        landingSound.playSnap({
          enabled: true,
          durationSeconds: timing.snapSeconds,
        });
      } else {
        landingSound.stopAll();
      }

      const totalDelayMs = skipSilentWait ? FADE_DURATION_MS : timing.snapDurationMs;
      const fadeDelayMs = Math.max(0, totalDelayMs - FADE_DURATION_MS);

      fadeTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setIsLeaving(true);
        }
      }, fadeDelayMs);

      completeTimerRef.current = setTimeout(() => {
        landingSound.stopAll();
        if (isMountedRef.current) {
          onReadyRef.current?.(preloadedData);
        }
      }, totalDelayMs);
    };

    runFinalCheckAndTransition();
  }, [
    backendStatus,
    secondsLeft,
    preloadedData,
    timing.snapTriggerSecondsLeft,
    timing.snapDurationMs,
    timing.snapSeconds,
  ]);

  // 5. Cosmic Starfall & Ambient Lightning Canvas Engine (with full cleanup)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let isUnmounted = false;
    let animationFrameId = null;
    let initialStarTimeout = null;
    let width = 0;
    let height = 0;
    let stars = [];
    let shootingStars = [];
    let lightningBolts = [];

    const initStars = () => {
      stars = [];
      const count = Math.min(Math.floor((width * height) / 9000), 150);
      for (let i = 0; i < count; i += 1) {
        stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          radius: Math.random() * 1.4 + 0.3,
          alpha: Math.random() * 0.8 + 0.2,
          twinkleSpeed: (Math.random() * 0.02 + 0.005) * (Math.random() < 0.5 ? 1 : -1),
          driftY: Math.random() * 0.15 + 0.04,
          color: Math.random() > 0.75 ? '#6ef7e4' : Math.random() > 0.5 ? '#9dbbff' : '#ffffff',
        });
      }
    };

    const drawStaticStars = () => {
      ctx.clearRect(0, 0, width, height);
      for (const s of stars) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = Math.max(0, Math.min(1, s.alpha));
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const resizeCanvas = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      initStars();
      if (prefersReducedMotion) {
        drawStaticStars();
      }
    };

    const spawnShootingStar = () => {
      const startX = Math.random() * (width * 1.1);
      const startY = Math.random() * (height * 0.45) - 50;
      const speed = Math.random() * 9 + 7;
      const angle = Math.PI / 4 + (Math.random() * 0.22 - 0.11);

      shootingStars.push({
        x: startX,
        y: startY,
        vx: -Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        length: Math.random() * 110 + 70,
        alpha: 1,
        decay: Math.random() * 0.015 + 0.012,
        hue: Math.random() > 0.4 ? '9, 214, 187' : '120, 165, 255',
      });
    };

    const spawnLightningBolt = () => {
      const startX = width * (0.2 + Math.random() * 0.6);
      let currX = startX;
      let currY = 0;
      const segments = [{ x: currX, y: currY }];
      const targetY = height * (0.35 + Math.random() * 0.4);

      while (currY < targetY) {
        currX += (Math.random() - 0.5) * 44;
        currY += Math.random() * 28 + 14;
        segments.push({ x: currX, y: currY });
      }

      lightningBolts.push({
        segments,
        alpha: 0.85,
        decay: 0.045,
        color: Math.random() > 0.35 ? 'rgba(38, 255, 226,' : 'rgba(115, 165, 255,',
      });
    };

    const animateCosmos = () => {
      if (isUnmounted) return;
      ctx.clearRect(0, 0, width, height);

      for (const s of stars) {
        s.alpha += s.twinkleSpeed;
        if (s.alpha > 0.95 || s.alpha < 0.15) s.twinkleSpeed *= -1;

        s.y += s.driftY;
        if (s.y > height) {
          s.y = 0;
          s.x = Math.random() * width;
        }

        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = Math.max(0, Math.min(1, s.alpha));
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (Math.random() < 0.025 && shootingStars.length < 5) {
        spawnShootingStar();
      }

      for (let i = shootingStars.length - 1; i >= 0; i -= 1) {
        const st = shootingStars[i];
        st.x += st.vx;
        st.y += st.vy;
        st.alpha -= st.decay;

        if (st.alpha <= 0 || st.x < -150 || st.y > height + 150) {
          shootingStars.splice(i, 1);
          continue;
        }

        const mag = Math.hypot(st.vx, st.vy);
        const tailX = st.x - (st.vx / mag) * st.length;
        const tailY = st.y - (st.vy / mag) * st.length;

        const grad = ctx.createLinearGradient(st.x, st.y, tailX, tailY);
        grad.addColorStop(0, `rgba(255, 255, 255, ${st.alpha})`);
        grad.addColorStop(0.25, `rgba(${st.hue}, ${st.alpha * 0.85})`);
        grad.addColorStop(1, `rgba(${st.hue}, 0)`);

        ctx.beginPath();
        ctx.moveTo(st.x, st.y);
        ctx.lineTo(tailX, tailY);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(st.x, st.y, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${st.alpha})`;
        ctx.shadowBlur = 12;
        ctx.shadowColor = `rgb(${st.hue})`;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      if (Math.random() < 0.006 && lightningBolts.length < 2) {
        spawnLightningBolt();
      }

      for (let i = lightningBolts.length - 1; i >= 0; i -= 1) {
        const bolt = lightningBolts[i];
        bolt.alpha -= bolt.decay;

        if (bolt.alpha <= 0) {
          lightningBolts.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.moveTo(bolt.segments[0].x, bolt.segments[0].y);
        for (let j = 1; j < bolt.segments.length; j += 1) {
          ctx.lineTo(bolt.segments[j].x, bolt.segments[j].y);
        }
        ctx.strokeStyle = `${bolt.color} ${bolt.alpha})`;
        ctx.lineWidth = 1.6;
        ctx.shadowBlur = 18;
        ctx.shadowColor = '#09d6bb';
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      animationFrameId = requestAnimationFrame(animateCosmos);
    };

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    if (!prefersReducedMotion) {
      initialStarTimeout = setTimeout(() => {
        if (!isUnmounted) spawnShootingStar();
      }, 400);
      animationFrameId = requestAnimationFrame(animateCosmos);
    }

    return () => {
      isUnmounted = true;
      window.removeEventListener('resize', resizeCanvas);
      if (initialStarTimeout !== null) {
        clearTimeout(initialStarTimeout);
      }
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, []);

  const isOffline = backendStatus === 'offline';
  const progressRatio = totalCountdown > 0 ? Math.max(secondsLeft, 0) / totalCountdown : 0;

  return (
    <div className={`vahan-landing${isLeaving ? ' vahan-landing--leaving' : ''}`}>
      {/* Dynamic Starfall & Electric Lightning Canvas */}
      <canvas ref={canvasRef} id="cosmos-canvas" className="lp-canvas" aria-hidden="true" />
      <div className="lightning-flash" aria-hidden="true" />
      <div className="noise" aria-hidden="true" />

      <header className="lp-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M13.2 2.8 5.8 13h5.1l-.2 8.2L18.2 10h-5.1l.1-7.2Z"
                fill="currentColor"
                stroke="currentColor"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div>
            <div className="brand-name">
              Vahan<span>AIQ</span>
            </div>
            <div className="brand-sub">ELECTRIC VEHICLE INTELLIGENCE</div>
          </div>
        </div>

        <div className="lp-header-actions">
          <button
            type="button"
            className={`lp-sound-btn${soundEnabled ? ' lp-sound-btn--playing' : ''}`}
            onClick={handleSoundButtonClick}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Turn sound off' : 'Turn sound on to play'}
            title={
              soundEnabled
                ? 'Sound playing — Click to turn Sound Off'
                : 'Click to turn Sound On and play audio'
            }
          >
            {soundEnabled ? <VolumeX size={13} /> : <Volume2 size={13} />}
            <span className="lp-sound-label">
              {soundEnabled ? 'Sound Off' : 'Sound On'}
            </span>
          </button>

          <div
            className={`status${isOffline ? ' status--disconnected' : ''}`}
            role="status"
            aria-live="polite"
          >
            <i className="lp-status-dot" />
            {isOffline ? 'ML MODEL DISCONNECTED' : 'SYSTEM INITIALIZING'}
          </div>
        </div>
      </header>

      <main className="lp-main">
        <section className="lp-hero">
          <div className="eyebrow">
            <i className="tiny-dot" /> NEXT-GEN VEHICLE INTELLIGENCE
          </div>
          <h1>
            <span className="gradient">Intelligence</span>
            <br />
            Behind Every Drive.
          </h1>
          <p className="motto">Your vehicle&apos;s health. Understood, predicted, protected.</p>

          <div className="brain-wrap" aria-label="Animated artificial intelligence brain illustration">
            <div className="light-rays" />
            <div className="halo" />
            <div className="orbit" />
            <div className="orbit two" />
            <div className="orbit three" />
            <div className="data-label left">
              HEALTH <b>ANALYSIS</b>
            </div>
            <div className="data-label right">
              PREDICTIVE <b>CORE</b>
            </div>

            <svg className="brain-svg" viewBox="0 0 200 200" role="img" aria-hidden="true">
              <defs>
                <linearGradient id="brainFill" x1="0" y1="0" x2="1" y2="1">
                  <stop stopColor="#0b3b3b" />
                  <stop offset="1" stopColor="#101b35" />
                </linearGradient>
                <linearGradient id="brainStroke" x1="0" y1="0" x2="1" y2="1">
                  <stop stopColor="#28f4d5" />
                  <stop offset="1" stopColor="#6c8dff" />
                </linearGradient>
              </defs>

              {/* Main AI Brain Silhouette */}
              <path
                className="brain-outline"
                fill="url(#brainFill)"
                stroke="url(#brainStroke)"
                d="M98 28c-8-12-26-12-34-1-15-3-27 9-25 23-13 8-14 26-3 36-8 13-2 29 11 35-2 16 11 28 26 26 8 12 25 13 34 2 9 11 26 10 34-2 15 2 28-10 26-26 13-6 19-22 11-35 11-10 10-28-3-36 2-14-10-26-25-23-8-11-26-11-34 1Z"
              />

              {/* Neural Circuit Pathways */}
              <path
                className="brain-inner"
                d="M99 31v136M96 44c-12-8-23-2-23 10 0 8 7 11 13 13-13 1-20 12-14 22 4 6 11 8 18 7-12 7-13 19-4 25 4 3 8 4 10 3M104 44c12-8 23-2 23 10 0 8-7 11-13 13 13 1 20 12 14 22-4 6-11 8-18 7 12 7 13 19 4 25-4 3-8 4-10 3"
              />
              <path
                className="brain-inner"
                d="m58 63 17 9m-28 25 25-2m-17 37 24-16m63-53-17 9m28 25-25-2m17 37-24-16M76 28l5 18m43-18-5 18"
              />

              {/* High-Voltage Synaptic Lightning Arcs */}
              <polyline className="electric-arc" points="63,49 74,62 67,72 82,86 100,100" />
              <polyline className="electric-arc arc-2" points="162,86 144,82 138,94 118,92 100,100" />
              <polyline className="electric-arc arc-3" points="81,165 88,145 78,136 94,118 100,100" />

              <circle className="core-ring" cx="100" cy="100" r="51" />
              <circle className="brain-node" cx="99" cy="31" r="3.2" />
              <circle className="brain-node" cx="63" cy="49" r="3" />
              <circle className="brain-node" cx="38" cy="86" r="3" />
              <circle className="brain-node" cx="57" cy="132" r="3" />
              <circle className="brain-node" cx="81" cy="165" r="3" />
              <circle className="brain-node" cx="138" cy="49" r="3" />
              <circle className="brain-node" cx="162" cy="86" r="3" />
              <circle className="brain-node" cx="143" cy="132" r="3" />
              <circle className="brain-node" cx="119" cy="165" r="3" />
              <circle
                cx="100"
                cy="100"
                r="5.5"
                fill="#e6fffb"
                style={{ filter: 'drop-shadow(0 0 10px #00ffe1)' }}
              />
            </svg>
            <div className="scan" />
          </div>

          {soundEnabled && autoplayBlocked && !isOffline && !isLeaving && (
            <button
              type="button"
              className="lp-autoplay-pill"
              onClick={() => landingSound.unlockFromGesture()}
            >
              <Volume2 size={12} /> Click anywhere to play startup sound
            </button>
          )}
        </section>
      </main>

      {/* Bottom-most Stacked Status & Countdown */}
      <footer className="bottom-dock">
        <div className="neural-status">
          NEURAL NETWORK{' '}
          {isOffline ? <b className="offline-accent">OFFLINE</b> : <b>ONLINE</b>}
        </div>
        <div className="pillars">
          <span>SMART MONITORING</span>
          <span>PREDICTIVE CARE</span>
          <span>ELECTRIC MOBILITY</span>
        </div>
        {isOffline ? (
          <p className="prep-status prep-status--error" role="alert">
            Backend Disconnected — Live ML Unavailable
          </p>
        ) : (
          <p className="prep-status">
            Preparing your intelligent vehicle dashboard{' '}
            <span className="countdown-pill" id="countdown-text">
              ({secondsLeft}s)
            </span>
            <span id="dots">{dots}</span>
          </p>
        )}
        <div className={`progress-track${isOffline ? ' progress-track--hidden' : ''}`}>
          <div
            className="progress-fill"
            id="progressFill"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
