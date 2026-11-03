// First-run tour: five coach marks over the real interface (library, tools, inspector, search, render).
// Shown once after the first kitchen is created; View ▸ Show me around… replays it.

const KEY = 'profin-tour-done';
const STEPS = [
  { at: '#tools', title: 'Tools', text: 'Select, move, rotate and paint; draw boards, walls and measure. Hover a button for its shortcut.' },
  { at: '#left .tabs', title: 'Library', text: 'Add units, appliances and furniture, pick materials, see everything in the model, save camera views. Drag an item straight into the scene.' },
  { at: '#right', title: 'Inspector', text: 'Click anything and its sizes, fronts, materials and hardware appear here. Press ] to keep it open.', fallback: '#left .tabs .rail-cmd' },
  { at: '#palette-btn', title: 'Search everything', text: 'Ctrl K finds tools, units, materials and commands. Right-click in the scene for the actions that apply.' },
  { at: '#topbar .btn-render', title: 'Render', text: 'A photoreal picture with real lighting. Walk through with V, and use the cube at the bottom right to look from any side.' },
];

export function tourDone() { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
export function startTour(app) {
  document.querySelector('.tour')?.remove();
  let i = 0;
  const root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = '<div class="tour-spot"></div><div class="tour-card"><b></b><p></p><div class="tour-foot"><span class="tour-n"></span><button class="btn sm" data-skip>Skip</button><button class="btn sm primary" data-next>Next</button></div></div>';
  document.body.appendChild(root);
  const spot = root.querySelector('.tour-spot'), card = root.querySelector('.tour-card');
  const end = () => { root.remove(); try { localStorage.setItem(KEY, '1'); } catch { /* storage unavailable */ } window.removeEventListener('resize', show); };
  const show = () => {
    const s = STEPS[i];
    let el = document.querySelector(s.at);
    if (el && !el.offsetWidth && s.fallback) el = document.querySelector(s.fallback);
    if (!el || !el.offsetWidth) { i++; return i < STEPS.length ? show() : end(); }
    const r = el.getBoundingClientRect(), pad = 8;
    spot.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
    card.querySelector('b').textContent = s.title;
    card.querySelector('p').textContent = s.text;
    card.querySelector('.tour-n').textContent = `${i + 1} / ${STEPS.length}`;
    card.querySelector('[data-next]').textContent = i === STEPS.length - 1 ? 'Done' : 'Next';
    const cw = 300, ch = card.offsetHeight || 140;
    let left = r.left + r.width / 2 - cw / 2, top = r.bottom + 14;
    if (top + ch > innerHeight - 12) top = r.top - ch - 14;
    if (r.width > innerWidth * 0.5 && r.height > innerHeight * 0.5) { left = r.right - cw - 24; top = r.top + 60; } // big panels: inside, near the top
    if (r.left > innerWidth * 0.7) left = r.left - cw - 14, top = Math.max(12, r.top);
    card.style.left = `${Math.max(12, Math.min(innerWidth - cw - 12, left))}px`;
    card.style.top = `${Math.max(12, Math.min(innerHeight - ch - 12, top))}px`;
  };
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-skip]')) return end();
    if (e.target.closest('[data-next]')) { i++; return i < STEPS.length ? show() : end(); }
  });
  document.addEventListener('keydown', function onKey(e) { if (!root.isConnected) return document.removeEventListener('keydown', onKey); if (e.key === 'Escape') { e.stopImmediatePropagation(); end(); } }, true);
  window.addEventListener('resize', show);
  show();
}
