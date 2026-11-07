// Roadmap item 25: render regression on a GPU (CI: a self-hosted runner with a GPU, `GPU=1 node run.mjs render`).
// PROFIN Render draws the wizard kitchen at Good quality from a fixed view; the denoised picture is compared with
// baselines/<platform>-gpu/render-good.png. Path tracing is noisy, so the tolerance is wider than for the viewport.
// Without WebGPU (the usual headless browser) the test says so and checks nothing.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const name = 'Item 25 · render regression (GPU)';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  const gpu = await t.app(async () => !!(navigator.gpu && (await navigator.gpu.requestAdapter())));
  if (!gpu) { console.log('  (skipped) no WebGPU adapter here: run with GPU=1 on a machine with a GPU'); return; }
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const url = await t.app(async () => {
    const V = app.viewer, P = V.proxy.position.constructor;
    V.camera.position.copy(V.root.localToWorld(new P(700, -2900, 1450)));
    V.controls.target.copy(V.root.localToWorld(new P(2300, -500, 1000)));
    V.controls.update();
    Object.assign(app.studio.settings, { quality: 'good', output: 'hd720', engine: 'profin' });
    await app.startRender();
    await new Promise((res) => { const fn = (t) => { if (t === 'done') { app.studio.listeners.delete(fn); res(); } }; app.studio.on(fn); });
    const u = await app.studio.snapshot();
    app.cmd('render-exit');
    return u;
  });
  const png = Buffer.from(url.split(',')[1], 'base64');
  fs.writeFileSync(path.join(t.artifacts, 'render-good.png'), png);
  const dir = path.join(here, '..', 'baselines', t.platform), file = path.join(dir, 'render-good.png');
  fs.mkdirSync(dir, { recursive: true });
  if (process.env.UPDATE_BASELINES || !fs.existsSync(file)) { fs.writeFileSync(file, png); t.check(true, `render baseline stored for ${t.platform}`); return; }
  const r = await t.app(async ([a, b]) => {
    const load = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; });
    const [A, B] = await Promise.all([load(a), load(b)]);
    const px = (img) => { const c = Object.assign(document.createElement('canvas'), { width: 320, height: 180 }), g = c.getContext('2d'); g.drawImage(img, 0, 0, 320, 180); return g.getImageData(0, 0, 320, 180).data; }; // compared small: noise averages out
    const d1 = px(A), d2 = px(B);
    let s = 0; for (let i = 0; i < d1.length; i += 4) s += (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2])) / 3;
    return s / (d1.length / 4);
  }, [url, `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`]);
  t.check(r < 10, `the Good-quality render matches its baseline (mean difference ${r.toFixed(2)} at 320×180)`);
}
