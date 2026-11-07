// Roadmap item 12: 360° panoramas and a shareable web viewer.
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 12 · panoramas and shareable viewer';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen();

  // ---- the stitch: faces of a known environment give back that environment
  const stitch = await t.app(async () => {
    const P = await import('./js/modules/panorama.js');
    const env = (d) => [(d.x + 1) * 127.5, (d.y + 1) * 127.5, (d.z + 1) * 127.5]; // colour = direction
    const n = 64, faces = P.cubeFaces().map((f) => {
      const data = new Uint8ClampedArray(n * n * 4);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = ((x + 0.5) / n) * 2 - 1, v = 1 - ((y + 0.5) / n) * 2;
        const d = { x: f.F.x + u * f.R.x + v * f.U.x, y: f.F.y + u * f.R.y + v * f.U.y, z: f.F.z + u * f.R.z + v * f.U.z }, l = Math.hypot(d.x, d.y, d.z);
        const c = env({ x: d.x / l, y: d.y / l, z: d.z / l }), o = 4 * (y * n + x);
        data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
      }
      return { data, n };
    });
    const W = 256, H = 128, out = P.equirectFromFaces(faces, W, H);
    let worst = 0;
    for (let py = 2; py < H - 2; py += 3) for (let px = 0; px < W; px += 3) {
      const th = (0.5 - (py + 0.5) / H) * Math.PI, ph = ((px + 0.5) / W - 0.5) * 2 * Math.PI;
      const c = env({ x: Math.cos(th) * Math.cos(ph), y: Math.sin(th), z: Math.cos(th) * Math.sin(ph) }), o = 4 * (py * W + px);
      worst = Math.max(worst, ...[0, 1, 2].map((k) => Math.abs(out[o + k] - c[k])));
    }
    return worst;
  });
  t.check(stitch <= 8, `stitching six faces gives back the environment (worst error ${stitch} / 255)`);

  // ---- a panorama of the kitchen from the 3D view
  const pano = await t.app(async () => {
    const P = await import('./js/modules/panorama.js');
    const V = app.viewer, Pt = V.proxy.position.constructor;
    V.camera.position.copy(V.root.localToWorld(new Pt(1800, -1700, 1500)));
    const p = await P.makePanorama(app, { rendered: false, size: 256 });
    const url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(p.blob); });
    // the six faces look different (it is not one flat colour)
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 32 }), g = c.getContext('2d');
    const img = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = url; });
    g.drawImage(img, 0, 0, 64, 32);
    const d = g.getImageData(0, 0, 64, 32).data;
    let min = 255, max = 0; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; min = Math.min(min, l); max = Math.max(max, l); }
    return { w: p.w, h: p.h, bytes: p.blob.size, url, spread: max - min };
  });
  t.check(pano.w === 1024 && pano.h === 512 && pano.bytes > 5000, `a 360° JPG of the kitchen (${pano.w} × ${pano.h}, ${Math.round(pano.bytes / 1024)} KB)`);
  t.check(pano.spread > 40, `it shows the room (brightness spread ${Math.round(pano.spread)})`);

  // ---- a path-traced panorama needs the render studio, and says so instead of waiting forever
  const guard = await t.app(async () => { const P = await import('./js/modules/panorama.js'); try { await P.makePanorama(app, { rendered: true }); return 'no error'; } catch (e) { return e.message; } });
  t.check(/render studio/.test(guard), `without the render studio a rendered panorama stops with a reason ("${guard}")`);

  // ---- viewer.html looks around a panorama
  const browser = t.page.context().browser(), studioUrl = t.page.url();
  {
    const v = await browser.newPage({ viewport: { width: 900, height: 600 } });
    await v.goto(new URL('viewer.html', studioUrl).href + `#pano=${encodeURIComponent(pano.url)}`);
    await v.waitForFunction(() => window.viewer?.mode === 'pano', null, { timeout: 15000 });
    t.check(true, 'viewer.html opens the panorama');
    await v.close();
  }

  // ---- share a 3D link: the client opens it, taps a unit, sees the 360° view; the designer revokes it
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const share = await t.app(async (base) => {
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ana@example.com');
      await app.cloud.verify(r.devToken);
      app.closeModal();
      const P = await import('./js/modules/panorama.js');
      const s = await P.createShare(app, { prices: true, pano: true });
      return { ...s, hot: P.hotspots(app, { prices: true }).length };
    }, base);
    t.check(/viewer\.html#share=/.test(share.link) && share.hot > 5, `the link is made (${share.hot} hotspots)`);
    const c = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    await c.goto(share.link);
    await c.waitForFunction(() => window.viewer?.ready, null, { timeout: 30000 });
    const seen = await c.evaluate(() => ({ title: document.querySelector('#title').textContent, hot: window.viewer.hot.length, meshes: (() => { let n = 0; window.viewer.model.traverse((o) => { if (o.isMesh) n++; }); return n; })(), price: window.viewer.hot.some((h) => /€ [\d,]+/.test(h.h.sub)) }));
    t.check(seen.meshes > 50 && seen.title, `the client sees the model in 3D (${seen.meshes} meshes, "${seen.title}")`);
    t.check(seen.hot === share.hot && seen.price, 'with numbered units showing their finish and price');
    await c.waitForTimeout(400);
    const btn = await c.evaluateHandle(() => window.viewer.hot.find((h) => h.el.style.display !== 'none')?.el.querySelector('button'));
    await btn.asElement()?.click();
    t.check(await c.evaluate(() => !!document.querySelector('.hot.open .card b')?.textContent), 'tapping a dot opens its card');
    await c.click('[data-tab="pano"]');
    await c.waitForFunction(() => window.viewer.mode === 'pano', null, { timeout: 15000 });
    t.check(true, 'the 360° tab shows the panorama');
    await c.click('[data-tab="model"]');
    await c.click('[data-act="walk"]');
    t.check(await c.evaluate(() => window.viewer.walk === true), 'Walk puts the client at eye height inside');
    await t.app(async (token) => app.cloud.api('DELETE', `/api/shares/${token}`), share.token);
    await c.goto('about:blank'); await c.goto(share.link);
    await c.waitForFunction(() => /removed/.test(document.querySelector('#msg')?.textContent || ''), null, { timeout: 15000 });
    t.check(true, 'a revoked link says it was removed');
    await c.close();
  } finally { await server.closeAll(); }
}
