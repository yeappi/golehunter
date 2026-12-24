// 効果音。音源ファイルは持たず、その場で合成する
const KEY = 'golehunter-sound';
let on = (() => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } })();
let ctx: AudioContext | null = null, out: GainNode | null = null;

export const soundOn = () => on;
export function toggleSound() { on = !on; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* 保存できない環境 */ } if (on) { wake(); sfx.tick(4); } }
/** 音は操作の中で起こさないと鳴らない。押した瞬間に呼ぶ */
export function wake() {
  if (!on) return;
  try {
    if (!ctx) {
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';                 // 聴いている音楽を止めない
      ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0.5;
      const press = ctx.createDynamicsCompressor(); out.connect(press); press.connect(ctx.destination);
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch { ctx = null; }
}
function env(vol: number, at: number, dur: number) {
  const g = ctx!.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(out!); return g;
}
function tone(from: number, to: number, dur: number, vol: number, type: OscillatorType = 'triangle', delay = 0) {
  if (!on || !ctx) return;
  const at = ctx.currentTime + delay, o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + dur);
  o.connect(env(vol, at, dur)); o.start(at); o.stop(at + dur + 0.02);
}
let hiss: AudioBuffer | null = null;
function noise(from: number, to: number, dur: number, vol: number, delay = 0) {
  if (!on || !ctx) return;
  if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const at = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = hiss; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + dur);
  s.connect(f); f.connect(env(vol, at, dur)); s.start(at); s.stop(at + dur + 0.02);
}
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const note = (n: number) => 440 * 2 ** (n / 12);

export const sfx = {
  lift: () => noise(500, 3500, 0.18, 0.16),
  beat: (n: number) => { tone(95 + n * 9, 42, 0.13, 0.75, 'sine'); noise(700, 200, 0.05, 0.12); },
  up: (rank: number) => { noise(900, 7000, 0.22, 0.2); [0, 4, 7].forEach((s, i) => tone(note(s + rank * 3), note(s + rank * 3), 0.2, 0.22, 'square', i * 0.045)); },
  open: (ap: number) => { tone(150, 38, 0.32, 0.9, 'sine'); noise(6000, 300, 0.35, 0.4); (ap >= 5 ? [0, 4, 7, 12] : [0, 7]).forEach((s, i) => tone(note(s), note(s), 0.4, 0.24, 'triangle', 0.03 + i * 0.06)); },
  jackpot: () => { tone(120, 28, 0.8, 1, 'sine'); noise(9000, 200, 0.9, 0.5); [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => { tone(note(s), note(s), 0.55, 0.22, 'square', 0.05 + i * 0.07); tone(note(s + 12), note(s + 12), 0.5, 0.12, 'triangle', 0.08 + i * 0.07); }); },
  dud: () => { tone(230, 60, 0.32, 0.4, 'sawtooth'); noise(1400, 150, 0.4, 0.25); },
  tick: (i: number) => { const n = note(12 + SCALE[Math.min(i, SCALE.length - 1)]!); tone(n, n, 0.12, 0.26); noise(8000, 4000, 0.03, 0.1); },
};
