// Bedroom wardrobe presets: seven ready-made 2200 × 600 wardrobes (1000 and 500 wide) with the
// interiors of the classic bedroom range, built with the sectioned wardrobe type of wardrobe.js, so
// every one stays fully editable (sections, zones, doors, fillers). In WM-1000-02 the divider stands
// only in the lower part (a split zone), the shelves above run across the full width.

import { register } from '../core/registry.js';
import { defaultSpec } from '../core/cabinet.js';

const TYPE = 'wardrobeX';
const Z = {
  shelves: (n, h = null) => ({ kind: 'shelves', n, h }),
  hang: (h = null) => ({ kind: 'hangLong', h }),
  open: (h) => ({ kind: 'open', h }),
  drawers: (n, h) => ({ kind: 'drawers', n, h }),
  /** zone divided again into sections (the divider runs only inside this zone) */
  split: (h, ...parts) => ({ kind: 'split', h, sections: parts.map((zones) => ({ w: null, zones })) }),
};
const base = (o) => ({
  w: 1000, h: 2200, d: 600, t: 18, bt: 8, plinth: 80, kickboard: true, zones: [], shelves: 0, rail: false,
  doorSystem: 'hinged', doorMode: 'even', doorN: 2, slideN: 2, slideOverlap: 30,
  topBox: { on: false, h: 400, front: 'flap' }, packers: true, packerT: 36, drawerSideH: 120, drawerGap: 3,
  frontSetback: 20, backClear: 8, shelfClear: 1, fillers: { l: 0, r: 0, t: 0, mode: 'outside' },
  handle: { code: 'PH-B320', finish: 'M-STEEL', orient: 'vertical', inset: 40 }, mat: { ...defaultSpec('wardrobe').mat, frame: 'M-ALU' }, extraParts: [], ...o,
});
// zones are bottom → top inside each section
export const WARDROBE_PRESETS = [
  ['WM-1000-01', 'Bedroom wardrobe 1000 · divider + shelves', 'Gardërobë dhome 1000 · ndarës + rafte', { doorMode: 'sections', sections: [{ zones: [Z.shelves(4)] }, { zones: [Z.shelves(4)] }] }],
  ['WM-1000-02', 'Bedroom wardrobe 1000 · split lower part + shelves', 'Gardërobë dhome 1000 · pjesa e poshtme e ndarë + rafte', { doorMode: 'sections', sections: [{ zones: [Z.split(860, [Z.shelves(1)], [Z.shelves(1)]), Z.shelves(3)] }] }],
  ['WM-1000-03', 'Bedroom wardrobe 1000 · shelf + hanging rail', 'Gardërobë dhome 1000 · raft + varëse', { sections: [{ zones: [Z.hang(), Z.open(330)] }] }],
  ['WM-1000-04', 'Bedroom wardrobe 1000 · shelves + 3 drawers', 'Gardërobë dhome 1000 · rafte + 3 sirtarë', { sections: [{ zones: [Z.drawers(3, 600), Z.shelves(4)] }] }],
  ['WM-1000-05', 'Bedroom wardrobe 1000 · shelves', 'Gardërobë dhome 1000 · rafte', { sections: [{ zones: [Z.shelves(5)] }] }],
  ['WM-1000-06', 'Bedroom wardrobe 1000 · glass doors + shelves', 'Gardërobë dhome 1000 · dyer xhami + rafte', { doorSystem: 'glass', mat: { ...defaultSpec('wardrobe').mat, frame: 'M-BLACK', glass: 'G-SMOKE' }, sections: [{ zones: [Z.shelves(5)] }] }],
  ['WM-500-07', 'Bedroom wardrobe 500 · one door', 'Gardërobë dhome 500 · një derë', { w: 500, doorN: 1, sections: [{ zones: [Z.shelves(5)] }] }],
];

const sq = {};
register.catalog(WARDROBE_PRESETS.map(([code, en, sqn, o]) => {
  const spec = defaultSpec(TYPE, base(o));
  sq[en] = sqn;
  return { code, category: 'Wardrobes', name: en, type: TYPE, spec, w: spec.w, h: spec.h, d: spec.d };
}));
register.category('Wardrobes');
register.sq(sq);
