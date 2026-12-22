// Tiny pixel-art icons as inline SVG (crisp at any integer scale).
const svg = (w, h, body, cls = '') =>
  `<svg class="px-icon ${cls}" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;

// Icon drawn as text: one character per pixel, looked up in `colors`; '.' is empty.
const INK = '#1a1426';
function grid(rows, colors, cls) {
  const paths = Object.entries(colors).map(([ch, fill]) => {
    let d = '';
    rows.forEach((row, y) => {
      for (const m of row.matchAll(new RegExp(`${ch}+`, 'g'))) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`;
    });
    return d ? `<path fill="${fill}" d="${d}"/>` : '';
  });
  return svg(rows[0].length, rows.length, paths.join(''), cls);
}
const STAR = [
  '.....k.....',
  '....kak....',
  '....kak....',
  'kkkkaaakkkk',
  'kaaaaaaaaak',
  '.kaaaaaaak.',
  '..kaaaaak..',
  '..kaaaaak..',
  '.kaabbbaak.',
  '.kbbkkkbbk.',
  '.kkk...kkk.',
];
const TROPHY = [
  '..kkkkkkk..',
  'kkkaaaabkkk',
  'kakaaaabkak',
  'kakaaaabkak',
  '.kkaaaabkk.',
  '..kaaaabk..',
  '...kaabk...',
  '....kbk....',
  '...kaabk...',
  '..kaaaabk..',
  '..kkkkkkk..',
];

const MEDAL = [
  'krrk.kttk',
  'krrkkkttk',
  '.krrkttk.',
  '..kkkkk..',
  '.kaaaaak.',
  '.kaabbak.',
  '.kaabbak.',
  '.kbaaabk.',
  '..kkkkk..',
];

const DICE = [
  '.kkkkkkkkk.',
  'kwwwwwwwwwk',
  'kwrrwwwrrwk',
  'kwrrwwwrrwk',
  'kwwwwwwwwwk',
  'kwwwwrwwwwk',
  'kwwwwwwwwwk',
  'kwrrwwwrrwk',
  'kwrrwwwrrwk',
  'ksssssssssk',
  '.kkkkkkkkk.',
];

export const ICONS = {
  dice: grid(DICE, { k: INK, w: '#fff6e0', s: '#d9c79c', r: '#ff4f5e' }, 'dice'),
  medal: grid(MEDAL, { k: INK, r: '#ff4f5e', t: '#2fa7b0', b: '#e0a83a', a: '#ffd166' }, 'medal'),
  calendar: svg(
    9,
    9,
    '<path fill="#1a1426" d="M2 0h1v2H2zM6 0h1v2H6zM0 1h9v1H0zM0 2h1v6H0zM8 2h1v6H8zM0 8h9v1H0z"/>' +
      '<path fill="#ff4f5e" d="M1 2h7v2H1z"/><path fill="#fff6e0" d="M1 4h7v4H1z"/><path fill="#ff6fa8" d="M3 5h3v2H3z"/>',
    'calendar',
  ),
  flag: svg(
    9,
    9,
    '<path fill="#1a1426" d="M2 0h1v8H2z"/><path fill="#ff4f5e" d="M3 0h3v1H3zM3 1h5v1H3zM3 2h3v1H3z"/>' +
      '<path fill="#6cc24a" d="M0 8h9v1H0zM0 7h2v1H0zM3 7h6v1H3z"/>',
    'flag',
  ),
  bag: svg(
    8,
    9,
    '<path fill="#1a1426" d="M2 0h4v1H2zM2 1h1v2H2zM5 1h1v2H5zM0 3h8v6H0z"/>' +
      '<path fill="#ffd166" d="M1 4h6v4H1z"/><path fill="#e0a83a" d="M1 7h6v1H1zM3 5h2v1H3z"/>',
    'bag',
  ),
  coin: svg(
    7,
    7,
    '<path fill="#1a1426" d="M2 0h3v1H2zM1 1h1v1H1zM5 1h1v1H5zM0 2h1v3H0zM6 2h1v3H6zM1 5h1v1H1zM5 5h1v1H5zM2 6h3v1H2z"/>' +
      '<path fill="#ffd166" d="M2 1h3v1H2zM1 2h5v3H1zM2 5h3v1H2z"/><path fill="#e0a83a" d="M3 2h1v3H3z"/>',
    'coin',
  ),
  flame: svg(
    7,
    8,
    '<path fill="#ff4f5e" d="M3 0h1v1H3zM2 1h2v1H2zM2 2h3v1H2zM1 3h5v1H1zM0 4h7v3H0zM1 7h5v1H1z"/>' +
      '<path fill="#ffd166" d="M3 3h1v1H3zM2 4h3v2H2zM3 6h1v1H3z"/>',
    'flame',
  ),
  star: grid(STAR, { k: INK, a: '#ffd166', b: '#e0a83a' }, 'star'),
  play: svg(6, 7, '<path fill="currentColor" d="M0 0h2v7H0zM2 1h2v5H2zM4 2h1v3H4zM5 3h1v1H5z"/>', 'play'),
  trophy: grid(TROPHY, { k: INK, a: '#ffd166', b: '#e0a83a' }, 'trophy'),
  trophyEmpty: grid(TROPHY, { k: '#8f8064', a: '#d3c4a0', b: '#bcab84' }, 'trophy empty'),
  lock: svg(
    7,
    8,
    '<path fill="#1a1426" d="M2 0h3v1H2zM1 1h1v3H1zM5 1h1v3H5zM0 3h7v5H0z"/><path fill="#ffd166" d="M3 5h1v2H3z"/>',
    'lock',
  ),
  starEmpty: grid(STAR, { k: INK, a: '#8d8199', b: '#776b85' }, 'star empty'),
};

export const stars = (n, of = 3) => ICONS.star.repeat(n) + ICONS.starEmpty.repeat(of - n);
