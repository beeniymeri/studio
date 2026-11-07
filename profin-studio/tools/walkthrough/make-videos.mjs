// Records the one-minute tool videos (roadmap item 29) from the real app: a headless browser builds a kitchen, a
// caption says what is being done, the tool works on screen, and the page records itself: every rendered frame of the
// 3D view plus the caption is drawn into a 1280×720 canvas captured with MediaRecorder (WebM, no ffmpeg needed).
//   cd profin-studio/tools/walkthrough && node make-videos.mjs [name]      (GPU=1 for a smoother picture)
// Writes ../../media/videos/<name>.webm and ../../js/data/videos.js (the list the help uses).
import { chromium } from 'playwright-core';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url)), studio = path.resolve(here, '../..');
const out = path.join(studio, 'media/videos'), tmp = path.join(here, 'artifacts/video-tmp');
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
const port = 5900 + Math.floor(Math.random() * 90), only = process.argv[2] || '';
const BROWSERS = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
const executablePath = BROWSERS.find((p) => fs.existsSync(p));

/** Each clip: steps run in the page; `say` shows a caption, `wait` pauses so the viewer can follow. */
const CLIPS = {
  move: { title: 'Move by an exact distance', about: 'Select a unit, press M, drag along an axis and type the distance.', steps: async (p) => {
    await say(p, 'Select a unit, then press M (Move)'); await p.evaluate(() => { const i = pick(); app.model.select([i.id]); app.viewer.setTool('move'); }); await wait(p, 2500);
    await say(p, 'Drag along the red axis… then type 600 and press Enter'); await p.evaluate(() => app.viewer.applyExactMove?.(600) ?? app.model.op('Move', () => app.model.updateInstance(pick().id, (x) => { x.pos = [x.pos[0] + 600, x.pos[1], x.pos[2]]; }))); await wait(p, 3000);
    await say(p, 'Arrow keys lock the axis while dragging · Ctrl+Z undoes'); await wait(p, 3000);
  } },
  rotate: { title: 'Rotate by an angle', about: 'Select a unit, press Q, drag the ring or type the angle.', steps: async (p) => {
    await say(p, 'Select a unit, then press Q (Rotate)'); await p.evaluate(() => { const i = pick(); app.model.select([i.id]); app.viewer.setTool('rotate'); }); await wait(p, 2500);
    await say(p, 'Type 90 and press Enter'); await p.evaluate(() => app.model.op('Rotate', () => app.model.updateInstance(pick().id, (x) => { x.rot = (x.rot + 90) % 360; }))); await wait(p, 3000);
  } },
  push: { title: 'Push / pull a face', about: 'Press P, drag a face of a unit, type the new size.', steps: async (p) => {
    await say(p, 'Press P (Push/Pull) and point at a face'); await p.evaluate(() => { app.model.select([pick().id]); app.viewer.setTool('push'); }); await wait(p, 2500);
    await say(p, 'Drag it out, or type the size: 800, Enter'); await p.evaluate(() => { const i = pick(); app.model.op('Push/Pull', () => app.model.updateDefinition(i.defId, (d) => { d.spec.w = 800; })); }); await wait(p, 3000);
  } },
  walls: { title: 'Draw walls', about: 'Press L, click the corners, type lengths, double-click to finish.', steps: async (p) => {
    await say(p, 'Press L (Walls) and click the first corner'); await p.evaluate(() => { app.model.clear(); app.viewer.setView('top'); app.viewer.setTool('wall'); }); await wait(p, 2500);
    await say(p, 'Type 4200, Enter · 3000, Enter · 4200, Enter …'); await p.evaluate(async () => { const { rectangleWalls } = await import('./js/core/room.js'); const W = rectangleWalls(4200, 3000); for (let k = 1; k <= 4; k++) { app.model.op('Wall', () => app.model.updateRoom((r) => { r.walls = W.slice(0, k); })); await new Promise((r) => setTimeout(r, 900)); } }); await wait(p, 1500);
    await say(p, 'Double-click or Esc to finish · then add windows and doors'); await p.evaluate(() => { app.viewer.setTool('select'); app.viewer.setView('iso'); }); await wait(p, 3000);
  } },
  measure: { title: 'Measure', about: 'Press T and click two points; the distance stays until Esc.', steps: async (p) => {
    await say(p, 'Press T (Measure)'); await p.evaluate(() => app.viewer.setTool('tape')); await wait(p, 2000);
    await say(p, 'Click two points: the distance stays on screen'); await wait(p, 3500);
    await say(p, 'Esc clears it'); await wait(p, 2000);
  } },
  paint: { title: 'Paint a material', about: 'Press B, choose a material, click a surface; Alt+click paints one part.', steps: async (p) => {
    await say(p, 'Press B (Paint) and choose a material in the Materials tab'); await p.evaluate(() => { app.viewer.setTool('paint'); document.querySelector('[data-tab="materials"]')?.click(); }); await wait(p, 3000);
    await say(p, 'Click the fronts: every front of that unit changes'); await p.evaluate(async () => { const { STYLES } = await import('./js/core/materials.js'); const i = pick(); app.model.op('Paint', () => app.model.updateDefinition(i.defId, (d) => { d.spec.mat.front = STYLES[2].front; })); }); await wait(p, 3000);
    await say(p, 'Alt+click paints only the part you click'); await wait(p, 2500);
  } },
};
const say = (p, text) => p.evaluate((t) => { window.__cap = t; app.viewer.needsRender = true; }, text);
const wait = (p, ms) => p.waitForTimeout(ms);

const server = spawn(process.execPath, [path.join(studio, 'serve.mjs'), String(port)], { stdio: 'ignore' });
try {
  await new Promise((r) => setTimeout(r, 500));
  const args = process.env.GPU ? ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true, args });
  const made = {};
  for (const [key, clip] of Object.entries(CLIPS)) {
    if (only && key !== only) continue;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p = await ctx.newPage();
    await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('profin-tour-done', '1'); } catch { /* storage off */ } });
    await p.route(/polyhaven\.(com|org)/, (r) => r.fulfill({ status: 404, body: '' }));
    await p.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
    await p.waitForFunction(() => window.app?.viewer, null, { timeout: 60000 });
    await p.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 500)); app.closeModal();
      app.generate({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
      window.pick = () => [...app.model.instances.values()].find((x) => app.model.definitions.get(x.defId).kind === 'cabinet' && app.model.definitions.get(x.defId).spec.type === 'base');
      await new Promise((r) => setTimeout(r, 1500)); app.viewer.setView('iso');
    });
    await wait(p, 1500);
    // the recorder: every render of the 3D view is copied (same task, so the drawing buffer is still there) with the caption
    await p.evaluate(() => {
      const V = app.viewer, R = V.renderer, src = R.domElement, C = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }), g = C.getContext('2d');
      const draw = () => {
        const k = Math.min(1280 / src.width, 720 / src.height), w = src.width * k, h = src.height * k;
        g.fillStyle = '#111'; g.fillRect(0, 0, 1280, 720); g.drawImage(src, (1280 - w) / 2, (720 - h) / 2, w, h);
        if (window.__cap) { g.font = '600 26px system-ui, sans-serif'; const tw = g.measureText(window.__cap).width; g.fillStyle = 'rgba(15,18,24,.86)'; g.beginPath(); g.roundRect(640 - tw / 2 - 24, 620, tw + 48, 56, 14); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(window.__cap, 640, 648); }
      };
      const render = R.render.bind(R);
      R.render = (s, c) => { render(s, c); if (c === V.camera) draw(); };
      window.__keepAlive = setInterval(() => { V.needsRender = true; }, 40); // a frame every 40 ms, also while nothing moves
      const rec = new MediaRecorder(C.captureStream(25), { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm', videoBitsPerSecond: 1_200_000 });
      window.__chunks = []; rec.ondataavailable = (e) => { if (e.data.size) window.__chunks.push(e.data); }; rec.start(1000); window.__rec = rec;
    });
    const t0 = Date.now();
    await clip.steps(p);
    const seconds = Math.round((Date.now() - t0) / 1000);
    const b64 = await p.evaluate(async () => { const rec = window.__rec; await new Promise((r) => { rec.onstop = r; rec.stop(); }); clearInterval(window.__keepAlive); const blob = new Blob(window.__chunks, { type: 'video/webm' }); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); });
    await ctx.close();
    const file = path.join(out, `${key}.webm`);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    made[key] = { title: clip.title, about: clip.about, file: `media/videos/${key}.webm`, seconds, bytes: fs.statSync(file).size };
    console.log(`${key}: ${seconds} s, ${Math.round(made[key].bytes / 1024)} KB`);
  }
  await browser.close();
  // keep clips recorded earlier when only one was made now
  const index = path.join(studio, 'js/data/videos.js');
  let prev = {};
  try { prev = JSON.parse(/VIDEOS = (\{[\s\S]*\});/.exec(fs.readFileSync(index, 'utf8'))?.[1] || '{}'); } catch { /* first run */ }
  const all = { ...prev, ...made };
  for (const [k, v] of Object.entries(all)) if (!fs.existsSync(path.join(studio, v.file))) delete all[k];
  fs.writeFileSync(index, `// Generated by tools/walkthrough/make-videos.mjs — the tool videos the help offers (F1 over a tool).\nexport const VIDEOS = ${JSON.stringify(all, null, 1)};\n`);
} finally { server.kill(); }
