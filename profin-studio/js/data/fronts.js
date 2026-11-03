// PROFIN front styles. A style = a generator `kind` + a parameter preset; the cabinet spec stores
// `frontStyle` (id) and optional `frontParams` overrides (defaults < style preset < spec overrides).
//
// kinds: slab · shaker (frame + recessed centre) · raised (raised centre field) · groove (V-grooves) ·
// line (routed frame line) · shakerGroove (shaker with grooved centre) · glass (doors become glazed) ·
// frame5 (separate stiles/rails + panel, listed as parts) · jpull (integrated finger lip) ·
// cnc (one of the CNC_MODELS below, chosen with frontParams.model).
// One-piece CNC styles stay a single cut-list part; the routing is written to the part note.

export const FRONT_DEFAULTS = {
  frame: 70,          // frame / stile width
  recess: 5,          // depth of the recessed centre (shaker, raised)
  bevel: 24,          // raised panel: bevel band width
  spacing: 90,        // groove pitch (adapted so grooves are evenly spread)
  groove: 4,          // groove width
  grooveDepth: 3,     // groove depth
  dir: 'v',           // groove direction: 'v' vertical, 'h' horizontal
  lip: 22,            // J-pull lip height
  panelT: 10,         // 5-piece door: centre panel thickness
  drawers: 'same',    // drawer fronts: 'same' style or 'slab'
  glass: 'frame',     // glazed doors: 'frame' (board frame), 'alu' (aluminium frame), 'frameless'
  glassW: 60,         // glazed door frame width
  glassFinish: 'M-BLACK',
};

export const FRONT_STYLES = [
  { id: 'slab', name: 'Slab (flat)', kind: 'slab', group: 'Modern' },
  { id: 'shaker', name: 'Shaker', kind: 'shaker', group: 'Shaker', params: { frame: 70, recess: 5 } },
  { id: 'shaker-slim', name: 'Slim shaker', kind: 'shaker', group: 'Shaker', params: { frame: 35, recess: 4 } },
  { id: 'shaker-wide', name: 'Wide-frame shaker', kind: 'shaker', group: 'Shaker', params: { frame: 95, recess: 6 } },
  { id: 'raised', name: 'Raised panel', kind: 'raised', group: 'Classic', params: { frame: 70, recess: 6, bevel: 26 } },
  { id: 'raised-slim', name: 'Raised panel, slim frame', kind: 'raised', group: 'Classic', params: { frame: 45, recess: 6, bevel: 20 } },
  { id: 'line-frame', name: 'Routed frame line', kind: 'line', group: 'Modern CNC', params: { frame: 60, groove: 6, grooveDepth: 3 } },
  { id: 'line-slim', name: 'Routed frame line, narrow', kind: 'line', group: 'Modern CNC', params: { frame: 35, groove: 4, grooveDepth: 2 } },
  { id: 'vgroove-v', name: 'V-groove, vertical', kind: 'groove', group: 'Grooved', params: { dir: 'v', spacing: 100, groove: 4, grooveDepth: 3 } },
  { id: 'vgroove-h', name: 'V-groove, horizontal', kind: 'groove', group: 'Grooved', params: { dir: 'h', spacing: 100, groove: 4, grooveDepth: 3 } },
  { id: 'fluted', name: 'Fluted (narrow vertical)', kind: 'groove', group: 'Grooved', params: { dir: 'v', spacing: 32, groove: 8, grooveDepth: 3 } },
  { id: 'reeded-h', name: 'Reeded, horizontal', kind: 'groove', group: 'Grooved', params: { dir: 'h', spacing: 40, groove: 8, grooveDepth: 3 } },
  { id: 'shaker-groove', name: 'Shaker with grooved panel', kind: 'shakerGroove', group: 'Combined', params: { frame: 70, recess: 4, dir: 'v', spacing: 60, groove: 4, grooveDepth: 2 } },
  { id: 'framed-glass', name: 'Frame + glass (doors)', kind: 'glass', group: 'Glass', params: { glass: 'frame', glassW: 60 } },
  { id: 'alu-glass', name: 'Aluminium frame + glass (doors)', kind: 'glass', group: 'Glass', params: { glass: 'alu', glassW: 22 } },
  { id: 'frame5', name: 'Frame & panel (5-piece)', kind: 'frame5', group: 'Classic', params: { frame: 70, panelT: 10 } },
  { id: 'jpull', name: 'J-pull integrated edge', kind: 'jpull', group: 'Handleless', params: { lip: 22 } },
];

export const frontStyle = (id) => FRONT_STYLES.find((s) => s.id === id) || FRONT_STYLES[0];
export const frontParams = (S) => ({ ...FRONT_DEFAULTS, ...frontStyle(S.frontStyle).params, ...S.frontParams });

// ---- CNC routed fronts (style kind 'cnc'): a catalogue of PROFIN models, generated from family rules.
// The decoration is routed into the door face; the door body stays one part. Model data:
//   frames [[inset, width, depth]]          concentric rectangular grooves
//   splits [['v'|'h', ratio, width, depth]] division grooves inside the frame area (skipped under a pocket)
//   pocket { shape: rect|archTop|archBoth|cathedral, border, depth, rise }  recessed centre panel
//   motifs [[kind, size|pitch|count, width, depth, onPanel?, margin?]]  kinds: diamond, x, flutesV, flutesH,
//          diagPos, diagNeg, chevronUp, chevronDown, fanTop, archLine
//   margin  distance of split grooves from the edge when there is no frame (default 42)
// Depth limits per front thickness T: grooves ≤ clamp(0.28·T, 0.8, 4), pockets ≤ clamp(0.48·T, 1, 9).
export const CNC_FAMILIES = {
  classic: 'Classic frame', double: 'Double frame', triple: 'Triple frame', shaker: 'Shaker pocket', shakerLine: 'Shaker pocket + line',
  panelV: 'Panels, vertical', panelH: 'Panels, horizontal', grid: 'Panel grid', arch: 'Soft arch', archBoth: 'Double arch', cathedral: 'Cathedral',
  diamond: 'Diamond', cross: 'Cross', linesV: 'Lines, vertical', linesH: 'Lines, horizontal', frameLines: 'Frame + lines', diagonal: 'Diagonal',
  slats: 'Slats', chevron: 'Chevron', combined: 'Combined', drawer: 'Drawer fronts', modern: 'Modern lines', premium: 'Premium',
};
const cnc = [];
const M = (family, name, m) => cnc.push({ id: `C${String(cnc.length + 1).padStart(3, '0')}`, family, name, ...m });
const evenly = (axis, n, w, d) => Array.from({ length: n - 1 }, (_, k) => [axis, (k + 1) / n, w, d]);
for (const w of [3.2, 6]) for (const i of [25, 30, 40, 50, 60, 70, 80, 90]) M('classic', `Frame groove ${i} mm${w > 4 ? ', wide' : ''}`, { frames: [[i, w, w > 4 ? 2.5 : 1.6]] });
for (const [a, b] of [[30, 43], [40, 55], [50, 65], [25, 60], [35, 70]]) for (const w of [3.2, 6]) M('double', `Double frame ${a}/${b}${w > 4 ? ', wide' : ''}`, { frames: [[a, w, 1.4], [b, w * 0.75, 1.8]] });
for (const [a, b, c] of [[25, 40, 55], [30, 50, 70], [20, 35, 90]]) for (const w of [3.2, 5]) M('triple', `Triple frame ${a}/${b}/${c}${w > 4 ? ', wide' : ''}`, { frames: [[a, w, 1.4], [b, w, 1.6], [c, w * 0.8, 1.8]] });
for (const b of [42, 57, 70, 85, 100]) for (const d of [4, 6]) M('shaker', `Shaker pocket ${b} mm, ${d === 6 ? 'deep' : 'shallow'}`, { pocket: { shape: 'rect', border: b, depth: d } });
for (const b of [57, 70, 85, 100, 120]) M('shakerLine', `Shaker ${b} mm + inner line`, { pocket: { shape: 'rect', border: b, depth: 4 }, frames: [[Math.round(b * 0.45), 3.2, 1.4]] });
for (const w of [8, 12]) for (const n of [2, 3, 4]) for (const fr of [0, 1]) M('panelV', `${n} vertical panels${fr ? ' in a frame' : ''}${w > 8 ? ', wide' : ''}`, { frames: fr ? [[30, 3.2, 1.4]] : [], splits: evenly('v', n, w, 1.7) });
for (const w of [8, 12]) for (const n of [2, 3, 4]) for (const fr of [0, 1]) M('panelH', `${n} horizontal panels${fr ? ' in a frame' : ''}${w > 8 ? ', wide' : ''}`, { frames: fr ? [[30, 3.2, 1.4]] : [], splits: evenly('h', n, w, 1.7) });
for (const [nv, nh] of [[2, 2], [2, 3], [3, 3], [2, 4], [3, 2], [4, 4]]) M('grid', `Panel grid ${nv} × ${nh}`, { frames: [[30, 3.2, 1.4]], splits: [...evenly('v', nv, 6, 1.7), ...evenly('h', nh, 6, 1.7)] });
for (const b of [50, 70, 90]) for (const r of [0.15, 0.25]) M('arch', `Soft arch pocket ${b} mm, ${r > 0.2 ? 'high' : 'low'} arch`, { pocket: { shape: 'archTop', border: b, depth: 5, rise: r } });
for (const b of [60, 80]) for (const r of [0.12, 0.2]) M('archBoth', `Double arch ${b} mm, ${r > 0.15 ? 'high' : 'low'}`, { pocket: { shape: 'archBoth', border: b, depth: 5, rise: r } });
for (const b of [60, 80]) for (const r of [0.25, 0.35]) M('cathedral', `Cathedral ${b} mm, ${r > 0.3 ? 'tall' : 'short'} point`, { pocket: { shape: 'cathedral', border: b, depth: 5, rise: r } });
for (const p of [0, 1]) for (const w of [4, 6]) M('diamond', `Diamond${p ? ' on a pocket' : ' in a frame'}${w > 4 ? ', wide' : ''}`, { ...(p ? { pocket: { shape: 'rect', border: 70, depth: 4 } } : { frames: [[35, 3.2, 1.4]] }), motifs: [['diamond', 0, w, 1.6, !!p]] });
for (const p of [0, 1]) for (const w of [4, 6]) M('cross', `Cross${p ? ' on a pocket' : ' in a frame'}${w > 4 ? ', wide' : ''}`, { ...(p ? { pocket: { shape: 'rect', border: 70, depth: 4 } } : { frames: [[35, 3.2, 1.4]] }), motifs: [['x', 0, w, 1.6, !!p]] });
for (const w of [4, 8]) for (const p of [30, 40, 60, 80, 100, 120]) M('linesV', `Vertical lines, pitch ${p}${w > 4 ? ', wide' : ''}`, { motifs: [['flutesV', p, w, 2.5]] });
for (const w of [4, 8]) for (const p of [30, 40, 60, 80, 100, 120]) M('linesH', `Horizontal lines, pitch ${p}${w > 4 ? ', wide' : ''}`, { motifs: [['flutesH', p, w, 2.5]] });
for (const d of ['V', 'H']) for (const p of [40, 60, 80, 100]) M('frameLines', `Frame + ${d === 'V' ? 'vertical' : 'horizontal'} lines, pitch ${p}`, { frames: [[30, 3.2, 1.4]], motifs: [[`flutes${d}`, p, 4, 2, false, 45]] });
for (const d of ['Pos', 'Neg']) for (const p of [50, 80, 110]) M('diagonal', `Diagonal lines, ${d === 'Pos' ? 'rising' : 'falling'}, pitch ${p}`, { frames: [[30, 3.2, 1.4]], motifs: [[`diag${d}`, p, 4, 1.6]] });
for (const p of [24, 32, 40]) for (const w of [12, 18]) M('slats', `Slats ${w} mm, pitch ${p + w}`, { motifs: [['flutesV', p + w, w, 3]] });
for (const d of ['Up', 'Down']) for (const n of [3, 5, 7]) M('chevron', `Chevron ${d === 'Up' ? 'up' : 'down'}, ${n} lines`, { frames: [[30, 3.2, 1.4]], motifs: [[`chevron${d}`, n, 4, 1.6]] });
M('combined', 'Frame + centre split + diamond', { frames: [[30, 3.2, 1.4]], splits: [['h', 0.5, 8, 1.7]], motifs: [['diamond', 0, 4, 1.4]] });
M('combined', 'Double frame + vertical split', { frames: [[30, 3.2, 1.4], [45, 2.4, 1.8]], splits: [['v', 0.5, 6, 1.7]] });
M('combined', 'Double frame + horizontal split', { frames: [[30, 3.2, 1.4], [45, 2.4, 1.8]], splits: [['h', 0.5, 6, 1.7]] });
M('combined', 'Frame + upper third split', { frames: [[35, 3.2, 1.4]], splits: [['h', 0.67, 8, 1.7]] });
M('combined', 'Frame + lower third split', { frames: [[35, 3.2, 1.4]], splits: [['h', 0.33, 8, 1.7]] });
M('combined', 'Pocket + vertical lines', { pocket: { shape: 'rect', border: 70, depth: 4 }, motifs: [['flutesV', 40, 4, 1.6, true]] });
M('combined', 'Pocket + horizontal lines', { pocket: { shape: 'rect', border: 70, depth: 4 }, motifs: [['flutesH', 40, 4, 1.6, true]] });
M('combined', 'Arch + fan', { pocket: { shape: 'archTop', border: 70, depth: 5, rise: 0.22 }, motifs: [['fanTop', 7, 4, 1.4, true]] });
for (const i of [20, 30, 40]) M('drawer', `Drawer frame ${i} mm`, { frames: [[i, 3.2, 1.4]] });
for (const r of [0.25, 0.5, 0.75]) M('drawer', `Drawer line at ${Math.round(r * 100)} %`, { splits: [['h', r, 6, 1.7]], margin: 20 });
M('drawer', 'Drawer double line', { splits: [['h', 0.35, 4, 1.4], ['h', 0.65, 4, 1.4]], margin: 20 });
M('drawer', 'Drawer pocket', { pocket: { shape: 'rect', border: 30, depth: 3 } });
for (const r of [0.1, 0.15, 0.85, 0.9]) M('modern', `Edge line ${r < 0.5 ? 'left' : 'right'} ${Math.round(Math.min(r, 1 - r) * 100)} %`, { splits: [['v', r, 6, 2]], margin: 0 });
for (const r of [0.1, 0.9]) M('modern', `Edge line ${r < 0.5 ? 'bottom' : 'top'}`, { splits: [['h', r, 6, 2]], margin: 0 });
M('modern', 'Corner L lines', { splits: [['v', 0.12, 6, 2], ['h', 0.88, 6, 2]], margin: 0 });
M('modern', 'Twin vertical lines', { splits: [['v', 0.42, 4, 2], ['v', 0.58, 4, 2]], margin: 0 });
M('modern', 'Twin horizontal lines', { splits: [['h', 0.42, 4, 2], ['h', 0.58, 4, 2]], margin: 0 });
M('modern', 'Off-centre frame', { frames: [[20, 4, 2]], splits: [['h', 0.8, 4, 2]] });
for (const b of [60, 80]) {
  M('premium', `Premium pocket ${b} + frame line`, { pocket: { shape: 'rect', border: b, depth: 5 }, frames: [[Math.round(b * 0.4), 3.2, 1.4]] });
  M('premium', `Premium arch ${b} + arch line`, { pocket: { shape: 'archTop', border: b, depth: 5, rise: 0.2 }, motifs: [['archLine', b * 0.45, 3.2, 1.4]] });
  M('premium', `Premium pocket ${b} + diamond`, { pocket: { shape: 'rect', border: b, depth: 5 }, motifs: [['diamond', 0, 4, 1.4, true]] });
  M('premium', `Premium pocket ${b} + cross`, { pocket: { shape: 'rect', border: b, depth: 5 }, motifs: [['x', 0, 4, 1.4, true]] });
  M('premium', `Premium cathedral ${b} + arch line`, { pocket: { shape: 'cathedral', border: b, depth: 5, rise: 0.3 }, motifs: [['archLine', b * 0.45, 3.2, 1.4]] });
}
export const CNC_MODELS = cnc;
export const cncModel = (id) => CNC_MODELS.find((m) => m.id === id) || CNC_MODELS[0];
FRONT_STYLES.push({ id: 'cnc', name: 'CNC routed model', kind: 'cnc', group: 'CNC', params: { model: 'C001' } });
