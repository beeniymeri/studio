// Presentation: "Show me options" finish variations and the client presentation sheet.
//   • Finish variations: 2–4 finish combos (a kitchen style and/or quick-swap materials for fronts, worktop, handles,
//     floor and splashback), each rendered by PROFIN Render from the same view with the same light through the batch
//     machinery (RenderStudio.renderBatch with a per-image `before` step). The model is switched with
//     model.restore(snapshot) — no undo entries — and put back exactly afterwards. Where only materials change, the
//     scene compile reuses the previous BVH (same triangles → same tree), so each option costs one upload, not a
//     rebuild. Result: a side-by-side comparison sheet (PNG) labelled with the finish names.
//   • Client presentation sheet: A3 landscape print / PDF page (same print-window path as the offer): hero render,
//     2–3 secondary shots, floor plan, finish legend with swatches, project / client / company details and the date,
//     optional price summary (off by default). English or Albanian.

import { register, REGISTRY } from '../core/registry.js';
import { STYLES, BOARDS, FINISHES, boardsIn, board, materialName, appearance } from '../core/materials.js';
import { textureSwatch } from '../core/textures.js';
import { HANDLES } from '../data/hardware.js';
import { projectOf, projectTitle, offerLines, COMPANY_DEFAULT } from './project.js';
import { RENDERS, ensureStudio, renderScenes, glShot, ASPECT } from './photographer.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);
const company = () => { try { return { ...COMPANY_DEFAULT, ...JSON.parse(localStorage.getItem('profin-company') || '{}') }; } catch { return { ...COMPANY_DEFAULT }; } };

// ---------------------------------------------------------------- finishes
/** The parts of a finish combo, in legend order. */
export const FINISH_PARTS = [
  ['front', 'Fronts'], ['worktop', 'Worktop'], ['handle', 'Handles'], ['floor', 'Floor'], ['splash', 'Splashback'],
];
/** Choices for each part (keys of the material library). */
/**
 * Choices for each part (keys of the material library). The project's own materials (imported photos and swatch
 * materials, model.materials via boardsIn) come first, so a pasted manufacturer swatch is easy to pick as an option.
 */
export function finishChoices(model = null) {
  // project materials of any group (boardsIn only lists the board groups); swatch tiles / paints are 'Walls'
  const own = model?.materials || [];
  const user = (...groups) => [...new Set([...own.filter((m) => groups.includes(m.group)), ...boardsIn(...groups).filter((b) => b.code?.startsWith('U-'))].map((b) => b.code))];
  const lib = (...groups) => boardsIn(...groups).filter((b) => !b.code?.startsWith('U-')).map((b) => b.code);
  const fin = (g) => Object.keys(FINISHES).filter((k) => FINISHES[k].group === g);
  const uniq = (l) => [...new Set(l)];
  return {
    front: uniq([...user('Fronts'), ...lib('Fronts')]),
    worktop: uniq([...user('Worktops'), ...lib('Worktops')]),
    handle: uniq([...user('Metals'), ...fin('Metals')]),
    floor: uniq([...user('Floors'), ...fin('Floors')]),
    splash: uniq([...user('Worktops', 'Glass', 'Walls', 'Fronts'), ...lib('Worktops'), ...lib('Glass'), ...lib('Fronts')]),
  };
}
const mostCommon = (list) => { const m = new Map(); for (const v of list) if (v) m.set(v, (m.get(v) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };

/** Current finishes of a model (or a snapshot object { d, r }): { front, body, worktop, handle, handleCode, floor, walls, splash }. */
export function currentFinishes(src) {
  const defs = src.definitions ? [...src.definitions.values()] : src.d, room = src.room || src.r;
  const cabs = defs.filter((d) => d.kind === 'cabinet' && d.spec?.mat);
  const wts = defs.filter((d) => d.kind === 'worktop');
  const splash = wts.find((d) => (d.spec.back || 0) > 0);
  return {
    front: mostCommon(cabs.map((d) => d.spec.mat.front)),
    body: mostCommon(cabs.map((d) => d.spec.mat.body)),
    worktop: mostCommon(wts.map((d) => d.spec.mat)),
    handle: mostCommon(cabs.map((d) => d.spec.handle?.finish)),
    handleCode: mostCommon(cabs.map((d) => d.spec.handle?.code)),
    handleless: cabs.some((d) => d.spec.handleless?.on),
    floor: room?.floorMat || '',
    walls: room?.wallMat || '',
    splash: splash ? splash.spec.backMat || splash.spec.mat : '',
  };
}

/**
 * Apply a finish combo to a parsed model snapshot ({ d, r, … }, as Model.snapshot()) in place.
 * combo = { name, style?, front?, worktop?, handle?, floor?, splash? } — empty fields keep what is there.
 * The style goes first (like the Materials tab's styles), the single materials after it.
 */
export function applyCombo(snap, combo) {
  const style = combo.style && STYLES.find((s) => s.id === combo.style);
  const sills = (snap.r?.openings || []).filter((o) => o.type === 'window' && o.sill > 900).map((o) => o.sill);
  const splashH = Math.max(100, Math.min(600, ...sills.map((s) => s - 900)));
  for (const d of snap.d) {
    const S = d.spec;
    if (!S) continue;
    if (d.kind === 'cabinet' && S.mat) {
      if (style) {
        S.mat.front = S.type === 'wall' && S.zones?.some((z) => z.kind === 'glass') ? style.body : style.front;
        S.mat.body = style.body;
        S.mat.drawer = style.body === 'C-ANTH' ? 'C-ANTH' : 'C-DRAWER';
        if (S.handle) { S.handle.code = style.handle; S.handle.finish = style.finish; }
        S.handleless = { ...S.handleless, on: !!style.gola, finish: style.finish === 'M-BLACK' ? 'M-BLACK' : 'M-ALU' };
      }
      if (combo.front && !(S.type === 'wall' && S.zones?.some((z) => z.kind === 'glass'))) S.mat.front = combo.front;
      if (combo.handle) { if (S.handle) S.handle.finish = combo.handle; if (S.handleless?.on) S.handleless.finish = combo.handle; }
    }
    if (d.kind === 'panel' && S.label === 'Filler') { if (style) S.mat = style.front; if (combo.front) S.mat = combo.front; }
    if (d.kind === 'worktop') {
      const wt = combo.worktop || style?.worktop;
      if (wt) { S.mat = wt; S.t = board(wt)?.t || S.t; }
      if (combo.splash) {
        S.backMat = combo.splash;
        if (!(S.back > 0)) { S.back = splashH; S.backT = S.backT || 10; } // a splashback where there was none: up to the window sills
      }
    }
  }
  const r = snap.r;
  if (r) {
    if (style) { r.floorMat = style.floor; r.wallMat = style.walls; (r.walls || []).forEach((w) => { delete w.mat; }); }
    if (combo.floor) r.floorMat = combo.floor;
  }
  return snap;
}
/** Display name of a combo: its own name, else the style name, else the changed materials. */
export function comboName(combo) {
  if (combo.name) return combo.name;
  const st = combo.style && STYLES.find((s) => s.id === combo.style);
  const parts = FINISH_PARTS.filter(([k]) => combo[k]).map(([k]) => materialName(combo[k]));
  return [st?.name, ...parts].filter(Boolean).join(' · ') || 'As designed';
}

// ---------------------------------------------------------------- fast recompile (materials only → BVH reused)
const bvhCache = { tri: null, bvh: null };
/**
 * Same result as compileScene() (js/render/compile.js), but when the triangles are identical to the previous
 * compile (a material-only change) the BVH is reused instead of rebuilt.
 */
async function fastCompiler() {
  const [G, Mt, L, B] = await Promise.all([import('../render/compile-geometry.js'), import('../render/compile-materials.js'), import('../render/compile-lights.js'), import('../render/bvh.js')]);
  const visibleChain = (o) => { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true; };
  const renderable = (m) => m && m.visible !== false && !m.isShadowMaterial && !m.isLineBasicMaterial && !m.isPointsMaterial && !m.isSpriteMaterial
    && (m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial);
  return function compileScene(scene, opts = {}) {
    const t0 = performance.now(), scale = opts.scale ?? 0.001;
    scene.updateMatrixWorld(true);
    let geometry, materials, meshes = 0, reused = false;
    if (opts.reuseGeometry && opts.previous) ({ geometry, materials } = opts.previous);
    else {
      const mc = Mt.createMaterialCompiler({ scale }), entries = [];
      scene.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || o.userData?.helper || !visibleChain(o)) return;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        if (!ms.some(renderable)) return;
        const g = Mt.emissionGroupForRole(o.userData?.prim?.role);
        entries.push({ mesh: o, materialIndex: (m) => (renderable(m) ? mc.add(m, g) : -1) });
      });
      meshes = entries.length;
      const raw = G.compileGeometry(entries, { scale });
      const tri = G.trianglePositions(raw);
      const same = bvhCache.tri && bvhCache.tri.length === tri.length && bvhCache.tri.every((v, i) => v === tri[i]);
      const bvh = same ? bvhCache.bvh : B.buildBVH(tri);
      reused = same;
      bvhCache.tri = tri; bvhCache.bvh = bvh;
      const sorted = G.reorderTriangles(raw, bvh.order);
      geometry = { pos: sorted.pos, attr: sorted.attr, mat: sorted.mat, triCount: sorted.triCount, bounds: sorted.bounds, nodes: bvh.nodes, nodeCount: bvh.nodeCount, depth: bvh.depth, bvhMs: same ? 0 : bvh.ms, meshes };
      materials = mc.finish();
    }
    const lights = L.compileLights(scene, { scale, lightGroupOf: opts.lightGroupOf || L.defaultLightGroup });
    const groupsUsed = new Set(lights.groupsUsed);
    for (let i = 0; i < materials.count; i++) { const g = materials.data[i * 32 + 23]; if (g >= 0) groupsUsed.add(g); }
    groupsUsed.add(0);
    return {
      geometry, materials, lights, groupsUsed,
      stats: { triangles: geometry.triCount, meshes: geometry.meshes, materials: materials.count, textures: materials.textures.length, lights: lights.count, bvhNodes: geometry.nodeCount, bvhDepth: geometry.depth, bvhMs: geometry.bvhMs, compileMs: performance.now() - t0, bvhReused: reused },
    };
  };
}
/** Recompile the running PROFIN scene after a model change, reusing the BVH when the triangles did not change. */
export async function recompileStudio(app) {
  const S = app.studio;
  if (!S.active) return null;
  if (S.engine !== 'profin') { await S.applySettings({ rebuildScene: true }); return null; }
  app.viewer.updateCutaway(true); // walls / ceiling for this camera (the frame loop may not have run yet)
  const C0 = S.C, fast = await fastCompiler();
  S.C = { ...C0, compileScene: fast };
  try { await S.compileProfin(true); } finally { S.C = C0; }
  S.syncCamera(true);
  return S.stats;
}

/** The viewer's current camera as a scene record (with lens and straighten setting). */
function currentView(app) {
  const V = app.viewer, S = app.studio;
  return { name: 'view', ...V.cameraState(), fov: V.camera.fov, straight: S.active ? S.settings.straight !== false : true, dof: S.settings.dof, focus: S.settings.focus };
}

/**
 * Render finish combos from one view; resolves with [{ combo, name, url }]. The model's finishes are restored at the
 * end (also on error). `view`: a scene record, default the current camera.
 */
export async function renderVariations(app, combos, { view = null, onProgress = null } = {}) {
  const M = app.model;
  if (!(await ensureStudio(app))) throw new Error('PROFIN Render is not available.');
  const S = app.studio;
  const snap0 = M.snapshot(), cam = view || currentView(app);
  const stamp = Date.now().toString(36);
  const scenes = combos.map((combo, i) => ({
    ...cam, name: `${comboName(combo)} #${i + 1}-${stamp}`,
    before: async () => {
      onProgress?.(i, combos.length);
      const snap = applyCombo(JSON.parse(snap0), combo);
      M.restore(JSON.stringify(snap)); // no undo entry; the viewer rebuilds
      S.buildLights();
      await recompileStudio(app);
    },
  }));
  try {
    const imgs = await renderScenes(app, scenes);
    return imgs.map((im, i) => ({ combo: combos[i], name: comboName(combos[i]), url: im.url }));
  } finally {
    M.restore(snap0);
    if (S.active) { S.buildLights(); await recompileStudio(app); }
    for (const sc of scenes) RENDERS.delete(sc.name);
  }
}

// ---------------------------------------------------------------- swatches & comparison sheet
const swatchCache = new Map();
/** Swatch of a material key as an image URL or a CSS colour. */
export function swatchOf(key) {
  if (!key) return '#cccccc';
  if (swatchCache.has(key)) return swatchCache.get(key);
  const a = appearance(key);
  let v = a.color || '#cccccc';
  try { if (a.image) v = a.image; else if (a.tex && typeof document !== 'undefined') v = textureSwatch(a.tex, a.color); } catch { /* plain colour */ }
  swatchCache.set(key, v);
  return v;
}
const loadImg = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });

/** Legend rows for a combo applied to the current model: [[label, key]] (what the image shows). */
function comboLegend(app, combo) {
  const f = currentFinishes(applyCombo(JSON.parse(app.model.snapshot()), combo));
  return FINISH_PARTS.map(([k, label]) => [label, k === 'handle' ? f.handle : f[k]]).filter(([, key]) => key);
}

/** Side-by-side comparison sheet (PNG data URL) of variation images with finish names and swatches. */
export async function comparisonSheet(app, results, { title = '', lang = 'en' } = {}) {
  const t = (s) => (lang === 'sq' ? SQ_SHEET[s] || s : s);
  const imgs = await Promise.all(results.map((r) => loadImg(r.url)));
  const n = results.length, cols = n === 4 ? 2 : n, rows = Math.ceil(n / cols);
  const W = 1000, H = Math.round(W * (imgs[0].height / imgs[0].width)), pad = 24, legendH = 64 + 30 * 5, headH = 84;
  const cv = document.createElement('canvas');
  cv.width = cols * W + (cols + 1) * pad; cv.height = headH + rows * (H + legendH + pad) + pad;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#1d2733'; g.font = '600 34px system-ui, sans-serif'; g.fillText(t('Finish options'), pad, 50);
  g.font = '20px system-ui, sans-serif'; g.fillStyle = '#667'; g.fillText(`${title}${title ? ' · ' : ''}${today()}`, pad, 76);
  const swImgs = new Map();
  for (const r of results) for (const [, key] of comboLegend(app, r.combo)) { const s = swatchOf(key); if (!s.startsWith('#') && !swImgs.has(s)) swImgs.set(s, await loadImg(s).catch(() => null)); }
  results.forEach((r, i) => {
    const x = pad + (i % cols) * (W + pad), y = headH + Math.floor(i / cols) * (H + legendH + pad);
    g.drawImage(imgs[i], x, y, W, H);
    g.strokeStyle = '#ccd3db'; g.lineWidth = 2; g.strokeRect(x, y, W, H);
    g.fillStyle = '#1d2733'; g.font = '600 26px system-ui, sans-serif';
    let label = `${String.fromCharCode(65 + i)}  ${r.name}`;
    while (label.length > 4 && g.measureText(label).width > W) label = label.slice(0, -2) + '…'; // fit the column
    if (label !== `${String.fromCharCode(65 + i)}  ${r.name}`) label = label.replace(/…+$/, '…');
    g.fillText(label, x, y + H + 38);
    comboLegend(app, r.combo).forEach(([label, key], k) => {
      const yy = y + H + 58 + k * 30, s = swatchOf(key);
      if (s.startsWith('#')) { g.fillStyle = s; g.fillRect(x, yy, 22, 22); }
      else if (swImgs.get(s)) g.drawImage(swImgs.get(s), x, yy, 22, 22);
      g.strokeStyle = '#99a'; g.lineWidth = 1; g.strokeRect(x + 0.5, yy + 0.5, 22, 22);
      g.fillStyle = '#334'; g.font = '19px system-ui, sans-serif';
      g.fillText(`${t(label)}: ${materialName(key)}`, x + 32, yy + 18);
    });
  });
  return cv.toDataURL('image/png');
}

// ---------------------------------------------------------------- presentation sheet (A3 landscape)
const SQ_SHEET = {
  'Finish options': 'Opsionet e përfundimit', Fronts: 'Frontet', Worktop: 'Pllaka e punës', Handles: 'Dorezat', Floor: 'Dyshemeja', Splashback: 'Paneli i murit',
  Carcass: 'Trupi', Walls: 'Muret', 'Kitchen design': 'Projekti i kuzhinës', Client: 'Klienti', Project: 'Projekti', Date: 'Data', 'Floor plan': 'Plani',
  Finishes: 'Përfundimet', 'Price summary': 'Përmbledhja e çmimit', Subtotal: 'Nëntotali', Discount: 'Zbritja', VAT: 'TVSH', Total: 'Totali',
  'Prepared by': 'Përgatitur nga', 'Images are visualisations; real colours and grain can differ slightly.': 'Imazhet janë vizualizime; ngjyrat dhe teksturat reale mund të ndryshojnë pak.',
  Print: 'Printo', 'No handles': 'Pa doreza', 'Kitchen project': 'Projekt kuzhine',
};
const money = (v, c = '€') => `${c} ${Number(v || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Finish legend of the current model: [{ label, key, name, swatch }]. */
export function finishLegend(app) {
  const f = currentFinishes(app.model);
  const handle = f.handleless && (!f.handleCode || f.handleCode === 'none') ? null : HANDLES.find((h) => h.code === f.handleCode);
  const rows = [
    ['Fronts', f.front], ['Carcass', f.body], ['Worktop', f.worktop], ['Splashback', f.splash],
    ['Handles', f.handle, handle ? `${handle.name}, ${materialName(f.handle)}` : f.handleless ? `${materialName(f.handle)} (handleless)` : null],
    ['Floor', f.floor], ['Walls', f.walls],
  ];
  return rows.filter(([, key]) => key).map(([label, key, name]) => ({ label, key, name: name || materialName(key), swatch: swatchOf(key) }));
}

/**
 * The A3 page as a complete HTML document. opts: { hero: url, shots: [{ url, name }], plan: svg string, lang,
 * price (bool), legend, title }.
 */
export function presentationHTML(app, { hero, shots = [], plan = '', lang = 'en', price = false, legend = null } = {}) {
  const t = (s) => (lang === 'sq' ? SQ_SHEET[s] || s : s);
  const P = projectOf(app.model), C = company(), title = P.name || t(projectTitle(app.model));
  const tr = (s) => (lang === 'sq' ? REGISTRY.sq[s] || s : s); // scene names from the photographer are translated too
  const L = legend || finishLegend(app);
  let priceHTML = '';
  if (price) {
    try {
      const R = offerLines(app.model, app.rates || {}, lang), cur = app.rates?.currency || C.currency;
      priceHTML = `<div class="box price"><h3>${t('Price summary')}</h3><table>
        <tr><td>${t('Subtotal')}</td><td class="num">${money(R.subtotal, cur)}</td></tr>
        ${R.discountAmt ? `<tr><td>${t('Discount')} ${R.gd} %</td><td class="num">−${money(R.discountAmt, cur)}</td></tr>` : ''}
        ${R.vat ? `<tr><td>${t('VAT')} ${R.vatPct} %</td><td class="num">${money(R.vat, cur)}</td></tr>` : ''}
        <tr class="total"><td>${t('Total')}</td><td class="num">${money(R.total, cur)}</td></tr></table></div>`;
    } catch (e) { console.warn('price summary', e); }
  }
  const sw = (s) => (s.startsWith('#') ? `background:${s}` : `background:url(${s}) center/cover`);
  const css = `@page { size: A3 landscape; margin: 0; } * { box-sizing: border-box; } html, body { margin: 0; }
    body { font: 10.5pt/1.35 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1d2733; background: #fff; }
    .page { width: 420mm; height: 297mm; padding: 12mm 14mm; display: grid; grid-template-rows: auto 1fr auto; gap: 7mm; overflow: hidden; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.5px solid #1d2733; padding-bottom: 4mm; }
    header h1 { margin: 0; font-size: 24pt; font-weight: 600; letter-spacing: .3px; } header .sub { color: #5a6573; font-size: 11pt; margin-top: 1mm; }
    header .co { text-align: right; font-size: 9.5pt; color: #5a6573; } header .co b { color: #1d2733; font-size: 12pt; } header img { max-height: 16mm; max-width: 50mm; display: block; margin-left: auto; margin-bottom: 2mm; }
    main { display: grid; grid-template-columns: 1fr 105mm; gap: 7mm; min-height: 0; }
    .left { display: grid; grid-template-rows: 1fr auto; gap: 5mm; min-height: 0; }
    .hero { width: 100%; height: 100%; object-fit: cover; border-radius: 2mm; display: block; min-height: 0; }
    .row { display: grid; grid-template-columns: repeat(${Math.max(1, shots.length)}, 1fr); gap: 5mm; }
    .row figure { margin: 0; } .row img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 1.5mm; display: block; }
    figcaption { font-size: 8.5pt; color: #5a6573; margin-top: 1mm; }
    .right { display: flex; flex-direction: column; gap: 5mm; min-height: 0; }
    .box { border: 1px solid #d5dbe2; border-radius: 2mm; padding: 3.5mm 4mm; } .box h3 { margin: 0 0 2.5mm; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 1.2px; color: #5a6573; }
    .plan { flex: 1; min-height: 0; display: flex; flex-direction: column; } .plan .svg { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
    .plan svg { width: 100%; height: 100%; max-height: 95mm; }
    .legend { display: grid; gap: 2mm; } .legend div { display: grid; grid-template-columns: 9mm 1fr; gap: 3mm; align-items: center; }
    .legend i { width: 9mm; height: 9mm; border-radius: 1mm; border: 1px solid #b9c1ca; display: block; } .legend small { display: block; color: #5a6573; font-size: 8pt; text-transform: uppercase; letter-spacing: .8px; }
    .meta { display: grid; grid-template-columns: auto 1fr; gap: 1mm 4mm; font-size: 9.5pt; } .meta span { color: #5a6573; }
    table { width: 100%; border-collapse: collapse; } td { padding: 1mm 0; } .num { text-align: right; } tr.total td { font-weight: 700; border-top: 1px solid #1d2733; padding-top: 1.5mm; }
    footer { display: flex; justify-content: space-between; color: #8a94a0; font-size: 8pt; border-top: 1px solid #d5dbe2; padding-top: 2.5mm; }
    @media print { .noprint { display: none; } } @media screen { body { background: #e9edf0; } .page { margin: 10px auto; background: #fff; box-shadow: 0 2px 12px #0002; } }`;
  const client = [P.client.name, P.client.company, P.client.address, P.client.phone, P.client.email].filter(Boolean);
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body><div class="page">
    <header><div><h1>${esc(title)}</h1><div class="sub">${t('Kitchen design')}${P.code ? ` · ${esc(P.code)}` : ''}${P.location ? ` · ${esc(P.location)}` : ''}</div></div>
      <div class="co">${C.logo ? `<img src="${C.logo}">` : ''}<b>${esc(C.name)}</b><br>${[C.address, C.phone, C.email].filter(Boolean).map(esc).join(' · ')}</div></header>
    <main><div class="left">${hero ? `<img class="hero" src="${hero}">` : '<div></div>'}
        ${shots.length ? `<div class="row">${shots.map((s) => `<figure><img src="${s.url}"><figcaption>${esc(tr(s.name || ''))}</figcaption></figure>`).join('')}</div>` : ''}</div>
      <div class="right">
        <div class="box meta"><span>${t('Client')}</span><b>${esc(client[0] || '—')}</b>${client.slice(1).map((c) => `<span></span><span style="color:#1d2733">${esc(c)}</span>`).join('')}
          <span>${t('Project')}</span><span style="color:#1d2733">${esc(P.code || title)}</span><span>${t('Date')}</span><span style="color:#1d2733">${today()}</span></div>
        ${plan ? `<div class="box plan"><h3>${t('Floor plan')}</h3><div class="svg">${plan}</div></div>` : ''}
        <div class="box"><h3>${t('Finishes')}</h3><div class="legend">${L.map((r) => `<div><i style="${sw(r.swatch)}"></i><span><small>${t(r.label)}</small>${esc(r.name)}</span></div>`).join('')}</div></div>
        ${priceHTML}
      </div></main>
    <footer><span>${t('Prepared by')} ${esc(C.name)} · ${today()}</span><span>${t('Images are visualisations; real colours and grain can differ slightly.')}</span></footer>
  </div><p class="noprint" style="text-align:center"><button onclick="print()">${t('Print')}</button></p></body></html>`;
}

/** Floor plan SVG of the model (the plan drawing, title block cropped away), or ''. */
export async function planSVG(app) {
  try {
    const D = await import('../ui/drawings.js');
    const pages = D.buildDrawings(app.model, projectTitle(app.model));
    const p = pages.find((x) => /plan/i.test(x.title)) || pages[0];
    if (!p) return '';
    return cropPlan(String(p.svg).replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg([^>]*?)\sheight="[^"]*"/, '<svg$1'));
  } catch (e) { console.warn('plan for the presentation', e); return ''; }
}

/** Crop a drawing sheet's viewBox to the drawing itself (walls, units, dimensions), leaving out frame and title block. */
function cropPlan(svg) {
  if (typeof document === 'undefined') return svg;
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-20000px;top:0;width:1188px;height:840px;visibility:hidden';
  host.innerHTML = svg;
  document.body.appendChild(host);
  try {
    const el = host.querySelector('svg'), vb = el?.viewBox?.baseVal, R = el?.getBoundingClientRect();
    if (!vb || !vb.width || !R?.width) return svg;
    const k = Math.min(R.width / vb.width, R.height / vb.height), ox = R.left + (R.width - vb.width * k) / 2 - vb.x * k, oy = R.top + (R.height - vb.height * k) / 2 - vb.y * k;
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const e of el.querySelectorAll('.wall, .base, .ext, .dim, .open, .app, .acc, .p, .pf')) {
      if (e.closest('.tb')) continue;
      const r = e.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      b[0] = Math.min(b[0], (r.left - ox) / k); b[1] = Math.min(b[1], (r.top - oy) / k);
      b[2] = Math.max(b[2], (r.right - ox) / k); b[3] = Math.max(b[3], (r.bottom - oy) / k);
    }
    if (!(b[2] > b[0])) return svg;
    const m = 4, box = [b[0] - m, b[1] - m, b[2] - b[0] + 2 * m, b[3] - b[1] + 2 * m].map((v) => v.toFixed(1)).join(' ');
    return svg.replace(/viewBox="[^"]*"/, `viewBox="${box}"`);
  } catch { return svg; } finally { host.remove(); }
}

/** Images for the sheet: rendered images where we have them (RENDERS), WebGL previews otherwise. */
export function sheetImages(app, scenes) {
  return scenes.map((s) => ({ name: s.name, url: RENDERS.get(s.name) || glShot(app, s, 1600, Math.round(1600 / ASPECT), 'image/jpeg') }));
}

/** Open the A3 sheet in a print window (Print / Save as PDF). */
export async function openPresentation(app, { scenes = null, lang = 'en', price = false, render = false } = {}) {
  const M = app.model;
  let list = scenes || M.scenes.filter((s) => !s.ortho).slice(0, 4);
  if (!list.length) list = [{ name: 'View', ...app.viewer.cameraState(), straight: true }];
  if (render) {
    const missing = list.filter((s) => !RENDERS.has(s.name));
    if (missing.length && (await ensureStudio(app))) await renderScenes(app, missing);
  }
  const imgs = sheetImages(app, list);
  const html = presentationHTML(app, { hero: imgs[0]?.url, shots: imgs.slice(1, 4), plan: await planSVG(app), lang, price });
  const w = window.open('', '_blank');
  if (!w) { app.toast('Allow pop-ups to print.'); return html; }
  w.document.write(html);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* the user can print */ } }, 600);
  return html;
}

// ---------------------------------------------------------------- dialogs
function optionsDialog(app) {
  const cur = currentFinishes(app.model), ch = finishChoices(app.model);
  const combos = [{ name: '' }, { style: STYLES[0].id }, { style: STYLES[3].id }];
  const sel = (i, k, list, v) => `<select data-vx="${i}" data-vk="${k}"><option value="">${k === 'style' ? '— as designed —' : '— keep —'}</option>${list.map((x) => `<option value="${esc(x.v)}" ${x.v === v ? 'selected' : ''}>${esc(x.l)}</option>`).join('')}</select>`;
  const lists = { style: STYLES.map((s) => ({ v: s.id, l: s.name })), ...Object.fromEntries(Object.entries(ch).map(([k, l]) => [k, l.map((v) => ({ v, l: materialName(v) }))])) };
  const html = () => `<p class="hint">Pick 2–4 finish combinations. Each one is rendered from the current view with the same light; the design is put back afterwards. Now: ${esc(materialName(cur.front))} · ${esc(materialName(cur.worktop))} · ${esc(materialName(cur.floor))}.</p>
    <table class="tbl"><thead><tr><th></th><th>Style</th>${FINISH_PARTS.map(([, l]) => `<th>${l}</th>`).join('')}<th></th></tr></thead><tbody>
    ${combos.map((c, i) => `<tr><td><b>${String.fromCharCode(65 + i)}</b></td><td>${sel(i, 'style', lists.style, c.style)}</td>${FINISH_PARTS.map(([k]) => `<td>${sel(i, k, lists[k], c[k])}</td>`).join('')}<td>${combos.length > 2 ? `<button class="icon-btn" data-vdel="${i}">✕</button>` : ''}</td></tr>`).join('')}</tbody></table>
    <div class="btn-row">${combos.length < 4 ? '<button class="btn" data-vadd>+ Option</button>' : ''}</div><div id="vx-out"></div>`;
  const body = app.modal('Show me options', html(), { actions: '<button class="btn primary" data-vgo>Render comparison</button>' });
  body.onchange = (e) => { const t = e.target; if (t.dataset.vx !== undefined) combos[+t.dataset.vx][t.dataset.vk] = t.value || undefined; };
  body.onclick = (e) => {
    if (e.target.closest('[data-vadd]')) { combos.push({}); body.innerHTML = html(); }
    const d = e.target.closest('[data-vdel]'); if (d) { combos.splice(+d.dataset.vdel, 1); body.innerHTML = html(); }
  };
  document.querySelector('[data-vgo]').onclick = async () => {
    const out = body.querySelector('#vx-out');
    out.innerHTML = '<p class="hint">Rendering the options…</p>';
    try {
      const res = await renderVariations(app, combos.map((c) => ({ ...c })), { onProgress: (i, n) => { out.innerHTML = `<p class="hint">Rendering option ${String.fromCharCode(65 + i)} of ${n}…</p>`; } });
      const url = await comparisonSheet(app, res, { title: projectTitle(app.model) });
      out.innerHTML = `<img src="${url}" style="width:100%;border:1px solid #ccd;margin-top:8px"/><div class="btn-row"><button class="btn primary" data-vsave>Download comparison (PNG)</button></div>`;
      out.querySelector('[data-vsave]').onclick = () => app.downloadURL(`profin-options-${today()}.png`, url);
    } catch (err) { console.error(err); out.innerHTML = `<p class="hint">${esc(err.message)}</p>`; }
  };
}

function sheetDialog(app) {
  const M = app.model, scenes = M.scenes.filter((s) => !s.ortho);
  const P = projectOf(M);
  const pick = new Set(scenes.slice(0, 4).map((_, i) => i));
  let hero = 0;
  const body = app.modal('Presentation sheet', `<p class="hint">A3 landscape page for the client: a hero image, up to 3 more shots, the floor plan, the finishes and your details. Rendered images are used where you have them; the others are rendered now (or previewed).</p>
    ${scenes.length ? `<div class="list">${scenes.map((s, i) => `<label class="check" style="display:flex;gap:8px;align-items:center;padding:3px 0"><input type="checkbox" data-ps="${i}" ${pick.has(i) ? 'checked' : ''}/> <input type="radio" name="ps-hero" data-ph="${i}" ${i === hero ? 'checked' : ''} title="Hero image"/> ${esc(s.name)} ${RENDERS.has(s.name) ? '<span class="t2">· rendered</span>' : ''}</label>`).join('')}</div>` : '<p class="hint">No scenes yet — the current view is used. Find best views first for a full sheet.</p>'}
    <div class="fields"><label class="f"><span>Language</span><select data-pl><option value="en" ${P.offer.lang !== 'sq' ? 'selected' : ''}>English</option><option value="sq" ${P.offer.lang === 'sq' ? 'selected' : ''}>Shqip</option></select></label>
    <label class="check"><input type="checkbox" data-pp/> Price summary from the offer</label></div>`, { narrow: true, actions: '<button class="btn" data-pgo="preview">Open with previews</button><button class="btn primary" data-pgo="render">Render & open</button>' });
  body.onchange = (e) => {
    const t = e.target;
    if (t.dataset.ps !== undefined) { if (t.checked) pick.add(+t.dataset.ps); else pick.delete(+t.dataset.ps); }
    if (t.dataset.ph !== undefined) hero = +t.dataset.ph;
  };
  document.querySelectorAll('[data-pgo]').forEach((b) => {
    b.onclick = async () => {
      const chosen = [...pick].sort((a, b2) => (a === hero ? -1 : b2 === hero ? 1 : a - b2)).slice(0, 4).map((i) => scenes[i]);
      const lang = body.querySelector('[data-pl]').value, price = body.querySelector('[data-pp]').checked;
      app.closeModal();
      await openPresentation(app, { scenes: chosen.length ? chosen : null, lang, price, render: b.dataset.pgo === 'render' });
    };
  });
}

register.command('finish-options', optionsDialog, { menu: 'tools', label: 'Show me options…', group: 'Presentation', desc: 'Render 2–4 finish combinations from the same view and compare them side by side' });
register.command('presentation-sheet', sheetDialog, { menu: 'tools', label: 'Presentation sheet…', group: 'Presentation', desc: 'A3 client page: renders, floor plan, finishes, your details (print / PDF)' });

register.sq({
  'Show me options…': 'Më trego opsione…', 'Show me options': 'Më trego opsione', 'Presentation sheet…': 'Fleta e prezantimit…', 'Presentation sheet': 'Fleta e prezantimit',
  'Render comparison': 'Bëj render krahasimin', '+ Option': '+ Opsion', 'Style': 'Stili', 'Download comparison (PNG)': 'Shkarko krahasimin (PNG)',
  '— as designed —': '— si në projekt —', '— keep —': '— mbaje —', 'Rendering the options…': 'Po bëhet render i opsioneve…',
  'Render 2–4 finish combinations from the same view and compare them side by side': 'Bëj render 2–4 kombinime përfundimesh nga e njëjta pamje dhe krahasoji krah për krah',
  'A3 client page: renders, floor plan, finishes, your details (print / PDF)': 'Faqe A3 për klientin: render, plani, përfundimet, të dhënat tuaja (printim / PDF)',
  'Open with previews': 'Hape me parapamje', 'Render & open': 'Bëj render & hape', 'Language': 'Gjuha', 'Price summary from the offer': 'Përmbledhja e çmimit nga oferta',
  'Hero image': 'Imazhi kryesor', '· rendered': '· me render', 'Splashback': 'Paneli i murit', 'Handles': 'Dorezat', 'Worktop': 'Pllaka e punës', 'Floor': 'Dyshemeja',
  'Pick 2–4 finish combinations. Each one is rendered from the current view with the same light; the design is put back afterwards.': 'Zgjidh 2–4 kombinime përfundimesh. Secili bëhet render nga pamja aktuale me të njëjtin ndriçim; projekti kthehet pastaj si ishte.',
  'A3 landscape page for the client: a hero image, up to 3 more shots, the floor plan, the finishes and your details. Rendered images are used where you have them; the others are rendered now (or previewed).': 'Faqe A3 horizontale për klientin: një imazh kryesor, deri në 3 pamje të tjera, plani, përfundimet dhe të dhënat tuaja. Përdoren imazhet me render ku i ke; të tjerat bëhen render tani (ose parapamje).',
  'No scenes yet — the current view is used. Find best views first for a full sheet.': 'Ende pa skena — përdoret pamja aktuale. Gjej pamjet më të mira për një fletë të plotë.',
});
