// Roadmap item 23: public API and plugins — install the sample plugin from its URL with the permission prompt.
export const name = 'Item 23 · plugin API and plugins';

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600, wallUnits: false });
  const P = t.page;

  // ---- the API itself: frozen, permission-scoped, a checked manifest
  const api = await t.app(async () => {
    const A = await import('./js/core/api.js');
    const x = A.createAPI(app, { name: 'probe', version: '1.0.0' }, ['commands']);
    let denied = '';
    try { x.register.reportTab({ id: 'x', label: 'x', html: () => '' }); } catch (e) { denied = e.message; }
    const before = x.register.command;
    try { x.register.command = null; x.version = 'x'; } catch { /* strict code throws; this page code just doesn't change it */ }
    const { register } = await import('./js/core/registry.js');
    return { version: x.version, frozen: x.register.command === before && x.version === A.API_VERSION && Object.isFrozen(x) && Object.isFrozen(x.register) && Object.isFrozen(register), denied, noModel: x.model === undefined && x.storage === undefined, bad: A.checkManifest({ name: 'Bad Name', version: '1', entry: 'x.txt', api: '2', permissions: ['root'] }) };
  });
  t.check(api.frozen && api.noModel, `the API object (${api.version}) and the core register are frozen; it has only what was granted`);
  t.check(/no "reports" permission/.test(api.denied), `a hook without its permission says which one is missing ("${api.denied}")`);
  t.check(api.bad.length === 5, `a bad plugin.json is refused with every problem named (${api.bad.length}: ${api.bad[0]} …)`);

  // ---- install the sample from its URL: the prompt shows the host and the permissions
  await t.app(() => app.cmd('plugins'));
  await P.waitForSelector('[data-pl="url"]');
  const url = new URL('plugins/hello-profin/plugin.json', P.url()).href;
  await P.fill('[data-pl="url"]', url);
  await P.click('[data-pl="read"]');
  await P.waitForSelector('[data-pl="allow"]');
  const prompt = await P.evaluate(() => ({ text: document.querySelector('[data-pl="out"]').textContent, perms: document.querySelectorAll('.pl-perms li').length }));
  t.check(/Hello PROFIN/.test(prompt.text) && /this site/.test(prompt.text) && prompt.perms === 8 && /not a sandbox/.test(prompt.text), `the install prompt names the plugin, where it comes from and its ${prompt.perms} permissions`);
  await P.click('[data-pl="allow"]');
  await P.waitForFunction(() => /loaded/.test(document.querySelector('.pl-list')?.textContent || ''), null, { polling: 100, timeout: 10000 });
  t.check(true, 'Allow installs and loads it');
  await t.app(() => app.closeModal());

  // ---- what it added
  const added = await t.app(async () => {
    const tools = document.querySelector('#tools-menu')?.textContent || '';
    app.cmd('hello-count');
    await new Promise((r) => setTimeout(r, 200));
    const modal = document.querySelector('#modal-body')?.textContent || '';
    app.closeModal();
    const { REGISTRY } = await import('./js/core/registry.js'), cat = await import('./js/core/catalog.js');
    const item = cat.CATALOG.find((c) => c.code === 'HELLO-B450');
    const def = item && cat.buildDef(cat.fromCatalog(item));
    return { tools: /Count units by kind/.test(tools), modal, tab: REGISTRY.reportTabs.some((x) => x.id === 'hello-kinds'), item: !!item, parts: def?.parts?.length || 0, cats: cat.CATEGORY_ORDER.includes('Hello PROFIN') };
  });
  t.check(added.tools, 'its command is in the Tools menu');
  t.check(/cabinet/.test(added.modal) && /counted 1 time/.test(added.modal), 'the command reads the project and keeps a count in its own storage');
  t.check(added.tab, 'its report tab is registered');
  t.check(added.item && added.cats && added.parts > 4, `its catalogue unit builds with the cabinet engine (${added.parts} parts)`);
  // the inspector section and a change through api.model.op (one undo step)
  const tag = await t.app(async () => {
    const i = [...app.model.instances.values()].find((x) => app.model.definitions.get(x.defId).kind === 'cabinet');
    app.model.select([i.id]);
    await new Promise((r) => setTimeout(r, 300));
    const sec = document.querySelector('details[data-sec="hello-width"]');
    if (sec) sec.open = true;
    const text = sec?.textContent || '';
    document.querySelector('[data-hello-tag]')?.click();
    return { text, checked: app.model.instances.get(i.id).checked === true, undo: app.model.lastOp()?.name };
  });
  t.check(/Width class/.test(tag.text) && /(Narrow|Standard|Wide) ·/.test(tag.text), `its inspector section shows on a cabinet (${tag.text.replace(/\s+/g, ' ').trim().slice(0, 50)})`);
  t.check(tag.checked && tag.undo === 'Tag as checked (Hello PROFIN)', `its change is one undo step named after it ("${tag.undo}")`);
  const rule = await t.app(() => new Promise((res) => {
    const i = [...app.model.instances.values()].find((x) => app.model.definitions.get(x.defId).kind === 'cabinet');
    const off = app.model.on((type, d) => { if (type === 'op') { off(); res(d.notes || []); } });
    app.model.op('Narrow', () => app.model.updateDefinition(i.defId, (d) => { d.spec.w = 120; }));
  }));
  t.check(rule.some((n) => /Hello PROFIN: .* is only 120 mm wide/.test(n)), `its design rule runs inside the op ("${rule.find((n) => /Hello/.test(n))}")`);

  // ---- after a reload it loads again; switched off, it does not
  await t.app(() => sessionStorage.setItem('walkthrough-keep', '1'));
  await P.reload({ waitUntil: 'load' });
  await P.waitForFunction(() => window.app?.viewer, null, { timeout: 60000 });
  await P.waitForFunction(() => !!window.app.cmd && document.querySelector('#tools-menu')?.textContent.includes('Count units by kind'), null, { polling: 200, timeout: 20000 });
  t.check(true, 'after a reload the plugin loads again at start-up');
  await t.app(() => { const L = JSON.parse(localStorage.getItem('profin-plugins')); L[0].enabled = false; localStorage.setItem('profin-plugins', JSON.stringify(L)); });
  await P.reload({ waitUntil: 'load' });
  await P.waitForFunction(() => window.app?.viewer, null, { timeout: 60000 });
  await P.waitForTimeout(1500);
  t.check(!(await P.evaluate(() => document.querySelector('#tools-menu')?.textContent.includes('Count units by kind'))), 'switched off, it stays out after a reload');
  // a broken URL says why
  const err = await t.app(async () => { const m = await import('./js/modules/plugins.js'); try { await m.readManifest('plugins/nope/plugin.json'); return ''; } catch (e) { return e.message; } });
  t.check(/Could not load .*404/.test(err), `a wrong URL says why ("${err}")`);
}
