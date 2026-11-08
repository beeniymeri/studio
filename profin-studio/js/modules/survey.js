// Site survey on a tablet (roadmap item 18): Tools ▸ Room ▸ Site survey… opens a full-screen, touch-friendly sketch.
//   • Tap the wall corners on a grid (snapped to 50 mm and to square angles); tap the first corner to close the room.
//   • Type each wall's length from the laser meter: the corners after it move along, the closing wall shows the error.
//   • Per wall: windows, doors, sockets, water and waste pipes, radiators with their heights, and a photo.
//   • Build room: walls and openings in the project (rectangleWalls-style clockwise walls, thickness outside),
//     sockets / pipes / radiators as room.services (drawn on the walls); the survey stays with the project for the
//     installer (room.survey; photos in the project's asset store, not in the undo history).
import { register, REGISTRY } from '../core/registry.js';
import { rid, ROOM_HOOKS, wallFrame } from '../core/room.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const ITEM_TYPES = {
  window: { label: 'Window', w: 1200, h: 1200, z: 900, opening: true },
  door: { label: 'Door', w: 900, h: 2100, z: 0, opening: true },
  socket: { label: 'Socket', w: 80, h: 80, z: 1100 },
  water: { label: 'Water pipe', w: 30, h: 30, z: 500 },
  waste: { label: 'Waste pipe', w: 50, h: 50, z: 450 },
  radiator: { label: 'Radiator', w: 1000, h: 600, z: 150 },
};
const GRID = 50, CLOSE_MM = 400;
const r = (v) => Math.round(v);

// ---------------------------------------------------------------- geometry (pure)
/** Snap a point: to square angles from the previous corner (within 8°), then to the grid. */
export function snapCorner(p, prev) {
  let [x, y] = p;
  if (prev) {
    const a = (Math.atan2(y - prev[1], x - prev[0]) * 180) / Math.PI, k = Math.round(a / 90) * 90;
    if (Math.abs(a - k) < 8) { if (k % 180 === 0) y = prev[1]; else x = prev[0]; }
  }
  return [Math.round(x / GRID) * GRID, Math.round(y / GRID) * GRID];
}
/** Wall i (corner i → i+1) gets length L: the corners after it move with it; the closing wall takes the difference. */
export function setLength(corners, i, L) {
  const n = corners.length, a = corners[i], b = corners[(i + 1) % n];
  if ((i + 1) % n === 0) return corners.map((c) => [...c]); // the closing wall: its length follows from the others
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  const dx = a[0] + u[0] * L - b[0], dy = a[1] + u[1] * L - b[1];
  return corners.map((c, k) => (k > i ? [r(c[0] + dx), r(c[1] + dy)] : [...c]));
}
export const lengthOf = (corners, i) => { const a = corners[i], b = corners[(i + 1) % corners.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); };
/** Signed area (y up): negative = clockwise. */
export const area = (pts) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
/**
 * The room from a survey: walls clockwise (thickness outside), openings from windows / doors, services from the rest.
 * Wall items keep their wall when the drawing is turned round (their `at` is measured from the wall's other end then).
 */
export function roomFromSurvey(S, { height = 2600, t = 100 } = {}) {
  let C = S.corners.map((c) => [...c]), walls = S.walls.map((w) => ({ ...w, items: [...(w.items || [])] })), flip = false;
  if (area(C) > 0) { // counter-clockwise: reverse, so the thickness goes outside
    flip = true;
    const n = C.length;
    C = C.slice().reverse();
    // wall i (C[i] → C[i+1]) of the reversed list is wall n-2-i of the original, run the other way
    walls = C.map((_, i) => { const o = walls[(n - 2 - i + n) % n] || { items: [] }; const L = lengthOf(C, i); return { ...o, items: o.items.map((it) => ({ ...it, at: r(L - it.at - it.w) })) }; });
  }
  const out = { walls: [], openings: [], services: [] };
  C.forEach((a, i) => {
    const b = C[(i + 1) % C.length], id = rid('W');
    out.walls.push({ id, a: [...a], b: [...b], t, h: height });
    for (const it of walls[i]?.items || []) {
      const T = ITEM_TYPES[it.type];
      if (!T) continue;
      if (T.opening) out.openings.push({ id: rid('O'), wall: id, type: it.type, at: r(it.at), w: r(it.w), h: r(it.h), sill: r(it.z) });
      else out.services.push({ id: rid('S'), wall: id, type: it.type, at: r(it.at), w: r(it.w), h: r(it.h), z: r(it.z), note: it.note || '' });
    }
  });
  return { ...out, flipped: flip };
}

/** Services drawn on their walls: sockets, pipe stubs, radiators (ROOM_HOOKS.extras). */
function servicePrims(room) {
  const prims = [];
  for (const s of room.services || []) {
    const w = room.walls.find((x) => x.id === s.wall);
    if (!w) continue;
    const f = wallFrame(w), base = { tag: 'Services', role: 'Service', label: ITEM_TYPES[s.type]?.label || s.type, pos: [w.a[0], w.a[1], 0], rotZ: f.angle, service: s.type };
    if (s.type === 'socket' || s.type === 'switch') prims.push({ ...base, t: 'box', code: `${s.id}-S`, mat: 'R-PAINT-WHITE', min: [s.at, -12, s.z], size: [s.w, 12, s.h] });
    else if (s.type === 'radiator') prims.push({ ...base, t: 'box', code: `${s.id}-R`, mat: 'R-PAINT-WHITE', min: [s.at, -110, s.z], size: [s.w, 100, s.h] });
    else prims.push({ ...base, t: 'box', code: `${s.id}-P`, mat: s.type === 'water' ? 'M-STEEL' : s.type === 'gas' ? 'M-BRASS' : 'R-PAINT-WHITE', min: [s.at, -60, s.z], size: [s.w, 60, s.h] });
  }
  return prims;
}
ROOM_HOOKS.extras.push(servicePrims);

// ---------------------------------------------------------------- photos (the project's asset store)
async function photoAsset(app, file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const id = rid('PH');
  app.model.assets.set(id, { id, type: 'image', name: file.name, image: c.toDataURL('image/jpeg', 0.82) });
  return id;
}

// ---------------------------------------------------------------- the survey screen
function open(app) {
  const M = app.model, saved = M.room.survey;
  const S = saved ? JSON.parse(JSON.stringify(saved)) : { corners: [], walls: [], closed: false, height: M.room.height || 2600 };
  const view = { x0: -1000, y0: -1000, w: 8000, h: 6000 };
  let sel = null;
  const el = document.createElement('div');
  el.id = 'survey'; el.className = 'survey';
  document.body.appendChild(el);
  const fit = () => {
    if (S.corners.length < 2) return;
    const xs = S.corners.map((c) => c[0]), ys = S.corners.map((c) => c[1]);
    const pad = 1200, w = Math.max(...xs) - Math.min(...xs) + 2 * pad, h = Math.max(...ys) - Math.min(...ys) + 2 * pad;
    Object.assign(view, { x0: Math.min(...xs) - pad, y0: -(Math.max(...ys) + pad), w: Math.max(w, 4000), h: Math.max(h, 3000) });
  };
  const wallsSync = () => { while (S.walls.length < S.corners.length) S.walls.push({ items: [], typed: null, photo: null }); S.walls.length = S.corners.length; };
  const closing = () => {
    if (!S.closed) return '';
    const i = S.corners.length - 1, typed = S.walls[i]?.typed;
    return typed ? `Closing wall: drawn ${r(lengthOf(S.corners, i))} mm, measured ${typed} mm — ${Math.abs(r(lengthOf(S.corners, i)) - typed) <= 10 ? 'closes ✓' : `${r(lengthOf(S.corners, i)) - typed} mm off`}` : `Closing wall: ${r(lengthOf(S.corners, i))} mm (type its measured length to check the sketch)`;
  };
  const svg = () => {
    const C = S.corners, n = C.length, X = (p) => p[0], Y = (p) => -p[1];
    const grid = [];
    for (let x = Math.floor(view.x0 / 1000) * 1000; x < view.x0 + view.w; x += 500) grid.push(`<line x1="${x}" y1="${view.y0}" x2="${x}" y2="${view.y0 + view.h}" class="${x % 1000 ? 'g2' : 'g1'}"/>`);
    for (let y = Math.floor(view.y0 / 1000) * 1000; y < view.y0 + view.h; y += 500) grid.push(`<line x1="${view.x0}" y1="${y}" x2="${view.x0 + view.w}" y2="${y}" class="${y % 1000 ? 'g2' : 'g1'}"/>`);
    const segs = C.map((a, i) => { if (i === n - 1 && !S.closed) return ''; const b = C[(i + 1) % n], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return `<line x1="${X(a)}" y1="${Y(a)}" x2="${X(b)}" y2="${Y(b)}" class="wall ${sel === i ? 'sel' : ''}" data-sv-wall="${i}"/><text x="${X(m)}" y="${Y(m) - 60}" class="len">${i + 1}: ${r(lengthOf(C, i))}</text>`; }).join('');
    const items = S.closed ? S.walls.flatMap((w, i) => (w.items || []).map((it) => { const a = C[i], b = C[(i + 1) % n], L = lengthOf(C, i) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], p0 = [a[0] + u[0] * it.at, a[1] + u[1] * it.at], p1 = [p0[0] + u[0] * it.w, p0[1] + u[1] * it.w]; return `<line x1="${X(p0)}" y1="${Y(p0)}" x2="${X(p1)}" y2="${Y(p1)}" class="it it-${it.type}"/>`; })).join('') : '';
    return `<svg class="sv-svg" viewBox="${view.x0} ${view.y0} ${view.w} ${view.h}" preserveAspectRatio="xMidYMid meet">${grid.join('')}${segs}${items}${C.map((c, i) => `<circle cx="${X(c)}" cy="${Y(c)}" r="${i === 0 && !S.closed && n > 2 ? 140 : 70}" class="corner ${i === 0 ? 'first' : ''}"/>`).join('')}</svg>`;
  };
  const side = () => {
    if (!S.closed) return `<p><b>${S.corners.length ? `${S.corners.length} corner${S.corners.length > 1 ? 's' : ''}` : 'Tap the first corner'}</b></p><p class="hint">Tap each corner of the room in turn (snapped to ${GRID} mm and square angles). Tap the first corner again to close the room.</p>${S.corners.length ? '<button class="btn" data-sv="undo">Remove the last corner</button>' : ''}`;
    const w = sel != null ? S.walls[sel] : null;
    return `<p class="hint">${esc(closing())}</p>
      <div class="sv-walls">${S.walls.map((x, i) => `<button class="btn ${sel === i ? 'primary' : ''}" data-sv-pick="${i}">Wall ${i + 1} · ${r(lengthOf(S.corners, i))} mm${x.typed ? ' ✓' : ''}${x.items?.length ? ` · ${x.items.length} item${x.items.length > 1 ? 's' : ''}` : ''}${x.photo ? ' · 📷' : ''}</button>`).join('')}</div>
      ${w ? `<h4>Wall ${sel + 1}</h4>
        <label class="f"><span>Measured length (mm)</span><input type="number" inputmode="decimal" data-sv-len value="${w.typed ?? ''}" placeholder="drawn ${r(lengthOf(S.corners, sel))}"/></label>
        <label class="btn sv-photo">📷 ${w.photo ? 'Replace photo' : 'Photo of this wall'}<input type="file" accept="image/*" capture="environment" data-sv-photo hidden/></label>
        ${w.photo && M.assets.get(w.photo) ? `<img class="sv-img" src="${M.assets.get(w.photo).image}" alt="Wall ${sel + 1}"/>` : ''}
        <h4>On this wall</h4>${(w.items || []).map((it, k) => `<div class="sv-item"><b>${esc(ITEM_TYPES[it.type].label)}</b>
          <label>from start <input type="number" inputmode="decimal" data-sv-it="${k}" data-f="at" value="${it.at}"/></label><label>width <input type="number" inputmode="decimal" data-sv-it="${k}" data-f="w" value="${it.w}"/></label>
          <label>height <input type="number" inputmode="decimal" data-sv-it="${k}" data-f="h" value="${it.h}"/></label><label>${it.type === 'window' ? 'sill' : 'from floor'} <input type="number" inputmode="decimal" data-sv-it="${k}" data-f="z" value="${it.z}"/></label>
          <button class="btn sm" data-sv-del="${k}">✕</button></div>`).join('') || '<p class="hint">Nothing marked yet.</p>'}
        <div class="sv-add">${Object.entries(ITEM_TYPES).map(([k, v]) => `<button class="btn sm" data-sv-add="${k}">+ ${esc(v.label)}</button>`).join('')}</div>`
    : '<p class="hint">Tap a wall (or its button) to type its measured length, mark windows, doors, sockets, pipes and radiators, and take a photo.</p>'}
      <label class="f"><span>Room height (mm)</span><input type="number" inputmode="decimal" data-sv-height value="${S.height}"/></label>
      <div class="btn-row"><button class="btn primary" data-sv="build">Build room</button><button class="btn" data-sv="restart">Start again</button></div>`;
  };
  const draw = () => {
    el.innerHTML = `<div class="sv-top"><b>Site survey</b><span class="hint-inline">${S.closed ? `${S.corners.length} walls` : 'Corners'}</span><button class="btn" data-sv="close">Done</button></div>
      <div class="sv-body"><div class="sv-canvas">${svg()}</div><div class="sv-side">${side()}</div></div>`;
  };
  const toModel = (e) => { const s = el.querySelector('.sv-svg'), pt = s.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(s.getScreenCTM().inverse()); return [q.x, -q.y]; };
  let down = null;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('.sv-svg')) down = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', (e) => {
    if (!down || !e.target.closest('.sv-svg')) { down = null; return; }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12; down = null;
    if (moved) return;
    const wallHit = e.target.closest('[data-sv-wall]');
    if (S.closed) { if (wallHit) { sel = +wallHit.dataset.svWall; draw(); } return; }
    const p = toModel(e), C = S.corners;
    if (C.length > 2 && Math.hypot(p[0] - C[0][0], p[1] - C[0][1]) < CLOSE_MM) { S.closed = true; wallsSync(); sel = 0; fit(); draw(); return; }
    C.push(snapCorner(p, C[C.length - 1])); wallsSync(); draw();
  });
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if ('svLen' in t.dataset) { const L = +t.value; if (L > 0) { S.walls[sel].typed = L; S.corners = setLength(S.corners, sel, L); fit(); draw(); } }
    else if ('svHeight' in t.dataset) S.height = +t.value || 2600;
    else if (t.dataset.svIt) { const it = S.walls[sel].items[+t.dataset.svIt]; it[t.dataset.f] = +t.value || 0; draw(); }
    else if ('svPhoto' in t.dataset && t.files[0]) { S.walls[sel].photo = await photoAsset(app, t.files[0]); draw(); }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sv],[data-sv-pick],[data-sv-add],[data-sv-del]');
    if (!b) return;
    if (b.dataset.svPick) sel = +b.dataset.svPick;
    else if (b.dataset.svAdd) { const T = ITEM_TYPES[b.dataset.svAdd], L = lengthOf(S.corners, sel); S.walls[sel].items.push({ type: b.dataset.svAdd, at: r(Math.max(0, (L - T.w) / 2)), w: T.w, h: T.h, z: T.z }); }
    else if (b.dataset.svDel) S.walls[sel].items.splice(+b.dataset.svDel, 1);
    else if (b.dataset.sv === 'undo') { S.corners.pop(); wallsSync(); }
    else if (b.dataset.sv === 'restart') { if (!confirm('Start the survey again? The corners and marks go.')) return; Object.assign(S, { corners: [], walls: [], closed: false }); sel = null; }
    else if (b.dataset.sv === 'close') { M.op('Site survey', () => M.updateRoom((R) => { R.survey = S; })); el.remove(); return; }
    else if (b.dataset.sv === 'build') {
      if (!S.closed) return app.toast('Close the room first: tap the first corner again.');
      const R = roomFromSurvey(S, { height: S.height });
      M.op('Build room from survey', () => M.updateRoom((room) => { room.walls = R.walls; room.openings = R.openings; room.services = R.services; room.height = S.height; room.survey = S; }));
      el.remove();
      app.viewer.setView?.('iso');
      app.toast(`Room built: ${R.walls.length} walls, ${R.openings.length} openings, ${R.services.length} services.`);
      return;
    }
    draw();
  });
  fit(); draw();
  return el;
}

register.command('site-survey', open, { menu: 'tools', label: 'Site survey…', group: 'Room', desc: 'Touch sketch on site: corners, laser lengths, windows, doors, sockets, pipes, radiators, photos; builds the room' });
register.sq({ 'Site survey…': 'Matja në terren…', 'Site survey': 'Matja në terren', 'Build room': 'Ndërto dhomën', 'Start again': 'Fillo nga e para', Window: 'Dritare', Door: 'Derë', Socket: 'Prizë', 'Water pipe': 'Tub uji', 'Waste pipe': 'Tub shkarkimi', Radiator: 'Radiator', 'Nothing marked yet.': 'Asgjë e shënuar ende.' });
(REGISTRY.onStart ||= []).push(() => {
  const css = document.createElement('style');
  css.textContent = `.survey { position: fixed; inset: 0; z-index: 900; background: var(--bg, #f4f5f7); display: flex; flex-direction: column; }
    .sv-top { display: flex; gap: 12px; align-items: center; padding: 10px 14px; border-bottom: 1px solid var(--line); } .sv-top .btn { margin-left: auto; }
    .sv-body { flex: 1; display: grid; grid-template-columns: 1fr minmax(300px, 380px); min-height: 0; } @media (max-width: 800px) { .sv-body { grid-template-columns: 1fr; grid-template-rows: 1fr auto; } }
    .sv-canvas { min-height: 0; touch-action: none; } .sv-svg { width: 100%; height: 100%; background: var(--panel, #fff); color: var(--text, #2b3440); display: block; }
    .sv-svg .g1 { stroke: currentColor; stroke-opacity: .16; stroke-width: 12; } .sv-svg .g2 { stroke: currentColor; stroke-opacity: .07; stroke-width: 8; }
    .sv-svg .wall { stroke: currentColor; stroke-width: 90; stroke-linecap: round; } .sv-svg .wall.sel { stroke: var(--accent, #2563eb); }
    .sv-svg .len { font: 600 220px system-ui; fill: currentColor; text-anchor: middle; paint-order: stroke; stroke: var(--panel, #fff); stroke-width: 40; }
    .sv-svg .corner { fill: var(--panel, #fff); stroke: currentColor; stroke-width: 30; } .sv-svg .corner.first { fill: #ffd04d; }
    .sv-svg .it { stroke-width: 150; } .it-window { stroke: #7cc0ff; } .it-door { stroke: #b08a5e; } .it-socket { stroke: #e8590c; } .it-water { stroke: #1971c2; } .it-waste { stroke: #868e96; } .it-radiator { stroke: #c2255c; }
    .sv-side { overflow: auto; padding: 12px; border-left: 1px solid var(--line); background: var(--panel, #fff); font-size: 15px; } .sv-side input { font-size: 16px; }
    .sv-walls { display: grid; gap: 4px; } .sv-item { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; border: 1px solid var(--line); border-radius: 8px; padding: 6px; margin: 4px 0; } .sv-item input { width: 80px; }
    .sv-add { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0; } .sv-img { width: 100%; border-radius: 8px; margin: 6px 0; } .sv-photo { display: inline-block; cursor: pointer; }`;
  document.head.appendChild(css);
});
