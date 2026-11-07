// Plugins (roadmap item 23): Tools ▸ Plugins… installs a plugin from the URL of its plugin.json after a permission
// prompt, lists the installed ones (version, where it comes from, permissions), switches them off or removes them.
// Enabled plugins load at start-up, one after another; one that fails is skipped and says why.
// The API a plugin gets is js/core/api.js (docs/PLUGINS.md); the sample plugin is plugins/hello-profin/.

import { register, REGISTRY } from '../core/registry.js';
import { createAPI, checkManifest, PERMISSIONS, API_VERSION } from '../core/api.js';
import { buildToolsMenu } from '../ui/shell.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'profin-plugins';
const list = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const save = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* storage unavailable */ } };
export const loaded = new Map(); // name → { manifest, url, error? }

/** Fetch and check a plugin.json. Returns { manifest, url, entry } or throws with what is wrong. */
export async function readManifest(url) {
  const u = new URL(url, location.href);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Plugins load over http(s) only.');
  const r = await fetch(u.href, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`Could not load ${u.href} (${r.status}).`);
  let m; try { m = await r.json(); } catch { throw new Error('plugin.json is not valid JSON.'); }
  const errs = checkManifest(m);
  if (errs.length) throw new Error(`plugin.json: ${errs.join('; ')}`);
  return { manifest: m, url: u.href, entry: new URL(m.entry, u).href };
}

/** Load one installed plugin: import its entry and call activate(api) (or its default export). */
async function activate(app, rec) {
  const entry = new URL(rec.manifest.entry, rec.url).href;
  const mod = await import(/* plugin from the user's list */ entry);
  const fn = mod.activate || mod.default;
  if (typeof fn !== 'function') throw new Error('the entry module exports no activate(api) function');
  await fn(createAPI(app, rec.manifest, rec.granted));
  loaded.set(rec.manifest.name, { manifest: rec.manifest, url: rec.url });
}
async function refreshUI(app) {
  buildToolsMenu(app);
  const cat = await import('../core/catalog.js');
  const have = new Set(cat.CATALOG.map((c) => c.code));
  const add = REGISTRY.catalog.filter((c) => !have.has(c.code));
  if (add.length) cat.CATALOG.push(...add);
  for (const c of REGISTRY.categories) if (!cat.CATEGORY_ORDER.includes(c)) cat.CATEGORY_ORDER.push(c);
  app.ui?.renderCatalog?.();
  if (app.model.selection.size) app.ui?.renderInspector?.();
}

/** Install after the user allowed the permissions; returns the record. */
export async function install(app, url, granted) {
  const { manifest, url: at } = await readManifest(url);
  const rec = { url: at, manifest, granted: granted ?? manifest.permissions, enabled: true, installed: Date.now() };
  if (loaded.has(manifest.name)) throw new Error(`A plugin called "${manifest.name}" is already loaded: remove it first, then reload.`);
  await activate(app, rec);
  save([...list().filter((x) => x.manifest.name !== manifest.name), rec]);
  await refreshUI(app);
  return rec;
}

function promptHTML({ manifest: m, url }) {
  const host = new URL(url).host, same = host === location.host;
  return `<p><b>${esc(m.title || m.name)}</b> ${esc(m.version)}${m.author ? ` by ${esc(m.author)}` : ''}<br><span class="hint-inline">from ${esc(host)}${same ? ' (this site)' : ''}</span></p>
    ${m.description ? `<p>${esc(m.description)}</p>` : ''}
    <p>It asks to:</p><ul class="pl-perms">${m.permissions.map((p) => `<li>${esc(PERMISSIONS[p])}</li>`).join('') || '<li>Nothing beyond showing messages</li>'}</ul>
    <p class="hint">A plugin runs inside PROFIN Studio with your access to this browser and your projects. The permissions are what it gets through the plugin API and what you agree to, not a sandbox. Install plugins only from people you trust.</p>
    <div class="btn-row"><button class="btn primary" data-pl="allow">Allow and install</button><button class="btn" data-pl="cancel">Cancel</button></div>`;
}

async function pluginsDialog(app) {
  const body = app.modal('Plugins', '', { narrow: true });
  const draw = () => {
    const L = list();
    body.innerHTML = `<p>Plugins add commands, catalogue units, inspector sections, report tabs and design rules through the plugin API ${API_VERSION}. <span class="hint-inline">docs/PLUGINS.md tells how to write one.</span></p>
      <div class="pl-list">${L.map((x, i) => { const st = loaded.get(x.manifest.name); return `<div class="pl-item"><div><b>${esc(x.manifest.title || x.manifest.name)}</b> ${esc(x.manifest.version)} <span class="hint-inline">${esc(new URL(x.url).host)}</span>
        <div class="hint-inline">${x.granted.map((p) => esc(p)).join(' · ') || 'no permissions'}${x.error ? ` · <span class="pl-err">${esc(x.error)}</span>` : st ? ' · loaded' : x.enabled ? ' · loads after a reload' : ' · off'}</div></div>
        <label class="check"><input type="checkbox" data-pl-on="${i}" ${x.enabled ? 'checked' : ''}/> on</label><button class="btn" data-pl-rm="${i}">Remove</button></div>`; }).join('') || '<p class="hint">No plugins installed.</p>'}</div>
      <h4>Install a plugin</h4>
      <div class="btn-row"><input data-pl="url" placeholder="https://…/plugin.json" style="flex:1"/><button class="btn" data-pl="read">Install…</button></div>
      <p class="hint">The sample: <code>${esc(new URL('plugins/hello-profin/plugin.json', location.href).href)}</code>. Switching off or removing takes effect after a reload.</p>
      <div data-pl="out"></div>`;
  };
  let pending = null;
  body.onclick = async (e) => {
    const b = e.target.closest('[data-pl],[data-pl-rm]');
    if (!b) return;
    const out = body.querySelector('[data-pl="out"]');
    try {
      if (b.dataset.pl === 'read') { pending = await readManifest(body.querySelector('[data-pl="url"]').value.trim()); out.innerHTML = promptHTML(pending); }
      else if (b.dataset.pl === 'allow' && pending) { const r = await install(app, pending.url); pending = null; app.toast(`Plugin ${r.manifest.title || r.manifest.name} installed.`); draw(); }
      else if (b.dataset.pl === 'cancel') { pending = null; out.innerHTML = ''; }
      else if (b.dataset.plRm) { const L = list(), x = L[+b.dataset.plRm]; if (!confirm(`Remove the plugin "${x.manifest.title || x.manifest.name}"? It goes after a reload.`)) return; L.splice(+b.dataset.plRm, 1); save(L); draw(); }
    } catch (err) { out.innerHTML = `<p class="pl-err">${esc(err.message)}</p>`; }
  };
  body.onchange = (e) => { const i = e.target.dataset.plOn; if (i == null) return; const L = list(); L[+i].enabled = e.target.checked; save(L); draw(); };
  draw();
}

register.command('plugins', pluginsDialog, { menu: 'tools', label: 'Plugins…', group: 'Tools', desc: 'Install plugins from a URL, see their permissions, switch them off' });
register.sq({ 'Plugins…': 'Shtesat…', Plugins: 'Shtesat', 'Allow and install': 'Lejo dhe instalo', 'Install a plugin': 'Instalo një shtesë', 'No plugins installed.': 'Asnjë shtesë e instaluar.', Remove: 'Hiq' });

(REGISTRY.onStart ||= []).push(async (app) => {
  const css = document.createElement('style');
  css.textContent = `.pl-item { display: flex; gap: 8px; align-items: center; border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; margin: 6px 0; } .pl-item > div { flex: 1; }
    .pl-err { color: var(--danger, #c62828); } .pl-perms li { margin: 2px 0; }`;
  document.head.appendChild(css);
  const L = list();
  let changed = false;
  for (const rec of L) {
    if (!rec.enabled) continue;
    try { await activate(app, rec); if (rec.error) { delete rec.error; changed = true; } } catch (e) { rec.error = e.message; changed = true; console.error(`Plugin ${rec.manifest?.name} failed:`, e); app.toast(`Plugin ${rec.manifest?.title || rec.manifest?.name} could not load: ${e.message}`, 'warn'); }
  }
  if (changed) save(L);
  if (loaded.size) await refreshUI(app);
});
