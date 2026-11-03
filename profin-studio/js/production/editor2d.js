// PROFIN CNC 2D operation editor: panel TOP view (Y up) with every op as a pickable marker.
//   select mode — click selects, drag moves (snapped); edge bores slide along their edge.
//   connector mode — hover shows a ghost on the nearest joint edge, click places a connector there.
// Geometry and drawing are pure (testable); `mountEditor` wires pointer events and reports changes
// through callbacks — persistence lives in edits.js.

import { panelOutline, holesOf, isEdgeFace, OP_TYPES } from './machining.js';
import { jointEdges, nearestEdge, snapValue } from './edits.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COL = { HINGE: '#2f9e55', CONNECTOR: '#8b5cf6', SYSTEM32: '#2563eb', HARDWARE: '#0891b2', DRILLING: '#2563eb', GROOVE: '#b7791f', CONTOUR: '#0e7490', POCKET: '#b7791f', FRONT: '#be185d', EDGE: '#be185d', MACHINING: '#555' };
const colorOf = (op) => COL[OP_TYPES[op.type]?.family] || '#2563eb';

/** Screen mapping of the editor (viewBox px ↔ panel mm). */
export function editorView(P, w = 760, h = 440, pad = 36) {
  const s = Math.min((w - 2 * pad) / P.L, (h - 2 * pad) / P.W);
  return { w, h, pad, s, X: (x) => pad + x * s, Y: (y) => h - pad - y * s, toPanel: (px, py) => [(px - pad) / s, (h - pad - py) / s] };
}
/** Anchor of an op in panel coords (edge ops sit on the border at their along-edge position). */
export function opAnchor(P, op) {
  if (!isEdgeFace(op.face)) return op.points?.[0] || [op.x, op.y];
  const a = op.x;
  return op.face === 'LEFT' ? [0, a] : op.face === 'RIGHT' ? [P.L, a] : op.face === 'FRONT' ? [a, 0] : [a, P.W];
}
/** Op position for a dragged anchor point (snapped); edge ops keep their thickness coordinate. */
export function dragTarget(P, op, x, y, snap = 0) {
  if (isEdgeFace(op.face)) {
    const span = op.face === 'LEFT' || op.face === 'RIGHT' ? P.W : P.L, a = op.face === 'LEFT' || op.face === 'RIGHT' ? y : x;
    return [Math.max(0, Math.min(span, snapValue(a, snap))), op.y];
  }
  return [Math.max(0, Math.min(P.L, snapValue(x, snap))), Math.max(0, Math.min(P.W, snapValue(y, snap)))];
}
/** Nearest op to a panel point within `tol` mm (anchors, holes, line midpoints). */
export function pickOp(P, x, y, tol = 12) {
  let best = null, bd = tol;
  for (const op of P.ops) {
    const pts = op.kind === 'DRILL' ? (isEdgeFace(op.face) ? holesOf(op).map(([a]) => opAnchor(P, { ...op, x: a })) : holesOf(op))
      : op.kind === 'LINE' ? [[op.x, op.y], op.axis === 'X' ? [op.x + op.length / 2, op.y] : [op.x, op.y + op.length / 2]]
        : op.kind === 'RECT' ? [[op.x + (op.w || 0) / 2, op.y + (op.h || 0) / 2], [op.x, op.y]] : op.points || [[op.x, op.y]];
    for (const p of pts) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = op; } }
  }
  return best;
}

/** Editor SVG. `sel` = selected op id, `ghost` = { edge, s } connector preview. */
export function editorSVG(P, { sel = null, ghost = null, w = 760, h = 440 } = {}) {
  const V = editorView(P, w, h), { X, Y, s } = V;
  const loops = panelOutline(P).map((lp) => `M${lp.map((p) => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(' L')} Z`).join(' ');
  let g = `<path d="${loops}" fill="#efe6d6" stroke="#333" stroke-width="1.2" fill-rule="evenodd"/>`;
  for (const e of jointEdges(P)) {
    const [a, b] = e === 'LEFT' ? [[0, 0], [0, P.W]] : e === 'RIGHT' ? [[P.L, 0], [P.L, P.W]] : e === 'FRONT' ? [[0, 0], [P.L, 0]] : [[0, P.W], [P.L, P.W]];
    g += `<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}" stroke="#8b5cf6" stroke-width="4" opacity=".18"/>`;
  }
  for (const op of P.ops) {
    const on = op.id === sel, col = on ? '#f06d78' : colorOf(op), sw = on ? 2.2 : 1, dash = op.face === 'BOTTOM' ? ' stroke-dasharray="3 2"' : '', dis = op.disabled ? ' opacity=".35"' : '';
    const tip = `<title>${esc(`${OP_TYPES[op.type]?.label || op.type} · ${op.face} · ${op.x},${op.y}${op.dia ? ` Ø${op.dia}` : ''} Z${op.depth}${op.manual ? ' · manual' : op.edited ? ' · edited' : ''}${op.link ? ` · ${op.link}` : ''}`)}</title>`;
    let body = '';
    if (op.kind === 'DRILL' && !isEdgeFace(op.face)) body = holesOf(op).map(([x, y]) => `<circle cx="${X(x).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="${Math.max(2, (op.dia / 2) * s).toFixed(1)}" fill="${col}" fill-opacity="${op.face === 'BOTTOM' ? 0.08 : 0.35}" stroke="${col}" stroke-width="${sw}"${dash}/>`).join('');
    else if (op.kind === 'DRILL') body = holesOf(op).map(([a]) => { const p = opAnchor(P, { ...op, x: a }); const off = op.face === 'LEFT' ? [-5, 0] : op.face === 'RIGHT' ? [5, 0] : op.face === 'FRONT' ? [0, 5] : [0, -5]; return `<rect x="${(X(p[0]) + off[0] - 3.5).toFixed(1)}" y="${(Y(p[1]) + off[1] - 3.5).toFixed(1)}" width="7" height="7" fill="${col}" stroke="${on ? '#000' : 'none'}"/>`; }).join('');
    else if (op.kind === 'LINE' && isEdgeFace(op.face)) { const a = opAnchor(P, op), b = opAnchor(P, { ...op, x: op.x + op.length }); body = `<line x1="${X(a[0]).toFixed(1)}" y1="${Y(a[1]).toFixed(1)}" x2="${X(b[0]).toFixed(1)}" y2="${Y(b[1]).toFixed(1)}" stroke="${col}" stroke-width="6" opacity=".8"${dash}/>`; }
    else if (op.kind === 'LINE') { const [x0, y0, x1, y1] = op.axis === 'X' ? [op.x, op.y - op.width / 2, op.x + op.length, op.y + op.width / 2] : [op.x - op.width / 2, op.y, op.x + op.width / 2, op.y + op.length]; body = `<rect x="${X(x0).toFixed(1)}" y="${Y(y1).toFixed(1)}" width="${Math.max(1.5, (x1 - x0) * s).toFixed(1)}" height="${Math.max(1.5, (y1 - y0) * s).toFixed(1)}" fill="${col}" fill-opacity=".45" stroke="${col}" stroke-width="${sw}"${dash}/>`; }
    else if (op.kind === 'RECT') body = `<rect x="${X(op.x).toFixed(1)}" y="${Y(op.y + op.h).toFixed(1)}" width="${(op.w * s).toFixed(1)}" height="${(op.h * s).toFixed(1)}" fill="${op.type === 'GOLA_NOTCH' ? 'none' : col}" fill-opacity=".3" stroke="${col}" stroke-width="${sw}"${dash}/>`;
    else if (op.kind === 'PATH' && op.points) body = `<polyline points="${[...op.points, ...(op.closed ? [op.points[0]] : [])].map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="${Math.max(sw, (op.width || 2) * s).toFixed(1)}" opacity=".7"${dash}/>`;
    g += `<g data-op="${esc(op.id)}"${dis}>${tip}${body}</g>`;
  }
  if (ghost) {
    const p = ghost.edge === 'LEFT' ? [0, ghost.s] : ghost.edge === 'RIGHT' ? [P.L, ghost.s] : ghost.edge === 'FRONT' ? [ghost.s, 0] : [ghost.s, P.W];
    const inw = ghost.edge === 'LEFT' ? [1, 0] : ghost.edge === 'RIGHT' ? [-1, 0] : ghost.edge === 'FRONT' ? [0, 1] : [0, -1], b = ghost.b || 34, q = [p[0] + inw[0] * b, p[1] + inw[1] * b];
    g += `<g stroke="#f06d78" fill="none" stroke-width="1.5"><line x1="${X(p[0])}" y1="${Y(p[1])}" x2="${X(q[0])}" y2="${Y(q[1])}" stroke-dasharray="4 3"/><circle cx="${X(q[0])}" cy="${Y(q[1])}" r="${Math.max(3, 7.5 * s)}"/></g><text x="${X(q[0]) + 10}" y="${Y(q[1]) - 8}" font-size="11" fill="#f06d78">${esc(`${ghost.edge} · ${Math.round(ghost.s * 10) / 10} mm`)}</text>`;
  }
  g += `<text x="${V.pad}" y="${h - 10}" font-size="11" fill="#555">${esc(P.code)} · ${P.L} × ${P.W} × ${P.T} mm · X → · Y ↑ · origin lower-left of the top face · purple border = joint edge</text>`;
  return `<svg class="cnc-editor" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;background:#fff;border:1px solid rgba(128,128,128,.3);border-radius:8px;touch-action:none;user-select:none">${g}</svg>`;
}

/**
 * Wire the editor into `el`. handlers: onSelect(op|null), onMove(op, x, y), onPlace(x, y, edge).
 * Returns { set({ P, sel, mode, snap }), redraw() }.
 */
export function mountEditor(el, P, handlers = {}) {
  const st = { P, sel: null, mode: 'select', snap: 5, ghost: null, drag: null, w: 760, h: 440 };
  const draw = () => {
    let P2 = st.P;
    if (st.drag?.moved) P2 = { ...st.P, ops: st.P.ops.map((o) => (o.id === st.drag.op.id ? { ...o, x: st.drag.to[0], y: st.drag.to[1], ...(o.points ? { points: o.points.map(([a, b]) => [a + st.drag.to[0] - o.x, b + st.drag.to[1] - o.y]) } : {}) } : o)) };
    el.innerHTML = editorSVG(P2, { sel: st.sel, ghost: st.ghost, w: st.w, h: st.h });
  };
  const pt = (e) => {
    const svg = el.querySelector('svg');
    if (!svg) return [0, 0];
    const r = svg.getBoundingClientRect(), V = editorView(st.P, st.w, st.h);
    return V.toPanel((e.clientX - r.left) * (st.w / r.width), (e.clientY - r.top) * (st.h / r.height));
  };
  el.onpointerdown = (e) => {
    const [x, y] = pt(e);
    if (st.mode === 'connector') { handlers.onPlace?.(x, y, nearestEdge(st.P, x, y), st.snap); return; }
    const id = e.target.closest('[data-op]')?.dataset.op, op = id ? st.P.ops.find((o) => o.id === id) : pickOp(st.P, x, y, 30 / editorView(st.P, st.w, st.h).s);
    st.sel = op?.id || null;
    handlers.onSelect?.(op || null);
    if (op && op.type !== 'GOLA_NOTCH') { st.drag = { op, start: [x, y], to: [op.x, op.y], moved: false }; el.setPointerCapture?.(e.pointerId); }
    draw();
  };
  el.onpointermove = (e) => {
    const [x, y] = pt(e);
    if (st.mode === 'connector') {
      // joint edges first; a panel without joints shows the nearest edge (the contact score decides on click)
      const edge = nearestEdge(st.P, x, y) || nearestEdge(st.P, x, y, ['LEFT', 'RIGHT', 'FRONT', 'BACK']);
      st.ghost = edge ? { edge, s: snapValue(edge === 'LEFT' || edge === 'RIGHT' ? y : x, st.snap) } : null;
      draw();
      return;
    }
    if (!st.drag) return;
    const a = opAnchor(st.P, st.drag.op), dx = x - st.drag.start[0], dy = y - st.drag.start[1];
    if (!st.drag.moved && Math.hypot(dx, dy) * editorView(st.P, st.w, st.h).s < 3) return;
    const [nx, ny] = dragTarget(st.P, st.drag.op, a[0] + dx, a[1] + dy, st.snap);
    st.drag.to = isEdgeFace(st.drag.op.face) ? [nx, ny] : st.drag.op.points ? [st.drag.op.x + (nx - a[0]), st.drag.op.y + (ny - a[1])] : [nx, ny];
    st.drag.moved = true;
    draw();
  };
  el.onpointerup = () => {
    const d = st.drag;
    st.drag = null;
    if (d?.moved) handlers.onMove?.(d.op, Math.round(d.to[0] * 100) / 100, Math.round(d.to[1] * 100) / 100);
    else draw();
  };
  el.onpointerleave = () => { if (st.mode === 'connector') { st.ghost = null; draw(); } };
  draw();
  return { set(o) { Object.assign(st, o); if (o.mode && o.mode !== 'connector') st.ghost = null; draw(); }, redraw: draw, state: st };
}
