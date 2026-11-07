// Roadmap item 18: site survey on a tablet — corners by touch, laser lengths, marks on the walls, a photo, Build room.
export const name = 'Item 18 · site survey on a tablet';

export default async function (t) {
  // the geometry
  const g = await t.app(async () => {
    const S = await import('./js/modules/survey.js');
    let C = [[0, 0], [3400, 0], [3400, -2900], [0, -2900]];
    C = S.setLength(C, 0, 3600); C = S.setLength(C, 1, 3000); C = S.setLength(C, 2, 3600);
    const ccw = S.roomFromSurvey({ corners: [[0, 0], [0, -3000], [3600, -3000], [3600, 0]], walls: [{ items: [{ type: 'socket', at: 500, w: 80, h: 80, z: 1100 }] }, { items: [] }, { items: [] }, { items: [] }] });
    return { C, snap: S.snapCorner([1012, -37], [0, 0]), cw: S.area(ccw.walls.map((w) => w.a)) < 0, flipped: ccw.flipped, sock: ccw.services[0], sockWall: ccw.walls.findIndex((w) => w.id === ccw.services[0].wall) };
  });
  t.check(g.C.join(' ') === '0,0 3600,0 3600,-3000 0,-3000', `typed lengths move the corners after them (${g.C.map((c) => `(${c})`).join(' ')})`);
  t.check(g.snap.join() === '1000,0', 'a tap is snapped to the grid and to a square angle');
  t.check(g.flipped && g.cw && g.sock.at === 2420, `a room drawn the other way round is turned clockwise, marks kept on their wall (socket at ${g.sock.at} mm from the new start)`);

  // ---- on a tablet: touch, a portrait-ish screen
  const ctx = await t.page.context().browser().newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: false });
  const P = await ctx.newPage();
  try {
    await P.addInitScript(() => { try { localStorage.setItem('profin-tour-done', '1'); } catch { /* storage off */ } });
    await P.route(/polyhaven\.(com|org)/, (r) => r.fulfill({ status: 404, body: '' }));
    await P.goto(t.page.url());
    await P.waitForFunction(() => window.app?.viewer, null, { timeout: 60000 });
    await P.evaluate(async () => { await new Promise((r) => setTimeout(r, 400)); app.closeModal(); app.cmd('site-survey'); });
    await P.waitForSelector('.sv-svg');
    // corners: model mm → screen, tapped with the touchscreen
    const tap = async (x, y) => { const p = await P.evaluate(([x, y]) => { const s = document.querySelector('.sv-svg'), pt = s.createSVGPoint(); pt.x = x; pt.y = -y; const q = pt.matrixTransform(s.getScreenCTM()); return [q.x, q.y]; }, [x, y]); await P.touchscreen.tap(p[0], p[1]); };
    for (const [x, y] of [[0, 0], [3380, 30], [3410, -2880], [20, -2910]]) await tap(x, y);
    const drawn = await P.evaluate(() => document.querySelector('.sv-side').textContent);
    t.check(/4 corners/.test(drawn), 'four corners tapped with a finger');
    await tap(30, 20); // the first corner again: closed
    await P.waitForSelector('[data-sv-len]');
    // the laser lengths
    await P.fill('[data-sv-len]', '3600'); await P.press('[data-sv-len]', 'Tab');
    await P.click('[data-sv-pick="1"]'); await P.fill('[data-sv-len]', '3000'); await P.press('[data-sv-len]', 'Tab');
    await P.click('[data-sv-pick="2"]'); await P.fill('[data-sv-len]', '3600'); await P.press('[data-sv-len]', 'Tab');
    await P.click('[data-sv-pick="3"]'); await P.fill('[data-sv-len]', '3000'); await P.press('[data-sv-len]', 'Tab');
    const close = await P.evaluate(() => document.querySelector('.sv-side .hint').textContent);
    t.check(/closes ✓/.test(close), `the closing wall checks the sketch ("${close.trim()}")`);
    // marks on wall 2 (the far wall): a window, a socket and the water pipe; a photo of it
    await P.click('[data-sv-pick="1"]');
    await P.click('[data-sv-add="window"]'); await P.click('[data-sv-add="socket"]'); await P.click('[data-sv-add="water"]');
    await P.fill('[data-sv-it="0"][data-f="at"]', '1200'); await P.press('[data-sv-it="0"][data-f="at"]', 'Tab');
    await P.fill('[data-sv-it="1"][data-f="at"]', '400'); await P.press('[data-sv-it="1"][data-f="at"]', 'Tab');
    const png = await P.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 64, height: 48 }); const g = c.getContext('2d'); g.fillStyle = '#c96'; g.fillRect(0, 0, 64, 48); return c.toDataURL('image/png').split(',')[1]; });
    await P.setInputFiles('[data-sv-photo]', { name: 'wall2.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await P.waitForSelector('.sv-img');
    t.check(true, 'windows, sockets, pipes and a photo are marked on the wall');
    if (process.env.SHOTS) await P.screenshot({ path: `${process.env.SHOTS}/survey.png` });
    await P.click('[data-sv="build"]');
    const built = await P.evaluate(() => {
      const R = app.model.room, L = (w) => Math.round(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]));
      const json = app.model.toJSON(), photo = R.survey.walls[1].photo;
      return { lens: R.walls.map(L), ccw: R.walls.reduce((s, w) => s + w.a[0] * w.b[1] - w.b[0] * w.a[1], 0) > 0, open: R.openings.map((o) => `${o.type}@${o.at}`), services: R.services.map((s) => `${s.type}@${s.at}`), survey: !!R.survey, photoSaved: !!json.assets?.[photo], prims: app.viewer.roomGroup.children.filter((c) => c.userData.room === 'Service').length, undo: app.model.lastOp()?.name };
    });
    t.check(built.lens.join(',') === '3600,3000,3600,3000' && !built.ccw, `Build room makes the walls from the laser lengths (${built.lens.join(', ')} mm, clockwise)`);
    t.check(built.open.length === 1 && built.services.length === 2 && built.prims >= 2, `with the window as an opening and the socket and pipe as services on the wall (${[...built.open, ...built.services].join(', ')})`);
    t.check(built.survey && built.photoSaved && built.undo === 'Build room from survey', 'the survey stays with the project (its photo is saved with it), one undo step');
    // the installer opens it again
    await P.evaluate(() => app.cmd('site-survey'));
    await P.waitForSelector('[data-sv-pick="1"]');
    await P.click('[data-sv-pick="1"]');
    const again = await P.evaluate(() => ({ img: !!document.querySelector('.sv-img'), items: document.querySelectorAll('.sv-item').length }));
    t.check(again.img && again.items === 3, 'the installer opens the survey with its photos and marks');
  } finally { await ctx.close(); }
}
