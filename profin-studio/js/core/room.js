// Room: walls drawn as segments, with windows/doors cut into them, plus floor and ceiling.
// Wall thickness extends to the LEFT of the a→b direction (seen from above), so the a→b line
// is the room-side face. A clockwise rectangle therefore puts the thickness outside.

let n = 1;
export const rid = (p) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;

export const OPENING_TYPES = {
  window: { label: 'Window', w: 1200, h: 1200, sill: 1000 },
  tallWindow: { label: 'Tall window', w: 900, h: 2100, sill: 100 },
  door: { label: 'Door', w: 900, h: 2100, sill: 0 },
  opening: { label: 'Open passage', w: 1000, h: 2200, sill: 0 },
};

export function defaultRoom() {
  return { walls: [], openings: [], floorMat: 'R-FLOOR-OAK', wallMat: 'R-PAINT-WHITE', height: 2600, ceiling: true, showWalls: true };
}

export function rectangleWalls(W, D, H = 2600, t = 100, mat) {
  const pts = [[0, 0], [W, 0], [W, -D], [0, -D]];
  return pts.map((a, i) => ({ id: rid('W'), a, b: pts[(i + 1) % 4], t, h: H, mat }));
}

export function wallFrame(w) {
  const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1];
  const L = Math.hypot(dx, dy) || 1;
  const u = [dx / L, dy / L];
  return { L, u, n: [-u[1], u[0]], angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** Distance along the wall of a model point, and its signed offset from the room face. */
export function projectOnWall(w, p) {
  const f = wallFrame(w);
  const rx = p[0] - w.a[0], ry = p[1] - w.a[1];
  return { s: rx * f.u[0] + ry * f.u[1], off: rx * f.n[0] + ry * f.n[1], ...f };
}

/** True if the wall continues into another wall at its end point (closed corner). */
function joinsAtEnd(walls, w) {
  return walls.some((o) => o !== w && Math.hypot(o.a[0] - w.b[0], o.a[1] - w.b[1]) < 1);
}

/**
 * Extension points for feature modules: `floor(room, defaultFloorPrim)` may return replacement floor
 * prims (patterns, room-shaped floors), `ceiling(room, defaultCeilingPrim)` likewise for the ceiling;
 * each `extras(room)` returns additional room prims (skirting…).
 */
export const ROOM_HOOKS = { floor: null, ceiling: null, extras: [] };

export function buildRoom(room) {
  const prims = [];
  const walls = room.walls || [];
  for (const w of walls) {
    const f = wallFrame(w);
    const ext = joinsAtEnd(walls, w) ? w.t : 0;
    const H = w.h || room.height, t = w.t;
    const mat = w.mat || room.wallMat;
    const pos = [w.a[0], w.a[1], 0];
    const piece = (code, s0, s1, z0, z1, m = mat, role = 'Wall', y0 = 0, y1 = t, extra = {}) => {
      if (s1 - s0 < 0.5 || z1 - z0 < 0.5 || y1 - y0 < 0.1) return;
      prims.push({ t: 'box', code, label: role, role, tag: 'Room', min: [s0, y0, z0], size: [s1 - s0, y1 - y0, z1 - z0], mat: m, pos, rotZ: f.angle, wallId: w.id, ...extra });
    };
    const ops = (room.openings || []).filter((o) => o.wall === w.id).sort((a, b) => a.at - b.at);
    let s = 0;
    for (const o of ops) {
      const a = Math.max(0, o.at), b = Math.min(f.L, o.at + o.w);
      if (b <= a) continue;
      piece(`${w.id}-S${Math.round(s)}`, s, a, 0, H);
      piece(`${w.id}-B${o.id}`, a, b, 0, o.sill);
      piece(`${w.id}-T${o.id}`, a, b, o.sill + o.h, H);
      openingPrims(prims, o, a, b, t, pos, f.angle, w.id);
      s = b;
    }
    piece(`${w.id}-E`, s, f.L + ext, 0, H);
  }
  // floor & ceiling from the bounding box of the walls (or a default slab)
  let mn = [Infinity, Infinity], mx = [-Infinity, -Infinity];
  for (const w of walls) for (const p of [w.a, w.b]) { mn = [Math.min(mn[0], p[0]), Math.min(mn[1], p[1])]; mx = [Math.max(mx[0], p[0]), Math.max(mx[1], p[1])]; }
  if (mn[0] === Infinity) { mn = [-1000, -4000]; mx = [5000, 0]; }
  const pad = 400;
  const floor = { t: 'box', code: 'FLOOR', label: 'Floor', role: 'Floor', tag: 'Room', min: [mn[0] - pad, mn[1] - pad, -20], size: [mx[0] - mn[0] + 2 * pad, mx[1] - mn[1] + 2 * pad, 20], mat: room.floorMat };
  prims.push(...(ROOM_HOOKS.floor?.(room, floor) || [floor]));
  for (const fn of ROOM_HOOKS.extras) prims.push(...(fn(room) || []));
  const H = Math.max(room.height, ...walls.map((w) => w.h || 0));
  const ceil = { t: 'box', code: 'CEILING', label: 'Ceiling', role: 'Ceiling', tag: 'Ceiling', min: [mn[0] - pad, mn[1] - pad, H], size: [mx[0] - mn[0] + 2 * pad, mx[1] - mn[1] + 2 * pad, 20], mat: 'R-CEILING' };
  prims.push(...(ROOM_HOOKS.ceiling?.(room, ceil) || [ceil]));
  return { prims, bounds: { min: [mn[0], mn[1], 0], max: [mx[0], mx[1], H] } };
}

function openingPrims(prims, o, a, b, t, pos, angle, wallId) {
  if (o.frame === false) return; // a fitted model stands in the opening instead of the drawn frame
  const P = (code, label, role, min, size, mat, extra = {}) => prims.push({ t: 'box', code: `${o.id}-${code}`, label, role, tag: 'Room', min, size, mat, pos, rotZ: angle, wallId, openingId: o.id, ...extra });
  const z0 = o.sill, z1 = o.sill + o.h, fw = 55;
  if (o.type === 'window' || o.type === 'tallWindow') {
    const y0 = t * 0.35, d = 70;
    P('FL', 'Window frame', 'Window', [a, y0, z0], [fw, d, o.h], 'R-FRAME');
    P('FR', 'Window frame', 'Window', [b - fw, y0, z0], [fw, d, o.h], 'R-FRAME');
    P('FB', 'Window frame', 'Window', [a + fw, y0, z0], [b - a - 2 * fw, d, fw], 'R-FRAME');
    P('FT', 'Window frame', 'Window', [a + fw, y0, z1 - fw], [b - a - 2 * fw, d, fw], 'R-FRAME');
    if (b - a > 1000) P('FM', 'Mullion', 'Window', [(a + b) / 2 - 25, y0, z0 + fw], [50, d, o.h - 2 * fw], 'R-FRAME');
    P('GL', 'Window glass', 'WindowGlass', [a + fw, y0 + d / 2 - 3, z0 + fw], [b - a - 2 * fw, 6, o.h - 2 * fw], 'G-CLEAR', { glass: true });
    if (o.sill > 50) P('SILL', 'Window board', 'Window', [a - 40, -30, z0 - 25], [b - a + 80, y0 + 30, 25], 'R-PAINT-WHITE');
  } else if (o.type === 'door') {
    const d = t + 20;
    P('FL', 'Door frame', 'Door', [a, -10, 0], [fw, d, o.h], 'R-DOOR');
    P('FR', 'Door frame', 'Door', [b - fw, -10, 0], [fw, d, o.h], 'R-DOOR');
    P('FT', 'Door frame', 'Door', [a, -10, o.h - fw], [b - a, d, fw], 'R-DOOR');
    P('LEAF', 'Door leaf', 'Door', [a + fw, t / 2 - 20, 0], [b - a - 2 * fw, 40, o.h - fw], 'R-DOOR');
    P('HDL', 'Door handle', 'Door', [b - fw - 120, t / 2 - 80, 1000], [110, 40, 18], 'M-STEEL');
  }
}
