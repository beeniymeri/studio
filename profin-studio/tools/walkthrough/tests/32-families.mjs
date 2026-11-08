// Roadmap item 31: parametric families — units of one type made together share a family; changing one offers
// "Apply to N siblings", which changes them all in the same undo step; "Always apply", "Detach from family".
export const name = 'Item 31 · parametric families';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true, wallH: 720 });
  const P = t.page;

  // the wizard stamps the family per type, whatever the width
  const fam = await t.app(() => {
    const M = app.model, by = {};
    for (const d of M.definitions.values()) if (d.kind === 'cabinet') (by[d.spec.familyId || '-'] ||= []).push(d.code);
    // the biggest family (most definitions: units of one type in different widths)
    const big = Object.entries(by).filter(([k]) => k !== '-').sort((a, b) => b[1].length - a[1].length)[0];
    return { families: Object.keys(by).filter((k) => k !== '-').length, unstamped: (by['-'] || []).length, drawers: big?.[1] || [], key: big?.[0] };
  });
  t.check(fam.families >= 3 && fam.unstamped === 0 && fam.drawers.length >= 3 && new Set(fam.drawers).size >= 3, `the wizard gives every unit a family: ${fam.families} families, the biggest ${fam.drawers.join(', ')}`);

  // select one unit of that family and change its first front's height in the inspector
  const r = await t.app(async (key) => {
    const M = app.model, defs = [...M.definitions.values()].filter((d) => d.spec.familyId === key);
    const units = [...M.instances.values()].filter((i) => defs.some((d) => d.id === i.defId));
    const widths = Object.fromEntries(defs.map((d) => [d.id, d.spec.w]));
    M.select([units[0].id]);
    await new Promise((res) => setTimeout(res, 150));
    const sec = document.querySelector('#inspector [data-sec="siblings"]')?.textContent || '';
    const steps0 = M.undoStack.length;
    const inp = document.querySelector('#inspector [data-zone="0"][data-zf="h"]');
    inp.value = '200'; inp.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((res) => setTimeout(res, 150));
    const own = M.definitions.get(units[0].defId).spec.zones[0].h;
    const othersBefore = defs.filter((d) => d.id !== units[0].defId).map((d) => M.definitions.get(d.id).spec.zones[0].h);
    const btn = [...document.querySelectorAll('#toasts .toast-act')].pop();
    return { n: units.length, others: units.filter((i) => i.defId !== units[0].defId).length, sec, btnText: btn?.textContent, own, othersBefore, steps0, widths };
  }, fam.key);
  t.check(/Always apply/.test(r.sec) && /Detach from family/.test(r.sec), 'the inspector shows the Siblings section with "Always apply" and "Detach from family"');
  t.check(r.own === 200 && r.othersBefore.every((h) => h !== 200) && new RegExp(`Apply to ${r.others} sibling`).test(r.btnText || ''), `changing one unit changes only it, and a toast offers "${r.btnText}"`);

  await P.click('#toasts .toast-act');
  await P.waitForTimeout(150);
  const after = await t.app(({ key, steps0, widths }) => {
    const M = app.model, defs = [...M.definitions.values()].filter((d) => d.spec.familyId === key);
    const out = { hs: defs.map((d) => d.spec.zones[0].h), widthsKept: defs.every((d) => d.spec.w === widths[d.id]), steps: M.undoStack.length - steps0 };
    M.undo();
    out.undone = [...M.definitions.values()].filter((d) => d.spec.familyId === key).every((d) => d.spec.zones[0].h !== 200);
    M.redo();
    return out;
  }, { key: fam.key, steps0: r.steps0, widths: r.widths });
  t.check(after.hs.every((h) => h === 200) && after.widthsKept, `"Apply to siblings" changes all ${after.hs.length} units and each keeps its width`);
  t.check(after.steps === 1 && after.undone, 'the edit and its siblings are one undo step: one Undo takes all of them back');

  // Always apply: the next change goes to the family at once; Detach: the unit then changes alone
  const more = await t.app(async (key) => {
    const M = app.model, wait = () => new Promise((res) => setTimeout(res, 150));
    const cb = document.querySelector('#inspector [data-fam-always]');
    cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
    await wait();
    const unit = M.selected()[0], defs = () => [...M.definitions.values()].filter((d) => d.spec.familyId === key);
    const toasts0 = document.querySelectorAll('#toasts .toast-act').length;
    app.editDef(unit.defId, 'Edit handle', (s) => { s.handle = { ...(s.handle || {}), code: 'none' }; });
    await wait();
    const always = defs().every((d) => d.spec.handle?.code === 'none') && document.querySelectorAll('#toasts .toast-act').length <= toasts0;
    app.cmd('family-detach');
    await wait();
    const detached = !M.definitions.get(unit.defId).spec.familyId;
    app.editDef(unit.defId, 'Edit plinth', (s) => { s.plinth = 150; });
    await wait();
    const alone = defs().every((d) => d.spec.plinth !== 150) && M.definitions.get(unit.defId).spec.plinth === 150;
    return { always, detached, alone };
  }, fam.key);
  t.check(more.always, '"Always apply" sends the next change to every sibling at once, without asking');
  t.check(more.detached && more.alone, 'a unit detached from its family changes alone');

  // a run's gap filler joins the family of its type
  const joined = await t.app(async () => {
    const F = await import('./js/core/families.js');
    const existing = [{ kind: 'cabinet', code: 'D600-3', spec: { familyId: 'Fx:D-3' } }];
    const fresh = [{ kind: 'cabinet', code: 'D450-3', spec: {} }, { kind: 'cabinet', code: 'B300-1D', spec: {} }, { kind: 'panel', code: 'FILL-50', spec: {} }];
    F.stampFamilies(fresh, existing);
    return fresh.map((d) => d.spec.familyId || '');
  });
  t.check(joined[0] === 'Fx:D-3' && /:B-1D$/.test(joined[1]) && !joined[2], `units added to a run join the family of their type (${joined.join(', ')})`);
}
