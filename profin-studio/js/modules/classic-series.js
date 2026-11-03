// Classic series: the old suite's cabinets at their old sizes, grouped by the old catalogue's families
// (Classic · Base units, Classic · Wall units, …). Data: js/data/classic-series.json (2,820 entries, 850 KB),
// generated and checked part by part against the old templates by aj-archive/tools/catalogue-compare/classic.mjs.
// Each entry is an ordinary parametric unit; handleless, colours and handle models are settings, so there is one
// entry per size.
//
// The data is fetched in the background instead of being parsed as a module at start-up: the app is usable
// straight away, and the Classic categories appear in the library a moment later. Anything that needs them can
// await REGISTRY.classicReady.

import { register, REGISTRY } from '../core/registry.js';
import { defaultSpec, DEFAULT_PROFILE } from '../core/cabinet.js';

const PRE = 'Classic · ', PRE_SQ = 'Klasike · ';
const DATA = new URL('../data/classic-series.json', import.meta.url);

function entries(rows) {
  const sq = {}, cats = [];
  const out = rows.map(([code, en, sqn, type, over, fam = 'Other', famSq = 'Të tjera']) => {
    // handleless entries take today's default channel profile (the data was made with it)
    const o = over.handleless?.on ? { ...over, handleless: { ...over.handleless, profile: DEFAULT_PROFILE } } : over;
    const spec = defaultSpec(type, o), category = PRE + fam;
    if (!cats.includes(category)) { cats.push(category); sq[category] = PRE_SQ + famSq; }
    sq[en] = sqn;
    return { code, category, name: en, type, spec, w: spec.w, h: spec.h, d: spec.d };
  });
  return { out, cats, sq };
}

/** Adds the entries to the live catalogue (CATALOG and CATEGORY_ORDER are mutable arrays shared by everyone). */
async function load() {
  const res = await fetch(DATA);
  if (!res.ok) throw new Error(`classic-series.json: HTTP ${res.status}`);
  const { out, cats, sq } = entries(await res.json());
  register.category(...cats);
  register.catalog(out);
  register.sq(sq);
  const cat = await import('../core/catalog.js');
  cat.CATALOG.push(...out);
  for (const c of cats) if (!cat.CATEGORY_ORDER.includes(c)) cat.CATEGORY_ORDER.push(c);
  const app = globalThis.app?.ui ? globalThis.app : null; // after start-up: refresh the library panel
  app?.ui.renderCatalog();
  return out.length;
}

REGISTRY.classicReady = load().catch((e) => { console.error('Classic series could not be loaded:', e); return 0; });
