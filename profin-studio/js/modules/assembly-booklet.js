// Assembly instructions (roadmap item 17): Tools ▸ Production ▸ Assembly booklet (A4, one section per unit, the
// steps exploded with hardware callouts) and Assembly overview (one landscape page for the workshop wall).
// Must not import js/core/catalog.js statically (catalog.js imports the modules).

import { register } from '../core/registry.js';
import { cncSettings } from './production.js';
import { withOffsets } from './shopfloor.js';

async function jobOf(app) {
  const [{ buildDef }, { buildJob }] = await Promise.all([import('../core/catalog.js'), import('../production/machining.js')]);
  const s = cncSettings();
  return buildJob(app.model, buildDef, { project: app.projectName(), machineId: s.machine, opts: { connector: s.connector, recipe: s.recipe, shelfPins: s.shelfPins, handleHoles: s.handleHoles, runnerHoles: s.runnerHoles, hingePlates: s.hingePlates, gola: s.gola, led: s.led, frontDecor: s.frontDecor !== false, liftHoles: s.liftHoles !== false } });
}
const safe = (s) => String(s || 'project').normalize('NFD').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40);
function open(app, name, html) {
  const w = window.open('', '_blank');
  if (w) { w.document.open(); w.document.write(html); w.document.close(); }
  else { app.download(name, new Blob([html], { type: 'text/html' })); app.toast('Pop-up blocked — downloaded as HTML; open it and print.'); }
}
/** The booklet or the overview as an HTML page (also used by the walkthrough). */
export async function assemblyHTML(app, kind = 'booklet') {
  const job = await jobOf(app);
  const B = await import('../production/booklet.js');
  return (kind === 'summary' ? B.summaryHTML : B.bookletHTML)(job, { offsets: (boxes) => withOffsets(boxes) });
}
const cmd = (kind) => async (app) => {
  if (![...app.model.instances.values()].length) return app.toast('Add some units first.');
  try { open(app, `${safe(app.projectName())}_assembly_${kind}.html`, await assemblyHTML(app, kind)); } catch (e) { console.error(e); app.toast(e.message || String(e)); }
};
register.command('assembly-booklet', cmd('booklet'), { menu: 'tools', label: 'Assembly booklet (A4)', group: 'Production', desc: 'Per unit: parts in assembly order, one exploded step per group, hardware with codes' });
register.command('assembly-summary', cmd('summary'), { menu: 'tools', label: 'Assembly overview (wall page)', group: 'Production', desc: 'One page with every unit, its parts and steps, and the hardware totals' });
register.sq({
  'Assembly booklet (A4)': 'Libreza e montimit (A4)', 'Assembly overview (wall page)': 'Pasqyra e montimit (faqe muri)',
  'Assembly instructions': 'Udhëzimet e montimit', 'Assembly overview': 'Pasqyra e montimit', 'Hardware and fitting': 'Furnitura dhe montimi',
  'Hardware for the whole project': 'Furnitura për gjithë projektin', 'Bottom': 'Fundi', 'Sides': 'Anësoret', 'Top and rails': 'Kapaku dhe traversat',
  'Back': 'Shpina', 'Shelves': 'Raftet', 'Drawer boxes': 'Kutitë e sirtarëve', 'Fronts': 'Frontet', 'Plinth and trims': 'Bazamenti dhe listelat',
});
