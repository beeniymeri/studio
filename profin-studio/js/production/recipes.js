// PROFIN machining recipes: named, reusable groups of operations the user applies to a panel in the CNC
// workspace (System 32 pair, handle holes, back groove, runner row, LED slot, housing, cable outlet,
// ventilation slots, hinge cups, dowel pair, pocket) plus the user's own recipes saved from a panel's manual
// operations. Applying a recipe adds ordinary manual operations (one undo step, validated before saving).

import { OP_TYPES, backGroovePlace, BACK_GROOVE } from './machining.js';
import { makeOp } from './edits.js';

const r2 = (v) => Math.round(v * 100) / 100;
const KEY = 'profin-cnc-recipes';
const read = () => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY) || '[]'); } catch { return []; } };
const write = (d) => { try { globalThis.localStorage?.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } };

/**
 * Built-in recipes. `params` are shown to the user; `ops(P, a, p)` returns partial op descriptions
 * (makeOp input) for panel P with the anchor a = { x, y, face } (the click / typed position).
 */
const prm = (k, label, def) => ({ k, label, def });
export const RECIPES = [
  { id: 'S32-PAIR', family: 'SYSTEM32', label: 'System 32 pair (front + rear row)', params: [prm('edge', 'Row distance from the edges', 37), prm('start', 'Start', 64), prm('end', 'End', 64), prm('pitch', 'Pitch', 32), prm('dia', 'Ø', 5), prm('depth', 'Depth', 12)],
    ops: (P, a, p) => { const n = Math.floor((P.L - p.start - p.end) / p.pitch) + 1; if (n < 1) return []; return [p.edge, P.W - p.edge].map((y, i) => ({ type: 'SYSTEM32', face: a.face, x: p.start, y, count: n, pitch: p.pitch, axis: 'X', dia: p.dia, depth: Math.min(p.depth, P.T - 1), rail: i ? 'REAR' : 'FRONT' })); } },
  { id: 'HANDLE-PAIR', family: 'HARDWARE', label: 'Handle holes (pair, centre at the anchor)', params: [prm('cc', 'Hole spacing', 128), prm('dia', 'Ø', 5), prm('vertical', 'Vertical handle (1 = yes)', 0)],
    ops: (P, a, p) => [{ type: 'HANDLE_DRILL', face: a.face, x: +p.vertical ? a.x : a.x - p.cc / 2, y: +p.vertical ? a.y - p.cc / 2 : a.y, count: 2, pitch: p.cc, axis: +p.vertical ? 'Y' : 'X', dia: p.dia, depth: P.T, through: true }] },
  { id: 'BACK-GROOVE', family: 'GROOVE', label: 'Back-panel groove along the length', params: [prm('ref', 'Reference edge (1 = front, 2 = rear)', 2), prm('rearOffset', 'Groove centre from that edge', BACK_GROOVE.rearOffset + 6), prm('endClearance', 'End clearance', BACK_GROOVE.endClearance), prm('width', 'Width', 4), prm('depth', 'Depth', 8)],
    ops: (P, a, p) => { const base = { axis: 'X', width: p.width }; const g = backGroovePlace(P, base, { refEdge: `LONG_EDGE_${+p.ref === 1 ? 1 : 2}`, rearOffset: p.rearOffset, endClearance: p.endClearance }); return [{ type: 'BACK_GROOVE', face: a.face, ...g, axis: 'X', width: p.width, depth: Math.min(p.depth, P.T - 2), refEdge: `LONG_EDGE_${+p.ref === 1 ? 1 : 2}`, rearOffset: p.rearOffset, endClearance: p.endClearance }]; } },
  { id: 'RUNNER-32', family: 'HARDWARE', label: 'Drawer runner row (37 / 261 / last, on the 32 grid)', params: [prm('height', 'Height of the row (y)', 0), prm('dia', 'Ø', 5), prm('depth', 'Depth', 12)],
    ops: (P, a, p) => { const xs = [37, ...(P.L >= 400 ? [261] : []), 37 + 32 * Math.floor((P.L - 101) / 32)].filter((x, i, l) => x > 5 && x < P.L - 5 && l.indexOf(x) === i); const y = +p.height || a.y; return xs.map((x) => ({ type: 'DRAWER_RUNNER', face: a.face, x, y, dia: p.dia, depth: Math.min(p.depth, P.T - 6) })); } },
  { id: 'LED-SLOT', family: 'GROOVE', label: 'LED slot along the length', params: [prm('width', 'Width', 17), prm('depth', 'Depth', 8), prm('ends', 'End distance', 10)],
    ops: (P, a, p) => [{ type: 'LED_SLOT', face: a.face, x: p.ends, y: a.y, axis: 'X', length: r2(P.L - 2 * p.ends), width: p.width, depth: Math.min(p.depth, P.T - 4) }] },
  { id: 'DADO', family: 'GROOVE', label: 'Housing (dado) across the panel', params: [prm('width', 'Width', 18.5), prm('depth', 'Depth', 8)],
    ops: (P, a, p) => [{ type: 'DADO', face: a.face, x: a.x, y: 0, axis: 'Y', length: P.W, width: p.width, depth: Math.min(p.depth, P.T - 4) }] },
  { id: 'CABLE-OUTLET', family: 'POCKET', label: 'Cable outlet (cut-out, centre at the anchor)', params: [prm('w', 'Length', 80), prm('h', 'Width', 30)],
    ops: (P, a, p) => [{ type: 'CUTOUT', face: a.face, x: r2(a.x - p.w / 2), y: r2(a.y - p.h / 2), w: p.w, h: p.h, depth: P.T, through: true }] },
  { id: 'VENT-SLOTS', family: 'POCKET', label: 'Ventilation slots (row of cut-outs)', params: [prm('n', 'Slots', 5), prm('w', 'Slot length', 100), prm('h', 'Slot width', 10), prm('gap', 'Gap', 20)],
    ops: (P, a, p) => { const n = Math.max(1, Math.min(40, Math.round(p.n))), tot = n * p.h + (n - 1) * p.gap; return Array.from({ length: n }, (_, i) => ({ type: 'CUTOUT', face: a.face, x: r2(a.x - p.w / 2), y: r2(a.y - tot / 2 + i * (p.h + p.gap)), w: p.w, h: p.h, depth: P.T, through: true })); } },
  { id: 'HINGE-CUPS', family: 'HINGE', label: 'Hinge cups on a door edge (22.5 from the edge)', params: [prm('count', 'Hinges', 2), prm('offset', 'Distance from the ends', 100), prm('side', 'Hinge edge (1 = y 0, 2 = y W)', 1), prm('dia', 'Ø', 35), prm('depth', 'Depth', 12.5)],
    ops: (P, a, p) => { const n = Math.max(1, Math.round(p.count)), c = p.dia / 2 + 5, y = +p.side === 2 ? P.W - c : c; return [{ type: 'HINGE_CUP', face: a.face, x: p.offset, y, count: n, pitch: n > 1 ? r2((P.L - 2 * p.offset) / (n - 1)) : 0, axis: 'X', dia: p.dia, depth: Math.min(p.depth, P.T - 0.5) }]; } },
  { id: 'DOWEL-PAIR', family: 'CONNECTOR', label: 'Dowel face holes (pair, 32 apart)', params: [prm('pitch', 'Spacing', 32), prm('dia', 'Ø', 8), prm('depth', 'Depth', 12)],
    ops: (P, a, p) => [{ type: 'DOWEL_FACE', face: a.face, x: r2(a.x - p.pitch / 2), y: a.y, count: 2, pitch: p.pitch, axis: 'X', dia: p.dia, depth: Math.min(p.depth, P.T - 6) }] },
  { id: 'POCKET', family: 'POCKET', label: 'Pocket (centre at the anchor)', params: [prm('w', 'Length', 60), prm('h', 'Width', 40), prm('depth', 'Depth', 6)],
    ops: (P, a, p) => [{ type: 'POCKET', face: a.face, x: r2(a.x - p.w / 2), y: r2(a.y - p.h / 2), w: p.w, h: p.h, depth: Math.min(p.depth, P.T - 2) }] },
].map((r) => ({ ...r, builtIn: true }));

// ------------------------------------------------------------------ user recipes (this browser)
export const userRecipes = () => read().filter((r) => r && r.id && Array.isArray(r.ops));
export const allRecipes = () => [...RECIPES, ...userRecipes()];
export const recipeById = (id) => allRecipes().find((r) => r.id === id) || null;
const KEEP = ['type', 'face', 'x', 'y', 'depth', 'dia', 'width', 'w', 'h', 'length', 'axis', 'count', 'pitch', 'through', 'startDepth', 'strategy', 'points', 'closed', 'tool'];
/** Save ops as a recipe: positions are stored relative to the first op, so the recipe can go anywhere. */
export function saveRecipe(label, ops) {
  if (!ops.length) return { ok: false, error: 'Pick a panel with manual operations first.' };
  const ax = ops[0].x, ay = ops[0].y, id = `USER-${Date.now().toString(36).toUpperCase()}`;
  const rec = { id, label: String(label || 'My recipe').slice(0, 60), family: 'USER', params: [], ops: ops.map((o) => {
    const c = Object.fromEntries(KEEP.filter((k) => o[k] !== undefined).map((k) => [k, JSON.parse(JSON.stringify(o[k]))]));
    c.x = r2(o.x - ax); c.y = r2(o.y - ay);
    if (c.points) c.points = c.points.map(([x, y]) => [r2(x - ax), r2(y - ay)]);
    return c;
  }), created: new Date().toISOString() };
  const all = userRecipes(); all.push(rec);
  return write(all) ? { ok: true, recipe: rec } : { ok: false, error: 'Browser storage is full — the recipe could not be kept.' };
}
export function deleteRecipe(id) { write(userRecipes().filter((r) => r.id !== id)); }

/**
 * Operations of a recipe on panel P at anchor a ({ x, y, face }), with parameter values `vals`.
 * Every op gets the recipe id and one run id (they belong together). Returns [op…] (makeOp output).
 */
export function recipeOps(recipe, P, a, vals = {}) {
  if (!recipe) return [];
  const p = Object.fromEntries((recipe.params || []).map((q) => [q.k, vals[q.k] !== undefined && vals[q.k] !== '' && Number.isFinite(+vals[q.k]) ? +vals[q.k] : q.def]));
  const face = a.face || 'TOP';
  const list = recipe.builtIn ? recipe.ops(P, { x: +a.x || 0, y: +a.y || 0, face }, p)
    : recipe.ops.map((o) => ({ ...o, face: o.face || face, x: r2(o.x + (+a.x || 0)), y: r2(o.y + (+a.y || 0)), ...(o.points ? { points: o.points.map(([x, y]) => [r2(x + (+a.x || 0)), r2(y + (+a.y || 0))]) } : {}) }));
  const run = `RC-${Date.now().toString(36).toUpperCase()}`;
  return list.filter((o) => OP_TYPES[o.type]).map((o) => makeOp(P.code, { ...o, recipeMacro: recipe.id, macroRun: run, note: recipe.label }));
}
