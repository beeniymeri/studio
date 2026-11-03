// Old template designs vs PROFIN catalogue: every design's example template rebuilt with each compatible PROFIN
// template (as it is, and with the old front layout typed in), part lists compared. Writes results.json.
import { C, fs, path, OUT, grouped, diff, designs, items, COMPAT, settings, oldZones, frontCount, std, gola, golaNoSrc } from './lib.mjs';

// PROFILE=GP-FULL: handleless designs use that channel profile (tall units / wardrobes with the vertical channel)
const { PROFILES } = await import('file:///C:/Users/Acer/Desktop/claude/profin-studio/js/core/cabinet.js');
const PIDX = process.env.PROFILE ? PROFILES.findIndex((p) => p.code === process.env.PROFILE) : -1;
const HLOPT = (spec) => (PIDX < 0 ? {} : { profile: PIDX, ...(['tall', 'wardrobe'].includes(spec.type) ? { vertical: true } : {}) });
const results = [];
const t0 = Date.now();
for (const D of designs.values()) {
  const rep = [...D.members].sort((a, b) => Math.abs(a.w - 600) - Math.abs(b.w - 600) || Math.abs(a.h - 720) - Math.abs(b.h - 720))[0];
  const oldG = grouped(rep.parts), nf = frontCount(rep.parts);
  const types = COMPAT[rep.type] || null;
  const pool = items.filter(({ def }) => !types || types.includes(def.spec.type));
  const set = settings(rep);
  let best = null;
  for (const { it, def } of pool) {
    const spec = { ...JSON.parse(JSON.stringify(def.spec)), ...set, gaps: { ...def.spec.gaps, ...(set.gaps || {}) } };
    if (rep.gola) spec.handleless = { ...(spec.handleless || {}), on: true, ...HLOPT(spec) };
    else if (spec.handleless?.on) spec.handleless = { ...spec.handleless, on: false };
    let r;
    try { r = C.buildDef({ ...def, spec }); } catch { continue; }
    const dd = diff(oldG, grouped(r.parts));
    const pen = dd.score + (Math.abs(frontCount(r.parts) - nf) ? 0 : 0);
    if (!best || pen < best.pen) best = { pen, it, dd, parts: r.parts };
  }
  // pass B: the same templates with the old front layout typed in (can PROFIN build it?)
  let bestB = null;
  const zones = oldZones(rep.spec);
  for (const { it, def } of pool) {
    const spec = { ...JSON.parse(JSON.stringify(def.spec)), ...set, gaps: { ...def.spec.gaps, ...(set.gaps || {}) }, zones };
    if (rep.gola) spec.handleless = { ...(spec.handleless || {}), on: true, ...HLOPT(spec) }; else if (spec.handleless?.on) spec.handleless = { ...spec.handleless, on: false };
    let r; try { r = C.buildDef({ ...def, spec }); } catch { continue; }
    const dd = diff(oldG, grouped(r.parts));
    if (!bestB || dd.score < bestB.pen) bestB = { pen: dd.score, it, dd };
  }
  const verdict = (b) => (!b ? 'no candidate' : !b.dd.qty.length && !b.dd.size.length ? 'same' : !b.dd.qty.length ? 'sizes differ' : b.pen <= 20 ? 'close' : 'different');
  const v = !best ? 'no candidate' : !best.dd.qty.length && !best.dd.size.length ? 'same' : !best.dd.qty.length ? 'sizes differ' : best.pen <= 20 ? 'close' : 'different';
  results.push({ key: D.key, n: D.members.length, rep: rep.code, name: rep.name, size: `${rep.w}×${rep.h}×${rep.d}`, gola: rep.gola, profin: best?.it.code, profinName: best?.it.name, verdict: v, score: best ? Math.round(best.pen * 10) / 10 : null, qty: best?.dd.qty || [], sizes: best?.dd.size || [], extra: best?.dd.extra || [], b: bestB && { verdict: verdict(bestB), profin: bestB.it.code, score: Math.round(bestB.pen * 10) / 10, qty: bestB.dd.qty, sizes: bestB.dd.size } });
}
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
const by = results.reduce((a, r) => ((a[r.verdict] = (a[r.verdict] || 0) + 1), a), {});
const files = results.reduce((a, r) => ((a[r.verdict] = (a[r.verdict] || 0) + r.n), a), {});
console.log(`old templates ${std.length + gola.length} (handleless without a source: ${golaNoSrc}) → designs ${designs.size} · ${Math.round((Date.now() - t0) / 1000)} s`);
console.log('designs by verdict', JSON.stringify(by));
console.log('template files by verdict', JSON.stringify(files));
const byB = results.reduce((a, r) => ((a[r.b?.verdict] = (a[r.b?.verdict] || 0) + 1), a), {}), fB = results.reduce((a, r) => ((a[r.b?.verdict] = (a[r.b?.verdict] || 0) + r.n), a), {});
console.log('B designs', JSON.stringify(byB), 'files', JSON.stringify(fB));
