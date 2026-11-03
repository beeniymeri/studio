// Front stack editor for built-in units: the vertical stack of doors / drawers / lift-ups / appliance rows
// (top → bottom in the panel, stored bottom → top in spec.zones). Per-row front heights with exactly one
// AUTO row taking the rest, locked rows, equalise drawers, presets, up to 12 rows; changes that would not
// fit (overflow) are refused. Handleless units get a channel switch per row and the visible gaps; drawer
// rows pick a box height class, door rows can hold inner drawers. Drawer box system: wooden box or metal
// system (only the base is cut).

import { register, REGISTRY } from '../core/registry.js';
import { frontLayout, metalDrawers, boxHeight, BOX_HEIGHTS, PROFILES, leafSpans } from '../core/cabinet.js';
import { RUNNERS } from '../data/hardware.js';
import { FINISHES } from '../core/materials.js';

const MAX_ROWS = 12;
const builtIn = (s) => !REGISTRY.cabinetTypes[s.type] && s.type !== 'cornerL';
const r05 = (v) => Math.round(v * 2) / 2;
const toast = (m) => globalThis.app?.toast?.(m);
const KINDS = [['drawer', 'Drawer'], ['door', 'Door'], ['glass', 'Glass door'], ['flap', 'Lift-up'], ['appliance', 'Appliance']];
const CLASSES = [['', 'auto'], ['low', 'low'], ['mid', 'medium'], ['high', 'high'], ['tall', 'tall'], ['deep', 'deep']];
const METALS = Object.entries(FINISHES).filter(([, f]) => f.group === 'Metals').map(([k, f]) => [k, f.name]);

/** Give every AUTO row except `keep` its current computed height. */
function fixAutos(s, keep = -1) {
  const L = frontLayout(s);
  s.zones.forEach((z, i) => { if (!z.h && i !== keep) z.h = r05(L.rows[i].h); });
}
/** Run an edit; refuse it (and restore) when it overflows more than before, breaks the row limit or a height. */
function guarded(s, fn) {
  s.zones ||= [];
  const before = JSON.stringify(s.zones), was = frontLayout(s).overflow;
  fn(s);
  const L = frontLayout(s);
  const err = s.zones.length > MAX_ROWS ? `At most ${MAX_ROWS} fronts in one unit.`
    : s.zones.some((z) => z.h && z.h < 10) ? 'A front must be at least 10 mm high.'
      : L.overflow > was + 0.5 ? `That does not fit: ${L.overflow} mm too tall. Reduce another front first.` : '';
  if (err) { s.zones = JSON.parse(before); toast(err); }
}
const presetZones = (k) => ({
  '1d': [{ kind: 'door', n: 1, h: null }],
  '1dr1d': [{ kind: 'door', n: 1, h: null }, { kind: 'drawer', n: 1, h: 140 }],
  '2dr1d': [{ kind: 'door', n: 1, h: null }, { kind: 'drawer', n: 1, h: 180 }, { kind: 'drawer', n: 1, h: 140 }],
  '2dr': [{ kind: 'drawer', n: 1, h: null }, { kind: 'drawer', n: 1, h: null }],
  '3dr': [{ kind: 'drawer', n: 1, h: null }, { kind: 'drawer', n: 1, h: null }, { kind: 'drawer', n: 1, h: null }],
  '4dr': [{ kind: 'drawer', n: 1, h: null }, { kind: 'drawer', n: 1, h: null }, { kind: 'drawer', n: 1, h: null }, { kind: 'drawer', n: 1, h: null }],
  'hl2dr1d': [{ kind: 'door', n: 1, h: null, ch: true }, { kind: 'drawer', n: 1, h: 160, ch: false }, { kind: 'drawer', n: 1, h: 160, ch: true }],
}[k]);
export const STACK_PRESETS = [['1d', 'One door'], ['1dr1d', 'Drawer + door'], ['2dr1d', '2 drawers + door'], ['2dr', '2 equal drawers'], ['3dr', '3 equal drawers'], ['4dr', '4 equal drawers'], ['hl2dr1d', '2 drawers + door, channels']];

export const ACT = {
  dsKind: (s, i, v) => guarded(s, () => { const z = s.zones[+i]; z.kind = v; if (v === 'appliance') Object.assign(z, { app: z.app || 'oven', h: z.h || 595, n: 1 }); if (v === 'drawer' && (z.n || 1) > 2) z.n = 2; }),
  dsN: (s, i, v) => guarded(s, () => { const z = s.zones[+i]; z.n = Math.max(1, Math.min(z.kind === 'drawer' ? 4 : 6, Number(v) || 1)); if (z.n < 2) delete z.widths; }),
  // door widths of a row, left → right ("300, 297"): the last door takes the rest; a list that does not fit is refused
  dsW: (s, i, v) => {
    const z = s.zones[+i], list = String(v || '').split(/[;,s]+/).map(Number).filter((x) => x > 0);
    const before = z.widths;
    if (list.length) z.widths = list; else delete z.widths;
    const r = frontLayout(s).rows[+i], err = r && leafSpans(r).err;
    if (err) { if (before) z.widths = before; else delete z.widths; toast(err); }
  },
  dsH: (s, i, v) => guarded(s, () => { const z = s.zones[+i]; if (!v) { fixAutos(s, +i); z.h = null; } else z.h = r05(Number(v)); }),
  dsAuto: (s, i) => guarded(s, () => { fixAutos(s, +i); s.zones[+i].h = null; }),
  dsLock: (s, i, v) => { const z = s.zones[+i]; if (v) { if (!z.h) fixAutos(s); z.lock = true; } else delete z.lock; },
  dsCh: (s, i, v) => guarded(s, () => { s.zones[+i].ch = !!v; }),
  dsBox: (s, i, v) => { const z = s.zones[+i]; if (v) z.box = v; else delete z.box; },
  dsInner: (s, i, v) => { const z = s.zones[+i]; const n = Math.max(0, Math.min(8, Math.round(Number(v) || 0))); if (n) z.innerDrawers = n; else { delete z.innerDrawers; delete z.innerH; } },
  dsInnerH: (s, i, v) => { const z = s.zones[+i]; if (Number(v) > 0) z.innerH = Math.max(60, Math.min(400, Number(v))); else delete z.innerH; },
  dsSplit: (s, i, v) => guarded(s, () => {
    const n = Math.max(2, Math.min(12, Number(v) || 0)), k = +i, L = frontLayout(s), r = L.rows[k], gp = L.hl ? L.gMid : L.g.between;
    if (!(n >= 2) || !r) return;
    const each = r05((r.h - (n - 1) * gp) / n), rows = Array.from({ length: n }, (_, j) => ({ kind: 'drawer', n: 1, h: j === 0 && !s.zones[k].h ? null : each }));
    if (s.zones[k].h) rows[0].h = r05(r.h - (n - 1) * (each + gp)); // the bottom drawer absorbs the rounding
    s.zones.splice(k, 1, ...rows);
  }),
  dsUp: (s, i) => guarded(s, () => { const k = +i; if (k < s.zones.length - 1) [s.zones[k], s.zones[k + 1]] = [s.zones[k + 1], s.zones[k]]; }),
  dsDown: (s, i) => guarded(s, () => { const k = +i; if (k > 0) [s.zones[k], s.zones[k - 1]] = [s.zones[k - 1], s.zones[k]]; }),
  dsDel: (s, i) => guarded(s, () => {
    const [z] = s.zones.splice(+i, 1);
    if (z && !z.h && s.zones.length && !s.zones.some((x) => !x.h)) s.zones[0].h = null; // the AUTO row went: the bottom row takes the rest
  }),
  dsAdd: (s, kind) => guarded(s, () => { s.zones.push(kind === 'door' ? { kind: 'door', n: 1, h: 300 } : { kind: 'drawer', n: 1, h: 140 }); }),
  dsEq: (s) => guarded(s, () => {
    const L = frontLayout(s), idx = L.rows.filter((r) => r.kind === 'drawer' && !r.lock).map((r) => r.idx);
    if (idx.length < 2) return toast('Nothing to equalise: add two or more unlocked drawers.');
    const each = r05(idx.reduce((a, i) => a + L.rows[i].h, 0) / idx.length);
    for (const i of idx) if (s.zones[i].h) s.zones[i].h = each;
  }),
  dsLastAuto: (s) => guarded(s, () => { if (!s.zones.length) return; fixAutos(s, 0); s.zones[0].h = null; }),
  dsPreset: (s, a, v) => {
    const z = presetZones(v);
    if (!z) return;
    guarded(s, () => {
      s.zones = JSON.parse(JSON.stringify(z));
      if (/^\d+dr$/.test(v)) fixAutos(s, 0); // equal drawers: the bottom one stays AUTO
      if (v === 'hl2dr1d') s.handleless = { ...s.handleless, on: true };
    });
  },
  dsChAll: (s, a) => guarded(s, () => { for (const z of s.zones) z.ch = a === 'on'; }),
  dsChAuto: (s) => guarded(s, () => { for (const z of s.zones) delete z.ch; }),
};

register.inspector({
  id: 'front-stack', title: 'Front stack editor', applies: builtIn, actions: ACT,
  html(s, { opt, sel, num, S }) {
    const L = frontLayout(s), zones = s.zones || [], hl = !!s.handleless?.on, metal = metalDrawers(s);
    const autos = zones.filter((z) => !z.h).length;
    let h = `<div class="ds-head"><span>#</span><span>Type</span><span title="Fronts side by side">×</span><span>Height</span><span title="This row takes the rest of the height">AUTO</span><span title="Locked rows keep their height when you equalise">🔒</span>${hl ? '<span title="Handleless channel above this row">Ch</span>' : '<span></span>'}<span></span></div>`;
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i], r = L.rows[i], m = (a) => `data-mact="${a}" data-marg="${i}"`;
      h += `<div class="ds-row"><span class="ds-n">${zones.length - i}</span>
        <select ${m('dsKind')}>${KINDS.map(([k, l]) => opt(k, l, z.kind)).join('')}</select>
        <input type="number" ${m('dsN')} value="${z.n || 1}" min="1" max="${z.kind === 'drawer' ? 4 : 6}" title="Fronts side by side"/>
        <input type="number" ${m('dsH')} value="${z.h ?? ''}" placeholder="${Math.round(r.h * 10) / 10}" min="10" step="0.5" title="Front height (empty = AUTO)"/>
        <input type="radio" name="ds-auto" ${m('dsAuto')} ${!z.h ? 'checked' : ''} title="AUTO: takes the rest of the height"/>
        <input type="checkbox" ${m('dsLock')} ${z.lock ? 'checked' : ''} title="Lock this height"/>
        ${hl ? `<input type="checkbox" ${m('dsCh')} ${(i === zones.length - 1 ? L.topCh : L.rows[i + 1]?.chBelow) ? 'checked' : ''} title="Channel above this row"/>` : '<span></span>'}
        <span class="ds-btns"><button class="icon-btn" ${m('dsUp')} title="Move up">↑</button><button class="icon-btn" ${m('dsDown')} title="Move down">↓</button><button class="icon-btn" ${m('dsDel')} title="Remove">✕</button></span></div>`;
      if (z.kind === 'drawer') {
        const bh = boxHeight(metal, z.box || s.drawerBox?.height, r.h);
        h += `<div class="ds-sub"><span>Box</span><select ${m('dsBox')}>${CLASSES.map(([k, l]) => opt(k, l, z.box || '')).join('')}</select><span class="hint">${Math.round(bh)} mm sides</span></div>`;
      } else if (z.kind === 'door' || z.kind === 'glass') {
        if ((z.n || 1) > 1) h += `<div class="ds-sub"><span>Door widths</span><input ${m('dsW')} value="${(z.widths || []).join(', ')}" placeholder="equal · ${r.spans.map(([a, b]) => Math.round((b - a) * 10) / 10).join(', ')}" title="Widths left → right in mm, separated by commas; the last door takes the rest"/></div>`;
        h += `<div class="ds-sub"><span>Inner drawers</span><input type="number" ${m('dsInner')} value="${z.innerDrawers || ''}" min="0" max="8" placeholder="0"/>${z.innerDrawers ? `<input type="number" ${m('dsInnerH')} value="${z.innerH || ''}" placeholder="140" min="60" max="400" title="Inner drawer front height"/>` : `<select ${m('dsSplit')} title="Turn this front into drawers"><option value="">Split into drawers…</option>${[2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n} drawers</option>`).join('')}</select>`}</div>`;
      }
    }
    if (!zones.length) h += '<p class="hint">No fronts — open shelving.</p>';
    const used = Math.round((L.fixed + L.rowsGap) * 10) / 10;
    h += `<p class="hint">Space for fronts ${Math.round((L.fz1 - L.fz0) * 10) / 10} mm · fixed + gaps ${used} mm${L.flex ? ` · AUTO ${Math.round(L.flexH * 10) / 10} mm` : ''}${L.free ? ` · ${L.free} mm left free at the top` : ''}</p>`;
    if (L.overflow > 0.5) h += `<p class="hint warn">⚠ The fronts are ${L.overflow} mm too tall.</p>`;
    if (autos > 1) h += `<p class="hint">${autos} AUTO rows share the rest — tick AUTO on one row to keep a single AUTO row.</p>`;
    h += `<div class="btn-row"><button class="btn" data-mact="dsAdd" data-marg="drawer">+ Drawer</button><button class="btn" data-mact="dsAdd" data-marg="door">+ Door</button><button class="btn" data-mact="dsEq" title="Split the unlocked drawers' height evenly">☰ Equalise drawers</button><button class="btn" data-mact="dsLastAuto">Bottom row = AUTO</button></div>
      <div class="fields one"><label class="f"><span>Preset</span><select data-mact="dsPreset"><option value="">Choose a layout…</option>${STACK_PRESETS.map(([k, l]) => opt(k, l, '')).join('')}</select></label></div>`;
    if (hl) {
      const pr = PROFILES[s.handleless.profile || 0] || PROFILES[0];
      h += `<div class="fields">${num(S('handleless.gapTop'), 'Top visible gap', s.handleless.gapTop ?? '', `placeholder="${pr.gap}" step="0.5"`)}${num(S('handleless.gapMid'), 'Mid visible gap', s.handleless.gapMid ?? '', `placeholder="${pr.mid}" step="0.5"`)}</div>
        <div class="btn-row"><button class="btn" data-mact="dsChAll" data-marg="on">Channel on every row</button><button class="btn" data-mact="dsChAll" data-marg="off">No mid channels</button><button class="btn" data-mact="dsChAuto">Channels automatic</button></div>
        <p class="hint">Each channel notches both sides and sets rails and fixed shelves back; switching a channel off removes its profile and its notch.</p>`;
    }
    const DB = s.drawerBox || {}, sys = RUNNERS.find((x) => x.code === s.runner);
    h += `<div class="fields">${sel(S('drawerBox.mode'), 'Drawer boxes', DB.mode || 'auto', [['auto', `From the runner (${metal ? 'metal' : 'wooden'})`], ['wood', 'Wooden box'], ['metal', 'Metal system']], 'span')}
      ${sel(S('drawerBox.height'), 'Box height', DB.height || 'auto', [['auto', 'auto'], ...Object.keys(BOX_HEIGHTS[metal ? 'metal' : 'wood']).map((k) => [k, `${CLASSES.find((c) => c[0] === k)[1]} · ${BOX_HEIGHTS[metal ? 'metal' : 'wood'][k]} mm`])])}
      ${metal ? sel(S('drawerBox.finish'), 'System finish', DB.finish || 'M-ALU', METALS) + num(S('drawerBox.widthDed'), 'Base width deduction', DB.widthDed ?? '', `placeholder="${sys?.sideClear ?? 42}"`) + num(S('drawerBox.depthDed'), 'Base depth deduction', DB.depthDed ?? '', `placeholder="${sys?.depthDed ?? 20}"`) : ''}</div>
      <p class="hint">${metal ? 'Metal systems: only the drawer base goes to the cut list and nesting; sides and back come with the system.' : 'Wooden boxes: sides, back, inner front and base are cut; runners are listed as pairs.'}</p>`;
    return h;
  },
});

if (typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = `.ds-head, .ds-row { display: grid; grid-template-columns: 16px 1fr 34px 62px 22px 22px 22px auto; gap: 3px; align-items: center; margin: 2px 0; }
    .ds-head { font-size: 10.5px; color: var(--muted); } .ds-row input[type=number], .ds-row select, .ds-sub input, .ds-sub select { min-width: 0; width: 100%; }
    .ds-n { font-size: 11px; color: var(--muted); } .ds-btns { display: flex; } .ds-sub { display: grid; grid-template-columns: 90px 70px 1fr; gap: 3px; align-items: center; margin: 0 0 4px 19px; font-size: 11px; color: var(--muted); }
    .ds-sub .hint { margin: 0; } .hint.warn { color: var(--danger, #c0392b); }`;
  document.head.appendChild(st);
}

register.sq({
  'Door widths': 'Gjerësitë e dyerve', equal: 'të barabarta', 'Widths left → right in mm, separated by commas; the last door takes the rest': 'Gjerësitë nga e majta në të djathtë në mm, të ndara me presje; dera e fundit merr pjesën e mbetur',
  'Front stack editor': 'Redaktori i fronteve', Type: 'Lloji', 'Height': 'Lartësia', 'Drawer': 'Sirtar', 'Door': 'Derë', 'Glass door': 'Derë xhami', 'Lift-up': 'Ngritëse', 'Appliance': 'Pajisje',
  'Fronts side by side': 'Frontet krah për krah', 'Front height (empty = AUTO)': 'Lartësia e frontit (bosh = AUTO)', 'AUTO: takes the rest of the height': 'AUTO: merr pjesën e mbetur të lartësisë',
  'Lock this height': 'Kyç këtë lartësi', 'Channel above this row': 'Kanal mbi këtë rresht', 'Move up': 'Lëviz lart', 'Move down': 'Lëviz poshtë', 'Remove': 'Hiq',
  'This row takes the rest of the height': 'Ky rresht merr pjesën e mbetur', 'Locked rows keep their height when you equalise': 'Rreshtat e kyçur e mbajnë lartësinë kur barazon',
  'Handleless channel above this row': 'Kanal pa doreza mbi këtë rresht', 'Box': 'Kutia', 'Inner drawers': 'Sirtarë të brendshëm', 'Inner drawer front height': 'Lartësia e frontit të sirtarit të brendshëm',
  'No fronts — open shelving.': 'Pa fronte — rafte të hapura.', '+ Drawer': '+ Sirtar', '+ Door': '+ Derë', '☰ Equalise drawers': '☰ Barazo sirtarët', 'Bottom row = AUTO': 'Rreshti i poshtëm = AUTO',
  "Split the unlocked drawers' height evenly": 'Ndaje njëlloj lartësinë e sirtarëve të pakyçur', 'Preset': 'Paracaktim', 'Choose a layout…': 'Zgjidh një ndarje…',
  'One door': 'Një derë', 'Drawer + door': 'Sirtar + derë', '2 drawers + door': '2 sirtarë + derë', '2 equal drawers': '2 sirtarë të barabartë', '3 equal drawers': '3 sirtarë të barabartë', '4 equal drawers': '4 sirtarë të barabartë',
  '2 drawers + door, channels': '2 sirtarë + derë, me kanale', 'Top visible gap': 'Fuga e dukshme sipër', 'Mid visible gap': 'Fuga e dukshme në mes',
  'Channel on every row': 'Kanal në çdo rresht', 'No mid channels': 'Pa kanale në mes', 'Channels automatic': 'Kanalet automatike',
  'Each channel notches both sides and sets rails and fixed shelves back; switching a channel off removes its profile and its notch.': 'Çdo kanal pret të dyja anësoret dhe tërheq traversat e raftet fikse; çaktivizimi i kanalit heq profilin dhe prerjen e tij.',
  'Drawer boxes': 'Kutitë e sirtarëve', 'Wooden box': 'Kuti druri', 'Metal system': 'Sistem metalik', 'Box height': 'Lartësia e kutisë', 'System finish': 'Përfundimi i sistemit',
  'Base width deduction': 'Zbritja e gjerësisë së fundit', 'Base depth deduction': 'Zbritja e thellësisë së fundit', low: 'e ulët', medium: 'mesatare', high: 'e lartë', tall: 'shumë e lartë', deep: 'e thellë',
  'Metal systems: only the drawer base goes to the cut list and nesting; sides and back come with the system.': 'Sistemet metalike: vetëm fundi i sirtarit shkon në listën e prerjes dhe optimizim; anësoret dhe shpina vijnë me sistemin.',
  'Wooden boxes: sides, back, inner front and base are cut; runners are listed as pairs.': 'Kutitë prej druri: priten anësoret, shpina, fronti i brendshëm dhe fundi; shinat listohen në çifte.',
  'Split into drawers…': 'Ndaje në sirtarë…', 'Turn this front into drawers': 'Ktheje këtë front në sirtarë', '2 drawers': '2 sirtarë', '3 drawers': '3 sirtarë', '4 drawers': '4 sirtarë', '5 drawers': '5 sirtarë', '6 drawers': '6 sirtarë',
  'At most 12 fronts in one unit.': 'Më së shumti 12 fronte në një element.', 'A front must be at least 10 mm high.': 'Një front duhet të jetë të paktën 10 mm i lartë.',
  'Nothing to equalise: add two or more unlocked drawers.': 'Asgjë për të barazuar: shto dy ose më shumë sirtarë të pakyçur.',
});
