// Real-time collaboration (roadmap item 20). Tools ▸ Project ▸ Live editing… joins the cloud project's room
// (WebSocket /api/live on the cloud server):
//   • every op (and undo / redo) goes out as a patch of the entities it changed: definitions, instances, room, tags,
//     scenes, materials, annotations, each one as a whole (JSON);
//   • remote patches come in through model.op with { remote: true }: no undo step, not sent back out. Your undo keeps
//     working on your own steps (the last 20 while live), and it never takes back what the others did;
//   • last writer wins per entity: the server numbers the ops. When two people change the same unit at the same time,
//     the later change is kept everywhere, and both get a toast saying so;
//   • presence: a coloured marker with the name where each person points in 3D, and their selection outlined;
//   • comments pinned to instance ids, in threads: the inspector shows the selected unit's thread, and a panel lists
//     them all (open, resolved), with live updates.
// Joining a room where others are already editing takes their current state first.

import * as THREE from 'three';
import { register, REGISTRY } from '../core/registry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEEP_UNDO = 20, RECENT_MS = 4000, PRESENCE_MS = 120;
const LS = 'profin-live';
const remembered = () => { try { return new Set(JSON.parse(localStorage.getItem(LS) || '[]')); } catch { return new Set(); } };
const remember = (pid, on) => { const s = remembered(); if (on) s.add(pid); else s.delete(pid); try { localStorage.setItem(LS, JSON.stringify([...s])); } catch { /* storage unavailable */ } };

// ---------------------------------------------------------------- entities and patches (pure)
const KINDS = { d: 'definitions', i: 'instances' };
const WHOLE = ['room', 'tags', 'scenes', 'materials', 'annotations'];
/** Every syncable entity of the model as key → JSON text ('d:<id>', 'i:<id>', 'room', 'tags', …). */
export function entities(M) {
  const out = new Map();
  for (const d of M.definitions.values()) out.set(`d:${d.id}`, JSON.stringify(d));
  for (const i of M.instances.values()) out.set(`i:${i.id}`, JSON.stringify(i));
  for (const k of WHOLE) out.set(k, JSON.stringify(M[k] ?? null));
  return out;
}
/** What changed between two entity maps: { set: { key: value }, del: [key] } (null when nothing did). */
export function diff(before, after) {
  const set = {}, del = [];
  for (const [k, v] of after) if (before.get(k) !== v) set[k] = JSON.parse(v);
  for (const k of before.keys()) if (!after.has(k)) del.push(k);
  return Object.keys(set).length || del.length ? { set, del } : null;
}
/** Apply a patch to a model's maps (no events). */
export function applyTo(M, patch) {
  for (const [k, v] of Object.entries(patch.set || {})) {
    const [t, id] = k.split(/:(.*)/s);
    if (KINDS[t]) M[KINDS[t]].set(id, v); else if (WHOLE.includes(k)) M[k] = v;
  }
  for (const k of patch.del || []) { const [t, id] = k.split(/:(.*)/s); if (KINDS[t]) M[KINDS[t]].delete(id); }
}
/** Apply a patch to an undo snapshot (the JSON text model.snapshot() makes), so undo keeps the others' changes. */
function rebaseSnap(snap, patch) {
  const s = JSON.parse(snap), maps = { d: new Map(s.d.map((x) => [x.id, x])), i: new Map(s.i.map((x) => [x.id, x])) }, short = { room: 'r', tags: 't', scenes: 's', materials: 'm', annotations: 'a' };
  for (const [k, v] of Object.entries(patch.set || {})) { const [t, id] = k.split(/:(.*)/s); if (maps[t]) maps[t].set(id, v); else if (short[k]) s[short[k]] = v; }
  for (const k of patch.del || []) { const [t, id] = k.split(/:(.*)/s); maps[t]?.delete(id); }
  s.d = [...maps.d.values()]; s.i = [...maps.i.values()];
  return JSON.stringify(s);
}
const label = (M, key) => {
  const [t, id] = key.split(/:(.*)/s);
  if (t === 'i') { const i = M.instances.get(id), d = i && M.definitions.get(i.defId); return d ? `"${d.label || d.name || d.code || 'a unit'}"` : 'a unit'; }
  if (t === 'd') return 'a unit type';
  return key === 'room' ? 'the room' : `the ${key}`;
};

// ---------------------------------------------------------------- the session
class Live {
  constructor(app) {
    this.app = app; this.M = app.model;
    this.ws = null; this.live = false; this.you = null; this.peers = new Map();
    this.cache = entities(this.M); this.ref = 0; this.pending = new Map(); this.recent = new Map();
    this.comments = []; this.retry = 0; this.project = null; this.lastPresence = 0;
    this.M.on((type, data) => this.onModel(type, data));
  }
  get url() { return `${this.app.cloud.base.replace(/^http/, 'ws').replace(/\/$/, '')}/api/live`; }

  async join(project = this.app.cloudSync?.project) {
    if (!project) throw new Error('Save the project to the cloud first.');
    this.leave(true);
    this.project = project; remember(project.id, true);
    await this.loadComments();
    return new Promise((resolve, reject) => {
      const ws = this.ws = new WebSocket(this.url);
      let ok = false;
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', session: this.app.cloud.token, project: project.id }));
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.type === 'welcome') { ok = true; this.welcome(m); resolve(m); return; }
        if (m.type === 'error' && !ok) { reject(new Error(m.error)); return; }
        this.receive(m);
      };
      ws.onclose = () => {
        const was = this.live; this.live = false; this.ws = null; this.clearPeers(); this.pill();
        if (!ok) return reject(new Error('Could not reach the live server'));
        if (was && this.project && this.retry < 5) { const p = this.project; setTimeout(() => { if (!this.live && this.project === p) this.join(p).catch(() => {}); }, 1000 * 2 ** this.retry++); }
      };
    });
  }
  leave(quiet = false) {
    const ws = this.ws;
    this.ws = null; this.live = false;
    if (ws) { ws.onclose = null; try { ws.close(); } catch { /* already closed */ } }
    this.clearPeers(); this.pending.clear();
    if (!quiet && this.project) { remember(this.project.id, false); this.project = null; }
    this.pill();
  }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }

  welcome(m) {
    this.live = true; this.retry = 0; this.you = m.you; this.cache = entities(this.M);
    for (const p of m.peers) this.peers.set(p.id, { ...p });
    if (m.peers.length) this.send({ type: 'sync-request' }); // take the state of those already editing
    for (const p of this.peers.values()) this.marker(p);
    this.pill(); this.presence(true);
  }
  receive(m) {
    if (m.type === 'op') this.remote(m.patch, m.name, this.peers.get(m.from));
    else if (m.type === 'ack') { const p = this.pending.get(m.ref); this.pending.delete(m.ref); if (p) for (const k of p) this.recent.set(k, Date.now()); }
    else if (m.type === 'join') { this.peers.set(m.peer.id, { ...m.peer, at: null, sel: [] }); this.pill(); this.app.toast(`${m.peer.name} joined the live session.`); }
    else if (m.type === 'leave') { const p = this.peers.get(m.id); this.dropMarker(p); this.peers.delete(m.id); this.pill(); if (p) this.app.status?.(`${p.name} left the live session.`); }
    else if (m.type === 'presence') { const p = this.peers.get(m.from); if (p) { p.at = m.at; p.sel = m.sel || []; this.marker(p); } }
    else if (m.type === 'sync-request') this.send({ type: 'sync', to: m.from, state: Object.fromEntries([...entities(this.M)].map(([k, v]) => [k, JSON.parse(v)])) });
    else if (m.type === 'sync') { const have = entities(this.M), set = m.state; this.remote({ set, del: [...have.keys()].filter((k) => !(k in set)) }, 'Joined the live session', this.peers.get(m.from), { quiet: true }); }
    else if (m.type === 'comment') this.gotComment(m.comment);
    else if (m.type === 'error') this.app.toast(`Live: ${m.error}`, 'warn');
  }

  /** A change made here: send what the op changed. */
  onModel(type, data) {
    if (this.applying) return;
    if (type === 'reset' && data?.cause === 'load') { this.cache = entities(this.M); if (this.live && this.app.cloudSync?.project?.id !== this.project?.id) this.leave(); return; }
    if (!this.live) { if (type === 'op' || type === 'reset') this.cache = null; return; }
    if (type === 'selection') return this.presence(true);
    if (!(type === 'op' && !data?.remote) && !(type === 'reset' && (data?.cause === 'undo' || data?.cause === 'redo'))) return;
    const now = entities(this.M), patch = diff(this.cache || now, now);
    this.cache = now;
    if (!patch) return;
    const ref = ++this.ref;
    this.pending.set(ref, new Set([...Object.keys(patch.set), ...patch.del]));
    this.send({ type: 'op', ref, name: type === 'op' ? data.name : data.cause === 'undo' ? 'Undo' : 'Redo', patch });
  }

  /** Someone else's change: last writer wins per entity. */
  remote(patch, name, peer, { quiet = false } = {}) {
    if (!patch) return;
    const mine = new Set([...this.pending.values()].flatMap((s) => [...s]));
    const keys = [...Object.keys(patch.set || {}), ...(patch.del || [])];
    const kept = keys.filter((k) => mine.has(k)), overwritten = keys.filter((k) => !mine.has(k) && Date.now() - (this.recent.get(k) || 0) < RECENT_MS);
    const use = { set: Object.fromEntries(Object.entries(patch.set || {}).filter(([k]) => !mine.has(k))), del: (patch.del || []).filter((k) => !mine.has(k)) };
    const who = peer?.name || 'Someone', pick = (ks) => ks.find((k) => k.startsWith('i:')) || ks[0]; // name the unit, not the worktop that followed it
    if (!quiet && kept.length) this.app.toast(`${who} changed ${label(this.M, pick(kept))} at the same time: your change came last, so it is kept for everyone.`, 'warn');
    if (!quiet && overwritten.length) this.app.toast(`${who} changed ${label(this.M, pick(overwritten))} just after you: their change is kept (the last change wins).`, 'warn');
    if (!Object.keys(use.set).length && !use.del.length) return;
    this.applying = true;
    this.M.applyingRemote = true;
    try {
      this.M.op(`${name} · ${who}`, () => {
        applyTo(this.M, use);
        for (const k of [...Object.keys(use.set), ...use.del]) {
          const [t, id] = k.split(/:(.*)/s);
          if (t === 'd') this.M.emit('definition', { id }); else if (t === 'i') this.M.emit('instance', { id, removed: use.del.includes(k), added: !use.del.includes(k) });
          else if (k === 'room') this.M.emit('room'); else this.M.emit('reset', { cause: 'remote' });
        }
        for (const id of [...this.M.selection]) if (!this.M.exists(id)) this.M.selection.delete(id);
      }, { remote: true, noConstraints: true });
    } finally { this.applying = false; this.M.applyingRemote = false; }
    // the cache follows, and the undo history keeps the others' work
    const now = entities(this.M); this.cache = now;
    this.M.undoStack = this.M.undoStack.slice(-KEEP_UNDO).map((e) => ({ ...e, snap: rebaseSnap(e.snap, use) }));
    this.M.redoStack = this.M.redoStack.slice(-KEEP_UNDO).map((e) => ({ ...e, snap: rebaseSnap(e.snap, use) }));
    if (!quiet) this.app.status?.(`${who}: ${name}`);
  }

  // ---------------------------------------------------------------- presence
  presence(force = false, at) {
    if (!this.live) return;
    const t = performance.now();
    if (!force && t - this.lastPresence < PRESENCE_MS) return;
    this.lastPresence = t;
    if (at !== undefined) this.at = at;
    this.send({ type: 'presence', at: this.at || null, sel: [...this.M.selection] });
  }
  marker(p) {
    const V = this.app.viewer;
    if (!V?.root) return;
    if (!p.obj) {
      const g = new THREE.Group(), col = new THREE.Color(p.color);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(28, 16, 12), new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 }));
      ball.renderOrder = 999;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 160, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.6 }));
      stem.rotation.x = Math.PI / 2; stem.position.z = 80; stem.renderOrder = 999;
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const x = c.getContext('2d'); x.fillStyle = p.color; x.beginPath(); x.roundRect(0, 8, 256, 48, 24); x.fill(); x.fillStyle = '#fff'; x.font = '600 28px system-ui, sans-serif'; x.textBaseline = 'middle'; x.fillText(String(p.name).slice(0, 14), 18, 33);
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
      tag.scale.set(320, 80, 1); tag.position.z = 220; tag.center.set(0, 0.5); tag.renderOrder = 1000;
      g.add(ball, stem, tag); g.userData.collab = p.id; g.name = `peer-${p.name}`;
      p.obj = g; this.overlay(V).add(g);
    }
    p.obj.visible = !!p.at;
    if (p.at) p.obj.position.set(...p.at);
    // their selection: outlined boxes in their colour
    for (const b of p.boxes || []) { V.root.remove(b); b.geometry?.dispose?.(); }
    p.boxes = (p.sel || []).map((id) => V.objects?.get(id)).filter(Boolean).map((o) => { const h = new THREE.BoxHelper(o, new THREE.Color(p.color)); h.material.depthTest = false; h.renderOrder = 998; h.userData.collab = p.id; V.scene.add(h); return h; });
    V.needsRender = true;
  }
  /** Markers live beside the model (same frame as viewer.root, model mm), never inside it: exports and renders skip them. */
  overlay(V) {
    if (!this.ov) { this.ov = new THREE.Group(); this.ov.name = 'live-presence'; this.ov.matrixAutoUpdate = false; V.scene.add(this.ov); }
    V.root.updateMatrixWorld(); this.ov.matrix.copy(V.root.matrixWorld);
    return this.ov;
  }
  dropMarker(p) {
    if (!p) return;
    const V = this.app.viewer;
    if (p.obj) { p.obj.parent?.remove(p.obj); p.obj = null; }
    for (const b of p.boxes || []) V?.scene.remove(b);
    p.boxes = [];
    if (V) V.needsRender = true;
  }
  clearPeers() { for (const p of this.peers.values()) this.dropMarker(p); this.peers.clear(); }

  // ---------------------------------------------------------------- comments
  async loadComments() {
    try { this.comments = await this.app.cloud.api('GET', `/api/projects/${this.project.id}/comments`); } catch { this.comments = []; }
    this.refreshComments();
  }
  gotComment(c) {
    const i = this.comments.findIndex((x) => x.id === c.id);
    if (i >= 0) this.comments[i] = c; else this.comments.push(c);
    if (c.resolved) for (const x of this.comments) if (x.parent === c.id) x.resolved = true;
    this.refreshComments();
    if (i < 0 && c.by !== (this.app.cloud.user?.name || this.app.cloud.user?.email)) this.app.toast(`${c.by} commented on ${label(this.M, `i:${c.target}`)}: ${c.text.slice(0, 60)}`);
  }
  threads(target = null) {
    const roots = this.comments.filter((c) => !c.parent && (!target || c.target === target));
    return roots.map((r) => ({ ...r, replies: this.comments.filter((c) => c.parent === r.id) }));
  }
  async comment(target, text, parent = null) {
    const c = await this.app.cloud.api('POST', `/api/projects/${this.project.id}/comments`, { target, text, parent });
    this.gotComment(c);
    return c;
  }
  async resolve(id, resolved = true) { this.gotComment(await this.app.cloud.api('PUT', `/api/comments/${id}`, { resolved })); }
  refreshComments() {
    if (this.app.model.selection.size) this.app.ui?.renderInspector?.();
    if (document.querySelector('#modal-body [data-live-panel]')) livePanel(this.app, true);
    this.pill();
  }

  pill() {
    const el = document.querySelector('#status-live');
    if (!el) return;
    el.hidden = !this.live && !this.project;
    const open = this.comments.filter((c) => !c.parent && !c.resolved).length;
    el.className = `status-live ${this.live ? 'on' : 'off'}`;
    el.innerHTML = this.live ? `<i></i>Live${this.peers.size ? ` · ${[...this.peers.values()].map((p) => `<b style="background:${esc(p.color)}" title="${esc(p.name)}">${esc(p.name[0]?.toUpperCase() || '?')}</b>`).join('')}` : ' · only you'}${open ? ` · ${open} 💬` : ''}` : 'Live · reconnecting…';
  }
}

// ---------------------------------------------------------------- UI
const threadHTML = (t, M) => `<div class="cm-thread ${t.resolved ? 'resolved' : ''}" data-cm="${esc(t.id)}">
  <div class="cm"><b>${esc(t.by)}</b> <span class="hint-inline">${new Date(t.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span>${M ? ` · <a href="#" data-cm-go="${esc(t.target)}">${esc(label(M, `i:${t.target}`))}</a>` : ''}<p>${esc(t.text)}</p></div>
  ${t.replies.map((r) => `<div class="cm reply"><b>${esc(r.by)}</b><p>${esc(r.text)}</p></div>`).join('')}
  <div class="cm-row"><input placeholder="Reply…" data-cm-reply="${esc(t.id)}" data-cm-target="${esc(t.target)}"/><button class="btn" data-cm-resolve="${esc(t.id)}" data-cm-state="${t.resolved ? '0' : '1'}">${t.resolved ? 'Reopen' : 'Resolve'}</button></div></div>`;

function livePanel(app, redraw = false) {
  const L = app.collab;
  const body = redraw ? document.querySelector('#modal-body') : app.modal('Live editing', '', { narrow: true });
  const open = L.threads().filter((t) => !t.resolved), done = L.threads().filter((t) => t.resolved);
  body.innerHTML = `<div data-live-panel>${L.live
    ? `<p>Live in <b>${esc(L.project?.name)}</b> as <b style="color:${esc(L.you.color)}">${esc(L.you.name)}</b>${L.you.edit ? '' : ' (viewer: you can watch and comment… once a designer)'}.</p>
       <ul class="live-peers">${[...L.peers.values()].map((p) => `<li><b style="background:${esc(p.color)}"></b>${esc(p.name)}${p.sel?.length ? ` <span class="hint-inline">${p.sel.length} selected</span>` : ''}</li>`).join('') || '<li class="hint">Nobody else yet — share the project (same company) and they join from here.</li>'}</ul>
       <div class="btn-row"><button class="btn" data-live="leave">Leave the session</button></div>`
    : `<p>Edit this cloud project together: every change appears for the others as it happens, with a marker where each person points. If two people change the same unit at the same time, the later change wins and both are told.</p>
       <div class="btn-row"><button class="btn primary" data-live="join">Join live editing</button></div>`}
    <h4>Comments <span class="hint-inline">pinned to units — select a unit to add one</span></h4>
    ${open.map((t) => threadHTML(t, app.model)).join('') || '<p class="hint">No open comments.</p>'}
    ${done.length ? `<details><summary>${done.length} resolved</summary>${done.map((t) => threadHTML(t, app.model)).join('')}</details>` : ''}</div>`;
}

register.command('live-session', async (app) => {
  if (!app.cloud?.signedIn) { app.toast('Sign in to the cloud first.'); return app.cmd('cloud-signin'); }
  if (!app.cloudSync?.project) { try { await app.cloudPush({ create: true }); } catch (e) { return app.toast(e.message); } }
  if (!app.collab.project || app.collab.project.id !== app.cloudSync.project.id) app.collab.project = app.cloudSync.project;
  await app.collab.loadComments();
  livePanel(app);
}, { menu: 'tools', label: 'Live editing…', group: 'Project', desc: 'Edit the cloud project together in real time, with presence markers and comments' });

register.inspector({
  id: 'comments', title: 'Comments', kinds: { includes: () => true },
  applies: (spec, def) => !!def && !!REGISTRY._collab?.project,
  html: (spec, h) => {
    const L = REGISTRY._collab, inst = h.inst || h.model.selected()[0];
    if (!inst) return '';
    const th = L.threads(inst.id);
    return `${th.map((t) => threadHTML(t, null)).join('')}<div class="cm-row"><input placeholder="Comment on this unit…" data-cm-new="${esc(inst.id)}"/></div>`;
  },
});
register.sq({
  'Live editing…': 'Redaktim i përbashkët…', 'Live editing': 'Redaktim i përbashkët', 'Join live editing': 'Hyr në redaktimin e përbashkët', 'Leave the session': 'Dil nga seanca',
  Comments: 'Komentet', 'No open comments.': 'Pa komente të hapura.', Resolve: 'Zgjidh', Reopen: 'Rihap',
});

(REGISTRY.onStart ||= []).push((app) => {
  const L = app.collab = REGISTRY._collab = new Live(app);
  const pill = document.createElement('button');
  pill.id = 'status-live'; pill.hidden = true;
  (document.querySelector('#status-production') || document.querySelector('#status-checks') || document.querySelector('#status-meta'))?.after(pill);
  pill.onclick = () => app.cmd('live-session');
  // where this person points (model mm), for the others
  const el = app.viewer?.renderer?.domElement;
  el?.addEventListener('pointermove', (e) => {
    if (!L.live) return;
    const V = app.viewer;
    if (performance.now() - L.lastPresence < PRESENCE_MS) return;
    V.setPointer?.(e);
    const hit = V.hits?.([V.content, V.roomGroup])?.[0];
    const p = hit ? V.root.worldToLocal(hit.point.clone()) : V.groundPoint?.();
    L.presence(false, p ? [Math.round(p.x), Math.round(p.y), Math.round(p.z)] : null);
  }, { passive: true });
  // the inspector's and the panel's comment controls
  document.addEventListener('keydown', async (e) => {
    const t = e.target;
    if (e.key !== 'Enter' || !(t.dataset?.cmNew || t.dataset?.cmReply) || !t.value.trim()) return;
    e.preventDefault(); e.stopPropagation();
    try { await L.comment(t.dataset.cmNew || t.dataset.cmTarget, t.value.trim(), t.dataset.cmReply || null); t.value = ''; } catch (err) { app.toast(err.message, 'warn'); }
  }, true);
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cm-resolve],[data-cm-go],[data-live]');
    if (!b) return;
    e.preventDefault();
    try {
      if (b.dataset.cmResolve) await L.resolve(b.dataset.cmResolve, b.dataset.cmState === '1');
      else if (b.dataset.cmGo) { if (app.model.instances.has(b.dataset.cmGo)) { app.closeModal(); app.model.select([b.dataset.cmGo]); } else app.toast('That unit is no longer in the project.'); }
      else if (b.dataset.live === 'join') { await L.join(app.cloudSync.project); livePanel(app, true); app.toast('Live editing on.'); }
      else if (b.dataset.live === 'leave') { L.leave(); livePanel(app, true); }
    } catch (err) { app.toast(err.message || String(err), 'warn'); }
  });
  // back into the room after a reload, when this project was live
  setTimeout(() => { const p = app.cloudSync?.project; if (p && app.cloud?.signedIn && remembered().has(p.id)) L.join(p).catch(() => {}); }, 2500);
  const css = document.createElement('style');
  css.textContent = `
    .status-live { border: 0; font: 600 11.5px var(--mono); padding: 3px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
    .status-live.on { background: var(--ok-soft, #e1f5ec); color: var(--ok, #0c8f62); } .status-live.off { background: var(--warn-soft); color: var(--warn); }
    .status-live i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; display: inline-block; }
    .status-live b { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; color: #fff; font-size: 10px; }
    .live-peers { list-style: none; padding: 0; } .live-peers li { display: flex; align-items: center; gap: 6px; margin: 3px 0; } .live-peers li b { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
    .cm-thread { border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; margin: 6px 0; } .cm-thread.resolved { opacity: .6; }
    .cm p { margin: 2px 0 4px; } .cm.reply { margin-left: 12px; border-left: 2px solid var(--line); padding-left: 8px; }
    .cm-row { display: flex; gap: 6px; } .cm-row input { flex: 1; }`;
  document.head.appendChild(css);
});
