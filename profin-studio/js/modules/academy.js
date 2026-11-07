// Dealer certification (roadmap item 29): Tools ▸ Help ▸ Dealer certification…
// 15 questions picked from the bank on the cloud server (cloud/quiz.json — the answers never reach the browser), one at
// a time; the server grades the set it gave, shows what was right and why, and issues a certificate at 80 %. The
// certificate prints from here and anyone can check its code at certificate.html.
import { register } from '../core/registry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const verifyUrl = (code, api) => `${new URL('certificate.html', location.href).href}#code=${encodeURIComponent(code)}&api=${encodeURIComponent(api)}`;

/** The printable certificate (A4 landscape). */
export function certificateHTML(c, api) {
  const date = new Date(c.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), url = verifyUrl(c.code, api);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Certificate ${esc(c.code)}</title><style>@page{size:A4 landscape;margin:0}body{margin:0;font-family:Georgia,serif;color:#1d1d1f}
.c{box-sizing:border-box;width:297mm;height:210mm;padding:22mm;border:6mm solid #1d3557;display:flex;flex-direction:column;justify-content:center;text-align:center}
h1{font-size:34pt;margin:0 0 6mm;letter-spacing:.04em}h2{font-size:26pt;margin:8mm 0 2mm}.m{font:12pt system-ui,sans-serif;color:#555}.code{font:600 13pt ui-monospace,monospace;margin-top:10mm}
@media screen{body{background:#eee;padding:10px}.c{background:#fff;margin:auto}}</style></head><body><div class="c">
<div class="m">PROFIN Studio</div><h1>Certificate</h1><div class="m">${esc(c.title || 'Dealer certification')}</div>
<h2>${esc(c.name)}</h2><div class="m">${esc(c.company || '')}</div>
<p class="m">passed with ${c.score} of ${c.total} answers right on ${esc(date)}</p>
<div class="code">${esc(c.code)}</div><div class="m">Check it: ${esc(url)}</div></div></body></html>`;
}

async function dialog(app) {
  const C = app.cloud;
  if (!C?.signedIn) { app.toast('Sign in to the cloud to take the certification.'); return app.cmd('cloud-signin'); }
  const body = app.modal('Dealer certification', '<p class="hint">Loading the questions…</p>', { narrow: true });
  let Q = null, k = 0, answers = {}, result = null, name = C.user?.name || '';
  const draw = () => {
    if (result) {
      const c = result.certificate;
      body.innerHTML = `<p class="${result.passed ? 'ok' : 'warn'}"><b>${result.score} of ${result.total}</b> right — ${result.passed ? 'passed' : `${Math.round(result.pass * 100)} % is needed to pass`}.</p>
        ${c ? `<p>Certificate <b class="mono">${esc(c.code)}</b> for ${esc(c.name)}.</p><div class="btn-row"><button class="btn primary" data-ac="print">Print the certificate</button><button class="btn" data-ac="copy">Copy the check link</button></div>` : '<div class="btn-row"><button class="btn primary" data-ac="again">Try again</button></div>'}
        <h4>The answers</h4>${Q.questions.map((q, i) => { const r = result.results.find((x) => x.id === q.id); return `<div class="ac-r ${r.correct ? 'ok' : 'bad'}"><b>${i + 1}. ${esc(q.q)}</b><div>${r.correct ? '✓' : '✗'} ${esc(q.choices[r.right])}${r.correct ? '' : ` <span class="hint-inline">(you: ${esc(q.choices[answers[q.id]] ?? '—')})</span>`}</div><div class="hint-inline">${esc(r.why)}</div></div>`; }).join('')}`;
      return;
    }
    if (k >= Q.questions.length) {
      body.innerHTML = `<p>All ${Q.questions.length} questions answered.</p><label class="f"><span>Name on the certificate</span><input data-ac="name" value="${esc(name)}"/></label>
        <div class="btn-row"><button class="btn primary" data-ac="submit">Hand it in</button><button class="btn" data-ac="back">Back</button></div>`;
      return;
    }
    const q = Q.questions[k];
    body.innerHTML = `<div class="ac-bar"><i style="width:${(100 * k) / Q.questions.length}%"></i></div><p class="hint">Question ${k + 1} of ${Q.questions.length}</p>
      <fieldset class="ac-q"><legend><b>${esc(q.q)}</b></legend>${q.choices.map((c, i) => `<label class="check ac-c"><input type="radio" name="ac" value="${i}" ${answers[q.id] === i ? 'checked' : ''}/> ${esc(c)}</label>`).join('')}</fieldset>
      <div class="btn-row"><button class="btn primary" data-ac="next" ${answers[q.id] == null ? 'disabled' : ''}>${k + 1 === Q.questions.length ? 'Finish' : 'Next'}</button>${k ? '<button class="btn" data-ac="prev">Back</button>' : ''}</div>`;
  };
  body.onchange = (e) => { if (e.target.name === 'ac') { answers[Q.questions[k].id] = +e.target.value; body.querySelector('[data-ac="next"]').disabled = false; } if (e.target.dataset.ac === 'name') name = e.target.value; };
  body.onclick = async (e) => {
    const b = e.target.closest('[data-ac]');
    if (!b || b.tagName === 'INPUT') return;
    try {
      if (b.dataset.ac === 'next') k++;
      else if (b.dataset.ac === 'prev') k--;
      else if (b.dataset.ac === 'back') k = Q.questions.length - 1;
      else if (b.dataset.ac === 'submit') { name = body.querySelector('[data-ac="name"]').value.trim(); result = await C.api('POST', '/api/quiz/grade', { ticket: Q.ticket, answers, name }); }
      else if (b.dataset.ac === 'again') { Q = await C.api('GET', '/api/quiz'); k = 0; answers = {}; result = null; }
      else if (b.dataset.ac === 'print') { const w = window.open('', '_blank'); const html = certificateHTML({ ...result.certificate }, C.base); if (w) { w.document.write(html); w.document.close(); } else app.download(`certificate-${result.certificate.code}.html`, new Blob([html], { type: 'text/html' })); return; }
      else if (b.dataset.ac === 'copy') { await navigator.clipboard?.writeText(verifyUrl(result.certificate.code, C.base)).catch(() => {}); app.toast('Check link copied.'); return; }
      draw();
      body.querySelector('input[type="radio"]:checked, input[type="radio"], [data-ac="submit"], [data-ac]')?.focus();
    } catch (err) { app.toast(err.message || String(err), 'warn'); }
  };
  try { Q = await C.api('GET', '/api/quiz'); draw(); } catch (err) { body.innerHTML = `<p class="warn">${esc(err.message)}</p>`; }
}

register.command('certification', dialog, { menu: 'tools', label: 'Dealer certification…', group: 'Help', desc: '15 questions on using the studio; a printable certificate anyone can check' });
register.sq({ 'Dealer certification…': 'Certifikimi i shitësve…', 'Dealer certification': 'Certifikimi i shitësve', 'Hand it in': 'Dorëzoje', 'Print the certificate': 'Printo certifikatën', 'Try again': 'Provo përsëri', Next: 'Tjetra', Finish: 'Përfundo' });
if (typeof document !== 'undefined') {
  const css = document.createElement('style');
  css.textContent = `.ac-bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; } .ac-bar i { display: block; height: 100%; background: var(--accent); }
    .ac-q { border: 0; padding: 0; margin: 8px 0; } .ac-q legend { margin-bottom: 8px; } .ac-c { display: flex; gap: 8px; align-items: flex-start; padding: 6px 8px; border: 1px solid var(--line); border-radius: 8px; margin: 4px 0; cursor: pointer; }
    .ac-r { border-left: 3px solid var(--line); padding: 4px 8px; margin: 6px 0; } .ac-r.ok { border-color: var(--ok, #0c8f62); } .ac-r.bad { border-color: var(--danger, #c62828); }`;
  document.head.appendChild(css);
}
