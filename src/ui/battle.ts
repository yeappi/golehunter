// 演出だけを担当する。結果は呼び出し前に確定・保存されている
import type { Attack } from '../domain/quest.js';
import { drawSprite, spriteHeight } from './sprites.js';

const AURA = ['#e8ecff', '#4fa8ff', '#52e08a', '#ff5a6a', 'rainbow'];
const W = 320, H = 200;

export class Stage {
  private ctx: CanvasRenderingContext2D;
  private aura: number | null = null;
  private lunge = 0; private shake = 0; private flash = 0; private slash = 0;
  private numbers: { v: number; t: number; x: number }[] = [];
  private t = 0;
  enemy = 'moth';
  menace = false;
  defeated = false;
  guarded = false;

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = W; canvas.height = H;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    const loop = () => { if (!canvas.isConnected && this.t > 0) return; this.draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  private color(i: number) { return AURA[i] === 'rainbow' ? `hsl(${(this.t * 9) % 360} 95% 65%)` : AURA[i]!; }

  private draw() {
    const c = this.ctx; this.t++;
    const sx = this.shake > 0 ? (this.t % 2 ? 4 : -4) : 0;
    c.save(); c.translate(sx, 0);
    c.fillStyle = '#1d1838'; c.fillRect(-8, 0, W + 16, H);
    c.fillStyle = '#f4efe2'; for (let i = 0; i < 26; i++) c.fillRect((i * 67) % W, (i * 29) % 110, 2, 2);
    c.fillStyle = '#ffd45a'; c.fillRect(258, 18, 20, 20); c.fillStyle = '#1d1838'; c.fillRect(266, 14, 18, 18);
    c.fillStyle = '#2b2450'; c.fillRect(-8, 156, W + 16, 44);
    c.fillStyle = '#3a3166'; for (let i = 0; i < 12; i++) c.fillRect(i * 30, 164 + (i % 3) * 9, 18, 3);

    const bob = Math.floor(this.t / 24) % 2 * 2;
    const hx = 36 + this.lunge * 110;
    if (this.aura !== null) {
      c.fillStyle = this.color(this.aura); c.globalAlpha = 0.7;
      for (let i = 0; i < 18; i++) {
        const rise = (this.t * 3 + i * 17) % 68;
        c.fillRect(hx + ((i * 23) % 62) - 6, 156 - rise, 4, 12);
      }
      c.globalAlpha = 1;
    }
    drawSprite(c, 'hero', hx, 100 + bob, 4);

    const ey = 156 - spriteHeight(this.enemy) * 6;
    if (this.menace) { // 予兆
      c.fillStyle = '#d9485f'; c.globalAlpha = 0.18 + 0.12 * Math.sin(this.t / 8);
      c.fillRect(190, ey - 8, 112, 156 - ey + 8); c.globalAlpha = 1;
    }
    if (this.guarded) { c.strokeStyle = '#8fe0d0'; c.lineWidth = 3; c.strokeRect(192, ey - 6, 108, 156 - ey + 6); }
    if (!this.defeated) drawSprite(c, this.enemy, 198 + (this.menace ? (this.t % 16 < 8 ? 1 : -1) : 0), ey - bob, 6, this.flash > 0 && this.t % 4 < 2);

    if (this.slash > 0) {
      c.fillStyle = this.color(this.aura ?? 0);
      for (let i = 0; i < 24; i++) c.fillRect(210 + i * 3, ey + i * 3 + (12 - this.slash) * 2, 8, 5);
    }
    c.font = '22px "DotGothic16", monospace'; c.textAlign = 'center';
    this.numbers = this.numbers.filter(n => n.t-- > 0);
    for (const n of this.numbers) {
      const y = 70 - (40 - n.t);
      c.fillStyle = '#14101f'; c.fillText(String(n.v), n.x + 2, y + 2);
      c.fillStyle = '#fff6c9'; c.fillText(String(n.v), n.x, y);
    }
    c.restore();
    if (this.shake > 0) this.shake--;
    if (this.flash > 0) this.flash--;
    if (this.slash > 0) this.slash--;
  }

  /** push() は PUSH が押されるか自動進行するまで待つ */
  async play(a: Attack, push: () => Promise<void>, skipped: () => boolean, onHit: (dealt: number) => void) {
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, skipped() ? 0 : ms));
    // 最初の色は結果と固定対応にしない
    this.aura = Math.min(a.tier, Math.floor(Math.random() * 3));
    await wait(450);
    let dealt = 0;
    const askAt = a.hits.length > 1 ? 1 : a.tier >= 2 || Math.random() < 0.15 ? 0 : -1;
    for (let i = 0; i < a.hits.length; i++) {
      if (i === askAt && !skipped()) {
        await push();
        this.aura = a.tier >= 2 ? a.tier + 1 + (a.tier === 3 ? 0 : -Math.round(Math.random())) : Math.min(3, this.aura + Math.round(Math.random()));
        await wait(350);
      }
      this.lunge = 1; await wait(90);
      dealt += a.hits[i]!;
      this.slash = 12; this.flash = 14; this.shake = a.tier >= 2 ? 16 : 6;
      this.numbers.push({ v: a.hits[i]!, t: 40, x: 225 + (i % 3) * 24 });
      onHit(dealt);
      await wait(150); this.lunge = 0; await wait(180);
    }
    await wait(350);
    this.aura = null;
  }
}
