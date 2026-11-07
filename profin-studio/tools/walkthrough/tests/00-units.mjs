// Roadmap item 25: unit checks run in the real app — every catalogue cabinet builds a sound cut list, and the sheet
// nesting places every part once, inside its sheet, without overlaps and with the grain respected.
export const name = 'Item 25 · catalogue cut lists and nesting';

export default async function (t) {
  // the lazy Classic series joins the catalogue a moment after start-up
  await t.app(() => new Promise((r) => setTimeout(r, 1500)));
  const cat = await t.app(async () => {
    const { CATALOG, fromCatalog, buildDef } = await import('./js/core/catalog.js');
    const { REGISTRY } = await import('./js/core/registry.js');
    const seen = new Set(), items = [...CATALOG, ...REGISTRY.catalog].filter((it) => it?.spec && !seen.has(it.code) && seen.add(it.code));
    const fin = (v) => typeof v === 'number' && Number.isFinite(v);
    const bad = [];
    let parts = 0, hw = 0;
    const t0 = performance.now();
    for (const it of items) {
      const why = [];
      try {
        const d = buildDef(fromCatalog(it));
        if (!d.parts?.length) why.push('no parts');
        for (const p of d.parts || []) {
          parts++;
          if (!(fin(p.L) && p.L > 0 && fin(p.W) && p.W > 0 && fin(p.T) && p.T > 0)) why.push(`${p.name}: size ${p.L}×${p.W}×${p.T}`);
          if (!(Number.isInteger(p.qty) && p.qty >= 1)) why.push(`${p.name}: qty ${p.qty}`);
          if (!p.mat) why.push(`${p.name}: no material`);
        }
        for (const h of d.hardware || []) { hw++; if (!(fin(h.qty) && h.qty > 0)) why.push(`${h.code}: qty ${h.qty}`); }
        for (const pr of d.prims || []) for (const v of [...(pr.min || []), ...(pr.size || [])]) if (!fin(v)) { why.push(`prim ${pr.code}: NaN`); break; }
        const b = d.bbox;
        if (!b || ![0, 1, 2].every((k) => fin(b.min[k]) && fin(b.max[k]) && b.max[k] > b.min[k])) why.push('bad bounds');
      } catch (e) { why.push(`throws ${e.message}`); }
      if (why.length) bad.push(`${it.code}: ${[...new Set(why)].slice(0, 3).join('; ')}`);
    }
    return { n: items.length, parts, hw, bad, ms: Math.round(performance.now() - t0) };
  });
  t.check(cat.n > 1500, `the catalogue has ${cat.n} entries (${cat.parts} parts, ${cat.hw} hardware lines, built in ${cat.ms} ms)`);
  t.check(cat.bad.length === 0, cat.bad.length ? `${cat.bad.length} entries have bad cut lists: ${cat.bad.slice(0, 8).join(' | ')}` : 'every entry: parts with positive sizes and whole quantities, a material, hardware counts > 0, no NaN, sound bounds');

  // ---- nesting: a whole kitchen's cut list, and a stress set with grain-locked parts
  await t.kitchen({ layout: 'Lisland', width: 4200, depth: 3800, height: 2600, wallUnits: true, talls: true });
  const nest = await t.app(async () => {
    const { collect } = await import('./js/ui/reports.js'), { nestParts, NEST_DEFAULTS } = await import('./js/modules/nesting.js');
    const check = (parts, opts = {}) => {
      const groups = nestParts(parts, { manual: false, production: null, ...opts });
      const want = parts.filter((p) => p.L > 0 && p.W > 0 && !/Gola|Profile/i.test(p.role || '') && !((opts.skipWorktops ?? NEST_DEFAULTS.skipWorktops) && p.role === 'Worktop')).reduce((a, p) => a + p.qty, 0);
      let placed = 0, over = 0;
      const errs = [];
      for (const g of groups) {
        over += g.overflow.length;
        for (const s of g.sheets) {
          for (const [i, a] of s.placed.entries()) {
            placed++;
            if (a.x < -0.01 || a.y < -0.01 || a.x + a.w > s.SL + 0.01 || a.y + a.h > s.SW + 0.01) errs.push(`${g.key}: ${a.name} outside the sheet`);
            if (a.grain === 'length' && !a.canRot && a.rot) errs.push(`${g.key}: ${a.name} turned against the grain`);
            for (const b of s.placed.slice(i + 1)) if (a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01) errs.push(`${g.key}: ${a.name} overlaps ${b.name}`);
          }
        }
      }
      return { want, placed, over, errs: [...new Set(errs)].slice(0, 6), sheets: groups.reduce((a, g) => a + g.sheets.length, 0) };
    };
    const kitchen = check(collect(app.model).parts);
    // stress: many sizes, some with the grain set along the length
    const stress = [];
    for (let k = 0; k < 60; k++) stress.push({ name: `P${k}`, role: 'Side', L: 200 + ((k * 137) % 1900), W: 80 + ((k * 89) % 700), T: 18, qty: 1 + (k % 3), mat: 'C-WHITE', grain: k % 4 === 0 ? 'length' : '', edges: {} });
    return { kitchen, stress: check(stress) };
  });
  for (const [label, r] of [['kitchen', nest.kitchen], ['stress set', nest.stress]]) {
    t.check(r.placed + r.over === r.want, `${label}: every part is placed once (${r.placed} placed + ${r.over} too big = ${r.want}, ${r.sheets} sheets)`);
    t.check(r.errs.length === 0, r.errs.length ? `${label}: ${r.errs.join(' | ')}` : `${label}: inside the sheets, no overlaps, grain respected`);
  }
}
