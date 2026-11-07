// PROFIN Render — LightMix and "Camera & look" sections of the Render inspector, plus render-element export.
// The panel (js/ui/panels.js) calls lightMixSection / lookSection to build HTML and forwards input/click events to
// onRenderInput / onRenderClick. Everything here is display-only: changes re-run the display pass (no re-render).

import { GROUP_NAMES, GROUP_ICONS, MIX_MOODS, LOOKS, TONEMAP_LABELS, sliderToIntensity, intensityToSlider, defaultMixEntry } from './look.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (s) => document.querySelector(s);
const fmtI = (v) => `${v < 0.095 ? v.toFixed(2) : v.toFixed(1)}×`;
const fmtK = (k) => (Math.abs(k - 6500) < 50 ? 'neutral' : `${Math.round(k)} K`);

function injectStyle() {
  if (document.getElementById('profin-render-ui-css')) return;
  const st = document.createElement('style');
  st.id = 'profin-render-ui-css';
  st.textContent = `
  .lm-list { display: grid; gap: 6px; padding-bottom: 8px; }
  .lm-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 2px 8px; padding: 6px 8px; border-radius: 8px; background: rgba(127,127,127,.08); }
  .lm-row.off { opacity: .55; }
  .lm-head { display: flex; align-items: center; gap: 6px; font-weight: 600; cursor: pointer; min-width: 0; }
  .lm-head span.n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lm-ic { width: 18px; text-align: center; opacity: .8; }
  .lm-val { font-variant-numeric: tabular-nums; font-size: 12px; }
  .lm-row input[type=range] { width: 100%; grid-column: 1 / -1; margin: 0; }
  .lm-tint { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 26px 58px; gap: 6px; align-items: center; font-size: 11px; opacity: .85; }
  .lm-tint input[type=range] { height: 6px; border-radius: 3px; -webkit-appearance: none; appearance: none;
    background: linear-gradient(90deg, #ff9a3c, #ffd2a1 35%, #ffffff 50%, #cfdcff 75%, #9db8ff); }
  .lm-tint input[type=color] { width: 26px; height: 20px; padding: 0; border: 1px solid rgba(127,127,127,.4); border-radius: 4px; background: none; }
  .lm-hint { font-size: 11px; opacity: .7; padding: 0 0 8px; }
  .look-row { display: flex; gap: 10px; flex-wrap: wrap; padding: 2px 0 8px; }`;
  document.head.appendChild(st);
}

// ---------------------------------------------------------------- LightMix
/** LightMix section (PROFIN Render only): one row per light group present in the render. */
export function lightMixSection(ui, studio) {
  if (studio.engine !== 'profin' || !studio.pr) return '';
  injectStyle();
  if (!ui._lmSeen) { ui._lmSeen = true; ui.open.add('r-mix'); watchGroups(ui); }
  const groups = studio.lightGroups();
  ui._lmGroups = groups.join();
  const rows = groups.map((g) => {
    const m = { ...defaultMixEntry(), ...studio.mix[g] };
    return `<div class="lm-row ${m.on ? '' : 'off'}" data-lmrow="${g}">
      <label class="lm-head"><input type="checkbox" data-lm="on" data-g="${g}" ${m.on ? 'checked' : ''}/><span class="lm-ic">${GROUP_ICONS[g]}</span><span class="n">${esc(GROUP_NAMES[g])}</span></label>
      <b class="lm-val" id="lmv-${g}">${fmtI(m.intensity)}</b>
      <input type="range" data-lm="int" data-g="${g}" data-live="1" min="0" max="1000" step="1" value="${Math.round(intensityToSlider(m.intensity) * 1000)}" title="Intensity 0–5×"/>
      <div class="lm-tint"><input type="range" data-lm="k" data-g="${g}" data-live="1" min="2000" max="12000" step="100" value="${m.kelvin}" title="Colour temperature"/>
        <input type="color" data-lm="col" data-g="${g}" data-live="1" value="${esc(m.color)}" title="Light colour"/><span id="lmk-${g}">${fmtK(m.kelvin)}</span></div>
    </div>`;
  }).join('');
  const moods = Object.entries(MIX_MOODS).map(([k, v]) => `<button class="btn" data-mood="${k}">${esc(v.label)}</button>`).join('');
  return ui.sec('r-mix', 'LightMix', `<div class="lm-hint">Instant — changes need no re-render.</div><div class="seg">${moods}</div><div class="lm-list">${rows}</div>`);
}

// ---------------------------------------------------------------- camera & look
/** "Camera & look" section: depth of field, exposure, white balance, tone mapping, glare, vignette, presets. */
export function lookSection(ui, studio) {
  injectStyle();
  const st = studio.settings, L = studio.look || {}, profin = studio.engine === 'profin'; // no look state on the classic engine
  const range = (key, label, min, max, step, val, fmt = (v) => v) => `<label class="f span"><span>${label}: <b id="lk-${key}">${fmt(val)}</b></span><input type="range" data-look="${key}" data-live="1" min="${min}" max="${max}" step="${step}" value="${val}"/></label>`;
  const presets = Object.entries(LOOKS).map(([k, v]) => `<button class="btn ${L.preset === k ? 'on' : ''}" data-lookp="${k}">${esc(v.label)}</button>`).join('');
  const camera = `<div class="fields"><label class="f span"><span>Depth of field (aperture mm): <b id="lk-dof">${st.dof}</b></span><input type="range" data-look="dof" min="0" max="40" step="1" value="${st.dof}"/></label></div>
    <div class="btn-row"><button class="btn" data-act="render-focus">🎯 Click to focus</button><button class="btn" data-act="add-scene">Save view as scene</button></div>`;
  if (!profin) return ui.sec('r-look', 'Camera & look', camera);
  const look = `<div class="seg">${presets}</div><div class="fields">
    ${range('ev', 'Exposure (EV)', -3, 3, 0.1, L.ev, (v) => (v > 0 ? '+' : '') + Number(v).toFixed(1))}
    <div class="look-row span"><label class="check"><input type="checkbox" data-look="autoExposure" ${L.autoExposure ? 'checked' : ''}/> Auto exposure</label>
      <label class="check"><input type="checkbox" data-look="autoWB" ${L.autoWB ? 'checked' : ''}/> Auto white balance</label></div>
    ${L.autoWB ? '' : range('kelvin', 'White balance', 2500, 10000, 100, L.kelvin, (v) => `${v} K`)}
    <label class="f span"><span>Tone mapping</span><select data-look="tonemap">${Object.entries(TONEMAP_LABELS).map(([k, l]) => `<option value="${k}" ${L.tonemap === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    ${range('contrast', 'Contrast', 0.7, 1.4, 0.01, L.contrast, (v) => Number(v).toFixed(2))}
    ${range('saturation', 'Saturation', 0, 1.6, 0.01, L.saturation, (v) => Number(v).toFixed(2))}
    ${range('highlights', 'Highlight compression', 0, 1, 0.05, L.highlights, (v) => Number(v).toFixed(2))}
    ${range('glare', 'Glare', 0, 1, 0.05, L.glare, (v) => Number(v).toFixed(2))}
    ${range('vignette', 'Vignette', 0, 1, 0.05, L.vignette, (v) => Number(v).toFixed(2))}
    ${range('grain', 'Film grain', 0, 1, 0.05, L.grain || 0, (v) => Number(v).toFixed(2))}
    ${range('chroma', 'Lens fringing', 0, 1, 0.05, L.chroma || 0, (v) => Number(v).toFixed(2))}
  </div><div class="btn-row"><button class="btn" data-lookp="natural">Reset look</button></div>`;
  return ui.sec('r-look', 'Camera & look', camera + look);
}

/** Button for the render panel's action row. */
export function elementsButton(studio) {
  return studio.engine === 'profin' && studio.pr ? '<button class="btn" data-act="render-elements" title="Beauty, each light group, albedo, normal, depth, noisy vs denoised (PNG)">Export render elements</button>' : '';
}

// ---------------------------------------------------------------- events
const FMT = {
  dof: (v) => String(v), ev: (v) => (v > 0 ? '+' : '') + v.toFixed(1), kelvin: (v) => `${v} K`,
  contrast: (v) => v.toFixed(2), saturation: (v) => v.toFixed(2), highlights: (v) => v.toFixed(2), glare: (v) => v.toFixed(2), vignette: (v) => v.toFixed(2), grain: (v) => v.toFixed(2), chroma: (v) => v.toFixed(2),
};

/** Input/change events from the render panel. Returns true when handled. */
export function onRenderInput(ui, t, live) {
  const studio = ui.app.studio;
  if (t.dataset.lm) {
    const g = Number(t.dataset.g), f = t.dataset.lm;
    const mix = studio.mix.map((m) => ({ ...m }));
    const m = (mix[g] = { ...defaultMixEntry(), ...mix[g] });
    if (f === 'on') { m.on = t.checked; t.closest('.lm-row')?.classList.toggle('off', !m.on); }
    if (f === 'int') { m.intensity = sliderToIntensity(Number(t.value) / 1000); const b = $(`#lmv-${g}`); if (b) b.textContent = fmtI(m.intensity); }
    if (f === 'k') { m.kelvin = Number(t.value); const b = $(`#lmk-${g}`); if (b) b.textContent = fmtK(m.kelvin); }
    if (f === 'col') m.color = t.value;
    if (live && t.type !== 'range' && t.type !== 'color') return true;
    studio.setLightMix(mix, { interactive: live });
    return true;
  }
  if (t.dataset.look) {
    const k = t.dataset.look;
    const v = t.type === 'checkbox' ? t.checked : t.tagName === 'SELECT' ? t.value : Number(t.value);
    if (FMT[k]) { const b = $(`#lk-${k}`); if (b) b.textContent = FMT[k](v); }
    if (k === 'dof') { studio.set({ dof: v }); studio.persistRender(); return true; } // camera: this one re-renders
    if (live && t.type !== 'range') return true;
    studio.setLook({ [k]: v, preset: null }, { interactive: live });
    if (k === 'autoWB' && !live) ui.renderInspector();
    return true;
  }
  return false;
}

/** Clicks in the render panel. Returns true when handled. */
export function onRenderClick(ui, b) {
  const studio = ui.app.studio;
  if (b.dataset.mood) {
    studio.setLightMix(MIX_MOODS[b.dataset.mood].apply(studio.mix.map((m) => ({ ...defaultMixEntry(), ...m }))));
    ui.renderInspector();
    return true;
  }
  if (b.dataset.lookp) { studio.applyLookPreset(b.dataset.lookp); ui.renderInspector(); return true; }
  if (b.dataset.act === 'render-elements') { exportElements(ui.app); return true; }
  return false;
}

/** Re-render the panel when the light groups of the render change (lighting preset, lights toggled). */
export function watchGroups(ui) {
  const studio = ui.app.studio;
  if (studio._lmWatch) return;
  studio._lmWatch = true;
  studio.on((type) => {
    if ((type === 'progress' || type === 'done') && studio.active && studio.engine === 'profin' && ui._lmGroups !== undefined && studio.lightGroups().join() !== ui._lmGroups) {
      // don't rebuild under a slider the user is dragging
      if (!document.activeElement?.closest?.('#inspector')) ui.renderInspector();
    }
  });
}

/** Download the render elements as PNGs (one file each). */
export async function exportElements(app) {
  const studio = app.studio;
  if (!studio.pr) return;
  app.toast?.('Preparing render elements…');
  const el = await studio.renderElements();
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const files = [['beauty', el.beauty], ['noisy', el.noisy], ['albedo', el.albedo], ['normal', el.normal], ['depth', el.depth],
    ...el.groups.map((x) => [`light-${GROUP_NAMES[x.group].toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, x.image])];
  for (const [name, url] of files) {
    app.downloadURL(`profin-${stamp}-${name}.png`, url);
    await new Promise((r) => setTimeout(r, 250));
  }
  app.toast?.(`${files.length} render elements saved.`);
}
