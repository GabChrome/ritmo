// Stylized front/back body as SVG, drawn with natural proportions (about 7.5 heads tall).
// Every shape is drawn for the right half and mirrored; muscles carry data-m so taps and colours map to muscle groups.
const MIRROR = 'transform="translate(200 0) scale(-1 1)"';
const el = (tag, a, extra = '') => `<${tag} ${a} ${extra}/>`;
const both = (tag, a, m) => [[m, el(tag, a)], [m, el(tag, a, MIRROR)]];
const path = (m, d) => both('path', `d="${d}"`, m);

const BASE = [
  el('ellipse', 'cx="100" cy="31" rx="16.5" ry="21"'),
  el('path', 'd="M91 50 L109 50 L108 68 L92 68 Z"'),
  el('path', 'd="M100 64 L108 64 Q126 68 140 77 Q138 100 133 118 Q127 150 126 172 Q134 192 134 212 L100 218 L66 212 Q66 192 74 172 Q73 150 67 118 Q62 100 60 77 Q74 68 92 64 Z"'),
  ...['', MIRROR].flatMap(t => [
    el('path', 'd="M140 79 Q155 80 157 98 Q158 126 154 150 L141 150 Q141 118 135 99 Z"', t),
    el('path', 'd="M154 148 Q159 170 161 196 L151 198 Q143 176 141 148 Z"', t),
    el('ellipse', 'cx="157" cy="210" rx="6" ry="11"', t),
    el('path', 'd="M101 212 L134 210 Q143 250 131 298 L110 298 Q99 252 101 212 Z"', t),
    el('ellipse', 'cx="120" cy="302" rx="11.5" ry="10"', t),
    el('path', 'd="M109 308 Q106 342 112 378 L127 378 Q133 342 131 308 Z"', t),
    el('path', 'd="M110 376 L128 376 Q134 386 130 391 L108 391 Q106 382 110 376 Z"', t),
  ])
].join('');

const DELT = 'M134 78 Q153 76 157 97 Q156 113 146 117 Q138 101 132 88 Z';
const MUSCLES = {
  front: [
    ...path('spalle', DELT),
    ...path('petto', 'M101 80 Q122 76 136 90 Q134 110 122 119 Q108 121 101 113 Z'),
    ...path('bicipiti', 'M142 100 Q152 100 153 118 Q153 136 149 146 L142 146 Q139 124 142 100 Z'),
    ...[124, 143, 162].flatMap(y => both('rect', `x="103" y="${y}" width="16" height="16" rx="6"`, 'addome')),
    ...path('quadricipiti', 'M103 222 L132 220 Q138 250 130 290 L112 290 Q103 255 103 222 Z'),
    ...path('polpacci', 'M110 314 Q109 340 113 366 L125 366 Q130 340 129 314 Z'),
  ],
  back: [
    ...path('schiena', 'M101 66 L108 66 Q124 70 136 80 L118 104 L101 97 Z'),
    ...path('schiena', 'M104 102 Q124 110 132 110 Q128 142 122 166 Q110 172 102 164 Z'),
    ...path('spalle', DELT),
    ...path('tricipiti', 'M142 98 Q153 98 154 118 Q154 136 149 146 L142 146 Q138 124 142 98 Z'),
    ...path('glutei', 'M101 196 Q122 190 134 202 Q139 223 118 229 Q103 227 101 217 Z'),
    ...path('femorali', 'M103 233 L132 231 Q138 258 130 292 L112 292 Q103 264 103 233 Z'),
    ...path('polpacci', 'M109 310 Q105 332 112 352 Q118 367 126 352 Q132 332 130 310 Z'),
  ],
};

// colorOf(muscle) -> CSS color or null (muscle drawn neutral).
export function bodySVG(side, colorOf, { interactive = false, label = side === 'front' ? 'Corpo, fronte' : 'Corpo, retro' } = {}) {
  const parts = MUSCLES[side].map(([m, e]) => {
    const c = colorOf(m);
    const attrs = `data-m="${m}" class="mu${c ? ' on' : ''}" style="--c:${c || 'var(--mu-off)'}"${interactive ? ' data-act="muscle"' : ''}`;
    return e.replace(/^<(\w+) /, `<$1 ${attrs} `);
  }).join('');
  return `<svg class="body face ${side}" viewBox="30 0 140 400" role="img" aria-label="${label}"><defs><linearGradient id="bg-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--b1)"/><stop offset="1" style="stop-color:var(--b2)"/></linearGradient></defs><g class="base">${BASE}</g>${parts}</svg>`;
}
