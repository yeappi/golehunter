// 戦闘の演出だけを担当する。結果は呼び出し前に確定・保存されている
import type { AttackResult } from '../domain/quest.js';
import { drawSprite, spriteHeight } from './sprites.js';

const AURA = ['#e8ecff', '#4fa8ff', '#52e08a', '#ff5a6a', 'rainbow'];
const W = 320, H = 200, GROUND = 164;
const SPOTS = [[104, 0], [66, -8], [30, 2], [80, 18]] as const;
export interface Fighter { id: string; color: string; active: boolean }

export class Stage {
  private ctx: CanvasRenderingContext2D;
  private auraNow: number | null = null;
  /** ボタンなど、画面の外側もオーラの色に合わせる */
  onAura: (aura: number | null) => void = () => {};
  private get aura() { return this.auraNow; }
  private set aura(v: number | null) { this.auraNow = v; this.onAura(v); }
  private actor = ''; private lunge = 0; private shake = 0; private flash = 0; private slash = 0;
  private numbers: { v: number; t: number; x: number }[] = [];
  private t = 0; private running = false;
  fighters: Fighter[] = [];
  enemy = 'moth'; menace = false; defeated = false; guarded = false;

  constructor(private canvas: HTMLCanvasElement) {
    canvas.width = W; canvas.height = H;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }
  start() {
    if (this.running) return;
    this.running = true;
    const loop = () => { if (!this.running) return; this.draw(); requestAnimationFrame(loop); };
    loop();
  }
  stop() { this.running = false; }

  private color(i: number) { return AURA[i] === 'rainbow' ? `hsl(${(this.t * 9) % 360} 95% 65%)` : AURA[i]!; }

  private backdrop(c: CanvasRenderingContext2D) {
    c.fillStyle = '#120c0c'; c.fillRect(-8, 0, W + 16, H);
    for (let y = 0; y < 15; y++) for (let x = -1; x < 14; x++) {       // すすけたレンガ
      c.fillStyle = (x * 7 + y * 13) % 5 === 0 ? '#281818' : '#1e1313';
      c.fillRect(x * 26 + (y % 2) * 13, y * 10, 24, 8);
    }
    const glow = c.createRadialGradient(246, 34, 4, 246, 34, 120);     // 赤い看板のにじみ
    glow.addColorStop(0, `rgba(230,60,44,${this.t % 190 < 5 ? 0.15 : 0.42})`); glow.addColorStop(1, 'rgba(230,60,44,0)');
    c.fillStyle = glow; c.fillRect(-8, 0, W + 16, H);
    c.fillStyle = '#ff6a55'; c.fillRect(226, 22, 40, 3); c.fillRect(226, 43, 40, 3); c.fillRect(226, 22, 3, 24); c.fillRect(263, 22, 3, 24);
    c.fillStyle = '#ffb0a1'; c.fillRect(235, 30, 22, 2); c.fillRect(239, 36, 14, 2);
    c.fillStyle = '#191112'; c.fillRect(-8, 150, W + 16, 50);
    c.fillStyle = '#2b1d1d'; for (let i = 0; i < 12; i++) c.fillRect(i * 31, 160 + (i % 3) * 12, 20, 3);
    c.fillStyle = 'rgba(230,60,44,.16)'; c.fillRect(176, 184, 96, 5);  // 水たまりの映り込み
  }

  private draw() {
    const c = this.ctx; this.t++;
    c.save(); c.translate(this.shake > 0 ? (this.t % 2 ? 4 : -4) : 0, 0);
    this.backdrop(c);
    const bob = (n: number) => (Math.floor((this.t + n * 9) / 24) % 2) * 2;

    const shown = this.fighters.slice(0, SPOTS.length), lying = shown.filter(f => !f.active && f.id !== this.actor);
    shown.map((f, i) => ({ f, i })).filter(({ f }) => !lying.includes(f)).sort((a, b) => SPOTS[a.i]![1] - SPOTS[b.i]![1]).forEach(({ f, i }) => {
      const [sx, sy] = SPOTS[i]!, x = f.id === this.actor ? sx + (160 - sx) * this.lunge : sx;
      if (f.id === this.actor && this.aura !== null) {
        c.fillStyle = this.color(this.aura); c.globalAlpha = 0.7;
        for (let k = 0; k < 18; k++) c.fillRect(x - 4 + ((k * 23) % 54), GROUND + sy - ((this.t * 3 + k * 17) % 58), 3, 10);
        c.globalAlpha = 1;
      }
      drawSprite(c, 'hero', x, GROUND + sy - 42 + bob(i), 3, false, f.color);
    });
    lying.forEach((f, i) => {                                          // まだ記録していない人は、手前で寝転がる
      const x = 12 + i * 50, y = 204;
      c.save(); c.translate(x, y); c.rotate(-Math.PI / 2); drawSprite(c, 'hero', 0, 0, 3, false, f.color); c.restore();
      const drift = (this.t + i * 40) % 120;
      c.fillStyle = '#fff'; c.globalAlpha = 1 - drift / 140; c.textAlign = 'left'; c.font = '900 17px "Zen Maru Gothic", sans-serif';
      c.fillText('z', x - 2 + drift / 10, y - 36 - drift / 6); c.globalAlpha = 1;
    });

    const ey = GROUND + 4 - spriteHeight(this.enemy) * 6;
    if (this.menace && !this.defeated) {                               // 予兆。説明はしない
      c.fillStyle = '#ff3b2a'; c.globalAlpha = 0.14 + 0.1 * Math.sin(this.t / 8);
      c.beginPath(); c.arc(248, ey + 40, 62, 0, 7); c.fill(); c.globalAlpha = 1;
    }
    if (this.guarded) { c.strokeStyle = '#8fe0d0'; c.lineWidth = 3; c.beginPath(); c.arc(248, ey + 40, 56, 0, 7); c.stroke(); }
    if (!this.defeated) drawSprite(c, this.enemy, 200 + (this.menace && this.t % 16 < 8 ? 1 : 0), ey - bob(0), 6, this.flash > 0 && this.t % 4 < 2);
    if (this.slash > 0) {
      c.fillStyle = this.color(this.aura ?? 0);
      for (let i = 0; i < 24; i++) c.fillRect(210 + i * 3, ey + i * 3 + (12 - this.slash) * 2, 8, 5);
    }
    c.font = '900 22px "Zen Maru Gothic", sans-serif'; c.textAlign = 'center';
    this.numbers = this.numbers.filter(n => n.t-- > 0);
    for (const n of this.numbers) {
      const y = 76 - (40 - n.t);
      c.fillStyle = '#120c0c'; c.fillText(String(n.v), n.x + 2, y + 2);
      c.fillStyle = '#fff1e6'; c.fillText(String(n.v), n.x, y);
    }
    c.restore();
    if (this.shake > 0) this.shake--;
    if (this.flash > 0) this.flash--;
    if (this.slash > 0) this.slash--;
  }

  private async strike(hit: number, i: number, heavy: boolean, wait: (ms: number) => Promise<void>) {
    this.lunge = 1; await wait(90);
    this.slash = 12; this.flash = 14; this.shake = heavy ? 16 : 6;
    this.numbers.push({ v: hit, t: 40, x: 225 + (i % 3) * 24 });
  }

  /** 自分の攻撃。push() は PUSH が押されるか自動進行するまで待つ */
  async play(actor: string, a: AttackResult, push: () => Promise<void>, skipped: () => boolean, onHit: (dealt: number) => void) {
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, skipped() ? 0 : ms));
    this.actor = actor;
    this.aura = Math.min(a.tier, Math.floor(Math.random() * 3));       // 最初の色は結果と固定対応にしない
    await wait(450);
    let dealt = 0;
    const askAt = a.hits.length > 1 ? 1 : a.tier >= 2 || Math.random() < 0.15 ? 0 : -1;
    for (let i = 0; i < a.hits.length; i++) {
      if (i === askAt && !skipped()) {
        await push();
        this.aura = a.tier >= 2 ? a.tier + 1 + (a.tier === 3 ? 0 : -Math.round(Math.random())) : Math.min(3, this.aura + Math.round(Math.random()));
        await wait(350);
      }
      await this.strike(a.hits[i]!, i, a.tier >= 2, wait);
      onHit(dealt += a.hits[i]!);
      await wait(150); this.lunge = 0; await wait(180);
    }
    await wait(350);
    this.aura = null; this.lunge = 0; this.actor = '';
  }

  /** 留守中の攻撃や、長押しの連続攻撃を短く流す。speed は1が標準で、小さいほど速い */
  async replay(actor: string, a: AttackResult, skipped: () => boolean, speed = 1) {
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, skipped() ? 0 : ms * speed));
    this.actor = actor; this.aura = Math.min(4, a.tier + Math.round(Math.random()));
    await wait(160); await this.strike(a.total, 1, a.tier >= 2, wait);
    await wait(160); this.lunge = 0; await wait(200);
    this.aura = null; this.actor = '';
  }
}
