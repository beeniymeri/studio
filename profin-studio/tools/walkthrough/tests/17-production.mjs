// Roadmap item 16: production bridge, closed loop — post-processors as data, the shop-floor station, progress back.
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 16 · production bridge (posts, stations, progress)';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });

  // ---- 1. post-processors: every built-in post renders the whole job and reads back to the same machining
  const posts = await t.app(async () => {
    const PO = await import('./js/production/posts.js'), PV = await import('./js/production/postview.js'), M = await import('./js/production/machining.js');
    const { buildDef } = await import('./js/core/catalog.js'), { buildJob } = M;
    const out = [];
    for (const mid of ['generic_router', 'biesse_rover', 'homag_weeke', 'scm_morbidelli', 'holzher']) {
      const machine = M.machineById(mid), job = buildJob(app.model, buildDef, { project: 'Walkthrough', machineId: mid, opts: {} });
      for (const post of PO.BUILT_IN_POSTS) {
        const r = PV.checkJob(job, machine, null, post);
        out.push({ mid, post: post.id, ok: r.ok, n: r.panels, files: r.files.length, problems: r.problems.slice(0, 2), valid: PO.checkPost(post).length === 0 });
      }
    }
    const machine = M.machineById('generic_router'), job = buildJob(app.model, buildDef, { project: 'Walkthrough', machineId: 'generic_router', opts: {} });
    const E = await import('./js/production/exports.js');
    const plain = E.gcodePerPanel(job, machine, null, PO.GENERIC_POST), ref = plain.reference;
    return { out, identity: plain.every((f, i) => f.text === ref[i].text), defaults: ['biesse_rover', 'homag_weeke', 'scm_morbidelli', 'holzher', 'grbl'].map((m) => PO.postFor(M.machineById(m)).id) };
  });
  const bad = posts.out.filter((r) => !r.ok || !r.valid);
  t.check(posts.out.every((r) => r.n > 10), `the kitchen has machined panels for every machine (${posts.out[0].n} panels)`);
  t.check(bad.length === 0, bad.length ? `posts that differ from the reference: ${bad.map((r) => `${r.mid}/${r.post}: ${r.problems.join('; ')}`).join(' | ')}` : `all 5 posts × 5 machines read back to the same holes, cut points, tool numbers and stops (${posts.out.length} jobs)`);
  t.check(posts.identity, 'the generic ISO post gives the reference program byte for byte');
  t.check(posts.defaults.join() === 'biesse-iso,homag-iso,scm-iso,holzher-iso,generic-iso', `each machine starts with its family's post (${posts.defaults.join(', ')})`);
  t.check(posts.out.find((r) => r.post === 'scm-iso').files === 1, 'the SCM post writes one job file with a sub-program per panel');

  // the CNC workspace's Post tab: the check, the drawing, switching the post
  const tab = await t.app(async () => {
    app.cmd('cnc-workspace');
    for (let k = 0; k < 50 && !document.querySelector('[data-ws-tab="post"]'); k++) await new Promise((r) => setTimeout(r, 100));
    document.querySelector('[data-ws-tab="post"]').click();
    await new Promise((r) => setTimeout(r, 300));
    const first = { check: document.querySelector('#ws-post-check')?.textContent || '', svg: !!document.querySelector('svg.post-svg circle, svg.post-svg path'), post: document.querySelector('#ws-post')?.value };
    const sel = document.querySelector('#ws-post');
    sel.value = 'holzher-iso'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    const second = { check: document.querySelector('#ws-post-check')?.textContent || '', pre: document.querySelector('details pre')?.textContent || '' };
    document.querySelector('[data-ws="post-all"]').click();
    const all = document.querySelector('#ws-post-all')?.textContent || '';
    // back to the machine's family default, and the workspace closed
    const PO = await import('./js/production/posts.js'); PO.choosePost('generic_router', 'generic-iso');
    app.closeModal();
    return { first, second, all };
  });
  t.check(/^✓ Matches the reference program/.test(tab.first.check) && tab.first.svg, `the Post tab checks the panel and draws the posted program (${tab.first.check.slice(0, 70)}…)`);
  t.check(/^✓/.test(tab.second.check) && /^N\d+ /m.test(tab.second.pre) && /DX=/.test(tab.second.pre), 'switching to the HOLZ-HER post re-renders with its line numbers and header');
  t.check(/^All \d+ machined panels match/.test(tab.all), `"Check every panel": ${tab.all}`);

  // ---- 2. the shop floor
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`, browser = t.page.context().browser();
  try {
    const sent = await t.app(async (base) => {
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ana@example.com');
      await app.cloud.verify(r.devToken);
      app.closeModal();
      const SF = await import('./js/modules/shopfloor.js');
      const o = await SF.buildOrder(app);
      const res = await SF.sendToProduction(app);
      const company = app.cloudSync.project.company;
      const cut = (await app.cloud.api('POST', '/api/stations', { company, station: 'cut', name: 'Saw 1' })).token;
      const asm = (await app.cloud.api('POST', '/api/stations', { company, station: 'assembly' })).token;
      const url = (tok, st) => `${new URL('station.html', location.href).href}?station=${st}#t=${encodeURIComponent(tok)}&api=${encodeURIComponent(base)}`;
      const side = o.data.parts.find((p) => /side/i.test(p.role) && p.route.includes('assembly'));
      const routes = [...new Set(o.data.parts.map((p) => p.route.join('>')))];
      return { ...res, cut: url(cut, 'cut'), asm: url(asm, 'assembly'), cutTok: cut, asmTok: asm, first: o.data.parts[0], side, routes, units: o.data.units.length, steps: o.data.units[0].steps.map((s) => s.label), boxes: o.data.units[0].boxes.length, project: app.cloudSync.project.id, company };
    }, base);
    t.check(sent.parts > 20 && sent.units > 3, `the order has ${sent.parts} parts in ${sent.units} units`);
    t.check(sent.routes.some((r) => r === 'cut>edge>drill>assembly'), `parts carry their routes (${sent.routes.join(' · ')})`);
    t.check(sent.steps[0] === 'Bottom' && sent.steps.includes('Sides') && sent.boxes > 3, `units carry assembly steps (${sent.steps.join(' → ')}) and boxes for the drawing`);

    // the saw's tablet, opened through the app's ?station= route
    const s = await browser.newPage({ viewport: { width: 1180, height: 820 } });
    const viaIndex = sent.cut.replace('station.html?station=cut', 'index.html?station=cut');
    await s.goto(viaIndex);
    await s.waitForFunction(() => window.station?.state?.home, null, { timeout: 20000 });
    t.check(/station\.html/.test(s.url()), 'index.html?station=… opens the station page');
    const home = await s.evaluate(() => ({ title: document.querySelector('#title').textContent, jobs: document.querySelectorAll('#jobs .job').length, job: document.querySelector('#jobs .job')?.textContent }));
    t.check(/Cutting · Saw 1/.test(home.title) && home.jobs === 1, `the station lists the open job (${home.title}: ${home.job.replace(/\s+/g, ' ').trim()})`);
    // scan with the keyboard (a barcode scanner types and presses Enter)
    await s.fill('#scan', sent.first.barcode.toLowerCase());
    await s.press('#scan', 'Enter');
    await s.waitForSelector('button.go', { timeout: 10000 });
    const card = await s.evaluate(() => ({ name: document.querySelector('.big')?.textContent, chips: [...document.querySelectorAll('.chip')].map((c) => c.textContent), here: document.querySelector('.chip.here')?.textContent }));
    t.check(card.name === sent.first.name && card.here === 'Cutting', `scanning ${sent.first.barcode} shows the part (${card.name}; route ${card.chips.join(' → ')})`);
    await s.click('button.go');
    await s.waitForFunction(() => /cut\./.test(document.querySelector('#scan-msg')?.textContent || ''), null, { timeout: 10000 });
    const after = await s.evaluate(() => ({ chip: document.querySelector('.chip.done')?.textContent, job: document.querySelector('#jobs .job')?.textContent }));
    t.check(/✓ Cutting/.test(after.chip) && /1 of \d+ parts cut here/.test(after.job), `marked done: ${after.job.replace(/\s+/g, ' ').trim().slice(0, 60)}`);
    // a wrong barcode
    await s.fill('#scan', 'PF-NOPE'); await s.press('#scan', 'Enter');
    await s.waitForSelector('#scan-msg .banner.bad');
    t.check(/No open order has the part PF-NOPE/.test(await s.textContent('#scan-msg')), 'an unknown barcode says so');
    if (process.env.SHOTS) await s.screenshot({ path: `${process.env.SHOTS}/station-cut.png` });
    await s.close();

    // ---- 3. progress back in the studio
    const pill = await t.app(async () => { const SF = await import('./js/modules/shopfloor.js'); await SF.refresh(app); const p = document.querySelector('#status-production'); return { text: p?.textContent, hidden: p?.hidden }; });
    t.check(!pill.hidden && new RegExp(`^1 of ${sent.parts} parts cut$`).test(pill.text), `the status bar shows "${pill.text}"`);

    // the rest is cut, edged and machined from the API (as the other stations would); then the assembly bench
    await t.app(async ({ cutTok }) => {
      const v = await app.cloud.api('GET', `/api/orders/${app.model.room.project.production.order}`);
      const done = (tok, b) => fetch(`${app.cloud.base}/api/station/${tok}/done`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order: v.id, barcode: b }) });
      for (const p of v.data.parts) await done(cutTok, p.barcode);
    }, sent);
    const a = await browser.newPage({ viewport: { width: 1180, height: 820 } });
    await a.goto(sent.asm);
    await a.waitForFunction(() => window.station?.state?.home, null, { timeout: 20000 });
    await a.fill('#scan', sent.side.barcode); await a.press('#scan', 'Enter');
    await a.waitForSelector('.exploded svg', { timeout: 10000 });
    const asm = await a.evaluate(() => ({ step: [...document.querySelectorAll('.card p b')].map((b) => b.textContent).find((x) => /^Step/.test(x)), hot: document.querySelectorAll('.exploded polygon[fill="#ffe08a"]').length, pale: document.querySelectorAll('.exploded polygon[opacity="0.35"]').length, hw: document.querySelectorAll('.card table tr').length, warn: document.querySelector('.banner.warn')?.textContent || '' }));
    t.check(/^Step 2 of \d+: Sides$/.test(asm.step || ''), `the assembly bench sees the step (${asm.step})`);
    t.check(asm.hot >= 1 && asm.pale >= 1, `the exploded drawing shows the part and the parts already in place (${asm.hot} highlighted, ${asm.pale} pale faces)`);
    t.check(asm.hw > 0, `with the unit's hardware (${asm.hw} lines)`);
    t.check(/Not yet edged or machined/.test(asm.warn), `and a warning that the side is not edged and machined yet ("${asm.warn.trim()}")`);
    if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/station-assembly.png` });
    await a.close();

    // the timeline has the milestone; the portal shows the stage
    const back = await t.app(async ({ project, company }) => {
      const tl = await app.cloud.api('GET', `/api/projects/${project}/timeline`);
      const { token } = await app.cloud.api('POST', '/api/portals', { company, project, meta: { client: 'Mira', quote: { total: 1000, lines: [] } } });
      const pub = await fetch(`${app.cloud.base}/api/portals/${token}`).then((r) => r.json());
      return { tl: tl.map((e) => e.text), production: pub.production };
    }, sent);
    t.check(back.tl.some((x) => /^Sent to production: \d+ parts$/.test(x)) && back.tl.some((x) => /^Cutting finished: all \d+ parts cut$/.test(x)), 'the project timeline has "Sent to production" and "Cutting finished"');
    t.check(back.production?.label === 'Edge banding' && /^0 of \d+ parts edged$/.test(back.production.text), `the client portal shows the stage (${back.production?.label}: ${back.production?.text})`);
  } finally { await server.closeAll(); }
}
