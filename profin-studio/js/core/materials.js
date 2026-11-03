// PROFIN material library. Boards (carcass, fronts, backs, worktops, glass) appear in the
// cut list; finishes (metals, appliances, room) are visual only.
//
// Appearance fields drive both the viewport and the path tracer:
//   color, roughness, metalness, tex (procedural texture type), clearcoat, transmission, ior

import { SUPPLIERS } from '../data/board-library.js';

const SHEET = { sheetL: 2800, sheetW: 2070 };

export const BOARDS = [
  // carcass boards
  { code: 'C-WHITE', group: 'Carcass', name: 'White melamine', t: 18, color: '#F2F2EF', roughness: 0.55, grain: false, ...SHEET },
  { code: 'C-GREY', group: 'Carcass', name: 'Light grey melamine', t: 18, color: '#C9C8C4', roughness: 0.55, grain: false, ...SHEET },
  { code: 'C-ANTH', group: 'Carcass', name: 'Anthracite melamine', t: 18, color: '#47494C', roughness: 0.55, grain: false, ...SHEET },
  { code: 'C-OAK', group: 'Carcass', name: 'Natural oak melamine', t: 18, color: '#C49A6C', roughness: 0.6, tex: 'wood', grain: true, ...SHEET },
  { code: 'C-WALNUT', group: 'Carcass', name: 'Walnut melamine', t: 18, color: '#7A5638', roughness: 0.6, tex: 'wood', grain: true, ...SHEET },
  { code: 'C-DRAWER', group: 'Carcass', name: 'Drawer board 16 mm', t: 16, color: '#EFEFEA', roughness: 0.6, grain: false, ...SHEET },
  // fronts
  { code: 'F-WHITE', group: 'Fronts', name: 'Matt white', t: 18, color: '#F5F5F2', roughness: 0.5, grain: false, ...SHEET },
  { code: 'F-GLOSS', group: 'Fronts', name: 'Gloss white lacquer', t: 18, color: '#FAFAF8', roughness: 0.08, clearcoat: 1, grain: false, ...SHEET },
  { code: 'F-CASH', group: 'Fronts', name: 'Cashmere matt', t: 18, color: '#CDBDA9', roughness: 0.5, grain: false, ...SHEET },
  { code: 'F-SAGE', group: 'Fronts', name: 'Sage green matt', t: 18, color: '#8E9C85', roughness: 0.5, grain: false, ...SHEET },
  { code: 'F-OLIVE', group: 'Fronts', name: 'Olive green', t: 18, color: '#6B6E4E', roughness: 0.48, grain: false, ...SHEET },
  { code: 'F-NAVY', group: 'Fronts', name: 'Navy blue', t: 18, color: '#2D3A52', roughness: 0.45, grain: false, ...SHEET },
  { code: 'F-TERRA', group: 'Fronts', name: 'Terracotta', t: 18, color: '#B4694A', roughness: 0.5, grain: false, ...SHEET },
  { code: 'F-GREY', group: 'Fronts', name: 'Stone grey', t: 18, color: '#9A9894', roughness: 0.5, grain: false, ...SHEET },
  { code: 'F-BLACK', group: 'Fronts', name: 'Matt black', t: 18, color: '#232323', roughness: 0.55, grain: false, ...SHEET },
  { code: 'F-OAK', group: 'Fronts', name: 'Natural oak veneer', t: 18, color: '#C79E6E', roughness: 0.55, tex: 'wood', grain: true, ...SHEET },
  { code: 'F-SMOKED', group: 'Fronts', name: 'Smoked oak veneer', t: 18, color: '#7C5E42', roughness: 0.55, tex: 'wood', grain: true, ...SHEET },
  { code: 'F-WALNUT', group: 'Fronts', name: 'Walnut veneer', t: 18, color: '#6E4B31', roughness: 0.5, tex: 'wood', grain: true, ...SHEET },
  { code: 'F-FENIX', group: 'Fronts', name: 'Super-matt anti-fingerprint grey', t: 18, color: '#6F7174', roughness: 0.75, grain: false, ...SHEET },
  // backs
  { code: 'B-WHITE', group: 'Backs', name: 'White HDF 4 mm', t: 4, color: '#EDEDE9', roughness: 0.7, grain: false, ...SHEET },
  { code: 'B-ANTH', group: 'Backs', name: 'Anthracite HDF 4 mm', t: 4, color: '#4A4C4F', roughness: 0.7, grain: false, ...SHEET },
  // worktops
  { code: 'W-QUARTZ', group: 'Worktops', name: 'White quartz', t: 30, color: '#EEEDE8', roughness: 0.18, tex: 'concrete', clearcoat: 0.4, sheetL: 3050, sheetW: 1440 },
  { code: 'W-MARBLE', group: 'Worktops', name: 'Calacatta marble', t: 20, color: '#F2F0EB', roughness: 0.12, tex: 'marble', clearcoat: 0.6, sheetL: 3000, sheetW: 1500 },
  { code: 'W-GRANITE', group: 'Worktops', name: 'Black granite', t: 30, color: '#232326', roughness: 0.2, tex: 'granite', clearcoat: 0.5, sheetL: 3000, sheetW: 1500 },
  { code: 'W-OAK', group: 'Worktops', name: 'Solid oak', t: 40, color: '#B98C5B', roughness: 0.45, tex: 'wood', grain: true, sheetL: 4100, sheetW: 900 },
  { code: 'W-CONCRETE', group: 'Worktops', name: 'Concrete look', t: 38, color: '#A2A09B', roughness: 0.7, tex: 'concrete', sheetL: 4100, sheetW: 900 },
  { code: 'W-TERRAZZO', group: 'Worktops', name: 'Light terrazzo', t: 20, color: '#E6E1D8', roughness: 0.25, tex: 'granite', clearcoat: 0.3, sheetL: 3000, sheetW: 1500 },
  // glass
  { code: 'G-CLEAR', group: 'Glass', name: 'Clear glass', t: 4, color: '#FFFFFF', roughness: 0.02, transmission: 1, ior: 1.5, grain: false, sheetL: 3210, sheetW: 2250 },
  { code: 'G-FROST', group: 'Glass', name: 'Frosted glass', t: 4, color: '#F4FAFB', roughness: 0.35, transmission: 1, ior: 1.5, grain: false, sheetL: 3210, sheetW: 2250 },
  { code: 'G-SMOKE', group: 'Glass', name: 'Smoked glass', t: 4, color: '#7D858C', roughness: 0.03, transmission: 0.9, ior: 1.5, grain: false, sheetL: 3210, sheetW: 2250 },
  { code: 'G-BRONZE', group: 'Glass', name: 'Bronze glass', t: 4, color: '#B08A68', roughness: 0.03, transmission: 0.9, ior: 1.5, grain: false, sheetL: 3210, sheetW: 2250 },
];

export const FINISHES = {
  'M-STEEL': { group: 'Metals', name: 'Brushed stainless', color: '#B9BCC0', metalness: 1, roughness: 0.3, tex: 'brushed' },
  'M-BLACK': { group: 'Metals', name: 'Matt black metal', color: '#1C1C1C', metalness: 0.5, roughness: 0.5 },
  'M-CHROME': { group: 'Metals', name: 'Polished chrome', color: '#E6E8EA', metalness: 1, roughness: 0.06 },
  'M-BRASS': { group: 'Metals', name: 'Brushed brass', color: '#C7A35E', metalness: 1, roughness: 0.28, tex: 'brushed' },
  'M-BRONZE': { group: 'Metals', name: 'Dark bronze', color: '#7E5A39', metalness: 1, roughness: 0.35 },
  'M-ALU': { group: 'Metals', name: 'Natural aluminium', color: '#C9CCCF', metalness: 1, roughness: 0.32 },
  'M-COPPER': { group: 'Metals', name: 'Copper', color: '#C07A50', metalness: 1, roughness: 0.25 },
  // anodised / powder-coated aluminium for handleless channels (and handles)
  'M-ANTH': { group: 'Metals', name: 'Anthracite aluminium', color: '#3E4044', metalness: 0.6, roughness: 0.4 },
  'M-WHITE': { group: 'Metals', name: 'White powder-coated aluminium', color: '#EDEDEA', metalness: 0.2, roughness: 0.45 },
  'M-CHAMP': { group: 'Metals', name: 'Champagne anodised aluminium', color: '#CDB892', metalness: 1, roughness: 0.3 },
  'M-GOLD': { group: 'Metals', name: 'Gold anodised aluminium', color: '#C9A44A', metalness: 1, roughness: 0.25 },
  'P-BLACK': { group: 'Plastics', name: 'Black plastic', color: '#262626', metalness: 0, roughness: 0.65 },
  'P-WHITE': { group: 'Plastics', name: 'White plastic', color: '#F4F4F2', metalness: 0, roughness: 0.45 },
  'A-GLASS': { group: 'Appliances', name: 'Black ceramic glass', color: '#0D0E10', metalness: 0.1, roughness: 0.05, clearcoat: 1 },
  'A-STEEL': { group: 'Appliances', name: 'Appliance stainless', color: '#C3C6CA', metalness: 1, roughness: 0.25, tex: 'brushed' },
  'A-INNER': { group: 'Appliances', name: 'Appliance interior', color: '#2C2F33', metalness: 0.3, roughness: 0.6 },
  'A-WHITE': { group: 'Appliances', name: 'Appliance white', color: '#F3F3F1', metalness: 0, roughness: 0.3 },
  'A-ZONE': { group: 'Appliances', name: 'Cooking zone print', color: '#55585E', metalness: 0.1, roughness: 0.3 },
  'A-DISPLAY': { group: 'Appliances', name: 'Display', color: '#0A0B0C', metalness: 0, roughness: 0.1, emissive: '#2A6BD8', emissiveIntensity: 0.6 },
  'S-STEEL': { group: 'Sinks', name: 'Stainless sink', color: '#BDC1C5', metalness: 1, roughness: 0.22, tex: 'brushed' },
  'S-GRANITE': { group: 'Sinks', name: 'Granite composite', color: '#2A2A2C', metalness: 0, roughness: 0.55, tex: 'granite' },
  'S-CERAMIC': { group: 'Sinks', name: 'Ceramic', color: '#F7F7F5', metalness: 0, roughness: 0.1, clearcoat: 1 },
  'S-DRAIN': { group: 'Sinks', name: 'Drain', color: '#7E8287', metalness: 1, roughness: 0.3 },
  'D-WOOD': { group: 'Decor', name: 'Oiled wood', color: '#A97C50', metalness: 0, roughness: 0.6, tex: 'wood' },
  'D-FABRIC': { group: 'Decor', name: 'Grey fabric', color: '#77736D', metalness: 0, roughness: 0.95, tex: 'fabric' },
  'D-LEATHER': { group: 'Decor', name: 'Tan leather', color: '#9A6440', metalness: 0, roughness: 0.55 },
  'D-CERAMIC': { group: 'Decor', name: 'Glazed ceramic', color: '#F2EFE9', metalness: 0, roughness: 0.15, clearcoat: 1 },
  'D-PLANT': { group: 'Decor', name: 'Leaves', color: '#4C7A36', metalness: 0, roughness: 0.6 },
  'D-SOIL': { group: 'Decor', name: 'Soil', color: '#3A2C22', metalness: 0, roughness: 1 },
  'D-RED': { group: 'Decor', name: 'Red fruit', color: '#B5302A', metalness: 0, roughness: 0.35 },
  'D-YELLOW': { group: 'Decor', name: 'Yellow fruit', color: '#E2C13A', metalness: 0, roughness: 0.4 },
  'D-ORANGE': { group: 'Decor', name: 'Orange fruit', color: '#E0882D', metalness: 0, roughness: 0.55 },
  'D-GREEN': { group: 'Decor', name: 'Green fruit', color: '#86A93A', metalness: 0, roughness: 0.4 },
  'L-WARM': { group: 'Lights', name: 'Warm light 2700K', color: '#FFE2B8', metalness: 0, roughness: 0.5, emissive: '#FFD49A', emissiveIntensity: 6 },
  'L-SHADE': { group: 'Lights', name: 'Lamp shade', color: '#1E1E1E', metalness: 0.4, roughness: 0.45 },
  // room surfaces
  'R-PAINT-WHITE': { group: 'Walls', name: 'Warm white paint', color: '#EEEAE3', metalness: 0, roughness: 0.92 },
  'R-PAINT-GREIGE': { group: 'Walls', name: 'Greige paint', color: '#D3CBBE', metalness: 0, roughness: 0.92 },
  'R-PAINT-SAGE': { group: 'Walls', name: 'Pale sage paint', color: '#C9D0C1', metalness: 0, roughness: 0.92 },
  'R-PAINT-BLUE': { group: 'Walls', name: 'Dusty blue paint', color: '#AEB9C4', metalness: 0, roughness: 0.92 },
  'R-PAINT-DARK': { group: 'Walls', name: 'Charcoal paint', color: '#4A4B4D', metalness: 0, roughness: 0.92 },
  'R-TILE-WHITE': { group: 'Walls', name: 'White wall tiles', color: '#F1F0EC', metalness: 0, roughness: 0.2, tex: 'tiles' },
  'R-FLOOR-OAK': { group: 'Floors', name: 'Oak parquet', color: '#C29A6B', metalness: 0, roughness: 0.5, tex: 'parquet' },
  'R-FLOOR-DARK': { group: 'Floors', name: 'Dark oak parquet', color: '#6F5139', metalness: 0, roughness: 0.5, tex: 'parquet' },
  'R-FLOOR-TILE': { group: 'Floors', name: 'Light stone tiles', color: '#D8D2C8', metalness: 0, roughness: 0.35, tex: 'tiles' },
  'R-FLOOR-GREY': { group: 'Floors', name: 'Grey tiles', color: '#8F8E8B', metalness: 0, roughness: 0.4, tex: 'tiles' },
  'R-FLOOR-CONC': { group: 'Floors', name: 'Polished concrete', color: '#A9A7A2', metalness: 0, roughness: 0.3, tex: 'concrete' },
  'R-CEILING': { group: 'Walls', name: 'Ceiling white', color: '#F6F5F2', metalness: 0, roughness: 0.95 },
  'R-FRAME': { group: 'Walls', name: 'Window frame', color: '#3A3C3F', metalness: 0.3, roughness: 0.5 },
  'R-DOOR': { group: 'Walls', name: 'Interior door', color: '#EFEDE8', metalness: 0, roughness: 0.45 },
};

// Base colours: ten plain decors that are always there (they cannot be deleted or renamed) and can be
// used for any board role — carcass, fronts, fillers, drawer boxes.
export const BASE_COLOURS = [
  ['BC-WHITE', 'Pure white', '#FFFFFF'], ['BC-SOFTWHITE', 'Soft white', '#F2F0EB'], ['BC-CREAM', 'Cream', '#EDE3CF'], ['BC-SAND', 'Sand beige', '#D8C8AE'], ['BC-LIGHTGREY', 'Light grey', '#CFCFCB'],
  ['BC-STONE', 'Stone grey', '#9C9A94'], ['BC-GRAPHITE', 'Graphite', '#4A4C50'], ['BC-BLACK', 'Deep black', '#1E1F21'], ['BC-BLUE', 'Pigeon blue', '#6C7F93'], ['BC-GREEN', 'Fir green', '#4F6352'],
].map(([code, name, color]) => ({ code, group: 'Base colours', name, t: 18, color, roughness: 0.55, grain: false, base: true, ...SHEET }));
export const isProtected = (code) => BASE_COLOURS.some((b) => b.code === code);

// Supplier board library (js/data/board-library.js): code L-<supplier>-<id>, photo served from
// library/boards/. Too many to list everywhere, so pickers show only the decors this project uses
// (noteLibraryUse); appearance / board / materialName resolve every code.
export const LIBRARY_GROUP = 'Supplier boards';
export const LIBRARY = SUPPLIERS.flatMap((S) => S.items.map(([id, name, color, plain, gloss]) => ({
  code: `L-${S.id}-${id}`, group: S.uses[0], uses: S.uses, supplier: S.id, supplierName: S.name, kind: S.kind, name: name.startsWith(S.name.split(' ')[0]) ? name : `${S.name} ${name}`, decor: name,
  t: S.t, color, roughness: gloss ? 0.08 : S.rough, ...(gloss || S.clearcoat ? { clearcoat: gloss ? 1 : S.clearcoat } : {}), grain: !plain && S.uses.includes('Carcass'),
  ...(plain ? {} : { image: `library/boards/${S.id}/${id}.jpg`, thumb: `library/boards/${S.id}/t/${id}.jpg`, mm: S.mm }),
  sheetL: S.sheet?.[0] ?? SHEET.sheetL, sheetW: S.sheet?.[1] ?? SHEET.sheetW, lib: true,
})));
const usedLibrary = new Set();
/** Make a library decor show up in the material pickers (it is used, or was just picked). */
export function noteLibraryUse(...codes) { for (const c of codes) if (BY_CODE.get(c)?.lib) usedLibrary.add(c); }
export const usedLibraryBoards = () => [...usedLibrary].map((c) => BY_CODE.get(c));
const BY_CODE = new Map([...BOARDS, ...BASE_COLOURS, ...LIBRARY].map((m) => [m.code, m]));

// User-imported materials live in the project (model.materials); the app points us at them.
// Board groups (Carcass/Fronts/Worktops) behave like boards; Walls/Floors like finishes.
export const CUSTOM_GROUPS = ['Fronts', 'Carcass', 'Worktops', 'Walls', 'Floors'];
const BOARD_GROUPS = ['Fronts', 'Carcass', 'Worktops'];
let customSource = () => [];
export function setCustomSource(fn) { customSource = fn; }
const custom = (code) => (code?.startsWith('U-') ? customSource().find((m) => m.code === code) : null);
const customBoards = () => customSource().filter((m) => BOARD_GROUPS.includes(m.group)).map((m) => ({ sheetL: 2800, sheetW: 2070, grain: true, ...m }));

export const board = (code) => BY_CODE.get(code) || customBoards().find((m) => m.code === code);
const withBase = (groups) => groups.includes('Carcass') || groups.includes('Fronts') || groups.includes('Base colours');
export const boardsIn = (...groups) => [...BOARDS, ...customBoards(), ...usedLibraryBoards(), ...(withBase(groups) ? BASE_COLOURS : [])].filter((b) => b.base || groups.includes(b.group) || b.uses?.some((g) => groups.includes(g)));
export const allBoards = () => [...BOARDS, ...customBoards(), ...usedLibraryBoards().filter((b) => b.group !== 'Floors'), ...BASE_COLOURS];

/** Appearance of any material key (board code, finish key, user material or #hex). */
export function appearance(key) {
  if (!key) return { color: '#cccccc', roughness: 0.8, metalness: 0 };
  if (key.startsWith('#')) return { color: key, roughness: 0.7, metalness: 0 };
  const f = FINISHES[key];
  if (f) return f;
  const b = BY_CODE.get(key);
  if (b) return { metalness: 0, ...b };
  const u = custom(key);
  if (u) return { metalness: 0, roughness: u.roughness ?? 0.55, color: u.color, image: u.image, mm: u.mm, code: u.code };
  return { color: '#cccccc', roughness: 0.8, metalness: 0 };
}

export function materialName(key) {
  if (!key) return '—';
  return BY_CODE.get(key)?.name || FINISHES[key]?.name || custom(key)?.name || key;
}

/** Palette groups for the Paint tool. */
export function paletteGroups() {
  const groups = new Map();
  const mine = customSource();
  if (mine.length) groups.set('My materials', mine.map((m) => ({ key: m.code, ...m, mine: true })));
  for (const b of [...BASE_COLOURS, ...BOARDS]) (groups.get(b.group) || groups.set(b.group, []).get(b.group)).push({ key: b.code, ...b });
  for (const [k, f] of Object.entries(FINISHES)) {
    if (['Appliances', 'Sinks', 'Decor', 'Lights'].includes(f.group)) continue;
    (groups.get(f.group) || groups.set(f.group, []).get(f.group)).push({ key: k, ...f });
  }
  for (const m of mine) if (m.swatch && groups.has(m.group)) groups.get(m.group).push({ key: m.code, ...m, mine: true }); // swatch materials also show under their use
  return groups;
}

// ---------------------------------------------------------------- production classification (CAB-007)
// The physical board class and thickness of a part, kept apart from its visual decor. With the
// project's industrial classification on, the role profile decides (carcass = melamine-faced
// chipboard 18, fronts = MDF 18, backs = HDF 3, …); otherwise the class follows from the board.
export const PROD_CLASSES = [
  ['chipboard', 'Melamine-faced chipboard'], ['mdf', 'MDF'], ['mdfCoated', 'Coated MDF'], ['acrylic', 'Acrylic-faced MDF'], ['veneer', 'Veneered board'], ['plywood', 'Plywood'],
  ['hdf', 'HDF'], ['pvc', 'PVC plinth'], ['alu', 'Aluminium profile'], ['glass', 'Glass'], ['stone', 'Stone / quartz'], ['solid', 'Solid wood'],
];
export const CLASS_ROLES = [
  ['body', 'Carcass', [16, 18, 19, 25]], ['front', 'Fronts', [16, 18, 19, 20, 22]], ['back', 'Backs', [3, 4, 8, 18]], ['drawer', 'Drawer boxes', [12, 15, 16, 18]],
  ['plinth', 'Kickboards & plinths', [16, 18]], ['filler', 'Fillers & end panels', [16, 18, 19]], ['frame', 'Glass door frames', [20, 22]], ['worktop', 'Worktops', [12, 20, 30, 38, 40]],
];
export const INDUSTRIAL_CLASSES = { body: { cls: 'chipboard', t: 18 }, front: { cls: 'mdf', t: 18 }, back: { cls: 'hdf', t: 3 }, drawer: { cls: 'chipboard', t: 16 }, plinth: { cls: 'pvc', t: 16 }, filler: { cls: 'chipboard', t: 18 }, frame: { cls: 'alu', t: 22 }, worktop: { cls: '', t: 0 } };
export const className = (id) => PROD_CLASSES.find(([k]) => k === id)?.[1] || id || '—';
/** Classification role of a part role. */
export function classRole(role) {
  if (role === 'Front' || role === 'Frame') return 'front';
  if (role === 'Back') return 'back';
  if (/^Drawer/.test(role || '')) return 'drawer';
  if (role === 'Kick' || role === 'Plinth') return 'plinth';
  if (role === 'EndPanel' || role === 'Filler') return 'filler';
  if (role === 'GlassFrame') return 'frame';
  if (role === 'Worktop' || role === 'Splashback') return 'worktop';
  return 'body';
}
/** Class a board belongs to by itself (design mode). */
export function boardClass(code) {
  const b = board(code) || BY_CODE.get(code);
  if (!b) return FINISHES[code]?.group === 'Metals' ? 'alu' : '';
  if (b.kind === 'Decor boards') return 'chipboard'; // supplier melamine decors, also when used as fronts
  if (b.group === 'Backs') return 'hdf';
  if (b.group === 'Glass') return 'glass';
  if (b.group === 'Worktops') return b.tex === 'wood' ? 'solid' : 'stone';
  if (b.group === 'Fronts') return b.tex === 'wood' ? 'veneer' : b.clearcoat ? 'acrylic' : 'mdfCoated';
  return 'chipboard';
}
let classSource = () => null;
/** The app points this at the project's classification ({ on, roles: { body: { cls, t } … } }). */
export function setClassSource(fn) { classSource = fn; }
/** Production class + thickness of a part: { role, cls, name, t, industrial }. */
export function productionClass(role, code, T) {
  const k = classRole(role), P = classSource();
  if (P?.on) { const r = { ...INDUSTRIAL_CLASSES[k], ...(P.roles?.[k] || {}) }; if (r.cls) return { role: k, cls: r.cls, name: className(r.cls), t: +r.t || T, industrial: true }; }
  const c = boardClass(code);
  return { role: k, cls: c, name: className(c), t: T, industrial: false };
}

// ---------------------------------------------------------------- texture mapping per role (CAB2-027 / UI-10)
// spec.texMap[role] = { dir: 'auto' | 'h' | 'v', mode: 'real' | 'stretch', scale: 0.25–3 }:
// grain / photo upright along the longer side (auto), horizontal or vertical; real size (scaled) or
// one picture stretched over each face.
export const TEX_ROLES = [['body', 'Carcass'], ['front', 'Fronts'], ['back', 'Backs'], ['drawer', 'Drawer boxes'], ['kick', 'Kickboards'], ['worktop', 'Worktops']];
export function texRole(role) {
  if (['Front', 'EndPanel', 'Frame', 'Filler'].includes(role)) return 'front';
  if (role === 'Back') return 'back';
  if (/^Drawer/.test(role || '')) return 'drawer';
  if (role === 'Kick' || role === 'Plinth') return 'kick';
  if (role === 'Worktop' || role === 'Splashback') return 'worktop';
  return 'body';
}
/** Mapping for a primitive of a unit, or null for the default (auto, real size, 100 %). */
export function texMapFor(spec, prim) {
  const m = spec?.texMap?.[texRole(prim?.role)];
  if (!m) return null;
  const dir = m.dir === 'h' || m.dir === 'v' ? m.dir : 'auto', mode = m.mode === 'stretch' ? 'stretch' : 'real', scale = Math.min(3, Math.max(0.25, Number(m.scale) || 1));
  return dir === 'auto' && mode === 'real' && scale === 1 ? null : { dir, mode, scale };
}
export const texMapLabel = (m) => (m ? `${{ auto: 'Auto', h: 'Horizontal', v: 'Vertical' }[m.dir || 'auto']} • ${m.mode === 'stretch' ? 'Stretch' : 'Real size'} • ${Math.round((Number(m.scale) || 1) * 100)} %` : 'Auto • Real size • 100 %');

// Whole-kitchen style presets (one click).
export const STYLES = [
  { id: 'nordic', name: 'Nordic oak', front: 'F-OAK', body: 'C-WHITE', worktop: 'W-QUARTZ', handle: 'PH-F80', finish: 'M-BLACK', gola: false, walls: 'R-PAINT-WHITE', floor: 'R-FLOOR-OAK' },
  { id: 'minimal', name: 'Minimal white handleless', front: 'F-GLOSS', body: 'C-WHITE', worktop: 'W-MARBLE', handle: 'none', finish: 'M-ALU', gola: true, walls: 'R-PAINT-WHITE', floor: 'R-FLOOR-TILE' },
  { id: 'sage', name: 'Sage & brass', front: 'F-SAGE', body: 'C-WHITE', worktop: 'W-MARBLE', handle: 'PH-B160', finish: 'M-BRASS', gola: false, walls: 'R-PAINT-WHITE', floor: 'R-FLOOR-OAK' },
  { id: 'navy', name: 'Navy & brass', front: 'F-NAVY', body: 'C-WHITE', worktop: 'W-QUARTZ', handle: 'PH-K30', finish: 'M-BRASS', gola: false, walls: 'R-PAINT-GREIGE', floor: 'R-FLOOR-DARK' },
  { id: 'industrial', name: 'Industrial black', front: 'F-BLACK', body: 'C-ANTH', worktop: 'W-CONCRETE', handle: 'PH-S256', finish: 'M-BLACK', gola: false, walls: 'R-PAINT-GREIGE', floor: 'R-FLOOR-CONC' },
  { id: 'walnut', name: 'Walnut & black granite', front: 'F-WALNUT', body: 'C-ANTH', worktop: 'W-GRANITE', handle: 'none', finish: 'M-BLACK', gola: true, walls: 'R-PAINT-DARK', floor: 'R-FLOOR-GREY' },
  { id: 'cashmere', name: 'Cashmere modern', front: 'F-CASH', body: 'C-WHITE', worktop: 'W-TERRAZZO', handle: 'PH-E300', finish: 'M-BRONZE', gola: false, walls: 'R-PAINT-WHITE', floor: 'R-FLOOR-OAK' },
  { id: 'terra', name: 'Terracotta warm', front: 'F-TERRA', body: 'C-OAK', worktop: 'W-OAK', handle: 'PH-B128', finish: 'M-BLACK', gola: false, walls: 'R-PAINT-WHITE', floor: 'R-FLOOR-TILE' },
];

// ---------------------------------------------------------------- physical look (PROFIN Render)
// Optional physical block per library material: the id of a preset in js/render/material-presets.js that the
// path tracer applies on top of the appearance above (coats, sheen, brushed metal, real glass …). Materials not
// listed keep the plain appearance. User materials may carry their own `physical` id.
export const PHYSICAL = {
  'C-WHITE': 'melamine', 'C-GREY': 'melamine', 'C-ANTH': 'melamine', 'C-OAK': 'melamine-wood', 'C-WALNUT': 'melamine-wood', 'C-DRAWER': 'melamine',
  'F-WHITE': 'lacquer-matt', 'F-GLOSS': 'lacquer-gloss', 'F-CASH': 'lacquer-matt', 'F-SAGE': 'lacquer-matt', 'F-OLIVE': 'lacquer-satin',
  'F-NAVY': 'lacquer-satin', 'F-TERRA': 'lacquer-matt', 'F-GREY': 'lacquer-matt', 'F-BLACK': 'lacquer-matt',
  'F-OAK': 'veneer-oak', 'F-SMOKED': 'veneer-oak', 'F-WALNUT': 'veneer-walnut', 'F-FENIX': 'supermatt',
  'B-WHITE': 'melamine', 'B-ANTH': 'melamine',
  'W-QUARTZ': 'quartz-polished', 'W-MARBLE': 'stone-polished', 'W-GRANITE': 'stone-polished', 'W-OAK': 'oiled-wood',
  'W-CONCRETE': 'concrete', 'W-TERRAZZO': 'stone-honed',
  'G-CLEAR': 'glass-clear', 'G-FROST': 'glass-frosted', 'G-SMOKE': 'glass-tinted', 'G-BRONZE': 'glass-tinted',
  'M-STEEL': 'steel-brushed', 'M-BLACK': 'metal-black-matt', 'M-CHROME': 'chrome', 'M-BRASS': 'brass-brushed', 'M-BRONZE': 'bronze',
  'M-ALU': 'aluminium', 'M-COPPER': 'copper', 'M-ANTH': 'anodised', 'M-WHITE': 'powder-coat', 'M-CHAMP': 'anodised', 'M-GOLD': 'anodised',
  'A-GLASS': 'ceramic-glass', 'A-STEEL': 'steel-brushed', 'A-WHITE': 'enamel', 'S-STEEL': 'steel-brushed', 'S-GRANITE': 'stone-honed',
  'S-CERAMIC': 'ceramic', 'D-WOOD': 'oiled-wood', 'D-FABRIC': 'fabric', 'D-LEATHER': 'leather', 'D-CERAMIC': 'ceramic',
  'R-PAINT-WHITE': 'paint-matt', 'R-PAINT-GREIGE': 'paint-matt', 'R-PAINT-SAGE': 'paint-matt', 'R-PAINT-BLUE': 'paint-matt', 'R-PAINT-DARK': 'paint-matt',
  'R-CEILING': 'paint-matt', 'R-TILE-WHITE': 'tiles-glazed', 'R-FLOOR-OAK': 'parquet', 'R-FLOOR-DARK': 'parquet', 'R-FLOOR-TILE': 'tiles-matt',
  'R-FLOOR-GREY': 'tiles-matt', 'R-FLOOR-CONC': 'concrete-polished', 'R-FRAME': 'powder-coat', 'R-DOOR': 'lacquer-satin',
  ...Object.fromEntries(BASE_COLOURS.map((b) => [b.code, 'melamine'])),
};
/** Physical preset id of a material key, or null (plain appearance). */
export function physicalPreset(key) {
  if (!key || key.startsWith('#')) return null;
  return PHYSICAL[key] || custom(key)?.physical || null;
}
