// Roadmap item 26: large-project performance — instancing, level of detail for heavy models, the engine worker, the
// frame budget. Frame times here come from software GL (SwiftShader): they are reported, and checked against the
// 16 ms budget only on a real GPU (GPU=1).
export const name = 'Item 26 · large-project performance';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  // 220 units: the kitchen's units copied in rows across a big room (identical definitions, as in a real large job)
  const big = await t.app(async () => {
    const M = app.model, src = [...M.instances.values()].filter((i) => M.definitions.get(i.defId).kind === 'cabinet').slice(0, 11);
    M.op('Many units', () => {
      for (let row = 0; row < 20; row++) for (const [k, i] of src.entries()) M.addInstance(i.defId, [k * 700, -3000 - row * 800, 0], 0);
    });
    await new Promise((r) => setTimeout(r, 600));
    app.viewer.setView('iso');
    await new Promise((r) => setTimeout(r, 1500));
    return { units: M.instances.size, distinct: new Set([...M.instances.values()].map((i) => i.defId)).size };
  });
  t.check(big.units >= 220, `a project of ${big.units} units (${big.distinct} different definitions)`);

  // ---- instancing: draw calls with and without
  const perf = await t.app(async () => {
    const P = await import('./js/modules/performance.js'), V = app.viewer;
    V.batcher.setEnabled(false);
    const off = await P.profile(app, 20);
    V.batcher.setEnabled(true);
    const on = await P.profile(app, 20);
    return { off, on };
  });
  t.check(perf.on.calls * 3 <= perf.off.calls, `identical units drawn together: ${perf.off.calls} → ${perf.on.calls} draw calls (${perf.on.batches} groups, ${perf.on.batchedUnits} of ${perf.on.units} units)`);
  t.check(perf.on.triangles <= perf.off.triangles * 1.25 && perf.on.triangles >= perf.off.triangles * 0.98, `the same picture: ${perf.off.triangles.toLocaleString('en-GB')} vs ${perf.on.triangles.toLocaleString('en-GB')} triangles (groups are culled as a whole)`);
  console.log(`  (frame time, ${process.env.GPU ? 'GPU' : 'software GL'}: ${perf.off.avg.toFixed(1)} ms without, ${perf.on.avg.toFixed(1)} ms with instancing; 95 %: ${perf.on.p95.toFixed(1)} ms)`);
  if (process.env.GPU) t.check(perf.on.p95 < 16, `within the 16 ms budget on this GPU (${perf.on.p95.toFixed(1)} ms)`);

  // picking, selection, exports still see every unit
  const pick = await t.app(async () => {
    const V = app.viewer, M = app.model;
    const id = [...V.batcher.batched][5], o = V.objects.get(id);
    const box = new (o.position.constructor)(); // a Vector3
    new (await import('three')).Box3().setFromObject(o).getCenter(box);
    const s = box.clone().project(V.camera), r = V.renderer.domElement.getBoundingClientRect();
    V.setPointer({ clientX: r.left + (s.x + 1) / 2 * r.width, clientY: r.top + (1 - s.y) / 2 * r.height });
    const hit = V.pickAny?.();
    M.select([id]);
    V.batcher.rebuild();
    const left = !V.batcher.batched.has(id), layer = (() => { let l = -1; o.traverse((c) => { if (c.isMesh && l < 0) l = c.layers.mask; }); return l; })();
    M.clearSelection(); V.batcher.rebuild();
    let meshes = 0, inst = 0; V.exportWrap().traverse((c) => { if (c.isInstancedMesh) inst++; else if (c.isMesh) meshes++; });
    return { hitId: hit?.id || hit?.instId || (typeof hit === 'string' ? hit : null), id, left, layer, inst, meshes };
  });
  t.check(pick.hitId != null, `a batched unit can still be picked under the mouse (${pick.hitId === pick.id ? 'the same unit' : `unit ${pick.hitId}`})`);
  t.check(pick.left && pick.layer === 1, 'a selected unit leaves its group and draws itself');
  t.check(pick.inst === 0 && pick.meshes > 1000, `exports see plain meshes only (${pick.meshes} meshes, no instanced copies)`);

  // ---- level of detail: a heavy imported model
  const lod = await t.app(async () => {
    const MI = await import('./js/modules/model-import.js'), THREE = await import('three'), V = app.viewer;
    const g = new THREE.SphereGeometry(400, 320, 160); // ≈ 100 k triangles
    const parts = [{ name: 'Sphere', pos: g.attributes.position.array, nor: g.attributes.normal.array, uv: g.attributes.uv.array, idx: Uint32Array.from(g.index.array), props: { name: 'Sphere', color: '#c8c8c8', opacity: 1 } }];
    const asset = MI.makeAsset(parts, 'LOD test');
    MI.putAsset(app.model, asset);
    const def = MI.makeDef(app.model, asset, parts, { unit: 'mm', up: 'z' });
    let id;
    app.model.op('Place model', () => { const d = app.model.addDefinition(def); id = app.model.addInstance(d.id, [0, 3000, 0], 0).id; });
    await new Promise((r) => setTimeout(r, 400));
    const tris = (gg) => (gg.index ? gg.index.count : gg.attributes.position.count) / 3;
    let m = null; V.objects.get(id).traverse((c) => { if (c.isMesh && c.userData.prim?.t === 'mesh') m = c; });
    if (!m) return { none: true, assetTris: asset.tris };
    const view = tris(m.geometry);
    const { renderDetail } = await import('./js/view/batching.js');
    renderDetail(V, true); const render = tris(m.geometry);
    renderDetail(V, false); const back = tris(m.geometry);
    return { assetTris: asset.tris, view, render, back };
  });
  t.check(!lod.none && lod.view < lod.render / 3, `a ${Math.round(lod.assetTris / 1000)} k-triangle model is drawn with ${Math.round(lod.view / 1000)} k in the viewport`);
  t.check(lod.render === lod.assetTris && lod.back === lod.view, 'renders swap the full mesh in, and back afterwards');

  // ---- the engine worker: opening the big project builds its definitions off the main thread
  const w = await t.app(async () => {
    const json = app.model.toJSON();
    const E = await import('./js/core/engine-pool.js');
    const done = new Promise((r) => { const f = (type, d) => { if (type === 'built') r(d); }; app.viewer.on(f); });
    const t0 = performance.now();
    app.model.load(json);
    const sync = performance.now() - t0; // what the load itself blocked
    const d = await Promise.race([done, new Promise((r) => setTimeout(() => r(null), 15000))]);
    return { sync: Math.round(sync), built: d, stats: { ...E.engineStats }, objects: app.viewer.objects.size, units: app.model.instances.size };
  });
  t.check(w.built && w.stats.built > 0 && !w.stats.broken, `opening ${w.units} units: the worker built ${w.stats.built} definitions (${w.stats.workerMs} ms in the worker), checked against the main thread (${w.stats.used} new in the cache: this project was already built here)`);
  t.check(w.objects === w.units, `then the scene has every unit (${w.objects})`);
  console.log(`  (the load call itself returned after ${w.sync} ms)`);
}
