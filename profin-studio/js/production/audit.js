// PROFIN CNC health / completeness audit (pre-flight). Read-only over a built job:
//   panel data (size, Part ID, barcode, material), op validation, connector completeness (cam 3/3,
//   dowel 2/2, orphans, duplicates), hinge cups vs plates per door, shelf-pin rows in front/rear pairs,
//   machine faces, tool availability, stale manual edits, process groups switched off.
// ERROR blocks a release; WARN needs a look; INFO is for the record.

import { isEdgeFace, holesOf, atcSlot, toolById, OP_TYPES, fixedSpindles } from './machining.js';
import { verifyConnectors } from './edits.js';
import { excludedOps, materialClass } from './process.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SKIP = new Set(['Glass', 'Worktop']);
const holes = (o) => (o.kind === 'DRILL' ? holesOf(o).length : 1);

export function auditJob(job, { process = null } = {}) {
  const items = [], m = job.machine;
  const add = (level, cat, u, P, msg) => items.push({ level, cat, pos: u?.pos ?? '', unit: u?.name ?? '', panel: P?.code ?? '', msg });
  const con = { complete: 0, incomplete: 0, dowels: 0 };
  let panels = 0, ops = 0, excluded = 0;
  const opWarn = new Map();
  if (!m.faces.length) add('WARN', 'Machine', null, null, `${m.maker} ${m.family} is a cut-list machine — no machining is output for it.`);
  for (const u of job.units) {
    const list = u.panels.filter((p) => !SKIP.has(p.role));
    for (const w of u.warnings || []) add('WARN', 'Design', u, null, w);
    for (const s of u.edits?.stale || []) add('WARN', 'Manual edits', u, { code: s.panel }, `${s.what}${s.id ? ` (${s.id})` : ''} — re-check this panel's manual edits.`);
    // connectors over the whole unit (pilots sit on the mate panel)
    const v = verifyConnectors(list);
    for (const b of v.bad) { add('ERROR', 'Connectors', u, { code: b.panels.join(' + ') }, `${b.link}: ${b.missing.length ? `missing ${b.missing.join(', ')}` : ''}${b.dup.length ? ` duplicate ${b.dup.join(', ')}` : ''}`); con.incomplete++; }
    const links = new Set();
    for (const P of list) {
      panels++;
      const id = u.ids?.[P.code] || {};
      if (!(P.L > 0 && P.W > 0 && P.T > 0)) add('ERROR', 'Part data', u, P, `invalid size ${P.L} × ${P.W} × ${P.T}`);
      if (!id.partId) add('ERROR', 'Part data', u, P, 'no Part ID');
      if (!id.barcode) add('ERROR', 'Part data', u, P, 'no barcode');
      if (!P.mat) add('WARN', 'Part data', u, P, 'no material');
      if (P.frozen) add('WARN', 'Part data', u, P, P.notes?.[0] || 'machining not generated');
      if (P.ops.length && materialClass(P.mat) === 'STONE') add('WARN', 'Material', u, P, 'stone material — machine on a stone CNC / water-jet, not a wood router');
      const off = excludedOps(P, process);
      excluded += off.length;
      const noFace = new Map();
      for (const o of P.ops) if (m.faces.length && !m.faces.includes(o.face)) noFace.set(o.face, (noFace.get(o.face) || 0) + 1);
      // design first: what the machine cannot do is a set-up warning, never a reason to drop the design
      for (const [f, k] of noFace) add('WARN', 'Machine', u, P, `${k} operation(s) on the ${f.toLowerCase()} ${isEdgeFace(f) ? 'edge' : 'face'} — ${m.maker} ${m.family} has no ${isEdgeFace(f) ? 'horizontal drilling' : 'such face'}: needs another setup or machine (${isEdgeFace(f) ? 'horizontal drilling station' : 'second setup'}).`);
      for (const o of P.ops) {
        ops += holes(o);
        if (o.link) links.add(o.link);
        else if (o.role && /^(CAM_HOUSING|EDGE_BORE|MATE_PILOT|MATE_HOLE)$/.test(o.role)) add('ERROR', 'Connectors', u, P, `${o.id} ${o.type}: connector op without a connection id (orphan)`);
        if (o.errors?.length && !off.includes(o)) add('ERROR', 'Operations', u, P, `${OP_TYPES[o.type]?.label || o.type} ${o.face} @${o.x},${o.y}: ${o.errors.join('; ')}`);      }
      for (const o of P.ops) if (!off.includes(o)) for (const w of o.warnings || []) opWarn.set(w, (opWarn.get(w) || 0) + 1);
      // shelf-pin rows: every System 32 pair needs its front and rear rail (rows without a pair: even count per face)
      const pairs = new Map();
      for (const o of P.ops) if (o.type === 'SYSTEM32' && o.pair) (pairs.get(`${o.pair}|${o.face}`) || pairs.set(`${o.pair}|${o.face}`, new Set()).get(`${o.pair}|${o.face}`)).add(o.rail);
      for (const [k, rails] of pairs) for (const r of ['FRONT', 'REAR']) if (!rails.has(r)) add('WARN', 'System 32', u, P, `pair ${k.split('|')[0]} has no ${r.toLowerCase()} rail on the ${k.split('|')[1].toLowerCase()} face.`);
      for (const face of ['TOP', 'BOTTOM']) {
        const rows = P.ops.filter((o) => o.type === 'SYSTEM32' && o.face === face && !o.pair);
        if (rows.length % 2) add('WARN', 'System 32', u, P, `${rows.length} shelf-pin row(s) on the ${face.toLowerCase()} face — rows normally come in front/rear pairs.`);
      }
    }
    for (const l of links) { if (v.bad.some((b) => b.link === l)) continue; if (l.startsWith('CN')) con.complete++; else if (l.startsWith('DW')) con.dowels++; }
    // hinges: cups per door vs plate holes on the carcass
    const movers = new Map();
    for (const P of list) for (const o of P.ops) {
      if (!o.mover || o.fold) continue;
      const e = movers.get(o.mover) || movers.set(o.mover, { cups: 0, plates: 0, front: '' }).get(o.mover);
      if (o.type === 'HINGE_CUP') { e.cups += holes(o); e.front = P.code; }
      if (o.type === 'HINGE_PLATE') e.plates += holes(o);
    }
    const doors = (u.data?.movers || []).filter((mv) => mv.type === 'door');
    for (const mv of doors) {
      const e = movers.get(mv.id);
      if (!e?.cups) { if (list.some((p) => p.mover === mv.id && p.role === 'Front')) add('WARN', 'Hinges', u, null, `door ${mv.id}: no hinge cups drilled`); continue; }
      const per = e.plates / Math.max(1, e.cups);
      if (job.opts?.hingePlates !== false && e.plates && Math.abs(per - Math.round(per)) > 0.01) add('WARN', 'Hinges', u, { code: e.front }, `${e.cups} cups but ${e.plates} plate holes`);
      if (job.opts?.hingePlates !== false && !e.plates) add('WARN', 'Hinges', u, { code: e.front }, `${e.cups} cups but no plate holes on the carcass`);
    }
  }
  // tools that are neither on the tool changer nor on the drill bank
  const missingTools = new Set();
  for (const u of job.units) for (const P of u.panels) for (const o of P.ops) {
    if (!m.faces.length) break;
    const fixed = o.kind === 'DRILL' && fixedSpindles(m).some((s) => Math.abs(s.dia - (o.dia || 0)) <= 0.26 && s.orient === (isEdgeFace(o.face) ? 'H' : 'V'));
    if (!fixed && !atcSlot(o.tool, m)) missingTools.add(o.tool);
  }
  for (const t of missingTools) add('INFO', 'Tools', null, null, `${t} (${toolById(t)?.name || 'unknown'}) is not in the ${m.maker} tool table — load it or set a tool override.`);
  for (const [w, k] of opWarn) add('INFO', 'Operations', null, null, `${k} operation(s): ${w}.`);
  if (excluded) add('INFO', 'Process', null, null, `${excluded} operation(s) left out because their process group is switched off.`);
  const verify = job.units.reduce((a, u) => a + u.panels.reduce((b, P) => b + P.ops.filter((o) => /VERIFY/.test(o.status || '')).length, 0), 0);
  if (verify) add('INFO', 'Hardware', null, null, `${verify} operation(s) come from starter hardware templates — check them against the supplier's drilling templates.`);
  const n = (lv) => items.filter((i) => i.level === lv).length;
  return { status: n('ERROR') ? 'ERROR' : n('WARN') ? 'WARN' : 'READY', errors: n('ERROR'), warnings: n('WARN'), infos: n('INFO'), items, connectors: con, panels, ops, generatedAt: new Date().toISOString() };
}

const LV = { ERROR: ['#b91c1c', '✗'], WARN: ['#b45309', '⚠'], INFO: ['#2563eb', 'ℹ'] };
export function auditHTML(a, { limit = 250 } = {}) {
  const badge = { ERROR: 'Blocked — fix the errors first', WARN: 'Ready with warnings', READY: 'Ready for the machine' }[a.status];
  let h = `<div class="stats"><div class="stat"><b style="color:${a.status === 'ERROR' ? '#b91c1c' : a.status === 'WARN' ? '#b45309' : '#15803d'}">${a.status}</b><span>${badge}</span></div>
    <div class="stat"><b>${a.errors}</b><span>Errors</span></div><div class="stat"><b>${a.warnings}</b><span>Warnings</span></div><div class="stat"><b>${a.panels}</b><span>Panels</span></div>
    <div class="stat"><b>${a.connectors.complete}</b><span>Cam connectors 3/3</span></div><div class="stat"><b>${a.connectors.incomplete}</b><span>Incomplete connectors</span></div></div>`;
  if (!a.items.length) return h + '<p class="hint">No findings — every panel has its ids, every connector is complete and every operation validates.</p>';
  const cats = [...new Set(a.items.map((i) => i.cat))];
  h += `<p class="hint">${cats.map((c) => `${esc(c)} ${a.items.filter((i) => i.cat === c).length}`).join(' · ')}</p>`;
  const sorted = [...a.items].sort((x, y) => ['ERROR', 'WARN', 'INFO'].indexOf(x.level) - ['ERROR', 'WARN', 'INFO'].indexOf(y.level));
  h += `<table class="grid"><thead><tr><th></th><th>Check</th><th>Pos.</th><th>Unit</th><th>Panel</th><th>Finding</th></tr></thead><tbody>${sorted.slice(0, limit).map((i) => `<tr><td style="color:${LV[i.level][0]}">${LV[i.level][1]}</td><td>${esc(i.cat)}</td><td>${i.pos}</td><td>${esc(i.unit)}</td><td style="font-family:var(--mono)">${esc(i.panel)}</td><td>${esc(i.msg)}</td></tr>`).join('')}</tbody></table>`;
  if (sorted.length > limit) h += `<p class="hint">… ${sorted.length - limit} more — download the audit CSV for the full list.</p>`;
  return h;
}
export const auditCSV = (a) => '﻿' + [['LEVEL', 'CHECK', 'POSITION', 'UNIT', 'PANEL', 'FINDING'], ...a.items.map((i) => [i.level, i.cat, i.pos, i.unit, i.panel, i.msg])]
  .map((r) => r.map((v) => { const s = String(v ?? ''); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n') + '\r\n';
