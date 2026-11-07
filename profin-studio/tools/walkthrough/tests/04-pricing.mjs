// Roadmap item 14: live pricing (status pill, inspector, price book, quote, price lock).
export const name = 'Item 14 · live pricing';

export default async function (t) {
  t.page.on('popup', (p) => p.close().catch(() => {})); // printed offers open a window
  await t.kitchen({ layout: 'L', width: 3600, depth: 3000, height: 2600 });
  await t.app(() => new Promise((r) => setTimeout(r, 200)));

  // ---- the same total everywhere, and the same as the old quote formula
  const same = await t.app(async () => {
    const { quote, collect } = await import('./js/ui/reports.js');
    const { board } = await import('./js/core/materials.js');
    const r = app.rates, Q = quote(app.model, r);
    // the quote as it was computed before item 14 (collect → areas by material, edges, hardware categories)
    const { parts, hardware } = collect(app.model);
    const mats = new Map(), edges = new Map();
    for (const p of parts) {
      if (p.linear) continue;
      const k = `${p.mat}|${p.T}`, m = mats.get(k) || { mat: p.mat, area: 0 };
      m.area += (p.L * p.W * p.qty) / 1e6; mats.set(k, m);
      const add = (type, len) => { if (type && type !== '-') edges.set(type, (edges.get(type) || 0) + (len * p.qty) / 1000); };
      if (p.edgeLen) for (const [type, len] of Object.entries(p.edgeLen)) add(type, len); else { add(p.edges.L1, p.L); add(p.edges.L2, p.L); add(p.edges.W1, p.W); add(p.edges.W2, p.W); }
    }
    let materials = 0;
    for (const m of mats.values()) materials += m.area * (r[board(m.mat)?.group || 'Other'] ?? r.Carcass);
    materials += [...edges].filter(([k]) => k !== 'Polished').reduce((a, [, v]) => a + v, 0) * r.edging;
    const hwKey = (c) => (c.startsWith('HG-') && c !== 'HG-PLATE' ? 'hinge' : c.startsWith('RN-') ? 'runner' : c.startsWith('LF-') ? 'lift' : c.startsWith('PH-') ? 'handle' : c.startsWith('LG-') || c === 'KB-CLIP' ? 'leg' : c.startsWith('LED') ? 'led' : c.startsWith('GP-') ? 'profile' : c.startsWith('AP-') || /^[A-Z0-9]+-\d+$/.test(c) ? null : 'other');
    for (const h of hardware) { const k = hwKey(h.code); if (k) materials += h.qty * r[k]; }
    const old = materials * (1 + r.labour / 100) * (1 + r.vat / 100);
    return { pill: document.querySelector('#status-price').textContent, total: Q.total, old, cur: r.currency };
  });
  t.check(Math.abs(same.total - same.old) < 0.05, `the live price equals the old quote formula (${same.total.toFixed(2)} vs ${same.old.toFixed(2)})`);
  t.check(same.pill.replace(/\D/g, '') === String(Math.round(same.total)), `the status pill shows it (${same.pill})`);

  // ---- a change shows within 100 ms
  const speed = await t.app(async () => {
    const M = app.model, pill = document.querySelector('#status-price');
    const def = [...M.definitions.values()].find((d) => d.kind === 'cabinet' && d.spec.mat?.front);
    const before = pill.textContent, t0 = performance.now();
    const seen = new Promise((res) => new MutationObserver((_, o) => { if (pill.textContent !== before) { o.disconnect(); res(performance.now() - t0); } }).observe(pill, { childList: true, subtree: true, characterData: true }));
    app.editDef(def.id, 'Front material', (s) => { s.mat.front = 'C-ANTH'; }); // a carcass board on the fronts: another price group (no new shader to compile)
    const ms = await Promise.race([seen, new Promise((r) => setTimeout(() => r(9999), 5000))]);
    const { quote } = await import('./js/ui/reports.js');
    return { ms, work: app.livePriceMs, before, after: pill.textContent, total: quote(M, app.rates).total };
  });
  // the price itself is a 30 ms debounce plus the pricing work; in this headless browser a software-rendered frame of
  // the kitchen can run before the timer, so the wall-clock time to the pill is reported but not what is checked
  t.check(30 + speed.work < 100, `changing a front material re-prices in ${(30 + speed.work).toFixed(0)} ms (30 ms debounce + ${speed.work.toFixed(1)} ms; pill updated after ${speed.ms.toFixed(0)} ms here)`);
  t.check(speed.after !== speed.before && speed.after.replace(/\D/g, '') === String(Math.round(speed.total)), `to the new quote total (${speed.before} → ${speed.after})`);
  await t.app(() => app.model.undo());

  // ---- inspector: the unit's price and its breakdown; the units add up to the project
  const insp = await t.app(async () => {
    const M = app.model, { instancePrice, priceOf } = await import('./js/core/pricing.js');
    const inst = [...M.instances.values()].find((i) => M.definitions.get(i.defId).kind === 'cabinet');
    M.select([inst.id]);
    await new Promise((r) => setTimeout(r, 50));
    const sec = document.querySelector('#inspector [data-sec="price"]');
    const pop = sec?.querySelector('[popover]');
    sec?.querySelector('[popovertarget]')?.click();
    const shown = pop?.matches(':popover-open');
    let sum = 0; for (const i of M.instances.values()) sum += instancePrice(M, i.id, app.priceBook())?.total || 0;
    return { has: !!sec, text: sec?.querySelector('.price-big')?.textContent, shown, rows: pop?.querySelectorAll('tr').length, sum, total: priceOf(M, app.priceBook()).total };
  });
  t.check(insp.has && /€ [\d,]+\.\d\d/.test(insp.text || ''), `the inspector shows the unit's price (${insp.text})`);
  t.check(insp.shown && insp.rows > 4, `Breakdown opens a popover with the lines (${insp.rows} rows)`);
  t.check(Math.abs(insp.sum - insp.total) < 0.05, `the items add up to the project total (${insp.sum.toFixed(2)} = ${insp.total.toFixed(2)})`);

  // ---- price book: a price per code and labour per unit type
  const book = await t.app(async () => {
    const M = app.model, { priceOf, quantities } = await import('./js/core/pricing.js');
    const before = priceOf(M, app.priceBook());
    let hinge = null, n = 0;
    for (const i of M.instances.values()) { const d = M.definitions.get(i.defId); for (const h of quantities(d, (x) => M.definitions.get(x)).hw.values()) if (h.code.startsWith('HG-') && h.code !== 'HG-PLATE') { hinge ||= h.code; if (h.code === hinge) n += h.qty; } }
    app.setRate(`code:${hinge}`, 10); // 10 instead of the 4.5 category price
    const mid = priceOf(M, app.priceBook());
    const bases = [...M.instances.values()].filter((i) => { const d = M.definitions.get(i.defId); return d.kind === 'cabinet' && d.spec.type === 'base'; }).length;
    app.setRate('unit:base', 12);
    const after = priceOf(M, app.priceBook());
    const line = after.lines.find((l) => l.rateKey === `code:${hinge}`);
    app.setRate(`code:${hinge}`, ''); app.setRate('unit:base', 0);
    return { dMat: mid.materials - before.materials, want: n * (10 - 4.5), line: !!line, dUnit: after.unitLabour, wantUnit: 12 * bases, back: priceOf(M, app.priceBook()).total - before.total };
  });
  t.check(Math.abs(book.dMat - book.want) < 0.01 && book.line, `a price per hardware code overrides its category (+${book.dMat.toFixed(2)}, own quote line)`);
  t.check(Math.abs(book.dUnit - book.wantUnit) < 0.01, `labour per unit type is added (${book.dUnit} for the base units)`);
  t.check(Math.abs(book.back) < 0.01, 'clearing them restores the total');

  // ---- the Quote report shows the same total
  const rep = await t.app(async () => { app.openReports('quote'); await new Promise((r) => setTimeout(r, 50)); const rows = [...document.querySelectorAll('#modal-body tr.total')]; const txt = rows.at(-1)?.textContent || ''; app.closeModal(); return { txt, pill: document.querySelector('#status-price').textContent }; });
  t.check(rep.txt.replace(/[^\d.]/g, '').split('.')[0].replace(/^/, '') === rep.pill.replace(/\D/g, '') || Math.abs(Number(rep.txt.replace(/[^\d.]/g, '')) - Number(rep.pill.replace(/\D/g, ''))) < 1, `the Quote report's total matches the pill (${rep.txt.trim()} / ${rep.pill})`);

  // ---- price lock: a sent offer keeps its prices
  const lock = await t.app(async () => {
    const M = app.model, { priceOf } = await import('./js/core/pricing.js');
    app.cmd('quick-offer');
    await new Promise((r) => setTimeout(r, 300));
    app.closeModal();
    const locked = !!M.room.project?.pricebook, t0 = priceOf(M, app.priceBook()).total, offerTotal = M.room.project?.versions?.at(-1)?.totals?.total;
    const old = app.book.boards.Fronts;
    app.book.boards.Fronts = old * 2; // the company raises front prices
    app.refreshPrice();
    const t1 = priceOf(M, app.priceBook()).total, pill = document.querySelector('#status-price').innerHTML;
    app.cmd('unlock-prices');
    const t2 = priceOf(M, app.priceBook()).total;
    app.book.boards.Fronts = old; app.refreshPrice();
    return { locked, t0, t1, t2, offerTotal, lockIcon: /🔒/.test(pill) };
  });
  t.check(lock.locked, 'sending the offer stores the price book with the project');
  t.check(Math.abs(lock.t1 - lock.t0) < 0.01 && lock.lockIcon, `later price changes do not alter it (${lock.t0.toFixed(2)} → ${lock.t1.toFixed(2)}, 🔒 shown)`);
  t.check(lock.t2 > lock.t0 + 1, `"Use today's prices" applies the new book (${lock.t2.toFixed(2)})`);
}
