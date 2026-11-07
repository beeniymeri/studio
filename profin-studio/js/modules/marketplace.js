// Templates and marketplace (roadmap item 22): Tools ▸ Project ▸ Marketplace…
//   • Browse: search units, styles and whole kitchens other companies published, with their licence, price, rating
//     and installs; install free ones, buy paid ones (Stripe Checkout on the server, or marked owned in development).
//   • My items: what this company installed — units go to My library (Add tab), styles join the style list, kitchens
//     open as a project; newer versions are flagged and installed with one click; reviews (1–5 stars) after installing.
//   • Publish: the selected unit, this project's style or the whole kitchen, with a title, tags, a licence and a price;
//     publish new versions of your own items, or withdraw them (companies that have them keep them).
import { register, REGISTRY } from '../core/registry.js';
import { STYLES } from '../core/materials.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KINDS = { unit: 'Unit', style: 'Style', kitchen: 'Kitchen' };
const LICENCES = { free: 'Free', attribution: 'Free with attribution', commercial: 'Commercial, one company', paid: 'Paid' };
const STY = 'profin-market-styles';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full */ } };
const stars = (r) => (r == null ? '<span class="hint-inline">no reviews</span>' : `<span class="mk-stars">${'★'.repeat(Math.round(r))}${'☆'.repeat(5 - Math.round(r))}</span> ${r}`);
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------- what is published
/** Data for a published item of `kind` from the open project (null + a reason when there is nothing to publish). */
export function packItem(app, kind) {
  const M = app.model;
  if (kind === 'unit') {
    const sel = M.selected();
    if (sel.length !== 1) return { error: 'Select one unit (or group) to publish.' };
    const root = M.definitions.get(sel[0].defId), defs = [];
    const walk = (d) => { if (!d || defs.some((x) => x.id === d.id)) return; defs.push(clone(d)); if (d.kind === 'group') d.spec.children.forEach((c) => walk(M.definitions.get(c.defId))); };
    walk(root);
    const used = new Set(JSON.stringify(defs).match(/U-[A-Za-z0-9-]+/g) || []);
    return { data: { name: root.label || root.name, root: root.id, defs, materials: M.materials.filter((m) => used.has(m.code)) }, title: root.label || root.name };
  }
  if (kind === 'style') {
    const cab = [...M.definitions.values()].find((d) => d.kind === 'cabinet' && d.spec.type !== 'wall'), wt = [...M.definitions.values()].find((d) => d.kind === 'worktop');
    if (!cab) return { error: 'The project has no cabinets to take a style from.' };
    const s = cab.spec, style = { front: s.mat.front, body: s.mat.body, worktop: wt?.spec.mat || 'W-QUARTZ', handle: s.handle?.code || 'none', finish: s.handle?.finish || 'M-ALU', gola: !!s.handleless?.on, walls: M.room.wallMat, floor: M.room.floorMat };
    const used = new Set(Object.values(style).filter((v) => typeof v === 'string' && v.startsWith('U-')));
    return { data: { style, materials: M.materials.filter((m) => used.has(m.code)) }, title: `${app.projectName()} style` };
  }
  if (!M.instances.size) return { error: 'The project is empty.' };
  return { data: { project: M.toJSON({ assets: true }) }, title: app.projectName() };
}

/** Put an installed item to use. Returns what happened, in words. */
export function useItem(app, it, data) {
  const M = app.model;
  const addMats = (mats = []) => { const have = new Set(M.materials.map((m) => m.code)), fresh = mats.filter((m) => !have.has(m.code)); if (fresh.length) M.op('Materials from the marketplace', () => { M.materials.push(...fresh); M.emit('reset'); }); };
  if (it.kind === 'unit') {
    addMats(data.materials);
    const lib = app.library, at = lib.findIndex((x) => x.market?.id === it.id), entry = { name: data.name || it.title, root: data.root, defs: data.defs, market: { id: it.id, version: it.version } };
    if (at >= 0) lib[at] = entry; else lib.push(entry);
    write('profin-library', lib);
    app.ui?.renderCatalog?.();
    return `"${entry.name}" is in My library (Add tab)${at >= 0 ? `, updated to version ${it.version}` : ''}.`;
  }
  if (it.kind === 'style') {
    const st = read(STY, []), id = `mk-${it.id}`, style = { ...data.style, id, name: it.title, materials: data.materials || [], market: { id: it.id, version: it.version } };
    write(STY, [...st.filter((x) => x.id !== id), style]);
    const k = STYLES.findIndex((x) => x.id === id);
    if (k >= 0) STYLES[k] = style; else STYLES.push(style);
    return `The style "${it.title}" is in the style list.`;
  }
  return 'kitchen';
}
/** Apply an installed style to this project (its own materials come along). */
export function applyMarketStyle(app, id) {
  const s = STYLES.find((x) => x.id === id);
  if (!s) return;
  const have = new Set(app.model.materials.map((m) => m.code)), fresh = (s.materials || []).filter((m) => !have.has(m.code));
  if (fresh.length) app.model.op('Style materials', () => { app.model.materials.push(...fresh); app.model.emit('reset'); });
  app.applyStyle(id);
}

// ---------------------------------------------------------------- dialog
async function dialog(app, tab = 'browse') {
  const C = app.cloud;
  const body = app.modal('Marketplace', '<p class="hint">Loading…</p>', { wide: true });
  const st = { tab, q: '', kind: '', sort: 'popular', list: [], mine: [], detail: null, msg: '', pubKind: 'unit' };
  const company = () => app.cloudSync?.project?.company || C.user?.companies?.[0]?.id;
  const thumb = (x) => (x.thumb ? `<img class="mk-thumb" src="${C.base}/api/market/${x.id}/thumb" alt=""/>` : `<div class="mk-thumb mk-none">${esc(KINDS[x.kind])}</div>`);
  const price = (x) => (x.licence === 'paid' ? `€ ${x.price.toFixed(2)}` : 'Free');
  const card = (x) => `<div class="mk-card" data-mk-open="${x.id}">${thumb(x)}<div><b>${esc(x.title)}</b> <span class="hint-inline">${esc(KINDS[x.kind])} · ${esc(x.publisher)}</span><div>${stars(x.rating)} · ${x.installs} install${x.installs === 1 ? '' : 's'} · <b>${price(x)}</b></div></div></div>`;
  const draw = () => {
    const tabs = `<div class="rtabs">${[['browse', 'Browse'], ['mine', 'My items'], ['publish', 'Publish']].map(([k, l]) => `<button data-mk-tab="${k}" class="${st.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    let h = '';
    if (st.detail) {
      const x = st.detail, own = st.mine.find((m) => m.id === x.id);
      h = `<button class="btn sm" data-mk="back">← Back</button><div class="mk-detail">${thumb(x)}<div><h3>${esc(x.title)}</h3><p class="hint-inline">${esc(KINDS[x.kind])} by ${esc(x.publisher)} · version ${x.version}${x.notes ? ` (${esc(x.notes)})` : ''} · ${esc(x.licenceText || LICENCES[x.licence])}</p><p>${esc(x.description)}</p><p>${x.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join(' ')}</p>
        <div>${stars(x.rating)} · ${x.reviews} review${x.reviews === 1 ? '' : 's'} · ${x.installs} installs</div>
        <div class="btn-row">${x.licence === 'paid' && !own?.paid ? `<button class="btn primary" data-mk-buy="${x.id}">Buy · € ${x.price.toFixed(2)}</button>` : `<button class="btn primary" data-mk-install="${x.id}">${own ? (own.update ? `Update to version ${x.version}` : 'Install again') : 'Install'}</button>`}</div></div></div>
        ${own && own.installed > 0 ? `<h4>Your review</h4><div class="btn-row"><select data-mk="stars">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${'★'.repeat(n)}</option>`).join('')}</select><input data-mk="review" placeholder="What worked, what didn't" style="flex:1"/><button class="btn" data-mk-review="${x.id}">Send</button></div>` : ''}
        <h4>Reviews</h4>${(x.reviewList || []).map((r) => `<div class="mk-review">${'★'.repeat(r.stars)} <b>${esc(r.name)}</b> <span class="hint-inline">${new Date(r.at).toLocaleDateString('en-GB')}</span><p>${esc(r.text)}</p></div>`).join('') || '<p class="hint">No reviews yet.</p>'}`;
    } else if (st.tab === 'browse') {
      h = `<div class="btn-row"><input data-mk="q" placeholder="Search units, styles, kitchens…" value="${esc(st.q)}" style="flex:1"/><select data-mk="kind"><option value="">Everything</option>${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${st.kind === k ? 'selected' : ''}>${l}s</option>`).join('')}</select>
        <select data-mk="sort">${[['popular', 'Popular'], ['rating', 'Best rated'], ['new', 'Newest'], ['price', 'Price']].map(([k, l]) => `<option value="${k}" ${st.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="mk-grid">${st.list.map(card).join('') || '<p class="hint">Nothing found.</p>'}</div>`;
    } else if (st.tab === 'mine') {
      h = `<div class="mk-list">${st.mine.map((x) => `<div class="mk-row">${thumb(x)}<div><b>${esc(x.title)}</b> <span class="hint-inline">${esc(KINDS[x.kind])} · ${esc(x.publisher)} · ${x.installed ? `version ${x.installed}` : 'bought, not installed'}</span>${x.update ? ` <span class="chip warn">version ${x.version} available</span>` : ''}</div>
        <div class="btn-row">${x.update || !x.installed ? `<button class="btn sm primary" data-mk-install="${x.id}">${x.installed ? 'Update' : 'Install'}</button>` : ''}${x.kind === 'style' && x.installed ? `<button class="btn sm" data-mk-style="mk-${x.id}">Apply to this project</button>` : ''}<button class="btn sm" data-mk-open="${x.id}">Details</button></div></div>`).join('') || '<p class="hint">Nothing installed yet.</p>'}</div>`;
    } else {
      const pk = packItem(app, st.pubKind), own = st.list.filter((x) => x.publisher === (C.user?.companies?.find((c) => c.id === company())?.name));
      h = `<div class="fields"><label class="f"><span>Publish</span><select data-mk="pubKind">${[['unit', 'The selected unit'], ['style', "This project's style"], ['kitchen', 'The whole kitchen']].map(([k, l]) => `<option value="${k}" ${st.pubKind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f"><span>Title</span><input data-mk="title" value="${esc(pk.title || '')}"/></label>
        <label class="f"><span>Tags</span><input data-mk="tags" placeholder="corner, oak, handleless"/></label>
        <label class="f"><span>Licence</span><select data-mk="licence">${Object.entries(LICENCES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
        <label class="f"><span>Price (€, paid only)</span><input type="number" data-mk="price" min="0.5" step="0.5" value="9"/></label></div>
        <label class="f"><span>Description</span><textarea data-mk="desc" rows="3" style="width:100%"></textarea></label>
        ${pk.error ? `<p class="warn">${esc(pk.error)}</p>` : '<p class="hint">The picture is the current 3D view.</p>'}
        <div class="btn-row"><button class="btn primary" data-mk="publish" ${pk.error ? 'disabled' : ''}>Publish</button></div>
        <h4>Published by your company</h4>${own.map((x) => `<div class="mk-row">${thumb(x)}<div><b>${esc(x.title)}</b> <span class="hint-inline">version ${x.version} · ${x.installs} installs · ${stars(x.rating)}</span></div><div class="btn-row"><button class="btn sm" data-mk-version="${x.id}">Publish a new version</button><button class="btn sm" data-mk-withdraw="${x.id}">Withdraw</button></div></div>`).join('') || '<p class="hint">Nothing published yet.</p>'}`;
    }
    body.innerHTML = `${tabs}${st.msg ? `<p class="ok">${esc(st.msg)}</p>` : ''}${h}`;
  };
  const load = async () => {
    const p = new URLSearchParams({ q: st.q, kind: st.kind, sort: st.sort });
    st.list = await C.api('GET', `/api/market?${p}`);
    if (C.signedIn) st.mine = await C.api('GET', `/api/market-owned?company=${encodeURIComponent(company())}`).catch(() => []);
    draw();
  };
  const install = async (id) => {
    const r = await C.api('POST', `/api/market/${id}/install`, { company: company() }), it = { id, kind: r.kind, title: r.title, version: r.version };
    const out = useItem(app, it, r.data);
    if (out === 'kitchen') {
      if (app.model.instances.size && !confirm(`Open "${r.title}" as the project? The open project is replaced (save it first if you need it).`)) return 'Installed; not opened.';
      app.model.load(r.data.project);
      app.viewer.setView?.('iso');
      return `"${r.title}" is open.`;
    }
    return out;
  };
  let qt = 0;
  body.oninput = (e) => { if (e.target.dataset.mk === 'q') { st.q = e.target.value; clearTimeout(qt); qt = setTimeout(load, 250); } };
  body.onchange = (e) => { const k = e.target.dataset.mk; if (k === 'kind' || k === 'sort') { st[k] = e.target.value; load(); } else if (k === 'pubKind') { st.pubKind = e.target.value; draw(); } };
  body.onclick = async (e) => {
    const b = e.target.closest('[data-mk-tab],[data-mk-open],[data-mk],[data-mk-install],[data-mk-buy],[data-mk-review],[data-mk-style],[data-mk-version],[data-mk-withdraw]');
    if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT' || b.tagName === 'TEXTAREA') return;
    st.msg = '';
    try {
      if (b.dataset.mkTab) { st.tab = b.dataset.mkTab; st.detail = null; }
      else if (b.dataset.mkOpen) st.detail = await C.api('GET', `/api/market/${b.dataset.mkOpen}`);
      else if (b.dataset.mk === 'back') st.detail = null;
      else if (b.dataset.mkInstall) { st.msg = await install(b.dataset.mkInstall); await load(); if (st.detail) st.detail = await C.api('GET', `/api/market/${st.detail.id}`); }
      else if (b.dataset.mkBuy) {
        const r = await C.api('POST', `/api/market/${b.dataset.mkBuy}/checkout`, { company: company(), back: location.href.split('#')[0] });
        if (r.url) { window.open(r.url, '_blank'); st.msg = 'Pay on the card page; the item is yours once the payment is confirmed.'; }
        else { st.msg = `Bought${r.dev ? ' (development mode: no money moved)' : ''}. ${await install(b.dataset.mkBuy)}`; await load(); st.detail = await C.api('GET', `/api/market/${b.dataset.mkBuy}`); }
      } else if (b.dataset.mkReview) { await C.api('POST', `/api/market/${b.dataset.mkReview}/reviews`, { stars: +body.querySelector('[data-mk="stars"]').value, text: body.querySelector('[data-mk="review"]').value }); st.detail = await C.api('GET', `/api/market/${b.dataset.mkReview}`); st.msg = 'Thank you for the review.'; }
      else if (b.dataset.mkStyle) { applyMarketStyle(app, b.dataset.mkStyle); st.msg = 'Style applied.'; }
      else if (b.dataset.mk === 'publish') {
        const pk = packItem(app, st.pubKind), v = (k) => body.querySelector(`[data-mk="${k}"]`).value;
        const r = await C.api('POST', '/api/market', { company: company(), kind: st.pubKind, title: v('title'), description: v('desc'), tags: v('tags'), licence: v('licence'), price: +v('price'), data: pk.data, thumb: app.viewer.thumbnail(480, 270) });
        st.msg = `Published. Others find it under ${KINDS[st.pubKind]}s.`; await load(); void r;
      } else if (b.dataset.mkVersion) {
        const x = st.list.find((i) => i.id === b.dataset.mkVersion), pk = packItem(app, x.kind);
        if (pk.error) throw new Error(pk.error);
        const notes = prompt('What changed in this version?', '') ?? '';
        const r = await C.api('PUT', `/api/market/${x.id}`, { data: pk.data, notes });
        st.msg = `Version ${r.version} published: companies that installed it see the update.`; await load();
      } else if (b.dataset.mkWithdraw) { if (!confirm('Withdraw this item from the marketplace? Companies that have it keep it.')) return; await C.api('DELETE', `/api/market/${b.dataset.mkWithdraw}`); await load(); }
      else return;
      draw();
    } catch (err) { st.msg = ''; draw(); app.toast(err.message || String(err), 'warn'); }
  };
  if (!C?.signedIn) { body.innerHTML = '<p>Sign in to the cloud to browse and publish.</p>'; return app.cmd('cloud-signin'); }
  await load();
}

register.command('marketplace', (app) => dialog(app), { menu: 'tools', label: 'Marketplace…', group: 'Project', desc: 'Units, styles and kitchens from other companies: install, buy, review; publish your own' });
register.sq({ 'Marketplace…': 'Tregu…', Marketplace: 'Tregu', Browse: 'Shfleto', 'My items': 'Të miat', Publish: 'Publiko', Install: 'Instalo', 'Nothing found.': 'Asgjë nuk u gjet.', 'No reviews yet.': 'Ende pa vlerësime.' });
(REGISTRY.onStart ||= []).push(() => {
  for (const s of read(STY, [])) if (!STYLES.some((x) => x.id === s.id)) STYLES.push(s); // installed styles
  const css = document.createElement('style');
  css.textContent = `.mk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; margin-top: 8px; }
    .mk-card { display: grid; grid-template-columns: 96px 1fr; gap: 8px; border: 1px solid var(--line); border-radius: 10px; padding: 6px; cursor: pointer; } .mk-card:hover { border-color: var(--accent); }
    .mk-thumb { width: 96px; height: 54px; object-fit: cover; border-radius: 6px; background: var(--line); display: grid; place-items: center; font-size: 11px; }
    .mk-detail { display: grid; grid-template-columns: 240px 1fr; gap: 12px; margin: 8px 0; } .mk-detail .mk-thumb { width: 240px; height: 135px; }
    .mk-row { display: grid; grid-template-columns: 96px 1fr auto; gap: 8px; align-items: center; border: 1px solid var(--line); border-radius: 8px; padding: 6px; margin: 4px 0; }
    .mk-stars { color: #e8a400; letter-spacing: 1px; } .mk-review { border-top: 1px solid var(--line); padding: 4px 0; } .mk-review p { margin: 2px 0; }`;
  document.head.appendChild(css);
});
