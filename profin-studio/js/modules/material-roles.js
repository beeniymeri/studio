// Material roles for the whole project (Tools → "Material roles & profiles…" and the unit inspector):
//   • role materials — carcass, fronts, backs, kickboards, drawer boxes, glass, worktops — applied to
//     the selected units or to every unit; per-part repaints (overrides) are kept
//   • saved role profiles — name a set of role materials + texture mapping; keep it in this project
//     (saved with the project file) or in "my profiles" (this browser, every project); apply / delete
//   • texture mapping per role — grain / photo horizontal, vertical or along the longer side; real size
//     with a scale (25–300 %) or one picture stretched over each face (spec.texMap, see materials.js)
//   • production classification — the physical board class and thickness per role (melamine-faced
//     chipboard / MDF / HDF / PVC / aluminium …) kept apart from the visual decor; "industrial" mode makes
//     the project profile authoritative and can set the unit board thicknesses to match. Report tab
//     "Production materials" lists every part by class, thickness and decor.

import { register, REGISTRY } from '../core/registry.js';
import {
  boardsIn, materialName, PROD_CLASSES, CLASS_ROLES, INDUSTRIAL_CLASSES, className, productionClass, setClassSource, TEX_ROLES, texMapLabel,
} from '../core/materials.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const opt = (v, l, c) => `<option value="${esc(v)}" ${String(v) === String(c ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
const fmt = (n, d = 2) => Number(n).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
export const ROLES = [
  ['body', 'Carcass', ['Carcass', 'Fronts']], ['front', 'Fronts', ['Fronts', 'Carcass']], ['back', 'Back panels', ['Backs', 'Carcass']], ['kick', 'Kickboards', ['Carcass', 'Fronts']],
  ['drawer', 'Drawer boxes', ['Carcass']], ['glass', 'Glass', ['Glass']], ['worktop', 'Worktops', ['Worktops']],
];
const UNIT_KEYS = ['body', 'front', 'back', 'kick', 'drawer', 'glass'];
const LSK = 'profin-role-profiles';
const mine = () => { try { const v = JSON.parse(localStorage.getItem(LSK) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const saveMine = (l) => { try { localStorage.setItem(LSK, JSON.stringify(l)); return true; } catch { return false; } };
const project = (M) => (M.room.project ||= {});

// ------------------------------------------------------------------ model helpers (pure, testable)

/** Definitions behind instances (groups expanded). */
export function defsOf(M, insts) {
  const out = new Map();
  const add = (id) => { const d = M.definitions.get(id); if (!d || out.has(d.id)) return; if (d.kind === 'group') d.spec.children.forEach((c) => add(c.defId)); else out.set(d.id, d); };
  for (const i of insts) add(i.defId);
  return [...out.values()];
}
const placed = (M) => defsOf(M, [...M.instances.values()]);
/** Role materials of a set of definitions: the most used value per role. */
export function currentRoles(defs) {
  const out = {};
  for (const [k] of ROLES) {
    const n = new Map();
    for (const d of defs) { const v = d.kind === 'worktop' ? (k === 'worktop' ? d.spec.mat : null) : d.kind === 'cabinet' ? d.spec.mat?.[k] : null; if (v) n.set(v, (n.get(v) || 0) + 1); }
    out[k] = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  }
  const tm = defs.find((d) => d.spec?.texMap)?.spec.texMap;
  return { mat: out, texMap: tm ? JSON.parse(JSON.stringify(tm)) : {} };
}
/** Apply role materials (+ texture mapping) to definitions; per-part overrides stay. Returns the count changed. */
export function applyRoles(M, defs, { mat = {}, texMap = null } = {}, label = 'Apply role materials') {
  let n = 0;
  M.op(label, () => {
    for (const d of defs) {
      if (d.kind !== 'cabinet' && d.kind !== 'worktop') continue;
      M.updateDefinition(d.id, (x) => {
        const s = x.spec;
        if (x.kind === 'worktop') { if (mat.worktop) s.mat = mat.worktop; if (texMap?.worktop) s.texMap = { ...s.texMap, worktop: texMap.worktop }; }
        else {
          for (const [k, v] of Object.entries(mat)) if (v && k !== 'worktop' && (UNIT_KEYS.includes(k) || s.type === 'wardrobeX')) s.mat[k] = v;
          if (texMap) { s.texMap = { ...(s.texMap || {}) }; for (const [k, v] of Object.entries(texMap)) if (k !== 'worktop') s.texMap[k] = { ...v }; }
        }
      });
      n++;
    }
  });
  return n;
}
/** Board thicknesses from the classification (carcass t, front ft, back bt) on every unit. */
export function applyClassThickness(M, defs, roles) {
  const r = { ...INDUSTRIAL_CLASSES, ...roles };
  let n = 0;
  M.op('Apply classification thicknesses', () => {
    for (const d of defs) {
      if (d.kind !== 'cabinet') continue;
      M.updateDefinition(d.id, (x) => { if (+r.body.t > 0) x.spec.t = +r.body.t; if (+r.front.t > 0) x.spec.ft = +r.front.t; if (+r.back.t > 0) x.spec.bt = +r.back.t; });
      n++;
    }
  });
  return n;
}

// ------------------------------------------------------------------ dialog

let state = null; // { target: 'sel'|'all', mat, texMap }
function dialogHTML(A) {
  const M = A.model, sel = defsOf(M, M.selected()), all = placed(M), P = project(M), cls = P.matClass || { on: false, roles: {} };
  state ||= { ...currentRoles(sel.length ? sel : all) };
  const roleRows = ROLES.map(([k, l, groups]) => `<label class="f"><span>${l}</span><select data-mr="${k}">${opt('', '— keep —', state.mat[k])}${boardsIn(...groups).map((b) => opt(b.code, b.name, state.mat[k])).join('')}</select></label>`).join('');
  const texRows = TEX_ROLES.map(([k, l]) => {
    const m = state.texMap[k] || {};
    return `<tr><td>${l}</td><td><select data-tm="${k}" data-tf="dir">${opt('auto', 'Along the longer side', m.dir || 'auto')}${opt('h', '↔ Horizontal', m.dir)}${opt('v', '↕ Vertical', m.dir)}</select></td>
      <td><select data-tm="${k}" data-tf="mode">${opt('real', 'Real size', m.mode || 'real')}${opt('stretch', 'Stretch to the face', m.mode)}</select></td>
      <td><input type="number" data-tm="${k}" data-tf="scale" value="${Math.round((m.scale || 1) * 100)}" min="25" max="300" step="5" style="width:64px"/> %</td><td class="hint" style="margin:0">${esc(texMapLabel(state.texMap[k]))}</td></tr>`;
  }).join('');
  const prof = (list, where) => list.map((p, i) => `<div class="out-item item" style="padding:4px 6px;grid-template-columns:1fr auto auto auto"><span class="t2"><b>${esc(p.name)}</b> · ${esc(Object.entries(p.mat || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${materialName(v)}`).join(', '))}</span>
    <button class="btn" data-mrp="use" data-w="${where}" data-i="${i}" title="Load into the fields above">Load</button><button class="btn" data-mrp="all" data-w="${where}" data-i="${i}">Apply to every unit</button><button class="icon-btn" data-mrp="del" data-w="${where}" data-i="${i}" title="Delete">✕</button></div>`).join('');
  const pl = P.roleProfiles || [], ml = mine();
  const clsRows = CLASS_ROLES.map(([k, l, ts]) => { const r = { ...INDUSTRIAL_CLASSES[k], ...(cls.roles?.[k] || {}) }; return `<label class="f"><span>${l}</span><span style="display:flex;gap:4px"><select data-mc="${k}" data-cf="cls">${opt('', '— from the board —', r.cls)}${PROD_CLASSES.map(([c, n]) => opt(c, n, r.cls)).join('')}</select><select data-mc="${k}" data-cf="t" style="width:70px">${opt(0, '—', r.t)}${ts.map((t) => opt(t, `${t} mm`, r.t)).join('')}</select></span></label>`; }).join('');
  return `<div class="mr">
    <h4>Role materials</h4><div class="wiz-fields">${roleRows}</div>
    <div class="btn-row"><button class="btn primary" data-mra="sel" ${sel.length ? '' : 'disabled'}>Apply to the selection (${sel.length})</button><button class="btn" data-mra="all">Apply to every unit (${all.length})</button><button class="btn" data-mra="read">Read from ${sel.length ? 'the selection' : 'the project'}</button></div>
    <p class="hint">Only the roles you choose change; parts you repainted one by one keep their material.</p>
    <h4>Texture mapping per role</h4><table class="grid" style="font-size:11.5px"><tbody>${texRows}</tbody></table>
    <div class="btn-row">${[50, 75, 100, 150, 200].map((k) => `<button class="btn" data-mrs="${k}">${k} %</button>`).join('')}<button class="btn" data-mra="tex-sel" ${sel.length ? '' : 'disabled'}>Apply mapping to the selection</button><button class="btn" data-mra="tex-all">Apply mapping to every unit</button></div>
    <h4>Saved role profiles</h4>
    <div class="list">${prof(pl, 'p') || '<p class="hint">No profiles in this project yet.</p>'}</div>
    ${ml.length ? `<p class="hint" style="margin-top:6px">My profiles (this browser, every project)</p><div class="list">${prof(ml, 'm')}</div>` : ''}
    <div class="zone" style="grid-template-columns:1fr 150px auto;margin-top:6px"><input class="mr-name" placeholder="Profile name" value="${esc(state.name || '')}"/><select class="mr-where">${opt('p', 'In this project', 'p')}${opt('m', 'In my profiles', '')}</select><button class="btn" data-mra="save">Save the roles above</button></div>
    <h4>Production classification</h4>
    <label class="check"><input type="checkbox" class="mc-on" ${cls.on ? 'checked' : ''}/> Industrial classification — the classes below are the production material of every part (the decor stays as painted)</label>
    <div class="wiz-fields">${clsRows}</div>
    <label class="check"><input type="checkbox" class="mc-t"/> Also set the board thickness of every unit (carcass, fronts, backs)</label>
    <div class="btn-row"><button class="btn primary" data-mra="cls">Save classification</button><button class="btn" data-mra="cls-def">Industrial defaults</button></div>
    <p class="hint">The report tab "Production materials" lists every part by class, thickness and decor.</p></div>`;
}
function openDialog(A) {
  state = null;
  const body = A.modal('Material roles & profiles', dialogHTML(A));
  const redraw = () => { body.innerHTML = dialogHTML(A); };
  body.onchange = (e) => {
    const t = e.target;
    if (t.dataset.mr) { state.mat[t.dataset.mr] = t.value; return; }
    if (t.dataset.tm) {
      const m = (state.texMap[t.dataset.tm] ||= {});
      m[t.dataset.tf] = t.dataset.tf === 'scale' ? Math.min(3, Math.max(0.25, (Number(t.value) || 100) / 100)) : t.value;
      return redraw();
    }
    if (t.classList.contains('mr-name')) state.name = t.value;
  };
  body.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const M = A.model, sel = defsOf(M, M.selected()), all = placed(M), P = project(M);
    if (b.dataset.mrs) { for (const [k] of TEX_ROLES) (state.texMap[k] ||= {}).scale = Number(b.dataset.mrs) / 100; return redraw(); }
    const p = b.dataset.mrp, a = b.dataset.mra;
    if (p) {
      const list = b.dataset.w === 'm' ? mine() : P.roleProfiles || [], pr = list[Number(b.dataset.i)];
      if (!pr) return;
      if (p === 'use') { state = { mat: { ...pr.mat }, texMap: JSON.parse(JSON.stringify(pr.texMap || {})), name: pr.name }; return redraw(); }
      if (p === 'all') { const n = applyRoles(M, all, pr, `Apply profile “${pr.name}”`); A.toast(`Profile “${pr.name}” applied to ${n} units.`); return redraw(); }
      if (p === 'del') {
        if (!confirm(`Delete the profile “${pr.name}”?`)) return;
        if (b.dataset.w === 'm') saveMine(list.filter((x) => x !== pr)); else M.op('Delete role profile', () => { P.roleProfiles = list.filter((x) => x !== pr); });
        return redraw();
      }
    }
    if (a === 'sel' || a === 'all') { const n = applyRoles(M, a === 'sel' ? sel : all, { mat: state.mat }); A.toast(`Role materials applied to ${n} unit${n === 1 ? '' : 's'}.`); return redraw(); }
    if (a === 'tex-sel' || a === 'tex-all') { const n = applyRoles(M, a === 'tex-sel' ? sel : all, { texMap: state.texMap }, 'Texture mapping'); A.toast(`Texture mapping applied to ${n} unit${n === 1 ? '' : 's'}.`); A.viewer?.setStyle?.({}); return redraw(); }
    if (a === 'read') { state = { ...currentRoles(sel.length ? sel : all) }; return redraw(); }
    if (a === 'save') {
      const name = (body.querySelector('.mr-name')?.value || '').trim(), where = body.querySelector('.mr-where')?.value;
      if (!name) return A.toast('Give the profile a name.');
      const pr = { name, mat: Object.fromEntries(Object.entries(state.mat).filter(([, v]) => v)), texMap: JSON.parse(JSON.stringify(state.texMap)), savedAt: new Date().toISOString() };
      if (where === 'm') { if (!saveMine([pr, ...mine().filter((x) => x.name !== name)].slice(0, 80))) return A.toast('Browser storage is full.'); }
      else M.op('Save role profile', () => { P.roleProfiles = [pr, ...(P.roleProfiles || []).filter((x) => x.name !== name)]; });
      A.toast(`Profile “${name}” saved${where === 'm' ? ' in my profiles' : ' in this project'}.`);
      return redraw();
    }
    if (a === 'cls' || a === 'cls-def') {
      const roles = {};
      if (a === 'cls') for (const el of body.querySelectorAll('[data-mc]')) { (roles[el.dataset.mc] ||= {})[el.dataset.cf] = el.dataset.cf === 't' ? Number(el.value) : el.value; }
      const on = a === 'cls-def' ? true : body.querySelector('.mc-on')?.checked;
      const value = { on: !!on, roles: a === 'cls-def' ? JSON.parse(JSON.stringify(INDUSTRIAL_CLASSES)) : roles };
      M.op('Production classification', () => { P.matClass = value; });
      if (body.querySelector('.mc-t')?.checked) { const n = applyClassThickness(M, all, value.roles); A.toast(`Classification saved · thicknesses set on ${n} units.`); }
      else A.toast(value.on ? 'Industrial classification on.' : 'Classification saved (off: classes follow the boards).');
      return redraw();
    }
  };
}
register.command('mat-roles', openDialog, { menu: 'tools', label: 'Material roles & profiles…' });

// ------------------------------------------------------------------ unit inspector: this unit's mapping and classification
register.inspector({
  id: 'mat-roles-unit', title: 'Material roles & texture mapping', applies: (s) => !!s?.mat,
  html(s, { opt: o }) {
    const rows = TEX_ROLES.filter(([k]) => k !== 'worktop').map(([k, l]) => { const m = s.texMap?.[k] || {}; return `<div class="zone"><span class="hint" style="margin:0">${l}</span>
      <select data-bind="spec.texMap.${k}.dir" title="Grain / picture direction">${o('auto', 'Auto', m.dir || 'auto')}${o('h', '↔ Horizontal', m.dir)}${o('v', '↕ Vertical', m.dir)}</select>
      <select data-bind="spec.texMap.${k}.mode" title="Real size or stretched">${o('real', 'Real size', m.mode || 'real')}${o('stretch', 'Stretch', m.mode)}</select>
      <input type="number" data-bind="spec.texMap.${k}.scale" value="${m.scale ?? 1}" min="0.25" max="3" step="0.05" title="Scale (1 = 100 %)"/></div>`; }).join('');
    const pc = (role, code, T) => { const c = productionClass(role, code, T); return `${esc(c.name)} ${c.t} mm${c.industrial ? ' (project classification)' : ''}`; };
    return `${rows}<p class="hint">Production: carcass ${pc('SideLeft', s.mat.body, s.t)} · fronts ${pc('Front', s.mat.front, s.ft)} · back ${pc('Back', s.mat.back, s.bt)}.</p>
      <div class="btn-row"><button class="btn" data-act="mat-roles">Material roles & profiles…</button></div>`;
  },
});

// ------------------------------------------------------------------ report tab
register.reportTab({
  id: 'prod-classes', label: 'Production materials',
  html(model, ctx) {
    const rows = new Map();
    for (const p of ctx.parts || []) {
      const c = productionClass(p.role, p.mat, p.T), k = `${c.role}|${c.cls}|${c.t}|${p.mat}`;
      const e = rows.get(k) || rows.set(k, { role: c.role, cls: c.name, t: c.t, mat: p.mat, n: 0, area: 0, ind: c.industrial }).get(k);
      e.n += p.qty; e.area += (p.L * p.W * p.qty) / 1e6;
    }
    if (!rows.size) return '<p class="empty">No parts yet.</p>';
    const label = Object.fromEntries(CLASS_ROLES.map(([k, l]) => [k, l]));
    const P = model.room.project?.matClass;
    const list = [...rows.values()].sort((a, b) => a.role.localeCompare(b.role) || a.cls.localeCompare(b.cls) || a.t - b.t);
    return `<p class="hint">${P?.on ? 'Industrial classification is on: the project profile sets the class and thickness of every role.' : 'Classes follow the boards (turn on the industrial classification in Tools → Material roles & profiles).'}</p>
      <table class="grid"><thead><tr><th>Role</th><th>Production material</th><th class="num">Thickness</th><th>Decor (visual)</th><th class="num">Panels</th><th class="num">m²</th></tr></thead><tbody>
      ${list.map((r) => `<tr><td>${esc(label[r.role] || r.role)}</td><td>${esc(r.cls)}</td><td class="num">${r.t} mm</td><td>${esc(materialName(r.mat))}</td><td class="num">${r.n}</td><td class="num">${fmt(r.area)}</td></tr>`).join('')}</tbody></table>`;
  },
});

REGISTRY.onStart.push((A) => setClassSource(() => A.model.room.project?.matClass));
if (typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = '.mr h4 { margin: 12px 0 6px; font-size: 12.5px; } .mr .grid td { padding: 3px 4px; } .mr .grid select { font-size: 11.5px; }';
  document.head.appendChild(st);
}

register.sq({
  'Material roles & profiles…': 'Rolet e materialeve & profilet…', 'Material roles & profiles': 'Rolet e materialeve & profilet', 'Role materials': 'Materialet sipas rolit', '— keep —': '— mbaje —',
  Carcass: 'Korpusi', Fronts: 'Frontet', 'Back panels': 'Shpinat', Kickboards: 'Cokllat', 'Drawer boxes': 'Kutitë e sirtarëve', Glass: 'Xhami', Worktops: 'Banakët', Backs: 'Shpinat',
  'Apply to every unit': 'Apliko te çdo element', 'Only the roles you choose change; parts you repainted one by one keep their material.': 'Ndryshojnë vetëm rolet që zgjedh; pjesët e ringjyrosura një nga një e mbajnë materialin e tyre.',
  'Texture mapping per role': 'Vendosja e teksturës sipas rolit', 'Along the longer side': 'Sipas anës më të gjatë', '↔ Horizontal': '↔ Horizontale', '↕ Vertical': '↕ Vertikale', 'Real size': 'Madhësi reale', 'Stretch to the face': 'Shtrije në faqe', Stretch: 'Shtrije', Auto: 'Auto',
  'Apply mapping to the selection': 'Apliko vendosjen te zgjedhja', 'Apply mapping to every unit': 'Apliko vendosjen te çdo element', 'Saved role profiles': 'Profilet e ruajtura të roleve', 'No profiles in this project yet.': 'Ende pa profile në këtë projekt.',
  'My profiles (this browser, every project)': 'Profilet e mia (ky shfletues, çdo projekt)', 'Profile name': 'Emri i profilit', 'In this project': 'Në këtë projekt', 'In my profiles': 'Te profilet e mia', 'Save the roles above': 'Ruaj rolet më sipër',
  Load: 'Ngarko', 'Load into the fields above': 'Ngarko te fushat më sipër', Delete: 'Fshi', 'Production classification': 'Klasifikimi për prodhim', '— from the board —': '— sipas pllakës —',
  'Industrial classification — the classes below are the production material of every part (the decor stays as painted)': 'Klasifikimi industrial — klasat më poshtë janë materiali i prodhimit për çdo pjesë (dekori mbetet si është ngjyrosur)',
  'Also set the board thickness of every unit (carcass, fronts, backs)': 'Cakto edhe trashësinë e pllakave të çdo elementi (korpusi, frontet, shpinat)', 'Save classification': 'Ruaj klasifikimin', 'Industrial defaults': 'Vlerat industriale',
  'The report tab "Production materials" lists every part by class, thickness and decor.': 'Skeda e raportit "Materialet e prodhimit" rendit çdo pjesë sipas klasës, trashësisë dhe dekorit.',
  'Production materials': 'Materialet e prodhimit', 'Material roles & texture mapping': 'Rolet e materialeve & vendosja e teksturës', 'Grain / picture direction': 'Drejtimi i fibrës / figurës', 'Real size or stretched': 'Madhësi reale ose e shtrirë', 'Scale (1 = 100 %)': 'Shkalla (1 = 100 %)',
  'Melamine-faced chipboard': 'Pllakë iverpllaka me melaminë', MDF: 'MDF', 'Coated MDF': 'MDF i veshur', 'Acrylic-faced MDF': 'MDF me akril', 'Veneered board': 'Pllakë me furnir', Plywood: 'Kompensatë', HDF: 'HDF', 'PVC plinth': 'Cokël PVC',
  'Aluminium profile': 'Profil alumini', 'Stone / quartz': 'Gur / kuarc', 'Solid wood': 'Dru masiv', 'Kickboards & plinths': 'Cokllat', 'Fillers & end panels': 'Llajsnet & panelet fundore', 'Glass door frames': 'Kornizat e dyerve me xham',
  Role: 'Roli', 'Production material': 'Materiali i prodhimit', Thickness: 'Trashësia', 'Decor (visual)': 'Dekori (pamja)', Panels: 'Panele', 'Give the profile a name.': 'Jepi profilit një emër.', 'Browser storage is full.': 'Hapësira e shfletuesit është plot.',
  'Base colours': 'Ngjyrat bazë', 'Pure white': 'E bardhë e pastër', 'Soft white': 'E bardhë e butë', Cream: 'Krem', 'Sand beige': 'Bezhë rëre', 'Light grey': 'Gri e çelët', 'Stone grey': 'Gri guri', Graphite: 'Grafit', 'Deep black': 'E zezë e thellë', 'Pigeon blue': 'Blu pëllumbi', 'Fir green': 'Jeshile bredhi',
});
