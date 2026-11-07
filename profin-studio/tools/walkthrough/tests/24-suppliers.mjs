// Roadmap item 15: supplier integrations — price lists, decor lists and hardware catalogues (CSV / XLSX / JSON),
// column mapping remembered, hardware 3D by code, update check with a price diff.
export const name = 'Item 15 · supplier catalogues';

const HW_CSV = 'Artikelnummer;Bezeichnung;Preis;Einheit;PROFIN\n71B3550;"CLIP top Scharnier 110°";4,90;Stk;HG-STD-110\n173L6100;Montageplatte;1,15;Stk;HG-PLATE\n99X999;Unbekannt;3,00;Stk;\n';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const P = t.page;
  // ---- the parsing
  const pure = await t.app(async () => {
    const SI = await import('./js/core/supplier-import.js');
    const rows = SI.parseDelimited('Artikelnummer;Bezeichnung;Preis\n"A;1";"Hinge ""soft""";"1.234,56"\n');
    return { nums: ['1.234,56', '1,234.56', '12,50', '€ 7.90', 'x'].map(SI.parseNumber), cells: rows[1], map: SI.guessMapping(['Artikelnummer', 'Bezeichnung', 'Listenpreis €', 'Einheit'], 'hardware') };
  });
  t.check(pure.nums.slice(0, 4).join() === '1234.56,1234.56,12.5,7.9' && Number.isNaN(pure.nums[4]), `prices as suppliers write them (${pure.nums.slice(0, 4).join(', ')})`);
  t.check(pure.cells.join('|') === 'A;1|Hinge "soft"|1.234,56', 'quoted cells with separators and quotes');
  t.check(pure.map.code === 0 && pure.map.name === 1 && pure.map.price === 2 && pure.map.unit === 3, 'a German header is mapped by itself');

  // ---- a hardware price list through the dialog: mapping, import, apply
  const before = await t.app(() => { app.closeModal(); return { total: app.livePrice?.total, hinge: app.priceBook().codes['HG-STD-110'] }; });
  await t.app(() => app.cmd('supplier-catalogues'));
  await P.fill('[data-sp="supplier"]', 'Blum');
  await P.selectOption('[data-sp="kind"]', 'hardware');
  await P.setInputFiles('[data-sp="file"]', { name: 'blum-2026.csv', mimeType: 'text/csv', buffer: Buffer.from(HW_CSV) });
  await P.waitForSelector('[data-sp-map="code"]');
  const guess = await P.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-sp-map]')].map((s) => [s.dataset.spMap, s.value])));
  t.check(guess.code === '0' && guess.name === '1' && guess.price === '2' && guess.profin === '4', 'the columns are guessed, the PROFIN code column too');
  // the user points "Category" at the unit column: remembered for the next file with these columns
  await P.selectOption('[data-sp-map="category"]', '3');
  await P.click('[data-sp="save"]');
  await P.waitForSelector('[data-sp-apply="0"]');
  await P.click('[data-sp-apply="0"]');
  await P.waitForFunction(() => /PROFIN codes? priced/.test(document.querySelector('[data-sp-out]')?.textContent || ''), null, { polling: 100, timeout: 5000 });
  const applied = await t.app(async () => { await new Promise((r) => setTimeout(r, 100)); app.refreshPrice(); return { msg: document.querySelector('[data-sp-out]').textContent, hinge: app.priceBook().codes['HG-STD-110'], plate: app.priceBook().codes['HG-PLATE'], total: app.livePrice.total }; });
  t.check(applied.hinge === 4.9 && applied.plate === 1.15, `Apply prices the PROFIN codes (${applied.msg.trim()})`);
  t.check(applied.total !== before.total, `and the live price follows (${before.total?.toFixed(2)} → ${applied.total.toFixed(2)})`);
  // the same columns again: the mapping comes back as the user left it
  await P.setInputFiles('[data-sp="file"]', { name: 'blum-2027.csv', mimeType: 'text/csv', buffer: Buffer.from(HW_CSV) });
  await P.waitForSelector('[data-sp-map="category"]');
  t.check(await P.$eval('[data-sp-map="category"]', (s) => s.value) === '3', 'a file with the same columns gets the remembered mapping');
  await P.click('[data-sp="back"]');

  // ---- a decor list from Excel: XLSX written here with SheetJS, read back by the importer
  const decor = await t.app(async () => {
    const XLSX = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs');
    const ws = XLSX.utils.aoa_to_sheet([['Dekor', 'Dekorname', 'Preis €/m²', 'Stärke', 'Farbe', 'Verwendung'], ['H1145', 'Natural Bardolino Oak', '24,80', '18', '#B08A5E', 'Fronts'], ['W1000', 'Premium White', '14,10', '18', '#F2F1EC', 'Carcass']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Dekore');
    const file = new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'egger.xlsx');
    const S = await import('./js/modules/suppliers.js'), SI = await import('./js/core/supplier-import.js');
    const { rows } = await S.rowsOfFile(file);
    const map = SI.guessMapping(rows[0], 'decors'), { items } = SI.itemsFrom(rows, map, 'decors');
    const msg = S.applyCatalogue(app, { supplier: 'Egger', kind: 'decors', items });
    const m = app.model.materials.find((x) => x.decor === 'H1145');
    // the decor on a cabinet's fronts: the quote prices it per m²
    const inst = [...app.model.instances.values()].find((i) => app.model.definitions.get(i.defId).kind === 'cabinet');
    app.model.op('Front decor', () => app.model.updateDefinition(inst.defId, (d) => { d.spec.mat = { ...d.spec.mat, front: m.code }; }));
    const { priceOf } = await import('./js/core/pricing.js');
    const line = priceOf(app.model, app.priceBook()).lines.find((l) => l.kind === 'decor');
    return { rows: rows.length, map, msg, m, line };
  });
  t.check(decor.rows === 3 && decor.map.code === 0 && decor.map.price === 2 && decor.map.thickness === 3, 'an XLSX decor list is read and mapped');
  t.check(decor.m?.group === 'Fronts' && decor.m.color === '#B08A5E' && decor.m.grain, `decors become project materials (${decor.m?.name}; ${decor.msg})`);
  t.check(decor.line?.rate === 24.8 && /Bardolino/.test(decor.line.item), `the quote prices the decor per m² (${decor.line?.item}: ${decor.line?.rate} €/m²)`);

  // ---- a catalogue with a URL: check for updates, see the price changes, take them
  const cat = (version, hinge) => JSON.stringify({ format: 'profin-catalogue', supplier: 'Hettich', kind: 'hardware', version, url: 'https://catalogue.test/hettich.json', items: [{ code: 'RN-BALL', name: 'Ball-bearing runners', price: 9 }, { code: 'HG-STD-110', name: 'Hinge', price: hinge }] });
  await P.route('https://catalogue.test/hettich.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: cat('2026.2', 5.4) }));
  await P.setInputFiles('[data-sp="file"]', { name: 'hettich.json', mimeType: 'application/json', buffer: Buffer.from(cat('2026.1', 4.5)) });
  await P.waitForFunction(() => /Hettich: 2 items imported/.test(document.body.textContent), null, { polling: 100, timeout: 5000 });
  await P.click('[data-sp-update="0"]');
  await P.waitForSelector('[data-sp-take]');
  const diff = await P.evaluate(() => ({ text: document.querySelector('.sp-diff p').textContent, row: [...document.querySelectorAll('.sp-diff tbody tr')].map((r) => r.textContent).join(' | ') }));
  t.check(/2026\.1 → 2026\.2 · 1 price change/.test(diff.text) && /HG-STD-110.*4\.50.*5\.40.*\+20\.0 %/.test(diff.row), `the update lists the price changes (${diff.text.trim()} ${diff.row})`);
  await P.click('[data-sp-take]');
  await P.waitForFunction(() => /Updated\./.test(document.querySelector('[data-sp-out]')?.textContent || ''), null, { polling: 100, timeout: 5000 });
  t.check(await t.app(() => app.priceBook().codes['HG-STD-110']) === 5.4, 'taking the new version applies its prices');
  await t.app(() => app.closeModal());

  // ---- hardware 3D by code: a hinge model replaces the hinge cups (also in the exploded view)
  const hw = await t.app(async () => {
    const THREE = await import('three'), { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.012, 24), new THREE.MeshStandardMaterial({ color: 0x999999 }));
    const glb = await new GLTFExporter().parseAsync(m, { binary: true });
    const url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
    const S = await import('./js/modules/suppliers.js');
    S.applyCatalogue(app, { supplier: 'Blum 3D', kind: 'hardware', items: [{ code: '71B3550', profin: 'HG-STD-110', price: 4.9, model: url }] });
    for (let k = 0; k < 40; k++) { await new Promise((r) => setTimeout(r, 100)); let n = 0; app.viewer.content.traverse((c) => { if (c.userData.hwModel === true) n++; }); if (n) break; }
    let models = 0, cups = 0; app.viewer.content.traverse((c) => { if (c.userData.hwModel === true) models++; if (c.userData.hwModel && c.userData.prim?.label === 'Hinge cup') cups++; });
    app.cmd('exploded-view'); await new Promise((r) => setTimeout(r, 1200));
    let after = 0; app.viewer.content.traverse((c) => { if (c.userData.hwModel === true && c.visible) after++; });
    app.cmd('exploded-view');
    return { models, cups, after };
  });
  t.check(hw.models > 0 && hw.cups > 0, `the hinge model is drawn at every ${hw.cups} hinge cups (by code HG-STD-110)`);
  t.check(hw.after === hw.models, 'and it moves with the exploded view');
}
