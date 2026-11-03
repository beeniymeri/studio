// Point-picking tool shared by the room modules (free floor areas and holes, 4-point worktop slabs,
// skirting paths): click points on the floor (or on the plane of the first point), see the outline
// live in the 3D view, Backspace removes the last point, Enter / double-click finishes, Esc cancels.
// Points snap to the grid and to right angles with the previous segment; clicking near the first
// point closes the shape. No viewer.js changes: it listens on the viewport (capture phase) and draws
// an SVG overlay through viewer.project().

const HAS_DOM = typeof document !== 'undefined';
const r1 = (v) => Math.round(v * 10) / 10;

/** Snap p to a right angle (or straight on) with the segment a→b when within `tol` degrees. */
export function orthoSnap(prev, p, ref, tol = 4) {
  if (!prev) return p;
  const L = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
  if (L < 1) return p;
  const base = ref ? Math.atan2(ref[1][1] - ref[0][1], ref[1][0] - ref[0][0]) : 0;
  const a = Math.atan2(p[1] - prev[1], p[0] - prev[0]) - base, q = Math.PI / 2;
  const k = Math.round(a / q), d = Math.abs(a - k * q) * (180 / Math.PI);
  if (d > tol) return p;
  const t = base + k * q;
  return [r1(prev[0] + Math.cos(t) * L), r1(prev[1] + Math.sin(t) * L)];
}

/**
 * Start picking. opts: { title, min = 3, max = Infinity, closed = true, plane: 'surface' | number (z),
 * onDone(pts [[x, y]…], z, closedOnFirstPoint), onCancel() }. Returns a function that cancels the tool.
 */
export function pickPolygon(app, opts) {
  const V = app.viewer, box = V?.container;
  if (!HAS_DOM || !box) return () => {};
  const o = { min: 3, max: Infinity, closed: true, plane: 0, ...opts };
  const pts = [];
  let z = typeof o.plane === 'number' ? o.plane : null, hover = null, vec = null, down = null, raf = 0, done = false;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5');
  const tip = document.createElement('div');
  tip.className = 'floating';
  tip.setAttribute('style', 'position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:6;pointer-events:none');
  box.append(svg, tip);
  const modelPoint = (e) => {
    V.setPointer(e);
    const v = z == null ? V.surfacePoint() : V.groundPoint(z);
    if (!v) return null;
    vec ||= v.clone();
    let p = [V.snap10 ? V.snap10(v.x) : Math.round(v.x), V.snap10 ? V.snap10(v.y) : Math.round(v.y)];
    if (!e.shiftKey && pts.length) p = orthoSnap(pts.at(-1), p, pts.length > 1 ? [pts.at(-2), pts.at(-1)] : null);
    return { p, z: z ?? Math.max(0, r1(v.z)) };
  };
  const scr = (p, zz = z ?? 0) => (vec ? V.project(vec.clone().set(p[0], p[1], zz)) : null);
  const nearFirst = (e) => {
    if (pts.length < o.min) return false;
    const s = scr(pts[0]), r = box.getBoundingClientRect();
    return s && Math.hypot(e.clientX - r.left - s[0], e.clientY - r.top - s[1]) < 12;
  };
  const draw = () => {
    if (done) return;
    const all = hover ? [...pts, hover] : pts, sp = all.map((p) => scr(p)).filter(Boolean);
    let h = '';
    if (sp.length > 1) h += `<polyline points="${sp.map((s) => s.join(',')).join(' ')}${o.closed && sp.length > 2 ? ` ${sp[0].join(',')}` : ''}" fill="${o.closed ? 'rgba(15,110,106,.15)' : 'none'}" stroke="#0f6e6a" stroke-width="2"/>`;
    for (const s of sp) h += `<circle cx="${s[0]}" cy="${s[1]}" r="4" fill="#fff" stroke="#0f6e6a" stroke-width="2"/>`;
    if (pts.length && hover) {
      const L = Math.hypot(hover[0] - pts.at(-1)[0], hover[1] - pts.at(-1)[1]), a = scr(pts.at(-1)), b = scr(hover);
      if (a && b && L > 1) h += `<text x="${(a[0] + b[0]) / 2}" y="${(a[1] + b[1]) / 2 - 8}" font-size="12" font-weight="600" text-anchor="middle" fill="#0f6e6a" stroke="#fff" stroke-width="3" paint-order="stroke">${Math.round(L)} mm</text>`;
    }
    svg.innerHTML = h;
    tip.textContent = `${o.title || 'Click points'} · ${pts.length} point${pts.length === 1 ? '' : 's'} · Backspace undo · ${o.max < Infinity ? `${o.max} points finish` : 'Enter or double-click to finish'} · Shift = free angle · Esc cancel`;
    raf = requestAnimationFrame(draw);
  };
  const stop = () => {
    done = true;
    cancelAnimationFrame(raf);
    svg.remove(); tip.remove();
    box.removeEventListener('pointerdown', onDown, true);
    box.removeEventListener('pointermove', onMove, true);
    box.removeEventListener('pointerup', onUp, true);
    box.removeEventListener('dblclick', onDbl, true);
    window.removeEventListener('keydown', onKey, true);
  };
  const finish = (closed = false) => {
    if (pts.length < o.min) return app.toast?.(`At least ${o.min} points are needed.`);
    stop();
    o.onDone?.(pts.map((p) => [...p]), z ?? 0, closed);
  };
  const add = (p) => {
    if (pts.length && Math.hypot(p[0] - pts.at(-1)[0], p[1] - pts.at(-1)[1]) < 0.5) return; // too close to the last point
    pts.push(p);
    if (pts.length >= o.max) finish();
  };
  function onDown(e) { down = { x: e.clientX, y: e.clientY, b: e.button }; }
  function onMove(e) { const m = modelPoint(e); hover = m?.p || null; }
  function onUp(e) {
    if (!down || down.b !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null;
    e.stopPropagation();
    if (nearFirst(e)) return finish(true);
    const m = modelPoint(e);
    if (!m) return;
    if (z == null) z = m.z;
    add(m.p);
  }
  function onDbl(e) { e.stopPropagation(); e.preventDefault(); if (pts.length >= o.min) finish(); }
  function onKey(e) {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); stop(); o.onCancel?.(); }
    else if (e.key === 'Backspace' || e.key === 'Delete') { e.stopImmediatePropagation(); e.preventDefault(); pts.pop(); }
    else if (e.key === 'Enter') { e.stopImmediatePropagation(); e.preventDefault(); finish(); }
  }
  box.addEventListener('pointerdown', onDown, true);
  box.addEventListener('pointermove', onMove, true);
  box.addEventListener('pointerup', onUp, true);
  box.addEventListener('dblclick', onDbl, true);
  window.addEventListener('keydown', onKey, true);
  raf = requestAnimationFrame(draw);
  return () => { if (!done) { stop(); o.onCancel?.(); } };
}
