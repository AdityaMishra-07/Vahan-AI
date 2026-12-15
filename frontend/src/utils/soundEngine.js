/* Web Audio API Sound Engine */
const AudioCtx =
  typeof window !== 'undefined'
    ? new (window.AudioContext || window.webkitAudioContext)()
    : null;

export const playSound = (type) => {
  if (!AudioCtx) return;
  if (AudioCtx.state === 'suspended') AudioCtx.resume();
  const o = AudioCtx.createOscillator();
  const g = AudioCtx.createGain();
  o.connect(g);
  g.connect(AudioCtx.destination);
  const now = AudioCtx.currentTime;

  if (type === 'click') {
    o.frequency.setValueAtTime(880, now);
    o.frequency.exponentialRampToValueAtTime(440, now + 0.05);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    o.start(now);
    o.stop(now + 0.08);
  } else if (type === 'success') {
    o.type = 'sine';
    o.frequency.setValueAtTime(523, now);
    o.frequency.setValueAtTime(659, now + 0.1);
    o.frequency.setValueAtTime(784, now + 0.2);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    o.start(now);
    o.stop(now + 0.4);
  } else if (type === 'warning') {
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(220, now);
    o.frequency.setValueAtTime(180, now + 0.15);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    o.start(now);
    o.stop(now + 0.3);
  } else if (type === 'emergency') {
    [0, 0.3, 0.6].forEach((delay) => {
      const o2 = AudioCtx.createOscillator();
      const g2 = AudioCtx.createGain();
      o2.connect(g2);
      g2.connect(AudioCtx.destination);
      o2.type = 'square';
      o2.frequency.setValueAtTime(880, now + delay);
      o2.frequency.setValueAtTime(660, now + delay + 0.15);
      g2.gain.setValueAtTime(0.08, now + delay);
      g2.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.25);
      o2.start(now + delay);
      o2.stop(now + delay + 0.25);
    });
  } else if (type === 'tab') {
    o.type = 'sine';
    o.frequency.setValueAtTime(660, now);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    o.start(now);
    o.stop(now + 0.12);
  } else if (type === 'scan') {
    o.type = 'sine';
    o.frequency.setValueAtTime(200, now);
    o.frequency.exponentialRampToValueAtTime(1200, now + 0.5);
    g.gain.setValueAtTime(0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    o.start(now);
    o.stop(now + 0.5);
  }
};
