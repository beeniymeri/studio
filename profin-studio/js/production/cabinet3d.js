// PROFIN CNC workspace — cabinet 3D view: the selected unit's panels as boxes (turned panels with their own
// transform), the active panel highlighted, panels with machining tinted, orbit / pan / zoom, view presets,
// fit, explode and click-to-pick. Kept light for integrated graphics: one small WebGL canvas, Lambert
// materials, no shadows, and a frame is drawn only when something changes (no render loop).

import { panelToWorld } from './machining.js';

const SKIP = new Set(['Glass', 'Worktop']);
export const VIEW_PRESETS = { iso: [-0.78, 0.48], front: [0, 0.02], top: [0, 1.52], right: [Math.PI / 2, 0.02] };

/** Pure scene data for a built unit: one box per panel { code, role, center, size, rot?, ops }. */
export function cabinetScene(unit) {
  const boxes = [];
  for (const P of unit?.panels || []) {
    if (SKIP.has(P.role) || !P.min || !P.max) continue;
    if (P.xf) {
      // local box (L along ua, W along va, T along ta) placed by the panel transform
      const c = panelToWorld(P, [P.L / 2, P.W / 2, P.T / 2]), size = [0, 0, 0];
      size[P.ua] = P.L; size[P.va] = P.W; size[P.ta] = P.T;
      boxes.push({ code: P.code, role: P.role, center: c, size, local: [(P.min[0] + P.max[0]) / 2, (P.min[1] + P.max[1]) / 2, (P.min[2] + P.max[2]) / 2], rot: { x: P.xf.rotX || 0, z: P.xf.rotZ || 0, pos: P.xf.pos }, ops: P.ops.length });
    } else boxes.push({ code: P.code, role: P.role, center: [0, 1, 2].map((i) => (P.min[i] + P.max[i]) / 2), size: [0, 1, 2].map((i) => P.max[i] - P.min[i]), ops: P.ops.length });
  }
  const mn = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.center[i] - b.size[i] / 2))), mx = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.center[i] + b.size[i] / 2)));
  return { boxes, bounds: boxes.length ? { min: mn, max: mx, center: mn.map((v, i) => (v + mx[i]) / 2), radius: Math.hypot(...mx.map((v, i) => v - mn[i])) / 2 } : null };
}
/** Exploded centre of a box: moved away from the cabinet centre by `k` (0…1) of its offset, at least 40 mm per step. */
export const explodedCenter = (b, C, k) => b.center.map((v, i) => v + (v - C[i]) * k * 0.9 + Math.sign(v - C[i]) * k * 40);

const COL = { sel: 0xf06d78, ops: 0x9cc3e8, plain: 0xe6dccb, front: 0xd8d2c8, edge: 0x333333 };

/**
 * Mount the view into `el`. opts: { selected (panel code), onPick(code), THREE (optional, for tests) }.
 * Returns { setSelected, setExplode, view, fit, destroy }.
 */
export async function mountCabinet3D(el, unit, { selected = null, onPick = null, THREE = null, height = 380 } = {}) {
  const T = THREE || (await import('three'));
  const S = cabinetScene(unit);
  if (!S.bounds) { el.innerHTML = '<p class="hint">No panels in this unit.</p>'; return { setSelected() {}, setExplode() {}, view() {}, fit() {}, destroy() {} }; }
  const W = Math.max(320, el.clientWidth || 640), H = height;
  let renderer;
  try { renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power', alpha: false }); }
  catch (e) { el.innerHTML = '<p class="hint">3D view not available in this browser (WebGL is off).</p>'; return { setSelected() {}, setExplode() {}, view() {}, fit() {}, destroy() {} }; }
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 1.5));
  renderer.setSize(W, H);
  renderer.setClearColor?.(0xf7f7f5, 1);
  el.innerHTML = '';
  el.appendChild(renderer.domElement);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(35, W / H, 5, 200000);
  cam.up.set(0, 0, 1);
  scene.add(new T.HemisphereLight(0xffffff, 0x8a8a8a, 1.1));
  const sun = new T.DirectionalLight(0xffffff, 0.9); sun.position.set(-1, -2, 3); scene.add(sun);
  const C = S.bounds.center, geos = [], mats = new Map(), items = [];
  const mat = (hex, opacity = 1) => { const k = `${hex}|${opacity}`; if (!mats.has(k)) mats.set(k, new T.MeshLambertMaterial({ color: hex, transparent: opacity < 1, opacity })); return mats.get(k); };
  const lineMat = new T.LineBasicMaterial({ color: COL.edge });
  for (const b of S.boxes) {
    const g = new T.BoxGeometry(...b.size), eg = new T.EdgesGeometry(g);
    geos.push(g, eg);
    const mesh = new T.Mesh(g, mat(COL.plain)), lines = new T.LineSegments(eg, lineMat), obj = new T.Group();
    obj.add(mesh); obj.add(lines);
    if (b.rot) { obj.rotation.set((b.rot.x * Math.PI) / 180, 0, (b.rot.z * Math.PI) / 180, 'ZYX'); }
    mesh.userData.code = b.code;
    scene.add(obj);
    items.push({ b, obj, mesh });
  }
  let sel = selected, explode = 0, yaw = VIEW_PRESETS.iso[0], pitch = VIEW_PRESETS.iso[1], dist = S.bounds.radius * 3.2, target = C.slice(), raf = 0;
  const paint = () => { for (const it of items) it.mesh.material = it.b.code === sel ? mat(COL.sel) : it.b.ops ? mat(COL.ops) : mat(['Front', 'Frame'].includes(it.b.role) ? COL.front : COL.plain, ['Front', 'Frame'].includes(it.b.role) && sel !== it.b.code ? 0.55 : 1); };
  const place = () => { for (const it of items) { const c = explodedCenter(it.b, C, explode); it.obj.position.set(c[0], c[1], c[2]); } };
  const draw = () => {
    raf = 0;
    const cp = Math.cos(pitch);
    cam.position.set(target[0] + dist * cp * Math.sin(yaw), target[1] - dist * cp * Math.cos(yaw), target[2] + dist * Math.sin(pitch));
    cam.lookAt(target[0], target[1], target[2]);
    renderer.render(scene, cam);
  };
  const req = () => { if (!raf) raf = (globalThis.requestAnimationFrame || ((f) => setTimeout(f, 16)))(draw); };
  const fit = () => { target = C.slice(); dist = S.bounds.radius * (2.6 + explode * 1.6); req(); };
  paint(); place(); fit();
  // ---- pointer: drag = orbit, shift / right / middle drag = pan, wheel = zoom, click = pick, double-click = fit
  const cv = renderer.domElement;
  cv.style.touchAction = 'none'; cv.style.cursor = 'grab'; cv.style.borderRadius = '8px';
  let drag = null;
  cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, yaw, pitch, target: target.slice(), pan: e.shiftKey || e.button === 1 || e.button === 2, moved: false }; cv.setPointerCapture?.(e.pointerId); };
  cv.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 3) drag.moved = true;
    if (drag.pan) {
      const k = (dist / H) * 0.9, r = [Math.cos(yaw), Math.sin(yaw)];
      target = [drag.target[0] - (dx * r[0]) * k, drag.target[1] - (dx * r[1]) * k, drag.target[2] + dy * k];
    } else { yaw = drag.yaw - dx * 0.009; pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + dy * 0.009)); }
    req();
  };
  cv.onpointerup = (e) => {
    const d = drag; drag = null;
    if (!d || d.moved || !onPick) return;
    const r = cv.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
    const hit = ray.intersectObjects(items.map((it) => it.mesh), false)[0];
    if (hit?.object?.userData?.code) onPick(hit.object.userData.code);
  };
  cv.oncontextmenu = (e) => e.preventDefault();
  cv.onwheel = (e) => { e.preventDefault(); dist = Math.max(S.bounds.radius * 0.4, Math.min(S.bounds.radius * 14, dist * Math.exp(e.deltaY * 0.0011))); req(); };
  cv.ondblclick = () => fit();
  return {
    setSelected(code) { sel = code; paint(); req(); },
    setExplode(k) { explode = Math.max(0, Math.min(1, +k || 0)); place(); fit(); },
    view(name) { const v = VIEW_PRESETS[name]; if (v) { [yaw, pitch] = v; } fit(); },
    fit,
    destroy() {
      if (raf && globalThis.cancelAnimationFrame) cancelAnimationFrame(raf);
      for (const g of geos) g.dispose(); for (const m of mats.values()) m.dispose(); lineMat.dispose();
      renderer.dispose(); renderer.forceContextLoss?.(); cv.remove();
    },
    get boxes() { return S.boxes; },
  };
}
