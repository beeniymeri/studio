// Lighting recipes and render tips (render panel, top).
//   • Ready-made setups: one click sets sky, sun height, haze, clouds, lamps and exposure together, and aims the sun:
//     through the room's biggest window when the camera is inside a room with windows (the light patch lands in view),
//     otherwise from behind the camera's left shoulder, so the fronts you look at are lit and shadows fall sideways.
//   • Tips for this shot: checks the current settings and the room and says what will spoil the image (lamps off at
//     night, no windows for daylight, Draft quality, exposure pushed too far…), plus the recipe's own advice.
//
// Units: model space (mm, X width, Y depth, Z up). Sun azimuth in plan degrees (0° = +X, 90° = +Y), towards the sun.

import { register, REGISTRY } from '../core/registry.js';
import { getLang } from '../ui/i18n.js';
import { wallFrame } from '../core/room.js';

const DEG = Math.PI / 180;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const t = (s) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s);
const norm = (a) => ((a % 360) + 360) % 360;

/** The setups. `aim`: 'sun' aims the sun (window or camera), 'key' aims the studio key light from the camera side. */
export const RECIPES = {
  daylight: {
    icon: '☀', label: 'Bright daylight', aim: 'sun',
    desc: 'Clean catalogue look: sun 35° high, raking through the window, lamps off.',
    set: { lighting: 'day', sunMode: 'manual', sunEl: 35, turbidity: 2.5, clouds: 0.1, interior: 0, led: true, pendants: false, ceiling: false, exposure: 1 },
  },
  overcast: {
    icon: '☁', label: 'Soft overcast', aim: 'sun',
    desc: 'No hard shadows. The truest front colours, ideal for showing finishes.',
    set: { lighting: 'overcast', sunMode: 'manual', sunEl: 40, turbidity: 3, clouds: 1, interior: 0.3, led: true, pendants: true, ceiling: false, exposure: 1.1 },
  },
  golden: {
    icon: '🌅', label: 'Golden hour', aim: 'sun',
    desc: 'Warm low sun with long light patches. Pendants on for a glow.',
    set: { lighting: 'sunset', sunMode: 'manual', sunEl: 8, turbidity: 4, clouds: 0.15, interior: 0.6, led: true, pendants: true, ceiling: false, exposure: 1 },
  },
  evening: {
    icon: '🌙', label: 'Cosy evening', aim: null,
    desc: 'Blue dusk outside, every lamp on: downlights, LEDs and pendants.',
    set: { lighting: 'night', interior: 1, led: true, pendants: true, ceiling: true, ceilingType: 'spots', beam: 'medium', exposure: 1 },
  },
  studio: {
    icon: '📸', label: 'Studio product', aim: 'key',
    desc: 'Neutral soft boxes for a single unit or a catalogue picture.',
    set: { lighting: 'studio', interior: 0, led: false, pendants: false, ceiling: false, exposure: 0.9 },
  },
  photo: {
    icon: '📷', label: 'Photo', aim: 'sun', lens: true,
    desc: 'Looks like a real photograph: 24 mm for rooms (35 mm and depth of field for close details), soft daylight, light glare, vignette, film grain and a hint of lens fringing.',
    set: { lighting: 'day', sunMode: 'manual', sunEl: 30, turbidity: 2.8, clouds: 0.25, interior: 0.25, led: true, pendants: false, ceiling: false, exposure: 1 },
    look: { autoExposure: true, glare: 0.2, vignette: 0.3, grain: 0.15, chroma: 0.3 },
  },
  night: {
    icon: '✨', label: 'Night drama', aim: null,
    desc: 'Dark outside, narrow spots and LED lines make the kitchen glow.',
    set: { lighting: 'dark', interior: 1.2, led: true, pendants: true, ceiling: true, ceilingType: 'spots', beam: 'narrow', exposure: 0.9 },
  },
};

const DAYLIGHT = new Set(['day', 'overcast', 'sunset', 'hdrClear', 'hdrCloudy']);
const DARK = new Set(['night', 'dark', 'hdrDusk']);

// ---------------------------------------------------------------- room analysis (plain data)
/** Camera position and look target in model space. */
function cameraPlan(app) {
  const V = app.viewer, S = app.studio, cam = S.active && S.cam ? S.cam : V.camera;
  const p = V.root.worldToLocal(cam.position.clone()), q = V.root.worldToLocal(V.controls.target.clone());
  return { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z] };
}

/** Windows with their centre and outward wall normal (plan), biggest first. */
export function roomWindows(room) {
  const walls = room.walls || [];
  if (!walls.length) return [];
  const cx = walls.reduce((s, w) => s + w.a[0] + w.b[0], 0) / (2 * walls.length);
  const cy = walls.reduce((s, w) => s + w.a[1] + w.b[1], 0) / (2 * walls.length);
  const out = [];
  for (const o of room.openings || []) {
    if (!/window/i.test(o.type)) continue;
    const w = walls.find((x) => x.id === o.wall);
    if (!w) continue;
    const f = wallFrame(w), s = o.at + o.w / 2, c = [w.a[0] + f.u[0] * s, w.a[1] + f.u[1] * s];
    const side = (c[0] - cx) * f.n[0] + (c[1] - cy) * f.n[1] >= 0 ? 1 : -1; // the normal pointing away from the room
    out.push({ c, n: [f.n[0] * side, f.n[1] * side], area: o.w * o.h });
  }
  return out.sort((a, b) => b.area - a.area);
}

const inside = (b, p) => b && p[0] > b.min[0] && p[0] < b.max[0] && p[1] > b.min[1] && p[1] < b.max[1];

/**
 * Sun azimuth for a recipe. Inside a room with windows: through the biggest window, up to 35° off its normal, turned
 * so the light patch (light travels away from the sun) heads to where the camera looks. Otherwise: from behind the
 * camera, 40° to its left. Returns { az, how }.
 */
export function aimSun(app) {
  const { p, q } = cameraPlan(app), V = app.viewer;
  const wins = roomWindows(app.model.room);
  if (wins.length && inside(V.roomBounds, p)) {
    const w = wins[0], base = Math.atan2(w.n[1], w.n[0]) / DEG;
    const to = [q[0] - w.c[0], q[1] - w.c[1]], len = Math.hypot(to[0], to[1]) || 1;
    let best = base, score = -2;
    for (const off of [-35, -20, 0, 20, 35]) {
      const a = (base + off) * DEG, s = -(Math.cos(a) * to[0] + Math.sin(a) * to[1]) / len; // light direction · towards target
      if (s > score) { score = s; best = base + off; }
    }
    return { az: Math.round(norm(best)), how: 'window' };
  }
  const view = Math.atan2(q[1] - p[1], q[0] - p[0]) / DEG;
  return { az: Math.round(norm(view + 180 - 40)), how: 'camera' };
}

/** Applies a recipe to the render studio. */
export function applyRecipe(app, key) {
  const R = RECIPES[key], S = app.studio;
  if (!R) return;
  const patch = { ...R.set, recipe: key };
  let how = null;
  if (R.aim === 'sun') ({ az: patch.sunAz, how } = aimSun(app));
  else if (R.aim === 'key') { const { p, q } = cameraPlan(app); patch.sunAz = Math.round(norm(Math.atan2(q[1] - p[1], q[0] - p[0]) / DEG + 180 - 40)); }
  S.set(patch);
  if (R.look) { S.setLook({ ...R.look }); S.pr?.setDisplay?.({ key: 0.18 }); } // exposure key 0.18: a photographer's mid-grey
  if (R.lens) {
    // a room shot on a 24 mm lens; a close detail (camera within 1.8 m of what it looks at) on 35 mm with depth of field
    const { p, q } = cameraPlan(app), dist = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), detail = dist < 1800;
    S.set({ fov: (2 * Math.atan(12 / (detail ? 35 : 24))) / DEG });
    S.set(detail ? { dof: 8, focus: dist } : { dof: 0 });
  }
  app.ui?.renderInspector();
  app.toast?.(how === 'window' ? `${t(R.label)}: ${t('sun aimed through the window.')}` : how === 'camera' ? `${t(R.label)}: ${t('sun aimed from behind the camera.')}` : `${t(R.label)}: ${t('set.')}`);
}

// ---------------------------------------------------------------- tips
/** Tips for the current settings: [{ warn, text }], problems first. */
export function renderTips(app) {
  const S = app.studio, st = S.settings, engine = S.engine || st.engine, V = app.viewer;
  const tips = [];
  const lampsOn = st.led || st.pendants || st.ceiling;
  const { p } = cameraPlan(app), inRoom = inside(V.roomBounds, p), wins = roomWindows(app.model.room);
  if (DARK.has(st.lighting) && (!lampsOn || (st.interior ?? 1) < 0.3)) tips.push({ warn: true, text: 'Evening light needs lamps: turn on the ceiling lights, LEDs or pendants and keep Interior lights near 1.' });
  if (DAYLIGHT.has(st.lighting) && inRoom && app.model.room.ceiling !== false && !wins.length) tips.push({ warn: true, text: 'This room has no windows, so daylight can’t get in. Add a window, or use Studio or Cosy evening.' });
  if (st.lighting === 'day' && st.sunMode !== 'time' && st.sunEl > 60) tips.push({ warn: true, text: 'A high sun gives short, hard shadows. 25–45° looks more natural.' });
  if (st.quality === 'draft') tips.push({ warn: true, text: 'Draft is for framing only. Use High or Final for the image you save.' });
  if (engine !== 'classic' && (st.exposure < 0.7 || st.exposure > 1.5)) tips.push({ warn: true, text: 'Brightness is metered automatically. Keep Exposure between 0.8 and 1.3; change the light instead.' });
  if (!st.denoise) tips.push({ warn: true, text: 'The denoiser is off, so the image keeps its grain.' });
  if (st.output === 'viewport' && (st.scale ?? 1) < 1) tips.push({ warn: true, text: 'Resolution is below the screen. For a sharp image, pick 1920×1080 or larger.' });
  if (st.straight === false) tips.push({ warn: true, text: 'Straight verticals are off, so walls and tall units lean. Turn them on in Camera.' });

  const R = RECIPES[st.recipe];
  if (R && R.set.lighting === st.lighting) tips.push({ text: R.desc });
  if (DAYLIGHT.has(st.lighting) && wins.length && inRoom) tips.push({ text: 'Let one light lead: the sun through the window. Use Aim sun again after moving the camera.' });
  if (st.lighting === 'sunset') tips.push({ text: 'Golden hour is dim inside: pendants and LEDs at 0.5–0.8 add warmth without flattening the sun.' });
  if (DARK.has(st.lighting)) tips.push({ text: 'At night, LED strips under the wall units and pendants over the island sell the design.' });
  if (st.lighting === 'studio') tips.push({ text: 'Turn the key light with Sun direction: 30–45° to one side of the camera shows the fronts’ depth.' });
  tips.push({ text: 'Camera at eye height (1.3–1.5 m), a 24–35 mm lens and straight verticals look like a real photo.' });
  tips.push({ text: engine === 'vray' ? 'For the saved image use High or Final: the AI denoiser cleans the last pass.' : 'For the saved image use High or Final quality and 1920×1080 or larger.' });
  return tips;
}

// ---------------------------------------------------------------- render panel section (top)
(REGISTRY.renderPanelTop ||= []).push((ui, S) => {
  const st = S.settings, app = ui.app;
  const buttons = Object.entries(RECIPES).map(([k, R]) => `<button class="btn ${st.recipe === k && R.set.lighting === st.lighting ? 'on' : ''}" data-recipe="${k}" title="${esc(R.desc)}">${R.icon} ${esc(R.label)}</button>`).join('');
  const tips = renderTips(app);
  const warn = tips.filter((x) => x.warn).length;
  const list = tips.map((x) => `<li class="${x.warn ? 'warn' : ''}">${x.warn ? '⚠ ' : ''}${esc(x.text)}</li>`).join('');
  const sunAimable = !['studio', 'night', 'dark'].includes(st.lighting) && !String(st.lighting).startsWith('hdr') && st.sunMode !== 'time';
  return ui.sec('r-recipes', 'Ready-made lighting', `<div class="lm-hint">One click sets sky, sun, lamps and exposure for a balanced image.</div>
    <div class="seg recipes">${buttons}</div>
    ${sunAimable ? '<div class="btn-row"><button class="btn" data-recipe-act="aim">🎯 Aim sun</button></div>' : ''}
    <div class="tips-title">${warn ? `${t('Tips for this shot')} · <b>${warn} ${t(warn === 1 ? 'thing to fix' : 'things to fix')}</b>` : `${t('Tips for this shot')} · ✓ ${t('settings look good')}`}</div>
    <ul class="render-tips">${list}</ul>`);
});

(REGISTRY.onStart ||= []).push((app) => {
  if (typeof document === 'undefined') return;
  const css = document.createElement('style');
  css.textContent = `
    .seg.recipes { grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); }
    .seg.recipes .btn { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tips-title { font-size: 11.5px; font-weight: 600; padding: 2px 0 4px; }
    .tips-title b { color: var(--warn, #d08a1e); }
    .render-tips { margin: 0 0 10px; padding-left: 16px; font-size: 11.5px; line-height: 1.45; opacity: .85; }
    .render-tips li { margin: 2px 0; }
    .render-tips li.warn { color: var(--warn, #d08a1e); opacity: 1; list-style: none; margin-left: -14px; }`;
  document.head.appendChild(css);
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-recipe], [data-recipe-act]');
    if (!b || !app.studio?.active) return;
    if (b.dataset.recipe) return applyRecipe(app, b.dataset.recipe);
    const { az, how } = aimSun(app);
    app.studio.set({ sunAz: az });
    app.ui?.renderInspector();
    app.toast?.(how === 'window' ? t('Sun aimed through the window.') : t('Sun aimed from behind the camera.'));
  });
});

register.sq({
  'Ready-made lighting': 'Ndriçim i gatshëm', 'One click sets sky, sun, lamps and exposure for a balanced image.': 'Një klik vendos qiellin, diellin, llambat dhe ekspozimin për një imazh të balancuar.',
  'Bright daylight': 'Dritë e ndritshme dite', 'Photo': 'Foto',
  'Looks like a real photograph: 24 mm for rooms (35 mm and depth of field for close details), soft daylight, light glare, vignette, film grain and a hint of lens fringing.': 'Duket si fotografi e vërtetë: 24 mm për dhomat (35 mm dhe thellësi fushe për detajet nga afër), dritë e butë dite, pak shkëlqim, vinjetë, kokrriza filmi dhe pak ngjyrim i skajeve të objektivit.',
  'Film grain': 'Kokrrizat e filmit', 'Lens fringing': 'Ngjyrimi i skajeve', 'Soft overcast': 'Vranët e butë', 'Cosy evening': 'Mbrëmje e ngrohtë', 'Studio product': 'Produkt në studio', 'Night drama': 'Natë dramatike',
  'Clean catalogue look: sun 35° high, raking through the window, lamps off.': 'Pamje e pastër katalogu: dielli 35° lart, hyn pjerrtas nga dritarja, llambat fikur.',
  'No hard shadows. The truest front colours, ideal for showing finishes.': 'Pa hije të forta. Ngjyrat më të sakta të fronteve, ideale për të treguar përfundimet.',
  'Warm low sun with long light patches. Pendants on for a glow.': 'Diell i ulët e i ngrohtë me njolla të gjata drite. Llambat e varura ndezur për shkëlqim.',
  'Blue dusk outside, every lamp on: downlights, LEDs and pendants.': 'Muzg blu jashtë, të gjitha llambat ndezur: spotet, LED-et dhe llambat e varura.',
  'Neutral soft boxes for a single unit or a catalogue picture.': 'Kuti drite neutrale për një element të vetëm ose një foto katalogu.',
  'Dark outside, narrow spots and LED lines make the kitchen glow.': 'Errësirë jashtë, spote të ngushta dhe vija LED e bëjnë kuzhinën të shkëlqejë.',
  '🎯 Aim sun': '🎯 Drejto diellin', 'Tips for this shot': 'Këshilla për këtë pamje', 'thing to fix': 'gjë për të rregulluar', 'things to fix': 'gjëra për të rregulluar', 'settings look good': 'cilësimet duken mirë',
  'sun aimed through the window.': 'dielli u drejtua nga dritarja.', 'sun aimed from behind the camera.': 'dielli u drejtua nga pas kamerës.', 'set.': 'u vendos.',
  'Sun aimed through the window.': 'Dielli u drejtua nga dritarja.', 'Sun aimed from behind the camera.': 'Dielli u drejtua nga pas kamerës.',
  'Evening light needs lamps: turn on the ceiling lights, LEDs or pendants and keep Interior lights near 1.': 'Ndriçimi i mbrëmjes ka nevojë për llamba: ndiz dritat e tavanit, LED-et ose llambat e varura dhe mbaje Dritat e brendshme afër 1.',
  'This room has no windows, so daylight can’t get in. Add a window, or use Studio or Cosy evening.': 'Kjo dhomë nuk ka dritare, ndaj drita e ditës nuk hyn dot. Shto një dritare, ose përdor Studio ose Mbrëmje e ngrohtë.',
  'A high sun gives short, hard shadows. 25–45° looks more natural.': 'Dielli i lartë jep hije të shkurtra e të forta. 25–45° duket më natyrale.',
  'Draft is for framing only. Use High or Final for the image you save.': 'Skica shërben vetëm për kuadrimin. Përdor Lartë ose Final për imazhin që ruan.',
  'Brightness is metered automatically. Keep Exposure between 0.8 and 1.3; change the light instead.': 'Ndriçimi matet automatikisht. Mbaje Ekspozimin mes 0.8 dhe 1.3; ndrysho dritën në vend të tij.',
  'The denoiser is off, so the image keeps its grain.': 'Heqësi i zhurmës është fikur, ndaj imazhi mban kokrrizat.',
  'Resolution is below the screen. For a sharp image, pick 1920×1080 or larger.': 'Rezolucioni është nën atë të ekranit. Për imazh të qartë, zgjidh 1920×1080 ose më shumë.',
  'Straight verticals are off, so walls and tall units lean. Turn them on in Camera.': 'Vertikalet e drejta janë fikur, ndaj muret dhe elementet e larta anojnë. Ndizi te Kamera.',
  'Let one light lead: the sun through the window. Use Aim sun again after moving the camera.': 'Lëre një dritë të udhëheqë: diellin nga dritarja. Përdor sërish Drejto diellin pasi lëviz kamerën.',
  'Golden hour is dim inside: pendants and LEDs at 0.5–0.8 add warmth without flattening the sun.': 'Ora e artë është e zbehtë brenda: llambat e varura dhe LED-et në 0.5–0.8 shtojnë ngrohtësi pa e zbehur diellin.',
  'At night, LED strips under the wall units and pendants over the island sell the design.': 'Natën, shiritat LED nën elementet e murit dhe llambat mbi ishull e shesin dizajnin.',
  'Turn the key light with Sun direction: 30–45° to one side of the camera shows the fronts’ depth.': 'Rrotullo dritën kryesore me Drejtimin e diellit: 30–45° në njërën anë të kamerës tregon thellësinë e fronteve.',
  'Camera at eye height (1.3–1.5 m), a 24–35 mm lens and straight verticals look like a real photo.': 'Kamera në lartësinë e syve (1.3–1.5 m), objektiv 24–35 mm dhe vertikale të drejta duken si foto e vërtetë.',
  'For the saved image use High or Final: the AI denoiser cleans the last pass.': 'Për imazhin që ruan përdor Lartë ose Final: heqësi AI i zhurmës pastron kalimin e fundit.',
  'For the saved image use High or Final quality and 1920×1080 or larger.': 'Për imazhin që ruan përdor cilësi Lartë ose Final dhe 1920×1080 ose më shumë.',
});
