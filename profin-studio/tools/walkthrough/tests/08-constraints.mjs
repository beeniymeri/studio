// Roadmap item 6: constraint-aware units.
export const name = 'Item 6 · constraint-aware units';

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600, wallUnits: true, wallH: 720, talls: true });

  const base = await t.app(() => {
    const M = app.model, wt = [...M.instances.values()].find((i) => M.definitions.get(i.defId).kind === 'worktop');
    const wd = M.definitions.get(wt.defId);
    return { band: M.room.wallBand, over: wd.spec.over?.length, extend: wd.spec.extend, wtId: wt.id, z: wt.pos[2], w: wd.spec.w, pos: wt.pos.slice() };
  });
  t.check(base.band?.bottom === 1450 && base.band?.top === 2170, `the wizard sets the wall-unit band (${base.band?.bottom}–${base.band?.top} mm)`);
  t.check(base.over >= 4, `the worktop remembers the ${base.over} units under it`);

  // ---- the plinth on a run moves the worktop (Run section), one undo step
  const pl = await t.app(async ({ wtId }) => {
    const M = app.model, u = [...M.instances.values()].find((i) => /^S[0-9]/.test(M.definitions.get(i.defId).code));
    M.select([u.id]);
    await new Promise((r) => setTimeout(r, 30));
    const steps0 = M.undoStack.length, inp = document.querySelector('#inspector [data-run="plinth"]');
    inp.value = '120'; inp.dispatchEvent(new Event('change', { bubbles: true }));
    const wt = M.instances.get(wtId);
    return { z: wt.pos[2], steps: M.undoStack.length - steps0 };
  }, base);
  t.check(pl.z === base.z + 20 && pl.steps === 1, `plinth 120 lifts the worktop 20 mm in the same step (${base.z} → ${pl.z})`);
  await t.app(() => app.model.undo());
  t.check((await t.app(({ wtId }) => app.model.instances.get(wtId).pos[2], base)) === base.z, 'undo puts both back');

  // ---- a plain edit of one unit (no Run section): the worktop is fitted again
  const one = await t.app(({ wtId }) => {
    const M = app.model, insts = [...M.instances.values()].filter((i) => M.definitions.get(i.defId).kind === 'cabinet' && i.pos[2] === 0 && i.pos[1] === -564);
    const last = insts.sort((a, b) => b.pos[0] - a.pos[0])[0];
    const w0 = M.definitions.get(M.instances.get(wtId).defId).spec.w;
    M.op('Move', () => M.updateInstance(last.id, (i) => { i.pos = [i.pos[0] + 150, i.pos[1], i.pos[2]]; }));
    return { w0, w1: M.definitions.get(M.instances.get(wtId).defId).spec.w, last: M.lastOp()?.name };
  }, base);
  t.check(one.w1 === one.w0 + 150 && one.last === 'Move', `moving the end unit 150 mm stretches the worktop with it (${one.w0} → ${one.w1})`);
  await t.app(() => app.model.undo());

  // ---- the wall-unit band: raised above it, a wall unit snaps back and the status bar says why
  const band = await t.app(async () => {
    const M = app.model, wu = [...M.instances.values()].find((i) => M.definitions.get(i.defId).spec?.type === 'wall');
    const z0 = wu.pos[2], steps0 = M.undoStack.length;
    M.op('Move', () => M.updateInstance(wu.id, (i) => { i.pos = [i.pos[0], i.pos[1], i.pos[2] + 400]; }));
    await new Promise((r) => setTimeout(r, 20));
    const r = { id: wu.id, z0, z: wu.pos[2], status: document.querySelector('#status').textContent, steps: M.undoStack.length - steps0 };
    return r;
  });
  t.check(band.z === band.z0, `raised 400 mm, it is put back in the band (z ${band.z})`);
  t.check(/kept in the band: top at 2170 mm/.test(band.status), `the status bar says why ("${band.status}")`);
  t.check(band.steps === 1, 'one undo step');

  // ---- the same unit, freed from the band, may go up
  const free = await t.app(({ id }) => {
    const M = app.model;
    M.select([id]);
    M.op('Free of the band', () => M.updateInstance(id, (i) => { i.freeBand = true; }));
    M.op('Move', () => M.updateInstance(id, (i) => { i.pos = [i.pos[0], i.pos[1], i.pos[2] + 400]; }));
    const z = M.instances.get(id).pos[2];
    M.undo(); M.undo();
    return z;
  }, band);
  t.check(free === band.z0 + 400, 'a unit freed from the band can leave it');

  // ---- the Scene inspector's Rules switch the band off
  const off = await t.app(async ({ id }) => {
    const M = app.model;
    M.clearSelection();
    await new Promise((r) => setTimeout(r, 30));
    const cb = document.querySelector('#inspector [data-sec="rules"] [data-rule="band"]');
    if (!cb) return { has: false };
    cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
    M.op('Move', () => M.updateInstance(id, (i) => { i.pos = [i.pos[0], i.pos[1], i.pos[2] + 300]; }));
    const z = M.instances.get(id).pos[2];
    M.undo(); M.undo();
    return { has: true, z };
  }, band);
  t.check(off.has && off.z === band.z0 + 300, 'Scene ▸ Rules turns the band off');

  // ---- tall units: a warning, not a silent change; one click lines them up
  const tall = await t.app(async () => {
    const M = app.model, { tallLine } = await import('./js/core/constraints.js');
    const tu = [...M.instances.values()].find((i) => ['tall'].includes(M.definitions.get(i.defId).spec?.type));
    if (!tu) return null;
    const before = tallLine(M, tu);
    M.select([tu.id]);
    await new Promise((r) => setTimeout(r, 30));
    const note = document.querySelector('#inspector [data-sec="unit-rules"] .note-bar')?.textContent || '';
    document.querySelector('#inspector [data-unit-rule="matchLine"]')?.click();
    return { before, note, after: tallLine(M, M.instances.get(tu.id)), last: M.lastOp()?.name };
  });
  t.check(tall?.before, `a tall unit off the wall units' top line is found (${tall?.before?.top} vs ${tall?.before?.line} mm)`);
  t.check(/Top line/.test(tall?.note || ''), 'the inspector warns about it');
  t.check(tall && !tall.after && tall.last === 'Match the top line', '"Match the wall units" lines it up');
}
