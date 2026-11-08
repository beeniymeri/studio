// Standards profiles per country (roadmap item 38): carcass height, plinth, worktop height, the wall-unit band, front
// gaps, System 32 drilling and drawer boxes. The room keeps its profile (room.standard, saved with the project); new
// units (defaultSpec, fromCatalog) take its values, and switching profile re-derives what still carries the old
// profile's defaults (js/modules/standards-ui.js). "Generic" is the studio's long-standing default.
// The worktop height is plinth + carcass + worktop thickness (30 mm here).
export const STANDARDS = {
  GEN: { label: 'Generic (PROFIN)', baseH: 720, plinth: 100, wallBottom: 1450, wallH: 720, gaps: { side: 2, top: 2, bottom: 2, between: 3 }, system32: { front: 37, pitch: 32 }, drawers: 'wood' },
  DE: { label: 'Germany (DIN)', baseH: 780, plinth: 100, wallBottom: 1450, wallH: 780, gaps: { side: 2, top: 2, bottom: 2, between: 3 }, system32: { front: 37, pitch: 32 }, drawers: 'metal' },
  UK: { label: 'United Kingdom', baseH: 720, plinth: 150, wallBottom: 1400, wallH: 720, gaps: { side: 3, top: 3, bottom: 3, between: 3 }, system32: { front: 37, pitch: 32 }, drawers: 'metal' },
  IT: { label: 'Italy', baseH: 720, plinth: 120, wallBottom: 1450, wallH: 720, gaps: { side: 2, top: 2, bottom: 2, between: 2.5 }, system32: { front: 37, pitch: 32 }, drawers: 'metal' },
  TR: { label: 'Turkey', baseH: 720, plinth: 100, wallBottom: 1500, wallH: 720, gaps: { side: 2, top: 2, bottom: 2, between: 3 }, system32: { front: 37, pitch: 32 }, drawers: 'wood' },
};
let active = 'GEN', custom = null;
/** The profile for a code ('CUSTOM' = the room's own values). */
export const standard = (code = active) => (code === 'CUSTOM' && custom ? custom : STANDARDS[code] || STANDARDS.GEN);
export const activeStandard = () => active;
/** Set the active profile (the app keeps it equal to room.standard). */
export function setActiveStandard(code, customProfile = null) { active = STANDARDS[code] || code === 'CUSTOM' ? code : 'GEN'; custom = customProfile; }

/** Floor-standing types whose carcass height is the base height (not tall units, wardrobes or open shelving). */
export const BASE_TYPES = new Set(['base', 'drawers', 'sink', 'oven', 'corner', 'cornerL', 'blind', 'island']);
const isFloor = (s) => (s.plinth ?? 0) > 0 || s.type !== 'wall';

/**
 * Move a spec from profile `from` to profile `to`: a field still equal to the old profile's value takes the new one
 * (`force`: every field does). Returns the fields that changed.
 */
export function applyStandard(spec, from, to, { force = false } = {}) {
  const changed = [];
  const set = (k, a, b) => { if (spec[k] === undefined) return; if (force || spec[k] === a) { if (spec[k] !== b) changed.push(k); spec[k] = b; } };
  if (spec.type !== 'wall' && isFloor(spec)) set('plinth', from.plinth, to.plinth);
  if (BASE_TYPES.has(spec.type)) set('h', from.baseH, to.baseH);
  if (spec.gaps) for (const k of ['side', 'top', 'bottom', 'between']) if (force || spec.gaps[k] === from.gaps[k]) { if (spec.gaps[k] !== to.gaps[k]) changed.push(`gaps.${k}`); spec.gaps[k] = to.gaps[k]; }
  return changed;
}
