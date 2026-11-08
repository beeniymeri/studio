// Start screen, kitchen wizard and new-room dialogs.

import { LAYOUTS, generateKitchen } from '../core/wizard.js';
import { FEATURES, OPPOSITE, feature, hobSide, proposalLayouts, planThumb } from '../core/awkward.js';
import { STANDARDS } from '../core/standards.js';
import { STYLES } from '../core/materials.js';
import { BRAND } from '../config.js';
import { layoutIcon, swatchCSS } from './thumbs.js';
import { REGISTRY } from '../core/registry.js';

const tx = (s) => s; // dialog text is English here; js/ui/i18n.js translates the DOM (Albanian strings in register.sq)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ic = (id) => `<span class="ic-svg"><svg viewBox="0 0 24 24"><use href="#${id}"/></svg></span>`;

export function showStart(app) {
  const card = (go, icon, title, text, primary = false) => `<button class="card ${primary ? 'primary' : ''}" data-go="${go}">${ic(icon)}<b>${title}</b><span>${text}</span></button>`;
  const body = app.modal('', `<div class="start">
    <div class="start-hero"><span class="logo">${esc(BRAND.name[0])}</span><div><h2>Welcome to ${esc(BRAND.product)}</h2><p>Plan kitchens and furniture in 3D, then render them photo-realistically.</p></div></div>
    <div class="cards">
      ${app.hasSaved ? card('continue', 'i-back', 'Continue', 'Back to your last project in this browser.', true) : ''}
      ${card('wizard', 'i-chef', 'New kitchen', 'Answer a few questions and get a complete kitchen in seconds.', !app.hasSaved)}
      ${card('room', 'i-room', 'Empty room', 'Start from a rectangular room and add units yourself.')}
      ${card('blank', 'i-chair', 'Furniture', 'Blank workspace for wardrobes, TV units, desks and custom pieces.')}
      ${card('open', 'i-folder', 'Open project', 'Load a saved .json project file.')}
      ${(REGISTRY.startCards || []).filter((c) => c.show?.() !== false).map((c) => card(c.go, c.icon, c.title, c.text)).join('')}
    </div>
    <div class="start-foot"><span><kbd>Ctrl K</kbd> search tools, units and materials</span><span><kbd>?</kbd> keyboard shortcuts</span><span>Your work autosaves in this browser.</span><button class="btn" data-go="continue">Close</button></div></div>`, { narrow: true });
  body.onclick = (e) => {
    const go = e.target.closest('[data-go]')?.dataset.go;
    if (!go) return;
    app.closeModal();
    if (go === 'wizard') showWizard(app);
    if (go === 'room') showNewRoom(app);
    if (go === 'blank') app.cmd('new');
    if (go === 'open') app.cmd('open');
    (REGISTRY.startCards || []).find((c) => c.go === go)?.run?.(app); // e.g. Cloud projects (js/cloud/ui.js)
  };
}

export function showWizard(app) {
  const o = { layout: 'Lisland', width: 4200, depth: 3800, height: 2600, talls: true, wallUnits: true, wallH: 720, style: 'sage', realProps: REGISTRY.commands['props-real'] && navigator.onLine !== false ? 1 : 0, ...app.lastWizard };
  const field = (k, label, extra = '') => `<label class="f"><span>${label}</span><input type="number" data-o="${k}" value="${o[k]}" ${extra}/></label>`;
  const step = (n, title, hint) => `<div class="wiz-section"><span class="num">${n}</span>${title}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
  const body = app.modal('Kitchen wizard', `
    ${step(1, 'Layout', 'Everything can be changed afterwards')}
    <div class="layouts">${Object.entries(LAYOUTS).map(([k, l]) => `<button class="layout-card ${o.layout === k ? 'on' : ''}" data-layout="${k}">${layoutIcon(k)}<div>${esc(l.label)}</div></button>`).join('')}</div>
    ${step(2, 'Room', 'Sizes in mm')}
    <div class="wiz-fields">${field('width', 'Back wall length (mm)', 'step="100" min="1800"')}${field('depth', 'Side wall length (mm)', 'step="100" min="1800"')}${field('height', 'Ceiling height (mm)', 'step="50"')}
      <label class="f"><span>Wall units</span><select data-o="wallH"><option value="0">None</option><option value="720" ${o.wallUnits && o.wallH === 720 ? 'selected' : ''}>720 mm high</option><option value="900" ${o.wallUnits && o.wallH === 900 ? 'selected' : ''}>900 mm high</option></select></label>
      <label class="f"><span>Standard</span><select data-std-w>${Object.entries(STANDARDS).map(([k, s]) => `<option value="${k}" ${(o.standard || app.model.room.standard || 'GEN') === k ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>
      <label class="f"><span>Tall units</span><select data-o="talls"><option value="1" ${o.talls ? 'selected' : ''}>Fridge + oven tower</option><option value="0" ${o.talls ? '' : 'selected'}>None</option></select></label>
      ${REGISTRY.commands['props-real'] ? `<label class="f"><span>Plants &amp; bowls</span><select data-o="realProps"><option value="1" ${o.realProps ? 'selected' : ''}>Real 3D models (internet)</option><option value="0" ${o.realProps ? '' : 'selected'}>Simple shapes</option></select></label>` : ''}
      ${REGISTRY.commands.staging ? `<label class="f"><span>Add styling</span><select data-o="staging">${[[0, 'None'], [2, 'Lived-in'], [1, 'Minimal'], [3, 'Showroom']].map(([v, l]) => `<option value="${v}" ${(o.staging || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}</div>
    ${step(3, 'Room feature', 'A chimney breast, column, bay window or sloped ceiling on one wall')}
    <div class="wiz-fields wiz-feature">
      <label class="f"><span>Room feature</span><select data-f="kind"><option value="">None</option>${Object.entries(FEATURES).map(([k, l]) => `<option value="${k}" ${o.feature?.kind === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="f"><span>On the wall</span><select data-f="side">${[['back', 'Back'], ['right', 'Right'], ['left', 'Left'], ['front', 'Front']].map(([k, l]) => `<option value="${k}" ${(o.feature?.side || 'back') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f"><span>From the corner (mm)</span><input type="number" data-f="at" value="${o.feature?.at ?? 1200}" step="50" min="0"/></label>
      <label class="f"><span>Width (mm)</span><input type="number" data-f="w" value="${o.feature?.w ?? 1200}" step="50" min="200"/></label>
      <label class="f"><span>Depth (mm)</span><input type="number" data-f="d" value="${o.feature?.d ?? 400}" step="50" min="100"/></label>
      <label class="f"><span>Lowest headroom (mm)</span><input type="number" data-f="low" value="${o.feature?.headroom?.[0] ?? 1400}" step="50" min="800"/></label></div>
    <div class="wiz-proposals" hidden></div>
    ${step(4, 'Style', 'Fronts · worktop · carcass · floor')}
    <div class="wiz-styles">${STYLES.map((s) => `<button class="style-card ${o.style === s.id ? 'on' : ''}" data-style="${s.id}"><div class="sw">${[s.front, s.worktop, s.body, s.floor].map((k) => `<span style="background:${swatchCSS(k)}"></span>`).join('')}</div><b>${esc(s.name)}</b></button>`).join('')}</div>
    <div class="wiz-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" data-generate>Create kitchen</button></div>`, { narrow: true });
  body.onclick = (e) => {
    const l = e.target.closest('[data-layout]'), s = e.target.closest('[data-style]');
    if (l) { o.layout = l.dataset.layout; body.querySelectorAll('[data-layout]').forEach((b) => b.classList.toggle('on', b === l)); }
    if (s) { o.style = s.dataset.style; body.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('on', b === s)); }
    const pick = e.target.closest('[data-proposal]');
    if (pick) { o.layout = pick.dataset.proposal; app.lastWizard = o; app.closeModal(); app.generate(o); return; }
    if (e.target.closest('[data-generate]')) {
      body.querySelectorAll('[data-o]').forEach((i) => { o[i.dataset.o] = Number(i.value); });
      o.wallUnits = o.wallH > 0;
      o.wallH = o.wallH || 720;
      o.talls = !!o.talls;
      o.width = Math.max(1800, o.width); o.depth = Math.max(1800, o.depth);
      o.standard = body.querySelector('[data-std-w]')?.value || 'GEN'; // heights, plinth, wall-unit band (js/core/standards.js)
      const f = Object.fromEntries([...body.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value]));
      o.feature = f.kind ? { kind: f.kind, side: f.side, at: Number(f.at), w: Number(f.w), d: Number(f.d), headroom: [Number(f.low), o.height] } : null;
      app.lastWizard = o;
      // a room feature: three proposals to choose from first (js/core/awkward.js)
      const box = body.querySelector('.wiz-proposals');
      if (o.feature && box) {
        const F = feature(o), cards = proposalLayouts(o, LAYOUTS).map((k, i) => {
          let res = null;
          try { res = generateKitchen({ ...o, layout: k, realProps: 0 }); } catch (err) { console.warn('Proposal failed:', err); }
          const hs = hobSide(F, LAYOUTS[k].sides);
          const note = F.kind === 'bay' ? 'sink in the bay' : F.kind === 'sloped' ? 'no wall units under the slope' : hs === OPPOSITE[F.side] ? 'hob opposite the breast' : 'hob on another wall';
          return res ? `<button class="layout-card proposal" data-proposal="${k}">${planThumb(res, 150)}<div><b>${esc(LAYOUTS[k].label)}</b>${i === 0 ? ` · <span class="ok">${esc(tx('Recommended'))}</span>` : ''}</div><div class="hint">${esc(tx(note))}</div></button>` : '';
        });
        box.innerHTML = `<p class="hint">${esc(tx('Pick one of three proposals'))}</p><div class="layouts">${cards.join('')}</div>`;
        box.hidden = false;
        box.scrollIntoView({ block: 'nearest' });
        return;
      }
      app.closeModal();
      app.generate(o);
    }
  };
}

export function showNewRoom(app) {
  const body = app.modal('New room', `<div class="wiz-fields" style="margin-top:14px">
      <label class="f"><span>Width (mm)</span><input type="number" data-r="w" value="4000" step="100"/></label>
      <label class="f"><span>Depth (mm)</span><input type="number" data-r="d" value="3500" step="100"/></label>
      <label class="f"><span>Height (mm)</span><input type="number" data-r="h" value="2600" step="50"/></label>
      <label class="f"><span>Wall thickness</span><input type="number" data-r="t" value="100" step="10"/></label></div>
    <p class="hint">Use the <b>Walls</b> tool to draw any other shape: click points on the floor, type a length in Measurements, double-click to finish.</p>
    <div class="wiz-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" data-create>Create room</button></div>`, { narrow: true });
  body.onclick = (e) => {
    if (!e.target.closest('[data-create]')) return;
    const v = Object.fromEntries([...body.querySelectorAll('[data-r]')].map((i) => [i.dataset.r, Number(i.value)]));
    app.closeModal();
    app.newRoom(v.w, v.d, v.h, v.t);
  };
}

/**
 * Import a photo as a material. Opens the swatch dialog (js/modules/swatch.js: crop, real size, kind, finish,
 * seamless tiling, relief maps, picture in the project asset store); the plain import below is the fallback when
 * that module is unavailable.
 */
export function showImportTexture(app, file, extra = {}) {
  import('../modules/swatch.js').then((m) => m.openSwatch(app, file, { extra })).catch((e) => { console.warn('Swatch dialog unavailable, plain import used.', e); showPlainImport(app, file, extra); });
}

/** Plain photo import: downscaled to ≤1024 px, average colour computed, saved in the project. */
export function showPlainImport(app, file, extra = {}) {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1024 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, c.width, c.height);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < px.length; i += 4 * 37) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; }
      const hex = '#' + [r, gg, b].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('');
      const image = c.toDataURL('image/jpeg', 0.85);
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      const body = app.modal('Import texture', `<div style="display:grid;grid-template-columns:200px 1fr;gap:16px;margin-top:14px;align-items:start">
          <img src="${image}" style="width:200px;height:200px;object-fit:cover;border-radius:8px;border:1px solid var(--line)"/>
          <div class="wiz-fields">
            <label class="f"><span>Name</span><input data-t="name" value="${esc(base)}"/></label>
            <label class="f"><span>Use as</span><select data-t="group"><option>Fronts</option><option>Carcass</option><option>Worktops</option><option>Walls</option><option>Floors</option></select></label>
            <label class="f"><span>The photo shows (mm across)</span><input type="number" data-t="mm" value="600" step="50"/></label>
            <label class="f"><span>Surface</span><select data-t="roughness"><option value="0.75">Matt</option><option value="0.45" selected>Satin</option><option value="0.12">Gloss</option></select></label>
            <label class="f"><span>Board thickness (mm)</span><input type="number" data-t="t" value="18"/></label>
          </div></div>
        <p class="hint">Tip: photograph a flat sample square-on in even daylight. "mm across" sets the real-world scale of the texture.</p>
        <div class="wiz-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" data-save>Add material</button></div>`, { narrow: true });
      body.onclick = (e) => {
        if (!e.target.closest('[data-save]')) return;
        const v = Object.fromEntries([...body.querySelectorAll('[data-t]')].map((i) => [i.dataset.t, i.value]));
        app.closeModal();
        app.addMaterial({ code: `U-${Date.now().toString(36)}`, name: v.name || base, group: v.group, mm: Number(v.mm) || 600, roughness: Number(v.roughness), t: Number(v.t) || 18, color: hex, image, ...extra });
      };
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}
