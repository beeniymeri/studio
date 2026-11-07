// Roadmap item 10: material scanning from a phone photo (perspective, lighting, seamless, stored maps, phone path).
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 10 · material scanning from a phone photo';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen();

  // a laminate sample photographed at an angle: vertical stripes (12 mm apart on a 300 mm sample), seen as a
  // trapezoid, darker on the left (window light)
  const photo = await t.app(async () => {
    const S = await import('./js/modules/swatch.js');
    const W = 900, H = 700, quad = [[230, 120], [700, 160], [760, 600], [150, 560]], R = 600;
    const Hinv = S.homography(quad, [[0, 0], [R, 0], [R, R], [0, R]]);
    const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'), im = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [u, v] = S.applyH(Hinv, x + 0.5, y + 0.5), inside = u >= 0 && u < R && v >= 0 && v < R;
      const stripe = 0.5 + 0.5 * Math.sin((u / R) * 2 * Math.PI * 25); // 25 stripes across
      const light = 0.55 + 0.45 * (x / W);
      const base = inside ? [150 + 60 * stripe, 110 + 40 * stripe, 70 + 25 * stripe] : [235, 235, 235];
      const o = 4 * (y * W + x);
      im.data[o] = base[0] * (inside ? light : 1); im.data[o + 1] = base[1] * (inside ? light : 1); im.data[o + 2] = base[2] * (inside ? light : 1); im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return { url: c.toDataURL('image/png'), quad };
  });

  // ---- the pipeline: straightened, even, seamless
  const res = await t.app(async ({ url, quad }) => {
    const S = await import('./js/modules/swatch.js');
    const src = await S.decodeImage(url);
    const st = { crop: { x: 150, y: 120, w: 610, h: 480 }, kind: 'board', grain: 'v', mm: 300, mmH: 300, flatten: true, variety: false, relief: 35 };
    const stats = (img) => {
      const { w, h, d } = img, L = (x, y) => 0.2126 * d[3 * (y * w + x)] + 0.7152 * d[3 * (y * w + x) + 1] + 0.0722 * d[3 * (y * w + x) + 2];
      // stripes run down the image: luminance should hardly change along a column, but a lot along a row
      let along = 0, total = 0, mean = 0, n = 0;
      for (let x = 0; x < w; x++) { let m = 0; for (let y = 0; y < h; y++) m += L(x, y); m /= h; for (let y = 0; y < h; y++) { along += (L(x, y) - m) ** 2; } }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { mean += L(x, y); n++; }
      mean /= n;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) total += (L(x, y) - mean) ** 2;
      let left = 0, right = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) (x < w / 2 ? (left += L(x, y)) : (right += L(x, y)));
      return { straight: along / total, sides: Math.abs(left - right) / (left + right) * 2, seam: S.seamScore(img) };
    };
    const flat = S.processSwatch(src, { ...st, quad: null }, 600), persp = S.processSwatch(src, { ...st, quad }, 600);
    return { rect: stats(flat.img), quad: stats(persp.img), mm: [Math.round(persp.mmW), Math.round(persp.mmH)] };
  }, photo);
  t.check(res.quad.straight < 0.15 && res.quad.straight < res.rect.straight / 3, `perspective straightens the stripes (along-stripe variance ${res.quad.straight.toFixed(3)} vs ${res.rect.straight.toFixed(3)} uncorrected)`);
  t.check(res.quad.sides < 0.05, `the window light is evened out (left/right ${(res.quad.sides * 100).toFixed(1)} %)`);
  t.check(res.quad.seam < 2, `it tiles without visible seams (seam score ${res.quad.seam.toFixed(2)})`);
  t.check(res.mm[0] === res.mm[1] && Math.abs(res.mm[0] - 300 * 0.88) <= 2, `a 300 × 300 mm sample gives a square repeat (${res.mm.join(' × ')} mm: the seamless blend overlaps 12 %)`);

  // ---- the dialog: Perspective, four corners, and the maps stored with the material
  const saved = await t.app(async ({ url, quad }) => {
    const S = await import('./js/modules/swatch.js');
    const D = await S.openSwatch(app, url, { name: 'Oak laminate (scan)' });
    const btn = D.body.querySelector('[data-sw-act="persp"]');
    btn.click();
    const on = btn.classList.contains('on') && Array.isArray(D.st.quad);
    D.st.quad = quad.map((p) => [...p]); // as if the corners were dragged onto the sample
    D.body.querySelector('[data-sw-act="save"]').click();
    for (let k = 0; k < 60 && !D.result; k++) await new Promise((r) => setTimeout(r, 100));
    const rec = D.result, M = app.model;
    return { on, code: rec?.code, maps: rec?.maps, haveN: !!M.assets.get(rec?.maps?.normal), haveR: !!M.assets.get(rec?.maps?.rough), persp: rec?.swatch?.perspective, inJSON: Object.keys(M.assetsJSON().assets || {}).length };
  }, photo);
  t.check(saved.on, 'Perspective turns the crop into four draggable corners');
  t.check(saved.maps && saved.haveN && saved.haveR && saved.persp, 'the material keeps its normal and roughness maps (model.materials[].maps)');
  t.check(saved.inJSON >= 3, `picture and maps are saved with the project (${saved.inJSON} assets)`);
  const viewer = await t.app(async (code) => {
    const M = app.model, inst = [...M.instances.values()].find((i) => M.definitions.get(i.defId).kind === 'cabinet');
    app.editDef(inst.defId, 'Paint', (s) => { s.mat.front = code; });
    for (let k = 0; k < 40; k++) { await new Promise((r) => setTimeout(r, 100)); const m = [...app.viewer.matCache.values()].find((x) => x?.userData?.swatchCode === code); if (m?.roughnessMap?.image?.width > 1) return { rough: true, normal: m.normalMap?.image?.width > 1 }; }
    return { rough: false };
  }, saved.code);
  t.check(viewer.rough && viewer.normal, 'the 3D view (and so the renderer) uses those maps for gloss and relief');

  // ---- the phone: a QR slot in the cloud, the photo sent from the phone opens here in perspective mode
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await t.app(async (base) => {
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ana@example.com');
      await app.cloud.verify(r.devToken);
      app.closeModal();
      app.cmd('scan-phone');
    }, base);
    await t.page.waitForSelector('.sc-link', { state: 'attached', timeout: 5000 });
    const link = await t.app(() => document.querySelector('.sc-link').value);
    const h = new URLSearchParams(new URL(link).hash.slice(1));
    t.check(/scan\.html#id=/.test(link) && h.get('api') === base, 'the dialog shows a link (and QR code) to scan.html with a slot');
    // the phone page sends the photo (here: the same request scan.html makes)
    const jpeg = Buffer.from(photo.url.split(',')[1], 'base64');
    const put = await fetch(`${h.get('api')}/api/scans/${h.get('id')}?key=${h.get('key')}`, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: jpeg });
    t.check(put.ok, 'the phone uploads the photo with the slot key');
    await t.page.waitForSelector('[data-sw-act="persp"].on', { timeout: 8000 });
    const got = await t.app(() => ({ title: document.querySelector('#modal-title').textContent, name: document.querySelector('[data-sw="name"]').value }));
    t.check(/swatch/i.test(got.title) && got.name === 'Phone scan', 'the computer picks it up and opens it in perspective mode');
    await t.app(() => app.closeModal());
    // the phone page itself loads
    const page = await t.page.context().browser().newPage();
    await page.goto(new URL('scan.html', t.page.url()).href + `#id=x&key=y&api=${encodeURIComponent(base)}`);
    t.check(await page.locator('input[type=file][capture=environment]').count() === 1, 'scan.html offers the camera');
    await page.close();
  } finally { await server.closeAll(); }
}
