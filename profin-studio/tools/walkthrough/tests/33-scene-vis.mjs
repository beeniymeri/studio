// Roadmap item 32: layer and visibility sets per scene — a "Plumbing" scene hides the furniture and shows the services
// layer every time it is opened; the 👁 toggle per scene; named sets under the Outliner's tag list.
export const name = 'Item 32 · visibility per scene';

const FURNITURE = ['Cabinets', 'Fronts', 'Hardware', 'Worktop', 'Appliances', 'Accessories'];

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const P = t.page;
  const wait = (ms = 200) => P.waitForTimeout(ms);
  const state = () => t.app(() => {
    const V = app.viewer, M = app.model;
    let services = null;
    V.roomGroup.traverse((c) => { if (c.userData.tag === 'Services' && services === null) services = c.visible; });
    const cab = [...M.instances.values()].find((i) => M.definitions.get(i.defId).kind === 'cabinet');
    let cabVisible = false;
    V.objects.get(cab.id)?.traverse((c) => { if (c.userData.tag === 'Cabinets' && c.visible) cabVisible = true; });
    return { tags: { ...M.tags }, services, cabVisible, hidden: [...M.instances.values()].filter((i) => i.hidden).map((i) => i.id), steps: M.undoStack.length, top: M.lastOp()?.name };
  });

  // a water point on the back wall: the Services layer appears in the tag list
  const hasLayer = await t.app(async () => {
    const M = app.model;
    M.op('Add service', () => M.updateRoom((r) => { r.services = [{ id: 'S1', wall: r.walls[0].id, type: 'water', at: 900, w: 60, h: 60, z: 450, note: '' }]; }));
    app.ui.showTab?.('outliner');
    await new Promise((r) => setTimeout(r, 150));
    return !!document.querySelector('#tags [data-tag="Services"]');
  });
  t.check(hasLayer, 'services from a survey are their own layer, "Services", in the tag list');

  // the Plumbing scene: furniture layers off, one more unit hidden by hand
  const hiddenId = await t.app(async (FURN) => {
    for (const tag of FURN) { const cb = document.querySelector(`#tags [data-tag="${tag}"]`); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); }
    const M = app.model, i = [...M.instances.values()].find((x) => M.definitions.get(x.defId).kind !== 'cabinet');
    M.op('Show/hide', () => M.updateInstance(i.id, (x) => { x.hidden = true; }));
    app.cmd('add-scene');
    M.op('Rename scene', () => { M.scenes[M.scenes.length - 1].name = 'Plumbing'; });
    // back to everything shown, saved as "Kitchen"
    M.op('Show all', () => { for (const tg of FURN) M.tags[tg] = true; M.updateInstance(i.id, (x) => { x.hidden = false; }); });
    app.cmd('add-scene');
    M.op('Rename scene', () => { M.scenes[M.scenes.length - 1].name = 'Kitchen'; });
    return i.id;
  }, FURNITURE);
  const saved = await t.app(() => app.model.scenes.map((s) => ({ keep: s.keepVis, off: Object.entries(s.vis?.tags || {}).filter(([, v]) => v === false).map(([k]) => k), hidden: s.vis?.hidden.length })));
  t.check(saved[0].keep && saved[0].off.length === 6 && saved[0].hidden === 1 && saved[1].keep && !saved[1].off.length, `saving a scene keeps the layers and hidden units (Plumbing: ${saved[0].off.length} layers off, ${saved[0].hidden} unit hidden)`);

  // opening Plumbing: furniture gone, services shown — one undo step "Apply scene"
  const before = await state();
  await P.click('#scenes [data-scene="0"] .t1');
  await wait();
  const plumb = await state();
  t.check(FURNITURE.every((tg) => plumb.tags[tg] === false) && plumb.tags.Services !== false && plumb.services === true && plumb.cabVisible === false && plumb.hidden.includes(hiddenId), 'opening "Plumbing" hides the furniture and shows the services layer');
  t.check(plumb.steps === before.steps + 1 && /Apply scene/.test(plumb.top), 'applying the scene is one undo step ("Apply scene")');
  await P.click('#scenes [data-scene="1"] .t1');
  await wait();
  const kitchen = await state();
  t.check(FURNITURE.every((tg) => kitchen.tags[tg] !== false) && kitchen.cabVisible && !kitchen.hidden.length, 'opening "Kitchen" shows everything again');
  await P.click('#scenes [data-scene="0"] .t1');
  await wait();
  const again = await state();
  t.check(again.cabVisible === false && again.services === true, 'and "Plumbing" does it again on every visit');

  // the 👁 toggle: Kitchen stops changing the visibility
  await P.click('#scenes [data-scene="1"] [data-act="vis"]');
  await wait();
  await P.click('#scenes [data-scene="1"] .t1');
  await wait();
  const ignored = await state();
  t.check(ignored.cabVisible === false && (await t.app(() => app.model.scenes[1].keepVis)) === false, 'a scene with "remembers visibility" off leaves the layers as they are');

  // named sets under the tag list
  const sets = await t.app(async () => {
    const M = app.model, S = await import('./js/modules/scene-vis.js');
    S.saveSet(app, 'Services only');
    M.op('Show all', () => { for (const tg of Object.keys(M.tags)) M.tags[tg] = true; for (const i of M.instances.values()) M.updateInstance(i.id, (x) => { x.hidden = false; }); });
    await new Promise((r) => setTimeout(r, 150));
    const sel = document.querySelector('#tags [data-visset]');
    const options = [...(sel?.options || [])].map((o) => o.textContent);
    sel.value = '0'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 150));
    const json = M.toJSON();
    return { options, cabinetsOff: M.tags.Cabinets === false, savedSets: json.room.visSets?.length, savedScene: !!json.scenes[0].vis };
  });
  t.check(sets.options.includes('Services only') && sets.cabinetsOff, `"Save as set" keeps the visibility; the dropdown applies it (${sets.options.join(', ')})`);
  t.check(sets.savedSets === 1 && sets.savedScene, 'sets and scene visibility are saved with the project');
}
