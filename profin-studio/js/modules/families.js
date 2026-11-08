// Parametric families (roadmap item 31): edit one unit, apply the same change to its siblings.
//   • Units of one type made together share `spec.familyId` (js/core/families.js: the wizard and a run's gap filler).
//   • After an edit of such a unit (any app.editDef: inspector fields, fronts, handles, module sections…), a toast offers
//     "Apply to N siblings". It applies exactly the paths that changed, with their new values, to the other units of the
//     family, and joins the original edit's undo step, so one Undo takes both back.
//   • Each unit keeps its own width; painting, resizing and the family settings themselves are not offered.
//   • Inspector ▸ Siblings lists the family, "Always apply" (the change then goes to all of them at once, no toast),
//     "Select siblings" and "Detach from family".
import { register, REGISTRY } from '../core/registry.js';
import { siblingsOf } from '../core/families.js';
import { getLang } from '../ui/i18n.js';

let APP = null;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tx = (s, vars = {}) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const OWN = new Set(['w', 'familyId', 'familyAlways']); // per unit, never copied to siblings
const NOT_OFFERED = /^(Paint|Resize|Detach|Family)/; // direct per-object actions
const json = (v) => JSON.stringify(v);
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

/** The leaf changes from spec `a` to spec `b`: [{ path, value }] (value undefined = removed). Arrays of equal length are
 *  compared per index; otherwise the whole array is the change. */
export function specDiff(a, b, path = [], out = []) {
  if (json(a) === json(b)) return out;
  if ((isObj(a) && isObj(b)) || (Array.isArray(a) && Array.isArray(b) && a.length === b.length)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) specDiff(a[k], b[k], [...path, k], out);
  } else out.push({ path, value: b === undefined ? undefined : JSON.parse(json(b)) });
  return out;
}
/** Apply the changes to a spec; a change whose parent is missing on this unit (fewer fronts, say) is left out. */
function applyDiff(spec, changes) {
  let n = 0;
  for (const { path, value } of changes) {
    let o = spec;
    for (const k of path.slice(0, -1)) { if (o?.[k] == null) { o = null; break; } o = o[k]; }
    if (!o || typeof o !== 'object') continue;
    const last = path[path.length - 1];
    if (value === undefined) delete o[last]; else o[last] = JSON.parse(json(value));
    n++;
  }
  return n;
}
const unitsOf = (M, defs) => defs.reduce((s, d) => s + M.usageOf(d.id), 0);

/** Apply `changes` to the siblings of `defId` as one step — joined to `entry` (the edit's undo step) while it is the newest. */
export function applyToSiblings(app, defId, changes, label, entry) {
  const M = app.model, sibs = siblingsOf(M, defId);
  if (!sibs.length || !changes.length) return 0;
  M.op(`${label} (${sibs.length + 1} units)`, () => { for (const s of sibs) M.updateDefinition(s.id, (d) => applyDiff(d.spec, changes)); }, { amend: entry });
  return unitsOf(M, sibs);
}

function install(app) {
  const M = app.model, edit = app.editDef.bind(app);
  app.editDef = (defId, label, fn) => {
    const d0 = M.definitions.get(defId);
    if (d0?.kind !== 'cabinet' || !d0.spec.familyId || NOT_OFFERED.test(label)) return edit(defId, label, fn);
    const before = JSON.parse(json(d0.spec));
    const r = edit(defId, label, fn);
    const d = M.definitions.get(defId);
    if (!d || d.spec.familyId !== before.familyId) return r;
    const changes = specDiff(before, d.spec).filter((c) => !OWN.has(c.path[0]));
    const sibs = siblingsOf(M, defId);
    if (!changes.length || !sibs.length) return r;
    const entry = M.lastOp(), n = unitsOf(M, sibs);
    const go = () => { const k = applyToSiblings(app, defId, changes, label, entry); app.toast(tx('{label}: applied to {n} siblings.', { label: tx(label), n: k }), 'ok'); };
    if (d.spec.familyAlways) go();
    else app.toast(tx('{label}: this unit only.', { label: tx(label) }), 'info', { action: { label: tx(n === 1 ? 'Apply to 1 sibling' : 'Apply to {n} siblings', { n }), run: go } });
    app.lastFamilyEdit = { defId, label, changes, entry, run: go }; // the walkthrough and the palette's "apply to siblings"
    return r;
  };
}

function selectedDef(app) { const i = app.model.selected()[0]; const d = i && app.model.definitions.get(i.defId); return d?.kind === 'cabinet' ? d : null; }

function section(spec, h) {
  const M = APP.model, d = h.def, sibs = siblingsOf(M, d.id);
  const name = (x) => `${esc(x.label || x.name)} <span class="hint-inline">${Math.round(x.spec.w)} mm${M.usageOf(x.id) > 1 ? ` × ${M.usageOf(x.id)}` : ''}</span>`;
  return `<p class="hint">${esc(tx('Units of the same type made together. Change one, then apply the change to the others from the message that appears.'))}</p>
    <ul class="fam-list">${sibs.map((x) => `<li>${name(x)}</li>`).join('')}</ul>
    <label class="check"><input type="checkbox" data-fam-always ${spec.familyAlways ? 'checked' : ''}/> ${esc(tx('Always apply to siblings'))}</label>
    <div class="btn-row"><button class="btn sm" data-act="family-select">${esc(tx('Select siblings'))}</button><button class="btn sm" data-act="family-detach">${esc(tx('Detach from family'))}</button></div>`;
}

register.inspector({ id: 'siblings', title: 'Siblings', kinds: ['cabinet'], applies: (spec, def) => !!APP && !!def && !!spec?.familyId && siblingsOf(APP.model, def.id).length > 0, html: section });
register.command('family-select', (app) => {
  const d = selectedDef(app);
  if (!d?.spec.familyId) return app.toast('Select a unit that belongs to a family first.');
  const ids = new Set([d.id, ...siblingsOf(app.model, d.id).map((x) => x.id)]);
  app.model.select([...app.model.instances.values()].filter((i) => ids.has(i.defId)).map((i) => i.id));
}, { menu: 'edit', label: 'Select siblings', group: 'Select', desc: 'Select every unit of the same family (units of one type made together)' });
register.command('family-detach', (app) => {
  const d = selectedDef(app);
  if (!d?.spec.familyId) return app.toast('Select a unit that belongs to a family first.');
  app.model.op('Detach from family', () => app.model.updateDefinition(d.id, (x) => { delete x.spec.familyId; delete x.spec.familyAlways; }));
  app.toast('Detached: changes to this unit stay with it.');
});
register.command('family-apply', (app) => { const e = app.lastFamilyEdit; if (!e) return app.toast('Change a unit that has siblings first.'); e.run(); }, { menu: 'edit', label: 'Apply last change to siblings', group: 'Select', desc: 'Repeat the last change of a unit on the other units of its family' });

(REGISTRY.onStart ||= []).push((app) => {
  APP = app;
  install(app);
  document.addEventListener('change', (e) => {
    if (!e.target.matches?.('[data-fam-always]')) return;
    const d = selectedDef(app);
    if (!d?.spec.familyId) return;
    const on = e.target.checked, all = [d, ...siblingsOf(app.model, d.id)];
    app.model.op(on ? 'Family: always apply' : 'Family: ask first', () => { for (const x of all) app.model.updateDefinition(x.id, (y) => { if (on) y.spec.familyAlways = true; else delete y.spec.familyAlways; }); });
  });
});

register.sq({
  Siblings: 'Familja', 'Select siblings': 'Zgjidh familjen', 'Detach from family': 'Shkëpute nga familja', 'Always apply to siblings': 'Zbato gjithmonë te familja',
  'Apply last change to siblings': 'Zbato ndryshimin e fundit te familja',
  'Apply to 1 sibling': 'Zbato te 1 element tjetër', 'Apply to {n} siblings': 'Zbato te {n} elementet e tjera',
  '{label}: this unit only.': '{label}: vetëm ky element.', '{label}: applied to {n} siblings.': '{label}: u zbatua edhe te {n} elemente.',
  'Units of the same type made together. Change one, then apply the change to the others from the message that appears.': 'Elemente të të njëjtit lloj të krijuara bashkë. Ndrysho njërin, pastaj zbato ndryshimin te të tjerët nga mesazhi që shfaqet.',
  'Select a unit that belongs to a family first.': 'Zgjidh fillimisht një element që i përket një familjeje.',
  'Detached: changes to this unit stay with it.': 'U shkëput: ndryshimet e këtij elementi mbeten vetëm te ai.',
  'Change a unit that has siblings first.': 'Ndrysho fillimisht një element që ka familje.',
});
(globalThis.document ? [0] : []).forEach(() => {
  const css = document.createElement('style');
  css.textContent = '.fam-list { margin: 4px 0 6px 16px; padding: 0; font-size: 12px; } .fam-list li { margin: 1px 0; }';
  document.head.appendChild(css);
});
