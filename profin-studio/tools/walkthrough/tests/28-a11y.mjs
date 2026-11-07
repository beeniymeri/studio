// Roadmap item 27: accessibility and localisation — names and roles on the shell, dialogs by keyboard, right-to-left,
// German / Italian / Turkish / Spanish, numbers per locale, the translators' export.
export const name = 'Item 27 · accessibility and localisation';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const P = t.page;
  await P.waitForTimeout(300);
  // ---- the shell
  const shell = await P.evaluate(() => {
    const name = (b) => b.getAttribute('aria-label') || b.textContent.trim() || b.getAttribute('title');
    const unnamed = [...document.querySelectorAll('#app button')].filter((b) => (b.offsetWidth || b.offsetHeight) && !name(b)).map((b) => b.outerHTML.slice(0, 80));
    const tabs = [...document.querySelectorAll('#left [role="tab"]')].map((b) => b.getAttribute('aria-selected'));
    return { unnamed, tools: document.querySelector('#tools')?.getAttribute('role'), status: document.querySelector('#statusbar')?.getAttribute('aria-live'), canvas: document.querySelector('#viewport canvas')?.getAttribute('aria-label'), tabs, undo: document.querySelector('[data-cmd="undo"]')?.getAttribute('aria-label') };
  });
  t.check(shell.tools === 'toolbar' && shell.status === 'polite' && shell.canvas === '3D view', 'landmarks: toolbars, the 3D view as a labelled image, the status bar announced');
  t.check(shell.tabs.length >= 4 && shell.tabs.filter((s) => s === 'true').length === 1, `library tabs are tabs, one selected (${shell.tabs.join(', ')})`);
  t.check(shell.unnamed.length === 0 && shell.undo === 'Undo', shell.unnamed.length ? `buttons without a name: ${shell.unnamed.slice(0, 3).join(' | ')}` : 'every visible button has a name (icon buttons take their title)');

  // ---- a dialog by keyboard: open from the Reports button, focus inside, Tab stays inside, Esc returns focus
  await P.focus('.hud-actions [data-cmd="reports"]');
  await P.keyboard.press('Enter');
  await P.waitForSelector('#modal:not(.hidden) .modal-card[role="dialog"]');
  await P.waitForTimeout(100);
  const d1 = await P.evaluate(() => ({ modal: document.querySelector('.modal-card').getAttribute('aria-modal'), label: document.querySelector('.modal-card').getAttribute('aria-labelledby'), inside: document.querySelector('#modal').contains(document.activeElement) }));
  t.check(d1.modal === 'true' && d1.label === 'modal-title' && d1.inside, 'a dialog is a labelled modal dialog and takes the focus');
  for (let k = 0; k < 14; k++) await P.keyboard.press('Tab');
  t.check(await P.evaluate(() => document.querySelector('#modal').contains(document.activeElement)), 'Tab keeps the focus inside the dialog');
  await P.keyboard.press('Escape');
  await P.waitForFunction(() => document.querySelector('#modal').classList.contains('hidden'));
  t.check(await P.evaluate(() => document.activeElement?.dataset?.cmd === 'reports'), 'Esc closes it and the focus goes back to the button that opened it');
  // clickable cards inside dialogs: reachable and usable with Enter
  const kb = await P.evaluate(async () => {
    const body = app.modal('Cards', '<div class="kb-test" data-pick="a" style="cursor:pointer">Card A</div><div class="kb-test" data-pick="b" style="cursor:pointer">Card B</div>');
    window.__picked = []; body.onclick = (e) => { const c = e.target.closest('[data-pick]'); if (c) window.__picked.push(c.dataset.pick); };
    await new Promise((r) => setTimeout(r, 150));
    const c = document.querySelector('.kb-test[data-pick="b"]');
    return { role: c.getAttribute('role'), tab: c.tabIndex };
  });
  await P.focus('.kb-test[data-pick="b"]');
  await P.keyboard.press('Enter');
  t.check(kb.role === 'button' && kb.tab === 0 && (await P.evaluate(() => window.__picked.join())) === 'b', 'a clickable card in a dialog becomes a button you can reach with Tab and press with Enter');
  await P.keyboard.press('Escape');

  // ---- right-to-left
  const rtl = await P.evaluate(async () => {
    const before = document.querySelector('#left').getBoundingClientRect().left;
    app.cmd('toggle-rtl');
    for (let k = 0; k < 40 && !document.getElementById('rtl-css')?.sheet; k++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 100));
    const after = document.querySelector('#left').getBoundingClientRect().left, w = innerWidth;
    app.cmd('toggle-rtl');
    return { dir: document.documentElement.dir, before, after, w };
  });
  t.check(rtl.before < rtl.w / 3 && rtl.after > rtl.w / 2, `right-to-left mirrors the panels (library from x ${Math.round(rtl.before)} to ${Math.round(rtl.after)})`);
  t.check(rtl.dir === 'ltr', 'and switches back');

  // ---- the translators' list
  const tab = await t.app(async () => { const A = await import('./js/modules/a11y.js'); const T = A.stringTable(); return { n: T.keys.length, core: T.core, cov: T.coverage }; });
  t.check(tab.n > 1000 && tab.cov.sq > 95 && ['de', 'it', 'tr', 'es'].every((l) => tab.cov[l] > 25), `${tab.n} strings for translators; core interface (${tab.core}) covered: ${Object.entries(tab.cov).map(([l, v]) => `${l} ${v} %`).join(', ')}`);

  // ---- German: the shell translated, numbers and prices in German format
  await t.app(() => { sessionStorage.setItem('walkthrough-keep', '1'); localStorage.setItem('profin-lang', 'de'); });
  await P.reload({ waitUntil: 'load' });
  await P.waitForFunction(() => window.app?.viewer, null, { timeout: 60000 });
  await P.evaluate(async () => { await new Promise((r) => setTimeout(r, 400)); app.closeModal(); app.generate({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true }); await new Promise((r) => setTimeout(r, 800)); app.refreshPrice?.(); });
  await P.waitForTimeout(500);
  const de = await P.evaluate(() => ({ lang: document.documentElement.lang, undo: document.querySelector('[data-cmd="undo"]').getAttribute('title'), aria: document.querySelector('[data-cmd="undo"]').getAttribute('aria-label'), tab: document.querySelector('[data-tab="materials"]').textContent.trim(), pill: document.querySelector('#status-price')?.textContent || '' }));
  t.check(de.lang === 'de' && de.undo === 'Rückgängig' && de.aria === 'Rückgängig' && de.tab === 'Materialien', `German: titles, names and tabs (${de.undo}, ${de.tab})`);
  t.check(/^\d{1,3}(\.\d{3})+\s€$/.test(de.pill.trim()), `prices in the German format ("${de.pill.trim()}")`);
  await t.app(() => { localStorage.setItem('profin-lang', 'en'); sessionStorage.removeItem('walkthrough-keep'); });
}
