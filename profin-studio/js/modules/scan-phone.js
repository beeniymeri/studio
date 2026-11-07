// Scan a material sample with a phone. Tools ▸ Materials ▸ Scan a sample with your phone…: the computer opens a
// 15-minute slot in the cloud (cloud/server.mjs /api/scans) and shows a QR code for scan.html on the phone; the
// phone takes the photo and sends it; the computer picks it up and opens the swatch dialog in perspective mode, so
// the four corners can be dragged onto the sample's corners (js/modules/swatch.js). Needs a cloud sign-in; without
// one the dialog says how to bring the photo over (send it to the computer and paste it with Ctrl V).

import { register, REGISTRY } from '../core/registry.js';
import { openSwatch } from './swatch.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const QR_URL = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm';

/** SVG of a QR code for `text`, or null when the QR library can't be loaded (offline). */
async function qrSVG(text) {
  try {
    const mod = await import(/* @vite-ignore */ QR_URL), qrcode = mod.default || mod.qrcode || mod;
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
  } catch { return null; }
}

/** The page the phone opens (scan.html next to the studio) with the slot in its hash. */
export function scanLink(base, slot, api) {
  const page = new URL('scan.html', base).href;
  return `${page}#id=${encodeURIComponent(slot.id)}&key=${encodeURIComponent(slot.key)}&api=${encodeURIComponent(api)}`;
}

async function scanDialog(app) {
  const C = app.cloud;
  if (!C?.signedIn) {
    const body = app.modal('Scan a sample with your phone', `<p>Scanning with the phone goes through your cloud account, so the photo reaches this computer by itself.</p>
      <div class="btn-row"><button class="btn primary" data-sc="signin">Sign in to the cloud…</button></div>
      <p class="hint">Without the cloud: take the photo, send it to this computer (mail, chat, cable), copy it and press Ctrl V here — the swatch dialog opens, and Perspective straightens it.</p>`, { narrow: true });
    body.onclick = (e) => { if (e.target.closest('[data-sc="signin"]')) app.cmd('cloud-signin'); };
    return;
  }
  let slot;
  try { slot = await C.api('POST', '/api/scans', { company: C.user.companies?.[0]?.id }); } catch (e) { return app.toast(`Cloud: ${e.message}`, 'warn'); }
  const link = scanLink(location.href, slot, C.base);
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const body = app.modal('Scan a sample with your phone', `<div class="scan-dlg"><div class="scan-qr" data-sc-qr>…</div>
    <div><ol><li>Point the phone's camera at the code and open the link.</li><li>Lay the sample flat in daylight and take the photo.</li><li>It opens here by itself: drag the four corners onto the sample, set its size, add it.</li></ol>
    <p class="hint" data-sc-state>Waiting for the photo… (the link works for 15 minutes)</p>
    ${local ? '<p class="hint">This studio runs on localhost, which a phone cannot open: use the studio\'s network address or the hosted studio.</p>' : ''}
    <details><summary>The link</summary><input class="sc-link" readonly value="${esc(link)}"/></details></div></div>`, { narrow: true });
  qrSVG(link).then((svg) => { const el = body.querySelector('[data-sc-qr]'); if (el) el.innerHTML = svg || '<p class="hint">No QR code offline: open the link below on the phone.</p>'; });
  const stop = Date.now() + 15 * 60000, me = (app._scan = {});
  const poll = async () => {
    if (app._scan !== me || document.querySelector('#modal').classList.contains('hidden') || Date.now() > stop) return;
    try {
      const r = await fetch(`${C.base}/api/scans/${encodeURIComponent(slot.id)}`, { headers: { Authorization: `Bearer ${C.token}` } });
      if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) {
        const blob = await r.blob();
        app.closeModal();
        const D = await openSwatch(app, blob, { name: 'Phone scan' });
        if (D) D.body.querySelector('[data-sw-act="persp"]')?.click(); // a phone photo is rarely square on: start in perspective mode
        app.toast('Photo received: drag the four corners onto the sample.', 'ok');
        return;
      }
    } catch { /* offline for a moment: keep trying */ }
    setTimeout(poll, 1500);
  };
  setTimeout(poll, 1500);
}

register.command('scan-phone', scanDialog, { menu: 'tools', label: 'Scan a sample with your phone…', group: 'Materials', desc: 'Photograph a laminate, stone or tile sample with the phone; straighten it and use it at real size' });
(REGISTRY.onStart ||= []).push(() => {
  const css = document.createElement('style');
  css.textContent = `.scan-dlg { display: grid; grid-template-columns: 200px 1fr; gap: 16px; align-items: start; }
    .scan-qr { width: 200px; height: 200px; display: grid; place-items: center; background: #fff; border-radius: 10px; }
    .scan-qr svg { width: 100%; height: 100%; }
    .scan-dlg ol { margin: 0 0 8px; padding-left: 18px; }
    .sc-link { width: 100%; font: 11px var(--mono); }
    @media (max-width: 600px) { .scan-dlg { grid-template-columns: 1fr; } }`;
  document.head.appendChild(css);
});
register.sq({
  'Scan a sample with your phone…': 'Skano një mostër me telefonin…', 'Scan a sample with your phone': 'Skano një mostër me telefonin',
  'Photograph a laminate, stone or tile sample with the phone; straighten it and use it at real size': 'Fotografo me telefon një mostër laminati, guri ose pllake; drejtoje dhe përdore në madhësi reale',
  Perspective: 'Perspektiva', 'Photographed at an angle? Drag the four corners onto the sample’s corners': 'E fotografuar me kënd? Tërhiq katër këndet mbi këndet e mostrës',
  'Photo received: drag the four corners onto the sample.': 'Fotoja erdhi: tërhiq katër këndet mbi mostrën.', 'Waiting for the photo… (the link works for 15 minutes)': 'Në pritje të fotos… (lidhja vlen 15 minuta)',
});
