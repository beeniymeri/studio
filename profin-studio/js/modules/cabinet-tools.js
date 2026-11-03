// Cabinet tools: extra parts on built-in units (custom parts overlay, XP-001…), fillers beside / above a unit,
// legs / kickboard / hinge-count options, the per-part edge banding batch editor (pick several parts, set
// L1 / L2 / W1 / W2 in one go — stored as part overrides, one undo step) and the units list report — one line
// per placed unit with its size, construction, fronts, hardware counts, edits and position.

import { register, REGISTRY } from '../core/registry.js';
import { TYPES, PROFILES, frontList, gapRule, build } from '../core/cabinet.js';
import { HANDLES } from '../data/hardware.js';
import { frontStyle } from '../data/fronts.js';

const builtIn = (s) => !REGISTRY.cabinetTypes[s.type] && s.type !== 'cornerL';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r1 = (v) => Math.round(v * 10) / 10;
const XP = [['shelf', 'Extra shelf'], ['divider', 'Centre divider'], ['side-l', 'Extra left side'], ['side-r', 'Extra right side'], ['back', 'Extra back'], ['filler-l', 'Blind filler left (100)'], ['filler-r', 'Blind filler right (100)'], ['panel', 'Free panel']];

register.inspector({
  id: 'extra-parts-core', title: 'Extra parts', applies: builtIn,
  actions: {
    xpcAdd: (s, a, v) => { if (v) (s.extraParts ||= []).push({ preset: v }); },
    xpcDel: (s, i) => { s.extraParts.splice(Number(i), 1); if (!s.extraParts.length) delete s.extraParts; },
  },
  html(s, { opt }) {
    const rows = (s.extraParts || []).map((c, i) => {
      const f = (k, ph) => `<input type="number" data-bind="spec.extraParts.${i}.${k}" value="${c[k] ?? ''}" placeholder="${ph}" title="${k} (empty = preset)"/>`;
      return `<div class="zone"><input data-bind="spec.extraParts.${i}.name" value="${esc(c.name || '')}" placeholder="${esc(XP.find(([k]) => k === c.preset)?.[1] || 'Part')}"/>${f('x', 'x')}${f('z', 'z')}<button class="icon-btn" data-mact="xpcDel" data-marg="${i}" title="Remove">✕</button></div>
        <div class="zone"><span class="hint" style="margin:0">XP-${String(i + 1).padStart(3, '0')} size</span>${f('dx', 'dx')}${f('dz', 'dz')}${f('dy', 'dy')}</div>`;
    }).join('');
    return `${rows || '<p class="hint">Add free panels to this unit; they go to the cut list as XP-001… with the material and edging of their role.</p>'}
      <div class="fields one"><label class="f"><span>Add part</span><select data-mact="xpcAdd"><option value="">Choose…</option>${XP.map(([k, l]) => opt(k, l, '')).join('')}</select></label></div>`;
  },
});

// ------------------------------------------------------------------ fillers, legs & kickboard, hinge rule

const withFillers = (s) => builtIn(s) || s.type === 'cornerBlindPro' || s.type === 'cornerL2';
register.inspector({
  id: 'fillers', title: 'Fillers', applies: withFillers,
  html(s, { num, chk, S }) {
    const F = s.filler || {};
    return `<div class="fields">${num(S('filler.l'), 'Filler left', F.l ?? '', 'min="0" step="1" placeholder="0"')}${num(S('filler.r'), 'Filler right', F.r ?? '', 'min="0" step="1" placeholder="0"')}
      ${num(S('filler.top'), 'Filler on top', F.top ?? '', 'min="0" step="1" placeholder="0"')}${num(S('filler.t'), 'Filler thickness', F.t ?? '', `min="3" max="40" step="1" placeholder="${s.ft || 18}"`)}
      ${num(S('filler.ret'), 'Return behind (depth)', F.ret ?? '', 'min="0" step="1" placeholder="0 = none"')}${chk(S('filler.floor'), 'Down to the floor', !!F.floor)}</div>
      <p class="hint">Strips in the front plane outside the unit (beyond end panels and an outside channel profile), in the front material; they go to the cut list as FILL-L / FILL-R / FILL-T with 4-side edging.</p>`;
  },
});
register.inspector({
  id: 'legs-kick', title: 'Legs, kickboard & hinges', applies: builtIn,
  html(s, { num, sel, S }) {
    return `<div class="fields">${sel(S('legCount'), 'Number of legs', String(s.legCount || ''), [['', s.w > 1000 ? 'Automatic (6)' : 'Automatic (4)'], ['4', '4'], ['6', '6'], ['8', '8']])}
      ${num(S('kickSetback'), 'Kickboard setback', s.kickSetback ?? '', 'step="1" placeholder="50"')}${num(S('kickT'), 'Kickboard thickness', s.kickT ?? '', 'min="3" max="40" step="1" placeholder="16"')}
      ${num(S('kickH'), 'Kickboard height', s.kickH ?? '', `min="10" step="1" placeholder="${Math.max(10, (s.plinth || 0) - 3)}"`)}
      ${sel(S('hingeRule'), 'Hinges per door', s.hingeRule || 'standard', [['standard', 'Standard (≤900: 2, ≤1600: 3, ≤2000: 4)'], ['classic', 'Classic (≤900: 2, ≤1500: 3, ≤2200: 4)']], 'span')}</div>
      <p class="hint">Legs sit 10 % of the width (45–90 mm) and 12 % of the depth (55–90 mm) in from the edges; legs are made up to 300 mm. A door's own hinge count (Front editor) wins over the rule.</p>`;
  },
});

// ------------------------------------------------------------------ edge banding per part (batch editor)

const EDGE_SIDES = ['L1', 'L2', 'W1', 'W2'];
const EDGE_VALUES = [['KEEP', 'keep'], ['AUTO', 'automatic'], ['-', 'none'], ['0.4 mm', '0.4 mm'], ['1 mm', '1 mm'], ['2 mm', '2 mm ABS']];
const BE = { picked: new Set(), draft: { L1: 'KEEP', L2: 'KEEP', W1: 'KEEP', W2: 'KEEP' } };
const PICKS = { fronts: /^(Front|EndPanel|Frame)$/, carcass: /^(SideLeft|SideRight|Bottom|Top|Rail|Divider|FixedShelf|Back)$/, shelves: /^Shelf$/, drawers: /^Drawer/ };
/** Every cut part of a unit, one line per code (grouped rows opened). */
export function partLines(s) {
  const out = [];
  for (const p of build(s).parts) for (const code of p.codes || [p.code]) out.push({ code, name: p.name, role: p.role, L: p.L, W: p.W, T: p.T, edges: p.edges, own: !!s.overrides?.[code]?.edges });
  return out;
}
/** Apply the draft to the picked parts: KEEP leaves a side, AUTO returns it to the unit's rule, anything else is set. */
export function applyEdges(s, codes, draft) {
  let n = 0;
  for (const code of codes) {
    const o = ((s.overrides ||= {})[code] ||= {}), e = (o.edges ||= {});
    for (const k of EDGE_SIDES) { const v = draft[k]; if (!v || v === 'KEEP') continue; if (v === 'AUTO') delete e[k]; else e[k] = v; }
    if (!Object.keys(e).length) delete o.edges;
    if (!Object.keys(o).length) delete s.overrides[code];
    n++;
  }
  return n;
}
const clearEdges = (s) => { for (const [k, o] of Object.entries(s.overrides || {})) { delete o.edges; if (!Object.keys(o).length) delete s.overrides[k]; } };
register.inspector({
  id: 'part-edges', title: 'Edge banding per part', applies: () => true,
  actions: {
    beApply: (s) => {
      const codes = partLines(s).map((l) => l.code).filter((c) => BE.picked.has(c));
      if (!codes.length) return globalThis.app?.toast?.('Tick the parts to band first.');
      applyEdges(s, codes, BE.draft);
      globalThis.app?.toast?.(`Edge banding set on ${codes.length} part${codes.length === 1 ? '' : 's'}.`);
    },
    beAuto: (s) => clearEdges(s),
  },
  html(s, { opt, esc }) {
    const lines = partLines(s);
    if (!lines.length) return '<p class="hint">This unit has no cut parts.</p>';
    const codes = new Set(lines.map((l) => l.code));
    for (const c of [...BE.picked]) if (!codes.has(c)) BE.picked.delete(c);
    const ed = (e) => EDGE_SIDES.map((k) => `<td class="num">${esc(e[k] === '-' ? '–' : String(e[k]).replace(' mm', ''))}</td>`).join('');
    let h = `<div class="btn-row">${[['fronts', 'Fronts'], ['carcass', 'Carcass'], ['shelves', 'Shelves'], ['drawers', 'Drawers'], ['all', 'All'], ['none', 'None']].map(([k, l]) => `<button class="btn" data-bepick="${k}">${l}</button>`).join('')}</div>
      <div style="max-height:220px;overflow:auto"><table class="grid" style="font-size:11px"><thead><tr><th></th><th>Part</th><th class="num">L × W</th><th class="num">L1</th><th class="num">L2</th><th class="num">W1</th><th class="num">W2</th></tr></thead><tbody>`;
    for (const l of lines) h += `<tr><td><input type="checkbox" data-bep="${esc(l.code)}" ${BE.picked.has(l.code) ? 'checked' : ''}/></td><td>${esc(l.code)}<br><span class="t2">${esc(l.name)}</span>${l.own ? ' ✎' : ''}</td><td class="num">${l.L} × ${l.W}</td>${ed(l.edges)}</tr>`;
    h += `</tbody></table></div><div class="fields">${EDGE_SIDES.map((k) => `<label class="f"><span>${k}</span><select data-bed="${k}">${EDGE_VALUES.map(([v, t]) => opt(v, t, BE.draft[k])).join('')}</select></label>`).join('')}</div>
      <div class="btn-row"><button class="btn primary" data-mact="beApply">Apply to ${BE.picked.size} ticked part${BE.picked.size === 1 ? '' : 's'}</button><button class="btn" data-mact="beAuto" title="Remove every per-part edge setting of this unit">Automatic edges</button></div>
      <p class="hint">L = long sides, W = short sides of the cut size. "keep" leaves a side as it is, "automatic" returns it to the edging rule of the unit (fronts all round, carcass and shelves on the front edge, backs none). One undo step per apply.</p>`;
    return h;
  },
});
register.command('edges-auto-all', (app) => {
  let n = 0;
  app.model.op('Automatic edges', () => {
    for (const d of app.model.definitions.values()) {
      if (d.kind !== 'cabinet' || !Object.values(d.spec.overrides || {}).some((o) => o.edges)) continue;
      app.model.updateDefinition(d.id, (x) => clearEdges(x.spec));
      n++;
    }
  });
  app.toast(`Automatic edge banding restored on ${n} unit type${n === 1 ? '' : 's'}.`);
}, { menu: 'tools', label: 'Automatic edge banding on every unit' });
if (typeof document !== 'undefined') {
  // ticking parts, quick picks and the draft are view state (no undo step); Apply makes one edit
  document.addEventListener('change', (e) => {
    const c = e.target.closest?.('[data-bep]');
    if (c) { if (c.checked) BE.picked.add(c.dataset.bep); else BE.picked.delete(c.dataset.bep); globalThis.app?.ui?.renderInspector(); return; }
    const d = e.target.closest?.('[data-bed]');
    if (d) BE.draft[d.dataset.bed] = d.value;
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-bepick]');
    if (!b) return;
    const A = globalThis.app, inst = A?.model?.selected()[0], def = inst && A.model.definitions.get(inst.defId);
    if (!def || def.kind !== 'cabinet') return;
    const k = b.dataset.bepick;
    if (k === 'none') BE.picked.clear(); else for (const l of partLines(def.spec)) if (k === 'all' || PICKS[k]?.test(l.role)) BE.picked.add(l.code);
    A.ui?.renderInspector();
  });
}

// ------------------------------------------------------------------ units list (cabinet summary)

/** One summary per placed unit (groups are opened; positions are world mm). */
export function unitRows(model, buildDef) {
  const lookup = (id) => model.definitions.get(id), out = [];
  const walk = (def, pos, rot, group) => {
    if (!def) return;
    if (def.kind === 'group') {
      const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180);
      for (const ch of def.spec.children) walk(lookup(ch.defId), [pos[0] + ch.pos[0] * c - ch.pos[1] * s, pos[1] + ch.pos[0] * s + ch.pos[1] * c, pos[2] + ch.pos[2]], rot + (ch.rot || 0), def.label || def.name);
      return;
    }
    if (def.kind !== 'cabinet') return;
    const S = def.spec, data = buildDef(def, lookup);
    const fr = builtIn(S) ? frontList(S) : [];
    const count = (k) => fr.filter((f) => f.kind === k && !f.off).length;
    const appl = (S.zones || []).filter((z) => z.kind === 'appliance').length;
    const fronts = builtIn(S) ? [[count('door') + count('glass'), 'door'], [count('drawer'), 'drawer'], [count('flap'), 'lift-up'], [appl, 'appliance']].filter(([n]) => n).map(([n, l]) => `${n} ${l}${n > 1 ? 's' : ''}`).join(', ') || 'open' : '—';
    const hwq = (code) => data.hardware.filter((h) => h.code === code).reduce((a, h) => a + h.qty, 0);
    const hl = S.handleless?.on, prof = PROFILES[S.handleless?.profile || 0];
    const g = builtIn(S) ? gapRule(S) : null;
    out.push({
      name: def.label || def.name, code: def.name, group, type: (TYPES[S.type] || REGISTRY.cabinetTypes[S.type])?.label || S.type,
      w: S.w, h: S.h, d: S.d, plinth: S.plinth || 0, t: S.t, ft: S.ft, back: S.backMode === 'groove' ? `groove ${S.grooveDepth}` : 'surface',
      fronts, style: frontStyle(S.frontStyle).name, mount: S.frontMount === 'inset' ? 'inset' : 'overlay', gaps: g ? `${g.side}/${g.between}/${g.top}` : '—',
      grip: hl ? `channel ${prof?.name || ''}${S.handleless.vertical ? ' + vertical' : ''}` : HANDLES.find((x) => x.code === S.handle?.code)?.name || 'none',
      hinges: hwq(S.hinge), runners: hwq(S.runner), pieces: data.parts.reduce((a, p) => a + p.qty, 0),
      edits: Object.keys(S.overrides || {}).length + Object.keys(S.frontEdits || {}).length + (S.extraParts?.length || 0),
      x: r1(pos[0]), y: r1(pos[1]), z: r1(pos[2]), rot: ((Math.round(rot) % 360) + 360) % 360,
    });
  };
  const insts = [...model.instances.values()].sort((a, b) => a.pos[2] - b.pos[2] || a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0]);
  for (const i of insts) walk(lookup(i.defId), i.pos, i.rot || 0, '');
  return out;
}

register.reportTab({
  id: 'units', label: 'Units list',
  html(model, ctx) {
    const rows = unitRows(model, ctx.buildDef);
    if (!rows.length) return '<p class="empty">No units placed yet.</p>';
    const tot = (k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    return `<table class="grid" style="font-size:11px"><thead><tr><th>#</th><th>Unit</th><th>Type</th><th class="num">W × H × D</th><th class="num">Legs</th><th class="num">Boards</th><th>Back</th><th>Fronts</th><th>Style</th><th>Grip</th><th>Gaps s/b/t</th><th class="num">Hinges</th><th class="num">Runners</th><th class="num">Parts</th><th class="num">Edits</th><th class="num">X</th><th class="num">Y</th><th class="num">Z</th><th class="num">Rot</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}${r.group ? `<br><span class="t2">${esc(r.group)}</span>` : ''}</td><td>${esc(r.type)}</td><td class="num">${r.w} × ${r.h} × ${r.d}</td><td class="num">${r.plinth}</td><td class="num">${r.t}/${r.ft}</td><td>${esc(r.back)}</td>
        <td>${esc(r.fronts)}${r.mount === 'inset' ? ' · inset' : ''}</td><td>${esc(r.style)}</td><td>${esc(r.grip)}</td><td>${esc(r.gaps)}</td><td class="num">${r.hinges}</td><td class="num">${r.runners}</td><td class="num">${r.pieces}</td><td class="num">${r.edits || ''}</td>
        <td class="num">${r.x}</td><td class="num">${r.y}</td><td class="num">${r.z}</td><td class="num">${r.rot}°</td></tr>`).join('')}
      <tr class="total"><td colspan="11">${rows.length} units</td><td class="num">${tot('hinges')}</td><td class="num">${tot('runners')}</td><td class="num">${tot('pieces')}</td><td colspan="5"></td></tr></tbody></table>
      <p class="hint">Every placed unit in order of height and position. Edits = part overrides, front edits and extra parts.</p>`;
  },
});

register.sq({
  'Cut length': 'Gjatësia e prerjes', 'Cut width': 'Gjerësia e prerjes', Grain: 'Fijet', 'As the material': 'Si materiali', 'Along the length': 'Përgjatë gjatësisë', 'Across (width)': 'Tërthor (gjerësia)', 'No grain': 'Pa fije', 'Note in the cut list': 'Shënim në listën e prerjes',
  Fillers: 'Mbushësit', 'Filler left': 'Mbushës majtas', 'Filler right': 'Mbushës djathtas', 'Filler on top': 'Mbushës sipër', 'Filler thickness': 'Trashësia e mbushësit', 'Return behind (depth)': 'Kthesë prapa (thellësia)',
  '0 = none': '0 = asnjë', 'Down to the floor': 'Deri në dysheme', 'Filler left return': 'Kthesa e mbushësit majtas', 'Filler right return': 'Kthesa e mbushësit djathtas', 'Filler top': 'Mbushës sipër',
  'Strips in the front plane outside the unit (beyond end panels and an outside channel profile), in the front material; they go to the cut list as FILL-L / FILL-R / FILL-T with 4-side edging.': 'Shirita në planin e fronteve jashtë elementit (përtej paneleve fundore dhe profilit të jashtëm të kanalit), në materialin e fronteve; shkojnë në listën e prerjes si FILL-L / FILL-R / FILL-T me kantim në 4 anë.',
  'Legs, kickboard & hinges': 'Këmbët, bazamenti & menteshat', 'Number of legs': 'Numri i këmbëve', 'Automatic (4)': 'Automatik (4)', 'Automatic (6)': 'Automatik (6)', 'Kickboard setback': 'Tërheqja e bazamentit',
  'Kickboard thickness': 'Trashësia e bazamentit', 'Kickboard height': 'Lartësia e bazamentit', 'Hinges per door': 'Mentesha për derë', 'Standard (≤900: 2, ≤1600: 3, ≤2000: 4)': 'Standard (≤900: 2, ≤1600: 3, ≤2000: 4)', 'Classic (≤900: 2, ≤1500: 3, ≤2200: 4)': 'Klasik (≤900: 2, ≤1500: 3, ≤2200: 4)',
  "Legs sit 10 % of the width (45–90 mm) and 12 % of the depth (55–90 mm) in from the edges; legs are made up to 300 mm. A door's own hinge count (Front editor) wins over the rule.": 'Këmbët vendosen 10 % të gjerësisë (45–90 mm) dhe 12 % të thellësisë (55–90 mm) nga buzët; këmbët bëhen deri në 300 mm. Numri i menteshave i vetë derës (Redaktori i frontit) ka përparësi ndaj rregullit.',
  'Edge banding per part': 'Kantimi për pjesë', keep: 'mbaj', automatic: 'automatik', none: 'asnjë', Carcass: 'Trupi', Shelves: 'Raftet', Drawers: 'Sirtarët', All: 'Të gjitha', None: 'Asnjë', Part: 'Pjesa',
  'Automatic edges': 'Kantim automatik', 'Remove every per-part edge setting of this unit': 'Hiq çdo kantim të veçantë të pjesëve të këtij elementi', 'Tick the parts to band first.': 'Shëno fillimisht pjesët për kantim.',
  'This unit has no cut parts.': 'Ky element nuk ka pjesë për prerje.', 'Automatic edge banding on every unit': 'Kantim automatik në çdo element',
  'L = long sides, W = short sides of the cut size. "keep" leaves a side as it is, "automatic" returns it to the edging rule of the unit (fronts all round, carcass and shelves on the front edge, backs none). One undo step per apply.': 'L = anët e gjata, W = anët e shkurtra të masës së prerjes. "mbaj" e lë anën siç është, "automatik" e kthen te rregulli i kantimit të elementit (frontet rreth e rrotull, trupi dhe raftet në buzën e përparme, shpinat asnjë). Një hap zhbërjeje për çdo zbatim.',
  'Extra parts': 'Pjesë shtesë', 'Add part': 'Shto pjesë', 'Choose…': 'Zgjidh…', 'Extra shelf': 'Raft shtesë', 'Centre divider': 'Ndarës në mes', 'Extra left side': 'Anësore e majtë shtesë',
  'Extra right side': 'Anësore e djathtë shtesë', 'Extra back': 'Shpinë shtesë', 'Blind filler left (100)': 'Mbushës i verbër majtas (100)', 'Blind filler right (100)': 'Mbushës i verbër djathtas (100)', 'Free panel': 'Panel i lirë',
  'Add free panels to this unit; they go to the cut list as XP-001… with the material and edging of their role.': 'Shto panele të lira në këtë element; shkojnë në listën e prerjes si XP-001… me materialin dhe kantin e rolit të tyre.',
  'Units list': 'Lista e elementeve', Unit: 'Elementi', Type: 'Lloji', Legs: 'Këmbët', Boards: 'Pllakat', Back: 'Shpina', Fronts: 'Frontet', Style: 'Stili', Grip: 'Kapja', 'Gaps s/b/t': 'Fugat a/m/s',
  Hinges: 'Menteshat', Runners: 'Shinat', Parts: 'Pjesët', Edits: 'Ndryshime', Rot: 'Rrot.', 'No units placed yet.': 'Ende pa elemente të vendosura.',
  'Every placed unit in order of height and position. Edits = part overrides, front edits and extra parts.': 'Çdo element i vendosur sipas lartësisë dhe pozicionit. Ndryshime = pjesë të veçanta, ndryshime frontesh dhe pjesë shtesë.',
});
