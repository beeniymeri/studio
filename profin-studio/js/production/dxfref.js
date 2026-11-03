// PROFIN DXF reference import: read a panel DXF from another CAD/CAM (or a PROFIN export), parse the
// layer names into process / depth / diameter, rebuild the operations as a reference panel and compare
// it with the generated panel. Layer conventions understood:
//   PROFIN    <TYPE>_D<Ø>_Z<depth>_<FACE> · <TYPE>_W<w>_Z<d>_<FACE> · <TYPE>_Z<d>_<FACE>
//   generic   tokens Z<depth> D<Ø> C<centre> W<width>; words DRILL/BORE/HOLE, DSIDE/SIDE_DRILL/EDGE,
//             GROOVE/SLOT/NUT, POCKET, CONTOUR/PROFILE/OUTLINE/CUT; ABF-style aliases (ABF-…, ABF_GROOVE…).
// Unknown layers are listed, never guessed into machining.

import { OP_TYPES, processGroup, holesOf, isEdgeFace } from './machining.js';

/** DXF entities (LINE, CIRCLE, ARC, LWPOLYLINE, POLYLINE/VERTEX, TEXT) with their layer. */
export function parseDXF(text) {
  const t = String(text).split(/\r?\n/), ents = [];
  let i = 0, inEnt = false, cur = null, poly = null;
  const flush = () => { if (cur) { if (cur.type === 'LWPOLYLINE' || cur.type === 'POLYLINE') cur.pts = cur.pts || []; ents.push(cur); } cur = null; };
  while (i < t.length - 1) {
    const code = +t[i].trim(), val = t[i + 1].trim();
    i += 2;
    if (code === 0) {
      if (val === 'SECTION' || val === 'ENDSEC') { flush(); inEnt = false; }
      if (!inEnt && val === 'SECTION' && t[i]?.trim() === '2' && /ENTITIES|BLOCKS/.test(t[i + 1] || '')) { inEnt = true; i += 2; continue; }
      if (!inEnt) continue;
      if (val === 'VERTEX' && poly) { flush(); cur = { type: 'VERTEX', layer: poly.layer }; continue; }
      if (val === 'SEQEND') { flush(); poly = null; continue; }
      flush();
      cur = { type: val, layer: '0' };
      if (val === 'POLYLINE') { poly = cur; cur.pts = []; }
      continue;
    }
    if (!cur) continue;
    if (code === 8) cur.layer = val;
    else if (code === 10) { if (cur.type === 'LWPOLYLINE') (cur.pts ||= []).push([+val, 0]); else cur.x = +val; }
    else if (code === 20) { if (cur.type === 'LWPOLYLINE') cur.pts[cur.pts.length - 1][1] = +val; else cur.y = +val; }
    else if (code === 11) cur.x2 = +val;
    else if (code === 21) cur.y2 = +val;
    else if (code === 40) cur.r = +val;
    else if (code === 50) cur.a0 = +val;
    else if (code === 51) cur.a1 = +val;
    else if (code === 70) cur.flags = +val;
    else if (code === 1) cur.text = val;
  }
  flush();
  // fold VERTEX records into their POLYLINE
  const out = [];
  let pl = null;
  for (const e of ents) {
    if (e.type === 'POLYLINE') { pl = e; out.push(e); } else if (e.type === 'VERTEX' && pl) pl.pts.push([e.x, e.y]); else { if (e.type !== 'VERTEX') pl = null; out.push(e); }
  }
  return out.filter((e) => e.type !== 'VERTEX');
}

/** Layer name → { process, type, face, depth, dia, width, centre, recognized, source }. */
export function layerInfo(name) {
  const L = String(name).toUpperCase(), tok = (k) => { const m = L.match(new RegExp(`(?:^|[_\\-\\s])${k}(\\d+(?:[.,]\\d+)?)`)); return m ? +m[1].replace(',', '.') : null; };
  const face = (L.match(/_(TOP|BOTTOM|LEFT|RIGHT|FRONT|BACK)(?:_|$)/) || [])[1] || null;
  const info = { layer: name, depth: tok('Z'), dia: tok('D'), width: tok('W'), centre: tok('C'), face, recognized: false, source: '', process: '', type: '' };
  const prof = Object.keys(OP_TYPES).sort((a, b) => b.length - a.length).find((k) => L.startsWith(`${k}_`) || L === k);
  if (prof) Object.assign(info, { type: prof, recognized: true, source: 'PROFIN' });
  else if (/^ABF/.test(L)) info.source = 'ABF-style';
  if (/^PANEL_(FRONT|BACK|LEFT|RIGHT)_OUTLINE$/.test(L) || /_(FRONT|BACK|LEFT|RIGHT)_(D[\d.]+_)?Z/.test(L)) Object.assign(info, { edgeSheet: true, ignore: true });
  else if (/^PANEL_OUTLINE$|^OUTLINE$|^CONTOUR$|PROFILE_ON|^PROFIL/.test(L)) Object.assign(info, { process: 'EXTERNAL_CUTTING', type: info.type || 'CONTOUR', recognized: true, outline: /OUTLINE|PROFILE_ON|^CONTOUR$/.test(L) });
  else if (/DSIDE|SIDE_?DRILL|EDGE_?(BORE|DRILL)|HORIZ/.test(L)) Object.assign(info, { process: 'SIDE_DRILLING', type: info.type || 'HORIZONTAL_DRILL', recognized: true });
  else if (/GROOVE|SLOT|NUT|DADO|KANAL/.test(L)) Object.assign(info, { process: 'SLOT_MILLING', type: info.type || 'GROOVE', recognized: true });
  else if (/POCKET|TASCHE|XHEP/.test(L)) Object.assign(info, { process: 'POCKET_MILLING', type: info.type || 'POCKET', recognized: true });
  else if (/DRILL|BORE|HOLE|BOHR|SYSTEM32|HINGE|MINIFIX|DOWEL|^ABF.*D\d/.test(L) || (info.dia && info.depth)) Object.assign(info, { process: 'FACE_DRILLING', type: info.type || 'DRILL', recognized: true });
  if (info.type && !info.process) info.process = processGroup({ type: info.type, kind: OP_TYPES[info.type]?.kind, face: info.face || 'TOP' });
  if (/^(0|INFO|DEFPOINTS|TEXT|DIM)/.test(L)) info.ignore = true;
  return info;
}

/** Layer audit rows: [{ layer, count, recognized, source, process, depth, dia, centre }]. */
export function layerAudit(ents) {
  const m = new Map();
  for (const e of ents) { const r = m.get(e.layer) || m.set(e.layer, { ...layerInfo(e.layer), count: 0 }).get(e.layer); r.count++; }
  return [...m.values()];
}

/** Reference panel from DXF entities: outline (largest closed shape or the bounding box) + ops. */
export function referencePanel(ents, { T = 18, name = 'Reference' } = {}) {
  let geo = ents.filter((e) => !layerInfo(e.layer).ignore && e.type !== 'TEXT');
  const ol = geo.filter((e) => layerInfo(e.layer).outline).flatMap((e) => (e.pts ? e.pts : e.type === 'LINE' ? [[e.x, e.y], [e.x2, e.y2]] : []));
  if (ol.length) { const bx = [Math.min(...ol.map((p) => p[0])) - 1, Math.min(...ol.map((p) => p[1])) - 1, Math.max(...ol.map((p) => p[0])) + 1, Math.max(...ol.map((p) => p[1])) + 1]; geo = geo.filter((e) => e.x == null || (e.x >= bx[0] && e.x <= bx[2] && e.y >= bx[1] && e.y <= bx[3])); }
  const xs = [], ys = [];
  for (const e of geo) { if (e.pts) for (const p of e.pts) { xs.push(p[0]); ys.push(p[1]); } else if (e.x != null) { xs.push(e.x); ys.push(e.y); if (e.x2 != null) { xs.push(e.x2); ys.push(e.y2); } } }
  const outl = geo.filter((e) => layerInfo(e.layer).outline);
  const src = outl.length ? outl : geo;
  const pick = (f, arr) => (arr.length ? f(...arr) : 0);
  const ox = [], oy = [];
  for (const e of src) { if (e.pts) for (const p of e.pts) { ox.push(p[0]); oy.push(p[1]); } else if (e.x != null && e.type === 'LINE') { ox.push(e.x, e.x2); oy.push(e.y, e.y2); } }
  const x0 = pick(Math.min, ox.length ? ox : xs), y0 = pick(Math.min, oy.length ? oy : ys), x1 = pick(Math.max, ox.length ? ox : xs), y1 = pick(Math.max, oy.length ? oy : ys);
  const P = { code: name, name, role: 'Reference', L: +(x1 - x0).toFixed(2), W: +(y1 - y0).toFixed(2), T, ops: [], notches: [], notes: [], edges: {} };
  const unknown = new Set();
  let n = 0;
  for (const e of geo) {
    const li = layerInfo(e.layer);
    if (li.outline) continue;
    if (!li.recognized) { unknown.add(e.layer); continue; }
    const face = li.face && !isEdgeFace(li.face) ? li.face : 'TOP', base = { id: `REF-${++n}`, face, source: 'DXF_REFERENCE', layer: e.layer };
    if (e.type === 'CIRCLE') P.ops.push({ ...base, type: OP_TYPES[li.type]?.kind === 'DRILL' ? li.type : 'DRILL', kind: 'DRILL', x: +(e.x - x0).toFixed(2), y: +(e.y - y0).toFixed(2), dia: li.dia || +(e.r * 2).toFixed(2), depth: li.depth || 0, count: 1, pitch: 0, axis: 'X', tool: '' });
    else if (e.type === 'LINE') {
      const ax = Math.abs(e.x2 - e.x) >= Math.abs(e.y2 - e.y) ? 'X' : 'Y', a = ax === 'X' ? (e.x < e.x2 ? [e.x, e.y] : [e.x2, e.y2]) : (e.y < e.y2 ? [e.x, e.y] : [e.x2, e.y2]);
      P.ops.push({ ...base, type: OP_TYPES[li.type]?.kind === 'LINE' ? li.type : 'GROOVE', kind: 'LINE', x: +(a[0] - x0).toFixed(2), y: +(a[1] - y0).toFixed(2), axis: ax, length: +Math.hypot(e.x2 - e.x, e.y2 - e.y).toFixed(2), width: li.width || 4, depth: li.depth || 0, tool: '' });
    } else if (e.pts?.length > 1) P.ops.push({ ...base, type: 'FRONT_TOOLPATH', kind: 'PATH', x: +(e.pts[0][0] - x0).toFixed(2), y: +(e.pts[0][1] - y0).toFixed(2), points: e.pts.map(([x, y]) => [+(x - x0).toFixed(2), +(y - y0).toFixed(2)]), closed: !!(e.flags & 1), width: li.width || 6, depth: li.depth || 0, strategy: /POCKET/.test(li.process) ? 'POCKET_BOUNDARY' : 'END_MILL', tool: '' });
  }
  for (const o of P.ops) o.group = processGroup(o);
  if (unknown.size) P.notes.push(`Not recognised (left out): ${[...unknown].join(', ')}`);
  return { panel: P, unknown: [...unknown], origin: [x0, y0] };
}

/** Compare a reference panel with a generated one: holes matched within `tol` mm (same Ø ±0.3). */
export function comparePanels(ref, P, { tol = 0.6 } = {}) {
  const holes = (Q) => Q.ops.filter((o) => o.kind === 'DRILL' && !isEdgeFace(o.face)).flatMap((o) => holesOf(o).map(([x, y]) => ({ x, y, dia: o.dia, face: o.face, type: o.type, depth: o.depth })));
  const a = holes(ref), b = holes(P), used = new Set(), matched = [], missing = [];
  for (const h of a) {
    const j = b.findIndex((k, i) => !used.has(i) && Math.abs(k.dia - h.dia) <= 0.3 && Math.hypot(k.x - h.x, k.y - h.y) <= tol);
    if (j >= 0) { used.add(j); matched.push({ ref: h, gen: b[j], depthDiff: h.depth ? +(b[j].depth - h.depth).toFixed(2) : null }); } else missing.push(h);
  }
  const extra = b.filter((_, i) => !used.has(i));
  return { sizeMatch: Math.abs(ref.L - P.L) < 0.6 && Math.abs(ref.W - P.W) < 0.6, matched: matched.length, missing, extra, depthMismatch: matched.filter((m) => m.depthDiff && Math.abs(m.depthDiff) > 0.3) };
}
