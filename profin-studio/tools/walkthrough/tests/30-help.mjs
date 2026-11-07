// Roadmap item 29: documentation and learning — help in the command palette, tool videos, dealer certification.
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 29 · documentation and learning';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const P = t.page;
  // ---- the palette finds help: a recipe and a manual section
  await P.keyboard.press('Control+k');
  await P.waitForSelector('#cmdk.open input');
  await P.fill('#cmdk input', 'how do I measure a room on site');
  await P.waitForTimeout(200);
  const rows = await P.evaluate(() => [...document.querySelectorAll('#cmdk .pal-row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  const heads = await P.evaluate(() => [...document.querySelectorAll('#cmdk .pal-head')].map((h) => h.textContent));
  t.check(heads.includes('How do I …') && rows.some((r) => /Measure a room on site with a tablet/.test(r)), `the palette answers "how do I…" with a recipe (${rows.find((r) => /on site/.test(r))?.slice(0, 60)})`);
  await P.fill('#cmdk input', 'post-processor test piece');
  await P.waitForTimeout(200);
  const help = await P.evaluate(() => [...document.querySelectorAll('#cmdk .pal-row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  t.check(help.some((r) => /Production bridge/.test(r)), `and finds the manual's section (${help.find((r) => /Production bridge/.test(r))?.slice(0, 70)}…)`);
  await P.click('#cmdk .pal-row:has-text("Production bridge")');
  await P.waitForSelector('#modal:not(.hidden) .hp-text');
  t.check(/post-processor/i.test(await P.textContent('.hp-text')), 'picking it opens the section in the help reader');
  await t.app(() => app.closeModal());
  // a recipe runs its command
  await t.app(() => app.cmd('help'));
  await P.click('[data-hp-recipe="doors"]');
  const before = await t.app(() => [...app.model.instances.values()].some((i) => i.open));
  await P.click('[data-hp-run="toggle-open"]');
  t.check(!before && (await t.app(() => [...app.model.instances.values()].some((i) => i.open))), 'a recipe\'s "Do it now" runs the command');

  // ---- tool videos: listed, F1 over a tool plays it, the file is a WebM that plays
  const vids = await t.app(async () => (await import('./js/data/videos.js')).VIDEOS);
  const keys = Object.keys(vids);
  t.check(keys.length >= 6 && keys.every((k) => fs.existsSync(path.resolve(here, '../../..', vids[k].file))), `${keys.length} tool videos recorded from the app (${keys.join(', ')})`);
  t.check(await P.evaluate(() => /F1: video/.test(document.querySelector('[data-tool="move"]').title)), 'a tool with a video says so in its tooltip');
  await P.hover('[data-tool="move"]');
  await P.keyboard.press('F1');
  await P.waitForSelector('#modal:not(.hidden) video.hp-video');
  const play = await P.evaluate(async () => { const v = document.querySelector('video.hp-video'); await new Promise((r) => { if (v.readyState >= 2) r(); else v.onloadeddata = r; }); return { w: v.videoWidth, h: v.videoHeight, src: v.getAttribute('src') }; });
  t.check(play.w === 1280 && play.h === 720 && /move\.webm$/.test(play.src), `F1 over Move plays its video (${play.w}×${play.h})`);
  await t.app(() => app.closeModal());

  // ---- certification
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const bank = JSON.parse(fs.readFileSync(path.resolve(here, '../../../../cloud/quiz.json'), 'utf8'));
  try {
    await t.app(async (base) => { app.cloud.base = base; const r = await app.cloud.requestLink('dealer@example.com'); await app.cloud.verify(r.devToken); app.closeModal(); app.cmd('certification'); }, base);
    await P.waitForSelector('.ac-q');
    // answer by keyboard: the right choice for 13 questions, a wrong one for 2
    for (let i = 0; i < 15; i++) {
      const q = await P.textContent('.ac-q legend');
      const b = bank.questions.find((x) => x.q === q.trim());
      const pick = i < 2 ? (b.a + 1) % b.choices.length : b.a;
      await P.check(`.ac-q input[value="${pick}"]`);
      await P.click('[data-ac="next"]');
    }
    await P.fill('[data-ac="name"]', 'Dea Krasniqi');
    await P.click('[data-ac="submit"]');
    await P.waitForSelector('.ac-r');
    const res = await P.evaluate(() => ({ head: document.querySelector('#modal-body p').textContent, wrong: document.querySelectorAll('.ac-r.bad').length, code: document.querySelector('#modal-body b.mono')?.textContent }));
    t.check(/13 of 15/.test(res.head) && /passed/.test(res.head) && res.wrong === 2, `graded on the server: ${res.head.trim()} (the two wrong ones explained)`);
    // the certificate prints and anyone can check its code
    const html = await t.app(async (code) => { const A = await import('./js/modules/academy.js'); return A.certificateHTML({ code, name: 'Dea Krasniqi', company: '', score: 13, total: 15, at: Date.now(), title: 'PROFIN Studio dealer certification' }, app.cloud.base); }, res.code);
    t.check(html.includes('Dea Krasniqi') && html.includes(res.code), `the certificate carries the name and code ${res.code}`);
    const c = await P.context().browser().newPage();
    await c.goto(new URL(`certificate.html#code=${res.code}&api=${encodeURIComponent(base)}`, P.url()).href);
    await c.waitForSelector('h1');
    const ok = await c.textContent('main');
    await c.goto(new URL(`certificate.html#code=ABCDEF123456&api=${encodeURIComponent(base)}`, P.url()).href);
    await c.reload();
    await c.waitForSelector('h1');
    const bad = await c.textContent('main');
    await c.close();
    t.check(/Valid certificate/.test(ok) && /Dea Krasniqi/.test(ok) && /Not a valid certificate/.test(bad), 'certificate.html confirms a real code and rejects a made-up one');
    await t.app(() => app.closeModal());
  } finally { await server.closeAll(); }
}
