// Headless walkthrough: serves the studio, opens it in the installed Edge or Chrome (playwright-core, no browser
// download), builds the wizard kitchen and runs every test in tests/ against the real app.
//
//   cd profin-studio/tools/walkthrough && npm install && npm test            all tests
//   node run.mjs precision                                                     tests whose file name contains "precision"
//   HEADED=1 node run.mjs                                                      watch it run
//
// A test file exports `name` and `default async function (t)`, where t = { page, app(fn, arg), check(cond, msg), kitchen() }.
// Three.js still loads from the jsDelivr CDN, so the first run needs internet.

import { chromium } from 'playwright-core';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const studio = path.resolve(here, '../..');
const port = 5300 + Math.floor(Math.random() * 400);
const filter = process.argv[2] || '';

const BROWSERS = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = BROWSERS.find((p) => fs.existsSync(p));
if (!executablePath) { console.error('No Edge or Chrome found; set BROWSER_PATH.'); process.exit(2); }

const server = spawn(process.execPath, [path.join(studio, 'serve.mjs'), String(port)], { stdio: 'ignore' });
const stop = () => { try { server.kill(); } catch { /* already gone */ } };
process.on('exit', stop);

async function main() {
  await new Promise((r) => setTimeout(r, 500));
  const browser = await chromium.launch({ executablePath, headless: !process.env.HEADED, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const files = fs.readdirSync(path.join(here, 'tests')).filter((f) => f.endsWith('.mjs') && f.includes(filter)).sort();
  let failed = 0, passed = 0;
  for (const f of files) {
    const mod = await import(new URL(`./tests/${f}`, import.meta.url));
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|polyhaven/i.test(m.text())) errors.push(m.text()); });
    await page.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('profin-tour-done', '1'); } catch { /* storage off */ } });
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.app?.viewer, null, { timeout: 60000 });
    const checks = [];
    const t = {
      page,
      app: (fn, arg) => page.evaluate(fn, arg),
      check(cond, msg) { checks.push([!!cond, msg]); console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${msg}`); },
      /** The wizard's straight kitchen; returns its instances as { id, name, kind, pos, rot }. */
      async kitchen(opts = { layout: 'I', width: 3600, depth: 3000, height: 2600 }) {
        return page.evaluate(async (o) => {
          await new Promise((r) => setTimeout(r, 400)); // the start screen opens 100 ms after start-up; let it, then close it
          app.closeModal();
          app.generate(o);
          document.querySelectorAll('.tour-card, .tour').forEach((e) => e.remove());
          await new Promise((r) => setTimeout(r, 600));
          return [...app.model.instances.values()].map((i) => { const d = app.model.definitions.get(i.defId); return { id: i.id, name: d.name, kind: d.kind, pos: i.pos, rot: i.rot }; });
        }, opts);
      },
    };
    console.log(`\n${mod.name || f}`);
    try { await mod.default(t); } catch (e) { checks.push([false, `threw: ${e.message}`]); console.log(`  FAIL threw: ${e.stack || e.message}`); }
    for (const e of errors) { checks.push([false, `page error: ${e}`]); console.log(`  FAIL page error: ${e}`); }
    const bad = checks.filter((c) => !c[0]).length;
    failed += bad; passed += checks.length - bad;
    await page.close();
  }
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  stop();
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); stop(); process.exit(1); });
