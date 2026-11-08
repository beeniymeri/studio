// Layer and visibility sets per scene (roadmap item 32).
//   • Saving a view as a scene also keeps which layers (tags) are on and which units are hidden; opening the scene
//     puts them back ("Apply scene", one undo step). The 👁 button on a scene's row turns this on or off for that scene
//     (turning it on keeps the visibility as it is now).
//   • Outliner ▸ Tags: "Save as set" keeps the current visibility under a name; the dropdown applies a set.
//     Sets are kept with the project (room.visSets) and go through model.op like everything else.
//   • Services from a site survey (sockets, pipes, radiators) are their own layer, "Services", so a "Plumbing" scene can
//     hide the furniture and show them.
import { register, REGISTRY } from '../core/registry.js';
import { getLang } from '../ui/i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tx = (s, vars = {}) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
export const SERVICES = 'Services';

/** The visibility now: { tags: { tag: on }, hidden: [instance ids] }. */
export function captureVis(model) {
  return { tags: JSON.parse(JSON.stringify(model.tags)), hidden: [...model.instances.values()].filter((i) => i.hidden).map((i) => i.id) };
}
const same = (model, v) => Object.entries(v.tags).every(([t, on]) => (model.tags[t] !== false) === (on !== false))
  && [...model.instances.values()].every((i) => !!i.hidden === v.hidden.includes(i.id));

/** Put a kept visibility back, as one step (nothing when it is already so). Units added since are shown. */
export function applyVis(app, v, name = 'Apply scene') {
  const M = app.model;
  if (!v?.tags || same(M, v)) return false;
  const hidden = new Set(v.hidden || []);
  M.op(name, () => {
    M.tags = { ...M.tags, ...v.tags };
    for (const i of M.instances.values()) if (!!i.hidden !== hidden.has(i.id)) M.updateInstance(i.id, (x) => { x.hidden = hidden.has(x.id); });
  });
  app.ui?.renderTags?.();
  return true;
}

// ---- scenes
REGISTRY.scenes.save.push((app, sc) => { sc.keepVis = true; sc.vis = captureVis(app.model); });
REGISTRY.scenes.apply.push((app, sc) => { if (sc.keepVis && sc.vis) applyVis(app, sc.vis, tx('Apply scene')); });
REGISTRY.scenes.row.push((s) => `<button class="icon-btn ${s.keepVis ? 'on' : ''}" data-act="vis" title="${esc(tx(s.keepVis ? 'Remembers visibility (click to stop)' : 'Remember the visibility shown now'))}" aria-pressed="${!!s.keepVis}">${s.keepVis ? '👁' : '◌'}</button>`);
REGISTRY.scenes.acts.vis = (app, s) => {
  const on = !s.keepVis;
  app.model.op(on ? 'Scene remembers visibility' : 'Scene ignores visibility', () => { s.keepVis = on; if (on) s.vis = captureVis(app.model); else delete s.vis; });
  app.ui?.renderScenes?.();
  app.toast(tx(on ? '"{name}" now remembers which layers and units are shown.' : '"{name}" no longer changes the visibility.', { name: s.name }));
};

// ---- named sets under the tag list
const setsOf = (M) => M.room.visSets || [];
REGISTRY.tagsPanel.push((app) => {
  const sets = setsOf(app.model);
  return `<div class="vis-sets"><div class="btn-row"><button class="btn sm" data-visset-act="save">${esc(tx('Save as set'))}</button>
    ${sets.length ? `<select data-visset aria-label="${esc(tx('Visibility sets'))}"><option value="">${esc(tx('Apply a set…'))}</option>${sets.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('')}</select>
    <button class="btn sm" data-visset-act="del" title="${esc(tx('Delete the chosen set'))}">✕</button>` : ''}</div></div>`;
});
export function saveSet(app, name) {
  const M = app.model, v = { name, ...captureVis(M) };
  M.op('Save visibility set', () => M.updateRoom((r) => { r.visSets = [...(r.visSets || []).filter((s) => s.name !== name), v]; }));
  app.ui?.renderTags?.();
  return v;
}
export function applySet(app, name) { const s = setsOf(app.model).find((x) => x.name === name); return s ? applyVis(app, s, tx('Apply set: {name}', { name })) : false; }

(REGISTRY.onStart ||= []).push((app) => {
  const M = app.model;
  const ensure = () => { if (M.room.services?.length && M.tags[SERVICES] === undefined) M.tags[SERVICES] = true; };
  ensure();
  M.on((type) => { if (type === 'reset' || type === 'room') { const had = SERVICES in M.tags; ensure(); if (!had && SERVICES in M.tags) app.ui?.renderTags?.(); } });
  const box = document.getElementById('tags');
  box?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-visset-act]');
    if (!b) return;
    if (b.dataset.vissetAct === 'save') { const n = prompt(tx('Name of the set'), tx('Set {n}', { n: setsOf(M).length + 1 })); if (n?.trim()) { saveSet(app, n.trim()); app.toast(tx('Visibility set "{name}" saved.', { name: n.trim() })); } return; }
    const sel = box.querySelector('[data-visset]'), i = sel?.value;
    if (b.dataset.vissetAct === 'del' && i !== '' && i != null) { const s = setsOf(M)[+i]; M.op('Delete visibility set', () => M.updateRoom((r) => { r.visSets = (r.visSets || []).filter((_, k) => k !== +i); })); app.ui?.renderTags?.(); app.toast(tx('Set "{name}" deleted.', { name: s.name })); }
  });
  box?.addEventListener('change', (e) => {
    if (!e.target.matches('[data-visset]') || e.target.value === '') return;
    const s = setsOf(M)[+e.target.value];
    if (s) applyVis(app, s, tx('Apply set: {name}', { name: s.name }));
  });
});

register.command('vis-set-save', (app) => { const n = prompt(tx('Name of the set'), tx('Set {n}', { n: setsOf(app.model).length + 1 })); if (n?.trim()) saveSet(app, n.trim()); }, { menu: 'view', label: 'Save visibility as set…', group: 'Layers', desc: 'Keep which layers and units are shown under a name (Outliner ▸ Tags)' });
register.sq({
  'Apply scene': 'Zbato skenën', 'Save as set': 'Ruaje si grup', 'Visibility sets': 'Grupet e dukshmërisë', 'Apply a set…': 'Zbato një grup…', 'Delete the chosen set': 'Fshi grupin e zgjedhur',
  'Remembers visibility (click to stop)': 'Mban mend dukshmërinë (kliko për ta ndalur)', 'Remember the visibility shown now': 'Mbaj mend dukshmërinë që shihet tani',
  '"{name}" now remembers which layers and units are shown.': '"{name}" tani mban mend cilat shtresa dhe elemente shfaqen.', '"{name}" no longer changes the visibility.': '"{name}" nuk e ndryshon më dukshmërinë.',
  'Name of the set': 'Emri i grupit', 'Set {n}': 'Grupi {n}', 'Visibility set "{name}" saved.': 'Grupi i dukshmërisë "{name}" u ruajt.', 'Set "{name}" deleted.': 'Grupi "{name}" u fshi.',
  'Apply set: {name}': 'Zbato grupin: {name}', 'Save visibility as set…': 'Ruaje dukshmërinë si grup…', Services: 'Instalimet',
});
(globalThis.document ? [0] : []).forEach(() => {
  const css = document.createElement('style');
  css.textContent = '.vis-sets { margin-top: 6px; } .vis-sets select { flex: 1; min-width: 0; } .scene-item .icon-btn.on { color: var(--accent); }';
  document.head.appendChild(css);
});
