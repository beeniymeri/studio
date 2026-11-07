// Telemetry and crash recovery (roadmap item 28).
//   • Opt-in usage log (off until the user switches it on, Tools ▸ Privacy & diagnostics…): which commands and tools
//     are used, the time to the first kitchen, and error messages — never the project, names, prices or files. Sent in
//     batches to the cloud service (/api/telemetry) with an anonymous install id; the dialog shows what is queued.
//   • Crash capture (always, local only): an uncaught error or unhandled rejection stores the message, the first lines of
//     the stack and a snapshot of the project as it was, in this browser.
//   • On the next start: "Recover last session" puts that snapshot back (one undo step), or keeps what autosave has.
import { register, REGISTRY } from '../core/registry.js';

const ON = 'profin-telemetry', INSTALL = 'profin-install', CRASH = 'profin-crash';
const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const state = { queue: [], sent: 0, started: performance.now(), firstKitchen: false, flushing: false };
export const enabled = () => read(ON, false) === true;
const install = () => { let id = read(INSTALL, null); if (!id) { id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join(''); write(INSTALL, id); } return id; };

/** Note an event (only when switched on). kind: command | tool | milestone | error | timing. */
export function track(kind, name, value) {
  if (!enabled()) return;
  state.queue.push({ kind, name: String(name).slice(0, 120), ...(Number.isFinite(value) ? { value: Math.round(value) } : {}), at: Date.now() });
  if (state.queue.length > 400) state.queue.splice(0, state.queue.length - 400);
}
/** Send what is queued (to the signed-in cloud, or the one set in the studio); keeps it when offline. */
export async function flush(app, { beacon = false } = {}) {
  if (!enabled() || !state.queue.length || state.flushing) return 0;
  const base = app?.cloud?.base;
  if (!base) return 0;
  const events = state.queue.slice(0, 200), body = JSON.stringify({ install: install(), events });
  if (beacon && navigator.sendBeacon) { if (navigator.sendBeacon(`${base}/api/telemetry`, new Blob([body], { type: 'application/json' }))) { state.queue.splice(0, events.length); state.sent += events.length; } return events.length; }
  state.flushing = true;
  try {
    const r = await fetch(`${base}/api/telemetry`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
    if (r.ok) { state.queue.splice(0, events.length); state.sent += events.length; return events.length; }
  } catch { /* offline: next time */ } finally { state.flushing = false; }
  return 0;
}

// ---------------------------------------------------------------- crashes
// The report sits in localStorage; the project snapshot in IndexedDB (localStorage is small and autosave needs it).
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('profin-crash', 1); r.onupgradeneeded = () => r.result.createObjectStore('snap'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function putSnap(key, value) { try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('snap', 'readwrite'); tx.objectStore('snap').put(value, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); return true; } catch { return false; } }
export async function getSnap(key) { try { const db = await idb(); const v = await new Promise((res, rej) => { const r = db.transaction('snap').objectStore('snap').get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); db.close(); return v ?? null; } catch { return null; } }
async function dropSnap() { try { const db = await idb(); await new Promise((res) => { const tx = db.transaction('snap', 'readwrite'); tx.objectStore('snap').clear(); tx.oncomplete = res; tx.onerror = res; }); db.close(); } catch { /* nothing kept */ } }
const short = (e) => String(e?.stack || e?.message || e || 'Unknown error').split('\n').slice(0, 6).join('\n').slice(0, 1200);
/** Keep the error with the project as it was (first error of a session keeps the snapshot; later ones are counted). */
export function recordCrash(app, err, source = 'error') {
  const prev = read(CRASH, null), session = state.session ||= Date.now();
  if (prev && prev.session === session) { prev.count = (prev.count || 1) + 1; write(CRASH, prev); return prev; }
  let snapshot = null;
  try { snapshot = app.model.instances.size || app.model.room.walls.length ? JSON.stringify(app.model.toJSON({ assets: false })) : null; } catch { /* the model itself may be what broke */ }
  const rec = { at: Date.now(), session, source, message: String(err?.message || err || 'Unknown error').slice(0, 300), stack: short(err), units: app.model.instances.size, snapshot: !!snapshot, count: 1, name: app.projectName?.() || '' };
  write(CRASH, rec);
  if (snapshot) state.saving = putSnap(String(session), snapshot).then((ok) => { if (!ok) write(CRASH, { ...read(CRASH, rec), snapshot: false }); });
  track('error', `${source}: ${rec.message.slice(0, 80)}`);
  return rec;
}
export const lastCrash = () => read(CRASH, null);
export const clearCrash = () => { try { localStorage.removeItem(CRASH); } catch { /* storage off */ } dropSnap(); };

function offerRecovery(app, rec) {
  const when = new Date(rec.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const body = app.modal('Recover last session', `<p>The studio ran into an error on ${esc(when)}${rec.name ? ` while you were working on <b>${esc(rec.name)}</b>` : ''}:</p>
    <pre class="tm-err">${esc(rec.message)}</pre>
    ${rec.snapshot ? `<p>The project was kept as it was then (${rec.units} unit${rec.units === 1 ? '' : 's'}). Recover it, or keep what is open now (the last autosave).</p>` : '<p>There was no project to keep (or it was too large for this browser’s storage).</p>'}
    <div class="btn-row">${rec.snapshot ? '<button class="btn primary" data-tm="recover">Recover last session</button>' : ''}<button class="btn" data-tm="keep">${rec.snapshot ? 'Keep the current project' : 'OK'}</button></div>
    <details><summary>Details for support</summary><pre class="tm-err">${esc(rec.stack)}</pre></details>`, { narrow: true });
  body.onclick = (e) => {
    const b = e.target.closest('[data-tm]');
    if (!b) return;
    if (b.dataset.tm === 'recover') {
      getSnap(String(rec.session)).then((snap) => {
      if (!snap) { app.toast('The kept project could not be read back.', 'warn'); return; }
      const json = JSON.parse(snap), M = app.model;
      M.op('Recover last session', () => {
        M.definitions = new Map(json.definitions.map((d) => [d.id, d])); M.instances = new Map(json.instances.map((i) => [i.id, i]));
        M.room = json.room; M.scenes = json.scenes || []; M.materials = json.materials || []; M.annotations = json.annotations || []; M.tags = { ...M.tags, ...(json.tags || {}) };
        M.selection.clear(); M.emit('reset', { cause: 'recover' });
      });
      app.autosave?.();
      app.toast(`Recovered: ${rec.units} units, as they were before the error.`);
      clearCrash();
      });
      app.closeModal();
      return;
    }
    clearCrash();
    app.closeModal();
  };
}

// ---------------------------------------------------------------- the dialog
function privacyDialog(app) {
  const body = app.modal('Privacy & diagnostics', '', { narrow: true });
  const draw = () => {
    const c = lastCrash();
    body.innerHTML = `<label class="check"><input type="checkbox" data-tm-on ${enabled() ? 'checked' : ''}/> <b>Share anonymous usage data</b></label>
      <p class="hint">What is sent: the names of the commands and tools you use, how long the first kitchen took, and error messages — with an anonymous id for this browser. Never the project, names, prices, pictures or files. It goes to the cloud service this studio is connected to${app.cloud?.base ? ` (${esc(new URL(app.cloud.base).host)})` : ' (none set: nothing leaves this browser)'}.</p>
      <p class="hint">${enabled() ? `${state.queue.length} event${state.queue.length === 1 ? '' : 's'} waiting · ${state.sent} sent this session` : 'Off: nothing is collected.'}</p>
      ${enabled() && state.queue.length ? `<details><summary>What is waiting to be sent</summary><pre class="tm-err">${esc(state.queue.slice(-20).map((e) => `${e.kind} · ${e.name}${e.value != null ? ` · ${e.value}` : ''}`).join('\n'))}</pre></details>` : ''}
      <h4>Crash recovery</h4><p class="hint">Errors are kept in this browser with the project as it was, so the next start can bring it back. ${c ? `Last: ${esc(new Date(c.at).toLocaleString('en-GB'))} — ${esc(c.message)}.` : 'No error recorded.'}</p>
      ${c ? '<div class="btn-row"><button class="btn" data-tm="show">Recover…</button><button class="btn" data-tm="forget">Forget it</button></div>' : ''}`;
  };
  body.onchange = (e) => { if ('tmOn' in e.target.dataset) { write(ON, e.target.checked); if (!e.target.checked) state.queue.length = 0; draw(); } };
  body.onclick = (e) => { const b = e.target.closest('[data-tm]'); if (!b) return; if (b.dataset.tm === 'forget') { clearCrash(); draw(); } if (b.dataset.tm === 'show') offerRecovery(app, lastCrash()); };
  draw();
}

register.command('privacy', privacyDialog, { menu: 'tools', label: 'Privacy & diagnostics…', group: 'Tools', desc: 'Opt-in anonymous usage data, and crash recovery' });
register.sq({ 'Privacy & diagnostics…': 'Privatësia & diagnostikimi…', 'Privacy & diagnostics': 'Privatësia & diagnostikimi', 'Share anonymous usage data': 'Ndaj të dhëna anonime përdorimi', 'Recover last session': 'Rikthe seancën e fundit', 'Keep the current project': 'Mbaj projektin aktual', 'Crash recovery': 'Rikthimi pas gabimit' });

(REGISTRY.onStart ||= []).push((app) => {
  // usage: commands and tools (names only), time to the first kitchen
  const cmd = app.cmd.bind(app);
  app.cmd = (name, ...rest) => { track('command', name); return cmd(name, ...rest); };
  app.viewer?.on?.((type, d) => { if (type === 'tool') track('tool', d?.tool || d); });
  app.model.on((type) => {
    if (state.firstKitchen || type === 'selection' || app.model.instances.size < 5) return;
    state.firstKitchen = true;
    track('milestone', 'first kitchen', (performance.now() - state.started) / 1000);
  });
  // crashes: from now on
  window.addEventListener('error', (e) => { if (e.filename && !e.filename.startsWith(location.origin)) return; recordCrash(app, e.error || e.message, 'error'); });
  window.addEventListener('unhandledrejection', (e) => recordCrash(app, e.reason, 'rejection'));
  // the last session ended with an error: offer it back, after the start screen has settled
  const rec = lastCrash();
  if (rec && rec.session !== state.session) setTimeout(() => offerRecovery(app, rec), 900);
  setInterval(() => flush(app), 60000);
  addEventListener('pagehide', () => flush(app, { beacon: true }));
  const css = document.createElement('style');
  css.textContent = '.tm-err { white-space: pre-wrap; font-size: 11.5px; max-height: 160px; overflow: auto; background: var(--panel-3, #f1f1f1); padding: 6px; border-radius: 6px; }';
  document.head.appendChild(css);
});
