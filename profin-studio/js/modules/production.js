// PROFIN production module: CNC machining, exports, labels and production reports.
// Registers report tabs + Tools-menu commands. Must not import js/core/catalog.js statically
// (catalog.js imports the modules) — commands load it at run time.

import { register } from '../core/registry.js';
import { buildJob, MACHINES, machineById, CONNECTOR_RECIPES, panelGroups } from '../production/machining.js';
import '../production/head.js'; // edited machine heads (CNC workspace → Head) apply to every job
import { dxfPerPanel, dxfCombined, opsCSV, jobJSON, gcodePerPanel, ptxCutList, biesseCutListXML, holzherCSV, scmCSV, boardsCSV, barcodeMapCSV, safeName, VERIFY_NOTE, faceDxfs, queueCSV, jobPackage, testPackage, cutListCSV, bomCSV, summaryCSV, requirementsCSV, nestingCSV, nestingDXF, partDxfs } from '../production/exports.js';
import { setupSheetHTML, requirementsHTML, summaryCutListHTML, materialReportHTML, cncOpsReportHTML, nestingReportHTML } from '../production/printables.js';
import { nestingExport, loadNestSettings } from './nesting.js';
import { labelSheetHTML } from '../production/labels.js';
import { machiningTab, assemblyTab, packingTab, workOrderTab, purchaseTab, edgeTab, profilesTab } from '../production/reports.js';
import { auditJob, auditHTML } from '../production/audit.js';
import { loadProcess } from '../production/process.js';
import { zipStore } from '../production/barcode.js';
import { allPosts, postFor, postById, choosePost } from '../production/posts.js';

const KEY = 'profin-cnc';
const DEFAULTS = { machine: 'generic_router', connector: 'both', recipe: 'CAM15-B34', shelfPins: 'shelves', handleHoles: true, runnerHoles: true, hingePlates: true, gola: true, led: true, frontDecor: true, liftHoles: true, blockOnErrors: true };
export function cncSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } }
const optsOf = (s) => ({ connector: s.connector, recipe: s.recipe, shelfPins: s.shelfPins, handleHoles: s.handleHoles, runnerHoles: s.runnerHoles, hingePlates: s.hingePlates, gola: s.gola, led: s.led, frontDecor: s.frontDecor !== false, liftHoles: s.liftHoles !== false });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const projectOf = (model) => model.meta?.name || 'Kitchen project';
const jobFor = (model, buildDef, s = cncSettings(), machineId = s.machine) => buildJob(model, buildDef, { project: projectOf(model), machineId, opts: optsOf(s) });

async function appJob(app, machineId) {
  const { buildDef } = await import('../core/catalog.js');
  const s = cncSettings();
  const job = buildJob(app.model, buildDef, { project: app.projectName?.() || projectOf(app.model), machineId: machineId || s.machine, opts: optsOf(s) });
  if (!job.units.length) { app.toast('Add some units first — there is nothing to machine yet.'); return null; }
  return job;
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const blob = (text, type) => new Blob([text], { type });
function downloadMany(app, files, type) {
  files.forEach((f, i) => setTimeout(() => app.download(f.name, blob(f.text, type)), i * 300));
  app.toast(`${files.length} file${files.length > 1 ? 's' : ''} downloading — allow multiple downloads if the browser asks.`);
}
const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };

/**
 * Pre-flight before a CNC export: with "Block exports while the audit finds errors" on (default), any audit
 * error (invalid size, missing Part ID / barcode, an operation that does not validate, an incomplete
 * connector) stops the export. Saw cut lists only need valid part data. Returns true when the export may run.
 */
export function preflight(app, job, { cnc = true } = {}) {
  if (cncSettings().blockOnErrors === false) return true;
  const a = auditJob(job, { process: loadProcess(job.machine.id) });
  const errs = a.items.filter((i) => i.level === 'ERROR' && (cnc || i.cat === 'Part data'));
  if (!errs.length) return true;
  app.modal('Export blocked', `<p>The CNC audit found ${errs.length} error(s). Fix them before exporting — or switch the block off in CNC settings.</p><ul>${errs.slice(0, 12).map((i) => `<li>${esc(`${i.pos ? `P${i.pos} ` : ''}${i.unit} ${i.panel}`.trim())}: ${esc(i.cat)} — ${esc(i.msg)}</li>`).join('')}</ul>${errs.length > 12 ? `<p class="hint">… ${errs.length - 12} more in the CNC audit.</p>` : ''}`, { narrow: true, actions: '<button class="btn primary" id="pf-ws">Open the CNC workspace</button>' });
  bind('pf-ws', () => { app.closeModal(); app.cmd?.('cnc-workspace'); });
  return false;
}
/** The sheet layout of the current project as a nesting export (same layout as the Sheet layout tab). */
async function appNesting(app) {
  const R = await import('../ui/reports.js');
  return nestingExport(R.nest(R.collect(app.model).parts), loadNestSettings(), { project: app.projectName?.() || projectOf(app.model) });
}
const openPrint = (app, name, html) => {
  const w = window.open('', '_blank');
  if (w) { w.document.open(); w.document.write(html); w.document.close(); }
  else { app.download(name, blob(html, 'text/html')); app.toast('Pop-up blocked — the report was downloaded as HTML; open it and print.'); }
};

// ------------------------------------------------------------------ report tabs
const tab = (id, label, html) => register.reportTab({ id, label, html: (model, ctx) => html(jobFor(model, ctx.buildDef), ctx) });
let cncPage = 0;
tab('cnc', 'Machining', (job) => machiningTab(job, { page: cncPage }));
tab('cnc-audit', 'CNC audit', (job) => `<div class="prod-bar" style="display:flex;gap:6px;margin:6px 0 10px"><button class="btn primary" data-cmd-reg="cnc-workspace">CNC workspace…</button></div>${auditHTML(auditJob(job, { process: loadProcess(job.machine.id) }))}`);
register.command('cnc-tab-next', (app) => { cncPage++; app.openReports?.('cnc'); });
register.command('cnc-tab-prev', (app) => { cncPage = Math.max(0, cncPage - 1); app.openReports?.('cnc'); });
tab('assembly', 'Assembly', (job) => assemblyTab(job));
tab('packing', 'Packing', (job) => packingTab(job));
tab('workorder', 'Work order', (job, ctx) => workOrderTab(job, ctx));
tab('purchase', 'Purchasing', (job, ctx) => purchaseTab(job, ctx));
register.reportTab({ id: 'edgeband', label: 'Edge banding', html: (model, ctx) => edgeTab(ctx) });
tab('profiles', 'Profiles', (job) => profilesTab(job));

// ------------------------------------------------------------------ commands
register.command('cnc-dxf', async (app) => {
  const job = await appJob(app);
  if (!job || !preflight(app, job)) return;
  const files = dxfPerPanel(job);
  const phys = job.units.reduce((a, u) => a + u.panels.filter((p) => p.role !== 'Glass' && p.role !== 'Worktop').length, 0);
  app.modal('Export CNC (DXF)', `<p>${files.length} unique panels (${phys} physical panels in ${job.units.length} units). Each DXF holds the panel outline, top/bottom drilling on layers named by type, diameter, depth and face, and edge-face sheets below the panel.</p>
    <p class="hint">One file per panel downloads ${files.length} files — your browser may ask to allow multiple downloads. ${esc(VERIFY_NOTE)}</p>`, {
    narrow: true,
    actions: '<button class="btn primary" id="cx-each">Download per panel</button><button class="btn" id="cx-one">One combined DXF</button><button class="btn" id="cx-csv">Operations CSV</button>',
  });
  bind('cx-each', () => { app.closeModal(); downloadMany(app, files, 'application/dxf'); });
  bind('cx-one', () => { app.closeModal(); app.download(`${safeName(job.project)}_CNC_${stamp()}.dxf`, blob(dxfCombined(job), 'application/dxf')); });
  bind('cx-csv', () => { app.closeModal(); app.download(`${safeName(job.project)}_CNC_operations.csv`, blob(opsCSV(job), 'text/csv')); });
}, { menu: 'tools', label: 'Export CNC (DXF per panel)' });

register.command('cnc-json', async (app) => {
  const job = await appJob(app);
  if (!job || !preflight(app, job)) return;
  app.download(`${safeName(job.project)}_${stamp()}.profin-cnc.json`, blob(jobJSON(job), 'application/json'));
  app.toast('CNC job exported (JSON).');
}, { menu: 'tools', label: 'Export CNC job (JSON)' });

register.command('cnc-gcode', async (app) => {
  const s = cncSettings();
  // every machine that machines panels: ISO for routers, and the family post for point-to-point centres
  const gm = MACHINES.filter((m) => m.type !== 'SAW' && (m.formats.includes('GCODE') || postFor(m).id !== 'generic-iso'));
  const pick = gm.find((m) => m.id === s.machine) || gm[0];
  const postOpts = (m) => allPosts().map((p) => `<option value="${esc(p.id)}" ${p.id === postFor(m).id ? 'selected' : ''}>${esc(p.name)} — ${esc(p.status)}</option>`).join('');
  app.modal('Export G-code', `<p>ISO G-code through a post-processor: one program per panel (or one job file, if the post says so), tool changes, top-face drilling and grooves, then a second setup for the bottom face. Edge bores are listed but not output.</p>
    <label>Machine <select id="gc-m">${gm.map((m) => `<option value="${m.id}" ${m === pick ? 'selected' : ''}>${esc(m.maker)} — ${esc(m.family)}</option>`).join('')}</select></label>
    <label>Post-processor <select id="gc-p">${postOpts(pick)}</select></label>
    <p class="hint" id="gc-note">${esc(postFor(pick).note || '')}</p>
    <p class="hint">${esc(VERIFY_NOTE)} Feeds and speeds are starter values — set your own tool recipes. Check a post on the machine with the test piece (CNC workspace → Post) before production.</p>`, {
    narrow: true, actions: '<button class="btn primary" id="gc-each">Download</button><button class="btn" id="gc-one">One review file</button>',
  });
  const $m = document.getElementById('gc-m'), $p = document.getElementById('gc-p');
  if ($m) $m.onchange = () => { const m = machineById($m.value); $p.innerHTML = postOpts(m); document.getElementById('gc-note').textContent = postFor(m).note || ''; };
  if ($p) $p.onchange = () => { document.getElementById('gc-note').textContent = postById($p.value).note || ''; };
  const run = async (combined) => {
    const id = $m?.value || pick.id, post = postById($p?.value || postFor(pick).id);
    if (post.id !== postFor(machineById(id)).id) choosePost(id, post.id);
    app.closeModal();
    const job = await appJob(app, id);
    if (!job || !preflight(app, job)) return;
    const files = gcodePerPanel(job, machineById(id), loadProcess(id), post);
    if (!files.length) return app.toast('No top/bottom-face machining to output.');
    if (combined) app.download(`${safeName(job.project)}_gcode_review_${stamp()}.txt`, blob(files.map((f) => `(==== ${f.name} ====)\r\n${f.text}`).join('\r\n'), 'text/plain'));
    else downloadMany(app, files, 'text/plain');
  };
  bind('gc-each', () => run(false));
  bind('gc-one', () => run(true));
}, { menu: 'tools', label: 'Export G-code' });

const FORMATS = [
  ['PTX', 'Cut Rite PTX-style cut list', (j) => [`${safeName(j.project)}_CUTLIST.ptx`, ptxCutList(j), 'text/plain']],
  ['BIESSE_XML', 'Biesse-style OSI cut list (XML)', (j) => [`${safeName(j.project)}_BIESSE_CUTLIST.xml`, biesseCutListXML(j), 'application/xml']],
  ['HOLZHER_CSV', 'HOLZ-HER-style optimiser CSV', (j) => [`${safeName(j.project)}_HOLZHER_CUTLIST.csv`, holzherCSV(j), 'text/csv']],
  ['SCM_CSV', 'SCM-style optimiser CSV', (j) => [`${safeName(j.project)}_SCM_CUTLIST.csv`, scmCSV(j), 'text/csv']],
  ['CSV', 'CNC operations CSV (30 columns)', (j) => [`${safeName(j.project)}_CNC_operations.csv`, opsCSV(j), 'text/csv']],
  ['BOARDS', 'Materials & boards CSV', (j) => [`${safeName(j.project)}_MATERIALS_BOARDS.csv`, boardsCSV(j), 'text/csv']],
  ['BARCODES', 'Barcode map CSV (one line per panel)', (j) => [`${safeName(j.project)}_BARCODE_MAP.csv`, barcodeMapCSV(j), 'text/csv']],
  ['DXF_ALL', 'Combined DXF (all panels)', (j) => [`${safeName(j.project)}_CNC_${stamp()}.dxf`, dxfCombined(j), 'application/dxf']],
  ['FACE_DXF', 'Face DXFs + FACE_DXF_MAP (ZIP)', (j) => { const fd = faceDxfs(j); return [`${safeName(j.project)}_FACE_DXF.zip`, zipStore([...fd.files, { name: 'FACE_DXF_MAP.csv', text: fd.map }]), 'application/zip']; }],
  ['QUEUE', 'Machine process queue CSV', (j) => [`${safeName(j.project)}_PROCESS_QUEUE.csv`, queueCSV(j, loadProcess(j.machine.id)), 'text/csv']],
  ['PACKAGE', 'Complete CNC job package (ZIP + SHA-256 manifest)', (j) => { const pr = loadProcess(j.machine.id), p = jobPackage(j, { process: pr, extra: [{ name: 'SETUP_SHEET.html', text: setupSheetHTML(j, { process: pr }) }] }); return [p.name, p.bytes, 'application/zip']; }],
  ['SETUP', 'Machine setup sheet (HTML)', (j) => [`${safeName(j.project)}_SETUP_SHEET.html`, setupSheetHTML(j, { process: loadProcess(j.machine.id) }), 'text/html']],
];
// production lists (cut list, BOM, summary, requirements) and the sheet layout files — part data only, no machining
const LISTS = [
  ['CUTLIST', 'Cut list CSV (all lines incl. hardware, with CNC operations)', (j) => [`${safeName(j.project)}_CUT_LIST.csv`, cutListCSV(j), 'text/csv']],
  ['BOM', 'Bill of materials CSV (boards and profiles)', (j) => [`${safeName(j.project)}_BOM.csv`, bomCSV(j), 'text/csv']],
  ['SUMMARY', 'Summary cut list CSV (identical parts merged)', (j) => [`${safeName(j.project)}_SUMMARY_CUT_LIST.csv`, summaryCSV(j), 'text/csv']],
  ['REQUIREMENTS', 'Production requirements CSV (with the sheets to buy)', async (j, app) => [`${safeName(j.project)}_REQUIREMENTS.csv`, requirementsCSV(j, await appNesting(app)), 'text/csv']],
  ['NESTING_CSV', 'Sheet layout CSV (every placed piece)', async (j, app) => [`${safeName(j.project)}_NESTING.csv`, nestingCSV(await appNesting(app)), 'text/csv']],
  ['NESTING_DXF', 'Sheet layout DXF (SHEET / PART / INFO layers)', async (j, app) => [`${safeName(j.project)}_NESTING_${stamp()}.dxf`, nestingDXF(await appNesting(app)), 'application/dxf']],
  ['PARTS_DXF', 'Part outline DXFs, one per piece (ZIP)', (j) => [`${safeName(j.project)}_DXF_PARTS.zip`, zipStore(partDxfs(j, { variant: 'batch' })), 'application/zip']],
  ['PARTS_DXF_MM', 'Machine part DXFs with units, mm (ZIP)', (j) => [`${safeName(j.project)}_DXF_PARTS_MM.zip`, zipStore(partDxfs(j, { variant: 'machine', units: 'mm', explode: false })), 'application/zip']],
  ['PARTS_DXF_INCH', 'Machine part DXFs with units, inch (ZIP)', (j) => [`${safeName(j.project)}_DXF_PARTS_INCH.zip`, zipStore(partDxfs(j, { variant: 'machine', units: 'inch', explode: false })), 'application/zip']],
];
const SAW_KEYS = new Set(['PTX', 'BIESSE_XML', 'HOLZHER_CSV', 'SCM_CSV', 'BOARDS', 'BARCODES']);
register.command('cnc-machine', (app) => {
  const s = cncSettings(), m = machineById(s.machine);
  const btns = (list) => list.map(([k, label]) => `<button class="btn" data-fmt="${k}" style="text-align:left">${esc(label)}</button>`).join('');
  app.modal('Export machine format', `<p>Saw and optimiser lists in layouts modelled on common machine software, the production lists, the sheet layout and the CNC data files.</p>
    <h4>Saw / optimiser and CNC files</h4><div style="display:grid;gap:6px">${btns(FORMATS)}</div>
    <h4>Production lists and sheet layout</h4><div style="display:grid;gap:6px">${btns(LISTS)}</div>
    <p class="hint">Machine profile: <b>${esc(m.maker)} — ${esc(m.family)}</b>${m.type === 'SAW' ? ` (saw, ${esc(m.compat || '')} — ${esc(m.models || '')})` : ''} (change it in CNC settings). ${esc(VERIFY_NOTE)} Native programs (CIX, MPR, PGM, HOP, TPA…) are not generated.${s.blockOnErrors !== false ? ' CNC files are blocked while the CNC audit finds errors.' : ''}</p>`, { narrow: true });
  document.getElementById('modal-body').onclick = async (e) => {
    const b = e.target.closest('[data-fmt]');
    if (!b) return;
    const f = [...FORMATS, ...LISTS].find(([k]) => k === b.dataset.fmt);
    const job = await appJob(app);
    if (!job) return;
    const list = LISTS.some(([k]) => k === f[0]);
    if (!preflight(app, job, { cnc: !list && !SAW_KEYS.has(f[0]) })) return;
    try {
      const [name, text, type] = await f[2](job, app);
      app.download(name, blob(text, type));
      app.toast(`${f[1]} exported.`);
    } catch (err) { console.error(err); app.toast(err.message || String(err)); }
  };
}, { menu: 'tools', label: 'Export machine format…' });

// printable production reports (A4 HTML pages — print or save as PDF)
const REPORTS = [
  ['requirements', 'Production requirements', async (j, app) => requirementsHTML(j, await appNesting(app))],
  ['summary', 'Summary cut list', (j) => summaryCutListHTML(j)],
  ['material', 'Material report', (j) => materialReportHTML(j)],
  ['cncops', 'CNC operations', (j) => cncOpsReportHTML(j)],
  ['nesting', 'Sheet layout (nesting report)', async (j, app) => nestingReportHTML(await appNesting(app))],
  ['setup', 'Machine setup sheet', (j) => setupSheetHTML(j, { process: loadProcess(j.machine.id) })],
];
register.command('production-reports', (app) => {
  app.modal('Production reports', `<p>Printable A4 reports — each opens as its own page; print it or save it as PDF.</p><div style="display:grid;gap:6px">${REPORTS.map(([k, l]) => `<button class="btn" data-rep="${k}" style="text-align:left">${esc(l)}</button>`).join('')}</div>
    <p class="hint">The labels have their own command (Print labels). Every Reports tab can also be printed from the Reports window.</p>`, { narrow: true });
  document.getElementById('modal-body').onclick = async (e) => {
    const b = e.target.closest('[data-rep]');
    if (!b) return;
    const r = REPORTS.find(([k]) => k === b.dataset.rep), job = await appJob(app);
    if (!job) return;
    try { openPrint(app, `${safeName(job.project)}_${r[0]}.html`, await r[2](job, app)); } catch (err) { console.error(err); app.toast(err.message || String(err)); }
  };
}, { menu: 'tools', label: 'Production reports…' });

register.command('cnc-labels', async (app) => {
  const job = await appJob(app);
  if (!job) return;
  const html = labelSheetHTML(job, { title: job.project });
  const w = window.open('', '_blank');
  if (w) { w.document.open(); w.document.write(html); w.document.close(); }
  else { app.download(`${safeName(job.project)}_labels.html`, blob(html, 'text/html')); app.toast('Pop-up blocked — labels downloaded as HTML; open it and print.'); }
}, { menu: 'tools', label: 'Print labels' });

register.command('cnc-settings', (app) => {
  const s = cncSettings();
  const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const chk = (id, l, v) => `<label style="display:block"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}/> ${esc(l)}</label>`;
  app.modal('CNC settings', `<div style="display:grid;gap:8px">
    <label>Machine ${sel('cs-m', MACHINES.map((m) => [m.id, `${m.type === 'SAW' ? 'Saw · ' : ''}${m.maker} — ${m.family}`]), s.machine)}</label>
    <label>Carcass connectors ${sel('cs-c', [['both', 'Cam connector + dowel'], ['minifix', 'Cam connector only'], ['dowel', 'Dowels only'], ['off', 'None']], s.connector)}</label>
    <label>Cam connector recipe ${sel('cs-r', CONNECTOR_RECIPES.map((r) => [r.id, r.label]), s.recipe)}</label>
    <label>Shelf-pin rows ${sel('cs-s', [['shelves', 'Only where there are adjustable shelves'], ['full', 'Full height on every side'], ['off', 'None']], s.shelfPins)}</label>
    ${chk('cs-fd', 'Front decor toolpaths (front styles)', s.frontDecor !== false)}${chk('cs-lh', 'Lift-up fitting holes (generic pattern)', s.liftHoles !== false)}${chk('cs-hp', 'Hinge plate holes on the carcass', s.hingePlates)}${chk('cs-hh', 'Handle holes', s.handleHoles)}${chk('cs-rh', 'Drawer runner holes (generic pattern)', s.runnerHoles)}${chk('cs-g', 'Handleless-channel notches in the sides', s.gola)}${chk('cs-l', 'LED slot under wall units', s.led)}
    ${chk('cs-block', 'Block CNC exports while the CNC audit finds errors', s.blockOnErrors !== false)}
    <p class="hint">All drilling recipes are starting points — check them against the hardware supplier's templates.</p></div>`, {
    narrow: true, actions: '<button class="btn primary" id="cs-save">Save</button>',
  });
  bind('cs-save', () => {
    const v = (id) => document.getElementById(id);
    saveSettings({ machine: v('cs-m').value, connector: v('cs-c').value, recipe: v('cs-r').value, shelfPins: v('cs-s').value, hingePlates: v('cs-hp').checked, handleHoles: v('cs-hh').checked, runnerHoles: v('cs-rh').checked, gola: v('cs-g').checked, led: v('cs-l').checked, frontDecor: v('cs-fd').checked, liftHoles: v('cs-lh').checked, blockOnErrors: v('cs-block').checked });
    app.closeModal();
    app.toast('CNC settings saved.');
    if (app.openReports) app.openReports('cnc');
  });
}, { menu: 'tools', label: 'CNC settings…' });

register.command('cnc-workspace', async (app) => {
  const { openWorkspace } = await import('../production/workspace.js');
  openWorkspace(app, { settings: cncSettings, saveSettings, optsOf });
}, { menu: 'tools', label: 'CNC workspace…' });
register.command('cnc-test-piece', (app) => {
  const m = machineById(cncSettings().machine);
  app.download(`PROFIN_TEST_PIECE_${m.id}.zip`, blob(zipStore(testPackage(m, loadProcess(m.id)).map((f) => ({ name: `PROFIN_TEST_PIECE/${f.name}`, text: f.text }))), 'application/zip'));
  app.toast('Test piece 300 × 200 × 18 exported — machine it on an offcut and compare with the README.');
}, { menu: 'tools', label: 'Export CNC test piece' });

// unique-panel count helper for other modules
export const uniquePanels = (job) => panelGroups(job).length;

register.sq({
  Machining: 'Përpunimi CNC', Assembly: 'Montimi', Packing: 'Paketimi', 'Work order': 'Urdhri i punës', Purchasing: 'Blerjet', 'Edge banding': 'Kantimi', Profiles: 'Profilet',
  'Export CNC (DXF per panel)': 'Eksporto CNC (DXF për çdo panel)', 'Export CNC job (JSON)': 'Eksporto punën CNC (JSON)', 'Export G-code': 'Eksporto G-code',
  'Export machine format…': 'Eksporto formatin e makinës…', 'Print labels': 'Printo etiketat', 'CNC settings…': 'Cilësimet CNC…',
  'Export DXF': 'Eksporto DXF', 'Machine formats…': 'Formatet e makinës…', 'Export CNC (DXF)': 'Eksporto CNC (DXF)', 'Export machine format': 'Eksporto formatin e makinës',
  'CNC settings': 'Cilësimet CNC', 'Download per panel': 'Shkarko për çdo panel', 'One combined DXF': 'Një DXF i përbashkët', 'Operations CSV': 'CSV i operacioneve',
  'One review file': 'Një skedar për kontroll', Save: 'Ruaj', Units: 'Njësi', 'Machined panels': 'Panele me CNC', 'Holes & cuts': 'Vrima dhe prerje', 'Cam connectors': 'Lidhëse ekscentrike',
  'Hinge cups': 'Kupa menteshash', Operation: 'Operacioni', Face: 'Faqja', Tool: 'Vegla', Unit: 'Njësia', Depth: 'Thellësia', Packages: 'Pako', 'Gross weight (est.)': 'Pesha bruto (vlerësim)',
  Code: 'Kodi', Part: 'Pjesa', Material: 'Materiali', Qty: 'Sasia', Size: 'Përmasa', Boards: 'Pllakat', 'CNC by process': 'CNC sipas procesit', Process: 'Procesi', Item: 'Artikulli',
  Needed: 'Nevojitet', Order: 'Porosi', Rate: 'Çmimi', Amount: 'Shuma', 'Estimated hardware total': 'Totali i vlerësuar i aksesorëve', Band: 'Kanti', Metres: 'Metra', 'Order (+10 %)': 'Porosi (+10 %)',
  Hinges: 'Mentesha', 'Hinge plates': 'Bazat e menteshave', 'Drawer runners': 'Shinat e sirtarëve', 'Lift & mechanisms': 'Mekanizma ngritës', Handles: 'Doreza', 'Legs & clips': 'Këmbë dhe kapëse',
  'Handleless profiles': 'Profile pa dorezë', Lighting: 'Ndriçimi', 'Connectors & small parts': 'Lidhëse dhe pjesë të vogla', Other: 'Të tjera', 'Appliances (client-supplied)': 'Pajisje (nga klienti)',
  'No panels yet.': 'Ende pa panele.', 'No units yet.': 'Ende pa njësi.', 'No hardware yet.': 'Ende pa aksesorë.', 'No handleless profiles in this project.': 'Ky projekt nuk ka profile pa dorezë.',
  'No edge banding in this project.': 'Ky projekt nuk ka kantim.', 'No machining.': 'Pa përpunim.', Bar: 'Shufra', Length: 'Gjatësia', 'Off-cut': 'Mbetja', Waste: 'Humbja', Layout: 'Skema',
  Machine: 'Makina', 'Carcass connectors': 'Lidhëset e korpusit', 'Cam connector recipe': 'Receta e lidhëses', 'Shelf-pin rows': 'Rreshtat e vrimave të rafteve',
  'Hinge plate holes on the carcass': 'Vrimat e bazës së menteshës në korpus', 'Handle holes': 'Vrimat e dorezave', 'Drawer runner holes (generic pattern)': 'Vrimat e shinave (skemë e përgjithshme)',
  'Handleless-channel notches in the sides': 'Prerjet e profilit pa dorezë në anësore', 'LED slot under wall units': 'Kanal LED nën varëset', Controller: 'Kontrolluesi',
});

register.sq({
  'CNC workspace…': 'Hapësira CNC…', 'CNC workspace': 'Hapësira CNC', 'Export CNC test piece': 'Eksporto pjesën provë CNC', 'CNC audit': 'Kontrolli CNC',
  Editor: 'Redaktori', Simulator: 'Simulatori', Audit: 'Kontrolli', Process: 'Procesi', 'Learning lab': 'Laboratori i mësimit', 'Saw templates': 'Shabllonet e sharrës',
  'DXF reference': 'Referenca DXF', 'CAM catalogue': 'Katalogu CAM', 'Simple mode': 'Modaliteti i thjeshtë', 'Advanced mode': 'Modaliteti i avancuar',
  'Job package (ZIP)': 'Paketa e punës (ZIP)', 'Test piece': 'Pjesa provë', 'Scan label barcode': 'Skano barkodin e etiketës', 'Scan or type a barcode…': 'Skano ose shkruaj barkodin…',
  'Filter panels…': 'Filtro panelet…', 'Select / move': 'Zgjidh / lëviz', 'Place connector with the mouse': 'Vendos lidhësen me maus', Snap: 'Kapja',
  'Add operation': 'Shto operacion', Type: 'Lloji', Apply: 'Apliko', Delete: 'Fshi', 'Skip on the machine': 'Kapërce në makinë', 'No panel selected.': 'Asnjë panel i zgjedhur.',
  'Pick a panel on the left.': 'Zgjidh një panel majtas.', 'Pick a panel.': 'Zgjidh një panel.', Play: 'Luaj', Pause: 'Pauzë', Stop: 'Ndalo', Step: 'Hap', Speed: 'Shpejtësia',
  'Optimise tool order': 'Optimizo rendin e veglave', 'No machining on this panel.': 'Ky panel nuk ka përpunim.', 'holes at once': 'vrima njëkohësisht', Cycle: 'Cikli', Holes: 'Vrima',
  'tool changes': 'ndërrime veglash', 'Estimate machine time for the whole job': 'Vlerëso kohën e makinës për gjithë punën', 'Audit CSV': 'CSV i kontrollit',
  'Save profile': 'Ruaj profilin', Defaults: 'Parazgjedhjet', 'Process queue CSV': 'CSV i radhës së proceseve', 'Machine coordinates': 'Koordinatat e makinës',
  'Mirror X': 'Pasqyro X', 'Mirror Y': 'Pasqyro Y', 'Apply to G-code (DXF stays panel-local)': 'Apliko në G-code (DXF mbetet lokal i panelit)', 'Group by tool': 'Grupo sipas veglës',
  'Save materials': 'Ruaj materialet', 'Machine material names': 'Emrat e materialeve në makinë', 'Design materials': 'Materialet e dizajnit', 'Real production materials': 'Materialet reale të prodhimit',
  'Add sample files': 'Shto skedarë shembull', 'Import reference folder': 'Importo dosjen e referencës', 'Mark CAM verified': 'Shëno CAM i verifikuar', 'Mark machine tested': 'Shëno testuar në makinë',
  'Back to draft': 'Kthe në draft', 'Clear lab': 'Pastro laboratorin', 'G-code of this panel in the learned dialect': 'G-code i këtij paneli në dialektin e mësuar',
  'Add template files': 'Shto skedarë shabllon', 'Generate saw package (ZIP)': 'Gjenero paketën për sharrën (ZIP)', 'Open DXF': 'Hap DXF',
  'Add the missing holes to this panel': 'Shto vrimat që mungojnë në këtë panel', 'Tool strategies': 'Strategjitë e veglave', 'Starting cutting data (rpm / feed mm/min)': 'Të dhënat fillestare të prerjes (rpm / ushqim mm/min)',
  'Reset this panel\'s manual edits': 'Rikthe ndryshimet manuale të këtij paneli', 'Front decor toolpaths (front styles)': 'Rrugët e veglës për dekorin e fronteve',
  'Lift-up fitting holes (generic pattern)': 'Vrimat e mekanizmit ngritës (skemë e përgjithshme)', '◀ Previous units': '◀ Njësitë e mëparshme', 'Next units ▶': 'Njësitë e ardhshme ▶',
  'Face DXFs + FACE_DXF_MAP (ZIP)': 'DXF për çdo faqe + FACE_DXF_MAP (ZIP)', 'Machine process queue CSV': 'CSV i radhës së proceseve të makinës',
  'Complete CNC job package (ZIP + SHA-256 manifest)': 'Paketa e plotë e punës CNC (ZIP + manifest SHA-256)', 'Manual edits': 'Ndryshime manuale', Page: 'Faqja', Operations: 'Operacionet', Panels: 'Panelet',
  Errors: 'Gabime', Warnings: 'Paralajmërime', 'Cam connectors 3/3': 'Lidhëse ekscentrike 3/3', 'Incomplete connectors': 'Lidhëse të paplota', Check: 'Kontrolli', Finding: 'Gjetja',
  'Process group': 'Grupi i procesit', Order: 'Rendi', 'Feeds from': 'Ushqimi nga', Feed: 'Ushqimi', Plunge: 'Zhytja', Role: 'Roli', Thickness: 'Trashësia', Pieces: 'Copë',
  'Machine material': 'Materiali i makinës', 'Any decor': 'Çdo dekor', Sample: 'Shembulli', Format: 'Formati', Lines: 'Rreshta', Markers: 'Shenjat', File: 'Skedari', Learned: 'I mësuar', Original: 'Origjinali',
  Layer: 'Shtresa', Entities: 'Entitete', Recognised: 'I njohur', Source: 'Burimi', 'CAM program': 'Programi CAM', Vendor: 'Prodhuesi', Category: 'Kategoria', Imports: 'Importon', 'Native output': 'Dalja native', Status: 'Statusi',
});

register.sq({
  'Export blocked': 'Eksporti u bllokua', 'Open the CNC workspace': 'Hap hapësirën CNC', 'Block CNC exports while the CNC audit finds errors': 'Blloko eksportet CNC kur kontrolli gjen gabime',
  'Saw / optimiser and CNC files': 'Skedarë për sharrën / optimizuesin dhe CNC', 'Production lists and sheet layout': 'Listat e prodhimit dhe prerja e pllakave',
  'Cut list CSV (all lines incl. hardware, with CNC operations)': 'CSV i listës së prerjes (të gjitha rreshtat me aksesorët dhe operacionet CNC)', 'Bill of materials CSV (boards and profiles)': 'CSV i materialeve (pllaka dhe profile)',
  'Summary cut list CSV (identical parts merged)': 'CSV përmbledhës i prerjes (pjesët e njëjta bashkë)', 'Production requirements CSV (with the sheets to buy)': 'CSV i nevojave të prodhimit (me pllakat për blerje)',
  'Sheet layout CSV (every placed piece)': 'CSV i prerjes së pllakave (çdo pjesë e vendosur)', 'Sheet layout DXF (SHEET / PART / INFO layers)': 'DXF i prerjes së pllakave (shtresat SHEET / PART / INFO)',
  'Part outline DXFs, one per piece (ZIP)': 'DXF i konturit për çdo pjesë (ZIP)', 'Machine part DXFs with units, mm (ZIP)': 'DXF i pjesëve për makinën, mm (ZIP)', 'Machine part DXFs with units, inch (ZIP)': 'DXF i pjesëve për makinën, inç (ZIP)',
  'Machine setup sheet (HTML)': 'Fleta e përgatitjes së makinës (HTML)', 'Production reports…': 'Raportet e prodhimit…', 'Production reports': 'Raportet e prodhimit', 'Production requirements': 'Nevojat e prodhimit',
  'Summary cut list': 'Lista përmbledhëse e prerjes', 'Material report': 'Raporti i materialeve', 'CNC operations': 'Operacionet CNC', 'Sheet layout (nesting report)': 'Prerja e pllakave (raport)', 'Machine setup sheet': 'Fleta e përgatitjes së makinës',
  'Cabinet 3D': 'Korpusi 3D', 'Auto plan': 'Plani automatik', Recipes: 'Recetat', 'Setup sheet': 'Fleta e përgatitjes', Fit: 'Përshtat', Explode: 'Shpërthe',
  Preview: 'Parapamje', 'Apply to this unit': 'Apliko në këtë njësi', 'Back to the project settings': 'Kthehu te cilësimet e projektit', 'Apply to this panel': 'Apliko në këtë panel', 'Delete this recipe': 'Fshi këtë recetë',
  'Save as a recipe': 'Ruaj si recetë', 'Save recipe': 'Ruaj recetën', 'Recipe name': 'Emri i recetës', Recipe: 'Receta', 'Anchor X': 'Pika X', 'Front decor face': 'Faqja e dekorit të frontit',
  'Fixed drill bank': 'Banka fikse e shpimit', 'Tool changer': 'Ndërruesi i veglave', 'Routing rules': 'Rregullat e drejtimit', '+ Vertical X': '+ Vertikal X', '+ Vertical Y': '+ Vertikal Y', '+ Horizontal X': '+ Horizontal X', '+ Horizontal Y': '+ Horizontal Y',
  'Use preset': 'Përdor paravendosjen', 'Clear the bank': 'Pastro bankën', '+ Slot': '+ Slot', 'Clear the tool changer': 'Pastro ndërruesin', 'Save for this machine': 'Ruaj për këtë makinë', 'Back to the starter set-up': 'Kthehu te përgatitja fillestare',
  'Drill with the fixed bank when a spindle has the right Ø': 'Shpo me bankën fikse kur një spindël ka Ø e duhur', 'Hinge cups from': 'Kupat e menteshave nga', 'the tool changer': 'ndërruesi i veglave', 'the drill bank': 'banka e shpimit', 'Bank pitch': 'Hapi i bankës',
  'Reference edge': 'Buza referuese', 'Groove centre from it': 'Qendra e kanalit nga ajo', 'End clearance': 'Largësia nga skajet', 'Hinge cups': 'Kupat e menteshave', 'Back-panel grooves': 'Kanalet e shpinës', 'Handleless notches': 'Prerjet pa dorezë',
  'Runner holes': 'Vrimat e shinave', 'Lift fitting holes': 'Vrimat e mekanizmit ngritës', 'LED slot': 'Kanali LED', 'Front decor': 'Dekori i frontit', 'Hinge plates': 'Bazat e menteshave',
});
