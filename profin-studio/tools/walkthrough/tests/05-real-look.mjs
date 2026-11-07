// Roadmap item 8: the real-life look (wizard finish, film grain and lens fringing, the Photo recipe).
export const name = 'Item 8 · real-life look';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true, wallH: 720 });

  // ---- wizard finish: sockets, worktop edges, shadow gap, skirting on the free walls
  const w = await t.app(async () => {
    const M = app.model, { buildDef } = await import('./js/core/catalog.js'), { collect } = await import('./js/ui/reports.js');
    const { unitsOf } = await import('./js/ui/drawings.js'), { skirtingRuns } = await import('./js/modules/floors.js');
    const inst = (f) => [...M.instances.values()].filter((i) => f(M.definitions.get(i.defId)));
    const socks = inst((d) => d.spec?.family === 'socket').map((i) => i.pos);
    const top = Math.max(...inst((d) => d.kind === 'worktop').map((i) => i.pos[2] + M.definitions.get(i.defId).spec.t));
    const hob = inst((d) => /^HB/.test(d.code))[0], sink = inst((d) => /^S\d/.test(d.code))[0];
    const wall = [...M.definitions.values()].find((d) => d.spec?.type === 'wall');
    const data = buildDef(wall, (x) => M.definitions.get(x));
    const shadow = data.prims.filter((p) => p.code === 'SHADOW');
    const parts = collect(M).parts.filter((p) => /shadow/i.test(p.name)).length + unitsOf(M).flatMap((u) => u.data.parts).filter((p) => /shadow/i.test(p.name)).length;
    const edges = [...M.definitions.values()].filter((d) => d.kind === 'worktop').map((d) => d.spec.edge);
    const sk = M.room.skirting, runs = skirtingRuns(M.room, sk), back = M.room.walls[0];
    const backRuns = runs.filter((r) => r.wall?.id === back.id).reduce((a, r) => a + r.len, 0);
    const freeLen = runs.reduce((a, r) => a + r.len, 0);
    // sockets clear of the hob and sink (in plan, along the back wall)
    const clear = socks.every((p) => !(sink && p[1] === 0 && p[0] + 160 > sink.pos[0] - 50 && p[0] < sink.pos[0] + M.definitions.get(sink.defId).spec.w + 50));
    return { socks: socks.length, z: socks.map((p) => p[2] - top), clear, shadow: shadow.length, shadowH: shadow[0]?.size[2], parts, edges, skOn: sk?.on, backRuns, freeLen, hasHob: !!hob };
  });
  t.check(w.socks >= 2, `sockets above the worktop (${w.socks})`);
  t.check(w.z.every((z) => z === 220), 'they sit 220 mm above the worktop');
  t.check(w.clear, 'none behind the sink');
  t.check(w.edges.length && w.edges.every((e) => e === 'pencil'), `worktops get a rounded front edge (${w.edges})`);
  t.check(w.shadow === 1 && w.shadowH === 2, 'wall units have a 2 mm shadow gap');
  t.check(w.parts === 0, 'the shadow gap is never a part (cut list, production)');
  t.check(w.skOn && w.backRuns === 0 && w.freeLen > 1000, `skirting runs along the free walls only (${Math.round(w.freeLen)} mm, none behind the back run)`);

  // ---- display: grain and lens fringing default off, the Photo recipe sets them
  const look = await t.app(async () => {
    const L = await import('./js/render/look.js'), R = await import('./js/modules/light-recipes.js');
    const d = L.defaultLook(), s = L.lookToSettings({ ...d, grain: 0.15, chroma: 0.3 });
    const P = R.RECIPES.photo;
    return { d: [d.grain, d.chroma], s: [s.grain, s.chroma], photo: P && { look: P.look, lens: P.lens, label: P.label }, slider: !!(await import('./js/render/ui.js')).lookSection };
  });
  t.check(look.d[0] === 0 && look.d[1] === 0, 'film grain and lens fringing are off by default');
  t.check(look.s[0] === 0.15 && look.s[1] === 0.3, 'the look passes them to the renderer');
  t.check(look.photo?.look.grain === 0.15 && look.photo?.look.chroma === 0.3 && look.photo.look.glare === 0.2 && look.photo.look.vignette === 0.3 && look.photo.lens, 'the Photo recipe: grain 0.15, fringing 0.3, glare 0.2, vignette 0.3, lens by shot');

  // ---- the display shader still compiles (when this browser has WebGPU)
  const wgsl = await t.app(async () => {
    if (!navigator.gpu) return 'no WebGPU';
    const ad = await navigator.gpu.requestAdapter();
    if (!ad) return 'no adapter';
    const dev = await ad.requestDevice(), seen = new Set();
    const load = async (f) => { if (seen.has(f)) return ''; seen.add(f); const src = await (await fetch(`js/render/shaders/${f}`)).text(); const out = []; for (const line of src.split('\n')) { const m = /^\s*#include\s+"([^"]+)"/.exec(line); out.push(m ? await load(m[1]) : line); } return out.join('\n'); };
    const info = await dev.createShaderModule({ code: await load('display.wgsl') }).getCompilationInfo();
    return info.messages.filter((m) => m.type === 'error').map((m) => `${m.lineNum}: ${m.message}`).join('; ') || 'ok';
  });
  if (/^no /.test(wgsl)) console.log(`  (skipped) display.wgsl compile check: ${wgsl}`);
  else t.check(wgsl === 'ok', `display.wgsl compiles (${wgsl})`);

  // ---- the pricing ignores what is only for the picture
  const price = await t.app(async () => {
    const { priceOf } = await import('./js/core/pricing.js');
    const M = app.model, before = priceOf(M, app.priceBook()).total;
    const wall = [...M.definitions.values()].filter((d) => d.spec?.type === 'wall');
    for (const d of wall) d.spec.shadowGap = false;
    const after = priceOf(M, app.priceBook()).total;
    for (const d of wall) d.spec.shadowGap = true;
    return Math.abs(after - before);
  });
  t.check(price < 0.01, 'the shadow gap does not change the price');
}
