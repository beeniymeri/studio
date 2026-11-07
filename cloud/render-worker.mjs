// PROFIN cloud render worker (roadmap item 11): a GPU machine runs this next to a Chromium (or Edge) with WebGPU.
// It claims jobs from the cloud service, opens the studio headless, loads the job's project, renders every view
// with PROFIN Render (the same engine as in the studio) and uploads the PNGs — and, if asked, the render elements.
//
//   API=https://cloud.example.com WORKER_TOKEN=… STUDIO_URL=https://studio.example.com/ node render-worker.mjs
//   BROWSER_PATH=/usr/bin/google-chrome (default: Playwright's Chromium) · WORKER_NAME=gpu-1 · POLL_MS=5000
//
// Needs playwright-core (npm install playwright-core@1.48.2) and a GPU the browser can use for WebGPU.
// Without WebGPU the studio falls back to its WebGL path tracer, which is much slower.
import { fileURLToPath } from 'url';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One worker loop. `once`: handle at most one job and return its result (tests). */
export async function work({ api, token, studioUrl, browser, name = 'worker', once = false, pollMs = 5000, log = console.log, timeoutMs = 30 * 60e3 } = {}) {
  const call = async (method, path, body, raw) => {
    const r = await fetch(`${api.replace(/\/$/, '')}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'X-Worker': name, ...(raw ? { 'Content-Type': 'image/png' } : body ? { 'Content-Type': 'application/json' } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `${method} ${path}: ${r.status}`);
    return d;
  };
  for (;;) {
    const { job } = await call('POST', '/api/worker/claim');
    if (!job) { if (once) return null; await sleep(pollMs); continue; }
    log(`job ${job.id}: ${job.scenes.length} view(s), ${job.settings.quality}, ${job.settings.output}`);
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    let error = null, images = 0;
    try {
      await page.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('profin-tour-done', '1'); } catch { /* storage off */ } });
      await page.goto(studioUrl, { waitUntil: 'load' });
      await page.waitForFunction(() => window.app?.viewer && window.app?.studio, null, { timeout: 120000 });
      await page.exposeFunction('__farmImage', async (file, dataUrl) => { await call('PUT', `/api/worker/jobs/${job.id}/files/${encodeURIComponent(file)}`, null, Buffer.from(dataUrl.split(',')[1], 'base64')); images++; });
      await page.exposeFunction('__farmProgress', async (progress, note) => (await call('POST', `/api/worker/jobs/${job.id}/progress`, { progress, note })).cancel);
      const out = await page.evaluate(async ({ job, timeoutMs }) => {
        await new Promise((r) => setTimeout(r, 400));
        app.closeModal();
        app.model.load(job.data);
        await new Promise((r) => setTimeout(r, 1500));
        const S = app.studio, safe = (s) => String(s).normalize('NFD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'view';
        await S.start({ engine: 'profin', quality: job.settings.quality, output: job.settings.output, ...(job.settings.lighting ? { lighting: job.settings.lighting } : {}), ...(job.settings.samples ? { samples: job.settings.samples } : {}) });
        const engine = S.engine;
        let cancelled = false, at = 0;
        const n = job.scenes.length;
        S.on((t, d) => { if (t === 'progress' && d.target) window.__farmProgress((at + Math.min(1, d.samples / d.target)) / n, `view ${at + 1} of ${n}: ${d.samples} samples`).then((c) => { if (c) { cancelled = true; S.batch = null; } }); });
        await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('Render timed out')), timeoutMs);
          S.on((type) => { if (type === 'batchDone') { clearTimeout(t); resolve(); } });
          S.renderBatch(job.scenes, async (name, url) => {
            const k = at++;
            await window.__farmImage(`${String(k + 1).padStart(2, '0')}-${safe(name)}.png`, url);
            if (job.settings.elements && S.engine === 'profin') {
              const el = await S.renderElements();
              for (const [e, u] of [['albedo', el.albedo], ['normal', el.normal], ['depth', el.depth]]) if (u) await window.__farmImage(`${String(k + 1).padStart(2, '0')}-${safe(name)}-${e}.png`, u);
            }
            if (cancelled) { clearTimeout(t); resolve(); }
          });
        });
        S.stop();
        return { engine, cancelled };
      }, { job, timeoutMs });
      log(`job ${job.id}: ${images} image(s) with ${out.engine}${out.cancelled ? ' (cancelled)' : ''}`);
    } catch (e) { error = e.message || String(e); log(`job ${job.id} failed: ${error}`); }
    finally { await page.close().catch(() => {}); }
    const r = await call('POST', `/api/worker/jobs/${job.id}/done`, error ? { error } : {});
    if (once) return { id: job.id, status: r.status, images, error };
  }
}

// run directly
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { chromium } = await import('playwright-core');
  const env = process.env;
  if (!env.API || !env.WORKER_TOKEN || !env.STUDIO_URL) { console.error('Set API, WORKER_TOKEN and STUDIO_URL.'); process.exit(1); }
  const browser = await chromium.launch({ ...(env.BROWSER_PATH ? { executablePath: env.BROWSER_PATH } : {}), headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-features=Vulkan'] });
  const name = env.WORKER_NAME || `worker-${process.pid}`;
  console.log(`PROFIN render worker ${name} → ${env.API}`);
  for (;;) {
    try { await work({ api: env.API, token: env.WORKER_TOKEN, studioUrl: env.STUDIO_URL, browser, name, pollMs: Number(env.POLL_MS || 5000) }); }
    catch (e) { console.error('worker:', e.message); await sleep(10000); }
  }
}
