// アイテムを使う演出。結果はもう保存済みで、ここは見せ方だけ
import { ITEMS, type ItemKind } from '../config.js';
import { itemName } from '../domain/items.js';
import { itemArt, rateText } from './screens/items.js';
import { sfx } from './sound.js';

export async function playUse(item: { kind: ItemKind; grade: number | null }, ok: boolean): Promise<void> {
  const layer = document.createElement('div');
  layer.id = 'use'; layer.setAttribute('role', 'status');
  layer.innerHTML = `<div class="big">${itemArt(item)}</div><p class="t">${itemName(item)}　${rateText(item.grade)}</p><p class="r"></p>`;
  document.body.append(layer);
  const big = layer.querySelector('.big')!, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let hurry = calm, wakeUp: (() => void) | null = null;
  layer.addEventListener('pointerdown', () => { hurry = true; wakeUp?.(); });
  const wait = (ms: number, always = false) => hurry && !always ? Promise.resolve() : new Promise<void>(done => { const end = () => { clearTimeout(t); wakeUp = null; done(); }, t = setTimeout(end, ms); wakeUp = end; });
  try {
    await wait(220);
    if (item.grade !== null) {                       // 必ず成功する物は溜めない
      big.className = 'big w1'; sfx.beat(0); await wait(620);
      big.className = 'big w2'; sfx.beat(3); await wait(440);
      big.className = 'big w3'; sfx.beat(6); await wait(ok ? 760 : 520 + Math.random() * 240);
    }
    big.className = 'big'; layer.className = ok ? 'ok' : 'ng'; hurry = false;
    layer.querySelector('.r')!.innerHTML = ok ? `成功！<small>${ITEMS[item.kind].done}</small>` : '失敗…';
    if (ok) sfx.open(8); else sfx.dud();
    try { navigator.vibrate?.(ok ? [40, 40, 90] : 20); } catch { /* 振動できない端末 */ }
    await wait(ok ? 1500 : 950, true);
  } finally { layer.remove(); }
}
