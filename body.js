// Stylized front/back body as SVG. Muscles carry data-m so taps and colors map to muscle groups.
const L = (tag, a) => `<${tag} ${a}/>`;
const mirror = (tag, a) => L(tag, a) + L(tag, a.replace(/cx="(\d+)"/, (_, x) => `cx="${200 - x}"`));

const BASE = [
  L('ellipse', 'cx="100" cy="32" rx="18" ry="22"'),
  L('rect', 'x="91" y="50" width="18" height="16" rx="6"'),
  L('path', 'd="M58 70 Q100 56 142 70 L148 120 Q142 168 134 204 L66 204 Q58 168 52 120 Z"'),
  mirror('ellipse', 'cx="45" cy="112" rx="12" ry="31"'),
  mirror('ellipse', 'cx="38" cy="172" rx="9" ry="29"'),
  mirror('circle', 'cx="35" cy="208" r="8"'),
  mirror('ellipse', 'cx="83" cy="252" rx="18" ry="50"'),
  mirror('ellipse', 'cx="81" cy="340" rx="12" ry="40"'),
  mirror('ellipse', 'cx="80" cy="386" rx="13" ry="6"'),
].join('');

const sym = (m, tag, a) => [[m, L(tag, a)], [m, L(tag, a.replace(/cx="(\d+)"/, (_, x) => `cx="${200 - x}"`))]];
const pathPair = (m, d) => [[m, L('path', `d="${d}"`)], [m, L('path', `d="${d}" transform="translate(200 0) scale(-1 1)"`)]];

const MUSCLES = {
  front: [
    ...sym('spalle', 'ellipse', 'cx="58" cy="80" rx="14" ry="12"'),
    ...pathPair('petto', 'M99 78 Q78 73 66 88 Q68 112 86 117 Q99 115 99 100 Z'),
    ...sym('bicipiti', 'ellipse', 'cx="46" cy="114" rx="8" ry="21"'),
    ...[124, 145, 166].flatMap(y => [88, 101].map(x => ['addome', L('rect', `x="${x}" y="${y}" width="11" height="18" rx="4"`)])),
    ...sym('quadricipiti', 'ellipse', 'cx="84" cy="250" rx="14" ry="42"'),
    ...sym('polpacci', 'ellipse', 'cx="80" cy="336" rx="8" ry="28"'),
  ],
  back: [
    ['schiena', L('path', 'd="M86 62 L114 62 L128 78 L100 96 L72 78 Z"')],
    ['schiena', L('path', 'd="M70 86 Q100 102 130 86 L126 150 Q100 170 74 150 Z"')],
    ...sym('spalle', 'ellipse', 'cx="58" cy="80" rx="14" ry="12"'),
    ...sym('tricipiti', 'ellipse', 'cx="44" cy="113" rx="9" ry="22"'),
    ...sym('glutei', 'ellipse', 'cx="86" cy="214" rx="16" ry="16"'),
    ...sym('femorali', 'ellipse', 'cx="84" cy="264" rx="13" ry="36"'),
    ...sym('polpacci', 'ellipse', 'cx="80" cy="330" rx="11" ry="28"'),
  ],
};

// colorOf(muscle) -> CSS color or null (muscle drawn neutral).
export function bodySVG(side, colorOf, { interactive = false, label = side === 'front' ? 'Corpo, fronte' : 'Corpo, retro' } = {}) {
  const parts = MUSCLES[side].map(([m, el]) => {
    const c = colorOf(m);
    const attrs = `data-m="${m}" class="mu${c ? ' on' : ''}" style="--c:${c || 'var(--mu-off)'}"${interactive ? ' data-act="muscle"' : ''}`;
    return el.replace(/^<(\w+) /, `<$1 ${attrs} `);
  }).join('');
  return `<svg class="body face ${side}" viewBox="0 0 200 400" role="img" aria-label="${label}"><g class="base">${BASE}</g>${parts}</svg>`;
}
