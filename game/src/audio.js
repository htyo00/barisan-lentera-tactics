// Lantern Line sound: tiny WebAudio synth, no audio files. Mute with M or the button.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type, gain, slideTo) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  const t = ac.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  amp.gain.setValueAtTime(gain, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  select() { tone(660, 0.07, 'sine', 0.05); },
  move() { tone(220, 0.12, 'triangle', 0.05, 330); },
  hit() { tone(160, 0.16, 'square', 0.07, 70); tone(90, 0.2, 'sine', 0.09, 55); },
  shoot() { tone(900, 0.14, 'sawtooth', 0.035, 300); },
  ability() { tone(523, 0.22, 'sine', 0.07); setTimeout(() => tone(784, 0.26, 'sine', 0.07), 70); },
  heal() { tone(587, 0.25, 'sine', 0.06, 880); },
  death() { tone(320, 0.35, 'triangle', 0.08, 60); },
  lantern() { tone(1046, 0.3, 'sine', 0.06); setTimeout(() => tone(1318, 0.34, 'sine', 0.05), 90); },
  turn() { tone(392, 0.14, 'triangle', 0.06); setTimeout(() => tone(523, 0.16, 'triangle', 0.06), 90); },
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.32, 'triangle', 0.08), i * 130)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.36, 'triangle', 0.08), i * 150)); },
  denied() { tone(140, 0.12, 'square', 0.045); },
};
