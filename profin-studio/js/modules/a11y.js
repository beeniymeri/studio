// Accessibility and localisation (roadmap item 27).
//   • Landmarks and names on the shell: the toolbars, the library and inspector regions, tabs with aria-selected, the
//     3D view as an image with a label, the status bar and toasts announced politely; icon-only buttons get the
//     title as their accessible name (translated with the rest of the page).
//   • Dialogs: role="dialog", aria-modal, labelled by their title; focus moves into the dialog, Tab stays inside it,
//     Esc closes it and focus goes back to where it was. Clickable cards and rows inside dialogs (things that are not
//     buttons) get role="button", a place in the tab order and Enter / Space.
//   • View ▸ Right-to-left layout (css/rtl.css); the language menu (six languages); Tools ▸ Languages ▸ Export strings
//     for translators: every source string with the translations so far, as CSV, and the coverage per language.
import { register, REGISTRY } from '../core/registry.js';
import { LANGS, getLang, setLang, getDir, setDir, dictOf, SOURCE_STRINGS } from '../ui/i18n.js';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
const set = (el, attrs) => { if (el) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); };

/** Names and roles on the shell (run again when panels re-render). */
export function labelShell(root = document) {
  set(document.querySelector('#tools'), { role: 'toolbar', 'aria-label': 'Tools' });
  set(document.querySelector('.hud-actions'), { role: 'toolbar', 'aria-label': 'Menu' });
  set(document.querySelector('#viewctl'), { role: 'toolbar', 'aria-label': '3D view' });
  set(document.querySelector('#left'), { 'aria-label': 'Library' });
  set(document.querySelector('#right'), { 'aria-label': 'Inspector' });
  set(document.querySelector('#statusbar'), { role: 'status', 'aria-live': 'polite' });
  set(document.querySelector('#toasts'), { role: 'status', 'aria-live': 'polite' });
  const cv = document.querySelector('#viewport canvas');
  set(cv, { role: 'img', 'aria-label': '3D view' });
  const tabs = document.querySelector('#left nav.tabs');
  if (tabs) { tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Library'); for (const b of tabs.querySelectorAll('[data-tab]')) set(b, { role: 'tab', 'aria-selected': b.classList.contains('on') ? 'true' : 'false' }); }
  for (const m of document.querySelectorAll('.menu > button')) set(m, { 'aria-haspopup': 'menu' });
  for (const f of document.querySelectorAll('#viewcube .cube-face')) { const side = ['front', 'back', 'left', 'right', 'top', 'bottom'].find((c) => f.classList.contains(c)); if (side && !f.getAttribute('aria-label')) f.setAttribute('aria-label', `View from the ${side}`); }
  // icon-only buttons: their title is their name
  for (const b of root.querySelectorAll('button[title], [role="button"][title]')) if (!b.getAttribute('aria-label') && !b.textContent.trim()) b.setAttribute('aria-label', b.getAttribute('title'));
}

// ---------------------------------------------------------------- dialogs
let opener = null;
const modal = () => document.querySelector('#modal');
function onModalShown() {
  const M = modal(), card = M.querySelector('.modal-card');
  set(card, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title', tabindex: '-1' });
  opener = document.activeElement && !M.contains(document.activeElement) ? document.activeElement : opener;
  setTimeout(() => {
    if (M.classList.contains('hidden') || M.contains(document.activeElement) && document.activeElement !== document.body) return;
    const body = M.querySelector('#modal-body'), first = [...body.querySelectorAll(FOCUSABLE)].find(visible) || [...M.querySelectorAll(FOCUSABLE)].find(visible);
    (first || card).focus({ preventScroll: true });
  }, 30);
}
function onModalHidden() { const o = opener; opener = null; if (o?.isConnected && typeof o.focus === 'function') o.focus({ preventScroll: true }); }
/** Make clickable non-buttons inside a container reachable and usable by keyboard. */
export function keyboardClickables(root) {
  for (const el of root.querySelectorAll('*')) {
    if (el.matches(FOCUSABLE) || el.closest('button, a, label, svg') || el.hasAttribute('data-kb')) continue;
    const data = [...el.attributes].some((a) => a.name.startsWith('data-') && !/^data-(f|k|sec|pane|tab|key)$/.test(a.name));
    if (!data) continue;
    if (getComputedStyle(el).cursor !== 'pointer') continue;
    el.setAttribute('data-kb', '');
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    el.tabIndex = 0;
  }
}

// ---------------------------------------------------------------- language and direction
function langMenu(app) {
  const body = app.modal('Language', `<div class="lang-list" role="listbox" aria-label="Language">${Object.entries(LANGS).map(([k, v]) => `<button role="option" aria-selected="${k === getLang()}" class="btn ${k === getLang() ? 'primary' : ''}" data-lang="${k}" lang="${k}">${v}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" data-rtl ${getDir() === 'rtl' ? 'checked' : ''}/> Right-to-left layout</label>
    <p class="hint">Shqip covers the whole studio; Deutsch, Italiano, Türkçe and Español cover the menus, tools, library and the inspector's main settings, the rest stays in English for now.</p>`, { narrow: true });
  body.onclick = (e) => { const b = e.target.closest('[data-lang]'); if (b && b.dataset.lang !== getLang()) setLang(b.dataset.lang); };
  body.onchange = (e) => { if ('rtl' in e.target.dataset) setDir(e.target.checked ? 'rtl' : 'ltr'); };
}
/** Every source string, its translations and the coverage per language (the translators' list). */
export function stringTable() {
  const keys = [...new Set([...SOURCE_STRINGS(), ...Object.keys(REGISTRY.sq)])].sort((a, b) => a.localeCompare(b));
  const langs = Object.keys(LANGS).filter((l) => l !== 'en'), dicts = Object.fromEntries(langs.map((l) => [l, dictOf(l)]));
  const core = SOURCE_STRINGS(), pct = (l, list) => Math.round((1000 * list.filter((k) => dicts[l][k]).length) / list.length) / 10;
  // coverage of the core interface (menus, panels, inspector) — the module strings are mostly catalogue names
  const coverage = Object.fromEntries(langs.map((l) => [l, pct(l, core)])), coverageAll = Object.fromEntries(langs.map((l) => [l, pct(l, keys)]));
  return { keys, core: core.length, langs, dicts, coverage, coverageAll };
}
const csvCell = (s) => (/[",\n;]/.test(s) ? `"${String(s).replace(/"/g, '""')}"` : String(s));

register.command('lang-menu', langMenu, { menu: 'view', label: 'Language…' });
register.command('toggle-rtl', (app) => { setDir(getDir() === 'rtl' ? 'ltr' : 'rtl'); app.toast(getDir() === 'rtl' ? 'Right-to-left layout.' : 'Left-to-right layout.'); }, { menu: 'view', label: 'Right-to-left layout' });
register.command('export-strings', (app) => {
  const T = stringTable();
  const csv = '﻿' + [['en', ...T.langs], ...T.keys.map((k) => [k, ...T.langs.map((l) => T.dicts[l][k] || '')])].map((r) => r.map(csvCell).join(',')).join('\r\n');
  app.download('profin-strings.csv', new Blob([csv], { type: 'text/csv' }));
  app.toast(`${T.keys.length} strings (${T.core} in the core interface) · core coverage ${T.langs.map((l) => `${l} ${T.coverage[l]} %`).join(' · ')}`);
}, { menu: 'tools', label: 'Export strings for translators', group: 'Tools', desc: 'Every interface text with the translations so far (CSV), and the coverage per language' });
register.sq({ 'Language…': 'Gjuha…', 'Right-to-left layout': 'Paraqitje nga e djathta në të majtë', 'Export strings for translators': 'Eksporto tekstet për përkthyesit', Language: 'Gjuha' });

(REGISTRY.onStart ||= []).push((app) => {
  labelShell();
  // the language button opens the language list (six languages now) instead of switching between two
  const lb = document.querySelector('#lang-btn');
  if (lb) { const nb = lb.cloneNode(true); lb.replaceWith(nb); nb.setAttribute('aria-label', 'Language'); nb.addEventListener('click', () => app.cmd('lang-menu')); }
  const M = modal();
  if (M) {
    new MutationObserver(() => { if (M.classList.contains('hidden')) onModalHidden(); else onModalShown(); }).observe(M, { attributes: true, attributeFilter: ['class'] });
    const body = M.querySelector('#modal-body');
    let t = 0;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { keyboardClickables(body); labelShell(M); }, 30); }).observe(body, { childList: true, subtree: true });
    M.addEventListener('keydown', (e) => {
      if (M.classList.contains('hidden')) return;
      if (e.key === 'Tab') { // focus stays in the dialog
        const list = [...M.querySelectorAll(FOCUSABLE)].filter(visible);
        if (!list.length) return;
        const i = list.indexOf(document.activeElement);
        if (e.shiftKey && (i <= 0)) { e.preventDefault(); list[list.length - 1].focus(); }
        else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus(); }
      } else if ((e.key === 'Enter' || e.key === ' ') && e.target.hasAttribute?.('data-kb')) { e.preventDefault(); e.target.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); app.closeModal(); }
    });
  }
  // tabs keep aria-selected; re-label panels as they change
  let lt = 0;
  new MutationObserver(() => { clearTimeout(lt); lt = setTimeout(() => labelShell(), 80); }).observe(document.querySelector('#app') || document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  const css = document.createElement('style');
  css.textContent = `.lang-list { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px; }
    :focus-visible { outline: 2px solid var(--accent, #2563eb); outline-offset: 2px; } [data-kb]:focus-visible { outline-offset: 0; }`;
  document.head.appendChild(css);
});
