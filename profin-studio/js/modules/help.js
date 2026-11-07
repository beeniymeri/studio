// Documentation and learning (roadmap item 29): help inside the studio.
//   • The command palette (Ctrl K) also finds help: "How do I …" recipes (js/data/recipes.js) and the manual's
//     sections (js/data/help-index.js, generated from README.md by tools/build-help.mjs).
//   • Tools ▸ Help ▸ Help… (or F1) opens the help reader; F1 while pointing at a tool plays its one-minute video
//     (media/videos, recorded from the real app by tools/make-videos.mjs; the tooltip says when a tool has one).
// The dealer certification is js/modules/academy.js.
import { register, REGISTRY } from '../core/registry.js';
import { HELP } from '../data/help-index.js';
import { RECIPES } from '../data/recipes.js';
import { VIDEOS } from '../data/videos.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const words = (q) => q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !['how', 'do', 'the', 'a', 'an', 'to', 'of', 'in', 'my', 'is', 'it'].includes(w));
/** Score text for the words of a query: whole-word hits count more, the title most. */
function score(title, body, ws) {
  const t = title.toLowerCase(), b = body.toLowerCase();
  let s = 0;
  for (const w of ws) { if (t.includes(w)) s += 4; if (new RegExp(`\\b${w.replace(/[^\p{L}\p{N}]/gu, '')}`, 'iu').test(b)) s += 1; }
  return ws.length && ws.every((w) => t.includes(w) || b.includes(w)) ? s + 3 : s;
}
/** Help results for a query: recipes first, then manual sections; [{ kind, item, score, snippet }]. */
export function searchHelp(q, limit = 8) {
  const ws = words(q);
  if (!ws.length) return [];
  const r = RECIPES.map((x) => ({ kind: 'recipe', item: x, score: score(x.q, x.steps.join(' '), ws) + 1 }));
  const h = HELP.map((x) => { const body = x.text.join(' '); return { kind: 'help', item: x, score: score(x.title, body, ws), snippet: snippetOf(body, ws) }; });
  return [...r, ...h].filter((x) => x.score >= Math.max(2, ws.length)).sort((a, b) => b.score - a.score).slice(0, limit);
}
function snippetOf(text, ws) {
  const i = Math.max(0, ws.map((w) => text.toLowerCase().indexOf(w)).filter((x) => x >= 0).sort((a, b) => a - b)[0] ?? 0);
  return (i > 40 ? '…' : '') + text.slice(Math.max(0, i - 40), i + 110).trim() + '…';
}

// ---------------------------------------------------------------- the reader
export function showRecipe(app, r) {
  const v = r.video && VIDEOS[r.video];
  app.modal(r.q, `<ol class="hp-steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <div class="btn-row">${r.cmd ? `<button class="btn primary" data-hp-run="${esc(r.cmd)}">Do it now</button>` : ''}${r.tool ? `<button class="btn primary" data-hp-tool="${esc(r.tool)}">Use this tool</button>` : ''}${v ? `<button class="btn" data-hp-video="${esc(r.video)}">▶ ${v.seconds}-second video</button>` : ''}<button class="btn" data-hp="index">All help</button></div>`, { narrow: true });
}
export function showSection(app, s) {
  app.modal(s.title, `<div class="hp-text">${s.text.map((p) => `<p>${esc(p)}</p>`).join('')}</div><div class="btn-row"><button class="btn" data-hp="index">All help</button></div>`, {});
}
export function showVideo(app, key) {
  const v = VIDEOS[key];
  if (!v) return app.toast('No video for this yet.');
  app.modal(v.title, `<video class="hp-video" src="${esc(v.file)}" controls autoplay muted playsinline></video><p class="hint">${esc(v.about)}</p>`, {});
}
function helpIndex(app, q = '') {
  const body = app.modal('Help', '', {});
  const draw = (query) => {
    const hits = query.trim() ? searchHelp(query, 20) : null;
    body.innerHTML = `<input class="hp-search" data-hp-q placeholder="What do you want to do?" value="${esc(query)}"/>
      ${hits ? (hits.map((h, i) => `<button class="hp-hit" data-hp-hit="${i}"><b>${esc(h.kind === 'recipe' ? h.item.q : h.item.title)}</b><span>${esc(h.kind === 'recipe' ? h.item.steps[0] : h.snippet)}</span></button>`).join('') || '<p class="hint">Nothing found — try other words.</p>')
      : `<h4>How do I …</h4><div class="hp-grid">${RECIPES.map((r) => `<button class="hp-hit" data-hp-recipe="${esc(r.id)}"><b>${esc(r.q)}</b></button>`).join('')}</div>
         <h4>Videos</h4><div class="hp-grid">${Object.entries(VIDEOS).map(([k, v]) => `<button class="hp-hit" data-hp-video="${esc(k)}"><b>▶ ${esc(v.title)}</b><span>${v.seconds} s</span></button>`).join('') || '<p class="hint">No videos recorded yet.</p>'}</div>
         <h4>The manual</h4><div class="hp-grid">${HELP.map((s) => `<button class="hp-hit" data-hp-section="${esc(s.id)}"><b>${esc(s.title)}</b></button>`).join('')}</div>`}`;
    body._hits = hits;
    const i = body.querySelector('[data-hp-q]'); i.focus(); i.setSelectionRange(query.length, query.length);
  };
  body.oninput = (e) => { if ('hpQ' in e.target.dataset) draw(e.target.value); };
  draw(q);
}

register.command('help', (app) => helpIndex(app), { menu: 'tools', label: 'Help…', group: 'Help', desc: 'Search the manual and short how-to recipes; tool videos' });
register.sq({ 'Help…': 'Ndihmë…', Help: 'Ndihmë', 'How do I …': 'Si të …', 'Do it now': 'Bëje tani', 'Use this tool': 'Përdor këtë mjet', 'All help': 'E gjithë ndihma', 'The manual': 'Manuali', Videos: 'Video', 'What do you want to do?': 'Çfarë do të bësh?' });

(REGISTRY.paletteSources ||= []).push((app, q) => (q.length < 3 ? [] : searchHelp(q, 6).map((h) => h.kind === 'recipe'
  ? { type: 'How do I …', title: h.item.q, sub: h.item.steps[0], icon: '<span class="hp-ic">?</span>', run: () => showRecipe(app, h.item) }
  : { type: 'Help', title: h.item.title, sub: h.snippet, icon: '<span class="hp-ic">i</span>', run: () => showSection(app, h.item) })));

(REGISTRY.onStart ||= []).push((app) => {
  // the help modal's buttons
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hp],[data-hp-run],[data-hp-tool],[data-hp-video],[data-hp-recipe],[data-hp-section],[data-hp-hit]');
    if (!b || !document.querySelector('#modal-body')?.contains(b)) return;
    const body = document.querySelector('#modal-body');
    if (b.dataset.hp === 'index') helpIndex(app);
    else if (b.dataset.hpRun) { app.closeModal(); app.cmd(b.dataset.hpRun); }
    else if (b.dataset.hpTool) { app.closeModal(); app.viewer.setTool(b.dataset.hpTool); }
    else if (b.dataset.hpVideo) showVideo(app, b.dataset.hpVideo);
    else if (b.dataset.hpRecipe) showRecipe(app, RECIPES.find((r) => r.id === b.dataset.hpRecipe));
    else if (b.dataset.hpSection) showSection(app, HELP.find((s) => s.id === b.dataset.hpSection));
    else if (b.dataset.hpHit) { const h = body._hits[+b.dataset.hpHit]; if (h.kind === 'recipe') showRecipe(app, h.item); else showSection(app, h.item); }
  });
  // tools with a video say so in their tooltip; F1 while pointing at one plays it, otherwise opens help
  const keyOf = (el) => { const t = el?.closest?.('[data-tool],[data-cmd]'); const k = t && ({ wall: 'walls', tape: 'measure' }[t.dataset.tool] || t.dataset.tool || t.dataset.cmd); return k && VIDEOS[k] ? k : null; };
  for (const el of document.querySelectorAll('[data-tool],[data-cmd]')) if (keyOf(el) && el.title && !/F1/.test(el.title)) el.title += ' · F1: video';
  let hover = null;
  document.addEventListener('pointerover', (e) => { hover = e.target; }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'F1') return;
    e.preventDefault();
    const k = keyOf(hover);
    if (k) showVideo(app, k); else helpIndex(app);
  });
  const css = document.createElement('style');
  css.textContent = `.hp-search { width: 100%; font-size: 15px; padding: 8px 10px; margin-bottom: 8px; }
    .hp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 4px; }
    .hp-hit { display: grid; gap: 2px; text-align: left; border: 1px solid var(--line); background: transparent; color: inherit; border-radius: 8px; padding: 6px 8px; cursor: pointer; font: inherit; margin: 2px 0; width: 100%; }
    .hp-hit:hover { border-color: var(--accent); } .hp-hit span { color: var(--text-2, #666); font-size: 12px; }
    .hp-steps li { margin: 4px 0; } .hp-text p { margin: 6px 0; line-height: 1.5; } .hp-video { width: 100%; border-radius: 8px; background: #000; }
    .hp-ic { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--accent-soft, #e8f0fe); color: var(--accent, #2563eb); font-weight: 700; font-size: 12px; }`;
  document.head.appendChild(css);
});
