// 戦闘の演出だけを担当する。結果は呼び出し前に確定・保存されている
import type { PlaceId } from '../config.js';
import type { AttackResult } from '../domain/quest.js';
import { paint } from './places.js';
import { sfx } from './sound.js';
import { drawSprite, spriteHeight } from './sprites.js';

export interface Fighter { id: string; color: string; awake: boolean }
const STEP = ['#d8ccc4', '#58d68a', '#ff4b38', '#ffd768'];
const W = 270, SPOT = [[86, 9], [48, -15], [8, -3], [10, 33]] as const;
const cache = new Map<string, HTMLCanvasElement>();
function art(name: string, color = '', white = false) {
  const k = name + color + white; let c = cache.get(k);
  if (!c) { c = document.createElement('canvas'); c.width = 16; c.height = spriteHeight(name); drawSprite(c.getContext('2d')!, name, 0, 0, 1, white, color || undefined);
    if (!white) { const x = c.getContext('2d')!, h = c.height, foe = name !== 'hero', g = x.createLinearGradient(0, 0, 0, h); x.globalCompositeOperation = 'source-atop'; g.addColorStop(0, `rgba(255,190,160,${foe ? .2 : .1})`); g.addColorStop(.45, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(22,2,14,${foe ? .5 : .3})`); x.fillStyle = g; x.fillRect(0, 0, 16, h); }
    cache.set(k, c); }
  return c;
}
interface Num { v: string; by?: string; x: number; y: number; t: number; life: number; size: number; color: string }
interface Dot { x: number; y: number; vx: number; vy: number; t: number; life: number; size: number; color: string; g: number }
interface Cut { x: number; y: number; a: number; len: number; w: number; t: number; life: number; color: string }

export class Stage {
  c: CanvasRenderingContext2D; H = 250; k = 1; ground = 196;
  fighters: Fighter[] = []; enemy = 'moth'; hp = 1;        // hp: 残りの割合
  menace = false; defeated = false; guarded = false; asleep = false;
  /** 暗転の間、まわりの表示も消す */
  onHush: (on: boolean) => void = () => {};
  step = 0; who = ''; private dark = 0; darkTo = 0; private running = false; private watch: ResizeObserver;
  charge: { id: string; level: number } | null = null;     // 承認攻撃を構えている人と、承認の割合
  /** 光をまとう人（置き土産）、枕元に力がある人、湯気が出る人（前がミス）、倒れている人、跳ねる人 */
  gifts: string[] = []; pillows: string[] = []; steam = ''; down = ''; hop = '';
  shoutText: string[] = []; shoutTone = 0;
  shout = 0; push = 0; squash = 0; flash = 0; shake = 0; freeze = 0; lean = 0; zoom = 0; lunge = new Map<string, number>();
  nums: Num[] = []; dots: Dot[] = []; cuts: Cut[] = []; t = 0; last = 0; calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  constructor(private el: HTMLCanvasElement) { this.c = el.getContext('2d')!; this.fit(); this.watch = new ResizeObserver(() => this.fit()); this.watch.observe(el); }
  start() { if (!this.running) { this.running = true; requestAnimationFrame(n => this.loop(n)); } }
  stop() { this.running = false; this.watch.disconnect(); }
  private fit() { const w = this.el.clientWidth, h = this.el.clientHeight, d = Math.min(3, devicePixelRatio || 1); if (!w) return; this.k = w * d / W; this.H = h * d / this.k; this.el.width = w * d; this.el.height = h * d; this.ground = Math.round(this.H - 58); this.back_ = paint(this.place, W, this.H, this.ground); this.onFit((this.ground + 6 - 13 * 7.5) * h / this.H); }
  private loop(now: number) {
    if (!this.running) return;
    let dt = Math.min(.05, (now - this.last) / 1000); this.last = now;
    if (this.freeze > 0) { this.freeze -= dt; dt = 0; }     // ヒットストップ
    this.tick(dt); this.draw(); requestAnimationFrame(n => this.loop(n));
  }
  private tick(dt: number) {
    this.t += dt; const ease = (v: number, to: number, r: number) => v + (to - v) * Math.min(1, dt * r);
    this.push = ease(this.push, 0, 7); this.squash = ease(this.squash, 0, 9); this.shake = Math.max(0, this.shake - dt * 26); this.flash = Math.max(0, this.flash - dt);
    this.dark = ease(this.dark, this.darkTo, 14); this.lean = ease(this.lean, this.step >= 3 ? 1 : 0, 9); this.zoom = ease(this.zoom, 0, 5);
    for (const l of [this.nums, this.dots, this.cuts] as { t: number; life: number }[][]) { for (const x of l) x.t += dt; }
    this.nums = this.nums.filter(x => x.t < x.life); this.dots = this.dots.filter(x => x.t < x.life); this.cuts = this.cuts.filter(x => x.t < x.life);
    for (const d of this.dots) { d.vy += d.g * dt; d.x += d.vx * dt; d.y += d.vy * dt; }
    if (!this.calm && dt) {
      if (this.charge && Math.random() < .25 + this.charge.level * .5) { const [x, y] = this.at(this.charge.id); const a = Math.random() * 6.28, r = 34; this.dots.push({ x: x + 30 + Math.cos(a) * r, y: y - 52 + Math.sin(a) * r, vx: -Math.cos(a) * 70, vy: -Math.sin(a) * 70, t: 0, life: .45, size: 2, color: this.charge.level > .9 ? '#ffd768' : '#e9a75a', g: 0 }); }
      if (this.hp < .5 && Math.random() < (this.hp < .2 ? .05 : .025)) this.dots.push({ x: 162 + Math.random() * 86, y: this.ground - 96, vx: 0, vy: 0, t: 0, life: .8, size: 3, color: '#bfe3ff', g: 90 });
    }
  }
  at(id: string): [number, number] { const i = Math.max(0, this.fighters.findIndex(f => f.id === id)), s = SPOT[i % 4]!; return [s[0], this.ground + s[1]]; }
  burst(x: number, y: number, n: number, v: number, colors: string[], size = 3) { if (this.calm) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = v * (.3 + Math.random()); this.dots.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - v * .3, t: 0, life: .35 + Math.random() * .4, size: size * (.5 + Math.random()), color: colors[i % colors.length]!, g: 420 }); } }

  private back_: HTMLCanvasElement | null = null;
  private place: PlaceId = 'alley';
  setPlace(p: PlaceId) { if (p !== this.place) { this.place = p; this.back_ = paint(p, W, this.H, this.ground); } }
  /** 敵の頭の高さ（画面の座標）。体力の表示をそこに合わせる */
  onFit: (top: number) => void = () => {};
  refit() { this.fit(); }
  private draw() {
    const c = this.c, { H, ground: G } = this; c.setTransform(this.k, 0, 0, this.k, 0, 0); c.imageSmoothingEnabled = false;
    c.fillStyle = '#120c0c'; c.fillRect(0, 0, W, H);
    c.save();
    if (this.shake > 0 && !this.calm) c.translate((Math.random() - .5) * this.shake, (Math.random() - .5) * this.shake * .6);
    if (this.zoom > .01) { c.translate(196, G - 50); c.scale(1 + this.zoom, 1 + this.zoom); c.translate(-196, -(G - 50)); }
    if (this.back_) c.drawImage(this.back_, 0, 0); 
    if (this.t % 7 < .09 || this.t % 7 > 6.9 && this.t % 7 < 6.96) { c.fillStyle = 'rgba(8,3,3,.32)'; c.fillRect(0, 0, W, H); }          // 灯りがときどき瞬く
    if (!this.calm) for (let i = 0; i < 12; i++) { const p = (this.t * .035 + i * .083) % 1, x = 130 + ((i * 53) % 128) + Math.sin(this.t * .5 + i) * 7; c.globalAlpha = .34 * Math.sin(p * 3.14); c.fillStyle = '#ffb59a'; c.fillRect(x, G - p * 130, 1.4, 1.4); } c.globalAlpha = 1;
    if (!this.defeated) { c.fillStyle = '#0009'; c.beginPath(); c.ellipse(206, G + 6, 60, 8, 0, 0, 7); c.fill(); this.foe(c, G); }
    const order = this.fighters.slice(0, 4).map((f, i) => ({ f, i })).sort((a, b) => SPOT[a.i]![1] - SPOT[b.i]![1]);
    for (const { f, i } of order) this.hero(c, f, i);
    for (const s of this.cuts) { const p = s.t / s.life, e = Math.min(1, p * 3); c.save(); c.translate(s.x, s.y); c.rotate(s.a); c.globalAlpha = 1 - p * p; c.fillStyle = s.color; const w = s.w * (1 - p); c.beginPath(); c.moveTo(-s.len / 2, 0); c.lineTo(-s.len / 2 + s.len * e * .6, -w / 2); c.lineTo(-s.len / 2 + s.len * e, 0); c.lineTo(-s.len / 2 + s.len * e * .6, w / 2); c.fill(); c.restore(); }
    for (const d of this.dots) { c.globalAlpha = Math.min(1, 2 * (1 - d.t / d.life)); c.fillStyle = d.color; c.fillRect(d.x, d.y, d.size, d.size); } c.globalAlpha = 1;
    c.restore();
    if (this.dark > .01) { c.fillStyle = `rgba(3,1,1,${this.dark})`; c.fillRect(0, 0, W, H); if (this.who || this.charge) { const [x, y] = this.at(this.who || this.charge!.id); c.globalAlpha = this.dark; c.strokeStyle = '#fff'; c.lineWidth = 2; const s = 6 + 3 * Math.sin(this.t * 30); c.beginPath(); c.moveTo(x + 50 - s, y - 44); c.lineTo(x + 50 + s, y - 44); c.moveTo(x + 50, y - 44 - s); c.lineTo(x + 50, y - 44 + s); c.stroke(); c.globalAlpha = 1; } }
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (const n of this.nums) { const p = n.t / n.life, s = n.size * (p < .12 ? 1.9 - p * 7.5 : 1); c.globalAlpha = p > .75 ? (1 - p) * 4 : 1; c.font = `900 ${s}px "Zen Maru Gothic",sans-serif`; c.lineWidth = Math.max(4, s * .16); c.strokeStyle = '#140808'; const y = n.y - 16 * p; c.strokeText(n.v, n.x, y); c.fillStyle = n.color; c.fillText(n.v, n.x, y); } c.globalAlpha = 1;
  }
  private foe(c: CanvasRenderingContext2D, G: number) {
    const low = this.hp < .2, half = this.hp < .5, rows = spriteHeight(this.enemy), S = 7.5;
    const breath = Math.sin(this.t * (low ? 11 : half ? 6 : 2.4)) * (low ? .05 : half ? .035 : .018);
    if (this.menace) { c.fillStyle = '#ff3b2a'; c.globalAlpha = .1 + .07 * Math.sin(this.t * 7); c.beginPath(); c.arc(206, G - 42, 70, 0, 7); c.fill(); c.globalAlpha = 1; }   // 予兆。説明はしない
    if (this.guarded) { c.strokeStyle = '#8fe0d0'; c.globalAlpha = .55 + .2 * Math.sin(this.t * 3); c.lineWidth = 2; c.beginPath(); c.arc(206, G - 42, 64, 0, 7); c.stroke(); c.globalAlpha = 1; }
    if (this.asleep) for (let i = 0; i < 3; i++) { const d = (this.t * .35 + i * .33) % 1; c.globalAlpha = 1 - d; c.fillStyle = '#cfe6ff'; c.font = `900 ${12 + i * 3}px sans-serif`; c.textAlign = 'left'; c.fillText('z', 158 - d * 16, G - 70 - d * 34); c.globalAlpha = 1; }
    const jit = low ? Math.sin(this.t * 47) * 1.6 : 0;
    c.save(); c.translate(206 + this.push * 26 + this.lean * 9 + jit, G + 6);
    c.rotate(this.push * .16 + this.lean * .1 + (low ? .05 * Math.sin(this.t * 2.2) : 0));
    c.scale(S * (1 + this.squash * .22 - breath * .5), S * (1 - this.squash * .28 + breath) * (low ? .95 : 1));
    c.drawImage(art(this.enemy, '', this.flash > 0 && this.flash % .06 > .03), -8, -rows);
    c.restore();
    if (low && !this.asleep && Math.sin(this.t * 5) > .2) { c.fillStyle = '#ffb0a1'; c.font = '900 13px sans-serif'; c.textAlign = 'center'; c.fillText('ﾊｧ ﾊｧ', 150, G - 84); }
    if (low && !this.asleep) for (let k = 0; k < 3; k++) { const q = (this.t * .9 + k * .12) % 1; c.globalAlpha = .5 * (1 - q); c.fillStyle = '#e8dcd6'; c.fillRect(152 - q * 22, G - 38 - k * 5 - q * 8, 4 + q * 5, 4 + q * 5); c.globalAlpha = 1; }   // 荒い息
  }
  private hero(c: CanvasRenderingContext2D, f: Fighter, i: number) {
    const [sx, sy] = SPOT[i]!, G = this.ground, S = 3.4;
    if (this.down === f.id) { c.save(); c.translate(sx + 6, G + sy + 14); c.rotate(-Math.PI / 2); c.scale(2.8, 2.8); c.drawImage(art('hero', f.color), 0, 0); c.restore(); return; }
    if (!f.awake && this.pillows.includes(f.id)) { const px = sx + 58, py = G + sy + 6; c.globalAlpha = .3 + .15 * Math.sin(this.t * 4); c.fillStyle = '#ffd768'; c.fillRect(px - 7, py - 19, 17, 25); c.globalAlpha = 1; c.fillStyle = '#14101f'; c.fillRect(px - 1, py - 17, 5, 15); c.fillStyle = '#e9eefc'; c.fillRect(px, py - 16, 3, 13); c.fillStyle = '#ffd45a'; c.fillRect(px - 4, py - 3, 11, 3); }   // 枕元に置かれた力
    if (!f.awake) { c.save(); c.translate(sx, G + sy + 13); c.rotate(-Math.PI / 2); c.scale(2.5, 2.5); c.drawImage(art('hero', f.color), 0, 0); c.restore(); const d = (this.t * .5 + i * .3) % 1; c.globalAlpha = 1 - d; c.fillStyle = '#fff'; c.font = '900 13px sans-serif'; c.textAlign = 'left'; c.fillText('z', sx + 30 + d * 10, G + sy - 20 - d * 16); c.globalAlpha = 1; return; }
    const mine = this.who === f.id, l = this.lunge.get(f.id) ?? 0, x = sx + (134 - sx) * l, y = G + sy - 14 * S + 6 + Math.round(Math.sin(this.t * 2.6 + i) * 1.2) - (this.shout > 0 && this.who !== f.id || this.hop === f.id ? Math.abs(Math.sin(this.t * 11 + i * .7)) * 11 : 0);
    const hold = this.charge?.id === f.id, low = mine && this.step ? 3 : 0;
    c.fillStyle = '#0006'; c.beginPath(); c.ellipse(x + 26, G + sy + 6, 20, 4, 0, 0, 7); c.fill();
    if (mine && this.step >= 2) { const col = STEP[this.step - 1]!, n = this.step; for (let k = 0; k < 10 + n * 5; k++) { const q = (this.t * (1.1 + n * .25) + k * .137) % 1, a = k * 2.4; c.globalAlpha = (1 - q) * (.35 + n * .1); c.fillStyle = col; const z = 5 + n * 1.6; c.fillRect(x + 24 + Math.cos(a) * (24 - q * 12) - z / 2, y + 48 - q * (46 + n * 13), z, z); } c.globalAlpha = 1; }
    if (this.gifts.includes(f.id)) { for (let k = 0; k < 14; k++) { const q = (this.t * .8 + k * .071) % 1, a = k * 2.4; c.globalAlpha = 1 - q * q; c.fillStyle = k % 3 ? '#ffd768' : '#fff'; c.fillRect(x + 22 + Math.cos(a) * 25, y + 48 - q * 66, 5, 5); } c.globalAlpha = 1; }   // 置き土産を持っている
    if (hold) this.raised(c, x, y, S);
    c.save(); c.translate(x, y + low); c.scale(S, S * (1 - low * .02)); c.drawImage(art('hero', f.color), 0, 0); c.restore();
    if (mine && this.step >= 2) { const col = STEP[this.step - 1]!, p = .55 + .35 * Math.sin(this.t * 22); c.globalAlpha = p; c.fillStyle = col; c.fillRect(x + 14.1 * S, y + 3.4 * S + low, S * 1.3, S * 4.6); c.globalAlpha = p * .35; c.fillRect(x + 13.3 * S, y + 2.4 * S + low, S * 3, S * 6.4); c.globalAlpha = 1; }
    if (this.shout > 0 && this.who !== f.id) { const v = Math.sin(this.t * 24) * 1.5; c.font = `900 ${this.shoutTone ? 17 : 14}px "Zen Maru Gothic",sans-serif`; c.textAlign = 'center'; c.strokeStyle = '#140808'; c.lineWidth = 4; c.fillStyle = ['#fff', '#58d68a', '#ff6a55'][this.shoutTone]!; const t = this.shoutText[i] ?? ''; const tx = Math.max(c.measureText(t).width / 2 + 5, x + 24), ty = y - (i === 1 ? 32 : 12) + v; c.strokeText(t, tx, ty); c.fillText(t, tx, ty); }
    if (this.steam === f.id) for (let k = 0; k < 5; k++) { const q = (this.t * .7 + k * .2) % 1; c.globalAlpha = .4 * (1 - q); c.fillStyle = '#ffd9c8'; c.fillRect(x + 12 + (k * 11) % 27, y - q * 20, 4, 4); c.globalAlpha = 1; }
  }
  /** 振りかぶったまま光る大剣。承認が入るほど大きく明るくなる */
  private raised(c: CanvasRenderingContext2D, x: number, y: number, S: number) {
    const v = this.charge!.level, len = 58 + v * 34, w = 10 + v * 6; c.save(); c.translate(x + 9 * S, y + 5 * S); c.rotate((x < 70 ? .8 : .4) + Math.sin(this.t * 9) * .015 * (1 + v));
    c.globalAlpha = .18 + v * .3; c.fillStyle = v > .9 ? '#ffd768' : '#e98a4a'; c.fillRect(-w, -len - 6, w * 2, len + 8); c.globalAlpha = 1; c.fillStyle = '#14101f'; c.fillRect(-w / 2 - 2, -len - 2, w + 4, len + 2); c.fillStyle = v > .9 ? '#fff3c4' : '#c9d1e0'; c.fillRect(-w / 2, -len, w, len); c.fillStyle = '#fff'; c.fillRect(-w / 2, -len, 2, len); c.fillStyle = '#ffd45a'; c.fillRect(-w / 2 - 5, -4, w + 10, 5); c.restore();
  }

  /** 1発当てる。grade は 0弱 1中 2強 3会心 4承認攻撃 */
  hit(dmg: number, grade: number, tint = '#fff') {
    const G = this.ground, cx = 198 + Math.random() * 20, cy = G - 52 + Math.random() * 16 - 8, z = [.35, .6, 1, 1.7, 2.3][grade]!;
    this.push = Math.min(1.5, [.18, .42, .85, 1.35, 1.6][grade]!); this.squash = [.15, .35, .7, 1.1, 1.3][grade]!; this.flash = .06 + grade * .06;
    if (!this.calm) { this.shake = [1.5, 4, 9, 17, 24][grade]!; this.freeze = [0, .035, .085, .15, .22][grade]!; if (grade >= 3) this.zoom = grade === 4 ? .16 : .1; }
    const a = -.7 + (Math.random() - .5) * .7; this.cuts.push({ x: cx, y: cy, a, len: 70 + z * 74, w: 6 + z * 13, t: 0, life: .2 + z * .1, color: tint });
    if (grade >= 3) this.cuts.push({ x: cx, y: cy, a: a + 1.5, len: 60 + z * 74, w: 6 + z * 12, t: -.04, life: .45, color: '#fff' });
    this.burst(cx, cy, [3, 7, 15, 34, 60][grade]!, [70, 110, 170, 260, 330][grade]!, grade >= 3 ? ['#ffd768', '#fff', '#ff6f58'] : ['#fff1e6', tint, '#c98a5e'], 2 + grade * .7);
    this.nums.push({ v: String(dmg), x: grade >= 3 ? 184 : cx - 10 + Math.random() * 20, y: grade >= 3 ? G - 14 : G - 58 + Math.random() * 14, t: 0, life: [.6, .8, 1.1, 1.7, 2.2][grade]!, size: [17, 23, 34, 62, 76][grade]! * (dmg > 99 && grade > 2 ? .74 : 1), color: grade >= 3 ? '#ffd768' : grade === 2 ? '#ffb59f' : '#fff1e6' });
    sfx.hit(Math.min(3, grade));
  }
  rushIn(id: string, ms = 90) { const from = performance.now(); return new Promise<void>(r => { const f = () => { const p = ms ? Math.min(1, (performance.now() - from) / ms) : 1; this.lunge.set(id, p * p); if (p < 1) requestAnimationFrame(f); else r(); }; f(); }); }
  back(id: string, ms = 190) { const from = performance.now(), s = this.lunge.get(id) ?? 1; const f = () => { const p = Math.min(1, (performance.now() - from) / ms); this.lunge.set(id, s * (1 - p)); if (p < 1) requestAnimationFrame(f); }; f(); }
  /** 起きている仲間の追撃。見た目だけで、ダメージはない */
  async follow(except: string) {
    for (const f of this.fighters.slice(0, 4).filter(x => x.awake && x.id !== except)) {
      void this.rushIn(f.id, 80).then(() => { this.cuts.push({ x: 196 + Math.random() * 26, y: this.ground - 60 + Math.random() * 40, a: Math.random() * 3, len: 90, w: 9, t: 0, life: .22, color: f.color }); this.push = Math.max(this.push, .5); this.squash = .4; this.shake = this.calm ? 0 : Math.max(this.shake, 5); sfx.hit(1); this.back(f.id); });
      await new Promise(r => setTimeout(r, 120));
    }
  }
  /** 5人目以降の人が攻撃する時は、画面の中へ入れ替える */
  bring(id: string) {
    const i = this.fighters.findIndex(f => f.id === id); if (i < 0) return;
    if (i > 3) { const list = [...this.fighters]; [list[2], list[i]] = [list[i]!, list[2]!]; this.fighters = list; }
    const f = this.fighters.find(x => x.id === id)!; if (!f.awake) this.fighters = this.fighters.map(x => x === f ? { ...f, awake: true } : x);
  }
  /** 5人目以降の人を、寝ているかどうかは変えずに画面の中へ入れる */
  show(id: string) { const i = this.fighters.findIndex(f => f.id === id); if (i > 3) { const list = [...this.fighters]; [list[2], list[i]] = [list[i]!, list[2]!]; this.fighters = list; } }
  /** 承認攻撃を構えている人を、画面の中に立たせる */
  stand(id: string) { this.bring(id); }
  async hush(ms: number, wait: (ms: number) => Promise<unknown>, dark: number) { sfx.hush(); this.darkTo = dark; this.onHush(true); await wait(ms); this.darkTo = 0; this.dark = 0; this.onHush(false); }

  /** 留守中の攻撃や、長押しの連続攻撃を短く流す。speed は1が標準で、小さいほど速い */
  async replay(actor: string, a: AttackResult, skipped: () => boolean, onHit: () => void, speed = 1) {
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, skipped() ? 0 : ms * speed));
    this.bring(actor);
    await this.rushIn(actor, skipped() ? 0 : 60 + 60 * speed); this.hit(a.total, a.tier, '#fff'); onHit();
    if (a.tier === 3) { sfx.crit(); if (!skipped()) void this.follow(actor); await wait(500); }
    this.back(actor, 90 + 100 * speed); await wait(260);
  }
  /** 承認がそろった承認攻撃 */
  async fire(actor: string, a: AttackResult, skipped: () => boolean, onHit: () => void) {
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, skipped() ? 0 : ms));
    this.bring(actor); this.charge = { id: actor, level: 1 }; this.who = actor; this.shout = 1; const [x, y] = this.at(actor); this.burst(x + 40, y - 80, 18, 120, ['#ffd768', '#fff']);
    await wait(900); this.shout = 0;
    if (!skipped()) await this.hush(700, wait, .96);
    this.charge = null; await this.rushIn(actor, skipped() ? 0 : 70); this.hit(a.total, 4, '#ffd768'); sfx.crit(); onHit();
    await wait(420); if (!skipped()) void this.follow(actor); await wait(700); this.back(actor); this.who = ''; await wait(600);
  }
  /** 承認攻撃を引いた瞬間 */
  appear(id: string) { sfx.found(); this.flash = .3; const [x, y] = this.at(id); this.burst(x + 30, y - 60, 26, 150, ['#ffd768', '#e98a4a', '#fff']); }
  /** 承認が1人入った */
  cheer(id: string) { const [x, y] = this.at(id); this.burst(x + 40, y - 80, 14, 110, ['#ffd768', '#fff']); }
  /** ゲージが1本なくなって、敵がのけぞる */
  stagger() { this.push = Math.max(this.push, 1); this.squash = Math.max(this.squash, .8); sfx.step(3); }
}
