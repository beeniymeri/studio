// Roadmap item 13: AR on site (USDZ for iOS Quick Look, GLB for Android Scene Viewer, true scale, 1 m test cube).
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 13 · AR on site';
const here = path.dirname(fileURLToPath(import.meta.url));
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600 });

  // ---- the 1 m test cube is 1 m in both formats
  const cube = await t.app(async () => {
    const A = await import('./js/modules/ar.js'), THREE = await import('three'), { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const glb = await A.toGLB(A.testCube());
    const g = await new GLTFLoader().parseAsync(glb, '');
    const b = new THREE.Box3().setFromObject(g.scene), s = b.getSize(new THREE.Vector3());
    const usdz = await A.toUSDZ(A.testCube());
    const text = new TextDecoder('latin1').decode(usdz);
    return { size: [s.x, s.y, s.z].map((v) => Math.round(v * 1000) / 1000), floor: Math.round(b.min.y * 1000) / 1000, usdz: { meters: /metersPerUnit = 1\b/.test(text), up: /upAxis = "Y"/.test(text), bytes: usdz.length, zipStored: usdz[0] === 0x50 && usdz[1] === 0x4b } };
  });
  t.check(cube.size.every((v) => v === 1) && cube.floor === 0, `the GLB test cube is 1.000 m on every side, standing on the floor (${cube.size})`);
  t.check(cube.usdz.meters && cube.usdz.up && cube.usdz.zipStored, 'the USDZ test cube is in metres, Y up (what AR Quick Look reads)');

  // ---- the kitchen exports in metres
  const kitchen = await t.app(async () => {
    const A = await import('./js/modules/ar.js'), THREE = await import('three'), { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const g = await new GLTFLoader().parseAsync(await app.viewer.exportGLB(), '');
    const s = new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3());
    const u = await A.exportUSDZ(app);
    // what the 3D view shows, in its own units (mm): the export must be exactly 1/1000 of it
    const V = app.viewer, vb = new THREE.Box3();
    for (const grp of [V.content, V.roomGroup]) grp.traverseVisible((o) => { if (o.isMesh && !o.userData.helper) vb.expandByObject(o); });
    const vs = vb.getSize(new THREE.Vector3());
    return { x: s.x, y: s.y, view: [vs.x / 1000, vs.y / 1000], usdzKB: Math.round(u.length / 1024), meters: /metersPerUnit = 1\b/.test(new TextDecoder('latin1').decode(u)) };
  });
  t.check(Math.abs(kitchen.x - kitchen.view[0]) < 0.01 && Math.abs(kitchen.y - kitchen.view[1]) < 0.01, `the export is in metres: ${kitchen.x.toFixed(3)} × ${kitchen.y.toFixed(3)} m, the 3D view's ${kitchen.view.map((v) => v.toFixed(3)).join(' × ')} m`);
  t.check(kitchen.usdzKB > 20 && kitchen.usdzKB < 12000 && kitchen.meters, `it exports as USDZ for iOS (${kitchen.usdzKB} KB, metres)`);

  // ---- a shared link carries the AR files; the viewer offers the right one per phone
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`, browser = t.page.context().browser();
  try {
    const share = await t.app(async (base) => {
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ana@example.com');
      await app.cloud.verify(r.devToken);
      app.closeModal();
      const P = await import('./js/modules/panorama.js');
      const s = await P.createShare(app, {});
      const meta = await (await fetch(`${base}/api/shares/${s.token}`)).json();
      const usdz = await fetch(`${base}/api/shares/${s.token}/files/model.usdz`);
      return { ...s, files: meta.meta.files, usdzType: usdz.headers.get('content-type') };
    }, base);
    t.check(['model.glb', 'model.usdz', 'cube.glb', 'cube.usdz'].every((f) => share.files.includes(f)), `the link carries the GLB, the USDZ and the 1 m cube (${share.files})`);
    t.check(share.usdzType === 'model/vnd.usdz+zip', 'the USDZ is served as model/vnd.usdz+zip');

    const open = async (ua) => {
      const ctx = await browser.newContext({ userAgent: ua, viewport: { width: 390, height: 800 } });
      const p = await ctx.newPage();
      await p.goto(share.link);
      await p.waitForFunction(() => window.viewer?.ready, null, { timeout: 30000 });
      const r = await p.evaluate(() => [...document.querySelectorAll('[data-ar]')].map((a) => ({ label: a.dataset.ar, href: a.getAttribute('href'), rel: a.rel, img: !!a.querySelector('img') })));
      await ctx.close();
      return r;
    };
    const ios = await open(IPHONE);
    const room = ios.find((a) => a.label === 'View in your room'), cubeLink = ios.find((a) => a.label === '1 m test cube');
    t.check(room && room.rel === 'ar' && room.img && /model\.usdz#allowsContentScaling=0$/.test(room.href), 'on an iPhone: "View in your room" opens AR Quick Look at true scale');
    t.check(cubeLink && /cube\.usdz/.test(cubeLink.href), 'and "1 m test cube" checks the scale');
    const android = await open(ANDROID);
    const aRoom = android.find((a) => a.label === 'View in your room');
    t.check(aRoom && /^intent:\/\/arvr\.google\.com\/scene-viewer\/1\.0\?file=[^&]*model\.glb&mode=ar_preferred&resizable=false/.test(aRoom.href), 'on Android: Scene Viewer with the GLB, not resizable');
    const desk = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    await desk.goto(share.link);
    await desk.waitForFunction(() => window.viewer?.ready, null, { timeout: 30000 });
    await desk.click('[data-act="ar"]');
    t.check(/on a phone/.test(await desk.evaluate(() => document.querySelector('#hint').textContent)), 'on a computer the button says to open the link on a phone');
    await desk.close();
  } finally { await server.closeAll(); }
}
