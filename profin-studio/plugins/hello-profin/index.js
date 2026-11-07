// Hello PROFIN — the sample plugin (docs/PLUGINS.md). A plugin is an ES module whose activate(api) registers what it
// adds through api.register; `api` only has what plugin.json asked for and the user allowed.
export function activate(api) {
  const counts = () => {
    const defs = new Map(api.model.definitions().map((d) => [d.id, d]));
    const by = {};
    for (const i of api.model.instances()) { const k = defs.get(i.defId)?.kind || 'unknown'; by[k] = (by[k] || 0) + 1; }
    return Object.entries(by).sort((a, b) => b[1] - a[1]);
  };
  const table = () => `<table class="grid"><thead><tr><th>Kind</th><th class="num">Units</th></tr></thead><tbody>${counts().map(([k, n]) => `<tr><td>${k}</td><td class="num">${n}</td></tr>`).join('')}</tbody></table>`;

  // a command in Tools ▸ Plugins (also in Ctrl K)
  api.register.command('hello-count', () => {
    const runs = (api.storage.get('runs') || 0) + 1;
    api.storage.set('runs', runs);
    api.app.modal('Units by kind', `${table()}<p class="hint">Hello PROFIN has counted ${runs} time${runs > 1 ? 's' : ''} in this browser.</p>`, { narrow: true });
  }, { label: 'Count units by kind', desc: 'Hello PROFIN: how many units of each kind the project has' });

  // a report tab
  api.register.reportTab({ id: 'hello-kinds', label: 'Units by kind', html: () => table() });

  // an inspector section for cabinets: the width class, and a button that changes the project (one undo step)
  api.register.inspector({
    id: 'hello-width', title: 'Width class (Hello PROFIN)',
    applies: (spec) => !!spec && typeof spec.w === 'number',
    html: (spec) => `<p>${spec.w < 300 ? 'Narrow' : spec.w <= 600 ? 'Standard' : 'Wide'} · ${spec.w} mm</p><button class="btn" data-hello-tag>Tag the selection as checked</button>`,
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-hello-tag]')) return;
    const ids = api.model.selection();
    api.model.op('Tag as checked', (model) => { for (const id of ids) model.updateInstance(id, (i) => { i.checked = true; }); });
    api.app.toast(`${ids.length} unit${ids.length > 1 ? 's' : ''} tagged as checked.`);
  });

  // a catalogue unit in its own category
  api.register.category('Hello PROFIN');
  api.register.catalog([api.catalogItem({ code: 'HELLO-B450', category: 'Hello PROFIN', name: 'Hello base 450', type: 'base', w: 450 })]);

  // a design rule: runs after every change, inside it; a note explains it
  api.register.constraint((model, changes) => {
    const defs = new Set(changes.defs);
    for (const id of changes.insts) { const i = model.instances.get(id); if (i) defs.add(i.defId); }
    for (const id of defs) {
      const d = model.definitions.get(id);
      if (d?.kind === 'cabinet' && d.spec?.w < 150) return `Hello PROFIN: ${d.label || d.name} is only ${d.spec.w} mm wide.`;
    }
    return null;
  });
  api.register.sq({ 'Count units by kind': 'Numëro njësitë sipas llojit', 'Units by kind': 'Njësitë sipas llojit' });
}
