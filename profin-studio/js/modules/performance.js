// Large-project performance (roadmap item 26): Tools ▸ View ▸ Performance… measures the viewport — frame time over
// 60 frames (average and 95th percentile), draw calls, triangles — against the budget (a frame under 16 ms with
// 200 units on an integrated GPU), and switches the instanced drawing of identical units on or off.
import { register, REGISTRY } from '../core/registry.js';
import { engineStats } from '../core/engine-pool.js';

export const BUDGET_MS = 16;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Draw `frames` frames back to back and time them: { avg, p95, calls, triangles, units, batches, batchedUnits }. */
export async function profile(app, frames = 60) {
  const V = app.viewer, R = V.renderer;
  V.batcher?.rebuild();
  const times = [];
  for (let i = 0; i < frames; i++) {
    const t0 = performance.now();
    R.render(V.scene, V.camera);
    R.getContext().finish?.(); // wait for the GPU, or the timing only measures the CPU side
    times.push(performance.now() - t0);
    if (i % 10 === 9) await new Promise((r) => setTimeout(r, 0));
  }
  R.info.reset?.();
  R.render(V.scene, V.camera);
  const info = R.info.render;
  times.sort((a, b) => a - b);
  const templates = new Set([...V.objects.values()].map((o) => `${o.userData.defId}|${o.userData.tkey}`)).size;
  V.needsRender = true;
  const B = V.batcher?.stats || {};
  return { avg: times.reduce((a, t) => a + t, 0) / times.length, p95: times[Math.floor(times.length * 0.95)], calls: info.calls, triangles: info.triangles, units: app.model.instances.size, templates, batches: B.batches || 0, batchedUnits: B.units || 0, batchMeshes: B.meshes || 0, batching: !!V.batcher?.enabled, engine: { ...engineStats } };
}

async function dialog(app) {
  const body = app.modal('Performance', '<p class="hint">Measuring…</p>', { narrow: true });
  const draw = async () => {
    const p = await profile(app);
    const ok = p.p95 <= BUDGET_MS;
    body.innerHTML = `<table class="grid"><tbody>
      <tr><td>Frame time</td><td class="num">${p.avg.toFixed(1)} ms average · ${p.p95.toFixed(1)} ms (95 %)</td></tr>
      <tr><td>Draw calls</td><td class="num">${p.calls}</td></tr>
      <tr><td>Triangles</td><td class="num">${p.triangles.toLocaleString('en-GB')}</td></tr>
      <tr><td>Units</td><td class="num">${p.units} (${p.templates} different)</td></tr>
      <tr><td>Drawn together</td><td class="num">${p.batching ? `${p.batchedUnits} units in ${p.batches} groups` : 'off'}</td></tr>
      ${p.engine.runs ? `<tr><td>Engine worker</td><td class="num">${p.engine.broken ? `off: ${esc(p.engine.broken)}` : `${p.engine.used} definitions, ${p.engine.workerMs} ms`}</td></tr>` : ''}</tbody></table>
      <p class="${ok ? 'ok' : 'warn'}">${ok ? '✓' : '!'} Budget: a frame under ${BUDGET_MS} ms (the target is 200 units on an integrated GPU). ${ok ? 'Within it here.' : 'Over it here: fewer shadows, edges off or a simpler style help (View ▸ Style).'}</p>
      <label class="check"><input type="checkbox" data-perf="batch" ${p.batching ? 'checked' : ''}/> Draw identical units together (instancing)</label>
      <div class="btn-row"><button class="btn" data-perf="again">Measure again</button></div>`;
  };
  body.onchange = (e) => { if (e.target.dataset.perf === 'batch') { app.viewer.batcher?.setEnabled(e.target.checked); draw(); } };
  body.onclick = (e) => { if (e.target.dataset?.perf === 'again') draw(); };
  await draw();
}
register.command('perf-profile', dialog, { menu: 'tools', label: 'Performance…', group: 'View', desc: 'Frame time, draw calls and triangles against the budget; instanced drawing of identical units' });
register.sq({ 'Performance…': 'Performanca…', Performance: 'Performanca', 'Measure again': 'Mat përsëri', 'Draw identical units together (instancing)': 'Vizato njësitë e njëjta së bashku (instancim)' });
void REGISTRY;
