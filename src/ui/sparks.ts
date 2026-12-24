// 残り時間の線の先に出る、小さな火花。クエストを見ている間だけ動く
const COLORS = ['#e8c9a8', '#c98a5e', '#a85a44'];
interface Dot { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string }
let frame = 0;

export function stopSparks() { cancelAnimationFrame(frame); frame = 0; }
export function startSparks() {
  if (frame || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  let dots: Dot[] = [], tips: [number, number][] = [], last = performance.now(), measured = 0, w = 0, h = 0;
  const draw = (now: number) => {
    const canvas = document.getElementById('sparks') as HTMLCanvasElement | null;
    if (!canvas) { frame = 0; return; }
    const c = canvas.getContext('2d')!, dt = Math.min(0.04, (now - last) / 1000); last = now;
    if (now - measured > 500 || !measured) {       // カードの位置は、ときどき測り直すだけにする
      measured = now;
      const box = canvas.parentElement!, o = box.getBoundingClientRect();
      if (box.clientWidth !== w || box.clientHeight !== h) { w = box.clientWidth; h = box.clientHeight; canvas.width = w * 2; canvas.height = h * 2; c.scale(2, 2); }
      tips = [...box.querySelectorAll('.g i')].map(e => { const r = e.getBoundingClientRect(); return [r.right - o.left, r.top - o.top + 1]; });
    }
    c.clearRect(0, 0, w, h);
    for (const [x, y] of tips) if (Math.random() < 6 * dt) {
      const a = Math.random() * Math.PI * 2, v = 12 + Math.random() * 26, life = 0.25 + Math.random() * 0.4;
      dots.push({ x, y, vx: Math.cos(a) * v + 4, vy: Math.sin(a) * v - 12, life, max: life, size: 1 + Math.random() * 0.6, color: COLORS[Math.floor(Math.random() * 3)]! });
    }
    dots = dots.filter(p => (p.life -= dt) > 0);
    for (const p of dots) { p.vy += 70 * dt; p.x += p.vx * dt; p.y += p.vy * dt; c.globalAlpha = Math.min(1, 2 * p.life / p.max); c.fillStyle = p.color; c.fillRect(p.x, p.y, p.size, p.size); }
    c.globalAlpha = 1;
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
}
