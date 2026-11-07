// Client portal (Tools ▸ Project ▸ Client portal…): a public page per project where the client sees the kitchen
// (views, the plan, the offer), toggles the options the designer prepared (finish styles, layouts saved as versions),
// approves with their name and a drawn signature, and pays the deposit (Stripe on the server, see cloud/README.md).
// Everything the client does lands in the project timeline, shown here.
//   • The page: portal.html#t=<token>&api=<cloud url>; the server: /api/portals in cloud/server.mjs.
//   • Option prices are differences against the offer as designed, worked out here with each option applied (styles)
//     or loaded (layout versions); the server adds them up, so the client page can't change a price.

import { register, REGISTRY } from '../core/registry.js';
import { STYLES } from '../core/materials.js';
import { Model } from '../core/model.js';
import { offerLines, projectOf, COMPANY_DEFAULT } from './project.js';
import { listVersions, getVersion } from '../ui/history.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const company = () => { try { return { ...COMPANY_DEFAULT, ...JSON.parse(localStorage.getItem('profin-company') || '{}') }; } catch { return { ...COMPANY_DEFAULT }; } };
const when = (t) => new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ISO = { '€': 'eur', $: 'usd', '£': 'gbp', CHF: 'chf', ALL: 'all', Lek: 'all' };

const dataBlob = (url) => fetch(url).then((r) => r.blob());
/** The offer total for a model (the offer's lines, discounts and VAT). */
const totalOf = (model, rates) => offerLines(model, rates).total;

/**
 * Everything the portal page shows, with the files to upload: { meta, files: [{ name, blob }] }.
 * styles: style ids offered as finish choices; versions: ids of named browser versions offered as layout choices.
 */
export async function buildPortal(app, { client = '', depositPct = 30, styles = [], versions = [], views = true, plan = true } = {}) {
  const M = app.model, V = app.viewer, rates = app.rates, C = company(), files = [];
  const R = offerLines(M, rates), base = R.total, cur = rates.currency || C.currency || '€';
  const meta = {
    name: app.projectName(), company: C.name, client: client || projectOf(M).client?.name || '', depositPct: Number(depositPct) || 0, terms: C.terms,
    quote: { lines: R.lines.map((l) => ({ name: l.name, qty: l.qty, unit: l.unit, total: l.total })), vat: R.vat, total: base, currency: cur, currencyCode: ISO[cur] || 'eur' },
    views: [], options: [],
  };
  if (views) {
    files.push({ name: 'view-1.jpg', blob: await dataBlob(V.thumbnail(1280, 720)) });
    meta.views.push({ file: 'view-1.jpg', title: 'As designed' });
    const cam = { p: V.camera.position.clone(), t: V.controls.target.clone() };
    for (const [k, s] of (M.scenes || []).slice(0, 3).entries()) { // saved scenes: their views
      if (!s.p || !s.t) continue;
      V.camera.position.fromArray(s.p); V.controls.target.fromArray(s.t); V.controls.update();
      files.push({ name: `view-${k + 2}.jpg`, blob: await dataBlob(V.thumbnail(1280, 720)) });
      meta.views.push({ file: `view-${k + 2}.jpg`, title: s.name || `View ${k + 2}` });
    }
    V.camera.position.copy(cam.p); V.controls.target.copy(cam.t); V.controls.update();
  }
  if (plan) {
    const { buildDrawings } = await import('../ui/drawings.js');
    const sheet = buildDrawings(M, app.projectName())[0];
    if (sheet) { files.push({ name: 'plan.svg', blob: new Blob([sheet.svg], { type: 'image/svg+xml' }) }); meta.plan = 'plan.svg'; }
  }
  if (styles.length) { // finish choices: each style applied for a moment, pictured and priced, then undone
    const o = { id: 'finish', title: 'Finish', default: 'designed', choices: [{ id: 'designed', label: 'As designed', delta: 0, image: views ? 'view-1.jpg' : undefined }] };
    for (const id of styles) {
      const st = STYLES.find((x) => x.id === id);
      if (!st) continue;
      app.applyStyle(id);
      await sleep(350); // textures settle
      const img = `finish-${id}.jpg`;
      files.push({ name: img, blob: await dataBlob(V.thumbnail(960, 540)) });
      o.choices.push({ id, label: st.name, delta: Math.round((totalOf(M, rates) - base) * 100) / 100, image: img });
      M.undo();
    }
    await sleep(100);
    meta.options.push(o);
  }
  if (versions.length) { // layout choices: versions saved by name, priced and drawn without touching the open project
    const { planSVG } = await import('../ui/drawings.js');
    const o = { id: 'layout', title: 'Layout', default: 'designed', choices: [{ id: 'designed', label: 'As designed', delta: 0, image: 'layout-designed.svg' }] };
    const planOnly = (m) => {
      const P = planSVG(m, { sc: 25, tag: false });
      const b = P.bounds, pad = 60, w = (b.max[0] - b.min[0]) / 25 + 2 * pad, h = (b.max[1] - b.min[1]) / 25 + 2 * pad;
      return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.min[0] / 25 - pad} ${-b.max[1] / 25 - pad} ${w} ${h}" style="background:#fff" font-family="Inter, Arial, sans-serif"><style>.wall{fill:#cfcfcf;stroke:#111;stroke-width:.4}.base,.p,.pf{fill:#fff;stroke:#111;stroke-width:.3}.top,.thin,.sym,.acc{fill:none;stroke:#333;stroke-width:.2}.wallu{fill:none;stroke:#333;stroke-width:.25;stroke-dasharray:1.6 .9}.sw{fill:none;stroke:#555;stroke-width:.15;stroke-dasharray:1.2 .8}.open{fill:#eef6f8;stroke:#111;stroke-width:.2}.ext,.dim,.tick{stroke:#222;stroke-width:.15;fill:none}.app{fill:#eceef0;stroke:#333;stroke-width:.2}.lbl{fill:#0f6e6a}.mute{fill:#666}</style>${P.inner}</svg>`], { type: 'image/svg+xml' });
    };
    files.push({ name: 'layout-designed.svg', blob: planOnly(M) }); // the open project, drawn like the variants
    for (const vid of versions) {
      const v = await getVersion(vid);
      if (!v?.json) continue;
      const m = new Model();
      m.load(JSON.parse(v.json));
      const img = `layout-${vid}.svg`;
      files.push({ name: img, blob: planOnly(m) });
      o.choices.push({ id: `v${vid}`, label: v.name || `Layout ${o.choices.length}`, delta: Math.round((totalOf(m, rates) - base) * 100) / 100, image: img });
    }
    if (o.choices.length > 1) meta.options.push(o);
  }
  return { meta, files };
}

/** Create the portal in the cloud and upload its files: { token, link }. */
export async function createPortal(app, opts) {
  const C = app.cloud;
  if (!app.cloudSync?.project) await app.cloudPush({ create: true }); // the portal belongs to a cloud project
  const { meta, files } = await buildPortal(app, opts);
  const pageUrl = new URL('portal.html', location.href).href;
  meta.api = C.base; meta.portalUrl = pageUrl;
  const { token } = await C.api('POST', '/api/portals', { company: app.cloudSync.project.company, project: app.cloudSync.project.id, meta });
  for (const f of files) await C.api('PUT', `/api/portals/${token}/files/${encodeURIComponent(f.name)}`, undefined, { raw: f.blob, type: f.blob.type || 'application/octet-stream' });
  app.model.op('Client portal', () => app.model.updateRoom((r) => { r.project = { ...(r.project || {}), portal: { token, at: Date.now() } }; }));
  return { token, link: `${pageUrl}#t=${encodeURIComponent(token)}&api=${encodeURIComponent(C.base)}` };
}

async function portalDialog(app) {
  const C = app.cloud;
  if (!C?.signedIn) { app.toast('Sign in to the cloud to open a client portal.'); return app.cmd('cloud-signin'); }
  const P = app.model.room.project?.portal;
  if (P?.token) return statusDialog(app, P.token);
  const named = (await listVersions()).filter((v) => !v.auto && v.name).slice(0, 6);
  const body = app.modal('Client portal', `<p>A page for your client: the kitchen, the plan and the offer; they pick between the options you prepare, approve with their signature and pay the deposit. Everything they do appears in this project's timeline.</p>
    <div class="fields"><label class="f"><span>Client</span><input data-pt="client" value="${esc(projectOf(app.model).client?.name || '')}" placeholder="Name"/></label>
    <label class="f"><span>Deposit (%)</span><input type="number" data-pt="deposit" value="30" min="0" max="100"/></label></div>
    <h4>Finish options <span class="hint-inline">each is pictured and priced against the design</span></h4>
    <div class="pt-list">${STYLES.map((s) => `<label class="check"><input type="checkbox" data-pt-style="${esc(s.id)}"/> ${esc(s.name)}</label>`).join('')}</div>
    <h4>Layout options <span class="hint-inline">versions saved by name (File ▸ Save a version…)</span></h4>
    <div class="pt-list">${named.map((v) => `<label class="check"><input type="checkbox" data-pt-version="${v.id}"/> ${esc(v.name)} <span class="hint-inline">${when(v.t)}</span></label>`).join('') || '<p class="hint">No named versions yet.</p>'}</div>
    <div class="btn-row"><button class="btn primary" data-pt="go">Open the portal</button></div><div data-pt-out></div>`, { narrow: true });
  body.querySelector('[data-pt="go"]').onclick = async () => {
    const out = body.querySelector('[data-pt-out]');
    out.innerHTML = '<p class="hint">Preparing the views, the plan and the options…</p>';
    try {
      const r = await createPortal(app, {
        client: body.querySelector('[data-pt="client"]').value, depositPct: Number(body.querySelector('[data-pt="deposit"]').value),
        styles: [...body.querySelectorAll('[data-pt-style]:checked')].map((x) => x.dataset.ptStyle), versions: [...body.querySelectorAll('[data-pt-version]:checked')].map((x) => Number(x.dataset.ptVersion)),
      });
      statusDialog(app, r.token);
    } catch (e) { console.error(e); out.innerHTML = `<p class="warn">${esc(e.message)}</p>`; }
  };
}

async function statusDialog(app, token) {
  const C = app.cloud;
  let A;
  try { A = await C.api('GET', `/api/portals/${token}/admin`); } catch (e) {
    if (e.status === 404) { app.model.op('Client portal closed', () => app.model.updateRoom((r) => { const p = { ...(r.project || {}) }; delete p.portal; r.project = p; })); return portalDialog(app); }
    return app.toast(`Cloud: ${e.message}`, 'warn');
  }
  const link = `${new URL('portal.html', location.href).href}#t=${encodeURIComponent(token)}&api=${encodeURIComponent(C.base)}`, cur = A.meta.quote?.currency || '€';
  const state = A.payment?.status === 'paid' ? `✓ Approved and deposit paid${A.payment.dev ? ' (development mode)' : ''}` : A.approval ? `✓ Approved by ${esc(A.approval.name)} — deposit not paid yet` : 'Waiting for the client';
  const body = app.modal('Client portal', `<p><b>${state}</b></p>
    <input class="sc-link" readonly value="${esc(link)}"/>
    <div class="btn-row"><button class="btn" data-ps="copy">Copy the link</button><a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Open</a><button class="btn ghost" data-ps="close">Close the portal</button></div>
    ${A.approval ? `<h4>Approval</h4><p>${esc(A.approval.name)} · ${when(A.approval.at)} · ${cur} ${Number(A.approval.total).toLocaleString('en-GB', { minimumFractionDigits: 2 })}</p><img class="pt-sig" src="${A.approval.signature}" alt="Signature"/>` : ''}
    <h4>Timeline</h4><ul class="pt-timeline">${A.events.map((e) => `<li><span>${when(e.at)}</span> ${esc(e.text)}</li>`).join('')}</ul>`, { narrow: true });
  body.onclick = async (e) => {
    const a = e.target.closest('[data-ps]')?.dataset.ps;
    if (a === 'copy') navigator.clipboard?.writeText(link).then(() => app.toast('Link copied.', 'ok'));
    if (a === 'close' && confirm('Close this portal? The link stops working; the timeline is kept.')) { await C.api('DELETE', `/api/portals/${token}`); statusDialog(app, token); }
  };
}

register.command('client-portal', portalDialog, { menu: 'tools', label: 'Client portal…', group: 'Project', desc: 'A page for the client: views, plan, offer and options; approval with signature and the deposit' });
(REGISTRY.onStart ||= []).push(() => {
  const css = document.createElement('style');
  css.textContent = `.pt-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 2px 10px; margin-bottom: 8px; }
    .pt-sig { max-width: 260px; background: #fff; border-radius: 6px; border: 1px solid var(--line); }
    .pt-timeline { list-style: none; padding: 0; margin: 0; font-size: 12.5px; } .pt-timeline li { padding: 4px 0; border-bottom: 1px solid var(--line); } .pt-timeline span { color: var(--muted); margin-right: 6px; }`;
  document.head.appendChild(css);
});
register.sq({
  'Client portal…': 'Portali i klientit…', 'Client portal': 'Portali i klientit', 'Open the portal': 'Hap portalin', 'Close the portal': 'Mbyll portalin', 'Copy the link': 'Kopjo lidhjen',
  'Finish options': 'Opsionet e përfundimit', 'Layout options': 'Opsionet e planimetrisë', 'Waiting for the client': 'Në pritje të klientit', Timeline: 'Kronologjia', Approval: 'Miratimi', Client: 'Klienti', 'Deposit (%)': 'Kapari (%)',
  'A page for the client: views, plan, offer and options; approval with signature and the deposit': 'Një faqe për klientin: pamjet, plani, oferta dhe opsionet; miratimi me nënshkrim dhe kapari',
});
