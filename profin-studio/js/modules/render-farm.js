// Cloud render farm (roadmap item 11): Tools ▸ Presentation ▸ Render in the cloud… sends the project with the chosen
// views (saved scenes and/or the current view), quality and size to the cloud queue, where GPU workers render it with
// PROFIN Render (cloud/render-worker.mjs). The dialog lists the jobs with their progress, cancels them and downloads
// the images (and the render elements when asked). Prices are worked out by the server from the tiers; nothing is
// charged here.
import { register } from '../core/registry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const TIERS = {
  quality: { draft: ['Draft', 0.5], good: ['Good', 1], high: ['High', 2.5], ultra: ['Final', 6] },
  output: { preview: ['640×360', 0.23], hd720: ['1280×720', 0.92], hd: ['1920×1080', 2.07], qhd: ['2560×1440', 3.69], uhd: ['3840×2160 (4K)', 8.29], square: ['2000×2000', 4], portrait: ['1440×1800', 2.59] },
};
/** The same formula as the server (cloud/server.mjs renderPrice), for the estimate before sending. */
export const estimate = (q, o, views, elements) => Math.round(Math.max(0.1, 0.15 * TIERS.output[o][1] * TIERS.quality[q][1]) * (elements ? 1.25 : 1) * views * 100) / 100;
const money = (v) => `€ ${v.toFixed(2)}`;

/** The views of a job: chosen saved scenes, plus the current view when `current`. */
function viewsOf(app, ids, current) {
  const V = app.viewer, M = app.model, out = [];
  if (current) out.push({ name: 'Current view', p: V.camera.position.toArray().map((v) => +v.toFixed(2)), t: V.controls.target.toArray().map((v) => +v.toFixed(2)), fov: V.persp.fov });
  for (const i of ids) { const s = M.scenes[i]; if (s?.p && s?.t) out.push({ name: s.name || `Scene ${i + 1}`, p: s.p, t: s.t, ...(s.fov ? { fov: s.fov } : {}) }); }
  return out;
}

/** Send a job; returns { id, price, ahead }. */
export async function sendRender(app, { quality = 'good', output = 'hd', elements = false, scenes = [], current = true, samples } = {}) {
  if (!app.cloudSync?.project) await app.cloudPush({ create: true });
  const views = viewsOf(app, scenes, current);
  if (!views.length) throw new Error('Choose at least one view.');
  const P = app.cloudSync.project;
  return app.cloud.api('POST', '/api/renders', { company: P.company, project: P.id, name: app.projectName(), data: app.model.toJSON({ assets: true }), settings: { quality, output, elements, lighting: app.studio.settings.lighting, ...(samples ? { samples } : {}) }, scenes: views });
}

async function download(app, job, file) {
  const link = job.links?.[file]; // a signed link (expires in an hour) — or the session
  const r = link ? await fetch(`${app.cloud.base}${link}`) : await fetch(`${app.cloud.base}/api/renders/${job.id}/files/${encodeURIComponent(file)}`, { headers: { Authorization: `Bearer ${app.cloud.token}` } });
  if (!r.ok) throw new Error(`Download failed (${r.status})`);
  app.download(`${job.name.replace(/[^\w-]+/g, '-')}-${file}`, await r.blob());
}

async function dialog(app) {
  if (!app.cloud?.signedIn) { app.toast('Sign in to the cloud to render there.'); return app.cmd('cloud-signin'); }
  const M = app.model, st = { quality: 'good', output: 'hd', elements: false, current: true, scenes: new Set() };
  const body = app.modal('Render in the cloud', '', { narrow: true });
  let jobs = [], timer = 0;
  const company = () => app.cloudSync?.project?.company || app.cloud.user?.companies?.[0]?.id;
  const n = () => st.scenes.size + (st.current ? 1 : 0);
  const draw = () => {
    body.innerHTML = `<p>The views render on GPU servers with PROFIN Render while you keep working. You get the PNGs${st.elements ? ' and the render elements' : ''} here when they are done.</p>
      <h4>Views</h4><div class="rf-views"><label class="check"><input type="checkbox" data-rf-current ${st.current ? 'checked' : ''}/> The current view</label>
      ${M.scenes.map((s, i) => `<label class="check"><input type="checkbox" data-rf-scene="${i}" ${st.scenes.has(i) ? 'checked' : ''}/> ${esc(s.name || `Scene ${i + 1}`)}</label>`).join('')}</div>
      <div class="fields"><label class="f"><span>Quality</span><select data-rf="quality">${Object.entries(TIERS.quality).map(([k, [l]]) => `<option value="${k}" ${k === st.quality ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f"><span>Size</span><select data-rf="output">${Object.entries(TIERS.output).map(([k, [l]]) => `<option value="${k}" ${k === st.output ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <label class="check"><input type="checkbox" data-rf="elements" ${st.elements ? 'checked' : ''}/> Render elements too (albedo, normal, depth: +25 %)</label>
      <div class="btn-row"><button class="btn primary" data-rf-go ${n() ? '' : 'disabled'}>Render ${n()} view${n() === 1 ? '' : 's'} · ${money(estimate(st.quality, st.output, n(), st.elements))}</button></div>
      <p class="hint">Per view: € 0.15 × megapixels × quality (Draft ½, Good 1, High 2½, Final 6), at least € 0.10. The price is shown and kept with the job; billing is not connected yet.</p>
      <h4>Jobs</h4><div class="rf-jobs">${jobs.map((j) => `<div class="rf-job"><div><b>${esc(j.name)}</b> <span class="hint-inline">${j.scenes} view${j.scenes > 1 ? 's' : ''} · ${esc(TIERS.quality[j.settings.quality]?.[0] || j.settings.quality)} · ${esc(TIERS.output[j.settings.output]?.[0] || j.settings.output)} · ${money(j.price)}</span>
          <div class="rf-bar"><i style="width:${(j.progress * 100).toFixed(0)}%"></i></div><span class="hint-inline rf-status">${esc(j.status)}${j.note && j.status === 'running' ? ` · ${esc(j.note)}` : ''}${j.error ? ` · ${esc(j.error)}` : ''}</span></div>
          <div class="rf-files">${j.files.map((f) => `<button class="btn sm" data-rf-file="${esc(f)}" data-rf-job="${esc(j.id)}">${esc(f.replace(/\.png$/, ''))}</button>`).join('')}${['queued', 'running'].includes(j.status) ? `<button class="btn sm" data-rf-cancel="${esc(j.id)}">Cancel</button>` : ''}</div></div>`).join('') || '<p class="hint">No cloud renders yet.</p>'}</div>`;
  };
  const refresh = async () => {
    if (!body.isConnected) return clearTimeout(timer);
    try { jobs = await app.cloud.api('GET', `/api/renders?company=${encodeURIComponent(company())}`); } catch { /* keep the last list */ }
    const focused = body.contains(document.activeElement) && document.activeElement.tagName === 'SELECT';
    if (!focused) draw();
    clearTimeout(timer);
    if (jobs.some((j) => ['queued', 'running'].includes(j.status))) timer = setTimeout(refresh, 3000);
  };
  body.onchange = (e) => {
    const t = e.target;
    if ('rfCurrent' in t.dataset) st.current = t.checked;
    else if (t.dataset.rfScene) { if (t.checked) st.scenes.add(+t.dataset.rfScene); else st.scenes.delete(+t.dataset.rfScene); }
    else if (t.dataset.rf === 'elements') st.elements = t.checked;
    else if (t.dataset.rf) st[t.dataset.rf] = t.value;
    draw();
  };
  body.onclick = async (e) => {
    const b = e.target.closest('[data-rf-go],[data-rf-file],[data-rf-cancel]');
    if (!b) return;
    try {
      if ('rfGo' in b.dataset) { b.disabled = true; const r = await sendRender(app, { ...st, scenes: [...st.scenes] }); app.toast(`Sent to the cloud: ${money(r.price)}${r.ahead ? ` · ${r.ahead} job${r.ahead > 1 ? 's' : ''} ahead` : ''}.`); }
      else if (b.dataset.rfFile) await download(app, jobs.find((j) => j.id === b.dataset.rfJob), b.dataset.rfFile);
      else if (b.dataset.rfCancel) await app.cloud.api('DELETE', `/api/renders/${b.dataset.rfCancel}`);
      await refresh();
    } catch (err) { app.toast(err.message || String(err), 'warn'); b.disabled = false; }
  };
  draw();
  await refresh();
}

register.command('render-cloud', dialog, { menu: 'tools', label: 'Render in the cloud…', group: 'Presentation', desc: 'Render views on GPU servers: progress, cancel, download the images and render elements' });
register.sq({ 'Render in the cloud…': 'Rendero në re…', 'Render in the cloud': 'Rendero në re', 'The current view': 'Pamja aktuale', 'No cloud renders yet.': 'Ende pa rendera në re.', Cancel: 'Anulo' });
(globalThis.document ? [0] : []).forEach(() => {
  const css = document.createElement('style');
  css.textContent = `.rf-views { display: grid; gap: 2px; margin-bottom: 6px; } .rf-job { border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; margin: 6px 0; display: grid; gap: 4px; }
    .rf-bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; margin: 4px 0 2px; } .rf-bar i { display: block; height: 100%; background: var(--accent); }
    .rf-files { display: flex; flex-wrap: wrap; gap: 4px; }`;
  document.head.appendChild(css);
});
