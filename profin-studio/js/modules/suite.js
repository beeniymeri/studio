// Suite-wide helpers:
//   • Activity bar — one thin progress line for long tasks: app.busy(label, work) → Promise.
//     `work` is a promise or a function (sync or async). The bar starts at 12 %, creeps towards
//     56 % while working, jumps to 100 % when done and hides 1.15 s later; red on error (the
//     error is re-thrown). Nested / parallel tasks share the bar. Other modules may import `busy`.
//     Hooked here: render shader compile, GLB export.
//   • Icon themes for the toolbar: line (default), bold, filled, colour, duotone; labels on/off.

import { register, REGISTRY } from '../core/registry.js';

const HAS_DOM = typeof document !== 'undefined';
const LS = () => (typeof window !== 'undefined' ? window.localStorage : null);
const store = {
  get(k, d) { try { const v = LS()?.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { LS()?.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------- activity bar
const A = { tasks: [], pct: 0, creep: null, hide: null, el: null, failed: false };
/** Snapshot for tests / other modules: { active, pct, label, failed }. */
export const activity = () => ({ active: A.tasks.length > 0, pct: A.pct, label: A.tasks.at(-1)?.label || '', failed: A.failed });

function el() {
  if (!HAS_DOM) return null;
  if (A.el?.isConnected) return A.el;
  A.el = document.createElement('div');
  A.el.id = 'activity';
  A.el.innerHTML = '<div class="act-fill"></div><span class="act-label"></span>';
  document.body.appendChild(A.el);
  return A.el;
}
function paint() {
  const e = el();
  if (!e) return;
  e.classList.toggle('on', A.tasks.length > 0 || A.pct >= 100);
  e.classList.toggle('err', A.failed);
  e.querySelector('.act-fill').style.width = `${A.pct}%`;
  const t = A.tasks.at(-1);
  e.querySelector('.act-label').textContent = t ? `${t.label}${A.tasks.length > 1 ? ` (+${A.tasks.length - 1})` : ''}` : A.failed ? 'Failed' : '';
}
/** Start a task by hand; returns { progress(pct, label?), end(ok = true) }. */
export function begin(label = 'Working…') {
  const t = { label: String(label) };
  if (!A.tasks.length) { A.pct = 12; A.failed = false; }
  clearTimeout(A.hide);
  A.tasks.push(t);
  clearInterval(A.creep);
  if (HAS_DOM) A.creep = setInterval(() => { if (A.pct < 56) { A.pct = Math.min(56, A.pct + (56 - A.pct) * 0.12 + 0.4); paint(); } }, 220);
  paint();
  let open = true;
  return {
    progress(pct, lab) { if (!open) return; if (lab) t.label = String(lab); A.pct = Math.max(A.pct, Math.min(99, Number(pct) || 0)); paint(); },
    end(ok = true) {
      if (!open) return;
      open = false;
      A.tasks = A.tasks.filter((x) => x !== t);
      if (!ok) A.failed = true;
      if (A.tasks.length) return paint();
      clearInterval(A.creep);
      A.pct = 100;
      paint();
      const reset = () => { A.pct = 0; A.failed = false; paint(); };
      if (HAS_DOM) A.hide = setTimeout(reset, A.failed ? 2600 : 1150); else reset();
    },
  };
}
const frame = () => new Promise((r) => (HAS_DOM && typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => setTimeout(r, 0)) : r()));
/** Run `work` with the activity bar showing `label`. Sync work runs after the bar has painted. */
export function busy(label, work) {
  const h = begin(label);
  const run = async () => { await frame(); return typeof work === 'function' ? work(h) : work; };
  return run().then((v) => { h.end(true); return v; }, (e) => { h.end(false); throw e; });
}
busy.begin = begin;

(REGISTRY.onStart ||= []).push((app) => {
  app.busy = busy;
  app.busy.begin = begin;
  // render: show the bar while the path tracer compiles its shaders
  let rh = null;
  app.studio?.on?.((type, d) => {
    if (type === 'start' && !rh) rh = begin('Compiling render shaders…');
    if (rh && ((type === 'progress' && !d?.compiling) || type === 'stop' || type === 'done')) { rh.end(true); rh = null; }
  });
  // GLB export
  const V = app.viewer;
  if (V?.exportGLB) { const orig = V.exportGLB.bind(V); V.exportGLB = (...a) => busy('Exporting 3D model…', () => orig(...a)); }
  applyIcons(loadIcons());
});

// ---------------------------------------------------------------- icon themes
export const ICON_THEMES = {
  line: { label: 'Line', desc: 'Thin outlines (default)' },
  bold: { label: 'Bold line', desc: 'Heavier outlines, easier to see on small screens' },
  filled: { label: 'Filled', desc: 'Outlines with a soft fill' },
  colour: { label: 'Colour', desc: 'Each tool in its own colour' },
  duotone: { label: 'Duotone', desc: 'Accent outline on a tinted fill' },
};
const TOOL_COLOURS = {
  select: '#2f6fdf', move: '#0c9163', rotate: '#7b4ddb', paint: '#d9480f', board: '#a0522d', push: '#c2185b', wall: '#5d6d7e', tape: '#b7791f',
  undo: '#546e7a', redo: '#546e7a', 'toggle-open': '#00897b', worktop: '#6d4c41', 'zoom-ext': '#455a64', drawings: '#1565c0', reports: '#2e7d32', render: '#3b6cff',
};
const ICON_KEY = 'profin-icons';
export const loadIcons = () => ({ theme: 'line', labels: true, ...store.get(ICON_KEY, {}) });
export function applyIcons(o) {
  if (!HAS_DOM) return;
  const r = document.documentElement;
  r.dataset.icons = ICON_THEMES[o.theme] ? o.theme : 'line';
  r.classList.toggle('icons-nolabels', o.labels === false);
}
function iconDialog(app) {
  const o = loadIcons();
  const sample = [...document.querySelectorAll('#tools .tool svg, header .tool svg')].slice(0, 8).map((s) => s.closest('[data-tool],[data-cmd]')).filter(Boolean);
  const preview = (k) => `<div class="ic-prev" data-icons-prev="${k}">${sample.map((b) => `<span class="tool" ${b.dataset.tool ? `data-tool="${esc(b.dataset.tool)}"` : `data-cmd="${esc(b.dataset.cmd)}"`}>${b.querySelector('svg').outerHTML}</span>`).join('')}</div>`;
  const html = () => `<div class="ic-grid">${Object.entries(ICON_THEMES).map(([k, t]) => `<button class="card ic-card ${o.theme === k ? 'on' : ''}" data-ic="${k}"><b>${esc(t.label)}</b><span class="hint">${esc(t.desc)}</span>${preview(k)}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" data-ic-labels ${o.labels !== false ? 'checked' : ''}/> Show labels under the main tools</label>`;
  const body = app.modal('Icon theme', html(), { narrow: true });
  body.onclick = (e) => { const b = e.target.closest('[data-ic]'); if (!b) return; o.theme = b.dataset.ic; store.set(ICON_KEY, o); applyIcons(o); body.innerHTML = html(); };
  body.onchange = (e) => { if (e.target.dataset.icLabels === undefined) return; o.labels = e.target.checked; store.set(ICON_KEY, o); applyIcons(o); };
}
register.command('icon-theme', iconDialog, { menu: 'tools', label: 'Icon theme…', group: 'Tools', desc: 'Line, bold, filled, colour or duotone toolbar icons' });

if (HAS_DOM) {
  const pre = (k, sel) => `[data-icons="${k}"] ${sel}, [data-icons-prev="${k}"] ${sel}`;
  const colour = Object.entries(TOOL_COLOURS).map(([k, c]) => `${pre('colour', `[data-tool="${k}"] svg`)}, ${pre('colour', `[data-cmd="${k}"] svg`)} { color: ${c} !important; }`).join('\n');
  const st = document.createElement('style');
  st.textContent = `#activity { position: fixed; left: 0; right: 0; top: 0; height: 3px; z-index: 9999; pointer-events: none; opacity: 0; transition: opacity .25s; }
    #activity.on { opacity: 1; } #activity .act-fill { height: 100%; width: 0; background: var(--accent); transition: width .35s ease; box-shadow: 0 0 6px var(--accent); }
    #activity.err .act-fill { background: var(--danger); box-shadow: 0 0 6px var(--danger); }
    #activity .act-label { position: absolute; right: 10px; top: 5px; font-size: 11px; padding: 2px 8px; border-radius: 9px; background: var(--panel); color: var(--muted); border: 1px solid var(--line); }
    #activity .act-label:empty { display: none; }
    ${pre('bold', 'svg')} { stroke-width: 2.4 !important; }
    ${pre('filled', 'svg path')}, ${pre('filled', 'svg rect')} { fill: currentColor; fill-opacity: .2; }
    ${pre('duotone', 'svg')} { color: var(--accent) !important; } ${pre('duotone', 'svg path')}, ${pre('duotone', 'svg rect')} { fill: var(--accent-soft); }
    ${colour}
    ${pre('colour', 'svg')} { stroke-width: 2; }
    .icons-nolabels .tool.labeled { height: 34px; } .icons-nolabels .tool.labeled > span { display: none; }
    .ic-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; margin-bottom: 10px; }
    .ic-card { text-align: left; padding: 10px; display: flex; flex-direction: column; gap: 2px; } .ic-card.on { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
    .ic-prev { display: flex; flex-wrap: wrap; gap: 2px; margin-top: 6px; } .ic-prev .tool { pointer-events: none; height: 30px; min-width: 30px; }
    .ic-prev svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; color: var(--text); }`;
  document.head.appendChild(st);
}

register.sq({
  'Icon theme': 'Tema e ikonave', 'Icon theme…': 'Tema e ikonave…', Line: 'Vijë', 'Thin outlines (default)': 'Kontur i hollë (parazgjedhur)', 'Bold line': 'Vijë e trashë',
  'Heavier outlines, easier to see on small screens': 'Kontur më i trashë, më i dukshëm në ekrane të vogla', Filled: 'E mbushur', 'Outlines with a soft fill': 'Kontur me mbushje të butë',
  Colour: 'Me ngjyra', 'Each tool in its own colour': 'Çdo mjet me ngjyrën e vet', Duotone: 'Dy tone', 'Accent outline on a tinted fill': 'Kontur i theksuar mbi mbushje të lehtë',
  'Show labels under the main tools': 'Shfaq emrat nën mjetet kryesore', 'Line, bold, filled, colour or duotone toolbar icons': 'Ikona me vijë, të trasha, të mbushura, me ngjyra ose dy tone',
  'Compiling render shaders…': 'Po përgatiten shaderët e renderit…', 'Exporting 3D model…': 'Po eksportohet modeli 3D…', 'Working…': 'Duke punuar…', Failed: 'Dështoi',
});
