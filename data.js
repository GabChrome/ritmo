export const MUSCLES = ['petto', 'schiena', 'spalle', 'bicipiti', 'tricipiti', 'quadricipiti', 'femorali', 'glutei', 'polpacci', 'addome', 'avambracci'];
export const EQUIPMENT = ['bilanciere', 'manubri', 'kettlebell', 'cavi', 'macchine', 'corpo libero'];
// Extra gear some exercises need on top of their main equipment.
export const ACCESSORIES = ['sbarra', 'parallele', 'panca', 'anelli', 'elastici'];
export const GEAR = [...EQUIPMENT, ...ACCESSORIES];
// Equipment whose loads you can list (e.g. the dumbbells you own).
export const LOADED = ['manubri', 'kettlebell', 'bilanciere'];

// [id, name, equipment, primary muscle, ...secondary muscles]
const RAW = [
  ['panca-piana', 'Panca piana', 'bilanciere', 'petto', 'tricipiti', 'spalle'],
  ['panca-inclinata-man', 'Panca inclinata', 'manubri', 'petto', 'spalle'],
  ['croci-cavi', 'Croci ai cavi', 'cavi', 'petto'],
  ['croci-man', 'Croci su panca', 'manubri', 'petto'],
  ['piegamenti', 'Piegamenti', 'corpo libero', 'petto', 'tricipiti'],
  ['dip', 'Dip alle parallele', 'corpo libero', 'petto', 'tricipiti'],
  ['chest-press', 'Chest press', 'macchine', 'petto', 'tricipiti'],
  ['stacco', 'Stacco da terra', 'bilanciere', 'schiena', 'femorali', 'glutei'],
  ['rematore-bil', 'Rematore', 'bilanciere', 'schiena', 'bicipiti'],
  ['rematore-man', 'Rematore a un braccio', 'manubri', 'schiena', 'bicipiti'],
  ['trazioni', 'Trazioni', 'corpo libero', 'schiena', 'bicipiti'],
  ['lat-machine', 'Lat machine', 'cavi', 'schiena', 'bicipiti'],
  ['pulley', 'Pulley basso', 'cavi', 'schiena', 'bicipiti'],
  ['rematore-kb', 'Rematore kettlebell', 'kettlebell', 'schiena'],
  ['lento-avanti', 'Lento avanti', 'bilanciere', 'spalle', 'tricipiti'],
  ['shoulder-press', 'Shoulder press', 'manubri', 'spalle', 'tricipiti'],
  ['alzate-laterali', 'Alzate laterali', 'manubri', 'spalle'],
  ['alzate-cavi', 'Alzate laterali ai cavi', 'cavi', 'spalle'],
  ['face-pull', 'Face pull', 'cavi', 'spalle', 'schiena'],
  ['press-kb', 'Press kettlebell', 'kettlebell', 'spalle', 'tricipiti'],
  ['pike-pushup', 'Piegamenti pike', 'corpo libero', 'spalle', 'tricipiti'],
  ['curl-bil', 'Curl con bilanciere', 'bilanciere', 'bicipiti'],
  ['curl-man', 'Curl con manubri', 'manubri', 'bicipiti'],
  ['curl-martello', 'Curl a martello', 'manubri', 'bicipiti', 'avambracci'],
  ['curl-cavi', 'Curl ai cavi', 'cavi', 'bicipiti'],
  ['french-press', 'French press', 'bilanciere', 'tricipiti'],
  ['pushdown', 'Pushdown ai cavi', 'cavi', 'tricipiti'],
  ['estensioni-man', 'Estensioni sopra la testa', 'manubri', 'tricipiti'],
  ['piegamenti-stretti', 'Piegamenti stretti', 'corpo libero', 'tricipiti', 'petto'],
  ['squat', 'Squat', 'bilanciere', 'quadricipiti', 'glutei'],
  ['front-squat', 'Front squat', 'bilanciere', 'quadricipiti', 'glutei'],
  ['goblet-squat', 'Goblet squat', 'kettlebell', 'quadricipiti', 'glutei'],
  ['affondi', 'Affondi', 'manubri', 'quadricipiti', 'glutei'],
  ['bulgaro', 'Squat bulgaro', 'manubri', 'quadricipiti', 'glutei'],
  ['leg-press', 'Leg press', 'macchine', 'quadricipiti', 'glutei'],
  ['leg-extension', 'Leg extension', 'macchine', 'quadricipiti'],
  ['squat-libero', 'Squat a corpo libero', 'corpo libero', 'quadricipiti', 'glutei'],
  ['stacco-rumeno', 'Stacco rumeno', 'bilanciere', 'femorali', 'glutei'],
  ['stacco-rumeno-man', 'Stacco rumeno con manubri', 'manubri', 'femorali', 'glutei'],
  ['leg-curl', 'Leg curl', 'macchine', 'femorali'],
  ['good-morning', 'Good morning', 'bilanciere', 'femorali', 'schiena'],
  ['swing', 'Swing', 'kettlebell', 'femorali', 'glutei'],
  ['hip-thrust', 'Hip thrust', 'bilanciere', 'glutei', 'femorali'],
  ['ponte-glutei', 'Ponte glutei', 'corpo libero', 'glutei', 'femorali'],
  ['kickback-cavi', 'Kickback ai cavi', 'cavi', 'glutei'],
  ['calf-macchina', 'Calf raise in piedi', 'macchine', 'polpacci'],
  ['calf-man', 'Calf raise con manubri', 'manubri', 'polpacci'],
  ['calf-libero', 'Calf raise a corpo libero', 'corpo libero', 'polpacci'],
  ['crunch', 'Crunch', 'corpo libero', 'addome'],
  ['leg-raise', 'Sollevamento gambe', 'corpo libero', 'addome'],
  ['russian-twist', 'Russian twist', 'manubri', 'addome'],
  ['crunch-cavi', 'Crunch ai cavi', 'cavi', 'addome'],
  ['mountain-climber', 'Mountain climber', 'corpo libero', 'addome', 'spalle'],
  ['plank', 'Plank', 'corpo libero', 'addome', 'spalle'],
  ['plank-laterale', 'Plank laterale', 'corpo libero', 'addome'],
  ['hollow', 'Hollow hold', 'corpo libero', 'addome'],
  ['wall-sit', 'Wall sit', 'corpo libero', 'quadricipiti', 'glutei'],
  ['dead-hang', 'Dead hang', 'corpo libero', 'schiena', 'bicipiti', 'avambracci'],
  // from the 3+1 plan
  ['tirata-mento', 'Tirata al mento con bilanciere', 'bilanciere', 'spalle', 'bicipiti', 'avambracci'],
  ['rematore-z', 'Rematore con bilanciere a Z', 'bilanciere', 'schiena', 'bicipiti'],
  ['curl-z', 'Curl con bilanciere a Z', 'bilanciere', 'bicipiti', 'avambracci'],
  ['bulgaro-disco', 'Squat bulgaro con disco al petto', 'bilanciere', 'quadricipiti', 'glutei'],
  ['dip-deficit', 'Dip in deficit con pausa', 'corpo libero', 'petto', 'tricipiti'],
  ['fl-raise', 'Front lever raise (one-leg)', 'corpo libero', 'schiena', 'addome', 'bicipiti'],
  ['one-leg-fl', 'Front lever one-leg', 'corpo libero', 'schiena', 'addome', 'bicipiti'],
  ['german-hang', 'German hang', 'corpo libero', 'spalle', 'schiena'],
  // from the Variante plan
  ['handstand-taps', 'Handstand shoulder taps al muro', 'corpo libero', 'spalle', 'addome', 'tricipiti'],
  ['typewriter', 'Typewriter push-up', 'corpo libero', 'petto', 'tricipiti', 'spalle'],
  ['hollow-rock', 'Hollow rock', 'corpo libero', 'addome'],
  ['ice-cream-maker', 'Ice cream maker', 'corpo libero', 'schiena', 'addome', 'bicipiti'],
  ['commando-pullup', 'Trazioni commando', 'corpo libero', 'schiena', 'bicipiti'],
  ['scapular-pullup', 'Scapular pull-up', 'corpo libero', 'schiena', 'spalle'],
  ['trazioni-neutra', 'Trazioni presa neutra/mista', 'corpo libero', 'schiena', 'bicipiti'],
  ['piegamenti-declinati', 'Piegamenti declinati (piedi rialzati)', 'corpo libero', 'petto', 'spalle', 'tricipiti'],
  ['l-sit-alternato', 'Tuck-L a L-sit alternato', 'corpo libero', 'addome', 'tricipiti', 'quadricipiti'],
  ['archer-row', 'Archer row', 'corpo libero', 'schiena', 'bicipiti'],
  ['dragon-flag-neg', 'Dragon flag negativo', 'corpo libero', 'addome', 'schiena'],
  // cardio
  ['corsa', 'Corsa', 'corpo libero', 'quadricipiti', 'polpacci', 'glutei'],
  ['cyclette', 'Cyclette', 'macchine', 'quadricipiti', 'glutei'],
  ['vogatore', 'Vogatore', 'macchine', 'schiena', 'quadricipiti'],
  ['corda', 'Salto della corda', 'corpo libero', 'polpacci', 'spalle'],
  ['curl-polsi', 'Curl polsi', 'manubri', 'avambracci'],
  ['curl-inverso', 'Curl inverso', 'bilanciere', 'avambracci', 'bicipiti'],
  ['farmer', 'Farmer walk', 'manubri', 'avambracci', 'spalle', 'addome'],
  // calisthenics: tirate
  ['trazioni-chin', 'Trazioni presa supina', 'corpo libero', 'schiena', 'bicipiti'],
  ['trazioni-larghe', 'Trazioni larghe', 'corpo libero', 'schiena', 'bicipiti'],
  ['trazioni-archer', 'Trazioni archer', 'corpo libero', 'schiena', 'bicipiti'],
  ['trazioni-petto', 'Trazioni petto alla sbarra', 'corpo libero', 'schiena', 'bicipiti', 'spalle'],
  ['rematore-inverso', 'Rematore inverso (australian row)', 'corpo libero', 'schiena', 'bicipiti'],
  ['muscle-up-neg', 'Muscle-up negativo', 'corpo libero', 'schiena', 'tricipiti', 'petto'],
  ['muscle-up', 'Muscle-up alla sbarra', 'corpo libero', 'schiena', 'tricipiti', 'petto', 'bicipiti'],
  ['skin-the-cat', 'Skin the cat', 'corpo libero', 'schiena', 'spalle', 'addome'],
  ['hanging-leg-raise', 'Raise gambe alla sbarra', 'corpo libero', 'addome', 'schiena'],
  ['toes-to-bar', 'Toes to bar', 'corpo libero', 'addome', 'schiena'],
  ['dragon-flag-tuck', 'Dragon flag raccolto', 'corpo libero', 'addome', 'schiena'],
  ['dragon-flag', 'Dragon flag', 'corpo libero', 'addome', 'schiena'],
  // calisthenics: spinte
  ['piegamenti-diamante', 'Piegamenti diamante', 'corpo libero', 'tricipiti', 'petto'],
  ['piegamenti-archer', 'Piegamenti archer', 'corpo libero', 'petto', 'tricipiti', 'spalle'],
  ['piegamenti-pseudo', 'Piegamenti pseudo planche', 'corpo libero', 'spalle', 'petto', 'tricipiti'],
  ['piegamenti-un-braccio', 'Piegamenti a un braccio', 'corpo libero', 'petto', 'tricipiti', 'addome'],
  ['piegamenti-esplosivi', 'Piegamenti esplosivi', 'corpo libero', 'petto', 'tricipiti'],
  ['pike-elevato', 'Piegamenti pike con piedi rialzati', 'corpo libero', 'spalle', 'tricipiti'],
  ['hspu-neg', 'Handstand push-up negativo al muro', 'corpo libero', 'spalle', 'tricipiti'],
  ['hspu', 'Handstand push-up al muro', 'corpo libero', 'spalle', 'tricipiti'],
  ['dip-panca', 'Dip su panca', 'corpo libero', 'tricipiti', 'petto'],
  // calisthenics: tenute e skill
  ['planche-lean', 'Planche lean', 'corpo libero', 'spalle', 'petto', 'addome'],
  ['tuck-planche', 'Tuck planche', 'corpo libero', 'spalle', 'petto', 'addome'],
  ['adv-tuck-planche', 'Advanced tuck planche', 'corpo libero', 'spalle', 'petto', 'addome'],
  ['straddle-planche', 'Straddle planche', 'corpo libero', 'spalle', 'petto', 'addome'],
  ['full-planche', 'Planche completa', 'corpo libero', 'spalle', 'petto', 'addome'],
  ['tuck-fl', 'Tuck front lever', 'corpo libero', 'schiena', 'addome', 'bicipiti'],
  ['adv-tuck-fl', 'Advanced tuck front lever', 'corpo libero', 'schiena', 'addome', 'bicipiti'],
  ['straddle-fl', 'Straddle front lever', 'corpo libero', 'schiena', 'addome', 'bicipiti'],
  ['full-fl', 'Front lever completo', 'corpo libero', 'schiena', 'addome', 'bicipiti'],
  ['tuck-bl', 'Tuck back lever', 'corpo libero', 'schiena', 'spalle', 'bicipiti'],
  ['adv-tuck-bl', 'Advanced tuck back lever', 'corpo libero', 'schiena', 'spalle', 'bicipiti'],
  ['straddle-bl', 'Straddle back lever', 'corpo libero', 'schiena', 'spalle', 'bicipiti'],
  ['full-bl', 'Back lever completo', 'corpo libero', 'schiena', 'spalle', 'bicipiti'],
  ['flag-tuck', 'Human flag raccolta', 'corpo libero', 'addome', 'spalle', 'schiena'],
  ['flag-straddle', 'Human flag a gambe divaricate', 'corpo libero', 'addome', 'spalle', 'schiena'],
  ['human-flag', 'Human flag', 'corpo libero', 'addome', 'spalle', 'schiena'],
  ['l-sit-raccolto', 'L-sit a gambe piegate', 'corpo libero', 'addome', 'tricipiti'],
  ['l-sit', 'L-sit', 'corpo libero', 'addome', 'tricipiti', 'quadricipiti'],
  ['v-sit', 'V-sit', 'corpo libero', 'addome', 'tricipiti', 'quadricipiti'],
  ['frog-stand', 'Frog stand', 'corpo libero', 'spalle', 'tricipiti', 'addome'],
  ['handstand-muro', 'Verticale al muro', 'corpo libero', 'spalle', 'tricipiti', 'addome'],
  ['handstand', 'Verticale libera', 'corpo libero', 'spalle', 'tricipiti', 'addome'],
  // calisthenics: gambe
  ['pistol-assistito', 'Pistol squat assistito', 'corpo libero', 'quadricipiti', 'glutei'],
  ['pistol', 'Pistol squat', 'corpo libero', 'quadricipiti', 'glutei', 'addome'],
  ['shrimp', 'Shrimp squat', 'corpo libero', 'quadricipiti', 'glutei'],
  ['cossack', 'Cossack squat', 'corpo libero', 'quadricipiti', 'glutei', 'femorali'],
  ['squat-salto', 'Squat con salto', 'corpo libero', 'quadricipiti', 'glutei', 'polpacci'],
  ['affondi-libero', 'Affondi a corpo libero', 'corpo libero', 'quadricipiti', 'glutei'],
  ['nordic-curl', 'Nordic curl', 'corpo libero', 'femorali', 'glutei'],
  ['superman', 'Superman', 'corpo libero', 'schiena', 'glutei'],
];


// Exercises measured in seconds instead of reps.
const TIMED = new Set(['l-sit-alternato', 'one-leg-fl', 'german-hang', 'corda', 'farmer', 'plank', 'plank-laterale', 'hollow', 'wall-sit', 'dead-hang', 'planche-lean', 'tuck-planche', 'adv-tuck-planche', 'straddle-planche', 'full-planche',
  'tuck-fl', 'adv-tuck-fl', 'straddle-fl', 'full-fl', 'tuck-bl', 'adv-tuck-bl', 'straddle-bl', 'full-bl', 'flag-tuck', 'flag-straddle', 'human-flag',
  'l-sit-raccolto', 'l-sit', 'v-sit', 'frog-stand', 'handstand-muro', 'handstand']);
// Hard static skills: left out of the automatic generator unless the level is advanced.
const SKILL_EX = new Set(['adv-tuck-planche', 'straddle-planche', 'full-planche', 'adv-tuck-fl', 'straddle-fl', 'full-fl', 'adv-tuck-bl', 'straddle-bl', 'full-bl', 'flag-straddle', 'human-flag', 'v-sit', 'handstand', 'muscle-up', 'piegamenti-un-braccio', 'dragon-flag', 'pistol', 'hspu', 'muscle-up-neg', 'tuck-planche', 'tuck-fl', 'tuck-bl', 'flag-tuck', 'hspu-neg', 'dragon-flag-tuck', 'skin-the-cat', 'frog-stand', 'handstand-muro', 'piegamenti-archer', 'piegamenti-pseudo', 'nordic-curl', 'pistol-assistito', 'trazioni-archer']);

const CARDIO = new Set(['corsa', 'cyclette', 'vogatore']);
const BAR = ['trazioni', 'trazioni-chin', 'trazioni-larghe', 'trazioni-archer', 'trazioni-petto', 'rematore-inverso', 'muscle-up-neg', 'muscle-up', 'skin-the-cat', 'hanging-leg-raise', 'toes-to-bar',
  'tuck-fl', 'adv-tuck-fl', 'straddle-fl', 'full-fl', 'tuck-bl', 'adv-tuck-bl', 'straddle-bl', 'full-bl', 'dead-hang', 'flag-tuck', 'flag-straddle', 'human-flag'];
const NEEDS = { ...Object.fromEntries(BAR.map(id => [id, ['sbarra']])), dip: ['parallele'], 'commando-pullup': ['sbarra'], 'scapular-pullup': ['sbarra'], 'trazioni-neutra': ['sbarra'], 'ice-cream-maker': ['sbarra'], 'archer-row': ['sbarra'], 'dip-deficit': ['parallele'], 'fl-raise': ['sbarra'], 'one-leg-fl': ['sbarra'], 'german-hang': ['sbarra'], 'panca-piana': ['panca'], 'panca-inclinata-man': ['panca'], 'croci-man': ['panca'], 'hip-thrust': ['panca'], 'dip-panca': ['panca'], bulgaro: ['panca'] };

export const EXERCISES = RAW.map(([id, name, eq, ...muscles]) => ({ id, name, eq, muscles, mode: CARDIO.has(id) ? 'cardio' : TIMED.has(id) ? 'time' : 'reps', skill: SKILL_EX.has(id), needs: NEEDS[id] || [] }));

// Skill paths: each step is an exercise and the best single set (reps, or seconds for holds) that unlocks the next step.
export const SKILLS = [
  { id: 'muscle-up', name: 'Muscle-up', levels: [{ ex: 'trazioni', n: 10 }, { ex: 'trazioni-petto', n: 8 }, { ex: 'muscle-up-neg', n: 5 }, { ex: 'muscle-up', n: 3 }] },
  { id: 'handstand', name: 'Verticale', levels: [{ ex: 'frog-stand', n: 20 }, { ex: 'handstand-muro', n: 30 }, { ex: 'handstand', n: 10 }, { ex: 'handstand', n: 30 }] },
  { id: 'hspu', name: 'Handstand push-up', levels: [{ ex: 'pike-pushup', n: 12 }, { ex: 'pike-elevato', n: 10 }, { ex: 'hspu-neg', n: 5 }, { ex: 'hspu', n: 5 }] },
  { id: 'planche', name: 'Planche', levels: [{ ex: 'planche-lean', n: 20 }, { ex: 'tuck-planche', n: 10 }, { ex: 'adv-tuck-planche', n: 10 }, { ex: 'straddle-planche', n: 8 }, { ex: 'full-planche', n: 5 }] },
  { id: 'front-lever', name: 'Front lever', levels: [{ ex: 'tuck-fl', n: 10 }, { ex: 'adv-tuck-fl', n: 10 }, { ex: 'one-leg-fl', n: 10 }, { ex: 'straddle-fl', n: 8 }, { ex: 'full-fl', n: 5 }] },
  { id: 'back-lever', name: 'Back lever', levels: [{ ex: 'skin-the-cat', n: 5 }, { ex: 'tuck-bl', n: 10 }, { ex: 'adv-tuck-bl', n: 10 }, { ex: 'straddle-bl', n: 8 }, { ex: 'full-bl', n: 5 }] },
  { id: 'human-flag', name: 'Human flag', levels: [{ ex: 'plank-laterale', n: 40 }, { ex: 'flag-tuck', n: 8 }, { ex: 'flag-straddle', n: 8 }, { ex: 'human-flag', n: 5 }] },
  { id: 'l-sit', name: 'L-sit e V-sit', levels: [{ ex: 'l-sit-raccolto', n: 20 }, { ex: 'l-sit', n: 20 }, { ex: 'v-sit', n: 10 }] },
  { id: 'pistol', name: 'Pistol squat', levels: [{ ex: 'squat-libero', n: 25 }, { ex: 'pistol-assistito', n: 8 }, { ex: 'pistol', n: 5 }] },
  { id: 'dragon-flag', name: 'Dragon flag', levels: [{ ex: 'hollow', n: 40 }, { ex: 'dragon-flag-tuck', n: 8 }, { ex: 'dragon-flag', n: 5 }] },
  { id: 'one-arm-pushup', name: 'Piegamenti a un braccio', levels: [{ ex: 'piegamenti', n: 25 }, { ex: 'piegamenti-archer', n: 8 }, { ex: 'piegamenti-un-braccio', n: 5 }] },
];

// Ready-made calisthenics routines (reps, or seconds for holds).
export const CALI_PLANS = [
  { name: 'Calisthenics · Push', items: [['piegamenti', 4, 12], ['dip', 4, 8], ['pike-pushup', 3, 8], ['piegamenti-diamante', 3, 10], ['planche-lean', 3, 15], ['plank', 3, 40]] },
  { name: 'Calisthenics · Pull', items: [['trazioni', 5, 6], ['rematore-inverso', 4, 10], ['trazioni-chin', 3, 6], ['dead-hang', 3, 30], ['tuck-fl', 4, 8], ['hanging-leg-raise', 3, 10]] },
  { name: 'Calisthenics · Gambe e core', items: [['squat-libero', 4, 20], ['affondi-libero', 3, 12], ['pistol-assistito', 3, 5], ['ponte-glutei', 3, 15], ['calf-libero', 4, 20], ['l-sit-raccolto', 4, 12], ['hollow', 3, 30]] },
  { name: 'Calisthenics · Skill', items: [['handstand-muro', 5, 20], ['tuck-planche', 5, 8], ['tuck-fl', 5, 8], ['l-sit-raccolto', 5, 12], ['muscle-up-neg', 4, 3]] },
  // Items: [exercise, sets, reps (seconds for holds), linked as superset with the next one]
  { name: 'Calisthenics 3+1 · Push', items: [['handstand-muro', 4, 30], ['dip', 4, 8], ['hspu-neg', 3, 4], ['piegamenti-pseudo', 3, 8], ['tirata-mento', 3, 12, 1], ['french-press', 3, 10]] },
  { name: 'Calisthenics 3+1 · Pull', items: [['muscle-up', 4, 3], ['trazioni', 4, 5], ['fl-raise', 4, 4], ['straddle-fl', 2, 8], ['rematore-bil', 3, 12], ['rematore-z', 3, 13, 1], ['curl-z', 3, 10]] },
  { name: 'Calisthenics 3+1 · Full body', items: [['bulgaro-disco', 3, 8], ['stacco-rumeno', 3, 12], ['trazioni', 3, 12, 1], ['dip-deficit', 3, 12], ['lento-avanti', 3, 8, 1], ['rematore-z', 3, 13], ['l-sit', 2, 25], ['dragon-flag-tuck', 2, 5], ['hollow', 2, 30]] },
  { name: 'Calisthenics 3+1 · Jolly', items: [['handstand', 6, 10], ['one-leg-fl', 3, 10], ['german-hang', 3, 25], ['muscle-up', 3, 3], ['pistol-assistito', 3, 5], ['nordic-curl', 2, 4], ['curl-z', 3, 12, 1], ['piegamenti-diamante', 3, 12], ['corda', 3, 60]] },
  // Variante plan (four days). group: added together, into their own folder.
  { group: 'Variante calisthenics', name: 'Variante · A Push pesante + Handstand', items: [['dip', 5, 5], ['hspu-neg', 4, 4], ['handstand-taps', 4, 9], ['typewriter', 3, 7], ['hollow-rock', 3, 20]] },
  { group: 'Variante calisthenics', name: 'Variante · B Pull pesante + Front Lever', items: [['trazioni', 5, 5], ['one-leg-fl', 5, 10], ['ice-cream-maker', 3, 5], ['commando-pullup', 3, 6], ['scapular-pullup', 2, 12]] },
  { group: 'Variante calisthenics', name: 'Variante · C Spalle + Volume push', items: [['lento-avanti', 4, 7], ['piegamenti-declinati', 4, 13], ['piegamenti-pseudo', 3, 8], ['handstand', 4, 10], ['l-sit-alternato', 3, 20]] },
  { group: 'Variante calisthenics', name: 'Variante · D Volume pull + Skill + Core', items: [['muscle-up', 4, 4], ['trazioni-neutra', 4, 11], ['one-leg-fl', 3, 9], ['archer-row', 3, 8], ['l-sit-raccolto', 3, 10], ['dragon-flag-neg', 3, 5, 1], ['hollow', 3, 30]] },
];

// Progression ladders: each exercise leads to the next, harder one. Skill paths are ladders too.
export const LADDERS = [
  ['piegamenti', 'piegamenti-diamante', 'piegamenti-archer', 'piegamenti-un-braccio'],
  ['piegamenti-esplosivi', 'piegamenti-pseudo', 'planche-lean'],
  ['rematore-inverso', 'trazioni-chin', 'trazioni', 'trazioni-larghe', 'trazioni-archer'],
  ['dip-panca', 'dip'],
  ['squat-libero', 'affondi-libero', 'pistol-assistito', 'pistol'],
  ['squat-libero', 'cossack', 'shrimp'],
  ['crunch', 'leg-raise', 'hanging-leg-raise', 'toes-to-bar'],
  ['plank', 'hollow', 'dragon-flag-tuck', 'dragon-flag'],
  ['ponte-glutei', 'nordic-curl'],
  ['dead-hang', 'trazioni'],
  ...SKILLS.map(sk => sk.levels.map(l => l.ex).filter((x, i, a) => a.indexOf(x) === i)),
];

// Next harder exercise for `id`, with the target (reps or seconds) that earns the move when a skill path defines it.
export function nextStep(id) {
  for (const sk of SKILLS) {
    const i = sk.levels.findIndex(l => l.ex === id);
    if (i >= 0 && i < sk.levels.length - 1) {
      const nx = sk.levels.slice(i + 1).find(l => l.ex !== id);
      if (nx) return { next: nx.ex, n: sk.levels[i].n, nextN: nx.n };
    }
  }
  for (const l of LADDERS) { const i = l.indexOf(id); if (i >= 0 && i < l.length - 1) return { next: l[i + 1], n: 0, nextN: 0 }; }
  return null;
}
