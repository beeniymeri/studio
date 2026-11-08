// Roadmap item 30: security and compliance from the studio — the audit log of an offer and its approval, downloading
// your data, deleting your account; the cloud stores the project encrypted (DATA_KEY).
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 30 · security and compliance';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600, wallUnits: true });
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const { openDB } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/db.mjs')).href);
  const dir = fs.mkdtempSync(path.join(t.artifacts, 'cloud-'));
  const db = await openDB({ dataDir: dir });
  const server = await createServer({ db, devLinks: true, paymentsDev: true, dataKey: 'c'.repeat(64) });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`, P = t.page;
  try {
    // the project goes to the cloud: stored encrypted
    const pid = await t.app(async (base) => { app.cloud.base = base; const r = await app.cloud.requestLink('owner@example.com'); await app.cloud.verify(r.devToken); app.closeModal(); await app.cloudPush({ create: true }); return app.cloudSync.project.id; }, base);
    const raw = await db.q.get('SELECT data FROM project_versions WHERE project_id = ?', pid);
    t.check(raw.data.startsWith('enc1:') && !raw.data.includes('instances'), 'the cloud keeps the project encrypted (AES-256-GCM)');
    // an offer through the portal, chosen, approved, paid
    await t.app(async () => {
      const P2 = await import('./js/modules/portal.js');
      const { STYLES } = await import('./js/core/materials.js');
      const made = await P2.createPortal(app, { client: 'Mira K', depositPct: 30, styles: [STYLES[1].id] });
      const api = (m, p, b) => fetch(`${app.cloud.base}/api/portals/${made.token}${p}`, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) });
      const S = await (await api('GET', '')).json();
      await api('POST', '/choose', { option: 'finish', choice: S.meta.options[0].choices[1].id });
      await api('POST', '/approve', { name: 'Mira K', signature: `data:image/png;base64,${'B'.repeat(400)}`, accept: true });
      await api('POST', '/deposit', {});
    });
    await t.app(() => app.cmd('audit-log'));
    await P.waitForSelector('#modal-body table');
    const log = await P.evaluate(() => ({ head: document.querySelector('#modal-body p').textContent, rows: [...document.querySelectorAll('#modal-body tbody tr')].map((r) => r.children[2]?.textContent) }));
    t.check(/chain is intact/.test(log.head) && ['Offer sent to the client', 'Client chose an option', 'Client approved', 'Deposit paid'].every((a) => log.rows.includes(a)), `the audit log has the offer, the choice, the approval and the payment (${log.head.trim()})`);
    await t.app(() => app.closeModal());
    // your data: the download
    await t.app(() => app.cmd('your-data'));
    // what the download gets (the browser download itself is left out: a blob download is a navigation that never commits)
    await t.app(() => { app.download = (name, blob) => blob.text().then((text) => { window.__dl = { name, text }; }); });
    await P.click('[data-cp="export"]');
    await P.waitForFunction(() => window.__dl, null, { polling: 100, timeout: 5000 });
    const dl = await t.app(() => window.__dl), data = JSON.parse(dl.text);
    t.check(data.user.email === 'owner@example.com' && data.projects.length === 1 && data.projects[0].data.instances.length > 5, `"Download my data" gives the account and the projects, readable (${dl.name})`);
    // deleting the account: confirmed with the e-mail, signed out, the data gone
    await P.fill('[data-cp="confirm"]', 'owner@example.com');
    await P.evaluate(() => document.querySelector('[data-cp="delete"]').click());
    await P.waitForFunction(() => !app.cloud.signedIn, null, { polling: 100, timeout: 5000 });
    t.check(!(await db.q.get('SELECT id FROM users WHERE email = ?', 'owner@example.com')) && !(await db.q.get('SELECT id FROM projects WHERE id = ?', pid)), 'deleting the account signs out and removes the account and its company\'s projects');
  } finally { await server.closeAll(); fs.rmSync(dir, { recursive: true, force: true }); }
}
