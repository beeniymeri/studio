// Roadmap item 24: AI assistant — prompt → plan → approve → one undo step; layout suggestions; finishes in plain words.
// The model call is replaced by a stand-in that answers in the same schema (no API credentials in the walkthrough).
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 24 · AI assistant';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true, talls: true });
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  let seen = null;
  const assistant = async (prompt, context, { schema, system }) => {
    seen = { prompt, units: context.units.length, styles: context.styles.length, fronts: context.materials.front.length, catalogue: context.catalogue.length, schemaOps: schema.properties.actions.items.properties.op.enum, system: system.length };
    const tall = context.units.find((u) => u.type === 'tall'), oak = context.materials.front.find((m) => /oak/i.test(m.name) && m.code !== tall.front) || context.materials.front.find((m) => m.code !== tall.front);
    const blank = { ids: [], dx: null, dy: null, dz: null, angle: null, width: null, style: null, part: null, material: null, code: null, x: null, y: null, open: null };
    return { summary: 'Move the tall unit and give the fronts oak.', actions: [
      { ...blank, op: 'move', ids: [tall.id], dx: 600, dy: 0, dz: 0, why: 'more room by the fridge' },
      { ...blank, op: 'set_material', part: 'front', material: oak.code, why: 'oak fronts' },
      { ...blank, op: 'delete', ids: ['I-does-not-exist'], why: 'a unit the model made up' },
    ] };
  };
  const server = await createServer({ dataDir: ':memory:', devLinks: true, assistant });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`, P = t.page;
  try {
    // ---- offline (not signed in): finishes in plain words
    const off = await t.app(async () => {
      const A = await import('./js/modules/assistant.js');
      const p = await A.planFor(app, 'Oak fronts, white worktop and a grey floor');
      const { materialName, board } = await import('./js/core/materials.js');
      return { offline: p.offline, acts: p.actions.map((a) => `${a.part}:${materialName(a.material)}:${board(a.material)?.group || ''}`) };
    });
    t.check(off.offline && off.acts.length >= 2 && /front:.*oak/i.test(off.acts.join()) && /worktop:.*white.*:Worktops/i.test(off.acts.join()), `offline, finishes in plain words become actions (${off.acts.join(' · ')})`);

    // ---- signed in: the plan from the assistant, reviewed, run as one step
    const before = await t.app(async (base) => {
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ana@example.com'); await app.cloud.verify(r.devToken); app.closeModal();
      const M = app.model, tall = [...M.instances.values()].find((i) => M.definitions.get(i.defId).spec?.type === 'tall');
      return { x: tall.pos[0], id: tall.id, undo: M.undoStack.length, front: M.definitions.get(tall.defId).spec.mat.front };
    }, base);
    await t.app(() => app.cmd('assistant'));
    await P.fill('[data-as="prompt"]', 'Move the tall unit 600 mm right and make the fronts oak');
    await P.click('[data-as="ask"]');
    await P.waitForSelector('[data-as-pick]');
    const plan = await P.evaluate(() => ({ text: document.querySelector('.as-plan').textContent, boxes: [...document.querySelectorAll('[data-as-pick]')].map((b) => [b.checked, b.disabled]) }));
    t.check(seen?.units > 20 && seen.styles >= 3 && seen.fronts > 3 && seen.catalogue > 20 && seen.schemaOps.includes('set_material'), `the assistant gets the project and the action schema (${seen?.units} units, ${seen?.fronts} front materials, ${seen?.catalogue} catalogue codes)`);
    t.check(plan.boxes.length === 3 && plan.boxes[2][1] && plan.boxes.slice(0, 2).every(([c, d]) => c && !d), 'the plan is shown with its actions ticked; one naming a unit that does not exist is refused');
    t.check(/none of the units exist/.test(plan.text), 'and says why');
    await P.click('[data-as="run"]');
    await P.waitForFunction(() => /moved 1/.test(document.querySelector('#modal-body .ok')?.textContent || ''), null, { polling: 100, timeout: 5000 });
    const after = await t.app((b) => { const M = app.model, i = M.instances.get(b.id); return { x: i.pos[0], undo: M.undoStack.length, front: M.definitions.get(i.defId).spec.mat.front, name: M.lastOp()?.name }; }, before);
    t.check(after.x === before.x + 600 && after.front !== before.front, `the approved actions ran: tall unit moved 600 mm, fronts ${after.front}`);
    t.check(after.undo === before.undo + 1 && /^Assistant: /.test(after.name), `as one undo step ("${after.name}")`);
    const undone = await t.app((b) => { app.model.undo(); const M = app.model, i = M.instances.get(b.id); return { x: i.pos[0], front: M.definitions.get(i.defId).spec.mat.front }; }, before);
    t.check(undone.x === before.x && undone.front === before.front, 'one undo takes all of it back');

    // ---- layout suggestions: three, scored, pictured; the project is left as it was
    await P.click('[data-as="layouts"]');
    await P.waitForSelector('.as-lay', { timeout: 60000 });
    const lay = await P.evaluate(() => [...document.querySelectorAll('.as-lay')].map((e) => ({ t: e.textContent.replace(/\s+/g, ' ').trim(), img: e.querySelector('img').src.length })));
    const kept = await t.app((b) => ({ undo: app.model.undoStack.length, x: app.model.instances.get(b.id)?.pos[0] }), before);
    t.check(lay.length === 3 && lay.every((l) => l.img > 1000 && /triangle/.test(l.t)), `three layouts with a picture, the checks and the work triangle (${lay.map((l) => l.t.split(' Use')[0]).join(' | ')})`);
    t.check(kept.undo === before.undo && kept.x === before.x, 'trying them leaves the project and its undo history as they were');
    await P.click('[data-as-use="0"]');
    await P.waitForFunction(() => /built \(one undo step\)/.test(document.querySelector('#modal-body .ok')?.textContent || ''), null, { polling: 100, timeout: 5000 });
    t.check(true, 'the best one is built with one click');
    await t.app(() => app.closeModal());
  } finally { await server.closeAll(); }
}
