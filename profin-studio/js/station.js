// Shop-floor station (roadmap item 16, step 2): station.html?station=assembly#t=<station token>&api=<cloud url>.
// Lists the open jobs; scanning a part's barcode shows its exploded step, hardware and next operation, and marks it
// done at this station. No account: the station link is the key (Tools ▸ Project ▸ Send to production… makes them).
import { explodedSVG } from './production/assembly.js';

const H = new URLSearchParams(location.hash.slice(1)), T = H.get('t'), API = (H.get('api') || '').replace(/\/$/, '');
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LABEL = { cut: 'Cutting', edge: 'Edge banding', drill: 'CNC machining', assembly: 'Assembly' };
const VERB = { cut: 'cut', edge: 'edged', drill: 'machined', assembly: 'assembled' };
const S = { home: null, order: null, scan: null };

async function api(method, path, body) {
  const r = await fetch(`${API}/api/station/${encodeURIComponent(T)}${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || `Error ${r.status}`), { status: r.status });
  return d;
}

function jobsHTML() {
  const st = S.home.station;
  return S.home.orders.map((o) => {
    const h = o.here, pct = h.total ? (100 * h.done) / h.total : 100;
    return `<button class="job ${S.order?.id === o.id ? 'on' : ''}" data-order="${esc(o.id)}"><b>${esc(o.name)}</b><span class="muted">${h.total ? `${h.done} of ${h.total} parts ${VERB[st]} here` : 'Nothing for this station'} · ${esc(o.progress.label)}</span><div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div></button>`;
  }).join('') || '<p class="muted">No open jobs.</p>';
}

function orderHTML(v) {
  const st = S.home.station, done = new Set(v.marks.filter((m) => m.station === st).map((m) => m.barcode));
  const mine = v.data.parts.filter((p) => p.route.includes(st));
  const open = mine.filter((p) => !done.has(p.barcode)), fin = mine.filter((p) => done.has(p.barcode));
  const pt = (p) => `<button class="pt ${done.has(p.barcode) ? 'done' : ''}" data-part="${esc(p.barcode)}"><b>${esc(p.name)}</b><br/><code>${esc(p.barcode)}</code><br/><span class="muted">P${p.unit} ${esc(p.unitName)} · ${p.L}×${p.W}</span></button>`;
  return `<h2>${esc(v.name)}</h2><p class="muted">${esc(v.progress.text)} · ${open.length} to do here, ${fin.length} done</p>
    <h3>To do</h3><div class="parts">${open.map(pt).join('') || '<p class="muted">Everything is done here.</p>'}</div>
    ${fin.length ? `<h3>Done</h3><div class="parts">${fin.map(pt).join('')}</div>` : ''}`;
}

function partHTML(r) {
  const st = S.home.station, p = r.part, u = r.unit, doneAt = new Set(r.marks.map((m) => m.station));
  const steps = u?.steps || [], k = steps.findIndex((s) => s.codes.includes(p.code)), step = steps[k];
  const earlier = steps.slice(0, Math.max(0, k)).flatMap((s) => s.codes), later = steps.slice(k + 1).flatMap((s) => s.codes);
  const inOrder = new Set(steps.flatMap((s) => s.codes));
  const svg = u?.boxes?.length ? explodedSVG(u.boxes, { highlight: [p.code], faded: [...earlier, ...(step?.codes || []).filter((c) => c !== p.code)], hidden: [...later, ...u.boxes.filter((b) => !inOrder.has(b.code)).map((b) => b.code)], w: 420, h: 340 }) : '';
  const nextAfter = p.route[p.route.indexOf(st) + 1];
  const status = !r.here ? `<div class="banner bad">This part does not go through ${LABEL[st].toLowerCase()}. Its next operation: <b>${esc(LABEL[r.next] || 'none — it is finished')}</b>.</div>`
    : r.doneHere ? `<div class="banner ok">Already ${VERB[st]} here.${r.next ? ` Next: <b>${esc(LABEL[r.next])}</b>.` : ' The part is finished.'}</div>`
      : r.before.length ? `<div class="banner warn">Not yet ${r.before.map((x) => VERB[x]).join(' or ')}: check the part before you go on.</div>` : '';
  const hw = st === 'assembly' && u?.hardware?.length ? `<h3>Hardware for ${esc(u.label)}</h3><table>${u.hardware.map((h) => `<tr><td><code>${esc(h.code)}</code></td><td>${esc(h.name)}</td><td class="n">${h.qty}${h.unit && h.unit !== 'pcs' ? ` ${esc(h.unit)}` : ''}</td></tr>`).join('')}</table>` : '';
  const ops = st === 'drill' && p.opsText?.length ? `<h3>Machining</h3><p>${p.ops} operations: ${p.opsText.map(esc).join(', ')}</p>` : '';
  const edges = st === 'edge' && p.edges?.length ? `<h3>Edges</h3><p>${p.edges.map(esc).join(' · ')}</p>` : '';
  return `<div class="card"><div>
      <p class="muted">${esc(r.order.name)} · P${p.unit} ${esc(p.unitName)}</p>
      <p class="big">${esc(p.name)}</p>
      <p><code>${esc(p.barcode)}</code> · ${p.L} × ${p.W} × ${p.T} mm · ${esc(p.mat)}</p>
      <div class="chips">${p.route.map((x) => `<span class="chip ${doneAt.has(x) ? 'done' : ''} ${x === st ? 'here' : ''}">${doneAt.has(x) ? '✓ ' : ''}${esc(LABEL[x])}</span>`).join('')}</div>
      ${step ? `<p><b>Step ${step.n} of ${steps.length}: ${esc(step.label)}</b>${step.codes.length > 1 ? ` <span class="muted">(${step.codes.length} parts in this step)</span>` : ''}</p>` : ''}
      ${status}${edges}${ops}${hw}
      ${r.here ? (r.doneHere ? `<button class="ghost" data-undo="${esc(p.barcode)}">Undo — not done</button>` : `<button class="go" data-done="${esc(p.barcode)}">✓ Mark ${VERB[st]}</button>${nextAfter ? `<p class="muted">Then: ${esc(LABEL[nextAfter])}</p>` : ''}`) : ''}
    </div>${svg ? `<div><div class="exploded">${svg}</div><p class="muted">Exploded view: this part in yellow, the parts already in place pale.</p></div>` : ''}</div>`;
}

async function loadHome() {
  S.home = await api('GET', '');
  $('title').textContent = `${S.home.label}${S.home.name && S.home.name !== S.home.label ? ` · ${S.home.name}` : ''}`;
  $('company').textContent = S.home.company;
  document.title = `${S.home.label} · Shop floor`;
  $('jobs').innerHTML = jobsHTML();
}
async function openOrder(id) {
  const v = await api('GET', `/orders/${encodeURIComponent(id)}`);
  S.order = v; S.scan = null;
  $('detail').innerHTML = orderHTML(v);
  $('jobs').innerHTML = jobsHTML();
}
async function scan(code) {
  $('scan-msg').innerHTML = '';
  try {
    S.scan = await api('POST', '/scan', { barcode: code });
    $('detail').innerHTML = partHTML(S.scan);
  } catch (e) { $('scan-msg').innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
}
async function mark(barcode, undo = false) {
  const r = S.scan;
  await api('POST', '/done', { order: r.order.id, barcode, undo });
  await loadHome();
  await scan(barcode);
  if (!undo) $('scan-msg').innerHTML = `<div class="banner ok">${esc(barcode)} ${VERB[S.home.station]}.</div>`;
  $('scan').focus();
}

async function start() {
  if (!T || !API) { $('msg').textContent = 'This station link is incomplete: open it again from Tools ▸ Project ▸ Send to production.'; return; }
  try { await loadHome(); } catch (e) { $('msg').textContent = e.message; return; }
  $('msg').hidden = true; $('app').hidden = false;
  $('scan').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.value.trim()) { const c = e.target.value.trim(); e.target.value = ''; scan(c); } });
  document.body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-order],[data-part],[data-done],[data-undo]');
    if (!b) return;
    try {
      if (b.dataset.order) await openOrder(b.dataset.order);
      else if (b.dataset.part) await scan(b.dataset.part);
      else if (b.dataset.done) { b.disabled = true; await mark(b.dataset.done); }
      else if (b.dataset.undo) await mark(b.dataset.undo, true);
    } catch (err) { $('scan-msg').innerHTML = `<div class="banner bad">${esc(err.message)}</div>`; }
  });
  setInterval(() => loadHome().catch(() => {}), 30000);
  window.station = { state: S, scan, mark };
}
start();
