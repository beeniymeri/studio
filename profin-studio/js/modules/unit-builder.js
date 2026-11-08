// Custom unit builder (roadmap item 34): Tools ▸ Design ▸ Custom unit builder…
//   • Start from a unit type (or the selected unit), then set size, look, fronts, construction and hardware with the
//     inspector's own sections (UI.cabinetSections) working on a spec of the dialog's own; module sections come along.
//   • A live 3D picture of the unit (modelThumb) follows every change, with its parts and hardware counted.
//   • Rules: minimum / maximum width, allowed depths and the price class (the per-unit labour type in the price book).
//     The run solver offers the unit for gaps inside its width range; pricing uses the price class.
//   • Save to catalogue: a generated code (U450-PULL-OUT-LARDER), category "My units" in Add, also in My library;
//     kept in this browser (localStorage 'profin-custom-units') and registered at start-up.
import { register, REGISTRY } from '../core/registry.js';
import { defaultSpec, TYPES } from '../core/cabinet.js';
import { getLang } from '../ui/i18n.js';

const HAS_DOM = typeof document !== 'undefined';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tx = (s, vars = {}) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const clone = (o) => JSON.parse(JSON.stringify(o));
const setPath = (o, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };
export const CATEGORY = 'My units';
export const PRICE_CLASSES = [['base', 'Base unit'], ['drawers', 'Drawer unit'], ['sink', 'Sink unit'], ['wall', 'Wall unit'], ['tall', 'Tall unit'], ['corner', 'Corner unit'], ['other', 'Other']];
const KEY = 'profin-custom-units';
const PREVIEW_ID = 'UB-PREVIEW';
// inspector sections that act on a placed unit (its run, family, wall rules, price, quick tools on the selection)
const PLACED_ONLY = ['run', 'siblings', 'unit-rules', 'price', 'qe', 'fillers', 'stair-run', 'arrange-x', 'an-dims', 'ms-tools', 'sec-tools'];
const START = [['base', 'Base unit'], ['drawers', 'Drawer unit'], ['wall', 'Wall unit'], ['tall', 'Tall unit']];

// ---------------------------------------------------------------- the stored units
const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function storedUnits() { try { return JSON.parse(ls()?.getItem(KEY) || '[]'); } catch { return []; } }
function storeUnits(list) { try { ls()?.setItem(KEY, JSON.stringify(list)); } catch { /* storage unavailable */ } }

/** A catalogue entry for a spec: { code, category, name, type, spec, w, h, d, rules, custom }. */
export function catalogItem(name, spec, rules, taken = new Set()) {
  const slug = String(name).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 18) || 'UNIT';
  let code = `U${Math.round(spec.w)}-${slug}`, k = 2;
  while (taken.has(code)) code = `U${Math.round(spec.w)}-${slug}-${k++}`;
  const s = clone(spec);
  s.rules = clean(rules, s);
  return { code, category: CATEGORY, name: String(name), type: s.type, spec: s, w: s.w, h: s.h, d: s.d, rules: s.rules, custom: true };
}
/** Rules with sane values: minW ≤ w ≤ maxW, depths as numbers, a known price class. */
function clean(r = {}, spec) {
  const minW = Math.max(100, Math.round(Number(r.minW) || spec.w)), maxW = Math.max(minW, Math.round(Number(r.maxW) || spec.w));
  const depths = String(r.depths ?? '').split(/[,; ]+/).map(Number).filter((v) => v >= 100);
  const priceClass = PRICE_CLASSES.some(([k]) => k === r.priceClass) ? r.priceClass : null;
  return { minW, maxW, depths, priceClass };
}

async function addToCatalog(items) {
  const cat = await import('../core/catalog.js');
  register.category(CATEGORY);
  if (!cat.CATEGORY_ORDER.includes(CATEGORY)) cat.CATEGORY_ORDER.push(CATEGORY);
  for (const it of items) {
    if (!REGISTRY.catalog.some((c) => c.code === it.code)) REGISTRY.catalog.push(it);
    if (!cat.CATALOG.some((c) => c.code === it.code)) cat.CATALOG.push(it);
  }
}

/** Save a built unit: the catalogue ("My units"), My library and this browser. Returns the catalogue entry. */
export async function saveUnit(app, name, spec, rules) {
  const cat = await import('../core/catalog.js');
  const it = catalogItem(name, spec, rules, new Set(cat.CATALOG.map((c) => c.code)));
  await addToCatalog([it]);
  storeUnits([...storedUnits().filter((x) => x.code !== it.code), it]);
  const def = { ...cat.fromCatalog(it), id: `D${it.code}` };
  app.library.push({ name: it.name, root: def.id, defs: [def] });
  try { ls()?.setItem('profin-library', JSON.stringify(app.library)); } catch { /* storage unavailable */ }
  app.ui?.renderCatalog?.();
  return it;
}

// ---------------------------------------------------------------- the dialog
function builder(app) {
  const sel = app.model.selected()[0], sd = sel && app.model.definitions.get(sel.defId);
  const st = {
    spec: sd?.kind === 'cabinet' ? clone(sd.spec) : defaultSpec('base'),
    name: sd?.kind === 'cabinet' ? `${sd.label || sd.name} (custom)` : tx('My unit'),
    rules: { minW: '', maxW: '', depths: '', priceClass: '' }, tab: 'unit',
  };
  delete st.spec.familyId; delete st.spec.familyAlways;
  if (st.spec.rules) { st.rules = { ...st.rules, ...st.spec.rules, depths: (st.spec.rules.depths || []).join(', ') }; delete st.spec.rules; }
  const body = app.modal(tx('Custom unit builder'), '', { actions: `<button class="btn" data-ub="cancel">${esc(tx('Close'))}</button><button class="btn primary" data-ub="save">${esc(tx('Save to catalogue'))}</button>` });
  body.closest('.modal-card')?.classList.add('ub-card');
  const def = () => ({ id: PREVIEW_ID, kind: 'cabinet', code: 'UB', name: st.name, label: st.name, spec: st.spec });
  let thumbFn = null;
  import('./model-import.js').then((m) => { thumbFn = m.modelThumb; preview(); }).catch(() => {});

  const preview = () => {
    const img = body.querySelector('[data-ub-img]'), info = body.querySelector('[data-ub-info]');
    if (!img) return;
    try {
      const d = def(), url = thumbFn?.(app.viewer, d, 240);
      if (url) img.src = url;
      import('../core/catalog.js').then((C) => { const r = C.buildDef(d); info.textContent = tx('{w} × {h} × {d} mm · {p} parts · {hw} hardware lines', { w: st.spec.w, h: st.spec.h, d: st.spec.d, p: r.parts.reduce((a, p) => a + p.qty, 0), hw: r.hardware.length }); });
    } catch (e) { info.textContent = e.message; }
  };
  const draw = () => {
    const S = st.spec, R = st.rules;
    const sections = st.tab === 'unit' ? app.ui.cabinetSections(def()) : `<div class="fields">
        <label class="f"><span>${esc(tx('Smallest width'))}</span><input type="number" data-ub-rule="minW" value="${esc(R.minW)}" placeholder="${S.w}" min="100" step="10"/></label>
        <label class="f"><span>${esc(tx('Largest width'))}</span><input type="number" data-ub-rule="maxW" value="${esc(R.maxW)}" placeholder="${S.w}" min="100" step="10"/></label>
        <label class="f span"><span>${esc(tx('Allowed depths (mm, comma-separated; empty = any)'))}</span><input data-ub-rule="depths" value="${esc(R.depths)}" placeholder="560, 600"/></label>
        <label class="f span"><span>${esc(tx('Price class'))}</span><select data-ub-rule="priceClass"><option value="">${esc(tx('From the unit type'))}</option>${PRICE_CLASSES.map(([k, l]) => `<option value="${k}" ${R.priceClass === k ? 'selected' : ''}>${esc(tx(l))}</option>`).join('')}</select></label></div>
        <p class="hint">${esc(tx('The run solver offers this unit for gaps between the smallest and largest width (stretched to fit) when the run has an allowed depth. The price class sets its fixed labour in the price book.'))}</p>`;
    body.innerHTML = `<div class="ub">
      <div class="ub-side"><img data-ub-img alt="${esc(tx('Preview'))}" width="240" height="240"/><p class="hint" data-ub-info></p>
        <label class="f"><span>${esc(tx('Name'))}</span><input data-ub-name value="${esc(st.name)}"/></label>
        <label class="f"><span>${esc(tx('Start from'))}</span><select data-ub-start><option value="">—</option>${START.map(([k, l]) => `<option value="${k}">${esc(tx(l))}</option>`).join('')}</select></label></div>
      <div class="ub-main"><div class="seg ub-tabs"><button class="${st.tab === 'unit' ? 'on' : ''}" data-ub-tab="unit">${esc(tx('Unit'))}</button><button class="${st.tab === 'rules' ? 'on' : ''}" data-ub-tab="rules">${esc(tx('Rules'))}</button></div>
        <div class="ub-sections">${sections}</div></div></div>`;
    // sections about a placed unit (its run, family, rules on the wall, price, parts list) make no sense here
    body.querySelectorAll(PLACED_ONLY.map((k) => `.ub-sections [data-sec="${k}"]`).join(',')).forEach((e) => e.remove());
    preview();
  };
  const edit = (fn) => { fn(st.spec); draw(); };

  const live = () => app.unitBuilder === st && !!body.querySelector('.ub'); // #modal-body is shared by every dialog
  body.onchange = (e) => {
    if (!live()) return;
    const t = e.target, val = t.type === 'checkbox' ? t.checked : t.type === 'number' ? (t.value === '' ? null : Number(t.value)) : t.value;
    if (t.matches('[data-ub-name]')) { st.name = t.value; return; }
    if (t.matches('[data-ub-start]') && t.value) { const keep = { mat: st.spec.mat, handle: st.spec.handle }; st.spec = { ...defaultSpec(t.value), ...keep }; return draw(); }
    if (t.dataset.ubRule) { st.rules[t.dataset.ubRule] = t.value; return; }
    if (t.dataset.zone !== undefined) {
      const i = Number(t.dataset.zone), f = t.dataset.zf;
      return edit((s) => { const z = s.zones[i]; if (f === 'h') z.h = val || null; else if (f === 'n') z.n = Math.max(1, Math.min(4, val || 1)); else if (f === 'kind') { z.kind = val; if (val === 'appliance') Object.assign(z, { app: 'oven', h: z.h || 595, n: 1 }); } else z[f] = val; });
    }
    if (t.dataset.mact) { const sec = REGISTRY.inspector.find((x) => x.actions?.[t.dataset.mact]); if (sec) edit((s) => sec.actions[t.dataset.mact](s, t.dataset.marg, val)); return; }
    const b = t.dataset.bind;
    if (b?.startsWith('spec.')) {
      const path = b.slice(5), v = ['handleless.profile', 'legStyle'].includes(path) ? Number(val) : val;
      edit((s) => {
        setPath(s, path, v);
        if (path === 'type') { s.plinth = (TYPES[v] || REGISTRY.cabinetTypes[v])?.floor ? s.plinth || 100 : 0; if (v === 'wall' && s.d > 400) s.d = 320; if (v !== 'wall' && s.d < 400) s.d = 560; }
        if (path === 'handle.code' && v !== 'none' && s.handleless) s.handleless.on = false;
      });
    }
  };
  body.onclick = (e) => {
    if (!live()) return;
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.ubTab) { st.tab = t.dataset.ubTab; return draw(); }
    if (t.dataset.zoneDel !== undefined) return edit((s) => { s.zones.splice(Number(t.dataset.zoneDel), 1); });
    if (t.dataset.zoneAdd) { const k = t.dataset.zoneAdd; return edit((s) => { (s.zones ||= []).push(k === 'appliance' ? { kind: 'appliance', app: 'oven', n: 1, h: 595 } : { kind: k, n: 1, h: k === 'drawer' ? 180 : null }); }); }
    if (t.dataset.mact) { const sec = REGISTRY.inspector.find((x) => x.actions?.[t.dataset.mact]); if (sec) edit((s) => sec.actions[t.dataset.mact](s, t.dataset.marg)); }
  };
  const actions = document.getElementById('modal-actions');
  const onAct = async (e) => {
    const b = e.target.closest('[data-ub]');
    if (app.unitBuilder !== st) return actions?.removeEventListener('click', onAct); // a newer builder owns the dialog
    if (!b) return;
    if (b.dataset.ub === 'cancel') return close();
    const name = st.name.trim();
    if (!name) return app.toast(tx('Give the unit a name first.'));
    const it = await saveUnit(app, name, st.spec, st.rules);
    close();
    app.toast(tx('"{name}" saved as {code}: Add ▸ My units and My library.', { name, code: it.code }), 'ok');
  };
  const close = () => { actions?.removeEventListener('click', onAct); body.onchange = null; body.onclick = null; app.unitBuilder = null; app.viewer.templates?.delete(PREVIEW_ID); body.closest('.modal-card')?.classList.remove('ub-card'); app.closeModal(); };
  actions?.addEventListener('click', onAct);
  app.unitBuilder = st; // the walkthrough reads and sets the state
  draw();
}

// ---------------------------------------------------------------- rules at work
/** Run solver: catalogue units whose width range holds the gap width (and whose allowed depths hold the run's depth). */
export function fitsGap(item, W, depth) {
  const r = item?.rules;
  if (!r || !(W >= r.minW && W <= r.maxW)) return false;
  return !r.depths?.length || r.depths.includes(Math.round(depth));
}

register.command('unit-builder', builder, { menu: 'tools', label: 'Custom unit builder…', group: 'Design', desc: 'Build a unit of your own with a live 3D preview and save it to the catalogue with its rules' });
register.command('unit-builder-clear', (app) => { if (!confirm(tx('Remove every unit made with the builder from this browser? Projects that use them keep them.'))) return; storeUnits([]); app.toast(tx('Custom units removed; they disappear from Add after a reload.')); }, { menu: 'tools', label: 'Remove custom units…', group: 'Design', desc: 'Forget the units saved by the custom unit builder in this browser' });

if (HAS_DOM) {
  const units = storedUnits();
  if (units.length) { register.category(CATEGORY); for (const it of units) REGISTRY.catalog.push(it); }
  (REGISTRY.onStart ||= []).push(() => { if (units.length) addToCatalog(units).then(() => globalThis.app?.ui?.renderCatalog?.()); });
  const css = document.createElement('style');
  css.textContent = `.modal-card.ub-card { width: min(980px, 96vw); } .ub { display: grid; grid-template-columns: 260px 1fr; gap: 14px; align-items: start; }
    .ub-side img { width: 240px; height: 240px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel-2, #f4f5f7); display: block; }
    .ub-side .f { margin-top: 6px; } .ub-main { min-width: 0; max-height: 62vh; overflow: auto; } .ub-tabs { margin-bottom: 8px; }
    @media (max-width: 720px) { .ub { grid-template-columns: 1fr; } .ub-side img { width: 100%; height: auto; } }`;
  document.head.appendChild(css);
}

register.sq({
  'Custom unit builder…': 'Ndërtuesi i elementeve…', 'Custom unit builder': 'Ndërtuesi i elementeve', 'Save to catalogue': 'Ruaje në katalog', 'My units': 'Elementet e mia', 'My unit': 'Elementi im',
  'Start from': 'Fillo nga', 'Unit': 'Elementi', 'Rules': 'Rregullat', 'Preview': 'Pamja', 'Smallest width': 'Gjerësia më e vogël', 'Largest width': 'Gjerësia më e madhe',
  'Allowed depths (mm, comma-separated; empty = any)': 'Thellësitë e lejuara (mm, të ndara me presje; bosh = çdo)', 'Price class': 'Klasa e çmimit', 'From the unit type': 'Nga lloji i elementit',
  'Base unit': 'Element i poshtëm', 'Drawer unit': 'Element me sirtarë', 'Sink unit': 'Element lavamani', 'Wall unit': 'Element i varur', 'Tall unit': 'Element i lartë', 'Corner unit': 'Element qoshe', Other: 'Tjetër',
  'The run solver offers this unit for gaps between the smallest and largest width (stretched to fit) when the run has an allowed depth. The price class sets its fixed labour in the price book.': 'Zgjidhësi i rreshtit e ofron këtë element për boshllëqe midis gjerësisë më të vogël dhe më të madhe (i shtrirë sa duhet) kur rreshti ka një thellësi të lejuar. Klasa e çmimit cakton punën fikse në listën e çmimeve.',
  '{w} × {h} × {d} mm · {p} parts · {hw} hardware lines': '{w} × {h} × {d} mm · {p} pjesë · {hw} rreshta pajisjesh',
  'Give the unit a name first.': 'Jepi fillimisht një emër elementit.', '"{name}" saved as {code}: Add ▸ My units and My library.': '"{name}" u ruajt si {code}: Shto ▸ Elementet e mia dhe Biblioteka ime.',
  'Remove custom units…': 'Hiq elementet e mia…', 'Remove every unit made with the builder from this browser? Projects that use them keep them.': 'Të hiqen nga ky shfletues të gjitha elementet e ndërtuara? Projektet që i përdorin i mbajnë.',
  'Custom units removed; they disappear from Add after a reload.': 'Elementet u hoqën; zhduken nga Shto pas ringarkimit.', Close: 'Mbyll', Name: 'Emri',
  'Build a unit of your own with a live 3D preview and save it to the catalogue with its rules': 'Ndërto një element tëndin me pamje 3D të drejtpërdrejtë dhe ruaje në katalog me rregullat e tij',
});
