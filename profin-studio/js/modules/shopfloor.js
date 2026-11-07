// Production bridge, closed loop (roadmap item 16, steps 2 and 3).
//   Tools ▸ Project ▸ Send to production…: the project's parts go to the cloud as an order — barcode, unit, size,
//   material, its route through the stations (cut → edge → drill → assembly), its assembly step and the unit's boxes
//   for the exploded drawing. Station links open station.html on a shop-floor tablet without an account; scanning a
//   part's barcode shows its step, hardware and next operation and marks it done. The progress flows back: the status
//   bar shows "12 of 48 parts cut", the project timeline gets the milestones, and the client portal shows the stage.
// Must not import js/core/catalog.js statically (catalog.js imports the modules).

import { register, REGISTRY } from '../core/registry.js';
import { cncSettings } from './production.js';
import { stepOf, assemblySteps } from '../production/assembly.js';
import { explodeOffsets } from './exploded.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const STATIONS = [['cut', 'Cutting'], ['edge', 'Edge banding'], ['drill', 'CNC machining'], ['assembly', 'Assembly']];
const SKIP = new Set(['Glass', 'Worktop', 'Profile', 'Hardware']);
const banded = (e) => e && e !== '-' && e !== 'none';

/** The order sent to the shop floor: { name, data: { project, units, parts } }. */
export async function buildOrder(app) {
  const [{ buildDef }, { buildJob }, { cabinetScene }, { materialName }] = await Promise.all([import('../core/catalog.js'), import('../production/machining.js'), import('../production/cabinet3d.js'), import('../core/materials.js')]);
  const s = cncSettings();
  const job = buildJob(app.model, buildDef, { project: app.projectName(), machineId: s.machine, opts: { connector: s.connector, recipe: s.recipe, shelfPins: s.shelfPins, handleHoles: s.handleHoles, runnerHoles: s.runnerHoles, hingePlates: s.hingePlates, gola: s.gola, led: s.led, frontDecor: s.frontDecor !== false, liftHoles: s.liftHoles !== false } });
  const units = [], parts = [];
  for (const u of job.units) {
    const own = [];
    for (const P of u.panels) {
      const id = u.ids?.[P.code];
      if (SKIP.has(P.role) || !id?.barcode) continue;
      const edges = ['L1', 'L2', 'W1', 'W2'].filter((k) => banded(P.edges?.[k]));
      const route = ['cut', ...(edges.length ? ['edge'] : []), ...(P.ops?.length ? ['drill'] : []), ...(u.kind === 'cabinet' ? ['assembly'] : [])];
      const step = stepOf(P);
      const part = {
        barcode: id.barcode, partId: id.partId, unit: u.pos, unitName: u.label || u.name, code: P.code, name: P.name, role: P.role,
        L: P.L, W: P.W, T: P.T, mat: materialName(P.mat), edges: edges.map((k) => `${k} ${P.edges[k]}`), route, step: step.key, stepLabel: step.label,
        ops: (P.ops || []).length, opsText: [...new Set((P.ops || []).map((o) => o.label || o.type))].slice(0, 6),
      };
      parts.push(part); own.push(part);
    }
    if (!own.length) continue;
    const scene = cabinetScene(u);
    const steps = assemblySteps(own).map((x) => ({ key: x.key, label: x.label, n: x.n, codes: x.parts.map((p) => p.code) }));
    units.push({
      pos: u.pos, name: u.name, label: u.label || u.name, size: u.size, steps,
      boxes: withOffsets(scene.boxes).map((b) => ({ code: b.code, role: b.role, center: b.center.map((v) => Math.round(v)), size: b.size.map((v) => Math.round(v)), off: b.off.map((v) => Math.round(v)) })),
      hardware: (u.data?.hardware || []).map((h) => ({ code: h.code, name: h.name, qty: h.qty, unit: h.unit || '' })),
    });
  }
  return { name: app.projectName(), data: { project: app.projectName(), sentAt: Date.now(), units, parts } };
}

/** Each box with its exploded-view offset (the 3D viewer's rules by role: sides out, back to the wall, fronts forward …). */
export function withOffsets(boxes, amount = 1) {
  const offs = explodeOffsets(boxes.map((b) => ({ role: b.role, code: b.code, c: b.center })), amount);
  return boxes.map((b, i) => ({ ...b, off: offs[i] }));
}

const C = (app) => app.cloud;
const orderOf = (app) => app.model.room.project?.production || null;
const stationUrl = (token, st, base) => `${new URL('station.html', location.href).href}?station=${st}#t=${encodeURIComponent(token)}&api=${encodeURIComponent(base)}`;

/** Send the project to production: makes the cloud project if needed, then the order. Returns { id, parts }. */
export async function sendToProduction(app) {
  if (!app.cloudSync?.project) await app.cloudPush({ create: true });
  const o = await buildOrder(app);
  if (!o.data.parts.length) throw new Error('No parts to make: add some units first.');
  const { id } = await C(app).api('POST', `/api/projects/${app.cloudSync.project.id}/orders`, o);
  app.model.op('Send to production', () => app.model.updateRoom((r) => { r.project = { ...(r.project || {}), production: { order: id, at: Date.now(), parts: o.data.parts.length } }; }));
  refresh(app);
  return { id, parts: o.data.parts.length };
}

// ---------------------------------------------------------------- status pill: "12 of 48 parts cut"
let pill = null, timer = 0;
export async function refresh(app) {
  const o = orderOf(app);
  if (!pill) return null;
  if (!o || !C(app)?.signedIn) { pill.hidden = true; return null; }
  try {
    const v = await C(app).api('GET', `/api/orders/${encodeURIComponent(o.order)}`);
    pill.hidden = false;
    pill.textContent = v.progress.text;
    pill.title = `Production: ${v.progress.label} · click for the order`;
    pill.className = `status-production ${v.progress.stage === 'ready' ? 'ok' : 'info'}`;
    return v;
  } catch { pill.hidden = true; return null; }
}

// ---------------------------------------------------------------- dialog
async function productionDialog(app) {
  if (!C(app)?.signedIn) { app.toast('Sign in to the cloud to send a project to production.'); return app.cmd('cloud-signin'); }
  const body = app.modal('Production', '<p class="hint">Loading…</p>', { narrow: true });
  const company = app.cloudSync?.project?.company || C(app).user?.companies?.[0]?.id;
  const draw = async () => {
    const o = orderOf(app), v = o ? await refresh(app) : null;
    let stations = [];
    try { stations = await C(app).api('GET', `/api/stations?company=${encodeURIComponent(company)}`); } catch { /* viewers can't list them */ }
    const bars = v ? STATIONS.map(([k, label]) => { const s = v.progress.stations[k]; return s.total ? `<div class="pf-bar"><span>${esc(label)}</span><i><b style="width:${(100 * s.done / s.total).toFixed(1)}%"></b></i><em>${s.done} / ${s.total}</em></div>` : ''; }).join('') : '';
    body.innerHTML = `${v ? `<p><b>${esc(v.progress.label)}</b> — ${esc(v.progress.text)}</p>${bars}<p class="hint">Order sent ${new Date(v.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · ${v.progress.parts} parts.</p>`
      : '<p>Send the parts of this project to the shop floor: each station scans a part\'s barcode (on the labels), sees its step, hardware and next operation, and marks it done. The progress comes back here, in the timeline and on the client portal.</p>'}
      <div class="btn-row"><button class="btn primary" data-pf="send">${v ? 'Send again as a new order' : 'Send to production'}</button>${v ? '<button class="btn" data-pf="close">Close the order</button>' : ''}</div>
      <h4>Station links <span class="hint-inline">open on the tablet at each station, no account needed</span></h4>
      <div class="pf-st">${stations.map((s) => `<div class="pf-row"><b>${esc(s.name)}</b> <span class="hint-inline">${esc(s.station)}</span> <input readonly value="${esc(stationUrl(s.token, s.station, C(app).base))}"/> <button class="btn" data-pf-copy>Copy</button> <button class="btn" data-pf-revoke="${esc(s.token)}">Close</button></div>`).join('') || '<p class="hint">No station links yet.</p>'}</div>
      <div class="btn-row"><select data-pf="station">${STATIONS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select><input data-pf="sname" placeholder="Name (e.g. Saw 1)"/><button class="btn" data-pf="add">Add a station link</button></div>`;
  };
  body.onclick = async (e) => {
    const b = e.target.closest('[data-pf],[data-pf-copy],[data-pf-revoke]');
    if (!b) return;
    try {
      if (b.dataset.pf === 'send') { b.disabled = true; const r = await sendToProduction(app); app.toast(`Sent to production: ${r.parts} parts.`); }
      else if (b.dataset.pf === 'close') { await C(app).api('DELETE', `/api/orders/${encodeURIComponent(orderOf(app).order)}`); app.model.op('Close production order', () => app.model.updateRoom((r) => { r.project = { ...(r.project || {}), production: null }; })); refresh(app); }
      else if (b.dataset.pf === 'add') { await C(app).api('POST', '/api/stations', { company, station: body.querySelector('[data-pf="station"]').value, name: body.querySelector('[data-pf="sname"]').value.trim() || undefined }); }
      else if ('pfCopy' in b.dataset) { const i = b.parentElement.querySelector('input'); i.select(); await navigator.clipboard?.writeText(i.value).catch(() => {}); app.toast('Link copied.'); return; }
      else if (b.dataset.pfRevoke) { if (!confirm('Close this station link? The tablet stops working until it gets a new link.')) return; await C(app).api('DELETE', `/api/stations/${encodeURIComponent(b.dataset.pfRevoke)}`); }
      else return;
      await draw();
    } catch (err) { app.toast(err.message || String(err)); b.disabled = false; }
  };
  await draw();
}

register.command('production-send', productionDialog, { menu: 'tools', label: 'Send to production…', group: 'Project', desc: 'The parts to the shop floor: station links, barcode scans, progress back in the project and on the client portal' });
register.sq({
  'Send to production…': 'Dërgo në prodhim…', 'Production': 'Prodhimi', 'Send to production': 'Dërgo në prodhim', 'Send again as a new order': 'Dërgo përsëri si porosi të re',
  'Close the order': 'Mbyll porosinë', 'Station links': 'Lidhjet e stacioneve', 'Add a station link': 'Shto lidhje stacioni', 'No station links yet.': 'Ende pa lidhje stacionesh.',
  'Cutting': 'Prerja', 'Edge banding': 'Kantimi', 'CNC machining': 'Përpunimi CNC', 'Assembly': 'Montimi', 'Post': 'Post-procesori',
  'Check every panel': 'Kontrollo çdo panel', 'Download this panel': 'Shkarko këtë panel', 'Test piece through this post': 'Pjesa provë me këtë post', 'Edit a copy': 'Ndrysho një kopje', 'Save post': 'Ruaj postin',
});
(REGISTRY.onStart ||= []).push((app) => {
  pill = document.createElement('button');
  pill.id = 'status-production';
  pill.hidden = true;
  (document.querySelector('#status-checks') || document.querySelector('#status-price') || document.querySelector('#status-meta'))?.after(pill);
  pill.onclick = () => app.cmd('production-send');
  const tick = () => { clearTimeout(timer); refresh(app); timer = setTimeout(tick, 60000); };
  setTimeout(tick, 1500);
  const css = document.createElement('style');
  css.textContent = `
    .status-production { border: 0; font: 600 11.5px var(--mono); padding: 3px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; background: var(--accent-soft, #e8f0fe); color: var(--accent, #2563eb); }
    .status-production.ok { background: var(--ok-soft, #e1f5ec); color: var(--ok, #0c8f62); }
    .pf-bar { display: grid; grid-template-columns: 120px 1fr 64px; gap: 8px; align-items: center; margin: 4px 0; font-size: 13px; }
    .pf-bar i { height: 8px; border-radius: 4px; background: var(--line, #e2e5ea); overflow: hidden; } .pf-bar b { display: block; height: 100%; background: var(--accent, #2563eb); }
    .pf-bar em { font-style: normal; text-align: right; font-family: var(--mono); }
    .pf-row { display: flex; gap: 6px; align-items: center; margin: 4px 0; flex-wrap: wrap; } .pf-row input { flex: 1 1 200px; font-size: 12px; }`;
  document.head.appendChild(css);
});
