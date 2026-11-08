// Roadmap item 25: screenshot comparison. Fixed scenes are drawn and compared with stored pictures
// (baselines/<platform>/<name>.png): a few pixels may differ (anti-aliasing, drivers), a changed look fails.
// Missing baseline (new platform) or UPDATE_BASELINES=1: the picture is stored and the check passes with a note.
// Every picture also goes to ./artifacts, so CI keeps it.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const name = 'Item 25 · screenshots against baselines';
const here = path.dirname(fileURLToPath(import.meta.url));

/** Compare a PNG data URL with a baseline in the page: { mean (0…255), share of pixels off by > 48 }. */
const compare = (t, a, b) => t.app(async ([a, b]) => {
  const load = (u) => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = u; });
  const [A, B] = await Promise.all([load(a), load(b)]);
  if (A.width !== B.width || A.height !== B.height) return { mean: 255, off: 1, size: `${A.width}×${A.height} vs ${B.width}×${B.height}` };
  const px = (img) => { const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
  const d1 = px(A), d2 = px(B);
  let sum = 0, off = 0;
  for (let i = 0; i < d1.length; i += 4) {
    const d = (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2])) / 3;
    sum += d; if (d > 48) off++;
  }
  return { mean: sum / (d1.length / 4), off: off / (d1.length / 4) };
}, [a, b]);

const SCENES = [
  { name: 'kitchen-iso', kitchen: { layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true }, view: 'iso' },
  { name: 'kitchen-plan', kitchen: { layout: 'U', width: 3600, depth: 3200, height: 2600, wallUnits: false }, view: 'top' },
  { name: 'plan-pane', kitchen: { layout: 'Lisland', width: 4200, depth: 3800, height: 2600, wallUnits: true }, plan: true },
];

export default async function (t) {
  const dir = path.join(here, '..', 'baselines', t.platform);
  fs.mkdirSync(dir, { recursive: true });
  for (const S of SCENES) {
    await t.kitchen(S.kitchen);
    const url = await t.app(async (S) => {
      const V = app.viewer;
      if (S.plan) {
        if (!app.plan.open) app.plan.toggle(true);
        app.plan.fit();
        await new Promise((r) => setTimeout(r, 300));
        // the plan pane as a picture: its SVG drawn on a canvas
        const svg = app.plan.svg.cloneNode(true), r = app.plan.svg.getBoundingClientRect();
        svg.setAttribute('width', r.width); svg.setAttribute('height', r.height);
        const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((x) => x.cssText).filter((x) => x.includes('.plan-svg')); } catch { return []; } }).join('\n');
        svg.insertAdjacentHTML('afterbegin', `<style>${css}</style><rect x="-1e5" y="-1e5" width="2e5" height="2e5" fill="#f4f5f7"/>`);
        svg.classList.add('plan-svg');
        const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`; });
        const c = Object.assign(document.createElement('canvas'), { width: Math.round(r.width), height: Math.round(r.height) });
        c.getContext('2d').drawImage(img, 0, 0);
        app.plan.toggle(false);
        return c.toDataURL('image/png');
      }
      V.setView(S.view);
      let last = '';
      // until the camera has arrived (the first frames compile shaders: slow in a software renderer)
      for (let k = 0; k < 200; k++) { await new Promise((r) => setTimeout(r, 150)); const now = V.camera.position.toArray().map(Math.round).join(); if (now === last && !V.fly) break; last = now; }
      await new Promise((r) => setTimeout(r, 1500)); // full-size textures from the worker
      app.model.clearSelection();
      return V.thumbnail(960, 600);
    }, S);
    const png = Buffer.from(url.split(',')[1], 'base64');
    fs.writeFileSync(path.join(t.artifacts, `${S.name}.png`), png);
    const file = path.join(dir, `${S.name}.png`);
    if (process.env.UPDATE_BASELINES || !fs.existsSync(file)) {
      fs.writeFileSync(file, png);
      t.check(true, `${S.name}: baseline stored for ${t.platform} (commit baselines/${t.platform}/${S.name}.png)`);
      continue;
    }
    const r = await compare(t, url, `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`);
    t.check(!r.size && r.mean < 4 && r.off < 0.02, `${S.name}: matches its baseline (mean difference ${r.mean.toFixed(2)}, ${(r.off * 100).toFixed(2)} % of pixels off${r.size ? `, size ${r.size}` : ''})`);
  }
}
