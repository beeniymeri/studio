// Roadmap item 11: cloud render farm — the studio sends a job, a worker (cloud/render-worker.mjs) renders it in a
// headless browser with the real studio, the studio shows the progress and downloads the images.
// With GPU=1 the worker renders with PROFIN Render (WebGPU); without a GPU only the dialog and the queue are checked.
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 11 · cloud render farm';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const cloud = path.resolve(here, '../../../../cloud');
  const { createServer } = await import(pathToFileURL(path.join(cloud, 'server.mjs')).href);
  const { work } = await import(pathToFileURL(path.join(cloud, 'render-worker.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true, workerToken: 'wk-test' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // a saved scene and the current view, from the dialog
    const sent = await t.app(async (base) => {
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ana@example.com'); await app.cloud.verify(r.devToken); app.closeModal();
      app.viewer.setView('iso');
      await new Promise((r) => setTimeout(r, 800));
      app.cmd('add-scene');
      await new Promise((r) => setTimeout(r, 300));
      app.closeModal();
      app.cmd('render-cloud');
      for (let k = 0; k < 50 && !document.querySelector('[data-rf-go]'); k++) await new Promise((r) => setTimeout(r, 100));
      const pick = (sel, v) => { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
      document.querySelector('[data-rf-scene="0"]').click();
      pick('[data-rf="quality"]', 'draft'); pick('[data-rf="output"]', 'preview');
      const label = document.querySelector('[data-rf-go]').textContent;
      // the test sends with a sample cap (the dialog sends the tier's own count)
      const { sendRender } = await import('./js/modules/render-farm.js');
      const gpu = !!(navigator.gpu && (await navigator.gpu.requestAdapter()));
      const job = await sendRender(app, { quality: 'draft', output: 'preview', scenes: [0], current: true, samples: 32 });
      return { label, job, gpu };
    }, base);
    t.check(/^Render 2 views · € 0\.10$/.test(sent.label.trim()) || /^Render 2 views · € 0\.20$/.test(sent.label.trim()), `the dialog prices the job before sending ("${sent.label.trim()}")`);
    t.check(sent.job.price === 0.2, `the server prices it from the tiers (€ ${sent.job.price}: 2 views × the € 0.10 minimum)`);
    if (!sent.gpu) {
      const q = await t.app(async (id) => (await app.cloud.api('GET', `/api/renders/${id}`)).status, sent.job.id);
      t.check(q === 'queued', 'the job waits in the queue for a GPU worker');
      console.log('  (skipped) rendering on a worker: run with GPU=1 on a machine with a GPU (software rendering takes minutes per view)');
      return;
    }
    // the worker, in its own headless page of the same browser
    const t0 = Date.now();
    const res = await work({ api: base, token: 'wk-test', studioUrl: t.page.url(), browser: t.page.context().browser(), name: 'walkthrough', once: true, log: () => {}, timeoutMs: 8 * 60e3 });
    t.check(res?.status === 'done' && res.images === 2, `the worker rendered both views in ${Math.round((Date.now() - t0) / 1000)} s (${res?.status}, ${res?.images} images${res?.error ? `: ${res.error}` : ''})`);
    // back in the studio: the job is done, the images download
    const back = await t.app(async (id) => {
      app.closeModal(); app.cmd('render-cloud'); // the dialog as the user opens it again
      for (let k = 0; k < 40; k++) { if (document.querySelector('[data-rf-file]')) break; await new Promise((r) => setTimeout(r, 250)); }
      const job = await app.cloud.api('GET', `/api/renders/${id}`);
      const r = await fetch(`${app.cloud.base}/api/renders/${id}/files/${job.files[0]}`, { headers: { Authorization: `Bearer ${app.cloud.token}` } });
      const blob = await r.blob(), img = await createImageBitmap(blob);
      const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, img.width, img.height).data; let lit = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 60) lit++;
      const tl = await app.cloud.api('GET', `/api/projects/${app.cloudSync.project.id}/timeline`);
      return { status: job.status, files: job.files, size: [img.width, img.height], lit: lit / (px.length / 4), buttons: document.querySelectorAll('[data-rf-file]').length, tl: tl.map((e) => e.text) };
    }, sent.job.id);
    t.check(back.status === 'done' && back.files.length === 2 && back.buttons === 2, `the studio lists the finished job with its images (${back.files.join(', ')})`);
    t.check(back.size.join('×') === '640×360' && back.lit > 0.3, `a rendered image at the chosen size (${back.size.join('×')}, ${(back.lit * 100).toFixed(0)} % lit pixels)`);
    t.check(back.tl.some((x) => /^Cloud render sent: 2 views/.test(x)) && back.tl.includes('Cloud render finished: 2 images'), 'the project timeline has the job');
    await t.app(() => app.closeModal());
  } finally { await server.closeAll(); }
}
