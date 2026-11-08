// Security and compliance in the studio (roadmap item 30); the server side is in cloud/server.mjs.
//   • Tools ▸ Privacy & diagnostics ▸ Your data: download everything the cloud holds about you (GDPR export), or
//     delete your account (type your e-mail to confirm; a company you own with other members is handed over first).
//   • Tools ▸ Project ▸ Audit log… (owners): the hash-chained log of quotes, client choices, approvals, payments, orders
//     and purchases, with the check that no entry was changed or removed.
import { register, REGISTRY } from '../core/registry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ACTIONS = { 'quote.sent': 'Offer sent to the client', 'quote.updated': 'Offer updated', 'quote.choice': 'Client chose an option', 'quote.approved': 'Client approved', 'deposit.paid': 'Deposit paid', 'order.sent': 'Sent to production', 'market.bought': 'Marketplace purchase' };

export async function exportMyData(app) {
  const data = await app.cloud.api('GET', '/api/me/export');
  app.download(`profin-my-data-${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  return data;
}
function yourData(app) {
  const C = app.cloud;
  if (!C?.signedIn) { app.toast('Sign in to the cloud to see your data there.'); return app.cmd('cloud-signin'); }
  const body = app.modal('Your data', `<p>Signed in as <b>${esc(C.user?.email)}</b>.</p>
    <div class="btn-row"><button class="btn primary" data-cp="export">Download my data (JSON)</button></div>
    <p class="hint">Your account, your companies and roles, what you wrote (versions, comments, timeline entries, reviews, certificates) and the projects of the companies you own.</p>
    <h4>Delete my account</h4><p class="hint">Removes your account and sign-ins; your name is taken off what you wrote. A company with only you in it is deleted with its projects and files. If you own a company with other members, make one of them owner first.</p>
    <div class="btn-row"><input data-cp="confirm" placeholder="Type your e-mail to confirm" style="flex:1"/><button class="btn danger" data-cp="delete">Delete my account</button></div><p data-cp="msg" class="hint"></p>`, { narrow: true });
  body.onclick = async (e) => {
    const b = e.target.closest('[data-cp]');
    if (!b || b.tagName === 'INPUT') return;
    const msg = body.querySelector('[data-cp="msg"]');
    try {
      if (b.dataset.cp === 'export') { const d = await exportMyData(app); app.toast(`Downloaded: ${d.projects.length} projects, ${d.companies.length} companies.`); }
      if (b.dataset.cp === 'delete') {
        const confirm = body.querySelector('[data-cp="confirm"]').value.trim();
        await C.api('DELETE', '/api/me', { confirm });
        await C.signOut(); // the session is already gone on the server; this forgets it here
        app.closeModal(); app.toast('Your account was deleted.');
      }
    } catch (err) { msg.textContent = err.message; }
  };
}

async function auditLog(app) {
  const C = app.cloud;
  if (!C?.signedIn) { app.toast('Sign in to the cloud first.'); return app.cmd('cloud-signin'); }
  const company = app.cloudSync?.project?.company || C.user?.companies?.[0]?.id;
  const body = app.modal('Audit log', '<p class="hint">Loading…</p>', {});
  try {
    const a = await C.api('GET', `/api/companies/${encodeURIComponent(company)}/audit`);
    const only = app.cloudSync?.project?.id;
    const rows = a.entries.filter((e) => !only || !e.project || e.project === only);
    body.innerHTML = `<p class="${a.intact ? 'ok' : 'warn'}">${a.intact ? `✓ The chain is intact: ${a.entries.length} entries, none changed or removed.` : `✗ The chain is broken at entry ${a.broken}: an entry was changed or removed.`}</p>
      ${only ? '<p class="hint">This project and the company-wide entries.</p>' : ''}
      <table class="grid"><thead><tr><th>#</th><th>When</th><th>What</th><th>Details</th><th>By</th></tr></thead><tbody>${rows.map((e) => `<tr><td>${e.n}</td><td>${new Date(e.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${esc(ACTIONS[e.action] || e.action)}</td><td class="mono" style="font-size:11px">${esc(Object.entries(e.detail).filter(([k]) => k !== 'signature').map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · '))}</td><td>${esc(e.by)}</td></tr>`).join('') || '<tr><td colspan="5">Nothing yet.</td></tr>'}</tbody></table>
      <p class="hint">Each entry carries the hash of the one before it, so the log can only grow. Signatures are kept as a fingerprint (SHA-256), not as the picture.</p>`;
  } catch (err) { body.innerHTML = `<p class="warn">${esc(err.message)}</p>`; }
}

register.command('your-data', yourData, { menu: 'tools', label: 'Your data (export / delete)…', group: 'Tools', desc: 'Download what the cloud holds about you, or delete your account' });
register.command('audit-log', auditLog, { menu: 'tools', label: 'Audit log…', group: 'Project', desc: 'Offers, approvals, payments and orders, in a log that can only grow (owners)' });
register.sq({ 'Your data (export / delete)…': 'Të dhënat e tua (eksport / fshirje)…', 'Your data': 'Të dhënat e tua', 'Download my data (JSON)': 'Shkarko të dhënat e mia (JSON)', 'Delete my account': 'Fshi llogarinë time', 'Audit log…': 'Regjistri i auditimit…', 'Audit log': 'Regjistri i auditimit' });
void REGISTRY;
