// PROFIN CNC manual edits — stored with the definition as `def.cnc` (saved in the project, part of undo):
//   { schema, rev, updated, panels: { <panel code>: { add: [op…], del: [opId…], ovr: { opId: {fields} } } } }
// The generated machining stays the base; edits are replayed on top every time the job is built, so a
// design change regenerates the base and keeps the manual work. Edits whose target op no longer exists
// are reported as stale (audit), never applied blindly.
//
// Linked groups: ops sharing `link` (cam connector = cam housing + edge bore + bolt pilot, `CN-…`;
// dowel = edge bore + face hole, `DW-…`) move, get placed and get deleted together.

import { OP_TYPES, autoTool, processGroup, validatePanel, isEdgeFace, featureId, bestContact, connectorAt, CONNECTOR_RECIPES } from './machining.js';
import { sha1 } from './barcode.js';

export const EDIT_SCHEMA = 'PROFIN-CNC-EDITS/1';
const r2 = (v) => Math.round(v * 100) / 100;
let seq = 0;
const newId = (p, seed) => `${p}${sha1(`${seed}|${Date.now()}|${++seq}|${Math.random()}`).slice(0, 11).toUpperCase()}`;
const cloneOp = (o) => JSON.parse(JSON.stringify(o));
const FIELDS = ['face', 'x', 'y', 'depth', 'dia', 'width', 'w', 'h', 'length', 'axis', 'count', 'pitch', 'tool', 'through', 'startDepth', 'strategy', 'points', 'closed', 'disabled', 'note', 'refEdge', 'rearOffset', 'endClearance'];

export function ensureEdits(def) {
  def.cnc ||= { schema: EDIT_SCHEMA, rev: 0, panels: {} };
  def.cnc.panels ||= {};
  return def.cnc;
}
const slot = (cnc, code) => (cnc.panels[code] ||= { add: [], del: [], ovr: {} });
const touch = (cnc) => { cnc.rev = (cnc.rev || 0) + 1; cnc.updated = new Date().toISOString(); cnc.schema = EDIT_SCHEMA; return cnc; };
export const editCount = (cnc) => Object.values(cnc?.panels || {}).reduce((a, p) => a + (p.add?.length || 0) + (p.del?.length || 0) + Object.keys(p.ovr || {}).length, 0);

/** Replay edits on copies of the generated panels. Returns { panels, stale: [{ panel, id, what }], count }. */
export function applyEdits(panels, cnc) {
  const out = panels.map((P) => ({ ...P, ops: P.ops.map((o) => ({ ...o })), notes: [...(P.notes || [])] }));
  const stale = [];
  let count = 0;
  for (const [code, e] of Object.entries(cnc?.panels || {})) {
    const P = out.find((p) => p.code === code);
    if (!P) { if ((e.add?.length || 0) + (e.del?.length || 0) + Object.keys(e.ovr || {}).length) stale.push({ panel: code, id: '', what: 'panel no longer exists' }); continue; }
    for (const id of e.del || []) {
      const i = P.ops.findIndex((o) => o.id === id);
      if (i < 0) stale.push({ panel: code, id, what: 'deleted op not found' }); else { P.ops.splice(i, 1); count++; }
    }
    for (const [id, f] of Object.entries(e.ovr || {})) {
      const op = P.ops.find((o) => o.id === id);
      if (!op) { stale.push({ panel: code, id, what: 'overridden op not found' }); continue; }
      Object.assign(op, f, { edited: true });
      if (f.tool === 'AUTO') op.tool = autoTool(op);
      op.group = processGroup(op);
      count++;
    }
    for (const a of e.add || []) {
      const op = { ...cloneOp(a), manual: true };
      if (!op.tool || op.tool === 'AUTO') op.tool = autoTool(op);
      op.group = processGroup(op);
      P.ops.push(op);
      count++;
    }
    P.edited = true;
    validatePanel(P);
  }
  return { panels: out, stale, count };
}

/** A new manual op from a partial description (defaults from the operation catalogue). */
export function makeOp(code, o) {
  const def = OP_TYPES[o.type] || OP_TYPES.DRILL;
  const size = def.size;
  const op = { id: newId('OP-M', code), type: def.type, kind: def.kind, label: def.label, family: def.family, face: o.face || 'TOP', x: r2(+o.x || 0), y: r2(+o.y || 0), depth: r2(o.depth ?? def.depth), source: 'MANUAL' };
  if (def.kind === 'DRILL') Object.assign(op, { dia: +(o.dia ?? size), count: Math.max(1, Math.min(500, +o.count || 1)), pitch: +o.pitch || 0, axis: o.axis === 'Y' ? 'Y' : 'X' });
  if (def.kind === 'LINE') Object.assign(op, { width: +(o.width ?? size), length: +(o.length ?? 200), axis: o.axis === 'Y' ? 'Y' : 'X' });
  if (def.kind === 'RECT') Object.assign(op, { w: +(o.w ?? size[0]), h: +(o.h ?? size[1]) });
  if (def.kind === 'PATH') Object.assign(op, { points: o.points || [[op.x, op.y], [op.x + 100, op.y]], closed: !!o.closed, width: +(o.width ?? size), strategy: o.strategy || 'END_MILL' });
  if (def.kind === 'CONTOUR' || def.kind === 'ARC') Object.assign(op, { width: +(o.width ?? size) });
  for (const k of ['through', 'startDepth', 'strategy', 'link', 'role', 'mate', 'recipe', 'note']) if (o[k] !== undefined) op[k] = o[k];
  for (const k of ['recipeMacro', 'macroRun', 'refEdge', 'rearOffset', 'endClearance']) if (o[k] !== undefined) op[k] = o[k];
  op.tool = o.tool && o.tool !== 'AUTO' ? o.tool : autoTool(op);
  op.group = processGroup(op);
  op.feature = o.feature || featureId(op);
  return op;
}

// ------------------------------------------------------------------ basic edits
export function editAdd(cnc, code, op) { slot(cnc, code).add.push(cloneOp(op)); return touch(cnc); }

/** Field override (generated op) or in-place change (manual op). */
export function editOverride(cnc, code, op, fields) {
  const f = Object.fromEntries(Object.entries(fields).filter(([k]) => FIELDS.includes(k)));
  const s = slot(cnc, code), m = s.add.find((a) => a.id === op.id);
  if (m) Object.assign(m, f); else s.ovr[op.id] = { ...(s.ovr[op.id] || {}), ...f };
  return touch(cnc);
}

/** Every op of the same linked group across the unit's panels: [{ code, op, P }]. */
export function linkedOps(panels, op) {
  if (!op.link) return [];
  const out = [];
  for (const P of panels) for (const o of P.ops) if (o.link === op.link) out.push({ code: P.code, op: o, P });
  return out;
}

/** Delete one op — the whole linked group when it belongs to one. */
export function editDelete(cnc, panels, code, op) {
  const members = op.link ? linkedOps(panels, op) : [{ code, op }];
  for (const m of members) {
    const s = slot(cnc, m.code), i = s.add.findIndex((a) => a.id === m.op.id);
    if (i >= 0) s.add.splice(i, 1);
    else { if (!s.del.includes(m.op.id)) s.del.push(m.op.id); delete s.ovr[m.op.id]; }
  }
  return touch(cnc);
}
export function editReset(cnc, code) { if (code) delete cnc.panels[code]; else cnc.panels = {}; return touch(cnc); }
/** The unit's auto plan (generator flags for this unit only): replaced as a whole — re-applying never duplicates ops. */
export function editPlan(cnc, plan) { if (plan && Object.keys(plan).length) cnc.plan = { ...plan }; else delete cnc.plan; return touch(cnc); }

// ------------------------------------------------------------------ geometry between panels
/** World delta of a local move on panel P (local x → world ua, local y → world va). */
const worldDelta = (P, dx, dy) => { const d = [0, 0, 0]; d[P.ua] += dx; d[P.va] += dy; return d; };
/** Apply a world delta to an op of panel Q: face ops move in X/Y, edge ops only along their edge. */
function shifted(Q, op, d) {
  const dx = d[Q.ua] || 0, dy = d[Q.va] || 0;
  if (isEdgeFace(op.face)) return { x: r2(op.x + (op.face === 'LEFT' || op.face === 'RIGHT' ? dy : dx)), y: op.y };
  const out = { x: r2(op.x + dx), y: r2(op.y + dy) };
  if (op.points) out.points = op.points.map(([a, b]) => [r2(a + dx), r2(b + dy)]);
  return out;
}
/** World axis an edge op runs along (cam connector / dowel joint direction). */
const edgeAxis = (P, op) => (op.face === 'LEFT' || op.face === 'RIGHT' ? P.va : P.ua);
const edgeSpan = (P, face) => (face === 'LEFT' || face === 'RIGHT' ? P.W : P.L);

/**
 * Move an op to (x, y). Linked groups move together, constrained along their joint edge so the cam
 * distance and the mate projection stay right. Returns { ok, error?, moved: [{ code, id, x, y }] }.
 */
export function editMove(cnc, panels, code, op, x, y) {
  const P = panels.find((p) => p.code === code);
  if (!P) return { ok: false, error: 'panel not found' };
  const dLocal = isEdgeFace(op.face) ? (op.face === 'LEFT' || op.face === 'RIGHT' ? [0, x - op.x] : [x - op.x, 0]) : [x - op.x, y - op.y];
  let d = worldDelta(P, dLocal[0], dLocal[1]);
  const members = op.link ? linkedOps(panels, op) : [{ code, op, P }];
  const eb = members.find((m) => isEdgeFace(m.op.face));
  if (op.link && eb) { const ax = edgeAxis(eb.P, eb.op); d = d.map((v, i) => (i === ax ? v : 0)); }
  const moved = members.map((m) => ({ code: m.code, id: m.op.id, m, ...shifted(m.P, m.op, d) }));
  for (const mv of moved) {
    const Q = mv.m.P, o = mv.m.op, r = (o.dia || 0) / 2;
    const [sx, sy] = isEdgeFace(o.face) ? [edgeSpan(Q, o.face), Q.T] : [Q.L, Q.W];
    if (o.kind === 'DRILL' && (mv.x - r < -0.01 || mv.x + r > sx + 0.01 || mv.y - r < -0.01 || mv.y + r > sy + 0.01)) return { ok: false, error: `${o.type} would leave ${Q.code}` };
  }
  for (const mv of moved) editOverride(cnc, mv.code, mv.m.op, { x: mv.x, y: mv.y, ...(mv.points ? { points: mv.points } : {}) });
  return { ok: true, moved: moved.map(({ code: c, id, x: mx, y: my }) => ({ code: c, id, x: mx, y: my })) };
}

/** Edges of P that carry a joint (cam connector or dowel edge bore) — where a connector can be placed. */
export function jointEdges(P) {
  return [...new Set(P.ops.filter((o) => o.link && isEdgeFace(o.face) && o.role === 'EDGE_BORE').map((o) => o.face))];
}
/** Nearest joint edge to a click at (x, y) on the panel face. */
export function nearestEdge(P, x, y, edges = jointEdges(P)) {
  const dist = { LEFT: x, RIGHT: P.L - x, FRONT: y, BACK: P.W - y };
  return edges.slice().sort((a, b) => dist[a] - dist[b])[0] || null;
}
export const snapValue = (v, step) => (step > 0 ? Math.round(v / step) * step : Math.round(v * 10) / 10);

/**
 * Mouse connector placement: click (x, y) on the host face → edge (asked, or the cheapest of: click distance
 * + contact penalty — 0 on an edge that already has joints, 1.5 × contact score for an edge touching a board,
 * 250 otherwise) → clone the nearest connector of that edge (all its linked ops, on both panels) and slide
 * it to the click, or — on an edge without connectors — build a new one from the recipe and the real contact
 * geometry. Each click is a new connection id. Returns { ok, error?, link, edge, s, ops: [{ code, op }] }.
 */
export function placeConnector(cnc, panels, code, x, y, { edge, kind = 'CN', snap = 0, recipe } = {}) {
  const P = panels.find((p) => p.code === code);
  if (!P) return { ok: false, error: 'panel not found' };
  const joint = jointEdges(P), E4 = ['LEFT', 'RIGHT', 'FRONT', 'BACK'];
  const contacts = Object.fromEntries(E4.map((k) => [k, P.xf ? null : bestContact(P, panels, k)]));
  let e = edge;
  if (!e) {
    const dist = { LEFT: x, RIGHT: P.L - x, FRONT: y, BACK: P.W - y };
    const cost = (k) => dist[k] + (joint.includes(k) ? 0 : contacts[k] ? 1.5 * Math.min(contacts[k].score, 120) : 250);
    e = E4.filter((k) => joint.includes(k) || contacts[k]).sort((p, q) => cost(p) - cost(q))[0] || null;
  }
  if (!e) return { ok: false, error: 'This panel has no edge touching another board to place a connector on.' };
  const bores = P.ops.filter((o) => o.link && o.face === e && o.role === 'EDGE_BORE' && o.link.startsWith(kind));
  const pool = bores.length ? bores : P.ops.filter((o) => o.link && o.face === e && o.role === 'EDGE_BORE');
  const span = edgeSpan(P, e), along = e === 'LEFT' || e === 'RIGHT' ? y : x;
  let ops, link, s;
  if (pool.length) {
    const tpl = pool.reduce((b, o) => (Math.abs(o.x - along) < Math.abs(b.x - along) ? o : b), pool[0]);
    const rmax = Math.max(...linkedOps(panels, tpl).map((m) => (m.op.dia || 0) / 2), 4);
    s = Math.max(rmax + 5, Math.min(span - rmax - 5, snapValue(along, snap)));
    const d = [0, 0, 0];
    d[edgeAxis(P, tpl)] = s - tpl.x;
    link = newId(`${tpl.link.slice(0, 2)}-M`, `${code}|${e}|${s}`);
    ops = linkedOps(panels, tpl).map((m) => ({ code: m.code, op: { ...cloneOp(m.op), ...shifted(m.P, m.op, d) }, P: m.P }));
  } else {
    const c = contacts[e] || bestContact(P, panels, e);
    if (!c) return { ok: false, error: `The ${e.toLowerCase()} edge does not touch another board (contact score 30 mm or more).` };
    const rc = CONNECTOR_RECIPES.find((r) => r.id === recipe) || CONNECTOR_RECIPES[0];
    s = Math.max(rc.cam[0] / 2 + 6, Math.min(span - rc.cam[0] / 2 - 6, snapValue(along, snap)));
    const built = connectorAt(P, c.B, e, s, rc);
    link = newId('CN-M', `${code}|${e}|${s}|${c.B.code}`);
    ops = [...built.host.map((op) => ({ code: P.code, op, P })), ...built.mate.map((op) => ({ code: c.B.code, op, P: c.B }))];
    for (const m of ops) m.op.contact = c.score;
  }
  for (const m of ops) {
    Object.assign(m.op, { id: newId('OP-M', m.code), link, source: 'MANUAL_MOUSE', manual: true });
    m.op.feature = featureId(m.op);
    delete m.op.errors; delete m.op.edited; delete m.op.warnings;
  }
  for (const { P: Q, op } of ops) {
    const probe = { ...Q, ops: [op] };
    validatePanel(probe);
    if (op.errors?.length) return { ok: false, error: `${Q.code}: ${op.errors[0]}` };
  }
  for (const { code: c, op } of ops) slot(cnc, c).add.push(op);
  touch(cnc);
  return { ok: true, link, edge: e, s, ops: ops.map(({ code: c, op }) => ({ code: c, op })) };
}

// ------------------------------------------------------------------ read-back
const ROLES = { CN: ['CAM_HOUSING', 'EDGE_BORE', 'MATE_PILOT'], DW: ['EDGE_BORE', 'MATE_HOLE'], CF: ['EDGE_BORE', 'SCREW_HOLE'], BS: ['EDGE_SLOT', 'FACE_SLOT'] };
/** Connector completeness over a set of panels: every link needs each of its roles exactly once. */
export function verifyConnectors(panels) {
  const groups = new Map();
  for (const P of panels) for (const o of P.ops) if (o.link && ROLES[o.link.slice(0, 2)]) (groups.get(o.link) || groups.set(o.link, []).get(o.link)).push({ code: P.code, op: o });
  const bad = [];
  for (const [link, list] of groups) {
    const need = ROLES[link.slice(0, 2)], roles = list.map((m) => m.op.role);
    const missing = need.filter((r) => !roles.includes(r)), dup = need.filter((r) => roles.filter((x) => x === r).length > 1);
    if (missing.length || dup.length) bad.push({ link, missing, dup, panels: [...new Set(list.map((m) => m.code))] });
  }
  return { ok: !bad.length, groups: groups.size, bad };
}
