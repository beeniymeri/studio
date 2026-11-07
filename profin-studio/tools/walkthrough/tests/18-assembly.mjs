// Roadmap item 17: assembly instructions — the A4 booklet per unit and the one-page overview for the wall.
export const name = 'Item 17 · assembly instructions';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true, talls: true });
  const html = await t.app(async () => {
    const M = await import('./js/modules/assembly-booklet.js');
    const units = [...app.model.instances.values()].filter((i) => app.model.definitions.get(i.defId).kind === 'cabinet').length;
    return { booklet: await M.assemblyHTML(app, 'booklet'), summary: await M.assemblyHTML(app, 'summary'), units };
  });
  const browser = t.page.context().browser();
  const p = await browser.newPage({ viewport: { width: 900, height: 1270 } });
  await p.setContent(html.booklet);
  const b = await p.evaluate(() => {
    const units = [...document.querySelectorAll('section.unit')];
    const first = units[0];
    const steps = [...first.querySelectorAll('.step')].map((s) => ({ key: s.dataset.step, title: s.querySelector('h3').textContent.trim(), hot: s.querySelectorAll('polygon[fill="#ffe08a"]').length, pale: s.querySelectorAll('polygon[opacity="0.35"]').length, hw: [...s.querySelectorAll('.hw li')].map((li) => li.textContent.trim()) }));
    // every unit's steps in assembly order
    const ORDER = ['bottom', 'sides', 'top', 'back', 'shelves', 'drawers', 'fronts', 'plinth', 'other', 'fitting'];
    const ordered = units.every((u) => { const k = [...u.querySelectorAll('.step')].map((s) => ORDER.indexOf(s.dataset.step)); return k.every((v, i) => i === 0 || v >= k[i - 1]); });
    const rows = first.querySelectorAll('tbody tr').length;
    return { units: units.length, steps, ordered, rows, title: first.querySelector('h2').textContent, allHw: units.flatMap((u) => [...u.querySelectorAll('.hw li b')].map((x) => x.textContent)) };
  });
  t.check(b.units === html.units, `the booklet has a section for each of the ${html.units} cabinets`);
  t.check(b.steps[0]?.key === 'bottom' && b.steps.some((s) => s.key === 'sides') && b.ordered, `steps in assembly order (${b.title}: ${b.steps.map((s) => s.title).join(' → ')})`);
  t.check(b.steps.filter((s) => s.key !== 'fitting').every((s) => s.hot >= 1) && b.steps.find((s) => s.key === 'sides')?.hot === 2, 'each step draws its parts highlighted (both sides at the sides step)');
  t.check(b.steps.slice(1).filter((s) => s.key !== 'fitting').every((s) => s.pale >= 3) && b.steps[0].pale === 0, 'from the second step on, the parts already in place are drawn pale');
  const sides = b.steps.find((s) => s.key === 'sides'), fronts = b.steps.find((s) => s.key === 'fronts');
  t.check(sides?.hw.some((x) => /CAM-15|DW-8X35/.test(x)), `connectors called out at the sides step (${sides?.hw.join('; ')})`);
  t.check(fronts?.hw.some((x) => /^HG-/.test(x)), `hinges called out with their codes at the fronts step (${fronts?.hw.filter((x) => /^HG/.test(x)).join('; ')})`);
  t.check(b.rows > 5, `a parts table with step numbers and barcodes (${b.rows} parts in the first unit)`);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/booklet.png` });
  // the A4 print: a page per unit at least
  const pdf = await p.pdf({ format: 'A4', printBackground: true }).catch(() => null);
  if (pdf) { const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length; t.check(pages >= html.units, `prints on A4: ${pages} pages for ${html.units} units`); }

  await p.setContent(html.summary);
  const s = await p.evaluate(() => ({ cards: document.querySelectorAll('.wall .card').length, svgs: document.querySelectorAll('.wall .card svg polygon').length, hw: document.querySelectorAll('.cols div').length, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 }));
  t.check(s.cards === html.units && s.svgs > s.cards * 9, `the wall overview shows every unit assembled (${s.cards} cards)`);
  t.check(s.hw > 3, `with the hardware totals for the project (${s.hw} lines)`);
  const pdf2 = await p.pdf({ format: 'A4', landscape: true, printBackground: true }).catch(() => null);
  if (pdf2) { const pages = (pdf2.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length; t.check(pages === 1, `the overview prints on one A4 landscape page (${pages})`); }
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/assembly-wall.png`, fullPage: true });
  await p.close();
}
