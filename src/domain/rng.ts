export type Rng = () => number; // 0以上1未満

export function pickWeighted<T>(rng: Rng, items: readonly T[], weight: (t: T) => number): T {
  const total = items.reduce((s, i) => s + weight(i), 0);
  let r = rng() * total;
  for (const item of items) {
    r -= weight(item);
    if (r < 0) return item;
  }
  return items[items.length - 1]!;
}

export const between = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
