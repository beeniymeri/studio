// Floor preset library for Floor Studio: named floor finishes with their formats (size, pattern,
// joint, price per m², m² per box) in categories, size presets per pattern, and the user's own
// presets (saved in this browser, exportable / importable as .json). Pure data + helpers.

import { FINISHES } from '../core/materials.js';

const LS = () => (typeof window !== 'undefined' ? window.localStorage : null);
const KEY = 'profin-floor-presets';

// extra finishes used by the presets (procedural textures, true scale)
const NEW_FINISHES = {
  'R-FLOOR-SMOKED': { group: 'Floors', name: 'Smoked oak', color: '#7A5C42', metalness: 0, roughness: 0.5, tex: 'parquet' },
  'R-FLOOR-HONEY': { group: 'Floors', name: 'Honey oak', color: '#C08A4E', metalness: 0, roughness: 0.48, tex: 'parquet' },
  'R-FLOOR-BEIGE': { group: 'Floors', name: 'Beige stone tiles', color: '#D9CDB8', metalness: 0, roughness: 0.4, tex: 'tiles' },
  'R-FLOOR-CEMENT': { group: 'Floors', name: 'Cement-look tiles', color: '#9C9A95', metalness: 0, roughness: 0.55, tex: 'concrete' },
  'R-FLOOR-CARPET': { group: 'Floors', name: 'Grey carpet tiles', color: '#77736D', metalness: 0, roughness: 0.95, tex: 'fabric' },
  'R-FLOOR-CARPETB': { group: 'Floors', name: 'Beige carpet tiles', color: '#B9AD98', metalness: 0, roughness: 0.95, tex: 'fabric' },
  'R-FLOOR-DECK': { group: 'Floors', name: 'Teak decking', color: '#9A6B43', metalness: 0, roughness: 0.6, tex: 'parquet' },
  'R-FLOOR-PAVER': { group: 'Floors', name: 'Concrete pavers', color: '#A7A49E', metalness: 0, roughness: 0.75, tex: 'concrete' },
  'R-FLOOR-MOSAIC': { group: 'Floors', name: 'White mosaic', color: '#ECECE8', metalness: 0, roughness: 0.2, tex: 'tiles' },
  'R-FLOOR-BLUEMOS': { group: 'Floors', name: 'Blue mosaic', color: '#6F8FA8', metalness: 0, roughness: 0.2, tex: 'tiles' },
};
for (const [k, v] of Object.entries(NEW_FINISHES)) FINISHES[k] ||= v;

export const FLOOR_CATS = ['Laminate', 'Parquet', 'Herringbone', 'Chevron', 'Vinyl (SPC / LVT)', 'Porcelain tiles', 'Natural stone', 'Marble', 'Mosaic', 'Carpet tiles', 'Outdoor'];
// [category, pattern, joint mm, finishes, formats [L, W, thickness, price €/m², m² per box]]
const SPEC = [
  ['Laminate', 'straight', 0.5, ['R-FLOOR-NATOAK', 'R-FLOOR-OAK', 'R-FLOOR-ASH', 'R-FLOOR-GREYOAK', 'R-FLOOR-DARK', 'R-FLOOR-SMOKED'], [[1380, 193, 8, 14, 2.13], [1200, 190, 10, 17, 1.6], [1285, 192, 8, 19, 2.22], [2200, 220, 12, 22, 1.94]]],
  ['Parquet', 'stagger33', 0.5, ['R-FLOOR-NATOAK', 'R-FLOOR-HONEY', 'R-FLOOR-WALNUT', 'R-FLOOR-SMOKED', 'R-FLOOR-ASH'], [[1200, 180, 15, 33, 1.94], [1800, 190, 15, 36, 2.05], [900, 140, 14, 30, 1.51]]],
  ['Herringbone', 'herringbone', 0.5, ['R-FLOOR-NATOAK', 'R-FLOOR-HONEY', 'R-FLOOR-SMOKED', 'R-FLOOR-GREYOAK'], [[600, 120, 14, 38, 1.44], [700, 140, 14, 41, 1.47], [500, 100, 12, 36, 1.2]]],
  ['Chevron', 'chevron', 0.5, ['R-FLOOR-NATOAK', 'R-FLOOR-GREYOAK', 'R-FLOOR-WALNUT'], [[600, 120, 14, 42, 1.44], [900, 150, 15, 47, 1.62]]],
  ['Vinyl (SPC / LVT)', 'straight', 0.2, ['R-FLOOR-OAK', 'R-FLOOR-GREYOAK', 'R-FLOOR-ASH', 'R-FLOOR-CEMENT'], [[1220, 180, 5, 18, 2.2], [610, 305, 5, 20, 2.23], [914, 152, 4, 16, 2.09]]],
  ['Porcelain tiles', 'grid', 2, ['R-FLOOR-WHITE', 'R-FLOOR-TILE', 'R-FLOOR-GREY', 'R-FLOOR-BEIGE', 'R-FLOOR-CEMENT', 'R-FLOOR-SLATE'], [[600, 600, 10, 18, 1.44], [1200, 600, 10, 22, 1.44], [600, 300, 9, 20, 1.08], [800, 800, 10, 26, 1.28], [1200, 1200, 11, 30, 1.44]]],
  ['Natural stone', 'brick', 3, ['R-FLOOR-TRAV', 'R-FLOOR-SLATE', 'R-FLOOR-TERRA'], [[600, 600, 20, 40, 0.72], [600, 400, 20, 42, 0.72], [600, 300, 15, 44, 0.9]]],
  ['Marble', 'grid', 1.5, ['R-FLOOR-MARBLE', 'R-FLOOR-BMARBLE'], [[1200, 600, 20, 58, 0.72], [600, 600, 20, 55, 0.72], [1200, 1200, 20, 64, 1.44]]],
  ['Mosaic', 'grid', 2, ['R-FLOOR-MOSAIC', 'R-FLOOR-BLUEMOS'], [[50, 50, 6, 32, 1], [25, 25, 6, 35, 1]]],
  ['Carpet tiles', 'grid', 0, ['R-FLOOR-CARPET', 'R-FLOOR-CARPETB'], [[500, 500, 7, 14, 5], [600, 600, 7, 16, 5.04]]],
  ['Outdoor', 'stagger50', 5, ['R-FLOOR-DECK', 'R-FLOOR-PAVER'], [[2400, 140, 22, 32, 1.01], [600, 400, 40, 24, 0.96]]],
];
const finishName = (k) => FINISHES[k]?.name || k;
/** Built-in presets: { id, name, cat, finish, pattern, L, W, g, t, price, priceUnit, perBox }. */
export const FLOOR_PRESETS = SPEC.flatMap(([cat, pattern, g, finishes, formats], ci) => finishes.flatMap((finish) => formats
  .filter(([L, W]) => !(finish === 'R-FLOOR-PAVER' && W < 300) && !(finish === 'R-FLOOR-DECK' && W >= 300))
  .map(([L, W, t, price, perBox]) => ({ id: `F${ci + 1}-${finish.slice(8)}-${L}x${W}`, get name() { return `${finishName(finish)} · ${L}×${W}`; }, cat, finish, pattern: finish === 'R-FLOOR-PAVER' ? 'brick' : pattern, L, W, g, t, price, priceUnit: 'm2', perBox }))));

/** Size presets per pattern ([L, W] — for Versailles L is the panel size). */
export const SIZE_PRESETS = {
  straight: [[1200, 190], [1285, 192], [1380, 193], [1800, 190], [2200, 220]], stagger50: [[1200, 190], [1380, 193], [2400, 140], [1800, 190]], stagger33: [[1380, 193], [1200, 180], [900, 140]], stack: [[1200, 200], [600, 150]],
  grid: [[300, 300], [600, 600], [800, 800], [1200, 600], [1200, 1200], [500, 500], [50, 50]], brick: [[600, 300], [600, 400], [1200, 600], [300, 150]], diagonal: [[600, 600], [450, 450], [300, 300]],
  herringbone: [[500, 100], [600, 120], [700, 140], [600, 100]], double: [[600, 90], [500, 80]], chevron: [[600, 120], [700, 140], [900, 150]], versailles: [[1000, 70], [800, 60]],
};

// ---------------------------------------------------------------- custom presets (this browser)
export function customPresets() { try { const v = JSON.parse(LS()?.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
const saveAll = (list) => { try { LS()?.setItem(KEY, JSON.stringify(list)); } catch { /* storage unavailable */ } };
const clean = (p) => ({ id: String(p.id || `C-${Date.now().toString(36)}`), name: String(p.name || 'My floor').slice(0, 80), cat: 'My presets', finish: String(p.finish || 'R-FLOOR-OAK'), pattern: String(p.pattern || 'straight'), L: Math.max(10, Number(p.L) || 1200), W: Math.max(10, Number(p.W) || 190), g: Math.max(0, Number(p.g) || 0), t: Number(p.t) || 0, price: Math.max(0, Number(p.price) || 0), priceUnit: ['m2', 'box', 'piece'].includes(p.priceUnit) ? p.priceUnit : 'm2', perBox: Math.max(0, Number(p.perBox) || 0), labour: Math.max(0, Number(p.labour) || 0) });
/** Save the current Floor Studio values as a named preset. */
export function savePreset(name, fp, finish) { const list = customPresets(), p = clean({ ...fp, name, finish, id: `C-${Date.now().toString(36)}` }); saveAll([...list.filter((x) => x.name !== p.name), p]); return p; }
export function deletePreset(id) { saveAll(customPresets().filter((p) => p.id !== id)); }
export const exportPresets = () => JSON.stringify({ format: 'PROFIN_FLOOR_PRESETS', version: 1, presets: customPresets() }, null, 1);
/** Merge presets from an exported file; returns how many were added. */
export function importPresets(text) {
  const j = JSON.parse(text), arr = Array.isArray(j) ? j : j.presets || [];
  const list = customPresets(), names = new Set(list.map((p) => p.name));
  let n = 0;
  for (const raw of arr) { const p = clean({ ...raw, id: `C-${Date.now().toString(36)}${n}` }); if (names.has(p.name)) p.name += ' (2)'; list.push(p); names.add(p.name); n++; }
  saveAll(list);
  return n;
}
export const allPresets = () => [...customPresets(), ...FLOOR_PRESETS];
export const presetById = (id) => allPresets().find((p) => p.id === id);
/** Floor Studio values for a preset (pattern, size, joint, costing). */
export const presetValues = (p) => ({ pattern: p.pattern, L: p.L, W: p.W, g: p.g, price: p.price, priceUnit: p.priceUnit, perBox: p.perBox, ...(p.labour ? { labour: p.labour } : {}) });
