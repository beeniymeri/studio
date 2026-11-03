// PROFIN CNC machining engine.
//
// From a built unit (buildDef → { prims, movers, parts }) plus its spec, generate per-panel machining
// operations in PANEL-LOCAL coordinates:
//   X along the panel length L, Y along the width W, T = thickness; origin = lower-left corner of the
//   TOP face. TOP is the large face at the positive end of the thickness axis, BOTTOM the other one
//   (BOTTOM ops are given in the same X/Y frame, i.e. seen through the panel from the TOP side).
//   Edge faces: LEFT (X = 0), RIGHT (X = L), FRONT (Y = 0), BACK (Y = W). Edge op coordinates are
//   x = position along that edge, y = position in the thickness (T/2 for centred bores).
//
// Everything is derived from the real geometry (contacts between boards, door pivots, handle and
// drawer primitives) — nothing is guessed from names. Pure module: no DOM, no catalog import.

import * as HW from '../data/hardware.js';
import * as FR from '../data/fronts.js';
import { cncLayout } from '../core/contours.js';
import { sha1, barcodeBase, barcodeCopy, partId } from './barcode.js';
import { applyEdits } from './edits.js';
import { isPiece, pieceModel, pieceData, machinePiece, shapeLoosePanel, houseSettings, directBoards } from './joints.js';

// ------------------------------------------------------------------ tool library
// Feeds/speeds are STARTER values for previews only — set the real tool recipe on your machine.
const DRL = { rpm: 4500, feed: 3000, plunge: 2000 }, MILL = { rpm: 18000, feed: 6000, plunge: 2000 };
const tool = (id, name, kind, dia, orient = 'V', rec = DRL) => ({ id, name, kind, dia, orient, ...rec });
export const TOOLS = [
  ...[3, 4, 5, 6, 8, 10, 12, 15, 20, 26, 35].map((d) => tool(`DRILL_${d}`, `Drill Ø${d}`, 'DRILL', d)),
  tool('H_DRILL_5', 'Horizontal drill Ø5', 'DRILL', 5, 'H'),
  tool('H_DRILL_8', 'Horizontal drill Ø8', 'DRILL', 8, 'H'),
  tool('HINGE_35', 'Hinge boring bit Ø35', 'HINGE_BIT', 35, 'V', { rpm: 3000, feed: 2000, plunge: 1500 }),
  tool('COUNTERSINK_90', 'Countersink 90°', 'COUNTERSINK', 12),
  tool('COUNTERBORE_15', 'Counterbore Ø15', 'COUNTERBORE', 15),
  ...[3, 4, 5, 6, 8, 10, 12].map((d) => tool(`ENDMILL_${d}`, `End mill Ø${d}`, 'END_MILL', d, 'V', MILL)),
  ...[6, 8, 10, 12].map((d) => tool(`COMPRESSION_${d}`, `Compression cutter Ø${d}`, 'COMPRESSION', d, 'V', { rpm: 18000, feed: 8000, plunge: 2500 })),
  ...[6, 8, 12].map((d) => tool(`ROUGHER_${d}`, `Roughing cutter Ø${d}`, 'ROUGHER', d, 'V', MILL)),
  tool('BALL_6', 'Ball-nose Ø6', 'BALL_NOSE', 6, 'V', MILL), tool('BALL_8', 'Ball-nose Ø8', 'BALL_NOSE', 8, 'V', MILL),
  tool('VBIT_60', 'V-bit 60°', 'V_BIT', 0, 'V', { rpm: 16000, feed: 3000, plunge: 1500 }), tool('VBIT_90', 'V-bit 90°', 'V_BIT', 0, 'V', { rpm: 16000, feed: 3000, plunge: 1500 }),
  ...[3, 4, 6, 8].map((d) => tool(`SLOT_${d}`, `Slot cutter ${d} mm`, 'SLOT_CUTTER', d, 'V', MILL)),
  tool('SAW_120', 'Groove saw Ø120', 'SAW', 3.2, 'V', { rpm: 6000, feed: 10000, plunge: 2000 }), tool('SAW_150', 'Groove saw Ø150', 'SAW', 3.2, 'V', { rpm: 5000, feed: 10000, plunge: 2000 }),
  tool('AGGREGATE', 'Aggregate (angle head)', 'AGGREGATE', 0, 'H'), tool('CUSTOM', 'Custom tool / machine id', 'CUSTOM', 0),
].map((t, i) => ({ ...t, no: i + 1 }));
export const toolById = (id) => TOOLS.find((t) => t.id === id);

// ------------------------------------------------------------------ operation catalog (data)
// [type, kind, default tool, Ø or width (or [w,h]), depth, feature family, label]
const OPS = [
  ['DRILL', 'DRILL', 'DRILL_5', 5, 12, 'DRILLING', 'Single hole'],
  ['DRILL_PATTERN', 'DRILL', 'DRILL_5', 5, 12, 'DRILLING', 'Hole pattern'],
  ['SHELF_LINE', 'DRILL', 'DRILL_5', 5, 12, 'SYSTEM32', 'Shelf-pin row'],
  ['SYSTEM32', 'DRILL', 'DRILL_5', 5, 12, 'SYSTEM32', 'System 32 row'],
  ['HORIZONTAL_DRILL', 'DRILL', 'H_DRILL_5', 5, 30, 'DRILLING', 'Edge bore'],
  ['THROUGH_DRILL', 'DRILL', 'DRILL_5', 5, 18, 'DRILLING', 'Through hole'],
  ['COUNTERSINK', 'DRILL', 'COUNTERSINK_90', 12, 3, 'DRILLING', 'Countersink'],
  ['COUNTERBORE', 'DRILL', 'COUNTERBORE_15', 15, 6, 'DRILLING', 'Counterbore'],
  ['MINIFIX_CAM', 'DRILL', 'DRILL_15', 15, 12.5, 'CONNECTOR', 'Cam housing'],
  ['MINIFIX_EDGE', 'DRILL', 'H_DRILL_8', 8, 34, 'CONNECTOR', 'Cam bolt edge bore'],
  ['MINIFIX_PILOT', 'DRILL', 'DRILL_5', 5, 11.5, 'CONNECTOR', 'Cam bolt pilot'],
  ['DOWEL', 'DRILL', 'H_DRILL_8', 8, 30, 'CONNECTOR', 'Dowel edge bore'],
  ['DOWEL_FACE', 'DRILL', 'DRILL_8', 8, 12, 'CONNECTOR', 'Dowel face hole'],
  ['CONFIRMAT', 'DRILL', 'DRILL_5', 5, 40, 'CONNECTOR', 'Confirmat bore'],
  ['RAFIX', 'DRILL', 'DRILL_20', 20, 13, 'CONNECTOR', 'Rafix-type connector'],
  ['CABINEO', 'RECT', 'ENDMILL_6', [12, 35], 12, 'CONNECTOR', 'Cabineo-type pocket'],
  ['CLAMEX', 'LINE', 'SLOT_4', 4, 14, 'CONNECTOR', 'Clamex-type slot'],
  ['HINGE_CUP', 'DRILL', 'HINGE_35', 35, 12.5, 'HINGE', 'Hinge cup'],
  ['HINGE_PLATE', 'DRILL', 'DRILL_5', 5, 12, 'HINGE', 'Hinge plate holes'],
  ['DRAWER_RUNNER', 'DRILL', 'DRILL_5', 5, 12, 'HARDWARE', 'Drawer runner holes'],
  ['LIFT_MOUNT', 'DRILL', 'DRILL_5', 5, 12, 'HARDWARE', 'Lift fitting holes'],
  ['HANDLE_DRILL', 'DRILL', 'DRILL_5', 5, 18, 'HARDWARE', 'Handle holes'],
  ['GROOVE', 'LINE', 'ENDMILL_4', 4, 8, 'GROOVE', 'Groove'],
  ['BACK_GROOVE', 'LINE', 'ENDMILL_4', 4, 8, 'GROOVE', 'Back-panel groove'],
  ['LED_SLOT', 'LINE', 'ENDMILL_6', 17, 8, 'GROOVE', 'LED slot'],
  ['GOLA_NOTCH', 'RECT', 'COMPRESSION_6', [25, 45], 18, 'CONTOUR', 'Handleless-channel notch'],
  ['GOLA_SIDE_RECESS', 'LINE', 'ENDMILL_8', 18, 18, 'CONTOUR', 'Handleless side recess'],
  ['GOLA_END_RELIEF', 'RECT', 'ENDMILL_6', [25, 18], 18, 'CONTOUR', 'Handleless end relief'],
  ['DADO', 'LINE', 'ENDMILL_8', 18, 8, 'GROOVE', 'Housing (dado)'],
  ['RABBET', 'LINE', 'ENDMILL_8', 10, 8, 'GROOVE', 'Rebate'],
  ['SLOT', 'LINE', 'SLOT_4', 4, 8, 'GROOVE', 'Slot'],
  ['SAW_GROOVE', 'LINE', 'SAW_120', 3.2, 8, 'GROOVE', 'Saw groove'],
  ['POCKET', 'RECT', 'ENDMILL_6', [60, 40], 6, 'POCKET', 'Pocket'],
  ['CUTOUT', 'RECT', 'COMPRESSION_6', [100, 60], 18, 'POCKET', 'Cut-out'],
  ['MORTISE', 'RECT', 'ENDMILL_8', [40, 12], 25, 'POCKET', 'Mortise'],
  ['CONTOUR', 'CONTOUR', 'COMPRESSION_6', 6, 18, 'CONTOUR', 'Outer contour'],
  ['INNER_CONTOUR', 'CONTOUR', 'ENDMILL_6', 6, 18, 'CONTOUR', 'Inner contour'],
  ['ARC_ROUTE', 'ARC', 'ENDMILL_6', 6, 8, 'MACHINING', 'Arc route'],
  ['ENGRAVE', 'LINE', 'VBIT_90', 1, 1, 'FRONT', 'Engraving'],
  ['V_GROOVE', 'LINE', 'VBIT_90', 6, 3, 'FRONT', 'V-groove'],
  ['CHAMFER', 'CONTOUR', 'CUSTOM', 3, 3, 'EDGE', 'Chamfer'],
  ['BEVEL', 'CONTOUR', 'CUSTOM', 6, 3, 'EDGE', 'Bevel'],
  ['FRONT_TOOLPATH', 'PATH', 'ENDMILL_3', 3, 1.5, 'FRONT', 'Front decor toolpath'],
  ['FRONT_POCKET', 'PATH', 'ENDMILL_6', 6, 5, 'FRONT', 'Front panel pocket'],
  // free-design pieces (joints.js): biscuit slots (edge slot = LINE on an edge face), shaped cut-outs, edge profiles
  ['BISCUIT', 'LINE', 'SLOT_4', 4, 12, 'CONNECTOR', 'Biscuit slot'],
  ['SHAPE_CUTOUT', 'PATH', 'COMPRESSION_6', 6, 18, 'CONTOUR', 'Shaped cut-out'],
  ['EDGE_PROFILE', 'PATH', 'CUSTOM', 6, 3, 'EDGE', 'Edge profile'],
];
export const OP_TYPES = Object.fromEntries(OPS.map(([type, kind, tl, d, depth, family, label]) => [type, { type, kind, tool: tl, size: d, depth, family, label }]));

/** Process groups — ordering used by the queue and G-code (outer contour last so the part stays held). */
export const PROCESS_GROUPS = [
  ['FACE_DRILLING_TOP', 'Face drilling — top'], ['FACE_DRILLING_BOTTOM', 'Face drilling — bottom'], ['SIDE_DRILLING', 'Edge drilling'],
  ['SLOT_MILLING_TOP', 'Grooves — top'], ['SLOT_MILLING_BOTTOM', 'Grooves — bottom'], ['POCKET_MILLING_TOP', 'Pockets — top'],
  ['POCKET_MILLING_BOTTOM', 'Pockets — bottom'], ['FRONT_DECOR', 'Front decor'], ['INTERNAL_CUTTING', 'Inner cutting'],
  ['EXTERNAL_CUTTING', 'Outer contour'], ['OTHER', 'Other'],
].map(([id, label], i) => ({ id, label, order: (i + 1) * 10 }));
const EDGE_FACES = ['LEFT', 'RIGHT', 'FRONT', 'BACK'];
export const isEdgeFace = (f) => EDGE_FACES.includes(f);

export function processGroup(op) {
  const t = OP_TYPES[op.type] || {}, k = op.kind, top = op.face !== 'BOTTOM';
  if (op.type === 'GOLA_NOTCH' || op.type === 'CONTOUR') return 'EXTERNAL_CUTTING';
  if (t.family === 'FRONT' || t.family === 'EDGE') return 'FRONT_DECOR';
  if (k === 'DRILL') return isEdgeFace(op.face) ? 'SIDE_DRILLING' : top ? 'FACE_DRILLING_TOP' : 'FACE_DRILLING_BOTTOM';
  if (k === 'LINE' && isEdgeFace(op.face)) return 'SIDE_DRILLING';
  if (k === 'LINE') return top ? 'SLOT_MILLING_TOP' : 'SLOT_MILLING_BOTTOM';
  if (k === 'RECT' && op.type !== 'CUTOUT') return top ? 'POCKET_MILLING_TOP' : 'POCKET_MILLING_BOTTOM';
  if (['INNER_CONTOUR', 'CUTOUT', 'ARC_ROUTE'].includes(op.type) || k === 'PATH') return 'INTERNAL_CUTTING';
  return 'OTHER';
}
export const groupOrder = (id) => PROCESS_GROUPS.find((g) => g.id === id)?.order ?? 999;

/** AUTO tool: hinge bit for cups, nearest drill (horizontal drills on edges), largest cutter that fits a channel. */
export function autoTool(op) {
  if (op.type === 'HINGE_CUP' && Math.abs((op.dia || 35) - 35) < 0.3) return 'HINGE_35';
  if (op.type === 'GOLA_NOTCH' || op.type === 'CONTOUR' || op.type === 'CUTOUT') return 'COMPRESSION_6';
  if (op.kind === 'DRILL') {
    const pool = TOOLS.filter((t) => t.kind === 'DRILL' && (isEdgeFace(op.face) ? t.orient === 'H' : t.orient === 'V'));
    const best = pool.reduce((b, t) => (Math.abs(t.dia - op.dia) < Math.abs(b.dia - op.dia) ? t : b), pool[0]);
    return best && Math.abs(best.dia - op.dia) < 0.3 ? best.id : isEdgeFace(op.face) ? 'AGGREGATE' : 'CUSTOM';
  }
  const w = op.width || 6;
  const fit = TOOLS.filter((t) => ['END_MILL', 'COMPRESSION', 'ROUGHER', 'SLOT_CUTTER'].includes(t.kind) && t.dia <= w + 1e-6).sort((a, b) => b.dia - a.dia || (a.kind === 'END_MILL' ? -1 : 1));
  return fit[0]?.id || 'ENDMILL_3';
}

// ------------------------------------------------------------------ machines (representative, data-driven)
const FACES6 = ['TOP', 'BOTTOM', 'LEFT', 'RIGHT', 'FRONT', 'BACK'], FACES2 = ['TOP', 'BOTTOM'];
const slot = (id, bank, offset, tl, dia, role) => ({ id, bank, orient: bank.startsWith('H') ? 'H' : 'V', offset, tool: tl, dia, role });
const VBANK = (axis) => [-64, -32, 0, 32, 64].map((o, i) => slot(`V${axis}${i + 1}`, `V_${axis}`, o, 'DRILL_5', 5, 'SYSTEM32'));
const ATC5 = [['T01', 'HINGE_35'], ['T02', 'ENDMILL_4'], ['T03', 'ENDMILL_6'], ['T04', 'ENDMILL_8'], ['T05', 'COMPRESSION_6']];
const ATC_ROUTER = [...ATC5, ['T06', 'DRILL_5'], ['T07', 'DRILL_8'], ['T08', 'DRILL_15'], ['T09', 'ENDMILL_3']];
const HEAD_BIESSE = { fixed: [...VBANK('X'), ...VBANK('Y'), slot('VC15', 'V_SINGLE', 0, 'DRILL_15', 15, 'MINIFIX_CAM'), slot('HX8', 'H_X', 0, 'H_DRILL_8', 8, 'MINIFIX_EDGE'), slot('HY8', 'H_Y', 0, 'H_DRILL_8', 8, 'MINIFIX_EDGE')], atc: ATC5 };
const HEAD_P2P = { fixed: [...VBANK('X'), ...VBANK('Y')], atc: ATC5 };
const HEAD_ROUTER = { fixed: [], atc: ATC_ROUTER };
const M = (id, maker, family, controller, type, verification, faces, formats, native, head, gcode = null, note = '') => ({ id, maker, family, controller, type, verification, faces, formats, native, head, gcode, note });
const CORE = ['DXF', 'CSV', 'JSON'];
export const MACHINES = [
  M('generic_router', 'Generic', '3-axis CNC router / nesting', 'ISO G-code', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], [], HEAD_ROUTER, { ext: 'nc', toolChange: 'M6' }),
  M('biesse_rover', 'Biesse', 'Rover / Skipper / Brema (point-to-point)', 'bSolid', 'P2P', 'bridge', FACES6, [...CORE, 'BIESSE_XML'], ['CIX', 'BPP'], HEAD_BIESSE, null, 'Import the DXF/CSV in bSolid; native CIX/BPP need a machine-tested post-processor.'),
  M('biesse_nesting', 'Biesse', 'Rover nesting / Klever', 'bSolid', 'ROUTER', 'bridge', FACES2, [...CORE, 'BIESSE_XML'], ['CIX'], HEAD_ROUTER),
  M('homag_weeke', 'HOMAG', 'WEEKE / BHX / Centateq (point-to-point)', 'woodWOP', 'P2P', 'bridge', FACES6, [...CORE, 'PTX'], ['MPR', 'MPRX'], HEAD_P2P, null, 'woodWOP imports DXF; MPR output is not generated.'),
  M('homag_cutrite', 'HOMAG', 'HOLZMA panel saws', 'Cut Rite', 'SAW', 'bridge', [], ['PTX', 'CSV'], [], { fixed: [], atc: [] }, null, 'Cut list only (no machining).'),
  M('scm_morbidelli', 'SCM', 'Morbidelli / Accord (point-to-point)', 'Maestro', 'P2P', 'bridge', FACES6, [...CORE, 'SCM_CSV'], ['PGM', 'PGMX'], HEAD_P2P),
  M('holzher', 'HOLZ-HER', 'Dynestic / Evolution / Pro-Master', 'CAMPUS / NC-HOPS', 'P2P', 'bridge', FACES6, [...CORE, 'HOLZHER_CSV'], ['HOP'], HEAD_P2P),
  M('felder', 'Felder / Format-4', 'Creator / Profit', 'F4 / TPA', 'P2P', 'bridge', FACES6, CORE, ['TPA'], HEAD_P2P),
  M('shopbot', 'ShopBot', 'PRS / Desktop routers', 'ShopBot Control', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], ['SBP'], HEAD_ROUTER, { ext: 'nc', toolChange: 'manual' }),
  M('linuxcnc', 'LinuxCNC', 'Retrofit / DIY routers', 'LinuxCNC', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], [], HEAD_ROUTER, { ext: 'ngc', toolChange: 'M6' }),
  M('mach3_4', 'Mach3 / Mach4', 'PC-controlled routers', 'Mach3 / Mach4', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], [], HEAD_ROUTER, { ext: 'tap', toolChange: 'M6' }),
  M('grbl', 'GRBL', 'Hobby routers (no tool changer)', 'GRBL', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], [], HEAD_ROUTER, { ext: 'gcode', toolChange: 'manual' }),
  M('siemens', 'Siemens', 'Sinumerik-controlled routers', 'Sinumerik', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], ['SPF'], HEAD_ROUTER, { ext: 'mpf', toolChange: 'M6' }),
  M('biesse_skipper', 'Biesse', 'Skipper (through-feed drilling)', 'bSolid', 'P2P', 'bridge', FACES6, [...CORE, 'BIESSE_XML'], ['CIX', 'BPP'], HEAD_BIESSE),
  M('biesse_brema', 'Biesse', 'Brema / Eko (vertical CNC)', 'bSolid', 'P2P', 'bridge', FACES6, [...CORE, 'BIESSE_XML'], ['CIX'], HEAD_P2P),
  M('biesse_selco', 'Biesse', 'Selco beam saws', 'OptiPlanning', 'SAW', 'bridge', [], ['BIESSE_XML', 'CSV'], [], { fixed: [], atc: [] }, null, 'Cut list only (no machining).'),
  M('homag_centateq', 'HOMAG', 'CENTATEQ machining centres', 'woodWOP', 'P2P', 'bridge', FACES6, [...CORE, 'PTX'], ['MPR', 'MPRX'], HEAD_P2P),
  M('homag_drillteq', 'HOMAG', 'DRILLTEQ / BHX vertical', 'woodWOP', 'P2P', 'bridge', FACES6, [...CORE, 'PTX'], ['MPR'], HEAD_P2P),
  M('homag_nesting', 'HOMAG', 'Nesting routers (woodWOP)', 'woodWOP', 'ROUTER', 'bridge', FACES2, [...CORE, 'PTX'], ['MPR'], HEAD_ROUTER),
  M('scm_pratix', 'SCM', 'Pratix / Morbidelli X (nesting)', 'Maestro', 'ROUTER', 'bridge', FACES2, [...CORE, 'SCM_CSV'], ['PGMX'], HEAD_ROUTER),
  M('scm_gabbiani', 'SCM', 'Gabbiani / Sigma beam saws', 'Maestro Ottimo', 'SAW', 'bridge', [], ['SCM_CSV', 'CSV'], [], { fixed: [], atc: [] }, null, 'Cut list only (no machining).'),
  M('holzher_dynestic', 'HOLZ-HER', 'Dynestic (nesting)', 'CAMPUS', 'ROUTER', 'bridge', FACES2, [...CORE, 'HOLZHER_CSV'], ['HOP'], HEAD_ROUTER),
  M('holzher_cut85', 'HOLZ-HER', 'Cut 85 / Sector panel saws', 'HHOS', 'SAW', 'bridge', [], ['HOLZHER_CSV', 'CSV'], ['HHA', 'NCR'], { fixed: [], atc: [] }, null, 'HHA / NCR only from a learned sample of your own saw (Learning lab).'),
  M('masterwood', 'Masterwood', 'Project / Winner (point-to-point)', 'Masterwork', 'P2P', 'bridge', FACES6, CORE, [], HEAD_P2P),
  M('alberti', 'Alberti / Vitap', 'Through-feed drilling', 'TPA', 'P2P', 'bridge', FACES6, CORE, ['TPA'], HEAD_P2P),
  M('kdt', 'KDT', 'Nesting & drilling (CN)', 'KDT / NC', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], [], HEAD_ROUTER, { ext: 'nc', toolChange: 'M6' }),
  M('nanxing', 'Nanxing', 'Nesting routers (CN)', 'NCStudio / Syntec', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], [], HEAD_ROUTER, { ext: 'nc', toolChange: 'M6' }),
  M('weihong', 'Weihong', 'NCStudio-controlled routers', 'NCStudio', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], [], HEAD_ROUTER, { ext: 'nc', toolChange: 'M6' }),
  M('fanuc', 'FANUC', 'FANUC-controlled routers', 'FANUC 0i', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], [], HEAD_ROUTER, { ext: 'nc', toolChange: 'M6' }),
  M('heidenhain', 'Heidenhain', 'TNC-controlled routers', 'TNC (ISO mode)', 'ROUTER', 'configurable', FACES2, [...CORE, 'GCODE'], ['H'], HEAD_ROUTER, { ext: 'nc', toolChange: 'M6' }),
  M('custom_cnc', 'Custom', 'Own machine / learned post-processor', 'Learned from samples', 'ROUTER', 'draft', FACES6, [...CORE, 'GCODE'], [], HEAD_P2P, { ext: 'nc', toolChange: 'M6' }, 'Teach the output in the Learning lab with real files from your machine.'),
];

/**
 * Saw / beam-saw / optimiser profiles (cut lists only, no machining). `compat` says which bridge is safe:
 * adaptive (generic CSV + learned samples), ptx_verified, xml_bridge, csv_verified, csv_ptx_verified,
 * template_native (only from your own saw's template), vendor_bridge (the vendor's import software).
 */
const SP = (id, maker, family, models, kind, compat, bridge) => ({ id, maker, family, models, kind, compat, bridge });
export const SAW_PROFILES = [
  SP('generic_beam', 'Universal', 'Beam / panel saw', 'Any horizontal saw that imports cut lists', 'Beam saw', 'adaptive', 'Adaptive CSV / PTX / DXF / TXT'),
  SP('generic_vertical', 'Universal', 'Vertical panel saw', 'Any vertical panel saw', 'Vertical saw', 'adaptive', 'Adaptive CSV / PTX / TXT'),
  SP('homag_cutrite', 'HOMAG', 'Cut Rite V11 / V12', 'Cut Rite / Magi-Cut — parts & boards', 'Optimiser software', 'ptx_verified', 'PTX pattern exchange / CSV'),
  SP('homag_s100', 'HOMAG', 'SAWTEQ', 'S-100 / B-130', 'Beam saw', 'ptx_verified', 'Cut Rite PTX / intelliDivide / CADmatic'),
  SP('homag_s200', 'HOMAG', 'SAWTEQ', 'S-200', 'Beam saw', 'ptx_verified', 'Cut Rite PTX / intelliDivide / CADmatic'),
  SP('homag_s300', 'HOMAG', 'SAWTEQ', 'S-300', 'Beam saw', 'ptx_verified', 'Cut Rite PTX / intelliDivide / CADmatic'),
  SP('homag_s400', 'HOMAG', 'SAWTEQ', 'S-400', 'Beam saw', 'ptx_verified', 'Cut Rite PTX / intelliDivide'),
  SP('homag_s500', 'HOMAG', 'SAWTEQ', 'S-500 / high performance', 'Beam saw', 'ptx_verified', 'Cut Rite PTX / intelliDivide'),
  SP('homag_holzma', 'HOMAG / HOLZMA', 'Legacy panel saws', 'HPP / HPL / HKL families', 'Beam saw', 'ptx_verified', 'Cut Rite / HolzLink / CadLink PTX'),
  SP('biesse_bopti', 'Biesse', 'B_OPTI / OptiPlanning', 'Biesse optimisers / cutting-list workflow', 'Optimiser software', 'xml_bridge', 'Cut-list import / OSI XML link'),
  SP('biesse_sk4', 'Biesse', 'Selco', 'SK 4', 'Beam saw', 'xml_bridge', 'OptiPlanning / OSI XML link'),
  SP('biesse_sk6', 'Biesse', 'Selco', 'SK 6', 'Beam saw', 'xml_bridge', 'OptiPlanning / OSI XML link'),
  SP('biesse_wn2', 'Biesse', 'Selco', 'WN 2', 'Beam saw', 'xml_bridge', 'OptiPlanning / OSI XML link'),
  SP('biesse_wn6', 'Biesse', 'Selco', 'WN 6', 'Beam saw', 'xml_bridge', 'OptiPlanning / OSI XML link'),
  SP('holzher_tectra', 'HOLZ-HER', 'TECTRA / Cut Control 2', 'TECTRA 6120 classic / lift / power / dynamic', 'Beam saw', 'csv_verified', 'EASY-PLAN / OPTI-CUT / OPTI-PRO / OPTI-BASE'),
  SP('holzher_zentrex', 'HOLZ-HER', 'ZENTREX / Cut Control 2', 'ZENTREX 6215 families', 'Beam saw', 'csv_verified', 'EASY-PLAN / OPTI-CUT / OPTI-PRO'),
  SP('holzher_sector', 'HOLZ-HER', 'SECTOR / Opti-Base V-Cut', 'SECTOR 1255 / 1257 / 1260 / 1262 families', 'Vertical saw', 'csv_verified', 'Opti-Base V-Cut CSV'),
  SP('holzher_cut85', 'HOLZ-HER', 'Cut 85 / Sector panel saws', 'CUT 85 — HHA / NCR from your own saw template', 'Panel saw', 'template_native', 'Your real template (ZIP or one file at a time)'),
  SP('scm_maestro', 'SCM', 'Maestro Optiwise / Converter Cut', 'SCM beam-saw software', 'Optimiser software', 'csv_ptx_verified', 'Optiwise CSV / Converter CUT PTX (after optimising)'),
  SP('scm_gabbiani_p', 'SCM', 'Gabbiani P', 'Gabbiani P series', 'Beam saw', 'csv_ptx_verified', 'Maestro Optiwise CSV / Converter CUT'),
  SP('scm_gabbiani_s', 'SCM', 'Gabbiani S', 'Gabbiani S series', 'Beam saw', 'csv_ptx_verified', 'Maestro Optiwise CSV / Converter CUT'),
  SP('scm_gabbiani_g2', 'SCM', 'Gabbiani G2 / GT2', 'G2 / GT2', 'Beam saw', 'csv_ptx_verified', 'Maestro Optiwise CSV / Converter CUT'),
  SP('giben_optisave', 'GIBEN', 'Optisave / G-Vision', 'Giben beam-saw families', 'Beam saw', 'vendor_bridge', 'Optisave AC/AD / CPOUT → Optilink'),
  SP('schelling_hpo', 'SCHELLING', 'HPO / saw controllers', 'fh / fx families', 'Beam saw', 'vendor_bridge', 'HPO / PRV'),
  SP('sigma_wincut', 'SCM / SIGMA', 'WinCut', 'Sigma saws — WinCut 5 / 12 families', 'Beam saw', 'vendor_bridge', 'Sigma90 / WinCut 12'),
  SP('format4_ardis', 'Format-4 / Felder', 'kappa / Ardis', 'kappa automatic / sliding-saw families', 'Beam saw', 'adaptive', 'Ardis cutting optimisation'),
  SP('striebig', 'STRIEBIG', 'Vertical panel saws', 'STANDARD / EVOLUTION / CONTROL families', 'Vertical saw', 'adaptive', 'CSV / office optimiser bridge'),
  SP('blue_elephant', 'Blue Elephant', 'Computer beam saw', 'ELECNC 280 / 330 / 380 / 420 families', 'Beam saw (CN)', 'adaptive', 'Optimisation software / data import'),
  SP('nanxing_saw', 'Nanxing', 'Computer panel saw', 'NP / NPL computer-saw families', 'Beam saw (CN)', 'adaptive', 'Open software interface / program import'),
  SP('kdt_saw', 'KDT', 'Panel / beam saw', 'KDT panel-saw families', 'Beam saw (CN)', 'adaptive', 'ERP / optimiser interface'),
  SP('hold_china', 'HOLD / HICAS / OEM', 'Computer beam saw', 'OEM beam-saw families', 'Beam saw (CN)', 'adaptive', 'Adaptive CSV / XML sample learning'),
  SP('unknown_oem', 'Unidentified OEM', 'Model not identified — adaptive', 'Check the maker / model on the plate or with a sample file', 'Beam saw (CN)', 'adaptive', 'Adaptive CSV / PTX / sample mapping'),
  SP('china_oem', 'OEM / other', 'Beam saw — adaptive', 'Blue Elephant / Nanxing / KDT / HOLD / other brands', 'Beam saw (CN)', 'adaptive', 'Adaptive CSV / PTX / sample mapping'),
  SP('custom_saw', 'Other / custom', 'Other saw', 'Any maker / model', 'Custom', 'adaptive', 'CSV / PTX / DXF / TXT / print / JSON'),
];
const SAW_FORMATS = { ptx_verified: ['PTX', 'CSV'], xml_bridge: ['BIESSE_XML', 'CSV'], csv_verified: ['HOLZHER_CSV', 'CSV'], template_native: ['HOLZHER_CSV', 'CSV'], csv_ptx_verified: ['SCM_CSV', 'PTX', 'CSV'], vendor_bridge: ['CSV', 'PTX'], adaptive: ['CSV', 'PTX'] };
const NO_HEAD = { fixed: [], atc: [] };
for (const s of SAW_PROFILES) {
  const m = M(s.id, s.maker, s.family, s.bridge, 'SAW', 'bridge', [], SAW_FORMATS[s.compat] || ['CSV'], s.compat === 'template_native' ? ['HHA', 'NCR'] : [], NO_HEAD, null,
    s.compat === 'template_native' ? 'HHA / NCR only from a learned sample of your own saw (Learning lab).' : 'Cut list only (no machining).');
  Object.assign(m, { models: s.models, sawKind: s.kind, compat: s.compat });
  const i = MACHINES.findIndex((x) => x.id === s.id);
  if (i >= 0) MACHINES[i] = { ...MACHINES[i], models: s.models, sawKind: s.kind, compat: s.compat }; else MACHINES.push(m);
}

// Machine head set-ups edited by the user (head.js) replace the starter head of a profile.
let HEAD = () => null;
/** Where edited head set-ups come from: (machineId) → { fixed, atc, rules } or null. */
export function setHeadSource(fn) { HEAD = typeof fn === 'function' ? fn : () => null; }
export const baseMachine = (id) => MACHINES.find((m) => m.id === id) || MACHINES[0];
export function machineById(id) {
  const m = baseMachine(id);
  let h = null;
  try { h = HEAD(m.id); } catch { h = null; }
  return h ? { ...m, head: { ...m.head, ...h }, headEdited: true } : m;
}
/** Fixed spindles that are switched on (the user's routing rule can turn the drill bank off). */
export const fixedSpindles = (machine) => (machine?.head?.rules?.preferFixed === false ? [] : (machine?.head?.fixed || []).filter((s) => s.enabled !== false));

/** Which unit of the machine runs an op (fixed drill bank / horizontal head / tool changer). Ø tolerance 0.26 mm. */
export function machineUnit(op, machine) {
  if (op.kind !== 'DRILL') return 'ATC_ROUTER';
  if (op.type === 'HINGE_CUP' && machine?.head?.rules?.hingeSource !== 'FIXED') return 'ATC_HINGE';
  const edge = isEdgeFace(op.face);
  const fx = fixedSpindles(machine).find((s) => s.orient === (edge ? 'H' : 'V') && Math.abs(s.dia - op.dia) <= 0.26);
  if (fx) return edge ? 'FIXED_HORIZONTAL_HEAD' : 'FIXED_DRILL_HEAD';
  return edge ? 'ATC_OR_HORIZONTAL_AGGREGATE' : 'ATC_DRILL';
}

/** Tool-changer slot for a tool on this machine: exact id, else same kind and Ø (±0.26), else null. */
export function atcSlot(toolId, machine) {
  const atc = (machine?.head?.atc || []).filter((a) => a[2] !== false);
  const ex = atc.find(([, id]) => id === toolId);
  if (ex) return ex[0];
  const t = toolById(toolId);
  const near = t && atc.find(([, id]) => { const u = toolById(id); return u && u.kind === t.kind && Math.abs(u.dia - t.dia) <= 0.26; });
  return near ? near[0] : null;
}

// ------------------------------------------------------------------ hardware drilling recipes
/** Cam connectors (one connector = cam housing + edge bore + bolt pilot). Verify against the fitting's catalogue. */
export const CONNECTOR_RECIPES = [
  { id: 'CAM15-B34', label: 'Cam connector Ø15, B34 (workshop standard)', cam: [15, 12.5], b: 34, edge: [8, 34], pilot: [5, 11.5] },
  { id: 'HAFELE-MF15-B34', label: 'Häfele Minifix 15 + bolt, B34', cam: [15, 12.5], camThick: [19, 14], b: 34, edge: [8, 34], pilot: [5, 11.5] },
  { id: 'HAFELE-MF15-B24', label: 'Häfele Minifix 15 + bolt, B24', cam: [15, 12.5], b: 24, edge: [8, 24], pilot: [5, 11.5] },
  { id: 'HETTICH-RX15-TW', label: 'Hettich Rastex 15 + Twister bolt, B34', cam: [15, 12.5], b: 34, edge: [8, 34], pilot: [5, 12] },
  { id: 'HETTICH-RX15-RP', label: 'Hettich Rastex 15 + Rapid dowel, B34', cam: [15, 12.5], b: 34, edge: [8, 34], pilot: [8, 30] },
].map((r) => ({ ...r, status: 'VERIFY_HARDWARE' }));

export const HINGE_DRILLING = {
  cupDia: 35, cupDepth: 12.5, edgeDistance: 5, // cup centre = Ø/2 + edge distance = 22.5 mm from the door edge
  topOffset: 100, bottomOffset: 100,
  plateFront: 37, plateHoles: 2, plateSpacing: 32, plateDia: 5, plateDepth: 12,
  // same thresholds as the cabinet engine's hinge count, so cups always match the hardware list
  counts: [[900, 2], [1600, 3], [2000, 4], [Infinity, 5]],
};
export const hingeCount = (h) => HINGE_DRILLING.counts.find(([lim]) => h <= lim)[1];

export const SHELF_PINS = { edge: 37, pitch: 32, start: 64, dia: 5, depth: 12, clearance: 40 };
export const DEFAULT_OPTS = { connector: 'both', recipe: 'CAM15-B34', shelfPins: 'shelves', handleHoles: true, runnerHoles: true, gola: true, led: true, hingePlates: true, frontDecor: true, liftHoles: true, backGroove: true, hinges: true, frontFace: 'AUTO' };
/** Back-groove placement defaults: groove centre this far from its reference long edge, ends this far from the panel ends. */
export const BACK_GROOVE = { rearOffset: 10, endClearance: 5 };

/** Cabinet-side runner fixing patterns per drawer-system family: y from the carcass front edge, z above the
 *  drawer-side bottom. Laid out on the 32 mm line — check the runner's technical sheet for the article. */
export const RUNNER_TEMPLATES = [
  { id: 'BOX-SYSTEM-32', label: 'Drawer box system, cabinet profile', kinds: ['system', 'metal box'], dz: 9, ys: (NL) => [37, ...(NL >= 400 ? [261] : []), 37 + 32 * Math.floor((NL - 101) / 32)] },
  { id: 'CONCEALED-32', label: 'Concealed runner', kinds: ['concealed runner', 'wooden box'], dz: 9, ys: (NL) => [37, 37 + 32 * Math.round((NL / 2 - 37) / 32), 37 + 32 * Math.floor((NL - 101) / 32)] },
  { id: 'BALL-SLIDE-32', label: 'Ball-bearing slide', kinds: ['runner'], dz: 17, ys: (NL) => [37, 37 + 32 * Math.round((NL / 2 - 37) / 32), 37 + 32 * Math.floor((NL - 69) / 32)] },
].map((t) => ({ ...t, status: 'VERIFY_RUNNER_TEMPLATE' }));
export const runnerTemplate = (code) => {
  const rn = (HW.RUNNERS || []).find((x) => x.code === code) || {};
  return RUNNER_TEMPLATES.find((t) => t.kinds.includes(rn.kind)) || (/BALL/.test(code || '') ? RUNNER_TEMPLATES[2] : RUNNER_TEMPLATES[1]);
};
/** Lift-up fitting starting pattern: side-panel holes (y from the front edge, z below the flap top) and
 *  front bracket holes (from the side edge / top edge of the flap). Verify against the fitting template. */
export const LIFT_PATTERN = { sideY: [37, 69], sideZ: [38, 70], frontH: 47, frontV: [27, 59], dia: 5, depth: 12, status: 'VERIFY_LIFT_TEMPLATE' };

// ------------------------------------------------------------------ geometry helpers
const EPS = 0.6;
const r2 = (v) => Math.round(v * 100) / 100;
const code50 = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 24);
const vmax = (p) => [p.min[0] + p.size[0], p.min[1] + p.size[1], p.min[2] + p.size[2]];
const overlap = (a0, a1, b0, b1) => [Math.max(a0, b0), Math.min(a1, b1)];

/** Panel frame from a board primitive and its cut-list line: thickness axis = the size closest to T. */
export function panelFrame(prim, part) {
  const s = prim.size, T = part.T;
  let ta = 0;
  for (let i = 1; i < 3; i++) if (Math.abs(s[i] - T) < Math.abs(s[ta] - T)) ta = i;
  const rest = [0, 1, 2].filter((i) => i !== ta);
  const [ua, va] = s[rest[0]] >= s[rest[1]] ? rest : [rest[1], rest[0]];
  return { ua, va, ta, L: r2(s[ua]), W: r2(s[va]), T: r2(s[ta]), min: prim.min.slice(), max: vmax(prim) };
}
const toLocal = (P, w) => [w[P.ua] - P.min[P.ua], w[P.va] - P.min[P.va], w[P.ta] - P.min[P.ta]];
const toWorld = (P, [x, y, t]) => { const w = [0, 0, 0]; w[P.ua] = P.min[P.ua] + x; w[P.va] = P.min[P.va] + y; w[P.ta] = P.min[P.ta] + t; return w; };
/** A primitive's rotX then rotZ (degrees) plus `pos` — the viewer's order (same as the cabinet engine). */
export function rotPoint([x, y, z], p) {
  const ax = ((p.rotX || 0) * Math.PI) / 180, az = ((p.rotZ || 0) * Math.PI) / 180, o = p.pos || [0, 0, 0];
  const y1 = y * Math.cos(ax) - z * Math.sin(ax), z1 = y * Math.sin(ax) + z * Math.cos(ax);
  return [x * Math.cos(az) - y1 * Math.sin(az) + o[0], x * Math.sin(az) + y1 * Math.cos(az) + o[1], z1 + o[2]];
}
/** Panel-local (x along L, y along W, t in the thickness) → unit coordinates; rotated panels go through their transform. */
export const panelToWorld = (P, l) => (P.xf ? rotPoint(toWorld(P, l), P.xf) : toWorld(P, l));
/** Unit coordinates → panel-local [x, y, t] (inverse of panelToWorld). */
export function worldToPanel(P, w) {
  if (!P.xf) return toLocal(P, w);
  const ax = ((P.xf.rotX || 0) * Math.PI) / 180, az = ((P.xf.rotZ || 0) * Math.PI) / 180, o = P.xf.pos || [0, 0, 0];
  const d = [w[0] - o[0], w[1] - o[1], w[2] - o[2]];
  const x = d[0] * Math.cos(az) + d[1] * Math.sin(az), y1 = -d[0] * Math.sin(az) + d[1] * Math.cos(az);
  return toLocal(P, [x, y1 * Math.cos(ax) + d[2] * Math.sin(ax), -y1 * Math.sin(ax) + d[2] * Math.cos(ax)]);
}
const QUARTER = (a) => Math.abs((((+a || 0) % 90) + 90) % 90) < 1e-6;

/**
 * Contact score of one edge of panel A with panel B: the edge midpoint (mid-thickness) is projected into
 * B; score = distance to B's nearer big face + 5 × how far it falls outside B. ≤ 0.6 is real contact,
 * < 30 is a usable connector candidate. Returns { score, face, s } (face of B the edge meets).
 */
export function edgeContact(A, B, edge) {
  const loc = edge === 'LEFT' ? [0, A.W / 2, A.T / 2] : edge === 'RIGHT' ? [A.L, A.W / 2, A.T / 2] : edge === 'FRONT' ? [A.L / 2, 0, A.T / 2] : [A.L / 2, A.W, A.T / 2];
  const [u, v, t] = worldToPanel(B, panelToWorld(A, loc));
  const oob = Math.max(0, -u, u - B.L) + Math.max(0, -v, v - B.W);
  const dt = Math.min(Math.abs(t), Math.abs(t - B.T)), inside = t > 0.6 && t < B.T - 0.6;
  return { score: r2((inside ? B.T : dt) + 5 * oob), face: Math.abs(t) < Math.abs(t - B.T) ? 'BOTTOM' : 'TOP' };
}
/** Best mate for an edge of A among `panels` (score < 30), or null. */
export function bestContact(A, panels, edge, limit = 30) {
  let best = null;
  for (const B of panels) {
    if (B === A || B.code === A.code || B.frozen || ['Front', 'Frame', 'Back', 'Glass', 'Worktop', 'Kick'].includes(B.role)) continue;
    const c = edgeContact(A, B, edge);
    if (c.score < limit && (!best || c.score < best.score)) best = { ...c, B };
  }
  return best;
}

/**
 * One cam connector between host A (edge `edge`, position s along it) and mate B, built from the real
 * geometry: cam housing on A's face, edge bore in A's edge, bolt pilot where the edge meets B.
 * Returns { host: [op…], mate: [op…] } (ops with generated ids — callers give them their own).
 */
export function connectorAt(A, B, edge, s, recipe = CONNECTOR_RECIPES[0], { camFace } = {}) {
  const tA = { ...A, ops: [] }, tB = { ...B, ops: [] };
  const lr = edge === 'LEFT' || edge === 'RIGHT';
  const at = (inset, t) => (edge === 'LEFT' ? [inset, s, t] : edge === 'RIGHT' ? [A.L - inset, s, t] : edge === 'FRONT' ? [s, inset, t] : [s, A.W - inset, t]);
  const face = camFace || (/^(Top|Shelf|FixedShelf|Rail)$/.test(A.role) ? 'BOTTOM' : 'TOP');
  const meta = { recipe: recipe.id, mate: B.code };
  const camD = recipe.camThick && A.T >= recipe.camThick[0] ? recipe.camThick[1] : recipe.cam[1];
  const w = panelToWorld(A, at(0, A.T / 2));
  edgeHoles(tA, 'MINIFIX_EDGE', [w], { ...meta, dia: recipe.edge[0], depth: recipe.edge[1], role: 'EDGE_BORE' });
  faceHoles(tA, 'MINIFIX_CAM', [panelToWorld(A, at(recipe.b, face === 'TOP' ? A.T : 0))], { ...meta, dia: recipe.cam[0], depth: Math.min(camD, A.T - 3), role: 'CAM_HOUSING' });
  faceHoles(tB, 'MINIFIX_PILOT', [w], { ...meta, mate: A.code, dia: recipe.pilot[0], depth: Math.min(recipe.pilot[1], B.T - 3), role: 'MATE_PILOT' });
  for (const o of tA.ops) if (isEdgeFace(o.face)) o.axis = lr ? 'Y' : 'X';
  return { host: tA.ops, mate: tB.ops };
}

/**
 * Back groove from its parameters: reference long edge (LONG_EDGE_1 = y 0, LONG_EDGE_2 = y W; for a groove
 * along Y: SHORT_EDGE_1 = x 0, SHORT_EDGE_2 = x L), groove centre `rearOffset` from that edge, ends
 * `endClearance` from the panel ends. Returns { x, y, length } in panel-local mm.
 */
export function backGroovePlace(P, op, { refEdge, rearOffset, endClearance } = {}) {
  const alongX = op.axis !== 'Y', span = alongX ? P.L : P.W, cross = alongX ? P.W : P.L, gw = op.width || 4;
  const ref = refEdge || op.refEdge || (alongX ? 'LONG_EDGE_2' : 'SHORT_EDGE_2'), far = /_2$/.test(ref);
  const off = Math.max(gw / 2, Math.min(cross - gw / 2, +(rearOffset ?? op.rearOffset ?? BACK_GROOVE.rearOffset)));
  const ec = Math.max(0, Math.min(span / 2 - 1, +(endClearance ?? op.endClearance ?? BACK_GROOVE.endClearance)));
  const c = r2(far ? cross - off : off);
  return alongX ? { x: r2(ec), y: c, length: r2(span - 2 * ec) } : { x: c, y: r2(ec), length: r2(span - 2 * ec) };
}

/** Small world-space bounds for handle primitives (box / cyl / cone). */
function primBounds(p) {
  if (p.t === 'box') return { min: p.min, max: vmax(p) };
  if (p.c && p.axis) {
    const r = Math.max(p.r || 0, p.r2 || 0), i = { x: 0, y: 1, z: 2 }[p.axis.replace('-', '')];
    const a = p.c.map((v) => v - r), b = p.c.map((v) => v + r);
    if (p.axis.startsWith('-')) { a[i] = p.c[i] - p.len; b[i] = p.c[i]; } else { a[i] = p.c[i]; b[i] = p.c[i] + p.len; }
    return { min: a, max: b };
  }
  if (p.c && p.r) return { min: p.c.map((v) => v - p.r), max: p.c.map((v) => v + p.r) };
  return null;
}
const unionBounds = (list) => list.reduce((acc, b) => (!b ? acc : !acc ? { min: b.min.slice(), max: b.max.slice() } : { min: acc.min.map((v, i) => Math.min(v, b.min[i])), max: acc.max.map((v, i) => Math.max(v, b.max[i])) }), null);

// ------------------------------------------------------------------ operation builders
/** Feature id: one physical feature = one id (the ops of a linked connector share it). */
export const featureId = (op) => (op.link ? `FT-${sha1(`FEATURE|${op.link}`).slice(0, 10).toUpperCase()}` : `FT-${sha1(`FEATURE|${op.id}`).slice(0, 10).toUpperCase()}`);
function newOp(P, type, o) {
  const def = OP_TYPES[type];
  const op = { id: '', type, kind: def.kind, label: def.label, family: def.family, face: o.face, x: r2(o.x), y: r2(o.y), depth: r2(o.depth ?? def.depth), source: 'PROFIN_AUTO', ...o };
  op.x = r2(op.x); op.y = r2(op.y);
  op.id = `OP-${sha1(`${P.code}|${type}|${P.ops.length}|${op.face}|${op.x}|${op.y}`).slice(0, 12).toUpperCase()}`;
  op.feature = featureId(op);
  op.tool = o.tool || autoTool(op);
  op.group = processGroup(op);
  P.ops.push(op);
  return op;
}

/** Holes on one face or edge: collinear evenly spaced points become one row op (count / pitch / axis). */
function pushHoles(P, type, face, pts, o) {
  pts = pts.map(([x, y]) => [r2(x), r2(y)]);
  const sameX = pts.every((p) => Math.abs(p[0] - pts[0][0]) < 0.01), sameY = pts.every((p) => Math.abs(p[1] - pts[0][1]) < 0.01);
  if (pts.length > 1 && (sameX || sameY)) {
    const ax = sameX ? 1 : 0;
    pts.sort((a, b) => a[ax] - b[ax]);
    const pitch = r2(pts[1][ax] - pts[0][ax]);
    if (pitch > 0 && pts.every((p, i) => !i || Math.abs(p[ax] - pts[i - 1][ax] - pitch) < 0.02)) {
      return [newOp(P, type, { ...o, face, x: pts[0][0], y: pts[0][1], count: pts.length, pitch, axis: sameX ? 'Y' : 'X' })];
    }
  }
  return pts.map(([x, y]) => newOp(P, type, { ...o, face, x, y, count: 1, pitch: 0, axis: 'X' }));
}

/** Face holes from world points lying on one of the panel's big faces. */
function faceHoles(P, type, world, o = {}) {
  const loc = world.map((w) => worldToPanel(P, w));
  const byFace = new Map();
  for (const l of loc) { const f = l[2] > P.T / 2 ? 'TOP' : 'BOTTOM'; (byFace.get(f) || byFace.set(f, []).get(f)).push([l[0], l[1]]); }
  return [...byFace].flatMap(([f, pts]) => pushHoles(P, type, f, pts, { dia: OP_TYPES[type].size, ...o }));
}

/** Edge bores from world points lying on one of the panel's edges (x = along the edge, y = in the thickness). */
function edgeHoles(P, type, world, o = {}) {
  const byFace = new Map();
  for (const w of world) {
    const [x, y, t] = worldToPanel(P, w);
    const c = [[Math.abs(x), 'LEFT', y], [Math.abs(x - P.L), 'RIGHT', y], [Math.abs(y), 'FRONT', x], [Math.abs(y - P.W), 'BACK', x]].sort((a, b) => a[0] - b[0])[0];
    if (c[0] > 2) continue;
    (byFace.get(c[1]) || byFace.set(c[1], []).get(c[1])).push([c[2], t]);
  }
  return [...byFace].flatMap(([f, pts]) => pushHoles(P, type, f, pts, { dia: OP_TYPES[type].size, ...o }));
}

/** Op builders for other generators in js/production (joints.js): same ids, tools and process groups as here. */
export const OPKIT = { newOp, faceHoles, edgeHoles, pushHoles };

/** Expanded hole centres of a DRILL op (panel-local; for edge faces: [along, in-thickness]). */
export function holesOf(op) {
  const n = Math.max(1, op.count || 1), out = [];
  for (let i = 0; i < n; i++) out.push(op.axis === 'Y' ? [op.x, op.y + i * (op.pitch || 0)] : [op.x + i * (op.pitch || 0), op.y]);
  return out;
}

// ------------------------------------------------------------------ outline (single source for DXF, SVG, G-code)
/** Panel outline polygons (CCW, panel-local) after boundary notches. Rectilinear boolean via a cell grid. */
export function panelOutline(P) {
  if (P.shape?.length > 2) {
    const a = P.shape.reduce((t, p, i) => { const q = P.shape[(i + 1) % P.shape.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0);
    return [a < 0 ? P.shape.slice().reverse() : P.shape.slice()];
  }
  const L = P.L, W = P.W, N = (P.notches || []).map((n) => ({ x0: Math.max(0, n.x), y0: Math.max(0, n.y), x1: Math.min(L, n.x + n.w), y1: Math.min(W, n.y + n.h) })).filter((n) => n.x1 - n.x0 > 0.01 && n.y1 - n.y0 > 0.01);
  if (!N.length) return [[[0, 0], [L, 0], [L, W], [0, W]]];
  const xs = [...new Set([0, L, ...N.flatMap((n) => [n.x0, n.x1])].map(r2))].sort((a, b) => a - b);
  const ys = [...new Set([0, W, ...N.flatMap((n) => [n.y0, n.y1])].map(r2))].sort((a, b) => a - b);
  const filled = (i, j) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false;
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    return !N.some((n) => cx > n.x0 && cx < n.x1 && cy > n.y0 && cy < n.y1);
  };
  const edges = new Map(), key = (p) => `${p[0]},${p[1]}`;
  const add = (a, b) => edges.set(key(a), [a, b]);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    if (!filled(i, j)) continue;
    const a = [xs[i], ys[j]], b = [xs[i + 1], ys[j]], c = [xs[i + 1], ys[j + 1]], d = [xs[i], ys[j + 1]];
    if (!filled(i, j - 1)) add(a, b);
    if (!filled(i + 1, j)) add(b, c);
    if (!filled(i, j + 1)) add(c, d);
    if (!filled(i - 1, j)) add(d, a);
  }
  const loops = [];
  while (edges.size) {
    const [startKey, first] = edges.entries().next().value;
    edges.delete(startKey);
    const loop = [first[0]];
    let cur = first[1];
    for (let guard = 0; key(cur) !== startKey && guard < 10000; guard++) {
      loop.push(cur);
      const e = edges.get(key(cur));
      if (!e) break;
      edges.delete(key(cur));
      cur = e[1];
    }
    // drop collinear points
    const clean = loop.filter((p, i) => {
      const a = loop[(i - 1 + loop.length) % loop.length], b = loop[(i + 1) % loop.length];
      return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
    });
    loops.push(clean);
  }
  const area = (lp) => Math.abs(lp.reduce((s, p, i) => { const q = lp[(i + 1) % lp.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  return loops.sort((a, b) => area(b) - area(a));
}
/** Polygon inset by r (vertex normals; fine for the convex-ish arches and rectangles used here). */
export function insetPolygon(pts, r) {
  const a = pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0), lp = a < 0 ? pts.slice().reverse() : pts;
  const nn = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  return lp.map((p, i) => {
    const pa = lp[(i - 1 + lp.length) % lp.length], pb = lp[(i + 1) % lp.length];
    const u = nn([p[1] - pa[1], -(p[0] - pa[0])]), v = nn([pb[1] - p[1], -(pb[0] - p[0])]), m = nn([u[0] + v[0], u[1] + v[1]]), c = Math.max(0.35, m[0] * u[0] + m[1] * u[1]);
    return [p[0] - (m[0] * r) / c, p[1] - (m[1] * r) / c];
  });
}
/** Clearing paths for a closed pocket polygon and tool Ø d: zig-zag scan lines inside the inset, then the inset loop. */
export function polygonPocketPaths(pts, d) {
  const ins = insetPolygon(pts, d / 2), ys = ins.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), out = [];
  for (let y = y0 + 0.4 * d, k = 0; y < y1 - 0.05; y += 0.8 * d, k++) {
    const xs = [];
    ins.forEach((p, i) => { const q = ins[(i + 1) % ins.length]; if ((p[1] <= y && q[1] > y) || (q[1] <= y && p[1] > y)) xs.push(p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1])); });
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) out.push(k % 2 ? [[xs[i + 1], y], [xs[i], y]] : [[xs[i], y], [xs[i + 1], y]]);
  }
  out.push([...ins, ins[0]]);
  return out;
}
export const outlineArea = (P) => panelOutline(P).reduce((s, lp, i) => {
  const a = Math.abs(lp.reduce((t, p, k) => { const q = lp[(k + 1) % lp.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  return i ? s - a : s + a;
}, 0);

// ------------------------------------------------------------------ the generator
const CARCASS = new Set(['SideLeft', 'SideRight', 'Bottom', 'Top', 'Rail', 'FixedShelf', 'Divider']);
const VERTICAL = new Set(['SideLeft', 'SideRight', 'Divider']);
const HORIZONTAL = new Set(['Bottom', 'Top', 'Rail', 'FixedShelf']);
const SKIP_ROLES = new Set(['Glass', 'Worktop']);

/**
 * Machine one built unit. `data` = buildDef result, `spec` = cabinet spec (optional for non-cabinets).
 * Returns { panels: [{ code, name, role, mat, L, W, T, edges, ops, notches, notes }], warnings }.
 */
export function machineUnitData(data, spec = {}, opts = {}) {
  const O = { ...DEFAULT_OPTS, ...opts };
  const warnings = [];
  const prims = data.prims || [];
  const panels = [];
  for (const part of data.parts || []) {
    if (SKIP_ROLES.has(part.role)) continue;
    for (const code of part.codes || [part.code]) {
      const prim = prims.find((p) => p.t === 'box' && p.code === code);
      if (!prim) continue;
      const P = { code, name: prim.label || part.name, role: prim.role || part.role, mat: prim.mat, edges: part.edges, rowCode: part.code, ops: [], notches: [], notes: [], mover: prim.mover || null, note: part.note || '' };
      if ((prim.rotX || prim.rotZ || prim.pos) && !(QUARTER(prim.rotX) && QUARTER(prim.rotZ))) {
        // turned at an odd angle: own U/V/T frame from the local box, unit ↔ panel transform kept (P.xf)
        Object.assign(P, panelFrame(prim, part), { xf: { pos: (prim.pos || [0, 0, 0]).slice(), rotX: prim.rotX || 0, rotZ: prim.rotZ || 0 } });
        P.notes.push('Panel turned at an angle — automatic joints with its neighbours are not generated; add connectors by hand if needed.');
      } else if (prim.rotX || prim.rotZ || prim.pos) {
        // quarter turns / moved boxes stay axis-aligned: machine them in their real unit-space box
        const pts = [];
        for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) pts.push(rotPoint([prim.min[0] + i * prim.size[0], prim.min[1] + j * prim.size[1], prim.min[2] + k * prim.size[2]], prim));
        const mn = [0, 1, 2].map((n) => Math.min(...pts.map((q) => q[n]))), mx = [0, 1, 2].map((n) => Math.max(...pts.map((q) => q[n])));
        Object.assign(P, panelFrame({ min: mn.map(r2), size: mx.map((v, n) => r2(v - mn[n])) }, part));
      } else {
        // styled fronts: the routed relief layers (`<code>-R…`, no cut-list line) belong to the same board
        const rel = prims.filter((p) => p.t === 'box' && p.noCut && p.role === 'Frame' && p.code.startsWith(`${code}-R`));
        if (rel.length) {
          const u = unionBounds([{ min: prim.min, max: vmax(prim) }, ...rel.map((p) => ({ min: p.min, max: vmax(p) }))]);
          Object.assign(P, panelFrame({ min: u.min, size: u.max.map((v, i) => v - u.min[i]) }, part), { core: { min: prim.min.slice(), max: vmax(prim) }, relief: rel.map((p) => ({ min: p.min.slice(), max: vmax(p) })) });
        } else Object.assign(P, panelFrame(prim, part));
        // the engine's machined outline (notched side, shaped front) and handleless notch plan
        if (prim.contour?.pts?.length > 2) {
          const w = (q) => (prim.contour.axis === 'x' ? [P.min[0], q[0], q[1]] : [q[0], P.min[1], q[1]]);
          const loc = prim.contour.pts.map((q) => toLocal(P, w(q))).map(([a, b]) => [r2(a), r2(b)]);
          if (loc.every(([a, b]) => a > -0.6 && b > -0.6 && a < P.L + 0.6 && b < P.W + 0.6)) P.shape = loc;
        }
        if (Array.isArray(prim.notches)) P.plan = prim.notches.map((n) => ({ ...n }));
        if (part.ops?.length) P.partOps = part.ops;
        // machining data the cabinet engine put on this board (e.g. HANDLE_DRILL / HANDLE_POCKET of the front)
        const eo = prim.cut?.ops?.length ? prim.cut.ops : part.opsByCode?.[code] ?? part.ops;
        if (eo?.length) { P.engOps = eo; P.pmin = prim.min.slice(); }
      }
      panels.push(P);
    }
  }
  const live = panels.filter((p) => !p.frozen && !p.xf);
  const carcass = live.filter((p) => CARCASS.has(p.role));
  const recipe = CONNECTOR_RECIPES.find((r) => r.id === O.recipe) || CONNECTOR_RECIPES[0];
  // cabinet centre (carcass only) decides interior faces
  const cb = unionBounds(carcass.map((p) => ({ min: p.min, max: p.max })));
  const C = cb ? cb.min.map((v, i) => (v + cb.max[i]) / 2) : [0, 0, 0];
  const nearFace = (P, axis) => (Math.abs(P.min[axis] - C[axis]) < Math.abs(P.max[axis] - C[axis]) ? P.min[axis] : P.max[axis]);

  // 1 — back-panel grooves: wherever a back board runs into another board's volume
  if (O.backGroove !== false) for (const B of live.filter((p) => p.role === 'Back')) {
    for (const P of live) {
      if (P === B || P.role === 'Back' || ['Front', 'Frame', 'EndPanel', 'Kick'].includes(P.role)) continue;
      const lo = [0, 1, 2].map((i) => Math.max(B.min[i], P.min[i])), hi = [0, 1, 2].map((i) => Math.min(B.max[i], P.max[i]));
      if (hi.some((v, i) => v - lo[i] < 0.05)) continue;
      const a = toLocal(P, lo), b = toLocal(P, hi);
      const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])], [t0, t1] = [Math.min(a[2], b[2]), Math.max(a[2], b[2])];
      const face = t1 >= P.T - 0.05 ? 'TOP' : t0 <= 0.05 ? 'BOTTOM' : null;
      if (!face) { P.notes.push('Back panel passes through the board — check the model.'); continue; }
      const alongX = x1 - x0 >= y1 - y0;
      // parameters as the user sees them: reference edge (the nearer one), centre offset from it, end clearance
      const yc = alongX ? (y0 + y1) / 2 : (x0 + x1) / 2, cross = alongX ? P.W : P.L, far = yc > cross / 2;
      const prm = { refEdge: `${alongX ? 'LONG' : 'SHORT'}_EDGE_${far ? 2 : 1}`, rearOffset: r2(far ? cross - yc : yc), endClearance: r2(Math.min(alongX ? x0 : y0, alongX ? P.L - x1 : P.W - y1)) };
      newOp(P, 'BACK_GROOVE', alongX
        ? { face, x: x0, y: yc, axis: 'X', length: r2(x1 - x0), width: r2(y1 - y0), depth: r2(t1 - t0), mate: B.code, ...prm }
        : { face, x: yc, y: y0, axis: 'Y', length: r2(y1 - y0), width: r2(x1 - x0), depth: r2(t1 - t0), mate: B.code, ...prm });
    }
  }

  // 2 — carcass joints: the board whose EDGE meets another board's FACE hosts the cam + edge bore
  let nConn = 0;
  const joints = [], near = [];
  if (O.connector !== 'off') for (const A of carcass) for (const B of carcass) {
    if (A === B) continue;
    const tb = B.ta;
    if (A.ta === tb) continue;
    // contact score: gap between A's edge plane and B's face (+5 × misalignment); exact contact makes a joint
    const gHi = B.min[tb] - A.max[tb], gLo = A.min[tb] - B.max[tb], gap = Math.abs(gHi) <= Math.abs(gLo) ? gHi : gLo;
    const ja = [0, 1, 2].find((i) => i !== tb && i !== A.ta);
    const oT = overlap(A.min[A.ta], A.max[A.ta], B.min[A.ta], B.max[A.ta]), oJ = overlap(A.min[ja], A.max[ja], B.min[ja], B.max[ja]);
    if (oJ[1] - oJ[0] < 20) continue;
    const score = Math.abs(gap) + 5 * Math.max(0, 0.5 * A.T - (oT[1] - oT[0]));
    if (Math.abs(gap) >= EPS || oT[1] - oT[0] < 0.5 * A.T) { if (gap > 0 && score < 30 && oT[1] - oT[0] >= 0.5 * A.T) near.push({ A, B, gap: r2(gap) }); continue; }
    const dir = Math.abs(gHi) <= Math.abs(gLo) ? 1 : -1;
    joints.push({ A, B, tb, ja, dir, plane: dir > 0 ? A.max[tb] : A.min[tb], j0: oJ[0], j1: oJ[1], score: r2(score) });
  }
  for (const n of near) if (!joints.some((j) => j.A === n.A && j.B === n.B)) n.A.notes.push(`Edge ${n.gap} mm away from ${n.B.code} — no connector generated (boards do not touch).`);
  for (const J of joints) {
    const { A, B, tb, ja, dir } = J;
    const span = J.j1 - J.j0, m = Math.min(50, span / 4);
    const nMf = span < 250 ? 1 : Math.max(2, Math.ceil(span / 600) + 1);
    const pos = nMf === 1 ? [span / 2] : Array.from({ length: nMf }, (_, i) => m + (i * (span - 2 * m)) / (nMf - 1));
    const midT = (A.min[A.ta] + A.max[A.ta]) / 2;
    const camCoord = A.role === 'FixedShelf' && A.ta === 2 ? A.min[2] : nearFace(A, A.ta);
    const hostDepth = A.max[tb] - A.min[tb];
    const at = (s, along = 0) => { const p = [0, 0, 0]; p[tb] = J.plane; p[ja] = J.j0 + s; p[A.ta] = midT; if (along) p[tb] -= dir * along; return p; };
    const useCam = O.connector !== 'dowel' && hostDepth >= recipe.b + 10;
    if (O.connector !== 'dowel' && !useCam) A.notes.push(`Joint with ${B.code}: board too narrow for a cam connector — dowels only.`);
    const dowelAt = [];
    pos.forEach((s, i) => {
      if (useCam) {
        const link = `CN-${sha1(`${A.code}|${B.code}|${tb}|${i}`).slice(0, 12).toUpperCase()}`;
        const camD = recipe.camThick && A.T >= recipe.camThick[0] ? recipe.camThick[1] : recipe.cam[1];
        const meta = { link, recipe: recipe.id, mate: B.code, contact: J.score };
        edgeHoles(A, 'MINIFIX_EDGE', [at(s)], { ...meta, dia: recipe.edge[0], depth: recipe.edge[1], role: 'EDGE_BORE' });
        const pc = at(s, recipe.b); pc[A.ta] = camCoord;
        faceHoles(A, 'MINIFIX_CAM', [pc], { ...meta, dia: recipe.cam[0], depth: Math.min(camD, A.T - 3), role: 'CAM_HOUSING' });
        faceHoles(B, 'MINIFIX_PILOT', [at(s)], { ...meta, mate: A.code, dia: recipe.pilot[0], depth: Math.min(recipe.pilot[1], B.T - 3), role: 'MATE_PILOT' });
        nConn++;
        if (O.connector === 'both') { const d = s + (s < span / 2 || nMf === 1 ? 32 : -32); if (d > 12 && d < span - 12) dowelAt.push(d); }
      } else dowelAt.push(s);
    });
    if (O.connector === 'dowel' || !useCam) {
      dowelAt.length = 0;
      const n = span < 160 ? 1 : Math.max(2, Math.ceil(span / 250));
      const md = Math.min(32, span / 4);
      for (let i = 0; i < n; i++) dowelAt.push(n === 1 ? span / 2 : md + (i * (span - 2 * md)) / (n - 1));
    }
    dowelAt.forEach((s, i) => {
      const link = `DW-${sha1(`${A.code}|${B.code}|${tb}|${i}|dowel`).slice(0, 12).toUpperCase()}`;
      edgeHoles(A, 'DOWEL', [at(s)], { mate: B.code, depth: 30, link, role: 'EDGE_BORE' });
      faceHoles(B, 'DOWEL_FACE', [at(s)], { mate: A.code, depth: Math.min(12, B.T - 6), link, role: 'MATE_HOLE' });
    });
  }

  // 3 — System 32 shelf-pin rows next to adjustable shelves
  const shelves = live.filter((p) => p.role === 'Shelf'), s32 = [];
  for (const P of live.filter((p) => VERTICAL.has(p.role) && p.ta === 0)) {
    const sides = [];
    for (const sgn of [1, -1]) {
      const faceX = sgn > 0 ? P.max[0] : P.min[0];
      const adj = shelves.filter((s) => Math.abs((sgn > 0 ? s.min[0] : s.max[0]) - faceX) < 3 && s.min[2] >= P.min[2] - 1 && s.max[2] <= P.max[2] + 1 && s.max[1] > P.min[1] && s.min[1] < P.max[1]);
      if (!adj.length && O.shelfPins !== 'full') continue;
      if (O.shelfPins === 'off') continue;
      // compartment: nearest horizontal boards below/above, on this face
      const hz = live.filter((h) => HORIZONTAL.has(h.role) && (sgn > 0 ? h.min[0] < faceX + 5 && h.max[0] > faceX + 5 : h.max[0] > faceX - 5 && h.min[0] < faceX - 5));
      const zs = adj.length ? [Math.min(...adj.map((s) => s.min[2])), Math.max(...adj.map((s) => s.max[2]))] : [P.min[2], P.max[2]];
      const below = hz.filter((h) => h.max[2] <= zs[0] + 0.5).reduce((b, h) => Math.max(b, h.max[2]), P.min[2]);
      const above = hz.filter((h) => h.min[2] >= zs[1] - 0.5).reduce((b, h) => Math.min(b, h.min[2]), P.max[2]);
      const rearY = adj.length ? Math.min(P.max[1] - SHELF_PINS.edge, Math.max(...adj.map((s) => s.max[1])) - 32) : P.max[1] - SHELF_PINS.edge;
      sides.push({ faceX, lo: below + SHELF_PINS.clearance, hi: above - SHELF_PINS.clearance, ys: [P.min[1] + SHELF_PINS.edge, rearY] });
    }
    if (!sides.length) continue;
    const through = sides.length === 2;
    const lo = Math.min(...sides.map((s) => s.lo)), hi = Math.max(...sides.map((s) => s.hi));
    const zGrid = [];
    for (let z = P.min[2] + SHELF_PINS.start; z <= P.max[2] - SHELF_PINS.start + 0.01; z += SHELF_PINS.pitch) if (z >= (through ? lo : sides[0].lo) - 0.01 && z <= (through ? hi : sides[0].hi) + 0.01) zGrid.push(z);
    if (!zGrid.length) continue;
    const s0 = sides[0];
    s0.ys.forEach((y, k) => {
      const meta = { rail: k ? 'REAR' : 'FRONT', assemblyFace: 'INTERIOR', faceMethod: 'CABINET_CENTRE' };
      s32.push(...faceHoles(P, 'SYSTEM32', zGrid.map((z) => [s0.faceX, y, z]), through
        ? { depth: P.T, through: true, pitch32: SHELF_PINS.pitch, note: 'Through row serves both faces', ...meta }
        : { depth: Math.min(SHELF_PINS.depth, P.T - 6), ...meta }).map((op) => ({ op, P })));
    });
  }
  // one pair id per cabinet: both sides × front / rear rail belong together
  if (s32.length) { const pair = `S32-${sha1(`S32|${[...new Set(s32.map((r) => r.P.code))].sort().join('|')}`).slice(0, 10).toUpperCase()}`; const ps = [...new Set(s32.map((r) => r.P))]; for (const r of s32) Object.assign(r.op, { pair, sideIndex: ps.indexOf(r.P) + 1 }); }

  // 4 — hinges: side from the real door pivot; cups on the door, plates on the carcass board behind
  let cups = 0;
  const hp = (HW.HINGES || []).find((x) => x.code === spec.hinge) || {};
  const HD = { ...HINGE_DRILLING, cupDia: hp.cup ?? HINGE_DRILLING.cupDia, cupDepth: hp.cupDepth ?? HINGE_DRILLING.cupDepth, edgeDistance: hp.edge ?? HINGE_DRILLING.edgeDistance, topOffset: hp.offset ?? HINGE_DRILLING.topOffset, bottomOffset: hp.offset ?? HINGE_DRILLING.bottomOffset };
  const noCup = !!spec.hinge && hp.cup === 0;
  if (noCup) warnings.push(`${hp.name || spec.hinge}: no cup boring for this hinge — drill per supplier template.`);
  for (const mv of O.hinges === false ? [] : data.movers || []) {
    if (noCup) break;
    if (mv.type !== 'door' || !mv.pivot) continue;
    const leaves = live.filter((p) => p.mover === mv.id && (p.role === 'Front' || p.role === 'Frame'));
    if (!leaves.length) continue;
    const box = unionBounds(leaves.map((p) => ({ min: p.min, max: p.max })));
    const ta = leaves[0].ta;
    if (ta === 2) continue;
    const h = ta === 0 ? 1 : 0;           // horizontal in-plane axis of the door
    const edgeAtMin = Math.abs(mv.pivot[h] - box.min[h]) <= Math.abs(mv.pivot[h] - box.max[h]);
    const hingeEdge = edgeAtMin ? box.min[h] : box.max[h];
    const inward = edgeAtMin ? 1 : -1;
    const innerT = Math.abs(box.min[ta] - C[ta]) < Math.abs(box.max[ta] - C[ta]) ? box.min[ta] : box.max[ta];
    const zLo = box.min[2] + HD.bottomOffset, zHi = box.max[2] - HD.topOffset;
    // the cabinet engine's own hinge placeholders give count and heights (cups = 3D = hardware list); else the same thresholds
    const eng = prims.filter((p) => p.t === 'cyl' && p.role === 'Hinge' && p.mover === mv.id && p.c).map((p) => p.c[2]).filter((z) => z > box.min[2] + 20 && z < box.max[2] - 20).sort((a, b) => a - b);
    const n = eng.length || hingeCount(box.max[2] - box.min[2]);
    const zs = eng.length ? eng : n === 1 ? [(zLo + zHi) / 2] : Array.from({ length: n }, (_, i) => zLo + (i * (zHi - zLo)) / (n - 1));
    const cupH = hingeEdge + inward * (HD.cupDia / 2 + HD.edgeDistance);
    // the engine's hinge system data on the door (cup centres, Ø, depth) wins: cups = 3D = hardware list, to the 0.1 mm
    const sys = ta === 1 ? leaves.flatMap((p) => (p.pmin ? (p.engOps || []).filter((o) => o.type === 'HINGE_SYSTEM' && o.holes?.length).map((o) => ({ p, o })) : [])) : [];
    if (sys.length) {
      zs.length = 0;
      for (const { p: leaf, o } of sys) {
        const pts = o.holes.map(([x, z]) => [leaf.pmin[0] + x, innerT, leaf.pmin[2] + z]);
        faceHoles(leaf, 'HINGE_CUP', pts, { dia: o.dia || HD.cupDia, depth: Math.min(o.depth || HD.cupDepth, leaf.T - 0.5), hingeSide: edgeAtMin ? 'min' : 'max', mover: mv.id, hinge: o.hinge, source: 'ENGINE_HINGE_DATA' });
        cups += pts.length;
        zs.push(...pts.map((q) => q[2]));
      }
      zs.sort((a, b) => a - b);
    } else for (const z of zs) {
      const w = [0, 0, 0]; w[h] = cupH; w[ta] = innerT; w[2] = z;
      const leaf = leaves.find((p) => w[h] >= p.min[h] - 0.1 && w[h] <= p.max[h] + 0.1 && z >= p.min[2] && z <= p.max[2]);
      if (!leaf) { warnings.push(`Hinge cup at z ${Math.round(z)} misses the door frame (${leaves[0].code}).`); continue; }
      faceHoles(leaf, 'HINGE_CUP', [w], { dia: HD.cupDia, depth: Math.min(HD.cupDepth, leaf.T - 0.5), hingeSide: edgeAtMin ? 'min' : 'max', mover: mv.id });
      cups++;
    }
    if (!O.hingePlates) continue;
    // carcass board behind the hinge edge (side or divider), interior face looking at the door's centre
    const doorMid = (box.min[h] + box.max[h]) / 2;
    const carrier = live.filter((p) => VERTICAL.has(p.role) && p.ta === h && hingeEdge >= p.min[h] - 25 && hingeEdge <= p.max[h] + 25 && p.min[2] <= Math.min(...zs) && p.max[2] >= Math.max(...zs))
      .sort((a, b) => Math.abs((a.min[h] + a.max[h]) / 2 - hingeEdge) - Math.abs((b.min[h] + b.max[h]) / 2 - hingeEdge))[0];
    if (!carrier) { warnings.push(`No carcass board behind the hinges of ${leaves[0].code} — plate holes not generated.`); continue; }
    const faceH = doorMid > (carrier.min[h] + carrier.max[h]) / 2 ? carrier.max[h] : carrier.min[h];
    const doorSideT = Math.abs(carrier.min[ta] - innerT) < Math.abs(carrier.max[ta] - innerT) ? carrier.min[ta] : carrier.max[ta];
    const intoT = doorSideT === carrier.min[ta] ? 1 : -1;
    const pts = [];
    const off = HD.plateHoles > 1 ? [-HD.plateSpacing / 2, HD.plateSpacing / 2] : [0];
    for (const z of zs) for (const dz of off) { const w = [0, 0, 0]; w[h] = faceH; w[ta] = doorSideT + intoT * HD.plateFront; w[2] = z + dz; pts.push(w); }
    faceHoles(carrier, 'HINGE_PLATE', pts, { dia: HD.plateDia, depth: Math.min(HD.plateDepth, carrier.T - 6), mover: mv.id, target: leaves[0].code });
  }
  // 4b — folding corner doors: connector hinge cups at the meeting edge of door A, arm plate on door B
  const doorMv = (data.movers || []).filter((m) => m.type === 'door' && m.pivot);
  if (!noCup && doorMv.length === 2 && (data.hardware || []).some((x) => x.code === 'HG-FOLD')) {
    const leafOf = (mv) => live.find((p) => p.mover === mv.id && p.role === 'Front');
    const [A, B] = doorMv.map(leafOf);
    if (A && B && A.ta !== 2 && B.ta !== 2) {
      const hA = A.ta === 0 ? 1 : 0, hB = B.ta === 0 ? 1 : 0;
      const freeA = Math.abs(doorMv[0].pivot[hA] - A.min[hA]) <= Math.abs(doorMv[0].pivot[hA] - A.max[hA]) ? A.max[hA] : A.min[hA];
      const freeB = Math.abs(doorMv[1].pivot[hB] - B.min[hB]) <= Math.abs(doorMv[1].pivot[hB] - B.max[hB]) ? B.max[hB] : B.min[hB];
      const inT = (P) => (Math.abs(P.min[P.ta] - C[P.ta]) < Math.abs(P.max[P.ta] - C[P.ta]) ? P.min[P.ta] : P.max[P.ta]);
      const z0 = Math.max(A.min[2], B.min[2]) + HD.bottomOffset, z1 = Math.min(A.max[2], B.max[2]) - HD.topOffset;
      const zs = z1 - z0 < 300 ? [(z0 + z1) / 2] : [z0, z1];
      const cup = [], arm = [];
      for (const z of zs) {
        const w = [0, 0, 0]; w[hA] = freeA - Math.sign(freeA - (A.min[hA] + A.max[hA]) / 2) * (HD.cupDia / 2 + HD.edgeDistance); w[A.ta] = inT(A); w[2] = z; cup.push(w);
        for (const dz of [-HD.plateSpacing / 2, HD.plateSpacing / 2]) { const q = [0, 0, 0]; q[hB] = freeB - Math.sign(freeB - (B.min[hB] + B.max[hB]) / 2) * HD.plateFront; q[B.ta] = inT(B); q[2] = z + dz; arm.push(q); }
      }
      faceHoles(A, 'HINGE_CUP', cup, { dia: HD.cupDia, depth: Math.min(HD.cupDepth, A.T - 0.5), fold: true, target: B.code, status: 'VERIFY_HARDWARE' });
      faceHoles(B, 'HINGE_PLATE', arm, { dia: HD.plateDia, depth: Math.min(10, B.T - 6), fold: true, target: A.code, status: 'VERIFY_HARDWARE' });
    }
  }

  // 4c — lift-up fronts: generic fitting holes on the carcass sides and bracket holes on the front
  const flaps = (data.movers || []).filter((m) => m.type === 'flap');
  const liftHw = (HW.MECHANISMS || []).find((m) => m.code === spec.lift) || {};
  if (flaps.length) warnings.push(O.liftHoles ? 'Lift-up front: generic fitting holes drilled — check them against the fitting template before machining.' : 'Lift-up front: drill the lift fitting from its own template (not generated).');
  const flapTop = (mv) => Math.max(-Infinity, ...live.filter((p) => p.mover === mv.id).map((p) => p.max[2]));
  // a two-front (bi-fold) fitting is mounted once, at the upper front
  const liftMovers = liftHw.fronts === 2 ? flaps.slice().sort((a, b) => flapTop(b) - flapTop(a)).slice(0, 1) : flaps;
  for (const mv of liftMovers) {
    const leaves = live.filter((p) => p.mover === mv.id && p.role === 'Front');
    if (!O.liftHoles || !leaves.length) continue;
    const box = unionBounds(leaves.map((p) => ({ min: p.min, max: p.max })));
    const LP = LIFT_PATTERN, fit = { status: LP.status, recipe: spec.lift || (spec.zones || []).find((z) => z.kind === 'flap')?.lift || 'LIFT', mover: mv.id };
    const sides = live.filter((p) => VERTICAL.has(p.role) && p.ta === 0 && p.min[2] <= box.max[2] && p.max[2] >= box.max[2] - 100 && p.max[0] > box.min[0] - 30 && p.min[0] < box.max[0] + 30);
    for (const S of sides) {
      const fx = Math.abs(S.max[0] - C[0]) < Math.abs(S.min[0] - C[0]) ? S.max[0] : S.min[0];
      const top = Math.min(box.max[2], S.max[2] - 20);
      faceHoles(S, 'LIFT_MOUNT', LP.sideZ.flatMap((dz) => LP.sideY.map((y) => [fx, S.min[1] + y, top - dz])), { dia: LP.dia, depth: Math.min(LP.depth, S.T - 6), ...fit });
    }
    const F = leaves[0];
    if (F.ta !== 2) {
      const h = F.ta === 0 ? 1 : 0, inT = Math.abs(F.min[F.ta] - C[F.ta]) < Math.abs(F.max[F.ta] - C[F.ta]) ? F.min[F.ta] : F.max[F.ta];
      const pts = [];
      for (const hx of [F.min[h] + LP.frontH, F.max[h] - LP.frontH]) for (const dv of LP.frontV) { const w = [0, 0, 0]; w[h] = hx; w[F.ta] = inT; w[2] = F.max[2] - dv; pts.push(w); }
      faceHoles(F, 'LIFT_MOUNT', pts, { dia: LP.dia, depth: Math.min(10, F.T - 6), ...fit });
    }
  }

  // 5 — drawer runners: fixing pattern of the drawer-system family on the carcass boards beside each box
  if (O.runnerHoles) for (const mv of data.movers || []) {
    if (mv.type !== 'drawer') continue;
    const dsides = prims.filter((p) => p.t === 'box' && p.mover === mv.id && p.role === 'DrawerSide');
    if (!dsides.length) continue;
    const bz = Math.min(...dsides.map((p) => p.min[2]));
    const len = Math.max(...dsides.map((p) => p.size[1]));
    const rn = (HW.RUNNERS || []).find((x) => x.code === spec.runner) || {};
    const NL = rn.nl || [650, 600, 550, 500, 450, 400, 350, 300, 270, 250].find((v) => v <= len + 5) || 250;
    const tpl = runnerTemplate(spec.runner);
    const z = bz + tpl.dz;
    for (const ds of dsides) {
      const dsMin = ds.min[0], dsMax = ds.min[0] + ds.size[0];
      const carrier = live.filter((p) => VERTICAL.has(p.role) && p.ta === 0 && z > p.min[2] && z < p.max[2] && (Math.abs(p.max[0] - dsMin) < 40 || Math.abs(p.min[0] - dsMax) < 40))
        .sort((a, b) => Math.min(Math.abs(a.max[0] - dsMin), Math.abs(a.min[0] - dsMax)) - Math.min(Math.abs(b.max[0] - dsMin), Math.abs(b.min[0] - dsMax)))[0];
      if (!carrier) continue;
      const fx = Math.abs(carrier.max[0] - dsMin) < Math.abs(carrier.min[0] - dsMax) ? carrier.max[0] : carrier.min[0];
      const y0 = carrier.min[1];
      const ys = [...new Set(tpl.ys(NL))].filter((y) => y > 5 && y < carrier.max[1] - carrier.min[1] - 5);
      faceHoles(carrier, 'DRAWER_RUNNER', ys.map((y) => [fx, y0 + y, z]), { depth: Math.min(12, carrier.T - 6), mover: mv.id, nominal: NL, recipe: tpl.id, runner: spec.runner || '', status: tpl.status });
    }
  }

  // 6 — handle holes, from the handle primitives of each moving front
  const handle = (HW.HANDLES || []).find((x) => x.code === spec.handle?.code);
  // 6a — the engine's own handle data on the front (holes / recess in the front's plane, x from its left edge, z from its bottom)
  const fromEngine = new Set();
  if (O.handleHoles) for (const P of live.filter((p) => p.ta === 1 && p.pmin && p.engOps?.some((o) => /^HANDLE_/.test(o.type)))) {
    const outerT = Math.abs(P.min[1] - C[1]) < Math.abs(P.max[1] - C[1]) ? P.max[1] : P.min[1], innerT = outerT === P.max[1] ? P.min[1] : P.max[1];
    const W3 = (x, z, inner) => [P.pmin[0] + x, inner ? innerT : outerT, P.pmin[2] + z];
    for (const o of P.engOps) {
      const meta = { handle: o.handle, cc: o.spacing || 0, source: 'ENGINE_HANDLE_DATA', ...(o.face === 'inner' ? { status: 'VERIFY_HANDLE_TEMPLATE' } : {}) };
      if (o.type === 'HANDLE_DRILL' && o.holes?.length) faceHoles(P, 'HANDLE_DRILL', o.holes.map(([x, z]) => W3(x, z, o.face === 'inner')), { dia: o.dia || 5, depth: o.through ? P.T : Math.min(o.depth || 10, P.T - 6), through: !!o.through, ...meta });
      if (o.type === 'HANDLE_POCKET') {
        const [x, y] = toLocal(P, W3(o.x, o.z, false)), alongX = P.ua === 0, w = alongX ? o.w : o.h, hh = alongX ? o.h : o.w;
        const px = Math.max(5, Math.min(P.L - w - 5, x - w / 2)), py = Math.max(5, Math.min(P.W - hh - 5, y - hh / 2));
        newOp(P, 'POCKET', { face: Math.abs(outerT - P.max[1]) < 0.01 ? 'TOP' : 'BOTTOM', x: px, y: py, w, h: hh, depth: o.depth, strategy: 'RECESSED_PULL', ...meta, status: 'VERIFY_HANDLE_TEMPLATE' });
      }
    }
    if (P.mover) fromEngine.add(P.mover);
  }
  if (O.handleHoles && handle && !spec.handleless?.on) {
    const movers = new Set(prims.filter((p) => p.role === 'Handle' && p.mover && !fromEngine.has(p.mover)).map((p) => p.mover));
    for (const id of movers) {
      const hb = unionBounds(prims.filter((p) => p.role === 'Handle' && p.mover === id).map(primBounds));
      const fronts = live.filter((p) => p.mover === id && (p.role === 'Front' || p.role === 'Frame'));
      if (!hb || !fronts.length) continue;
      const ta = fronts[0].ta, h = ta === 0 ? 1 : 0;
      const c = [0, 1, 2].map((i) => (hb.min[i] + hb.max[i]) / 2);
      const alongH = hb.max[h] - hb.min[h] >= hb.max[2] - hb.min[2];
      const offs = handle.cc > 0 ? [-handle.cc / 2, handle.cc / 2] : [0];
      const front = fronts.find((p) => c[h] >= p.min[h] - 30 && c[h] <= p.max[h] + 30 && c[2] >= p.min[2] - 30 && c[2] <= p.max[2] + 30) || fronts[0];
      const outerT = Math.abs(front.min[ta] - C[ta]) < Math.abs(front.max[ta] - C[ta]) ? front.max[ta] : front.min[ta];
      const innerT = outerT === front.max[ta] ? front.min[ta] : front.max[ta];
      const meta = { handle: handle.code, cc: handle.cc, status: 'VERIFY_HANDLE_TEMPLATE' };
      if (['edge', 'tab'].includes(handle.style)) {
        // profile handle on the front edge: screw pilots on the inner face, 9 mm in from the nearest edge
        const cl = [c[0], c[1], c[2]].map((v, i) => Math.max(front.min[i], Math.min(front.max[i], v)));
        const dTop = front.max[2] - cl[2], dBot = cl[2] - front.min[2], dLo = cl[h] - front.min[h], dHi = front.max[h] - cl[h];
        const m = Math.min(dTop, dBot, dLo, dHi), vert = m === dLo || m === dHi;
        const pts = offs.map((o) => { const w = [0, 0, 0]; w[ta] = innerT; if (vert) { w[h] = m === dLo ? front.min[h] + 9 : front.max[h] - 9; w[2] = cl[2] + o; } else { w[h] = cl[h] + o; w[2] = m === dTop ? front.max[2] - 9 : front.min[2] + 9; } return w; });
        faceHoles(front, 'HANDLE_DRILL', pts, { dia: 3, depth: Math.min(10, front.T - 6), ...meta });
        continue;
      }
      if (handle.style === 'recessed') {
        const [x, y] = toLocal(front, [c[0], c[1], c[2]].map((v, i) => (i === ta ? outerT : v)));
        const along = (handle.length || 96) + 2, across = 26, vAx = front.ua === 2 ? 0 : 1;
        const horizLocal = (vAx === 1) === alongH;  // handle length along local X?
        const w = horizLocal ? along : across, hh = horizLocal ? across : along;
        const px = Math.max(5, Math.min(front.L - w - 5, x - w / 2)), py = Math.max(5, Math.min(front.W - hh - 5, y - hh / 2));
        if (Math.abs(px - (x - w / 2)) > 0.5 || Math.abs(py - (y - hh / 2)) > 0.5) front.notes.push(`${handle.name}: recess kept 5 mm inside the front — check the handle position.`);
        newOp(front, 'POCKET', { face: Math.abs(outerT - front.max[ta]) < 0.01 ? 'TOP' : 'BOTTOM', x: px, y: py, w, h: hh, depth: Math.min(handle.projection || 10, front.T - 5), strategy: 'RECESSED_PULL', ...meta });
        continue;
      }
      const pts = offs.map((o) => { const w = [0, 0, 0]; w[h] = c[h] + (alongH ? o : 0); w[2] = c[2] + (alongH ? 0 : o); w[ta] = outerT; return w; });
      faceHoles(front, 'HANDLE_DRILL', pts, { depth: front.T, through: true, handle: handle.code, cc: handle.cc });
    }
  }

  // 7 — handleless channel notches in the sides (outer contour changes, single source for every output)
  const planned = live.some((p) => p.plan);
  if (O.gola && planned) for (const P of live.filter((p) => p.plan?.length && p.ta === 0)) {
    for (const c of P.plan) {
      // depth is measured from the panel's front edge (min y); z0..z1 is the channel height
      const a = toLocal(P, [P.min[0], P.min[1], Math.max(P.min[2], c.z0)]), b = toLocal(P, [P.min[0], P.min[1] + c.depth, Math.min(P.max[2], c.z1)]);
      const n = { x: r2(Math.min(a[0], b[0])), y: r2(Math.min(a[1], b[1])), w: r2(Math.abs(b[0] - a[0])), h: r2(Math.abs(b[1] - a[1])) };
      if (n.w < 0.5 || n.h < 0.5) continue;
      const touches = [n.x <= 0.01 && 'LEFT', n.x + n.w >= P.L - 0.01 && 'RIGHT', n.y <= 0.01 && 'BOTTOM', n.y + n.h >= P.W - 0.01 && 'TOP'].filter(Boolean);
      const corner = touches.length >= 2 ? `${touches.find((t) => t === 'TOP' || t === 'BOTTOM')}_${touches.find((t) => t === 'LEFT' || t === 'RIGHT')}` : 'EDGE';
      P.notches.push(n);
      newOp(P, 'GOLA_NOTCH', { face: 'TOP', x: n.x, y: n.y, w: n.w, h: n.h, depth: P.T, through: true, corner, channel: c.code || c.kind, radius: c.r || 0, strategy: 'OUTER_PROFILE_NOTCH', source: 'ENGINE_NOTCH_PLAN' });
    }
  } else if (O.gola && spec.handleless?.on && spec.handleless?.notch !== false) {
    const chans = new Map();
    for (const p of prims) if (p.role === 'Profile' && p.t === 'box') { const k = p.code.replace(/-[A-Z]$/, ''); const b = { min: p.min, max: vmax(p) }; chans.set(k, unionBounds([chans.get(k), b])); }
    for (const [k, cbx] of chans) for (const P of live.filter((p) => VERTICAL.has(p.role) && p.ta === 0)) {
      const z0 = Math.max(P.min[2], cbx.min[2] - 1), z1 = Math.min(P.max[2], cbx.max[2] + 1);
      if (z1 - z0 < 2 || Math.abs(cbx.min[1] - P.min[1]) > 30 || cbx.max[0] < P.min[0] - 2 || cbx.min[0] > P.max[0] + 2) continue;
      const nd = Math.max(25, cbx.max[1] - P.min[1] + 1);
      const a = toLocal(P, [P.min[0], P.min[1], z0]), b = toLocal(P, [P.min[0], P.min[1] + nd, z1]);
      const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), hh = Math.abs(b[1] - a[1]);
      const n = { x: r2(x), y: r2(y), w: r2(w), h: r2(hh) };
      const touches = [n.x <= 0.01 && 'LEFT', n.x + n.w >= P.L - 0.01 && 'RIGHT', n.y <= 0.01 && 'BOTTOM', n.y + n.h >= P.W - 0.01 && 'TOP'].filter(Boolean);
      const corner = touches.length >= 2 ? `${touches.find((t) => t === 'TOP' || t === 'BOTTOM')}_${touches.find((t) => t === 'LEFT' || t === 'RIGHT')}` : 'EDGE';
      P.notches.push(n);
      newOp(P, 'GOLA_NOTCH', { face: 'TOP', x: n.x, y: n.y, w: n.w, h: n.h, depth: P.T, through: true, corner, channel: k, strategy: 'OUTER_PROFILE_NOTCH' });
    }
  }

  // 8 — LED slot under wall units
  if (O.led) for (const led of prims.filter((p) => p.role === 'LED' && p.t === 'box')) {
    const P = live.filter((p) => p.role === 'Bottom' && Math.abs(p.min[2] - (led.min[2] + led.size[2])) < 20).sort((a, b) => a.min[2] - b.min[2])[0];
    if (!P) continue;
    const yc = led.min[1] + led.size[1] / 2;
    const a = toLocal(P, [led.min[0], yc, P.min[2]]), b = toLocal(P, [led.min[0] + led.size[0], yc, P.min[2]]);
    const alongX = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
    newOp(P, 'LED_SLOT', alongX ? { face: 'BOTTOM', x: Math.min(a[0], b[0]), y: a[1], axis: 'X', length: r2(Math.abs(b[0] - a[0])), width: 17, depth: 8 }
      : { face: 'BOTTOM', x: a[0], y: Math.min(a[1], b[1]), axis: 'Y', length: r2(Math.abs(b[1] - a[1])), width: 17, depth: 8 });
  }

  // 9 — front decor toolpaths from the front style (the engine marks styled fronts with a "CNC:" note)
  if (O.frontDecor && FR.frontStyle) for (const P of live.filter((p) => p.role === 'Front' && /^CNC:/.test(p.note))) {
    const n0 = P.ops.length;
    frontDecor(P, spec, data, C, O.frontFace);
    // front feature ids: model / style code + hash of the path, so a read-back can check every feature
    for (const op of P.ops.slice(n0)) op.feature = `FRONT-${code50(op.model || op.style || 'STYLE')}-${sha1(`${op.type}|${op.face}|${JSON.stringify(op.points || [op.x, op.y, op.w, op.h])}`).slice(0, 10).toUpperCase()}`;
  }

  for (const P of panels) if (!P.frozen) validatePanel(P);
  const hingeHw = (data.hardware || []).filter((x) => /^HG-/.test(x.code) && x.code !== 'HG-PLATE' && x.code !== 'HG-FOLD').reduce((a, x) => a + x.qty, 0);
  if (hingeHw && cups && hingeHw !== cups) warnings.push(`Hinge cups drilled (${cups}) differ from hinges in the hardware list (${hingeHw}).`);
  return { panels, warnings, stats: { connectors: nConn, cups, joints: joints.length } };
}

/**
 * Router toolpaths of one styled front, same formulas as the cabinet engine's front builder:
 * shaker / raised → panel pocket inside the frame (raised: ring pocket + ball-nose bevel), routed line →
 * closed profile, grooved → V/flute grooves between the strips, shaker+grooves → pocket then grooves on
 * the field, J-pull → grip rebate on the inner face. Decor goes on the outer face.
 */
function frontDecor(P, spec, data, C, faceMode = 'AUTO') {
  const vAx = P.ua === 2 ? 0 : P.va === 2 ? 1 : -1;
  if (vAx < 0) return;
  const hAx = 1 - vAx, dims = [P.L, P.W], w = dims[hAx], h = dims[vAx];
  const outerTop = Math.abs(P.max[P.ta] - C[P.ta]) >= Math.abs(P.min[P.ta] - C[P.ta]);
  // face mode: AUTO / FRONT = the visible face, BACK = the inner face (decor on the back of the front)
  const back = faceMode === 'BACK', outer = outerTop !== back ? 'TOP' : 'BOTTOM';
  const mv = (data.movers || []).find((m) => m.id === P.mover);
  const ovs = spec.overrides?.[P.code] || {};
  const st = FR.frontStyle(ovs.frontStyle || spec.frontStyle), fp = { ...FR.frontParams(spec), ...(ovs.frontParams || {}) };
  const k = mv?.type === 'drawer' && fp.drawers === 'slab' ? 'slab' : st.kind;
  const ft = P.T, maxD = Math.max(1, ft - 6), dep = (v) => Math.max(0.5, Math.min(Number(v) || 0, maxD));
  const fw = Math.min(Number(fp.frame) || 70, w * 0.3, h * 0.3);
  const meta = { style: st.id, status: 'VERIFY_CAM', frontSurface: back ? 'BACK_FACE' : 'FRONT_FACE' };
  const pt = (a, b) => { const p = [0, 0]; p[hAx] = a; p[vAx] = b; return p; };
  const rect = (i) => [pt(i, i), pt(w - i, i), pt(w - i, h - i), pt(i, h - i)];
  const pocket = (i, depth, extra = {}) => { const pts = rect(i); return newOp(P, 'FRONT_POCKET', { face: outer, x: pts[0][0], y: pts[0][1], points: pts, closed: true, strategy: 'POCKET_BOUNDARY', width: 8, tool: 'ENDMILL_8', depth: r2(depth), ...meta, ...extra }); };
  const profile = (i, width, depth, extra = {}) => { const pts = rect(i); return newOp(P, 'FRONT_TOOLPATH', { face: outer, x: pts[0][0], y: pts[0][1], points: pts, closed: true, strategy: 'END_MILL', width: r2(width), depth: r2(depth), ...meta, ...extra }); };
  const grooves = (a0, a1, b0, b1, depth, start = 0) => {
    const g = Math.max(1, Number(fp.groove) || 4), vg = fp.dir !== 'h', span = vg ? a1 - a0 : b1 - b0;
    const nS = Math.min(60, Math.max(2, Math.round(span / Math.max(10, Number(fp.spacing) || 90)))), p = span / nS;
    const tool = g >= 8 ? 'BALL_8' : g >= 6 ? 'BALL_6' : undefined;
    for (let i = 1; i < nS; i++) {
      const s = (vg ? a0 : b0) + i * p, st0 = vg ? pt(s, b0) : pt(a0, s);
      newOp(P, 'V_GROOVE', { face: outer, x: st0[0], y: st0[1], axis: (vg ? vAx : hAx) === 0 ? 'X' : 'Y', length: r2(vg ? b1 - b0 : a1 - a0), width: g, depth: r2(depth), startDepth: r2(start), ...(tool ? { tool } : {}), ...meta });
    }
  };
  if (k === 'shaker' || k === 'raised') {
    if (fw < 15) return;
    const d = dep(fp.recess), b = Math.min(Number(fp.bevel) || 24, (Math.min(w, h) - 2 * fw) / 4);
    if (k === 'raised' && b > 4) {
      pocket(fw, d, { island: rect(fw + b), strategy: 'POCKET_RING' });
      profile(fw + b / 2, b, d * 0.55, { strategy: 'BALL_NOSE', tool: 'BALL_8' });
    } else pocket(fw, d);
  } else if (k === 'line') {
    const g = Math.max(2, Number(fp.groove) || 6), d = dep(fp.grooveDepth);
    if (fw < 12 || w - 2 * (fw + g) < 20 || h - 2 * (fw + g) < 20) return;
    profile(fw + g / 2, g, d);
  } else if (k === 'groove') grooves(0, w, 0, h, dep(fp.grooveDepth));
  else if (k === 'shakerGroove') {
    if (fw < 15) return;
    const d = dep(fp.recess), gd = Math.max(0.5, Math.min(Number(fp.grooveDepth) || 2, maxD - d));
    pocket(fw, d);
    grooves(fw, w - fw, fw, h - fw, d + gd, d);
  } else if (k === 'cnc' && FR.cncModel) {
    const R = cncLayout(FR.cncModel(fp.model), 0, w, 0, h, ft), mm = { ...meta, model: fp.model };
    const poly = (pts) => pts.map(([a, b]) => pt(r2(a), r2(b)));
    if (R.mode === 'grid') {
      for (const f of R.faces) if (f.d > 0.05 && Math.min(f.x1 - f.x0, f.z1 - f.z0) < 3) {
        // narrow groove: one centre-line pass with a V-bit
        const vx = f.x1 - f.x0 < f.z1 - f.z0, cxl = (f.x0 + f.x1) / 2, czl = (f.z0 + f.z1) / 2;
        const pts = poly(vx ? [[cxl, f.z0], [cxl, f.z1]] : [[f.x0, czl], [f.x1, czl]]);
        newOp(P, 'FRONT_TOOLPATH', { face: outer, x: pts[0][0], y: pts[0][1], points: pts, closed: false, strategy: 'V_CARVE', tool: 'VBIT_90', width: r2(Math.min(f.x1 - f.x0, f.z1 - f.z0)), depth: r2(f.d), ...mm });
      } else if (f.d > 0.05) { const pts = poly([[f.x0, f.z0], [f.x1, f.z0], [f.x1, f.z1], [f.x0, f.z1]]); newOp(P, 'FRONT_POCKET', { face: outer, x: pts[0][0], y: pts[0][1], points: pts, closed: true, strategy: 'POCKET_BOUNDARY', width: Math.min(8, f.x1 - f.x0, f.z1 - f.z0), depth: r2(f.d), ...mm }); }
    } else {
      // shaped pocket = the inner edge of the two frame halves
      const L0 = R.halves[0], cx = w / 2, inner = L0.filter(([x, z]) => !((x === 0 || x === cx) && (z === 0 || z === h)));
      const loop = [...inner, ...inner.map(([x, z]) => [2 * cx - x, z]).reverse()];
      const pts = poly(loop.filter((p, i) => !i || Math.hypot(p[0] - loop[i - 1][0], p[1] - loop[i - 1][1]) > 0.3));
      newOp(P, 'FRONT_POCKET', { face: outer, x: pts[0][0], y: pts[0][1], points: pts, closed: true, strategy: 'POCKET_BOUNDARY', shaped: true, width: 8, tool: 'ENDMILL_8', depth: r2(R.dmax), ...mm });
    }
    const motif = R.ops.filter((o) => o.type === 'V_GROOVE' && !/^flutes/.test(o.motif || '')), md = Math.max(0.5, ...motif.map((o) => o.depth || 0));
    for (const ln of R.lines) {
      const q = ln.pts, a = [(q[0][0] + q[3][0]) / 2, (q[0][1] + q[3][1]) / 2], b = [(q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2];
      const sw = r2(Math.hypot(q[0][0] - q[3][0], q[0][1] - q[3][1])), pts = poly([a, b]);
      newOp(P, 'FRONT_TOOLPATH', { face: outer, x: pts[0][0], y: pts[0][1], points: pts, closed: false, strategy: 'V_CARVE', tool: 'VBIT_90', width: sw, startDepth: r2(ln.d), depth: r2(ln.d + md), ...mm });
    }
  } else if (k === 'jpull' && P.core && P.relief?.length) {
    const top = P.core.max[2] < P.max[2] - 1, lp = top ? P.max[2] - P.core.max[2] : P.core.min[2] - P.min[2];
    const skin = Math.min(...P.relief.map((r) => r.max[P.ta] - r.min[P.ta]));
    if (lp < 5) return;
    const a = top ? pt(0, h - lp) : pt(0, 0), b = top ? pt(w, h) : pt(w, lp);
    const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
    newOp(P, 'POCKET', { face: outerTop ? 'BOTTOM' : 'TOP', x, y, w: r2(Math.abs(b[0] - a[0])), h: r2(Math.abs(b[1] - a[1])), depth: r2(ft - skin), strategy: 'J_PULL_GRIP', edgeOpen: top ? 'TOP' : 'BOTTOM', ...meta });
  }
}

/**
 * Validation (0.01 mm tolerance on bounds). Errors: panel size ≤ 0, depth ≤ 0, face depth > T + 0.5 unless
 * through, Ø ≤ 0, holes outside the panel / edge / thickness, groove width or length ≤ 0 or outside, pocket
 * size ≤ 0 or outside, arc radius ≤ 0, path < 2 points or outside, unknown tool, tool wider than the channel
 * (saws excepted). Warnings (op.warnings): custom tool, pocket strategies and contours that need a CAM check.
 */
export function validatePanel(P) {
  const badPanel = !(P.L > 0 && P.W > 0 && P.T > 0);
  for (const op of P.ops) {
    const err = [], warn = [];
    const edge = isEdgeFace(op.face);
    if (badPanel) err.push(`panel size ${P.L} × ${P.W} × ${P.T} is not valid`);
    if (!(op.depth > 0)) err.push('depth must be > 0');
    if (!edge && !op.through && op.depth > P.T + 0.5) err.push(`depth ${op.depth} exceeds thickness ${P.T}`);
    if (op.kind === 'DRILL') {
      if (!(op.dia > 0)) err.push('diameter must be > 0');
      const r = (op.dia || 0) / 2;
      const spanX = edge ? (op.face === 'LEFT' || op.face === 'RIGHT' ? P.W : P.L) : P.L, spanY = edge ? P.T : P.W;
      for (const [x, y] of holesOf(op)) if (x - r < -0.01 || x + r > spanX + 0.01 || y - r < -0.01 || y + r > spanY + 0.01) { err.push(`hole at ${x},${y} outside the ${edge ? 'edge' : 'panel'}`); break; }
    }
    if (op.kind === 'LINE') {
      if (!(op.width > 0) || !(op.length > 0)) err.push('groove width and length must be > 0');
      const ex = op.axis === 'X' ? op.x + op.length : op.x, ey = op.axis === 'Y' ? op.y + op.length : op.y;
      // edge-face slot (biscuit): x along the edge, y in the thickness
      const [sx, sy] = edge ? [op.face === 'LEFT' || op.face === 'RIGHT' ? P.W : P.L, P.T] : [P.L, P.W];
      if (op.x < -0.01 || op.y < -0.01 || ex > sx + 0.01 || ey > sy + 0.01) err.push('groove outside the panel');
      const t = toolById(op.tool);
      if (t && t.kind !== 'SAW' && t.dia > op.width + 0.01) err.push(`tool Ø${t.dia} wider than groove ${op.width}`);
    }
    if (op.kind === 'RECT' && op.type !== 'GOLA_NOTCH') {
      if (!(op.w > 0 && op.h > 0)) err.push('pocket size must be > 0');
      else if (!edge && (op.x < -0.01 || op.y < -0.01 || op.x + op.w > P.L + 0.01 || op.y + op.h > P.W + 0.01)) err.push('pocket outside the panel');
    }
    if (op.kind === 'PATH') {
      const pts = op.points || [];
      if (pts.length < 2) err.push('path needs 2 points');
      else if (pts.some(([x, y]) => x < -0.01 || y < -0.01 || x > P.L + 0.01 || y > P.W + 0.01)) err.push('path outside the panel');
      const t = toolById(op.tool);
      if (t && t.kind !== 'V_BIT' && op.width && t.dia > op.width + 0.01) err.push(`tool Ø${t.dia} wider than path ${op.width}`);
    }
    if (op.kind === 'ARC' && !((op.radius ?? op.r ?? op.width) > 0)) err.push('arc radius must be > 0');
    if (!op.tool) err.push('no tool');
    else if (!toolById(op.tool)) err.push(`unknown tool ${op.tool}`);
    if (op.tool === 'CUSTOM') warn.push('custom tool — set the real machine tool');
    if (op.kind === 'PATH' && /POCKET/.test(op.strategy || '')) warn.push('pocket strategy — check it in your CAM before production');
    if (op.kind === 'CONTOUR') warn.push('contour — check radius compensation and lead-in on the machine');
    op.errors = err;
    if (warn.length) op.warnings = warn; else delete op.warnings;
  }
}

// ------------------------------------------------------------------ whole-project job
/** Auto-plan flags of one unit (CNC workspace → Auto plan) → generator options. Missing flags keep the project setting. */
export const PLAN_FLAGS = [['shelfPins', 'Shelf-pin rows'], ['connector', 'Carcass connectors'], ['hinges', 'Hinge cups'], ['hingePlates', 'Hinge plates'], ['backGroove', 'Back-panel grooves'], ['gola', 'Handleless notches'], ['handleHoles', 'Handle holes'], ['runnerHoles', 'Runner holes'], ['liftHoles', 'Lift fitting holes'], ['led', 'LED slot'], ['frontDecor', 'Front decor'], ['frontFace', 'Front decor face']];
export const planOpts = (plan = {}) => Object.fromEntries(PLAN_FLAGS.map(([k]) => [k, plan[k]]).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const cache = new Map();

/**
 * Build the production job for a model. `buildDef(def, lookup)` comes from js/core/catalog.js (passed in
 * to avoid an import cycle). Every leaf unit (groups flattened) gets a 1-based position.
 */
export function buildJob(model, buildDef, { project = 'Project', machineId, opts = {}, edits = true } = {}) {
  const lookup = (id) => model.definitions.get(id);
  const machine = machineById(machineId);
  const units = [];
  let instId = null;
  const house = houseSettings();
  const visit = (def) => {
    if (!def) return;
    let data, mach, piece = null;
    if (def.kind === 'group') {
      // a group of Board-tool boards is one piece of furniture: its boards are machined together with joints
      piece = isPiece(def, lookup) ? pieceModel(def, lookup, buildDef, house) : null;
      if (!piece) { for (const ch of def.spec?.children || []) visit(lookup(ch.defId)); return; }
      const inPiece = new Set(directBoards(def, lookup).map((b) => b.i));
      (def.spec.children || []).forEach((ch, i) => { if (!inPiece.has(i)) visit(lookup(ch.defId)); });
      data = pieceData(piece);
      const key = `piece|${def.id}|${JSON.stringify(piece.parts)}|${JSON.stringify(piece.joints.map((J) => [J.id, J.type, J.off]))}|${JSON.stringify(house)}`;
      mach = cache.get(key);
      if (!mach) { mach = machinePiece(piece); cache.set(key, mach); if (cache.size > 400) cache.delete(cache.keys().next().value); }
    }
    data ||= buildDef(def, lookup);
    if (!data?.parts?.length) return;
    // a loose shaped board is drawn as a prism: machine it as its bounding board (outline added below)
    if (def.kind === 'panel' && data.prims?.some((p) => p.t === 'prism' && p.code === data.parts[0].code)) data = { ...data, prims: data.prims.map((p) => (p.t === 'prism' ? { ...p, t: 'box' } : p)) };
    // a unit's own auto plan (def.cnc.plan, set in the CNC workspace) overrides the project CNC settings
    const uo = def.cnc?.plan ? { ...opts, ...planOpts(def.cnc.plan) } : opts;
    const key = `${def.kind}|${JSON.stringify(def.spec)}|${JSON.stringify(uo)}`;
    if (!mach) mach = cache.get(key);
    if (!mach) {
      mach = machineUnitData(data, def.kind === 'cabinet' ? def.spec : (def.spec || {}), uo);
      // a loose shaped board (team S outline): outer contour + cut-outs on its panel
      if (def.kind === 'panel' && (def.spec?.outline || data.parts[0]?.shape) && mach.panels[0]) shapeLoosePanel(mach.panels[0], def, data.parts[0]);
      cache.set(key, mach); if (cache.size > 400) cache.delete(cache.keys().next().value);
    }
    const pos = units.length + 1;
    const name = def.name || def.code || def.kind;
    const ids = {};
    for (const part of data.parts) {
      const codes = part.codes || [part.code];
      const base = barcodeBase(project, pos, name, part.code);
      codes.forEach((c, i) => { ids[c] = { barcode: barcodeCopy(base, i + 1), base, copy: i + 1, qty: codes.length, partId: partId(project, pos, c), row: part }; });
    }
    // manual edits stored with the definition (def.cnc) are replayed on a copy of the cached panels
    const ed = edits && def.cnc?.panels && Object.keys(def.cnc.panels).length ? applyEdits(mach.panels, def.cnc) : null;
    units.push({ pos, defId: def.id, instId, kind: def.kind, ...(piece ? { piece: true } : {}), name, label: def.label || name, spec: def.spec, data, panels: ed ? ed.panels : mach.panels, warnings: mach.warnings, stats: mach.stats, ids, size: def.kind === 'cabinet' ? [def.spec.w, def.spec.h, def.spec.d] : null, edits: ed ? { rev: def.cnc.rev || 0, stale: ed.stale, count: ed.count } : null, plan: def.cnc?.plan || null });
  };
  for (const inst of model.instances.values()) { instId = inst.id; visit(lookup(inst.defId)); }
  return { project, machine, generatedAt: new Date().toISOString(), units, opts: { ...DEFAULT_OPTS, ...opts }, production: JSON.parse(JSON.stringify(model.room?.production || {})) };
}

/** Unique machined panels across the job: identical units share their panels (qty = number of units). */
export function panelGroups(job) {
  const map = new Map();
  for (const u of job.units) for (const p of u.panels) {
    const k = `${u.defId}|${p.code}`;
    const g = map.get(k) || map.set(k, { key: k, unit: u, panel: p, units: [] }).get(k);
    g.units.push(u);
  }
  return [...map.values()];
}

export function opCount(job) {
  const by = {};
  let total = 0;
  for (const u of job.units) for (const p of u.panels) for (const op of p.ops) { const n = op.kind === 'DRILL' ? op.count || 1 : 1; by[op.type] = (by[op.type] || 0) + n; total += n; }
  return { by, total };
}
