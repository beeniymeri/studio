// Roadmap item 38: standards profiles per country — the wizard offers the profile; switching UK → DIN changes the
// plinth, carcass height and wall-unit band of a fresh kitchen in one step; hand-made changes stay until re-applied.
export const name = 'Item 38 · standards profiles';

const snap = () => {
  const M = app.model, V = app.viewer, all = [...M.instances.values()].map((i) => ({ i, d: M.definitions.get(i.defId) }));
  const base = all.find((x) => x.d.kind === 'cabinet' && ['base', 'drawers'].includes(x.d.spec.type));
  const walls = all.filter((x) => x.d.kind === 'cabinet' && x.d.spec.type === 'wall');
  const wt = all.find((x) => x.d.kind === 'worktop'), hob = all.find((x) => x.d.spec?.family === 'hob');
  return { std: M.room.standard, plinth: base.d.spec.plinth, h: base.d.spec.h, side: base.d.spec.gaps.side, band: M.room.wallBand?.bottom, wallZ: [...new Set(walls.map((x) => x.i.pos[2]))], wtTop: Math.round(V.selectionBounds([wt.i.id]).max[2]), wtBottom: Math.round(V.selectionBounds([wt.i.id]).min[2]), hobZ: hob?.i.pos[2], steps: M.undoStack.length };
};

export default async function (t) {
  // the generic profile is what the studio always did
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true, wallH: 720 });
  const G = await t.app(snap);
  t.check(G.std === 'GEN' && G.plinth === 100 && G.h === 720 && G.band === 1450 && G.wtTop === 850, `the generic profile keeps the studio's heights (plinth ${G.plinth}, carcass ${G.h}, worktop ${G.wtTop}, wall units from ${G.band})`);

  // the wizard: United Kingdom
  await t.app(async () => {
    app.cmd('wizard');
    await new Promise((r) => setTimeout(r, 300));
    const b = document.querySelector('#modal-body'), set = (sel, v) => { b.querySelector(sel).value = v; };
    b.querySelector('[data-layout="L"]').click();
    set('[data-o="width"]', '3600'); set('[data-o="depth"]', '3200'); set('[data-o="wallH"]', '720'); set('[data-o="talls"]', '0');
    if (b.querySelector('[data-o="realProps"]')) set('[data-o="realProps"]', '0');
    set('[data-std-w]', 'UK');
    b.querySelector('[data-generate]').click();
    await new Promise((r) => setTimeout(r, 900));
  });
  const UK = await t.app(snap);
  t.check(UK.std === 'UK' && UK.plinth === 150 && UK.h === 720 && UK.side === 3 && UK.band === 1400 && UK.wallZ.every((z) => z === 1400) && UK.wtBottom === 870, `the wizard offers the profile: UK gives a 150 plinth, carcass top / worktop at ${UK.wtBottom}, wall units from ${UK.band}, 3 mm gaps`);

  // a unit changed by hand keeps that value through the switch
  const handId = await t.app(() => { const M = app.model, i = [...M.instances.values()].find((x) => { const d = M.definitions.get(x.defId); return d.kind === 'cabinet' && d.spec.type === 'drawers'; }); app.model.makeUnique?.(i.id); const d = M.definitions.get(M.instances.get(i.id).defId); app.editDef(d.id, 'Edit gaps', (s) => { s.gaps = { ...s.gaps, side: 5 }; }); return i.id; });

  // Scene ▸ Standard: Germany (DIN), in one step
  await t.app(async () => {
    app.model.clearSelection(); app.ui.renderInspector?.();
    await new Promise((r) => setTimeout(r, 150));
    const sel = document.querySelector('#inspector [data-std]');
    sel.value = 'DE'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 500));
  });
  const DE = await t.app(snap);
  t.check(DE.std === 'DE' && DE.plinth === 100 && DE.h === 780 && DE.side === 2 && DE.band === 1450 && DE.wallZ.every((z) => z === 1450), `switching UK → DIN changes the plinth (150 → ${DE.plinth}), the carcass (720 → ${DE.h}) and the wall-unit band (1400 → ${DE.band})`);
  t.check(DE.wtBottom === 880 && DE.hobZ === DE.wtTop && DE.steps === UK.steps + 2, `worktops and the hob follow (worktop on the carcass at ${DE.wtBottom}, hob on it at ${DE.hobZ}); the switch is one undo step`);
  const kept = await t.app((id) => { const M = app.model; return M.definitions.get(M.instances.get(id).defId).spec.gaps.side; }, handId);
  t.check(kept === 5, 'a side gap changed by hand (5 mm) stays through the switch');

  // re-apply forces it; a new unit from the catalogue follows the room's standard; saved with the project
  const re = await t.app(async (id) => {
    const M = app.model, C = await import('./js/core/catalog.js');
    M.select([id]);
    app.cmd('standard-reapply');
    const plinth = M.definitions.get(M.instances.get(id).defId).spec.gaps.side;
    const fresh = C.fromCatalog(C.CATALOG.find((c) => c.code === 'B600-2D'));
    return { plinth, fresh: [fresh.spec.h, fresh.spec.plinth], saved: M.toJSON().room.standard };
  }, handId);
  t.check(re.plinth === 2, 'Re-apply standard gives the hand-changed unit the profile\'s side gap (2 mm)');
  t.check(re.fresh[0] === 780 && re.fresh[1] === 100 && re.saved === 'DE', `new units from the catalogue follow DIN (${re.fresh.join(' / ')}), and the profile is saved with the project`);

  // undo the switch: back to UK
  const back = await t.app(() => { const M = app.model; M.undo(); M.undo(); return { std: M.room.standard, band: M.room.wallBand.bottom }; });
  t.check(back.std === 'UK' && back.band === 1400, 'undo goes back to the UK profile');
}
