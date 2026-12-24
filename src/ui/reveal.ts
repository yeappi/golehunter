// カードの開封。結果はもう保存済みで、ここは見せ方だけ
import { CONFIG } from '../config.js';
import { sfx } from './sound.js';

const COLORS = [['#d8ccc4', '#8d7d77'], ['#8fd0ff', '#3f8fe0'], ['#ff9a7f', '#e2382b'], ['#fff0b0', '#ffb52e']];
const SMOKE = ['#5b4f4c', '#3a3130', '#2a2221'];
interface Dot { x: number; y: number; vx: number; vy: number; g: number; size: number; life: number; max: number; color: string }

export interface Reveal {
  card: HTMLElement; name: string; expect: number; rank: number; gained: number;
  under: boolean;                    // ガセ（期待より少ない）。しょぼく開く
  steps: number;                     // 色が上がる回数
  targets: HTMLElement[];            // モンスターごとの残り攻撃数
  onLand: (target: number, count: number) => void;
}

export async function playReveal(r: Reveal): Promise<void> {
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, jackpot = r.gained >= CONFIG.bonus.jackpotAp;
  const from = r.card.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.id = 'reveal'; layer.className = `r${r.rank}`; layer.setAttribute('role', 'status');
  layer.innerHTML = `<i class="rays"></i><canvas></canvas><div class="opening"><b>${r.name}</b><small>期待度</small><em>${r.expect}<i>%</i></em></div><p class="prize"></p>`;
  document.body.append(layer);
  const box = layer.querySelector<HTMLElement>('.opening')!, prize = layer.querySelector<HTMLElement>('.prize')!, canvas = layer.querySelector('canvas')!, c = canvas.getContext('2d')!;
  const W = layer.clientWidth, H = layer.clientHeight, cx = W / 2, cy = H * 0.46, dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = H * dpr; c.scale(dpr, dpr);

  // ---- 火花と煙 ----
  let dots: Dot[] = [], frame = 0, last = performance.now(), pull = 0;
  const burst = (n: number, speed: number, colors: string[], g = 700, size = 6) => { for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.25 + Math.random()), life = 0.45 + Math.random() * 0.55;
    dots.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.25, g, size: size * (0.5 + Math.random()), life, max: life, color: colors[i % colors.length]! });
  } };
  const draw = (now: number) => {
    const dt = Math.min(0.04, (now - last) / 1000); last = now;
    c.clearRect(0, 0, W, H);
    if (pull && Math.random() < pull) {          // 溜めの間、光の粒が吸い込まれる
      const a = Math.random() * Math.PI * 2, d = 150 + Math.random() * 90, life = 0.35;
      dots.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, vx: -Math.cos(a) * d / life, vy: -Math.sin(a) * d / life, g: 0, size: 5, life, max: life, color: COLORS[rank]![0]! });
    }
    dots = dots.filter(p => (p.life -= dt) > 0);
    for (const p of dots) { p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; c.globalAlpha = Math.min(1, 2 * p.life / p.max); c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    c.globalAlpha = 1; frame = requestAnimationFrame(draw);
  };
  box.style.width = `${Math.min(from.width, W - 24)}px`;
  let rank = r.rank;
  frame = requestAnimationFrame(draw);

  // ---- 待ち。タップすると、いまの段を終わらせて次へ ----
  let hurry = false, wakeUp: (() => void) | null = null;
  layer.addEventListener('pointerdown', () => { hurry = true; wakeUp?.(); });
  const wait = (ms: number) => hurry ? Promise.resolve() : new Promise<void>(done => { const end = () => { clearTimeout(t); wakeUp = null; done(); }, t = setTimeout(end, ms); wakeUp = end; });
  const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* 振動できない端末 */ } };

  try {
    if (!calm) {                                 // その場で震えてから、横長のまま前に出てくる
      layer.classList.add('wait'); sfx.beat(0); buzz(15);
      r.card.animate([0, -3, 3, -4, 4, -3, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 260 });
      await wait(260); layer.classList.remove('wait');
    }
    r.card.style.visibility = 'hidden';
    if (!calm) {
      box.animate([{ transform: `translate(${from.left + from.width / 2 - cx}px,${from.top + from.height / 2 - cy}px)` }, { transform: 'scale(1.06)', offset: 0.75 }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1)' });
      sfx.lift(); await wait(260);
      // 溜め。長さは毎回違い、鼓動がだんだん速くなる
      const [min, max] = CONFIG.reveal.charge, total = min + Math.random() * (max - min) + r.steps * CONFIG.reveal.perStep;
      layer.classList.add('charge');
      const beats = Math.max(3, Math.round(total / 190)), ups = Array.from({ length: r.steps }, (_, i) => Math.round(beats * (i + 1) / (r.steps + 1)));
      for (let i = 0; i < beats && !hurry; i++) {
        pull = 0.3 + 0.7 * i / beats; box.style.setProperty('--shake', `${1 + 5 * i / beats}px`); layer.style.setProperty('--leak', String(0.2 + 0.8 * i / beats));
        if (ups.includes(i)) { rank++; layer.classList.replace(`r${rank - 1}`, `r${rank}`); burst(22, 330, COLORS[rank]!); sfx.up(rank); buzz(25); box.animate([{ scale: 1.14 }, { scale: 1 }], { duration: 230, easing: 'ease-out' }); }
        else { sfx.beat(i); buzz(8); }
        await wait(total / beats * (1.35 - 0.7 * i / beats));
      }
      pull = 0; layer.classList.remove('charge'); layer.classList.add('hold');
      await wait(jackpot ? 520 : 140);           // 一瞬の静けさ
    }
    hurry = false;
    rank = r.rank + r.steps; layer.classList.remove('hold', 'charge', `r${r.rank}`); layer.className = `r${rank}`;
    if (!r.gained) {
      layer.classList.add('miss'); prize.textContent = 'ハズレ'; sfx.dud(); if (!calm) burst(26, 130, SMOKE, -160, 13);
      await wait(620); return;
    }
    layer.classList.add('open'); if (jackpot) layer.classList.add('jackpot'); if (r.under) layer.classList.add('under');
    prize.innerHTML = `<b>+${r.gained}</b><small>AP</small>`;
    if (jackpot) { sfx.jackpot(); buzz([60, 40, 60, 40, 160]); } else if (r.under) { sfx.dud(); buzz(12); } else { sfx.open(r.gained); buzz(45); }
    if (!calm && r.under) burst(14, 130, SMOKE, -160, 11);
    else if (!calm) burst(jackpot ? 170 : 26 + r.gained * 9, jackpot ? 720 : 330 + r.gained * 28, jackpot ? [...COLORS[3]!, '#fff', '#ff4b38'] : COLORS[rank]!);
    if (jackpot && !calm) { await wait(420); burst(90, 560, COLORS[3]!); await wait(780); } else await wait(480);
    // 回収。APが剣になって、それぞれのモンスターへ飛ぶ
    if (calm || hurry) { r.targets.forEach((_, t) => r.onLand(t, r.gained)); await wait(300); return; }
    layer.classList.add('collect');
    await Promise.all(r.targets.flatMap((el, t) => { const to = el.getBoundingClientRect(); return Array.from({ length: r.gained }, async (_, i) => {
      const s = document.createElement('i'); s.className = 'fly'; s.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14.500 14.500L5 5V3h2l9.500 9.500M11 17l6-6M15 15l5 5"/></svg>'; layer.append(s);
      const dx = to.left + 10 - cx, dy = to.top + to.height / 2 - cy, side = (i % 2 ? 1 : -1) * (40 + Math.random() * 70);
      await s.animate([{ transform: 'translate(0,0) scale(.4)', opacity: 0 }, { transform: `translate(${side}px,${30 + Math.random() * 50}px) scale(1.5) rotate(${side * 2}deg)`, opacity: 1, offset: 0.35 }, { transform: `translate(${dx}px,${dy}px) scale(.8) rotate(360deg)`, opacity: 1 }],
        { duration: 430, delay: i * 48, easing: 'ease-in', fill: 'both' }).finished;
      s.remove(); r.onLand(t, 1); if (!t) sfx.tick(i);
    }); }));
    await wait(130);
  } finally {
    cancelAnimationFrame(frame); r.card.style.visibility = '';
    layer.classList.add('bye'); setTimeout(() => layer.remove(), 170);
  }
}
