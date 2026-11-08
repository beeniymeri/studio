// Parametric families (roadmap item 31): units of one type made together (by the kitchen wizard or a run's gap filler)
// share `spec.familyId`, e.g. "Fk3x9a:D-3" for every three-drawer base unit of one kitchen whatever its width.
// (`spec.family` is already the accessory family name, so cabinets carry `familyId`.)
// The editing side (the "Apply to siblings" toast, the Siblings inspector section, detaching) is js/modules/families.js.
import { uid } from './model.js';

/** The type of a catalogue unit without its width: D600-3 → D-3, B500-1D → B-1D, W600-720 → W-720, CB1000-L → CB-L. */
export const familyKey = (def) => (def?.kind === 'cabinet' && def.code ? String(def.code).replace(/^([A-Z]+)\d+/i, '$1') : null);

/** Give the cabinets of `defs` a family per type; `existing` (definitions already in the model) lets new units join one. */
export function stampFamilies(defs, existing = [], tag = uid('F')) {
  const known = new Map();
  for (const d of existing) { const k = familyKey(d); if (k && d.spec?.familyId && !known.has(k)) known.set(k, d.spec.familyId); }
  for (const d of defs) {
    const k = familyKey(d);
    if (!k || d.spec.familyId) continue;
    if (!known.has(k)) known.set(k, `${tag}:${k}`);
    d.spec.familyId = known.get(k);
  }
  return defs;
}

/** The other definitions of a definition's family that are still in use. */
export function siblingsOf(model, defId) {
  const d = model.definitions.get(defId), f = d?.kind === 'cabinet' && d.spec.familyId;
  if (!f) return [];
  return [...model.definitions.values()].filter((x) => x.id !== defId && x.kind === 'cabinet' && x.spec.familyId === f && model.usageOf(x.id) > 0);
}
