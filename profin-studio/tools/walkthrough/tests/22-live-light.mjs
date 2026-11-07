// Roadmap item 9: Live light — the interactive path-traced preview. With a GPU (GPU=1): orbiting stays above 20 fps
// and the image settles (32 samples) in under two seconds. Without WebGPU: the button says why it can't start.
export const name = 'Item 9 · Live light (interactive path-traced preview)';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const gpu = await t.app(async () => !!(navigator.gpu && (await navigator.gpu.requestAdapter())));
  const ui = await t.app(() => ({ btn: !!document.querySelector('#viewctl #live-light-btn'), cmd: !!app.studio.setLive }));
  t.check(ui.btn && ui.cmd, 'the sun button is in the view controls');
  if (!gpu) {
    const r = await t.app(async () => {
      const toasts = []; const f = app.toast.bind(app); app.toast = (m, ...a) => { toasts.push(String(m)); return f(m, ...a); };
      await app.commands?.['live-light']?.(app) ?? app.cmd('live-light');
      await new Promise((r) => setTimeout(r, 1500));
      return { toasts, live: !!app.studio.settings.live, active: app.studio.active };
    });
    t.check(r.toasts.some((x) => /needs PROFIN Render \(WebGPU\)/.test(x)) && !r.live && !r.active, `without WebGPU it says why and changes nothing ("${r.toasts.find((x) => /WebGPU/.test(x))}")`);
    console.log('  (skipped) frame rate and settle time: run with GPU=1 on a machine with a GPU');
    return;
  }
  const started = await t.app(async () => {
    const S = app.studio, t0 = performance.now();
    app.cmd('live-light');
    for (let k = 0; k < 600 && !(S.settings.live && S.pr && S.pr.samples > 0); k++) await new Promise((r) => setTimeout(r, 50));
    const box = document.querySelector('#live-light-btn').classList.contains('on');
    return { ms: Math.round(performance.now() - t0), live: S.settings.live, engine: S.engine, W: S.pr?.W, H: S.pr?.H, cw: app.viewer.container.clientWidth, ch: app.viewer.container.clientHeight, on: box, pill: document.querySelector('#status-livelight')?.textContent };
  });
  t.check(started.live && started.engine === 'profin' && started.on, `Live light starts PROFIN Render in ${started.ms} ms`);
  t.check(Math.abs(started.W - started.cw / 4) <= 2 || Math.abs(started.W - started.cw / 6) <= 2, `at a quarter of the viewport (${started.W} × ${started.H} for ${started.cw} × ${started.ch})`);
  // orbit for 3 s with the camera, counting frames
  const orbit = await t.app(async () => {
    const S = app.studio, V = app.viewer, C = V.controls;
    await new Promise((r) => setTimeout(r, 1500));
    let frames = 0, run = true;
    const raf = () => { frames++; if (run) requestAnimationFrame(raf); }; requestAnimationFrame(raf);
    const t0 = performance.now();
    while (performance.now() - t0 < 3000) {
      const p = V.camera.position.clone().sub(C.target); p.applyAxisAngle(V.camera.up, 0.012); V.camera.position.copy(C.target).add(p); V.camera.lookAt(C.target); C.update();
      await new Promise((r) => requestAnimationFrame(r));
    }
    run = false;
    const fps = frames / ((performance.now() - t0) / 1000);
    const tStop = performance.now(); let settle = null;
    while (performance.now() - tStop < 8000) { if (S.pr.samples >= 32 || S.pr.done) { settle = performance.now() - tStop; break; } await new Promise((r) => setTimeout(r, 15)); }
    await new Promise((r) => setTimeout(r, 300));
    return { fps, settle, samples: S.pr.samples, done: S.pr.done, scale: S.liveScale, pill: document.querySelector('#status-livelight')?.textContent };
  });
  t.check(orbit.fps > 20, `orbiting with Live light on: ${orbit.fps.toFixed(0)} fps (at ${orbit.scale < 0.2 ? '1/6' : '1/4'} resolution)`);
  t.check(orbit.settle != null && orbit.settle < 2000, `the image settles (32 samples, denoised every 8th) ${orbit.settle == null ? 'not within 8 s' : `in ${(orbit.settle / 1000).toFixed(2)} s`} after the camera stops`);
  t.check(/^Live light · \d+ samples/.test(orbit.pill || ''), `the status pill shows the samples ("${orbit.pill}")`);
  // a change to the project shows up; turning it off restores the studio settings
  const after = await t.app(async () => {
    const S = app.studio, M = app.model;
    const i = [...M.instances.values()].find((x) => M.definitions.get(x.defId).kind === 'cabinet');
    const before = S.pr.samples;
    M.op('Nudge', () => M.updateInstance(i.id, (x) => { x.pos = [x.pos[0] + 50, x.pos[1], x.pos[2]]; }));
    let rebuilt = false;
    for (let k = 0; k < 100; k++) { await new Promise((r) => setTimeout(r, 50)); if (S.pr.samples < before) { rebuilt = true; break; } }
    app.cmd('live-light');
    await new Promise((r) => setTimeout(r, 400));
    return { rebuilt, active: S.active, live: S.settings.live, quality: S.settings.quality, pill: document.querySelector('#status-livelight')?.hidden };
  });
  t.check(after.rebuilt, 'an edit rebuilds the render scene (the samples start again)');
  t.check(!after.active && !after.live && after.quality !== 'live' && after.pill, `the sun button turns it off and the render settings come back (quality ${after.quality})`);
}
