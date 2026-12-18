// WebGL body (three.js from a CDN, loaded only on the Home): one mesh per muscle, coloured by recovery.
// One renderer is kept for the whole session and re-attached after every page render.
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

export const webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

// name, centre [x,y,z], radii [rx,ry,rz], mirrored left/right
const MUSCLES = [
  ['petto', [.09, 1.4, .075], [.105, .08, .055], 1],
  ['spalle', [.215, 1.46, 0], [.065, .075, .07], 1],
  ['schiena', [.085, 1.33, -.075], [.105, .15, .05], 1],
  ['addome', [.04, 1.3, .085], [.04, .03, .03], 1], ['addome', [.04, 1.23, .088], [.04, .03, .03], 1], ['addome', [.04, 1.16, .085], [.038, .03, .03], 1],
  ['bicipiti', [.275, 1.3, .028], [.042, .11, .04], 1],
  ['tricipiti', [.275, 1.3, -.028], [.042, .11, .04], 1],
  ['glutei', [.078, .98, -.07], [.095, .095, .085], 1],
  ['quadricipiti', [.095, .72, .03], [.075, .2, .07], 1],
  ['femorali', [.095, .72, -.04], [.07, .19, .06], 1],
  ['polpacci', [.09, .37, -.035], [.055, .13, .05], 1],
];
// neutral body: head, neck, torso, pelvis, forearms, hands, shins, feet
const BASE = [
  [[0, 1.68, 0], [.105, .125, .11], 0], [[0, 1.57, 0], [.055, .07, .055], 0], [[0, 1.27, 0], [.19, .3, .11], 0], [[0, 1.1, 0], [.16, .12, .1], 0], [[0, 1.01, 0], [.17, .13, .105], 0],
  [[.275, 1.3, 0], [.037, .14, .035], 1], [[.29, 1.17, 0], [.036, .036, .036], 1], [[.3, 1.05, 0], [.034, .14, .034], 1], [[.315, .9, 0], [.035, .05, .03], 1],
  [[.095, .72, 0], [.07, .23, .064], 1], [[.09, .5, .01], [.05, .05, .05], 1],
  [[.09, .27, .01], [.044, .2, .042], 1], [[.09, .05, .06], [.045, .035, .09], 1],
];
const NEUTRAL = 0x3a4458;

let ctx = null; // { THREE, renderer, scene, camera, group, meshes, raf, rotY, target, drag, sel, colors, ... }

async function boot() {
  if (ctx) return ctx;
  const THREE = await import(THREE_URL);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 1.0, 4.3);
  camera.lookAt(0, 0.95, 0);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a1f2b, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 3, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0xc6f432, 1.4); rim.position.set(-3, 2, -3); scene.add(rim);

  const group = new THREE.Group(), meshes = [];
  const sphere = new THREE.SphereGeometry(1, 36, 28);
  const add = (c, r, mirror, mat, name) => {
    for (const sx of mirror ? [1, -1] : [1]) {
      const m = new THREE.Mesh(sphere, mat);
      m.position.set(c[0] * (mirror ? sx : 1), c[1], c[2]);
      m.scale.set(...r);
      if (name) { m.userData.m = name; meshes.push(m); }
      group.add(m);
    }
  };
  const neutral = new THREE.MeshStandardMaterial({ color: NEUTRAL, roughness: 0.75, metalness: 0.05 });
  for (const [c, r, mirror] of BASE) add(c, r, !!mirror, neutral);
  for (const [name, c, r, mirror] of MUSCLES) {
    // one material per mesh so a single muscle can be highlighted
    const mat = new THREE.MeshStandardMaterial({ color: NEUTRAL, roughness: 0.38, metalness: 0.15, emissive: NEUTRAL, emissiveIntensity: 0.35 });
    add(c, r, !!mirror, mat, name);
  }
  scene.add(group);

  const floor = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.46, 64), new THREE.MeshBasicMaterial({ color: 0xc6f432, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.005; scene.add(floor);

  ctx = { THREE, renderer, scene, camera, group, meshes, raf: 0, rotY: 0, target: 0, drag: null, sel: null, colors: {}, last: 'front', onPick: () => {}, onSide: () => {}, idle: 0 };
  bind(ctx);
  return ctx;
}

function bind(c) {
  const el = c.renderer.domElement, ray = new c.THREE.Raycaster(), v = new c.THREE.Vector2();
  el.style.touchAction = 'pan-y';
  el.addEventListener('pointerdown', e => { c.drag = { x: e.clientX, rot: c.rotY, moved: false }; c.idle = 0; });
  el.addEventListener('pointermove', e => {
    if (!c.drag) return;
    const dx = e.clientX - c.drag.x;
    if (Math.abs(dx) > 5) { c.drag.moved = true; el.setPointerCapture?.(e.pointerId); }
    if (c.drag.moved) { c.rotY = c.drag.rot + dx * 0.012; c.target = c.rotY; }
  });
  el.addEventListener('pointerup', e => {
    if (!c.drag) return;
    if (!c.drag.moved) { // a tap: pick the muscle under the finger
      const r = el.getBoundingClientRect();
      v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, c.camera);
      const hit = ray.intersectObjects(c.meshes)[0];
      if (hit) { c.sel = hit.object.userData.m; c.onPick(c.sel); paint(c); }
    } else c.target = Math.round(c.rotY / Math.PI) * Math.PI; // settle on front or back
    c.drag = null;
  });
  el.addEventListener('pointercancel', () => { c.drag = null; });
}

const sideOf = c => (Math.abs(Math.round(c.rotY / Math.PI)) % 2 ? 'back' : 'front');

function paint(c) {
  for (const m of c.meshes) {
    const col = c.colors[m.userData.m];
    if (!col) continue;
    m.material.color.set(col); m.material.emissive.set(col);
    m.material.emissiveIntensity = m.userData.m === c.sel ? 0.95 : 0.3;
  }
}

function loop(c) {
  if (!c.renderer.domElement.isConnected) { c.raf = 0; return; } // page re-rendered: stop until mounted again
  if (!c.drag) {
    c.idle += 1;
    if (c.idle > 240 && Math.abs(c.rotY - c.target) < 0.01) c.target += 0.004; // slow idle spin after a pause
    c.rotY += (c.target - c.rotY) * 0.12;
  }
  c.group.rotation.y = c.rotY;
  const s = sideOf(c);
  if (s !== c.last) { c.last = s; c.onSide(s); }
  c.renderer.render(c.scene, c.camera);
  c.raf = requestAnimationFrame(() => loop(c));
}

// Attach the shared canvas into `box`. colors: { muscle: cssColor }.
export async function mount(box, { colors, onPick, onSide, selected }) {
  const c = await boot();
  if (!box.isConnected) return null;
  c.colors = colors; c.onPick = onPick; c.onSide = onSide; c.sel = selected || null;
  const el = c.renderer.domElement;
  box.appendChild(el);
  const fit = () => {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    c.renderer.setSize(w, h, false); el.style.width = '100%'; el.style.height = '100%';
    c.camera.aspect = w / h; c.camera.updateProjectionMatrix();
  };
  fit(); new ResizeObserver(fit).observe(box);
  paint(c);
  if (!c.raf) c.raf = requestAnimationFrame(() => loop(c));
  return { flip: () => { c.target = Math.round(c.rotY / Math.PI) * Math.PI + Math.PI; c.idle = 0; }, select: m => { c.sel = m; paint(c); } };
}
