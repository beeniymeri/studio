// Classic series: the old suite's cabinet designs that had no ready-made entry in the PROFIN catalogue,
// one entry per old size (data: js/data/classic-series.js, generated and checked part by part against the
// old templates by aj-archive/tools/catalogue-compare/classic.mjs). Each entry is an ordinary parametric unit.

import { register } from '../core/registry.js';
import { defaultSpec, DEFAULT_PROFILE } from '../core/cabinet.js';
import { CLASSIC } from '../data/classic-series.js';

const CAT = 'Classic series';
const sq = { [CAT]: 'Seria klasike' };
const out = CLASSIC.map(([code, en, sqn, type, over]) => {
  // handleless entries take today's default channel profile (the data was made with it)
  const o = over.handleless?.on ? { ...over, handleless: { ...over.handleless, profile: DEFAULT_PROFILE } } : over;
  const spec = defaultSpec(type, o);
  sq[en] = sqn;
  return { code, category: CAT, name: en, type, spec, w: spec.w, h: spec.h, d: spec.d };
});
register.category(CAT);
register.catalog(out);
register.sq(sq);
