// CNC workspace → Post (roadmap item 16, step 1): pick the post-processor for the machine, see the panel's program
// as the post writes it, and check it against the PROFIN reference program (same holes, same cut points, the
// post's tool numbers, the same stops). "Check every panel" runs the same check over the whole job.
import { allPosts, postFor, postById, choosePost, savePost, deletePost, checkPost, renderPost, renderJob, readProgram, verifyPost, postSVG, BUILT_IN_POSTS, GENERIC_POST } from './posts.js';
import { panelGcode, gcodePerPanel, testPiece, safeName } from './exports.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const noXform = (post, process) => (post.id !== GENERIC_POST.id && process ? { ...process, coordinate: { ...(process.coordinate || {}), applyToExports: false } } : process);

/** One panel through a post: { reference, text, check }. */
export function postPanel(P, machine, process, post) {
  const reference = panelGcode(P, { machine, process: noXform(post, process), title: P.code });
  const d = { L: P.L, W: P.W, T: P.T, program: 1001, title: `${P.code} ${P.name || ''}`.trim() };
  if (post.layout === 'per-job') {
    const [f] = renderJob([{ name: `${safeName(P.code)}.nc`, text: reference, ...d }], post, { project: P.code });
    return { reference, text: f.text, check: verifyPost(reference, f.text, post, d, { program: readProgram(f.text, post, [d])[0] }) };
  }
  const text = post.id === GENERIC_POST.id ? reference : renderPost(reference, post, d);
  return { reference, text, check: verifyPost(reference, text, post, d) };
}

/** Every machined panel of the job through the post: { panels, ok, problems: [ 'panel: problem' ] }. */
export function checkJob(job, machine, process, post) {
  const files = gcodePerPanel(job, machine, process, post), ref = files.reference;
  const progs = post.layout === 'per-job' ? readProgram(files[0]?.text || '', post, ref) : null;
  const problems = [];
  ref.forEach((r, i) => {
    const v = verifyPost(r.text, progs ? '' : files[i].text, post, r, progs ? { program: progs[i] || { holes: [], cuts: [], tools: [], stops: 0 } } : {});
    if (!v.ok) problems.push(`${r.title}: ${v.problems[0]}`);
  });
  return { panels: ref.length, ok: ref.length - problems.length, problems, files };
}

export function postTabHTML(S, P) {
  const m = S.machine;
  if (m.type === 'SAW') return '<p class="hint">A saw profile: cut lists only, no machining programs.</p>';
  if (!P) return '<p class="hint">Pick a panel.</p>';
  const post = postFor(m), r = postPanel(P, m, S.process, post), v = r.check;
  const lines = r.text.split(/\r?\n/);
  const builtIn = BUILT_IN_POSTS.some((p) => p.id === post.id);
  return `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0">
      <label>Post-processor <select id="ws-post">${allPosts().map((p) => `<option value="${esc(p.id)}" ${p.id === post.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <span class="chip ${post.status === 'machine-tested' || post.status === 'reference' ? 'ok' : 'warn'}">${esc(post.status)}</span>
      <span class="hint">.${esc(post.ext || m.gcode?.ext || 'nc')} · ${post.layout === 'per-job' ? 'one job file, a sub-program per panel' : 'one program per panel'} · zero ${esc(post.coords.origin)}, Z0 ${post.coords.zZero === 'table' ? 'on the table' : 'on the panel top'}</span></div>
    ${post.note ? `<p class="hint">${esc(post.note)}</p>` : ''}
    <p id="ws-post-check" class="${v.ok ? 'ok' : 'bad'}">${v.ok ? `✓ Matches the reference program: ${v.holes} holes, ${v.cuts} cut points, tools ${v.tools.map((t) => `T${t}`).join(' ') || '— (manual changes)'}.` : `✗ Differs from the reference program: ${esc(v.problems.join(' · '))}`}</p>
    ${postSVG(P, v.program)}
    <p class="hint">The posted program read back and drawn on the panel (top view, zero lower-left): cuts in blue, holes in red.</p>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0">
      <button class="btn" data-ws="post-all">Check every panel</button>
      <button class="btn" data-ws="post-panel">Download this panel</button>
      <button class="btn" data-ws="post-test">Test piece through this post</button>
      <button class="btn" data-ws="post-edit">${builtIn ? 'Edit a copy' : 'Edit'}</button>
      ${builtIn ? '' : '<button class="btn" data-ws="post-delete">Delete this post</button>'}
      <span id="ws-post-all" class="hint"></span></div>
    ${S.postEdit ? `<div><textarea id="ws-post-json" rows="16" style="width:100%;font:12px ui-monospace,monospace">${esc(S.postEdit)}</textarea>
      <div style="margin-top:4px"><button class="btn primary" data-ws="post-save">Save post</button> <button class="btn" data-ws="post-cancel">Cancel</button> <span id="ws-post-msg" class="hint">Change the zero corner, Z zero, tool numbers and macros to match your machine. Set "status": "machine-tested" once the test piece came out right.</span></div></div>` : ''}
    <details><summary>Posted program (${lines.length} lines)</summary><pre style="max-height:320px;overflow:auto;font-size:11px">${esc(lines.slice(0, 600).join('\n'))}${lines.length > 600 ? '\n…' : ''}</pre></details>`;
}

/** The Post tab's buttons, merged into the workspace's actions. */
export function postActions(S, { app, render, panel, el }) {
  const dl = (name, text) => app.download(name, new Blob([text], { type: 'text/plain' }));
  return {
    'post-all': () => {
      const r = checkJob(S.job, S.machine, S.process, postFor(S.machine));
      el('ws-post-all').textContent = r.problems.length ? `${r.ok} of ${r.panels} panels match — ${r.problems.slice(0, 3).join(' · ')}` : `All ${r.panels} machined panels match the reference program.`;
    },
    'post-panel': () => { const P = panel(), post = postFor(S.machine), r = postPanel(P, S.machine, S.process, post); dl(`${safeName(P.code)}.${post.ext || S.machine.gcode?.ext || 'nc'}`, r.text); },
    'post-test': () => { const post = postFor(S.machine), r = postPanel(testPiece(), S.machine, S.process, post); dl(`TEST_PANEL_${post.id}.${post.ext || S.machine.gcode?.ext || 'nc'}`, r.text); app.toast(r.check.ok ? 'Test piece written through the post — run it on an offcut and measure (Tools ▸ CNC test piece has the expected result).' : `The post does not match the reference: ${r.check.problems[0]}`); },
    'post-edit': () => {
      const p = postFor(S.machine), builtIn = BUILT_IN_POSTS.some((x) => x.id === p.id);
      S.postEdit = JSON.stringify(builtIn ? { ...p, id: `${p.id}-${safeName(S.machine.id, 20)}`.toLowerCase(), name: `${p.name} — ${S.machine.maker} (own)`, status: 'custom' } : p, null, 1);
      render();
    },
    'post-cancel': () => { S.postEdit = null; render(); },
    'post-save': () => {
      let p;
      try { p = JSON.parse(el('ws-post-json').value); } catch (e) { el('ws-post-msg').textContent = `Not valid JSON: ${e.message}`; return; }
      const errs = savePost(p);
      if (errs.length) { el('ws-post-msg').textContent = errs.join(' '); return; }
      choosePost(S.machine.id, p.id);
      S.postEdit = null;
      app.toast(`Post "${p.name}" saved for ${S.machine.maker} — ${S.machine.family}.`);
      render();
    },
    'post-delete': () => { const p = postFor(S.machine); if (!confirm(`Delete the post "${p.name}"?`)) return; deletePost(p.id); render(); },
  };
}
export { choosePost, postById, checkPost };
