// すべてオリジナルのドット絵
const PALETTE: Record<string, string> = {
  k: '#14101f', w: '#f4efe2', s: '#f2c29a', h: '#6b3f2a', b: '#3f7fd1', B: '#28559a', g: '#c9d1e0',
  y: '#ffd45a', o: '#e8883a', r: '#d9485f', R: '#9c2b47', p: '#8c6fd6', P: '#5a4399', c: '#8fe0d0', C: '#4aa89c',
};
const ART: Record<string, string[]> = {
  hero: [
    '......kkkk......', '.....khhhhk.....', '....khhhhhhk....', '....khsssshk....', '....kskssksk..g.',
    '.....kssssk..gk.', '....kkrrrrkk.gk.', '...kbbbrrbbbkgk.', '..kskbbbbbbkyyy.', '..kkkbbbbbbkkyk.',
    '....kBBBBBBk....', '....kBBkkBBk....', '....khhk.khhk...', '...khhhk.khhhk..',
  ],
  moth: [
    '..k..........k..', '...k........k...', '.kkkk..kk..kkkk.', 'kppppkkPPkkppppk', 'kpyyppkPPkppyypk',
    'kpyypppPPpppyypk', 'kppppPkwwkPppppk', '.kpppPkwkkPpppk.', '..kkkPkPPkPkkk..', '...kpppPPpppk...',
    '..kppyppppyppk..', '..kpppk..kpppk..', '...kkk....kkk...',
  ],
  daruma: [
    '.....kkkkkk.....', '...kkrrrrrrkk...', '..krrrrrrrrrrk..', '.krrwwwwwwwwrrk.', '.krwwwwwwwwwwrk.',
    'krrwkkkwwkkkwrrk', 'krrwwwwwwwwwwrrk', 'krrrwwwkkwwwrrrk', 'krrrrwwwwwwrrrrk', 'kRrryyrrrryyrrRk',
    'kRRrrryyyyrrrRRk', '.kRRRRRRRRRRRRk.', '..kkkkkkkkkkkk..',
  ],
  ghost: [
    '.....kkkkkk.....', '...kkcccccckk...', '..kcccccccccck..', '.kccwkcccwkcccck', '.kcckkccckkccck.',
    '.kccccccccccccwk', 'kcccccrrrrcccck.', 'kccccccrrccccck.', 'kCccccccccccccCk', '.kCccccccccccCk.',
    '.kCCccCCccCCcCk.', '..kk.kk..kk.kk..',
  ],
  gold: [
    '.......kk.......', '......kyyk......', '..kkkkyyyykkkk..', '..kyyyyyyyyyyk..', '...kyyyyyyyyk...',
    '...kykyyyykyk...', '..kyyyyyyyyyyk..', '.kyyoyykkyyoyyk.', '.kyyyyyyyyyyyyk.', '..koyyyyyyyyok..',
    '...kkkkkkkkkk...',
  ],
};
export function drawSprite(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale: number, flash = false, shirt?: string) {
  ART[name]!.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    ctx.fillStyle = flash ? '#ffffff' : shirt && (ch === 'b' || ch === 'B') ? shirt : PALETTE[ch]!;
    ctx.fillRect(Math.round(x + i * scale), Math.round(y + j * scale), scale, scale);
  }));
}
export const spriteHeight = (name: string) => ART[name]!.length;

/** 画面の部品として使うドット絵 */
export function spriteSvg(name: string, scale: number, shirt?: string): string {
  const rows = ART[name]!, w = rows[0]!.length;
  const dots = rows.flatMap((row, y) => [...row].map((ch, x) => ch === '.' ? '' :
    `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${shirt && (ch === 'b' || ch === 'B') ? shirt : PALETTE[ch]}"/>`)).join('');
  return `<svg class="sprite" style="width:${w * scale}px;height:${rows.length * scale}px" viewBox="0 0 ${w} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${dots}</svg>`;
}
