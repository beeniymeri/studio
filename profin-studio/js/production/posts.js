// Roadmap item 16, step 1: post-processors as data. One JSON per machine family (posts/*.json) describes the
// coordinate system (zero corner, Z zero on the panel top or on the table, work offset), the tool numbers, the
// macros (header, footer, tool change, drilling cycle, turning the panel over), the number format and the file
// layout (one program per panel, or one job file with a sub-program per panel).
//
// Every post renders from the PROFIN reference program (exports.js panelGcode: panel-local mm, zero at the
// lower-left corner of the top face). readProgram() reads a posted file back into panel-local moves, and
// verifyPost() checks that it drills the same holes and cuts the same paths with the expected tools — the
// simulator's "Post" check. Family posts are drafts until checked on the machine with the test piece.

import GENERIC from './posts/generic-iso.json' with { type: 'json' };
import HOMAG from './posts/homag.json' with { type: 'json' };
import BIESSE from './posts/biesse.json' with { type: 'json' };
import SCM from './posts/scm.json' with { type: 'json' };
import HOLZHER from './posts/holzher.json' with { type: 'json' };

export const BUILT_IN_POSTS = [GENERIC, HOMAG, BIESSE, SCM, HOLZHER];
export const GENERIC_POST = GENERIC;
const KEY = 'profin-posts';
const store = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } };

/** Built-in posts plus the ones edited in the CNC workspace (saved in this browser). */
export const allPosts = () => [...BUILT_IN_POSTS, ...Object.values(store().custom || {})];
export const postById = (id) => allPosts().find((p) => p.id === id) || GENERIC;
/** The family post a machine starts with (by maker); generic ISO for routers and unknown makers. */
export const defaultPostFor = (machine) => BUILT_IN_POSTS.find((p) => p !== GENERIC && p.makers.includes(machine?.maker)) || GENERIC;
/** The post chosen for a machine (CNC workspace → Post), else its family default. */
export const postFor = (machine) => { const id = store().chosen?.[machine?.id]; return id ? postById(id) : defaultPostFor(machine); };
export function choosePost(machineId, postId) { const s = store(); s.chosen = { ...(s.chosen || {}), [machineId]: postId }; save(s); }
/** Save an edited post (a copy of a built-in one under a new id). Returns the problems found, [] when it was saved. */
export function savePost(post) {
  const errs = checkPost(post);
  if (BUILT_IN_POSTS.some((p) => p.id === post.id)) errs.push('Use a new id: the built-in posts stay as they are.');
  if (errs.length) return errs;
  const s = store(); s.custom = { ...(s.custom || {}), [post.id]: { ...post, status: post.status === 'machine-tested' ? 'machine-tested' : 'custom' } }; save(s);
  return [];
}
export function deletePost(id) { const s = store(); delete s.custom?.[id]; for (const [m, p] of Object.entries(s.chosen || {})) if (p === id) delete s.chosen[m]; save(s); }

/** Structural check of a post (what the renderer needs). */
export function checkPost(p) {
  const e = [];
  if (!p || typeof p !== 'object') return ['Not a post: expected a JSON object.'];
  if (!/^[a-z0-9][a-z0-9_-]{1,40}$/i.test(p.id || '')) e.push('id: letters, digits, - and _ (2–41 characters).');
  if (!p.name) e.push('name is missing.');
  if (!['per-panel', 'per-job'].includes(p.layout)) e.push('layout: "per-panel" or "per-job".');
  if (!(Number.isInteger(p.decimals) && p.decimals >= 0 && p.decimals <= 4)) e.push('decimals: 0 to 4.');
  if (!['paren', 'semicolon', 'none'].includes(p.comments)) e.push('comments: "paren", "semicolon" or "none".');
  if (!['lower-left', 'upper-left', 'lower-right', 'upper-right'].includes(p.coords?.origin)) e.push('coords.origin: lower-left, upper-left, lower-right or upper-right.');
  if (!['top', 'table'].includes(p.coords?.zZero)) e.push('coords.zZero: "top" or "table".');
  for (const k of ['header', 'footer', 'toolChange', 'manualToolChange', 'flip']) if (!Array.isArray(p[k])) e.push(`${k}: a list of lines.`);
  if (!(p.toolChange || []).some((l) => l.includes('{T}'))) e.push('toolChange needs {T}.');
  if (!(p.flip || []).some((l) => /\bM0?0\b|\bM0?1\b/.test(l))) e.push('flip must stop the program (M0 or M1) so the panel can be turned.');
  if (p.drill?.cycle && !(['{X}', '{Y}', '{Z}'].every((w) => p.drill.cycle.includes(w)) && p.drill.repeat && p.drill.end)) e.push('drill.cycle needs {X} {Y} {Z}, with drill.repeat and drill.end.');
  if (p.layout === 'per-job' && !(p.job?.call?.includes('{SUB}') && p.job?.subStart?.includes('{SUB}') && p.job?.subEnd)) e.push('per-job layout needs job.call, job.subStart (with {SUB}) and job.subEnd.');
  for (const [k, v] of Object.entries(p.tools || {})) if (!(Number.isInteger(v) && v >= 0 && v < 10000)) e.push(`tools.${k}: a whole number.`);
  return e;
}

// ------------------------------------------------------------------ coordinates
const xyOut = (post, x, y, d) => {
  const o = post.coords.origin;
  return [/right/.test(o) ? d.L - x : x, /upper/.test(o) ? d.W - y : y];
};
const zOut = (post, z, d) => (post.coords.zZero === 'table' ? z + d.T : z);
const fmt = (post, v) => { const s = (+v).toFixed(post.decimals); return /^-0\.?0*$/.test(s) ? s.slice(1) : s; };

const comment = (post, text) => (post.comments === 'none' ? null : post.comments === 'semicolon' ? `; ${text}` : `(${text})`);
const fill = (line, vars) => line.replace(/\{([A-Z]+)\}/g, (m, k) => (k in vars ? vars[k] : m));

/** Split a reference program into head comments, body and the closing lines. */
function sections(text) {
  const lines = text.split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  const g21 = lines.findIndex((l) => /^G21 G90 G17/.test(l));
  let end = lines.length - 1;
  while (end > 0 && lines[end] !== 'G0 X0 Y0') end--;
  return { head: lines.slice(1, g21).map((l) => l.replace(/^\((.*)\)$/, '$1')), body: lines.slice(g21 + 1, end) };
}
/** The head comments of a posted program: the zero line says the post's own zero, and a draft post says so. */
function headFor(post, head) {
  if (post.id === GENERIC.id) return head;
  const zero = `ZERO X0 Y0 ${post.coords.origin.toUpperCase()} PANEL CORNER, Z0 ${post.coords.zZero === 'table' ? 'MACHINE TABLE' : 'TOP SURFACE OF THE PANEL'}${post.coords.workOffset ? ` (${post.coords.workOffset})` : ''}`;
  return [...head.map((c) => (/^ZERO /.test(c) ? zero : c)), `POST ${post.name.toUpperCase().replace(/[^ -~]/g, '-').replace(/[();]/g, ' ')} - ${String(post.status || 'custom').toUpperCase()}${post.status === 'machine-tested' ? '' : ', CHECK WITH THE TEST PIECE'}`];
}

/**
 * Render one reference program (exports.js panelGcode) through a post.
 * d = { L, W, T, program, title, safeZ } (panel size in mm; program: number / name for the header).
 * `bodyOnly` gives the motion part without header and footer (for per-job sub-programs).
 */
export function renderPost(text, post, d, { bodyOnly = false } = {}) {
  const { head: h0, body } = sections(text);
  const head = headFor(post, h0);
  const safeZ = d.safeZ ?? 20;
  const vars = { PROGRAM: d.program ?? 1, L: fmt(post, d.L), W: fmt(post, d.W), T: fmt(post, d.T), SAFEZ: fmt(post, zOut(post, safeZ, d)), PROJECT: d.project || '', TITLE: d.title || '' };
  const out = [];
  const tpl = (lines) => {
    for (const l of lines) {
      if (l === '{COMMENTS}') { for (const c of head) { const s = comment(post, c); if (s) out.push(s); } continue; }
      if (l === '{WORKOFFSET}') { if (post.coords.workOffset) out.push(post.coords.workOffset); continue; }
      out.push(fill(l, vars));
    }
  };
  if (!bodyOnly) tpl(post.header);
  let lastG = null;
  const motion = (g, w) => {
    const parts = [];
    if (!(post.modalG && g === lastG)) parts.push(g);
    lastG = g;
    if (w.X != null) { const [x, y] = xyOut(post, w.X, w.Y, d); parts.push(`X${fmt(post, x)}`, `Y${fmt(post, y)}`); }
    if (w.Z != null) parts.push(`Z${fmt(post, zOut(post, w.Z, d))}`);
    if (w.F != null) parts.push(`F${Math.round(w.F)}`);
    return parts.join(' ');
  };
  const words = (l) => { const w = {}; for (const [, k, v] of l.matchAll(/([A-Z])(-?\d+(?:\.\d+)?)/g)) w[k] = +v; return w; };
  const drillAt = (i) => {
    const a = body[i]?.match(/^G0 X(\S+) Y(\S+)$/), b = body[i + 1]?.match(/^G0 Z(\S+)$/), c = body[i + 2]?.match(/^G1 Z(\S+) F(\S+)$/);
    return a && b && c && body[i + 3] === `G0 Z${b[1]}` ? { x: +a[1], y: +a[2], r: +b[1], z: +c[1], f: +c[2] } : null;
  };
  for (let i = 0; i < body.length; i++) {
    const l = body[i];
    const tc = l.match(/^\(TOOL CHANGE (\S+) (\S+)/);
    if (tc) {
      const s = comment(post, l.slice(1, -1)); if (s) out.push(s);
      const next = body[i + 1] || '', manual = /^M0 /.test(next);
      const no = (next.match(/T(\d+)/) || [])[1] ?? (tc[1].match(/\d+/) || ['0'])[0];
      const S = (body[i + 2]?.match(/^S(\d+) M3$/) || [])[1] ?? '';
      const T = post.tools?.[tc[2]] ?? +no;
      tpl((manual ? post.manualToolChange : post.toolChange).map((x) => fill(x, { T, S, TOOL: tc[2] })));
      i += S ? 2 : 1;
      lastG = null;
      continue;
    }
    if (/^\(SETUP 2/.test(l) && body[i + 1] === 'M0') { const s = comment(post, l.slice(1, -1)); if (s) out.push(s); tpl(post.flip); i++; lastG = null; continue; }
    if (l.startsWith('(')) { const s = comment(post, l.slice(1, -1)); if (s) out.push(s); continue; }
    const h = post.drill?.cycle && drillAt(i);
    if (h) {
      // a run of holes at the same depth, retract and feed: one canned cycle
      const run = [h];
      let j = i + 4;
      for (let n; (n = drillAt(j)) && n.z === h.z && n.r === h.r && n.f === h.f; j += 4) run.push(n);
      run.forEach((q, k) => {
        const [x, y] = xyOut(post, q.x, q.y, d);
        out.push(fill(k ? post.drill.repeat : post.drill.cycle, { X: fmt(post, x), Y: fmt(post, y), Z: fmt(post, zOut(post, q.z, d)), R: fmt(post, zOut(post, q.r, d)), F: Math.round(q.f) }));
      });
      out.push(post.drill.end);
      lastG = null;
      i = j - 1;
      continue;
    }
    const g = l.match(/^G([01])\b/);
    if (g) { out.push(motion(`G${g[1]}`, words(l.slice(2)))); continue; }
    out.push(l);
  }
  if (bodyOnly) return out;
  tpl(post.footer);
  return number(post, out).join(post.eol || '\r\n') + (post.eol || '\r\n');
}
function number(post, lines) {
  if (!post.lineNumbers) return lines;
  let n = post.lineNumbers.start;
  return lines.map((l) => { if (/^[%(;]/.test(l) || /^O\d/.test(l) || !l.trim()) return l; const s = `N${n} ${l}`; n += post.lineNumbers.step; return s; });
}

/**
 * Render a whole job: files = [{ name, text, L, W, T, title }] (reference programs, one per panel).
 * per-panel posts: one file each, renamed to the post's extension; per-job posts: one file, a sub-program per panel.
 */
export function renderJob(files, post, { project = '' } = {}) {
  const ext = post.ext;
  if (post.layout !== 'per-job') return files.map((f, k) => ({ name: ext ? f.name.replace(/\.[^.]+$/, `.${ext}`) : f.name, text: post.id === GENERIC.id ? f.text : renderPost(f.text, post, { ...f, program: 1000 + k + 1, project }) }));
  const J = post.job, out = [];
  const head = { L: 0, W: 0, T: 0, program: 1000, project, title: project };
  const vars = { PROJECT: project, COUNT: files.length };
  // main program: header of the first panel, then a call per panel with a stop to load the next one
  const first = files[0] || head;
  out.push(...post.header.filter((l) => l !== '{COMMENTS}').map((l) => (l === '{WORKOFFSET}' ? post.coords.workOffset : fill(l, { PROGRAM: 1000, L: fmt(post, first.L), W: fmt(post, first.W), T: fmt(post, first.T) }))).filter(Boolean));
  out.push(...J.main.map((l) => fill(l, vars)));
  files.forEach((f, k) => {
    const sub = 1001 + k;
    if (k) out.push(fill(J.between, { TITLE: String(f.title || f.name).toUpperCase().replace(/[^ -~]/g, '?').replace(/[();]/g, ' ') }));
    out.push(fill(J.call, { SUB: sub }));
  });
  out.push(...J.end);
  files.forEach((f, k) => {
    out.push(fill(J.subStart, { SUB: 1001 + k }));
    const c = comment(post, `PANEL ${String(f.title || f.name).toUpperCase().replace(/[^ -~]/g, '?').replace(/[();]/g, ' ')} ${f.L}X${f.W}X${f.T}`);
    if (c) out.push(c);
    out.push(...renderPost(f.text, post, f, { bodyOnly: true }));
    out.push(fill(J.subEnd, {}));
  });
  return [{ name: `${String(project || 'PROFIN').normalize('NFD').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40) || 'PROFIN'}_JOB.${ext || 'nc'}`, text: number(post, out).join(post.eol || '\r\n') + (post.eol || '\r\n') }];
}

// ------------------------------------------------------------------ reading a posted program back
/**
 * Read a posted program back into panel-local moves (the reference frame), whatever the post.
 * Returns one program per panel: [{ holes: [{x,y,z}], cuts: [{x,y,z}], rapids, tools: [T], stops }].
 * A plunge straight followed by a retract (no XY move between) counts as a hole, as does every point of a G81 cycle.
 */
export function readProgram(text, post, dims) {
  const raw = text.split(/\r?\n/).map((l) => l.replace(/^N\d+\s*/, '').replace(/\(.*?\)/g, '').replace(/;.*/, '').trim());
  const subs = new Map(), main = [];
  let cur = main;
  for (const l of raw) {
    if (!l || l === '%') continue;
    const o = l.match(/^O(\d+)$/);
    if (o) { if (post.layout === 'per-job' && main.length) { cur = []; subs.set(+o[1], cur); } continue; }
    cur.push(l);
  }
  const programs = [];
  const inv = (x, y, d) => xyOut(post, x, y, d); // the zero-corner change is its own inverse
  const zin = (z, d) => (post.coords.zZero === 'table' ? z - d.T : z);
  const run = (lines, d, P) => {
    let g = null, pos = { x: 0, y: 0, z: 0 }, pending = null;
    const flush = () => { if (pending) { P.cuts.push(pending); pending = null; } };
    for (const l of lines) {
      const w = {}; for (const [, k, v] of l.matchAll(/([A-Z])(-?\d+(?:\.\d+)?)/g)) (w[k] ??= []).push(+v);
      for (const t of (w.T || [])) P.tools.push(t);
      if ((w.M || []).some((m) => m === 0 || m === 1)) { flush(); P.stops++; }
      if ((w.M || []).includes(98)) { flush(); const s = subs.get(w.P?.[0]); if (s) { const Q = blank(); run(s, dims[programs.length] || dims[0], Q); programs.push(Q); } continue; }
      const gs = (w.G || []).filter((v) => [0, 1, 80, 81].includes(v));
      if (gs.includes(80)) { g = null; continue; }
      if (gs.length) g = gs[gs.length - 1];
      const hasXY = w.X || w.Y, hasZ = w.Z;
      if (g === 81 && (hasXY || hasZ)) {
        flush();
        if (w.Z) P._cz = w.Z[0];
        const [x, y] = inv(w.X?.[0] ?? pos.x, w.Y?.[0] ?? pos.y, d);
        P.holes.push({ x, y, z: zin(P._cz, d) });
        pos = { ...pos, x: w.X?.[0] ?? pos.x, y: w.Y?.[0] ?? pos.y };
        continue;
      }
      if (g !== 0 && g !== 1) continue;
      const nx = w.X?.[0] ?? pos.x, ny = w.Y?.[0] ?? pos.y, nz = w.Z?.[0] ?? pos.z;
      const [x, y] = inv(nx, ny, d), z = zin(nz, d);
      if (g === 1) {
        if (!hasXY && hasZ && nz < pos.z) { flush(); pending = { x, y, z, plunge: true }; }
        else { flush(); P.cuts.push({ x, y, z }); }
      } else {
        if (pending?.plunge && !hasXY && hasZ && nz > pos.z) { P.holes.push({ x: pending.x, y: pending.y, z: pending.z }); pending = null; }
        else flush();
        P.rapids++;
      }
      pos = { x: nx, y: ny, z: nz };
    }
    flush();
    delete P._cz;
  };
  const blank = () => ({ holes: [], cuts: [], rapids: 0, tools: [], stops: 0 });
  if (post.layout === 'per-job') {
    const P = blank(); run(main, dims[0], P);
    if (!programs.length) programs.push(P);
    programs.stops = P.stops;
  } else { const P = blank(); run(main, dims[0], P); programs.push(P); }
  return programs;
}

/**
 * Check a posted panel program against its reference: same holes, same cut points, the post's tool numbers in the
 * same order, the same number of program stops. Returns { ok, holes, cuts, tools, problems[] }.
 */
export function verifyPost(reference, posted, post, d, { program = null } = {}) {
  const ref = readProgram(reference, GENERIC, [d])[0];
  const got = program || readProgram(posted, post, [d])[0];
  const tol = 0.6 * 10 ** -post.decimals + 1e-6, near = (a, b) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol && Math.abs(a.z - b.z) <= tol;
  const problems = [];
  const same = (label, A, B) => {
    if (A.length !== B.length) return problems.push(`${label}: ${B.length} in the posted program, ${A.length} in the reference`);
    const k = A.findIndex((a, i) => !near(a, B[i]));
    if (k >= 0) problems.push(`${label} ${k + 1}: posted X${B[k].x.toFixed(2)} Y${B[k].y.toFixed(2)} Z${B[k].z.toFixed(2)}, reference X${A[k].x.toFixed(2)} Y${A[k].y.toFixed(2)} Z${A[k].z.toFixed(2)}`);
  };
  same('Hole', ref.holes, got.holes);
  same('Cut point', ref.cuts, got.cuts);
  // tools changed by the machine (T… M6); a manual change only stops the program
  const want = [...reference.matchAll(/\(TOOL CHANGE (\S+) (\S+)[^\r\n]*\r?\nT(\d+) M6/g)].map((m) => post.tools?.[m[2]] ?? +m[3]);
  if (want.join() !== got.tools.join()) problems.push(`Tools: posted ${got.tools.map((t) => `T${t}`).join(' ') || 'none'}, expected ${want.map((t) => `T${t}`).join(' ') || 'none'}`);
  if (post.layout !== 'per-job' && got.stops !== ref.stops) problems.push(`Program stops: ${got.stops} posted, ${ref.stops} in the reference (turning the panel over, manual tool changes)`);
  return { ok: !problems.length, holes: got.holes.length, cuts: got.cuts.length, tools: got.tools, problems, program: got };
}

/** The posted program drawn on the panel (panel-local, top view): cuts as lines, holes as circles. */
export function postSVG(P, prog, { w = 640, h = 360 } = {}) {
  const pad = 20, s = Math.min((w - 2 * pad) / P.L, (h - 2 * pad) / P.W), X = (x) => pad + x * s, Y = (y) => h - pad - y * s;
  const segs = [];
  let prev = null;
  for (const c of prog.cuts) { if (prev && Math.hypot(c.x - prev.x, c.y - prev.y) > 0.01) segs.push(`M${X(prev.x).toFixed(1)} ${Y(prev.y).toFixed(1)}L${X(c.x).toFixed(1)} ${Y(c.y).toFixed(1)}`); prev = c; }
  return `<svg class="post-svg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;background:#fafafa;border:1px solid #ddd;border-radius:6px">
    <rect x="${X(0)}" y="${Y(P.W)}" width="${(P.L * s).toFixed(1)}" height="${(P.W * s).toFixed(1)}" fill="#f1e7d6" stroke="#8a7a60"/>
    <path d="${segs.join('')}" fill="none" stroke="#1565c0" stroke-width="1.6"/>
    ${prog.holes.map((q) => `<circle cx="${X(q.x).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="${Math.max(1.5, 2.5 * s).toFixed(1)}" fill="#c62828" opacity=".8"/>`).join('')}
    <text x="${X(0)}" y="${h - 4}" font-size="11" fill="#555">0,0</text></svg>`;
}
