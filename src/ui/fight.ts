// 1回の攻撃の進行。結果はサーバー（world.ts）が先に決めて保存しているので、ここは順番と見せ方だけを受け持つ
import type { Command, Result } from '../app/commands.js';
import type { GroupView } from '../app/view.js';
import type { Attack } from '../app/world.js';
import { CONFIG } from '../config.js';
import { KIND_NAME, handName, handOf, isRare, reachOf, showOf, type Show } from '../domain/dice.js';
import { Stage } from './battle.js';
import { esc } from './html.js';
import { alliesHtml, betHtml, buzz, hitPad, panelHtml, pastHtml, pips, setAp, setFoe, setPad, smallDie, type PadState } from './screens/battle.js';
import { sfx, wake } from './sound.js';
import { SOUND, VOICES as V } from './voices.js';

type Body = Command extends infer C ? C extends { id: string } ? Omit<C, 'id'> : never : never;
export interface Host {
  me: string;
  group(): GroupView;
  send(cmd: Body): Promise<Result | null>;
  busy(on: boolean): void;                  // 攻撃の間、画面の描き替えを止める
  news(): Attack[];                         // まだ見せていない、仲間の攻撃と承認攻撃
  done(questId: string): Promise<void>;     // 1回の攻撃が終わった
}
/** 見せる攻撃。サイコロのない、前の版の記録も受け取れる */
type Hit = Pick<Attack, 'hits' | 'total'> & Partial<Attack>;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const R = Math.random, AURA = ['none', 'green', 'red', 'gold'], GOLD = ['#ffd768', '#fff'];
const any = <T>(xs: readonly T[]) => xs[Math.floor(R() * xs.length)]!;

export class Fight {
  private box = document.querySelector<HTMLElement>('.battle')!;
  // 画面に出している数字。演出の途中では、保存ずみの数字より前の状態を見せる
  private hp = 0; private ap = 0; private dealt: Record<string, number> = {}; private seen = new Set<string>(); private past: number[][] = [];
  private pad: PadState = 'ready'; private aura = 0; private spin = 0; private callT = 0; private key = '';
  private fast = false; private holding = false; private hold = 0; private quitting = false;
  private pressed: (() => void) | null = null; private mash: (() => void) | null = null;
  running = false; private over: (() => void)[] = [];
  readonly stage: Stage;

  constructor(private host: Host) {
    const s = this.stage = new Stage($<HTMLCanvasElement>('stage')), btn = $('attack'); s.start();
    s.onFit = y => this.box.style.setProperty('--ey', `${y}px`); s.onHush = on => this.box.classList.toggle('hush', on);
    btn.addEventListener('pointerdown', e => {
      if (e.button) return;
      btn.setPointerCapture(e.pointerId);         // 指が少しずれても、押し続けていることにする
      this.press(); clearTimeout(this.hold);
      this.hold = window.setTimeout(() => { if (this.pad === 'bet' || !this.running) return; this.holding = true; this.pressed?.(); }, 420);
    });
    this.box.addEventListener('contextmenu', e => e.preventDefault());
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(n, () => { clearTimeout(this.hold); this.holding = false; });
    btn.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !btn.dataset.do) { e.preventDefault(); this.press(); } });
    btn.addEventListener('click', e => { if (!e.detail && !btn.dataset.do) this.press(); });   // 読み上げソフトからの操作
  }
  stop() { this.stage.stop(); clearInterval(this.spin); clearTimeout(this.callT); clearTimeout(this.hold); this.quitting = true; }

  /** 押す＝振る・止める。演出中に押すと早送り。長押しは、力がなくなるまで自動 */
  private press() {
    wake();
    if (this.mash) this.mash(); else if (this.pressed) this.pressed(); else if (this.running) this.fast = true;
    else if (this.pad === 'ready') void this.attack();
  }
  /** 画面を離れる時。残りを一気に進めて、終わるのを待つ */
  finish(): Promise<void> {
    if (!this.running) return Promise.resolve();
    this.quitting = true; this.holding = false; this.pressed?.();
    return new Promise(r => this.over.push(r));
  }

  // ---- 画面に出す数字 ----
  private get members() { return this.host.group().members; }
  private name(id: string) { return this.members.find(m => m.id === id)?.name ?? '？'; }
  private get quest() { return this.host.group().quest!; }
  /** 保存ずみの状態に合わせる。攻撃の途中では呼ばない */
  sync(today: string) {
    const g = this.host.group(), q = this.quest, me = g.members.find(m => m.id === this.host.me)!, s = this.stage, w = g.strong, key = `${g.id}:${today}`;
    s.setPlace(q.place); s.refit();
    // 自分、今日攻撃した人、まだの人の順。画面に立つのは4人まで
    s.fighters = [me, ...g.members.filter(m => m !== me).sort((a, b) => b.damageToday - a.damageToday || Number(a.active) - Number(b.active))].map(m => ({ id: m.id, color: m.color, awake: m.active || m.id === me.id }));
    s.enemy = q.enemyId; s.defeated = q.status === 'won'; s.menace = q.menace; s.guarded = q.guarded; s.asleep = q.asleep;
    s.gifts = g.members.filter(m => m.gifted).map(m => m.id); s.pillows = g.members.filter(m => m.pillow).map(m => m.id); s.steam = q.spirit ? me.id : ''; s.down = s.hop = '';
    this.charge(); if (w) s.stand(w.userId);
    this.hp = q.hp; this.ap = me.ap; this.dealt = Object.fromEntries(g.members.filter(m => m.damageToday).map(m => [m.id, m.damageToday]));
    if (this.key !== key) { this.key = key; this.seen = new Set(Object.keys(this.dealt)); }
    const own = g.attacks.filter(a => a.userId === me.id && !a.auto && a.dice?.length === 3).slice(-5);
    this.past = own.map(a => a.dice!).reverse(); $('hist').innerHTML = pastHtml(this.past, false);
    this.drawHp(); this.drawAllies(); this.panel();
    if (!this.running) { this.setAura(0); this.slots([]); this.setPad(q.status !== 'active' ? 'next' : this.ap < CONFIG.attackCost ? 'empty' : 'ready'); if (!$('die').innerHTML) this.face(this.past[0]?.[2] ?? 1); }
  }
  private drawHp() { setFoe(this.quest, this.hp, () => this.stage.stagger()); this.stage.hp = this.hp / this.quest.maxHp; }
  private drawAllies() {
    const el = $('allies'), top = el.scrollTop, n = Object.keys(this.dealt).length;
    el.innerHTML = alliesHtml(this.host.group(), this.host.me, this.dealt, this.seen); el.scrollTop = top; this.seen = new Set(Object.keys(this.dealt));
    $('allies-more').hidden = n <= 4; $('allies-more').textContent = `ほか${n - 4}人`;
  }
  private hurt(id: string, n: number) { this.hp = Math.max(0, this.hp - n); if (n) this.dealt[id] = (this.dealt[id] ?? 0) + n; this.drawHp(); this.drawAllies(); }
  private charge() { const s = this.host.group().strong; this.stage.charge = s ? { id: s.userId, level: .85 * s.ok.length / s.need } : null; }
  /** 承認待ちの表示。倍プッシュの間は「止める」に場所をゆずる */
  panel() { const html = panelHtml(this.host.group(), this.members.find(m => m.id === this.host.me)!), el = $('panel'); if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; } el.hidden = !html || !$('ask').hidden; }
  private setPad(s: PadState) { this.pad = s; setPad(s, this.ap, this.aura); }

  // ---- 待つ ----
  private wait = (ms: number) => new Promise<void>(r => setTimeout(r, this.quitting ? 0 : this.fast ? Math.min(ms, 30) : this.holding ? ms * .45 : ms));
  /** 早送りできない間 */
  private hold_ = (ms: number) => new Promise<void>(r => setTimeout(r, this.quitting ? 0 : ms));
  /** ボタンが押されるまで待つ。長押し中は自動で進む */
  private until(s: PadState, auto = 170, limit = 0) {
    return new Promise<void>(done => {
      this.fast = false; this.setPad(s);
      const end = () => { clearTimeout(t); this.pressed = null; done(); }, t = this.quitting || this.holding || limit ? window.setTimeout(end, this.quitting ? 0 : this.holding ? auto : limit) : 0;
      this.pressed = end;
    });
  }

  // ---- サイコロ・色・文字 ----
  private face(n: number, cls = '') { clearInterval(this.spin); const d = $('die'); d.className = `die ${n === 1 ? 'ace' : ''} ${cls}`; d.innerHTML = pips(n); }
  private roll(slow = false) {
    clearInterval(this.spin); let n = 1 + Math.floor(R() * 6); const d = $('die');
    const next = () => { n = (n + Math.floor(R() * 5)) % 6 + 1; d.innerHTML = pips(n); d.className = `die roll ${slow ? 'slow' : ''} ${n === 1 ? 'ace' : ''}`; if (!this.fast) sfx.clack(slow ? 1 : .35); };
    next(); this.spin = window.setInterval(next, slow ? 135 : 65);
  }
  private land(n: number) { this.face(n, 'land'); sfx.clack(2); hitPad(); }
  /** 今の出目を、振っている人の頭の上に1つずつ載せる */
  private slots(d: readonly number[], rare = false, who = this.host.me, done = false) {
    const el = $('cur'), cv = $('stage'), [x, y] = this.stage.at(who), up = this.stage.fighters.find(f => f.id === who)?.awake ?? true;
    el.style.left = `${(x + 25) / 270 * cv.clientWidth}px`; el.style.top = `${(y - (up ? 50 : 18)) / this.stage.H * cv.clientHeight}px`;
    el.className = rare ? 'heat' : ''; el.innerHTML = d.map((n, i) => smallDie(n, i === d.length - 1 && !rare && !done ? 'new' : '')).join('');
  }
  private setAura(n: number) {
    const old = this.aura, s = this.stage; this.aura = n; this.box.dataset.aura = AURA[n]; s.step = n ? n + 1 : 0; s.who = this.running ? this.host.me : '';
    if (n > old) { sfx.step(n + 1); const [x, y] = s.at(this.host.me); s.burst(x + 26, y - 30, 10 + n * 8, 90 + n * 40, [['#fff'], ['#58d68a'], ['#ff4b38', '#ffb39f'], GOLD][n]!); }
  }
  private lampsOff(n: number) { document.querySelectorAll('#base .lamp').forEach((l, i) => l.classList.toggle('dead', i % 3 < n)); this.box.dataset.off = String(n); }
  /** 大きな文字。技の名前と、熱くなるところだけに使う。画面を見れば分かることは書かない */
  private call(text: string, tone = '', ms = 1000) {
    if (this.quitting) return;
    const c = $('call'); clearTimeout(this.callT); c.innerHTML = `<b>${esc(text)}</b>`; c.className = tone; void c.offsetWidth; c.classList.add('on');
    this.callT = window.setTimeout(() => c.classList.remove('on'), this.fast ? 350 : ms);
  }
  /** 頭の上に出す声や数字。画面の外にはみ出さない。画面に立っていない人は黙っている */
  private mark(id: string, tone: number, v = '!') {
    const s = this.stage, i = s.fighters.findIndex(f => f.id === id); if (i < 0 || i > 3 || this.quitting) return;
    const [x, y] = s.at(id), long = v.length > 2 && !/^\d+$/.test(v), size = long ? 14 + tone * 1.5 : 24 + tone * 5, half = v.length * size / 2 + 5;
    s.nums = s.nums.filter(n => n.by !== id);
    s.nums.push({ v, by: id, x: Math.min(265 - half, Math.max(half, x + 25)), y: !s.fighters[i]!.awake ? y - 4 : s.ground - [68, 88, 46, 24][i]!, t: 0, life: 1.35, size, color: ['#fff', '#58d68a', '#ff6a55', '#ffd768'][tone]! });
  }
  /** 全員で叫ぶ。前の声は消す */
  private shout(lines: readonly string[], tone: number) { const s = this.stage, pool = [...lines].sort(() => R() - .5); s.nums = s.nums.filter(n => !n.by); s.shoutText = s.fighters.map((_, i) => pool[i % pool.length]!); s.shoutTone = tone; s.shout = 1; }
  /** 仲間が声を出す。n 人まで、少しずつずれて。寝ている人も、たまに寝言を言う */
  private cheer(lines: readonly string[], n = 1, tone = 0, except = this.host.me) {
    const s = this.stage, seen = s.fighters.slice(0, 4), pool = [...lines], who = seen.filter(m => m.awake && m.id !== except && m.id !== this.host.me).sort(() => R() - .5).slice(0, n);
    who.forEach((m, i) => { const t = pool.splice(Math.floor(R() * pool.length), 1)[0]; if (t) setTimeout(() => { this.mark(m.id, tone, t); s.hop = m.id; setTimeout(() => { if (s.hop === m.id) s.hop = ''; }, 420); }, i * 150); });
    const z = seen.find(m => !m.awake); if (z && n > 1 && R() < .3) setTimeout(() => this.mark(z.id, 0, any(V.asleep)), 380);
  }

  // ---- 予告 ----
  private async omen(p: Show) {
    const s = this.stage, mates = s.fighters.slice(0, 4).filter(m => m.awake);
    if (p.scene === 'freeze') {
      this.box.classList.add('freeze'); s.freeze = 1.15; await this.hold_(1150);
      this.box.classList.remove('freeze'); sfx.crit(); s.shake = 20; s.flash = .2; buzz([60, 40, 120]); this.setAura(3); await this.wait(700);
    }
    if (p.scene === 'twitch') { s.push = .55; s.squash = .5; sfx.step(1); s.shake = 4; s.burst(206, s.ground + 4, 9, 80, ['#c9b8ae', '#8d7c74']); s.nums.push({ v: 'ビクッ', x: 206, y: s.ground - 46, t: 0, life: .9, size: 21, color: '#fff1e6' }); await this.wait(380); }
    if (p.scene === 'line') { const m = mates.find(x => x.id !== this.host.me); if (m) { this.cheer(V.before[p.tone]!, 1, p.tone); sfx.step(p.tone + 1); await this.wait(480); } }
    if (p.scene === 'pack') { this.cheer(V.pack, 2, 2); sfx.found(); s.shake = 9; for (const m of mates) { void s.rushIn(m.id, 170).then(() => { s.push = Math.max(s.push, .4); sfx.clack(2); s.back(m.id, 330); }); await this.wait(120); } await this.wait(480); }
  }
  /** 3つ目が止まらない。押すほど揺れる。出たら必ず強以上 */
  private async noStop() {
    const s = this.stage, [x, y] = s.at(this.host.me), end = performance.now() + 1700; let n = 0;
    this.box.classList.add('reach', 'wild'); sfx.reach();
    this.mash = () => { n++; hitPad(); sfx.step(Math.min(6, 1 + n / 2)); s.shake = Math.min(16, 4 + n); this.box.style.setProperty('--wild', String(Math.min(1, n / 8))); };
    while (performance.now() < end && !this.quitting) { this.roll(); s.shake = Math.max(s.shake, 3); s.burst(x + 25, y - 60, 3, 130, ['#ff9a4a', '#ffd768']); await this.hold_(160); }
    this.mash = null; this.box.style.removeProperty('--wild');
    await s.hush(320, this.hold_, .95); s.flash = .15; s.shake = 18; sfx.crit(); this.box.classList.remove('reach', 'wild');
  }
  /** サイコロを3つ、順に止める。力1つ分の間は、止めると次が自動で回る */
  private async throw(dice: readonly number[], p: Show, early = false) {
    const s = this.stage, got: number[] = []; this.slots(got); this.box.classList.toggle('backspin', p.scene === 'reverse');
    for (let i = 0; i < 3; i++) {
      const near = i === 2 ? reachOf(dice) : null, hot = !!near;
      if (hot) { this.box.classList.add('reach'); this.shout(p.aura[2] >= 2 ? V.hot : V.reach, p.aura[2] >= 2 ? 2 : 0); sfx.reach(); s.zoom = .05; }
      this.roll(hot); if (i || !early) await this.until('spin'); wake();
      if (p.scene === 'stutter' && i === 1) { this.box.classList.add('freeze'); s.freeze = .38; await this.hold_(380); this.box.classList.remove('freeze'); }
      if (p.scene === 'nostop' && i === 2) await this.noStop();
      const slip = i === 2 && p.slide; this.land(slip || dice[i]!);
      if (slip) { await this.wait(520); if (!this.fast) { $('die').classList.add('tip'); await this.wait(260); this.roll(true); await this.wait(420); } this.land(dice[2]!); s.shake = 6; }
      got.push(dice[i]!); this.slots(got); this.setAura(Math.max(this.aura, p.aura[i]!)); this.setPad('run');
      if (p.scene === 'dark') { if (i < p.offs) { this.lampsOff(i + 1); sfx.beat(i); if (i === 2) s.shake = 8; } else if (i === p.offs) { this.lampsOff(0); sfx.tick(0); } }
      if (i < 2) await this.wait(230);
    }
    this.box.classList.remove('reach', 'backspin'); s.shout = 0;
    const { hand, eye } = handOf(dice), rare = isRare(hand), pin = hand === 'pin', [x, y] = s.at(this.host.me);
    this.slots(got, rare); this.past = [[...dice], ...this.past].slice(0, 5); $('hist').innerHTML = pastHtml(this.past, true);
    if (rare) { sfx.up(pin ? 5 : 3); s.flash = .06; s.shake = pin ? 14 : 6; s.burst(x + 25, y - 60, pin ? 44 : 18, pin ? 230 : 140, GOLD); this.call(handName(hand, eye), 'gold', pin ? 1300 : 800); await this.wait(pin ? 900 : 480); }
    else if (hand === 'hifumi') { sfx.reach(); s.shake = 10; this.call(handName(hand, eye), '', 800); await this.wait(600); }
  }

  // ---- 攻撃を見せる ----
  private async stumble(id: string, fake = false) {
    const s = this.stage, [x, y] = s.at(id); await s.rushIn(id, 110); s.lunge.set(id, 0); s.down = id;
    if (id === this.host.me) this.mark(id, 0, any(V.me.miss)); this.cheer(V.miss, 1 + Number(R() < .4), 0, id);
    sfx.dud(); s.shake = 5; s.burst(x + 28, y + 4, 16, 110, ['#c9b8ae', '#8d7c74', '#5c4f4a']);
    if (!fake) { await this.wait(760); s.down = ''; }
  }
  /** ヒフミを外した。こけた上に、敵のゲージが戻る */
  private async foeHealed(id: string, n: number) {
    const s = this.stage; await this.stumble(id, true);
    this.hp = Math.min(this.quest.maxHp, this.hp + n); this.drawHp(); sfx.dud(); s.push = .6; s.shake = 8;
    s.burst(206, s.ground - 30, 34, 130, ['#58d68a', '#b6f5cd']); this.call(`敵が${n}回復`, '', 1400);
    s.nums.push({ v: `+${n}`, x: 196, y: s.ground - 30, t: 0, life: 1.4, size: 44, color: '#58d68a' }); await this.wait(1100); s.down = '';
  }
  private async blow(a: Hit & { userId: string }) {
    const s = this.stage, id = a.userId, mine = id === this.host.me, level = a.level ?? (a.tier ?? 0) + 1, kind = a.kind ?? 'slash'; s.bring(id);
    if (a.foeHeal) return this.foeHealed(id, a.foeHeal);
    if (!a.hits.length) return this.stumble(id);
    if (level >= 4 && mine) { this.mark(id, 3, any(V.me.crit)); await this.wait(420); } else if (level === 3 && mine) { this.mark(id, 0, any(V.me.strong)); await this.wait(150); }
    if (level >= 4) await s.hush(this.fast ? 0 : level === 5 ? 650 : 420, this.wait, .95);
    // 種類ごとの違いは動きで見せる。大斬りと一撃必殺は大剣、突きはまっすぐ刺す
    if (kind === 'cleave' || kind === 'slay') { s.charge = { id, level: 1 }; sfx.up(4); await this.wait(kind === 'slay' ? 900 : 480); this.charge(); }
    if (level >= 4) this.call((a.bet ?? 0) > 0 ? `${2 ** a.bet!}倍！` : KIND_NAME[kind], 'gold', 1500);
    const up = s.fighters.slice(0, 4).filter(m => m.awake);
    for (let i = 0; i < a.hits.length; i++) {
      const who = kind === 'all' ? up[i % up.length]!.id : id, last = i === a.hits.length - 1, n = a.hits[i]!;
      if (!i || kind === 'all') await s.rushIn(who, this.fast || this.quitting ? 0 : 85);
      s.hit(n, kind === 'all' ? 2 : last ? Math.max(0, level - 1) : Math.min(Math.max(0, level - 1), 1), level >= 4 ? '#ffd768' : '#fff'); this.hurt(id, n);
      if (kind === 'thrust') { s.cuts.length = 0; s.cuts.push({ x: 196, y: s.ground - 42, a: 0, len: 210, w: 15, t: 0, life: .34, color: '#cfe6ff' }); s.push = 1.3; }
      if (last) {
        s.nums.push({ v: any(SOUND[level]!), x: level >= 4 ? 178 : 206, y: s.ground + 27, t: 0, life: .5 + level * .15, size: 13 + level * 4, color: level >= 3 ? '#ff8a5c' : '#e6d8cf' });
        if (level >= 4) { sfx.crit(); if (!this.quitting) { setTimeout(() => { void s.follow(id); }, 260); setTimeout(() => this.cheer(V.crit, 2, 3, id), 520); } }
        else if (level === 3) this.cheer(V.strong, 1 + Number(R() < .5), 0, id); else if (level === 2 && R() < .4) this.cheer(V.mid, 1, 0, id); else if (level === 1 && R() < .22) this.cheer(V.weak, 1, 0, id);
      }
      await this.wait(last ? 90 : kind === 'all' ? 210 : 130); if (last || kind === 'all') s.back(who);
    }
    if (a.hits.length > 1) { await this.wait(140); s.nums.push({ v: String(a.total), x: 184, y: s.ground - 14, t: 0, life: 1.4, size: level >= 4 ? 70 : 44, color: '#ffd768' }); s.shake = 8; }
    await this.wait([0, 210, 280, 420, 900, 1100][level]!);
  }

  // ---- 特殊攻撃 ----
  /** 光を人から人へ飛ばす */
  private async fly(from: string, to: string) {
    const s = this.stage, a = s.at(from), b = s.at(to), dy = s.fighters.find(f => f.id === to)?.awake === false ? 6 : 40;
    for (let i = 0; i <= 14; i++) { const t = i / 14; s.burst(a[0] + 25 + (b[0] - a[0]) * t, a[1] - 40 + (b[1] - dy - a[1] + 40) * t - Math.sin(t * 3.14) * 46, 3, 40, GOLD); await this.wait(28); }
  }
  private async gain(n: number) { for (let i = 0; i < n; i++) { setAp(++this.ap, true); sfx.tick(3 + i * 2); this.mark(this.host.me, 3, `+${i + 1}`); await this.wait(260); } }
  private async heal(h: NonNullable<Attack['heal']>) {
    const s = this.stage, me = this.host.me; sfx.found();
    if (h.to === 'me') { this.call(`力 +${h.n}`, 'gold', 1300); await this.gain(h.n); this.cheer(V.heal, 1); await this.wait(350); return; }
    if (h.to === 'all') {
      this.call('みんなの力 +1', 'gold', 1400); const up = s.fighters.slice(0, 4).filter(m => h.got?.includes(m.id));
      await Promise.all(up.map(m => this.fly(me, m.id))); up.forEach(m => { this.mark(m.id, 3, '+1'); s.cheer(m.id); }); await this.gain(1); await this.wait(300); this.cheer(V.thanks, 2, 0); await this.wait(450); return;
    }
    const id = h.user!; s.show(id); this.call(`${this.name(id)}に 力 +${h.n}`, 'gold', 1500); await this.fly(me, id); sfx.up(3); s.cheer(id); this.mark(id, 3, `+${h.n}`);
    if (h.later) { s.pillows = [...s.pillows, id]; await this.wait(500); this.cheer(V.wakeUp, 1); await this.wait(450); }
    else { s.hop = id; await this.wait(420); this.mark(id, 0, any(V.thanks)); await this.wait(500); s.hop = ''; }
  }
  /** 仲間が引いた回復が届く */
  private async present(from: string, n: number) { this.stage.show(from); sfx.found(); this.call(`${this.name(from)}から 力 +${n}`, 'gold', 1500); this.mark(from, 0, any(V.give)); await this.fly(from, this.host.me); await this.gain(n); await this.wait(300); }
  private async rush(a: Attack, more: Attack[]) {
    const s = this.stage, me = this.host.me, plain = (dice: number[], level: number) => ({ ...showOf({ dice, level }, R), scene: null, slide: null }); let up = 1;
    sfx.found(); this.box.classList.add('chain'); s.flash = .1; s.shake = 10; $('count').innerHTML = ''; this.call('連チャン突入！', 'gold', 1200); await this.wait(900);
    for (let i = 0; i < more.length; i++) {
      const b = more[i]!, n = i + 1; this.setAura(0); await this.throw(b.dice!, plain(b.dice!, b.level!));
      if (isRare(handOf(b.dice!).hand)) up *= 2;
      this.mark(me, Math.min(3, 1 + Math.floor(n / 2)), V.rush[Math.min(i, V.rush.length - 1)]!); if (n > 1) this.cheer(V.reach, 1);
      $('count').innerHTML = `<b>${n}<small>連</small></b>${up > 1 ? `<i>威力×${up}</i>` : ''}`; await this.blow(b);
    }
    if (Array.isArray(a.end)) { this.setAura(0); await this.throw(a.end, plain(a.end, 0)); sfx.dud(); if (more.length) this.cheer(V.rushEnd, 2); if (more.length > 1) this.call(`${more.length}連！`, 'gold', 1200); await this.wait(more.length > 1 ? 1000 : 500); }
    this.box.classList.remove('chain');
  }
  private async relay(a: Attack, more: Attack[]) {
    const s = this.stage, me = this.host.me; sfx.found(); this.shout(V.relay, 1); this.call('リレー', 'gold', 1100); await this.wait(900); s.shout = 0; this.setAura(1); this.slots([]);
    for (const b of more) {
      const d = b.dice![0]!; s.show(b.userId); this.mark(b.userId, 1, any(V.relay)); this.roll(); await this.wait(520); this.land(d); this.slots([d], false, b.userId); await this.wait(160);
      await s.rushIn(b.userId, 85); s.hit(b.total, d > 3 ? 2 : 1, s.fighters.find(f => f.id === b.userId)?.color); this.hurt(b.userId, b.total); s.back(b.userId); await this.wait(330);
    }
    if (typeof a.end === 'string') {
      const id = a.end; s.show(id); this.face(1, 'gone'); sfx.dud(); this.slots([1], false, id); $('cur').classList.add('gone');
      this.call(`${this.name(id)}が寝てる…`, 'bad', 1500); this.mark(me, 2, any(V.wakeUp)); this.cheer(V.wakeUp, 2, 2); await this.wait(1400);
    } else if (this.hp) { this.cheer(V.crit, 2, 3); sfx.up(4); this.call('全員つながった！', 'gold', 1200); await this.wait(900); }
  }
  private async gift(to: string) { const s = this.stage; sfx.found(); s.show(to); await this.fly(this.host.me, to); this.call(`${this.name(to)}へ置き土産`, 'gold', 1200); this.mark(to, 3, any(V.gift)); s.cheer(to); s.gifts = [...s.gifts, to]; await this.wait(350); }
  /** 倍プッシュ。勝負か、今の威力で止めるか。出目も結果もサーバーが決める */
  private async bet() {
    const s = this.stage, me = this.host.me, close = () => { $('bet').hidden = $('ask').hidden = true; this.panel(); this.setPad('run'); };
    sfx.found(); this.call('倍プッシュ', 'gold', 1100);
    for (let first = true; ; first = false) {
      const b = this.quest.bet; if (!b) return close();
      this.setAura(0); this.setAura(b.hint); this.slots([]); this.face(5);
      $('bet').innerHTML = betHtml(b.now); $('bet').className = first ? 'late' : ''; $('bet').hidden = false;
      $('ask').innerHTML = `<button id="stop"><b>${b.now}</b>で止める</button>`; $('ask').hidden = false; $('panel').hidden = true;
      setTimeout(() => { if (this.pad === 'bet') this.cheer(V.bet, 2); }, first ? 1000 : 0); this.fast = false; this.setPad('bet');
      const go = !this.quitting && await new Promise<boolean>(done => {
        // 長押しのままなら、少し待って自動で止める。指を離せば自分で選べる
        let held = 0; const t = window.setInterval(() => { held = this.holding ? held + 100 : 0; if (held >= 1300) end(false); }, 100);
        const end = (v: boolean) => { clearInterval(t); this.pressed = null; done(v); };
        this.pressed = () => end(!this.quitting); $('stop').onclick = () => { wake(); end(false); };
      });
      $<HTMLButtonElement>('stop').disabled = true;
      if (go) { this.box.classList.add('reach'); this.shout(V.hot, 0); this.roll(true); }   // 待つ間も回しておく
      const r = await this.host.send({ type: 'quest.bet', groupId: this.host.group().id, go });
      if (r?.type !== 'bet') { s.shout = 0; this.box.classList.remove('reach'); this.face(5); return close(); }
      if (go) {
        await this.until('spin'); s.shout = 0; this.box.classList.remove('reach');
        this.land(r.die); this.slots([r.die]); this.setPad('run'); await this.wait(420);
        if (r.now) { sfx.up(3); s.flash = .06; this.mark(me, 3, String(r.now)); this.cheer(V.won, 2); await this.wait(620); }
      }
      if (!r.attack) continue;
      close();
      if (!r.now) { this.slots([]); setTimeout(() => this.cheer(V.lost, 2), 500); }
      return this.blow(r.attack);
    }
  }

  // ---- 進行 ----
  private begin() { this.running = true; this.fast = false; this.quitting = false; this.host.busy(true); }
  private async end(questId: string) {
    this.stage.who = ''; this.running = false; this.fast = false;
    const over = this.over.splice(0), again = this.holding && !this.quitting; this.quitting = false; this.host.busy(false);
    await this.host.done(questId); over.forEach(f => f());
    if (again && this.holding && !over.length && this.pad === 'ready') void this.attack();
  }
  async attack() {
    if (this.running) return;
    this.begin(); hitPad();
    const s = this.stage, g = this.host.group(), me = this.host.me, questId = this.quest.id, waiting = g.strong?.id;
    // 返事を待つ間も、サイコロはもう回っている。その間に押したら、1つ目を止めたことにする
    let early = false; this.roll(); this.pressed = () => { early = true; };
    const r = await this.host.send({ type: 'quest.attack', groupId: g.id }); this.pressed = null;
    if (r?.type !== 'attack') { this.holding = false; this.face(this.past[0]?.[2] ?? 1); return this.end(questId); }
    const a = r.attack, dice = a.dice!, p = showOf({ dice, level: a.level!, extra: a.extra }, R);   // 結果はもう確定して保存済み。以下は見せ方だけ
    this.ap--; s.steam = ''; s.gifts = s.gifts.filter(x => x !== me); this.setAura(0); this.setPad('run');
    await this.omen(p); await this.throw(dice, p, early);
    await this.wait([90, 260, 480, 700][p.aura[2]]!);              // 出目が見えてから、当たるまでの間
    if (p.push) { sfx.found(); this.shout(p.aura[2] >= 2 ? V.hot : V.reach, p.aura[2] >= 2 ? 2 : 0); await this.until('push', 500, 2300); wake(); hitPad(true); sfx.beat(2); s.shout = 0; this.setPad('run'); }
    if (a.extra === 'double') await this.bet();
    else if (p.scene === 'revive') {                               // 一度外したと見せる
      await this.stumble(me, true); s.darkTo = .8; await this.wait(650); s.darkTo = 0; s.down = '';
      sfx.up(4); s.flash = .1; s.shake = 12; this.call('まだだ！！', 'heat', 900); this.setAura(Math.max(2, p.aura[2])); await this.wait(480); await this.blow(a);
    } else await this.blow(a);
    this.lampsOff(0);
    if (this.quest.spirit) { this.mark(me, 0, V.next); s.steam = me; }
    if (a.extra === 'rush' && (r.more.length || a.end)) await this.rush(a, r.more);
    if (a.extra === 'relay' && (r.more.length || a.end)) await this.relay(a, r.more);
    if (a.gift) await this.gift(a.gift);
    if (a.heal) await this.heal(a.heal);
    this.setAura(0); this.slots([]); this.face(dice[2]!);
    const w = this.host.group().strong;
    if (w?.mine && w.id !== waiting) { sfx.found(); s.appear(me); this.call('承認攻撃', 'gold', 1200); this.mark(me, 2, any(V.me.ask)); this.charge(); this.panel(); buzz([30, 40, 60]); await this.wait(500); }
    await this.news(); await this.fall();
    return this.end(questId);
  }
  private async fall() {
    const s = this.stage; if (this.hp > 0 || s.defeated) return;
    s.defeated = true; s.burst(206, s.ground - 45, 60, 260, [...GOLD, '#ff6f58']); sfx.jackpot(); this.call('討伐成功', 'gold', 2400); this.cheer(V.kill, 2, 3); this.holding = false; await this.wait(900);
  }
  /** 仲間の攻撃と、承認がそろった攻撃を流す。準備ができた物が、今の攻撃の後で勝手に出る */
  private async news() {
    const s = this.stage;
    for (const a of (this.pending ?? this.host.news()).slice(-6)) {
      if (a.strong) { s.charge = null; $('panel').hidden = true; await s.fire(a.userId, a, () => this.fast || this.quitting, () => { this.hurt(a.userId, a.total); setTimeout(() => this.cheer(V.crit, 2, 3, a.userId), 400); }); this.panel(); continue; }
      s.show(a.userId);
      if (a.gifted || (a.level ?? 0) >= 4 && !a.auto) { this.mark(a.userId, 3, any(V.relay)); await this.wait(300); if (a.dice?.length === 3) { this.slots(a.dice, isRare(handOf(a.dice).hand), a.userId, true); await this.wait(350); } s.gifts = s.gifts.filter(x => x !== a.userId); await this.blow(a); this.slots([]); }
      else if (a.foeHeal) await this.foeHealed(a.userId, a.foeHeal);
      else if (!a.total) await this.stumble(a.userId);
      else await s.replay(a.userId, a, () => this.fast || this.quitting, () => this.hurt(a.userId, a.total));
      const h = a.heal; if (h && (h.user === this.host.me || h.got?.includes(this.host.me)) && !h.later) await this.present(a.userId, h.n);
    }
  }
  /** 開いた時や、何もしていない時に届いた分。sync の後なので、数字を攻撃の前まで戻してから流す */
  async replay(list: Attack[], today: string) {
    if (this.running || !list.length) return;
    this.begin(); this.setPad('run');
    const shown = list.slice(-6), me = this.host.me;
    this.hp = Math.min(this.quest.maxHp, this.hp + shown.reduce((n, a) => n + a.total - (a.foeHeal ?? 0), 0)); this.stage.defeated = false;
    for (const a of shown) { if (a.day === today && a.total) { const n = (this.dealt[a.userId] ?? 0) - a.total; if (n > 0) this.dealt[a.userId] = n; else delete this.dealt[a.userId]; }
      const h = a.heal; if (h && (h.user === me || h.got?.includes(me)) && !h.later) this.ap = Math.max(0, this.ap - h.n); }
    this.seen = new Set(Object.keys(this.dealt)); this.setPad('run'); this.drawHp(); this.drawAllies();
    this.pending = shown; await this.news(); this.pending = null; await this.fall();
    return this.end(this.quest.id);
  }
  pending: Attack[] | null = null;                 // replay で流す分。host.news() の代わりに使う
}
