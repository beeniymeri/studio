// Standards profiles per country (roadmap item 38), the studio side: Scene ▸ Standard picks the room's profile
// (js/core/standards.js). Switching re-derives every unit that still carries the old profile's values (carcass height,
// plinth, gaps), moves wall units that sit on the old band, the band itself and what stands on the worktops, in one
// step; worktops follow their units. Tools ▸ Re-apply standard forces the profile's values onto the selected units
// (or all) for the ones changed by hand. "Custom" starts from the current profile and keeps its own values in the room.
import { register, REGISTRY } from '../core/registry.js';
import { STANDARDS, standard, setActiveStandard, applyStandard } from '../core/standards.js';
import { getLang } from '../ui/i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tx = (s, vars = {}) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const clone = (o) => JSON.parse(JSON.stringify(o));
const profileOf = (room, code = room.standard || 'GEN') => (code === 'CUSTOM' && room.standardCustom ? room.standardCustom : STANDARDS[code] || STANDARDS.GEN);

/** Move the model from its current profile to `to` (a code, or 'CUSTOM' with `custom` values), as one step. */
export function setStandard(app, code, custom = null) {
  const M = app.model, R = M.room, fromCode = R.standard || 'GEN', from = profileOf(R);
  const to = code === 'CUSTOM' ? { ...clone(from), ...(custom || R.standardCustom || {}), label: 'Custom' } : STANDARDS[code];
  if (!to) return null;
  const dBase = to.plinth + to.baseH - (from.plinth + from.baseH), dBand = to.wallBottom - from.wallBottom;
  let units = 0;
  M.op(`Standard: ${to.label}`, () => {
    M.updateRoom((r) => {
      r.standard = code;
      if (code === 'CUSTOM') r.standardCustom = clone(to);
      if (r.wallBand && Math.abs(r.wallBand.bottom - from.wallBottom) < 1) r.wallBand = { bottom: to.wallBottom, top: r.wallBand.top + dBand };
    });
    setActiveStandard(code, code === 'CUSTOM' ? to : null);
    for (const d of M.definitions.values()) {
      if (d.kind !== 'cabinet') continue;
      const own = d.spec.std && d.spec.std !== fromCode ? profileOf(R, d.spec.std) : from;
      const ch = applyStandard(d.spec, own, to);
      d.spec.std = code;
      if (ch.length) { units++; M.updateDefinition(d.id, () => {}); }
    }
    for (const i of M.instances.values()) {
      const d = M.definitions.get(i.defId);
      if (!d) continue;
      if (d.kind === 'cabinet' && d.spec.type === 'wall' && dBand && Math.abs(i.pos[2] - from.wallBottom) < 1) M.updateInstance(i.id, (x) => { x.pos = [x.pos[0], x.pos[1], to.wallBottom]; });
      // sinks, hobs, taps and decor standing on the worktops move with them
      else if (dBase && d.kind === 'accessory' && i.pos[2] >= from.plinth + from.baseH - 5 && i.pos[2] <= from.plinth + from.baseH + 80) M.updateInstance(i.id, (x) => { x.pos = [x.pos[0], x.pos[1], x.pos[2] + dBase]; });
    }
  });
  return { units, to };
}

/** Force the profile's values onto the selected cabinets (or all of them). */
export function reapplyStandard(app) {
  const M = app.model, to = profileOf(M.room), sel = M.selected().map((i) => M.definitions.get(i.defId)).filter((d) => d?.kind === 'cabinet');
  const defs = sel.length ? [...new Set(sel)] : [...M.definitions.values()].filter((d) => d.kind === 'cabinet');
  let n = 0;
  M.op(`Re-apply standard: ${to.label}`, () => { for (const d of defs) { if (applyStandard(d.spec, to, to, { force: true }).length) n++; d.spec.std = M.room.standard || 'GEN'; M.updateDefinition(d.id, () => {}); } });
  return n;
}

function section(app) {
  const R = app.model.room, code = R.standard || 'GEN', P = profileOf(R);
  const opts = [...Object.entries(STANDARDS).map(([k, s]) => [k, s.label]), ['CUSTOM', 'Custom']];
  const num = (k, v) => `<input type="number" data-std-f="${k}" value="${v}" ${code === 'CUSTOM' ? '' : 'disabled'} step="5"/>`;
  return `<div class="fields"><label class="f span"><span>${tx('Standard')}</span><select data-std>${opts.map(([k, l]) => `<option value="${k}" ${k === code ? 'selected' : ''}>${esc(tx(l))}</option>`).join('')}</select></label>
    <label class="f"><span>${tx('Carcass height')}</span>${num('baseH', P.baseH)}</label><label class="f"><span>${tx('Plinth')}</span>${num('plinth', P.plinth)}</label>
    <label class="f"><span>${tx('Wall units from')}</span>${num('wallBottom', P.wallBottom)}</label><label class="f"><span>${tx('Gap between fronts')}</span>${num('gaps.between', P.gaps.between)}</label></div>
    <p class="hint">${tx('Worktop at {h} mm (30 mm top) · System 32: first hole {f} mm from the front, {p} mm pitch · drawer boxes: {d}.', { h: P.plinth + P.baseH + 30, f: P.system32.front, p: P.system32.pitch, d: tx(P.drawers === 'metal' ? 'metal' : 'wooden') })}</p>
    <div class="btn-row"><button class="btn sm" data-act="standard-reapply">${tx('Re-apply to units changed by hand')}</button></div>`;
}
register.inspector({ id: 'standard', title: 'Standard', kinds: ['scene'], applies: () => !!globalThis.app?.model, html: () => section(globalThis.app) });
register.command('standard-reapply', (app) => { const n = reapplyStandard(app); app.toast(tx('{n} units now follow {s}.', { n, s: tx(profileOf(app.model.room).label) })); }, { menu: 'tools', label: 'Re-apply standard', group: 'Room', desc: 'Give the selected units (or all) the heights and gaps of the room\'s standards profile' });

(REGISTRY.onStart ||= []).push((app) => {
  const M = app.model;
  const sync = () => setActiveStandard(M.room.standard || 'GEN', M.room.standard === 'CUSTOM' ? M.room.standardCustom : null);
  sync();
  M.on((type) => { if (type === 'reset' || type === 'room') sync(); });
  const root = document.getElementById('inspector');
  root?.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-std]')) { const r = setStandard(app, t.value); if (r) app.toast(tx('Standard: {s} · {n} units re-derived.', { s: tx(r.to.label), n: r.units })); return; }
    if (t.dataset.stdF && M.room.standard === 'CUSTOM') {
      const c = clone(profileOf(M.room)), k = t.dataset.stdF, v = Number(t.value);
      if (k.startsWith('gaps.')) c.gaps[k.slice(5)] = v; else c[k] = v;
      setStandard(app, 'CUSTOM', c);
    }
  });
});

register.sq({
  Standard: 'Standardi', 'Generic (PROFIN)': 'E përgjithshme (PROFIN)', 'Germany (DIN)': 'Gjermani (DIN)', 'United Kingdom': 'Mbretëria e Bashkuar', Italy: 'Itali', Turkey: 'Turqi', Custom: 'E personalizuar',
  'Carcass height': 'Lartësia e trupit', Plinth: 'Bazamenti', 'Wall units from': 'Elementet e varura nga', 'Gap between fronts': 'Hapësira midis fasadave',
  'Worktop at {h} mm (30 mm top) · System 32: first hole {f} mm from the front, {p} mm pitch · drawer boxes: {d}.': 'Pllaka e punës në {h} mm (pllakë 30 mm) · Sistemi 32: vrima e parë {f} mm nga para, hapi {p} mm · kutitë e sirtarëve: {d}.',
  metal: 'metalike', wooden: 'druri', 'Re-apply to units changed by hand': 'Zbato sërish te elementet e ndryshuara me dorë', 'Re-apply standard': 'Zbato sërish standardin',
  '{n} units now follow {s}.': '{n} elemente tani ndjekin {s}.', 'Standard: {s} · {n} units re-derived.': 'Standardi: {s} · {n} elemente u rillogaritën.',
  "Give the selected units (or all) the heights and gaps of the room's standards profile": 'Jepu elementeve të zgjedhura (ose të gjithave) lartësitë dhe hapësirat e standardit të dhomës',
});
