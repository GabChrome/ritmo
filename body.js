// Stylized anatomical figure as SVG (original drawing, about 7.5 heads tall).
// Shapes are drawn for the right half and mirrored. Tracked muscles carry data-m (tap + recovery colour);
// the rest are neutral anatomy shapes (class "mx") that only add realism.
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
    el('path', 'd="M153 198 Q164 200 165 214 Q164 226 158 228 Q153 220 151 206 Z"', t),
    el('path', 'd="M101 212 L134 210 Q143 250 131 298 L110 298 Q99 252 101 212 Z"', t),
    el('ellipse', 'cx="120" cy="302" rx="11.5" ry="10"', t),
    el('path', 'd="M109 308 Q106 342 112 378 L127 378 Q133 342 131 308 Z"', t),
    el('path', 'd="M110 376 L128 376 Q134 386 130 391 L108 391 Q106 382 110 376 Z"', t),
  ]),
].join('');

// Neutral anatomy (not tracked): drawn under the tracked muscles.
const nx = d => [el('path', `d="${d}" class="mx"`), el('path', `d="${d}" class="mx"`, MIRROR)].join('');
const DELT = 'M134 78 Q153 76 157 97 Q156 113 146 117 Q138 101 132 88 Z';
const FRONT_NEUTRAL = [
  'M108 64 Q124 68 136 79 L129 81 Q118 75 109 72 Z', // trapezius slope
  'M101 60 L107 59 L116 73 L109 75 Z', // neck
  'M124 121 Q131 125 130 150 Q128 166 124 172 Q121 150 120 128 Z', // obliques
  'M152 104 Q157 114 155 130 L153 146 Q152 126 150 106 Z', // triceps edge
  'M101 206 L118 210 L111 232 L101 226 Z', // hip flexor
  'M113 300 Q121 296 126 302 Q122 312 113 310 Z', // knee
].map(nx).join('');
const BACK_NEUTRAL = [
  'M101 60 L107 59 L116 73 L109 75 Z',
  'M152 104 Q157 114 155 130 L153 146 Q152 126 150 106 Z',
  'M124 120 Q131 124 130 150 Q128 166 124 172 Q121 150 120 128 Z', // obliques
  'M113 300 Q121 296 126 302 Q122 312 113 310 Z',
].map(nx).join('');

const MUSCLES = {
  front: [
    ...path('spalle', DELT),
    ...path('petto', 'M102 82 Q122 77 136 91 Q134 111 122 119 Q108 121 102 114 Z'),
    ...path('bicipiti', 'M142 100 Q152 100 153 118 Q153 136 149 146 L142 146 Q139 124 142 100 Z'),
    ...[123, 141, 159].flatMap(y => both('rect', `x="102" y="${y}" width="16" height="15.5" rx="5.5"`, 'addome')),
    ...path('avambracci', 'M153 152 Q158 172 160 194 L152 196 Q146 176 143 152 Z'),
    ...path('quadricipiti', 'M108 226 Q116 224 122 228 Q124 258 118 288 L112 288 Q106 258 108 226 Z'),
    ...path('quadricipiti', 'M124 224 Q136 226 135 250 Q133 272 128 288 L121 288 Q125 258 124 224 Z'),
    ...path('quadricipiti', 'M103 232 Q106 230 106 252 Q107 272 110 288 L105 288 Q100 262 103 232 Z'),
    ...path('polpacci', 'M112 316 Q111 340 114 366 L121 366 Q122 340 121 316 Z'),
    ...path('polpacci', 'M123 316 Q131 332 128 362 L123 362 Z'),
  ],
  back: [
    ...path('schiena', 'M101 66 L108 66 Q124 70 136 80 L118 104 L101 97 Z'),
    ...path('schiena', 'M104 104 Q126 110 133 108 Q129 142 123 168 Q111 172 103 164 Z'),
    ...path('schiena', 'M103 172 Q112 170 120 172 L118 193 Q110 198 103 193 Z'),
    ...path('spalle', DELT),
    ...path('tricipiti', 'M142 98 Q153 98 154 118 Q154 136 149 146 L142 146 Q138 124 142 98 Z'),
    ...path('avambracci', 'M153 152 Q158 172 160 194 L152 196 Q146 176 143 152 Z'),
    ...path('glutei', 'M101 198 Q122 192 134 204 Q139 224 118 230 Q103 228 101 218 Z'),
    ...path('femorali', 'M103 234 Q112 232 118 236 Q119 262 113 292 L108 292 Q102 266 103 234 Z'),
    ...path('femorali', 'M121 232 Q134 232 135 254 Q133 274 128 292 L119 292 Q123 262 121 232 Z'),
    ...path('polpacci', 'M109 312 Q106 334 111 354 Q115 364 119 352 Q121 332 119 312 Z'),
    ...path('polpacci', 'M122 312 Q123 332 121 352 Q126 364 130 350 Q133 332 129 312 Z'),
  ],
};

// colorOf(muscle) -> CSS color or null (muscle drawn neutral).
export function bodySVG(side, colorOf, { interactive = false, label = side === 'front' ? 'Corpo, fronte' : 'Corpo, retro' } = {}) {
  const parts = MUSCLES[side].map(([m, e]) => {
    const c = colorOf(m);
    const attrs = `data-m="${m}" class="mu${c ? ' on' : ''}" style="--c:${c || 'var(--mu-off)'}"${interactive ? ' data-act="muscle"' : ''}`;
    return e.replace(/^<(\w+) /, `<$1 ${attrs} `);
  }).join('');
  return `<svg class="body face ${side}" viewBox="30 0 140 400" role="img" aria-label="${label}"><defs><linearGradient id="bg-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--b1)"/><stop offset="1" style="stop-color:var(--b2)"/></linearGradient></defs><g class="base">${BASE}</g>${side === 'front' ? FRONT_NEUTRAL : BACK_NEUTRAL}${parts}</svg>`;
}
