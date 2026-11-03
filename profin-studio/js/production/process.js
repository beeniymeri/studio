// PROFIN CNC process planning: CAM catalogue (reference data), tool strategies, cutting data per
// material class, per-machine process profile (process groups on/off, order, tool override, feeds,
// compensation, allowance, Z offset, step-down) and the machine coordinate transform.
// Profiles are machine settings → kept per browser and machine id, not in the project.
// All cutting data are STARTING values — the tool maker's data and a test cut on your machine decide.

import { PROCESS_GROUPS, toolById, groupOrder, isEdgeFace, machineById } from './machining.js';
import { board, materialName } from '../core/materials.js';

// ------------------------------------------------------------------ CAM catalogue (reference only)
const cam = (id, name, vendor, category, imports, native, machines, status = 'POSTPROCESSOR_REQUIRED') => ({ id, name, vendor, category, bridge: 'DXF', imports, native, machines, status });
export const CAM_PROGRAMS = [
  cam('woodwop', 'woodWOP', 'HOMAG', 'Machine CAM', ['DXF'], ['MPR', 'MPRX'], ['HOMAG', 'WEEKE']),
  cam('bsolid', 'bSolid', 'Biesse', 'Machine CAM', ['DXF'], ['CIX', 'BPP'], ['Biesse']),
  cam('maestro', 'Maestro', 'SCM', 'Machine CAM', ['DXF'], ['PGM', 'PGMX'], ['SCM', 'Morbidelli']),
  cam('campus', 'CAMPUS / aCADemy', 'HOLZ-HER', 'Machine CAM', ['DXF'], ['HOP'], ['HOLZ-HER']),
  cam('nchops', 'NC-HOPS', 'DDX / HOLZ-HER', 'Machine CAM', ['DXF'], ['HOP'], ['HOLZ-HER', 'IMA']),
  cam('alphacam', 'ALPHACAM', 'Hexagon', 'Independent CAM', ['DXF', 'CSV'], ['post-processor'], ['any']),
  cam('cabinet_vision', 'Cabinet Vision', 'Hexagon', 'Cabinet CAD/CAM', ['DXF'], ['post-processor'], ['any']),
  cam('imos', 'imos iX CAM', 'imos', 'Cabinet CAD/CAM', ['DXF'], ['post-processor'], ['any']),
  cam('swood', 'SWOOD CAM', 'EFICAD', 'Cabinet CAD/CAM', ['DXF'], ['post-processor'], ['any']),
  cam('topsolid', "TopSolid'Wood CAM", 'TopSolid', 'Cabinet CAD/CAM', ['DXF'], ['post-processor'], ['any']),
  cam('vectric_aspire', 'Aspire', 'Vectric', 'Router CAM', ['DXF'], ['G-code posts'], ['routers'], 'DXF_BRIDGE'),
  cam('vectric_vcarve', 'VCarve Pro', 'Vectric', 'Router CAM', ['DXF'], ['G-code posts'], ['routers'], 'DXF_BRIDGE'),
  cam('vectric_cut2d', 'Cut2D', 'Vectric', 'Router CAM', ['DXF'], ['G-code posts'], ['routers'], 'DXF_BRIDGE'),
  cam('fusion', 'Fusion CAM', 'Autodesk', 'Independent CAM', ['DXF'], ['post-processor'], ['any']),
  cam('enroute', 'EnRoute', 'MultiCam', 'Router CAM', ['DXF'], ['post-processor'], ['routers'], 'DXF_BRIDGE'),
  cam('truncad', 'TrunCAD (reference files)', 'TrunCAD', 'Cabinet CAD/CAM', ['DXF'], ['as exported by its posts'], ['any'], 'SAMPLE_REQUIRED'),
];

// ------------------------------------------------------------------ tool strategies
export const STRATEGIES = {
  DRILL_STRAIGHT: 'Straight drilling (one plunge per hole)', DRILL_PECK: 'Peck drilling (deep holes)', DRILL_GANG: 'Gang drilling on the boring head',
  ON_LINE: 'Centre-line routing (grooves)', SLOT_PASSES: 'Slot with side passes (wider than the tool)', POCKET_OFFSET: 'Pocket, offset rings from the outside in',
  POCKET_BOUNDARY: 'Pocket inside a closed boundary', POCKET_RING: 'Ring pocket around a raised field', PROFILE_OUTSIDE: 'Profile outside the line (outer contour)',
  PROFILE_INSIDE: 'Profile inside the line (cut-outs)', OUTER_PROFILE_NOTCH: 'Outer contour with corner notches', END_MILL: 'End-mill profile on the line',
  BALL_NOSE: 'Ball-nose profile (bevels, flutes)', V_CARVE: 'V-carving / engraving', SAW_GROOVE: 'Saw-blade groove', RECESSED_PULL: 'Pocket for a recessed pull',
  J_PULL_GRIP: 'Grip rebate on the inner face',
};
export function strategyOf(op) {
  if (op.strategy) return op.strategy;
  if (op.kind === 'DRILL') return op.count > 1 && !isEdgeFace(op.face) ? 'DRILL_GANG' : op.depth > 30 ? 'DRILL_PECK' : 'DRILL_STRAIGHT';
  if (op.type === 'SAW_GROOVE') return 'SAW_GROOVE';
  if (op.kind === 'LINE') return (toolById(op.tool)?.dia || 0) < (op.width || 0) - 0.01 ? 'SLOT_PASSES' : 'ON_LINE';
  if (op.kind === 'RECT') return op.type === 'CUTOUT' ? 'PROFILE_INSIDE' : 'POCKET_OFFSET';
  if (op.kind === 'CONTOUR') return op.type === 'CONTOUR' ? 'PROFILE_OUTSIDE' : 'PROFILE_INSIDE';
  return 'END_MILL';
}

// ------------------------------------------------------------------ cutting data per material class
// fz = chip load per tooth (mm) for Ø ≤ 4 / ≤ 8 / > 8; vcDrill = drill feed per rev (mm); maxStep = max step-down as × Ø.
export const MATERIAL_CLASSES = {
  CHIPBOARD: { label: 'Chipboard / melamine', fz: [0.12, 0.25, 0.35], drillFr: 0.6, maxStep: 1.5 },
  MDF: { label: 'MDF / HDF / lacquered', fz: [0.1, 0.22, 0.3], drillFr: 0.6, maxStep: 1.5 },
  PLYWOOD: { label: 'Plywood / veneered board', fz: [0.1, 0.2, 0.28], drillFr: 0.5, maxStep: 1.2 },
  SOLID_WOOD: { label: 'Solid wood', fz: [0.08, 0.18, 0.25], drillFr: 0.4, maxStep: 1 },
  HPL: { label: 'HPL / compact laminate', fz: [0.04, 0.08, 0.12], drillFr: 0.2, maxStep: 0.5 },
  ACRYLIC: { label: 'Acrylic / plastics', fz: [0.05, 0.1, 0.15], drillFr: 0.2, maxStep: 0.6 },
  ALUMINIUM: { label: 'Aluminium (single-flute)', fz: [0.02, 0.04, 0.06], drillFr: 0.08, maxStep: 0.3 },
  STONE: { label: 'Stone / quartz (water-jet / stone CNC only)', fz: [0, 0, 0], drillFr: 0, maxStep: 0 },
};
export function materialClass(mat) {
  const b = board(mat), n = `${materialName(mat)} ${b?.group || ''} ${mat || ''}`.toLowerCase();
  if (/quartz|granite|marble|dekton|stone|terrazzo|concrete/.test(n)) return 'STONE';
  if (/compact|hpl/.test(n)) return 'HPL';
  if (/solid/.test(n)) return 'SOLID_WOOD';
  if (/veneer|plywood|kompens/.test(n)) return 'PLYWOOD';
  if (/mdf|hdf|lacquer|gloss|matt|back/.test(n) || b?.group === 'Backs') return 'MDF';
  if (/acryl|plexi/.test(n)) return 'ACRYLIC';
  if (/alu/.test(n)) return 'ALUMINIUM';
  return 'CHIPBOARD';
}
const FLUTES = { END_MILL: 2, COMPRESSION: 3, ROUGHER: 3, BALL_NOSE: 2, V_BIT: 2, SLOT_CUTTER: 2, SAW: 24 };
/** Starting cutting data for a tool in a material class: { rpm, feed, plunge, step, fz, flutes }. */
export function feedsFor(toolId, cls = 'CHIPBOARD', maxRpm = 24000) {
  const t = toolById(toolId) || { kind: 'END_MILL', dia: 6 };
  const M = MATERIAL_CLASSES[cls] || MATERIAL_CLASSES.CHIPBOARD;
  if (!M.maxStep) return { rpm: 0, feed: 0, plunge: 0, step: 0, unsupported: true };
  if (['DRILL', 'HINGE_BIT', 'COUNTERSINK', 'COUNTERBORE'].includes(t.kind)) {
    const rpm = t.dia >= 30 ? 3000 : t.dia >= 12 ? 4000 : 4500;
    return { rpm, feed: Math.round(rpm * M.drillFr), plunge: Math.round(rpm * M.drillFr), step: 0, fz: M.drillFr, flutes: 2 };
  }
  const d = t.dia || 6, z = FLUTES[t.kind] || 2, fz = M.fz[d <= 4 ? 0 : d <= 8 ? 1 : 2] * (t.kind === 'V_BIT' ? 0.5 : 1);
  const rpm = Math.min(maxRpm, t.kind === 'SAW' ? 6000 : d <= 4 ? 24000 : d <= 8 ? 18000 : 16000);
  const feed = Math.round(Math.min(rpm * z * fz, t.kind === 'SAW' ? 12000 : 25000));
  return { rpm, feed, plunge: Math.round(feed / 3), step: +(Math.max(1, d * M.maxStep)).toFixed(1), fz, flutes: z };
}

// ------------------------------------------------------------------ process profile per machine
export const COMP = ['AUTO', 'CENTER', 'LEFT', 'RIGHT', 'MACHINE_DEFAULT'];
export const LEADS = ['MACHINE_DEFAULT', 'VERTICAL', 'TANGENTIAL', 'RAMP'];
export const FEED_MODES = ['TOOL_RECIPE', 'CAM_CATALOGUE', 'MANUAL'];
const groupDefaults = (g) => ({ enabled: true, order: g.order, toolMode: 'AUTO', tool: '', comp: 'AUTO', entry: 'MACHINE_DEFAULT', exit: 'MACHINE_DEFAULT', feedMode: 'TOOL_RECIPE', feed: 0, plunge: 0, rpm: 0, allowance: 0, zOffset: 0, direction: 'AUTO', stepPercent: 100, notes: '' });
export function defaultProcess(machineId) {
  return {
    schema: 'PROFIN-CNC-PROCESS/1', machine: machineId, status: 'DRAFT_UNVERIFIED', materialClass: 'AUTO',
    coordinate: { origin: 'LOWER_LEFT', rotation: 0, mirrorX: false, mirrorY: false, system: 'X+Y+', applyToExports: false },
    optimizer: { groupByTool: true, minimizeToolChanges: true },
    groups: Object.fromEntries(PROCESS_GROUPS.map((g) => [g.id, groupDefaults(g)])),
  };
}
const KEY = 'profin-cnc-process';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
/** Saved profile for a machine merged over the defaults (new groups / fields appear automatically). */
export function loadProcess(machineId) {
  const d = defaultProcess(machineId), s = read()[machineId];
  if (!s) return d;
  return { ...d, ...s, coordinate: { ...d.coordinate, ...s.coordinate }, optimizer: { ...d.optimizer, ...s.optimizer }, groups: Object.fromEntries(Object.entries(d.groups).map(([k, g]) => [k, { ...g, ...(s.groups?.[k] || {}) }])) };
}
export function saveProcess(profile) {
  const all = read();
  all[profile.machine] = { ...profile, status: 'USER_CONFIGURED_UNVERIFIED', updated: new Date().toISOString() };
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage unavailable */ }
  return all[profile.machine];
}

/** Cutting data the program uses for an op: group MANUAL values > CAM catalogue > tool recipe. */
export function opFeeds(op, P, profile) {
  const g = profile?.groups?.[op.group] || {};
  const t = toolById(op.tool) || { rpm: 12000, feed: 3000, plunge: 1500 };
  const cls = !profile || profile.materialClass === 'AUTO' ? materialClass(P?.mat) : profile.materialClass;
  let f = { rpm: t.rpm, feed: t.feed, plunge: t.plunge, step: Math.max(3, t.dia || 3), source: 'TOOL_RECIPE' };
  if (g.feedMode === 'CAM_CATALOGUE') { const c = feedsFor(op.tool, cls); if (!c.unsupported) f = { ...c, source: `CAM ${cls}` }; }
  if (g.feedMode === 'MANUAL') f = { rpm: g.rpm || f.rpm, feed: g.feed || f.feed, plunge: g.plunge || f.plunge, step: f.step, source: 'MANUAL' };
  if (g.stepPercent && g.stepPercent !== 100) f.step = Math.max(0.5, (f.step * g.stepPercent) / 100);
  return { ...f, cls };
}

/**
 * Ops as the machine will run them: disabled process groups left out (the design keeps them), sorted by
 * group order (then tool), group tool override, allowance (extra depth) and Z offset applied to copies.
 */
export function effectiveOps(P, profile, { faces } = {}) {
  const G = profile?.groups || {};
  return P.ops.map((op, i) => ({ op, i })).filter(({ op }) => !op.disabled && G[op.group]?.enabled !== false && (!faces || faces.includes(op.face)))
    .sort((a, b) => (G[a.op.group]?.order ?? groupOrder(a.op.group)) - (G[b.op.group]?.order ?? groupOrder(b.op.group)) || (profile?.optimizer?.groupByTool !== false ? String(a.op.tool).localeCompare(String(b.op.tool)) : 0) || a.i - b.i)
    .map(({ op }) => {
      const g = G[op.group] || {};
      const o = { ...op, proc: g };
      if (g.toolMode === 'MANUAL' && g.tool && toolById(g.tool)) o.tool = g.tool;
      if (g.allowance) o.depth = Math.round((o.depth + +g.allowance) * 100) / 100;
      return o;
    });
}
export const excludedOps = (P, profile) => P.ops.filter((op) => op.disabled || profile?.groups?.[op.group]?.enabled === false);

// ------------------------------------------------------------------ machine coordinates
/** Panel-local (x, y) → machine (x, y): origin corner, mirrors, rotation, axis signs. */
export function machineXY(x, y, P, c = {}) {
  const L = P.L, W = P.W;
  if (c.origin === 'LOWER_RIGHT' || c.origin === 'UPPER_RIGHT') x = L - x;
  if (c.origin === 'UPPER_LEFT' || c.origin === 'UPPER_RIGHT') y = W - y;
  if (c.mirrorX) x = L - x;
  if (c.mirrorY) y = W - y;
  const r = ((+c.rotation || 0) % 360 + 360) % 360;
  if (r === 90) [x, y] = [W - y, x];
  else if (r === 180) [x, y] = [L - x, W - y];
  else if (r === 270) [x, y] = [y, L - x];
  const s = c.system || 'X+Y+';
  if (s.includes('X-')) x = -x;
  if (s.includes('Y-')) y = -y;
  return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
}
/** Machine-frame panel size after rotation. */
export const machineSize = (P, c = {}) => ([90, 270].includes(((+c.rotation || 0) % 360 + 360) % 360) ? [P.W, P.L] : [P.L, P.W]);
export const isIdentity = (c = {}) => (!c.origin || c.origin === 'LOWER_LEFT') && !c.mirrorX && !c.mirrorY && !(+c.rotation) && (!c.system || c.system === 'X+Y+');

// ------------------------------------------------------------------ process queue
export const QUEUE_HEADER = ['SEQUENCE', 'ENABLED', 'GROUP', 'GROUP_ORDER', 'POSITION', 'CABINET', 'PART_ID', 'BARCODE', 'PART_CODE', 'OPERATION_ID', 'TYPE', 'FACE', 'SOURCE_X', 'SOURCE_Y', 'MACHINE_X', 'MACHINE_Y', 'DEPTH', 'MACHINE_UNIT', 'TOOL_ID', 'TOOL_MODE', 'STRATEGY', 'RADIUS_COMP', 'ENTRY', 'EXIT', 'DIRECTION', 'FEED_MODE', 'FEED', 'PLUNGE', 'RPM'];
export function processQueue(job, profile = loadProcess(job.machine.id), machineUnit) {
  const rows = [];
  let seq = 0;
  for (const u of job.units) for (const P of u.panels) {
    if (P.role === 'Glass' || P.role === 'Worktop') continue;
    const id = u.ids[P.code] || {};
    const eff = effectiveOps(P, profile), off = excludedOps(P, profile);
    for (const [op, on] of [...eff.map((o) => [o, true]), ...off.map((o) => [o, false])]) {
      const g = profile.groups[op.group] || {}, f = opFeeds(op, P, profile);
      const [mx, my] = isEdgeFace(op.face) ? [op.x, op.y] : machineXY(op.x, op.y, P, profile.coordinate);
      rows.push([on ? ++seq : '', on ? 'YES' : 'NO', op.group, g.order ?? groupOrder(op.group), u.pos, u.name, id.partId, id.barcode, P.code, op.id, op.type, op.face, op.x, op.y, mx, my, op.depth, machineUnit ? machineUnit(op, job.machine) : '', op.tool, g.toolMode || 'AUTO', strategyOf(op), g.comp || 'AUTO', g.entry || '', g.exit || '', g.direction || 'AUTO', g.feedMode || 'TOOL_RECIPE', f.feed, f.plunge, f.rpm]);
    }
  }
  return rows;
}
export { machineById };
