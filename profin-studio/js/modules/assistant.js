// AI assistant (roadmap item 24): Tools ▸ Kitchen ▸ Assistant…
//   1. A structured action API over the app (ACTIONS below: move, rotate, delete, set_width, set_style, set_material,
//      set_handle, add_unit, open) — the same actions the model may use.
//   2. Prompt → plan: the request and a compact description of the project go to the cloud (/api/assistant: Claude
//      with structured outputs, the key stays on the server); the plan comes back as actions, the designer sees and
//      ticks them, and the approved ones run as ONE undo step.
//   3. Layout suggestions: three wizard layouts for this room, each scored by the appliance checks (item 7) and the
//      work triangle (sink, hob, fridge), with a picture; one click builds the chosen one.
//   4. Finishes in plain words ("oak fronts, white worktop") — through the plan, and offline with the built-in parser
//      when no assistant is set up.
// Must not import js/core/catalog.js statically.
import { register } from '../core/registry.js';
import { STYLES, BOARDS, materialName, board } from '../core/materials.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const R = Math.round;
const PART_GROUPS = { front: ['Fronts'], body: ['Carcass'], worktop: ['Worktops'], floor: ['Floors'], walls: ['Walls'] };

// ---------------------------------------------------------------- 1. the action API
/** Every action changes the model directly; run them inside one model.op (runPlan). Each returns a note or throws. */
export const ACTIONS = {
  move: (app, a) => { for (const id of a.ids) app.model.updateInstance(id, (i) => { i.pos = [R(i.pos[0] + (a.dx || 0)), R(i.pos[1] + (a.dy || 0)), R(i.pos[2] + (a.dz || 0))]; }); return `moved ${a.ids.length}`; },
  rotate: (app, a) => { for (const id of a.ids) app.model.updateInstance(id, (i) => { i.rot = (((i.rot + (a.angle || 0)) % 360) + 360) % 360; }); return `turned ${a.ids.length}`; },
  delete: (app, a) => { for (const id of a.ids) app.model.removeInstance(id); return `removed ${a.ids.length}`; },
  set_width: (app, a) => {
    const M = app.model;
    for (const id of a.ids) {
      const i = M.instances.get(id);
      if (M.instancesOf(i.defId).length > 1) M.makeUnique(id); // only this copy changes
      M.updateDefinition(M.instances.get(id).defId, (d) => { if (d.spec) d.spec.w = R(a.width); });
    }
    return `width ${R(a.width)} mm`;
  },
  set_style: (app, a, lib) => {
    const st = STYLES.find((s) => s.id === a.style), M = app.model;
    if (!st) throw new Error(`no style ${a.style}`);
    for (const d of M.definitions.values()) {
      if (d.kind === 'cabinet') lib.applyStyle(d.spec, st);
      if (d.kind === 'panel' && d.spec.label === 'Filler') d.spec.mat = st.front;
      if (d.kind === 'worktop') { d.spec.mat = st.worktop; d.spec.t = board(st.worktop)?.t || d.spec.t; }
      M.emit('definition', { id: d.id });
    }
    M.updateRoom((r) => { r.floorMat = st.floor; r.wallMat = st.walls; r.walls.forEach((w) => { delete w.mat; }); });
    return `style ${st.name}`;
  },
  set_material: (app, a) => {
    const M = app.model, part = a.part;
    if (!materialName(a.material) || materialName(a.material) === a.material && !board(a.material)) throw new Error(`no material ${a.material}`);
    if (part === 'floor' || part === 'walls') { M.updateRoom((r) => { if (part === 'floor') r.floorMat = a.material; else { r.wallMat = a.material; r.walls.forEach((w) => { delete w.mat; }); } }); return `${part}: ${materialName(a.material)}`; }
    const defs = a.ids?.length ? [...new Set(a.ids.map((id) => M.instances.get(id)?.defId).filter(Boolean))] : [...M.definitions.keys()];
    for (const id of defs) M.updateDefinition(id, (d) => {
      if (part === 'worktop' && d.kind === 'worktop') { d.spec.mat = a.material; d.spec.t = board(a.material)?.t || d.spec.t; }
      if (d.kind === 'cabinet' && (part === 'front' || part === 'body')) d.spec.mat[part] = a.material;
    });
    return `${part}: ${materialName(a.material)}`;
  },
  set_handle: (app, a) => {
    const M = app.model, defs = a.ids?.length ? [...new Set(a.ids.map((id) => M.instances.get(id)?.defId).filter(Boolean))] : [...M.definitions.keys()];
    for (const id of defs) M.updateDefinition(id, (d) => { if (d.kind === 'cabinet' && d.spec.handle) d.spec.handle.code = a.code; });
    return `handles ${a.code}`;
  },
  add_unit: (app, a, lib) => {
    const it = lib.CATALOG.find((c) => c.code === a.code);
    if (!it) throw new Error(`no catalogue unit ${a.code}`);
    const d = app.model.addDefinition(lib.fromCatalog(it));
    app.model.addInstance(d.id, [R(a.x || 0), R(a.y || 0), 0], a.angle || 0);
    return `added ${it.name}`;
  },
  open: (app, a) => { for (const id of a.ids) app.model.updateInstance(id, (i) => { i.open = !!a.open; }); return a.open ? 'opened' : 'closed'; },
};
/** Check an action against the project: unknown ids are dropped; returns { ok, action, problem }. */
export function validate(app, a) {
  const M = app.model, ids = (a.ids || []).filter((id) => M.instances.has(id));
  const needIds = ['move', 'rotate', 'delete', 'set_width', 'open'].includes(a.op);
  if (!ACTIONS[a.op]) return { ok: false, problem: `unknown action ${a.op}` };
  if (needIds && !ids.length) return { ok: false, problem: `${a.op}: none of the units exist` };
  if (a.op === 'set_width' && !(a.width >= 100 && a.width <= 3000)) return { ok: false, problem: `width ${a.width} mm is out of range` };
  if (a.op === 'set_material' && !PART_GROUPS[a.part]) return { ok: false, problem: `set_material needs a part` };
  return { ok: true, action: { ...a, ids } };
}
/** Run approved actions as one undo step. Returns the notes (and the problems of the ones that could not run). */
export async function runPlan(app, actions, name = 'Assistant') {
  const [cat, wiz] = await Promise.all([import('../core/catalog.js'), import('../core/wizard.js')]);
  const lib = { CATALOG: cat.CATALOG, fromCatalog: cat.fromCatalog, applyStyle: wiz.applyStyle };
  const notes = [];
  app.model.op(name, () => {
    for (const a of actions) {
      const v = validate(app, a);
      if (!v.ok) { notes.push(`skipped: ${v.problem}`); continue; }
      try { notes.push(ACTIONS[a.op](app, v.action, lib)); } catch (e) { notes.push(`skipped: ${e.message}`); }
    }
    app.model.emit('reset', { cause: 'assistant' });
  });
  return notes;
}

// ---------------------------------------------------------------- 2. the project for the model
export async function contextOf(app) {
  const M = app.model, cat = await import('../core/catalog.js');
  const units = [...M.instances.values()].map((i) => { const d = M.definitions.get(i.defId); return { id: i.id, label: d.label || d.name, code: d.name, kind: d.kind, type: d.spec?.type || null, w: d.spec?.w ?? null, h: d.spec?.h ?? null, d: d.spec?.d ?? null, pos: i.pos.map(R), rot: i.rot, front: d.spec?.mat?.front || null, body: d.spec?.mat?.body || null }; });
  const mats = (g) => [...BOARDS, ...M.materials].filter((b) => g.includes(b.group)).map((b) => ({ code: b.code, name: b.name }));
  const xs = M.room.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = M.room.walls.flatMap((w) => [w.a[1], w.b[1]]);
  return {
    room: M.room.walls.length ? { width: R(Math.max(...xs) - Math.min(...xs)), depth: R(Math.max(...ys) - Math.min(...ys)), height: M.room.height, floor: M.room.floorMat, walls: M.room.wallMat } : null,
    units,
    styles: STYLES.map((s) => ({ id: s.id, name: s.name })),
    materials: { front: mats(['Fronts']), body: mats(['Carcass']), worktop: mats(['Worktops']), floor: mats(['Floors']).slice(0, 30), walls: mats(['Walls']).slice(0, 30) },
    handles: [...new Set([...M.definitions.values()].map((d) => d.spec?.handle?.code).filter(Boolean))],
    catalogue: cat.CATALOG.filter((c) => ['Base units', 'Drawer units', 'Sink & cooking', 'Corner units', 'Wall units', 'Tall units'].includes(c.category)).slice(0, 160).map((c) => ({ code: c.code, name: c.name, w: c.w })),
  };
}

// ---------------------------------------------------------------- 4. finishes in plain words (offline)
const PARTS = [[/\b(fronts?|doors?|drawer fronts?)\b/, 'front'], [/\b(carcass|carcase|body|cabinets?|inside)\b/, 'body'], [/\b(worktops?|countertops?|counter|tops?)\b/, 'worktop'], [/\bfloor(ing)?\b/, 'floor'], [/\bwalls?\b/, 'walls']];
/** "oak fronts, white worktop" → set_material actions, matched against the material names of each part. */
export function parseFinishes(text, app) {
  const out = [], M = app?.model;
  for (const chunk of String(text).toLowerCase().split(/,|;|\band\b|\bwith\b|\./)) {
    const part = PARTS.find(([re]) => re.test(chunk));
    if (!part) continue;
    const words = chunk.replace(part[0], ' ').replace(/\b(the|a|an|make|use|set|to|in|all|please|i|want|my)\b/g, ' ').split(/\s+/).filter((w) => w.length > 2);
    if (!words.length) continue;
    const pool = [...BOARDS, ...(M?.materials || [])].filter((b) => PART_GROUPS[part[1]].includes(b.group));
    let best = null, bestScore = 0;
    for (const b of pool) { const n = String(b.name).toLowerCase(), sc = words.filter((w) => n.includes(w)).length / words.length - n.length / 1000; if (sc > bestScore) { best = b; bestScore = sc; } }
    if (best && bestScore > 0.4) out.push({ op: 'set_material', ids: [], part: part[1], material: best.code, why: `"${chunk.trim()}" → ${best.name}` });
  }
  return out;
}

// ---------------------------------------------------------------- 3. layout suggestions
const isSink = (d) => (d?.kind === 'cabinet' && d.spec.type === 'sink') || (d?.kind === 'accessory' && /^sink/.test(d.spec.family));
const isHob = (d) => d?.kind === 'accessory' && /hob/.test(d.spec.family);
const isFridge = (d) => (d?.kind === 'cabinet' && (d.spec.zones || []).some((z) => z.inner === 'fridge')) || (d?.kind === 'accessory' && /fridge/.test(d.spec.family));
/** The work triangle: sum of the distances sink–hob–fridge (mm), or null when one is missing. */
export function workTriangle(app) {
  const M = app.model, V = app.viewer, centre = (inst) => { const bb = V.objects.get(inst.id)?.userData.bbox; if (!bb) return [inst.pos[0], inst.pos[1]]; const c = Math.cos((inst.rot * Math.PI) / 180), s = Math.sin((inst.rot * Math.PI) / 180), x = (bb.min[0] + bb.max[0]) / 2, y = (bb.min[1] + bb.max[1]) / 2; return [inst.pos[0] + x * c - y * s, inst.pos[1] + x * s + y * c]; };
  const find = (f) => [...M.instances.values()].find((i) => f(M.definitions.get(i.defId)));
  const P = [find(isSink), find(isHob), find(isFridge)];
  if (P.some((p) => !p)) return null;
  const c = P.map(centre), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  return R(d(c[0], c[1]) + d(c[1], c[2]) + d(c[2], c[0]));
}
/** Score 0–100: appliance warnings cost 15 each, a triangle outside 4–7.9 m costs, a missing member costs 20. */
export function scoreLayout(warns, tri) {
  let s = 100 - 15 * warns;
  if (tri == null) s -= 20; else s -= Math.max(0, 4000 - tri) / 60 + Math.max(0, tri - 7900) / 60;
  return Math.max(0, R(s));
}
/** Three candidate layouts for this room: built for a moment each (then undone), scored and pictured. */
export async function suggestLayouts(app) {
  const M = app.model, V = app.viewer, { checksOf } = await import('./appliance-rules.js'), cat = await import('../core/catalog.js');
  const xs = M.room.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = M.room.walls.flatMap((w) => [w.a[1], w.b[1]]);
  const width = M.room.walls.length ? R(Math.max(...xs) - Math.min(...xs)) : 3600, depth = M.room.walls.length ? R(Math.max(...ys) - Math.min(...ys)) : 3000;
  const layouts = depth >= 3600 ? ['L', 'U', 'Lisland'] : depth >= 2600 ? ['I', 'L', 'U'] : ['I', 'L', 'galley'];
  const bboxOf = (inst) => V.objects.get(inst.id)?.userData.bbox || cat.buildDef(M.definitions.get(inst.defId), (id) => M.definitions.get(id)).bbox;
  const cam = { p: V.camera.position.clone(), t: V.controls.target.clone() }, redo = M.redoStack.length, out = [];
  for (const layout of layouts) {
    const params = { layout, width, depth, height: M.room.height || 2600, wallUnits: true, talls: depth >= 2600 };
    app.generate(params);
    await new Promise((r) => setTimeout(r, 120));
    V.setView?.('iso');
    await new Promise((r) => setTimeout(r, 250));
    const warns = checksOf(M, bboxOf).filter((c) => c.severity === 'warn').length, tri = workTriangle(app);
    out.push({ params, label: (await import('../core/wizard.js')).LAYOUTS[layout].label, warns, triangle: tri, units: M.instances.size, score: scoreLayout(warns, tri), image: V.thumbnail(320, 180) });
    M.undo(); // back to the project as it was
    M.redoStack.length = redo;
  }
  V.camera.position.copy(cam.p); V.controls.target.copy(cam.t); V.controls.update(); V.needsRender = true;
  return out.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- the panel
async function dialog(app) {
  const body = app.modal('Assistant', '', { narrow: true });
  const st = { plan: null, picked: new Set(), notes: [], busy: false, layouts: null, msg: '' };
  const draw = () => {
    body.innerHTML = `<p>Ask for a change in your own words; you see the plan before anything changes, and it is one undo step.</p>
      <textarea data-as="prompt" rows="3" style="width:100%" placeholder="Make the fronts oak and the worktop white · Move the tall unit 600 mm to the right · Remove the wall units over the hob"></textarea>
      <div class="btn-row"><button class="btn primary" data-as="ask" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Thinking…' : 'Plan it'}</button><button class="btn" data-as="layouts" ${st.busy ? 'disabled' : ''}>Suggest layouts</button></div>
      ${st.msg ? `<p class="hint">${esc(st.msg)}</p>` : ''}
      ${st.plan ? `<h4>Plan</h4><p>${esc(st.plan.summary)}</p><div class="as-plan">${st.plan.actions.map((a, i) => { const v = validate(app, a); return `<label class="check ${v.ok ? '' : 'as-bad'}"><input type="checkbox" data-as-pick="${i}" ${st.picked.has(i) && v.ok ? 'checked' : ''} ${v.ok ? '' : 'disabled'}/> <b>${esc(a.op.replace('_', ' '))}</b> ${esc(describe(app, a))}${a.why ? ` <span class="hint-inline">${esc(a.why)}</span>` : ''}${v.ok ? '' : ` <span class="hint-inline">(${esc(v.problem)})</span>`}</label>`; }).join('') || '<p class="hint">Nothing to do.</p>'}</div>
        <div class="btn-row"><button class="btn primary" data-as="run" ${st.picked.size ? '' : 'disabled'}>Do it (${st.picked.size})</button><button class="btn" data-as="drop">Discard</button></div>` : ''}
      ${st.notes.length ? `<p class="ok">${esc(st.notes.join(' · '))}</p>` : ''}
      ${st.layouts ? `<h4>Layouts for this room</h4><div class="as-layouts">${st.layouts.map((l, i) => `<div class="as-lay"><img src="${l.image}" alt=""/><b>${esc(l.label)}</b> <span class="as-score">${l.score}</span><div class="hint-inline">${l.units} units · ${l.warns} check${l.warns === 1 ? '' : 's'} · triangle ${l.triangle ? `${(l.triangle / 1000).toFixed(1)} m` : '—'}</div><button class="btn sm" data-as-use="${i}">Use this layout</button></div>`).join('')}</div>` : ''}`;
  };
  body.onchange = (e) => { const i = e.target.dataset.asPick; if (i != null) { if (e.target.checked) st.picked.add(+i); else st.picked.delete(+i); draw(); } };
  body.onclick = async (e) => {
    const b = e.target.closest('[data-as],[data-as-use]');
    if (!b || b.tagName === 'TEXTAREA') return;
    const prompt = body.querySelector('[data-as="prompt"]')?.value.trim() || '';
    try {
      if (b.dataset.as === 'ask') {
        if (!prompt) return;
        st.busy = true; st.notes = []; st.msg = ''; draw();
        st.plan = await planFor(app, prompt);
        st.picked = new Set(st.plan.actions.map((a, i) => (validate(app, a).ok ? i : -1)).filter((i) => i >= 0));
      } else if (b.dataset.as === 'run') {
        st.notes = await runPlan(app, st.plan.actions.filter((_, i) => st.picked.has(i)), `Assistant: ${st.plan.summary.slice(0, 40) || 'plan'}`);
        st.plan = null;
      } else if (b.dataset.as === 'drop') st.plan = null;
      else if (b.dataset.as === 'layouts') { st.busy = true; draw(); st.layouts = await suggestLayouts(app); }
      else if (b.dataset.asUse) { const l = st.layouts[+b.dataset.asUse]; app.generate(l.params); st.notes = [`${l.label} built (one undo step).`]; st.layouts = null; }
    } catch (err) { st.msg = err.message || String(err); }
    st.busy = false; draw();
  };
  draw();
}
const describe = (app, a) => {
  const n = (a.ids || []).map((id) => { const i = app.model.instances.get(id), d = i && app.model.definitions.get(i.defId); return d ? d.label || d.name : id; });
  const who = n.length ? n.slice(0, 3).join(', ') + (n.length > 3 ? ` +${n.length - 3}` : '') : '';
  return { move: `${who} by ${[a.dx, a.dy, a.dz].map((v) => R(v || 0)).join(' / ')} mm`, rotate: `${who} by ${a.angle}°`, delete: who, set_width: `${who} to ${a.width} mm`, set_style: STYLES.find((s) => s.id === a.style)?.name || a.style, set_material: `${a.part}: ${materialName(a.material)}${who ? ` on ${who}` : ''}`, set_handle: `${a.code}${who ? ` on ${who}` : ''}`, add_unit: `${a.code} at ${R(a.x || 0)}, ${R(a.y || 0)}`, open: `${who} ${a.open ? 'open' : 'closed'}` }[a.op] || '';
};
/** The plan for a request: the cloud assistant when it is set up, else the offline finish parser. */
export async function planFor(app, prompt) {
  const C = app.cloud;
  if (C?.signedIn) {
    try {
      const company = app.cloudSync?.project?.company || C.user?.companies?.[0]?.id;
      return await C.api('POST', '/api/assistant', { company, prompt, context: await contextOf(app) });
    } catch (e) { if (e.status !== 501) throw e; }
  }
  const actions = parseFinishes(prompt, app);
  return { summary: actions.length ? 'Finish changes (offline: the assistant is not set up, so only materials named in plain words are understood).' : 'The assistant is not set up here (sign in to a cloud with the assistant). Offline, it understands finish changes such as "oak fronts, white worktop".', actions, offline: true };
}

register.command('assistant', dialog, { menu: 'tools', label: 'Assistant…', group: 'Kitchen', desc: 'Ask in your own words: see the plan, approve it, one undo step; layout suggestions scored by the checks' });
register.sq({ 'Assistant…': 'Asistenti…', Assistant: 'Asistenti', 'Plan it': 'Planifiko', 'Suggest layouts': 'Sugjero plane', 'Use this layout': 'Përdor këtë plan', 'Do it': 'Bëje', Discard: 'Hidhe' });
if (typeof document !== 'undefined') {
  const css = document.createElement('style');
  css.textContent = `.as-plan { display: grid; gap: 4px; margin: 6px 0; } .as-bad { opacity: .55; }
    .as-layouts { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 8px; } .as-lay { border: 1px solid var(--line); border-radius: 8px; padding: 6px; } .as-lay img { width: 100%; border-radius: 6px; display: block; }
    .as-score { float: right; font-weight: 700; color: var(--accent); }`;
  document.head.appendChild(css);
}
