// Classic series: the old suite's cabinets at their old sizes, grouped by the old catalogue's families
// (Classic · Base units, Classic · Wall units, …). Data: js/data/classic-series.js, generated and checked part by
// part against the old templates by aj-archive/tools/catalogue-compare/classic.mjs. Each entry is an ordinary
// parametric unit; handleless, colours and handle models are settings, so there is one entry per size.

import { register } from '../core/registry.js';
import { defaultSpec, DEFAULT_PROFILE } from '../core/cabinet.js';
import { CLASSIC } from '../data/classic-series.js';

const PRE = 'Classic · ', PRE_SQ = 'Klasike · ';
const sq = {}, cats = [];
const out = CLASSIC.map(([code, en, sqn, type, over, fam = 'Other', famSq = 'Të tjera']) => {
  // handleless entries take today's default channel profile (the data was made with it)
  const o = over.handleless?.on ? { ...over, handleless: { ...over.handleless, profile: DEFAULT_PROFILE } } : over;
  const spec = defaultSpec(type, o), category = PRE + fam;
  if (!cats.includes(category)) { cats.push(category); sq[category] = PRE_SQ + famSq; }
  sq[en] = sqn;
  return { code, category, name: en, type, spec, w: spec.w, h: spec.h, d: spec.d };
});
register.category(...cats);
register.catalog(out);
register.sq(sq);
