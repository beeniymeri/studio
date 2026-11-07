// Live light (roadmap item 9): a sun button in the view controls turns the viewport into an interactive path-traced
// preview (PROFIN Render at 1/4 resolution, a denoised image every 8th sample, the camera free); the status pill
// shows the sample count and the resolution, and clicking it — or the button, or Esc — turns it off.
// The studio side is js/view/render.js setLive(); the engine side PROFIN_QUALITY.live and settings.live.
import { register, REGISTRY } from '../core/registry.js';

const ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const frac = (k) => (k < 0.2 ? '⅙' : '¼');

async function toggle(app) {
  const S = app.studio;
  if (S.settings.live && S.active) { S.setLive(false); app.status('Live light off.'); return; }
  if (!app.model.instances.size && !app.model.room.walls.length) return app.toast('Nothing to light yet — start with the Kitchen wizard.');
  try {
    app.status('Starting Live light…');
    await S.setLive(true);
    app.status('Live light — orbit freely; the light settles in a second or two. Click the sun again (or Esc) to leave.');
  } catch (e) { app.toast(e.message, 'warn'); }
}

register.command('live-light', toggle, { menu: 'tools', label: 'Live light (path-traced preview)', group: 'View', desc: 'The viewport as a live path-traced preview: real light while you orbit' });
register.sq({ 'Live light (path-traced preview)': 'Dritë e gjallë (paraparje me gjurmim rrezesh)', 'Live light': 'Dritë e gjallë' });

(REGISTRY.onStart ||= []).push((app) => {
  const btn = document.createElement('button');
  btn.className = 'tool'; btn.id = 'live-light-btn'; btn.dataset.cmd = 'live-light'; btn.title = 'Live light: path-traced preview while you orbit (Shift L)'; btn.innerHTML = ICON;
  (document.querySelector('#walk-btn') || document.querySelector('#viewctl .sep'))?.after(btn);
  const pill = document.createElement('button');
  pill.id = 'status-livelight'; pill.hidden = true; pill.className = 'status-livelight';
  (document.querySelector('#status-meta') || document.querySelector('#statusbar'))?.after(pill);
  pill.onclick = () => app.cmd('live-light');
  let scale = 0.25, samples = null, done = false;
  const show = () => { pill.textContent = `Live light · ${samples == null ? 'starting' : `${samples} samples${done ? ' ✓' : ''}`} · ${frac(scale)}`; };
  app.studio.on((type, d) => {
    if (type === 'live') { scale = d.scale || scale; if (!d.on) samples = null; btn.classList.toggle('on', !!d.on); pill.hidden = !d.on; if (d.on) show(); }
    if (type === 'progress' && app.studio.settings.live) { samples = d.samples; done = false; show(); }
    if (type === 'done' && app.studio.settings.live) { samples = d.samples; done = true; show(); }
  });
  document.addEventListener('keydown', (e) => {
    if (!e.shiftKey || e.key.toLowerCase() !== 'l' || e.ctrlKey || e.metaKey || e.altKey || /input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable) return;
    app.cmd('live-light');
  });
  const css = document.createElement('style');
  css.textContent = `.status-livelight { border: 0; font: 600 11.5px var(--mono); padding: 3px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; background: #fff3d6; color: #8a5a00; }
    #live-light-btn.on { background: #ffd04d; color: #3a2a00; }`;
  document.head.appendChild(css);
});
