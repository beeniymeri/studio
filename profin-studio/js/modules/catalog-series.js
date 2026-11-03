// PROFIN catalogue series: generated families (width × height × front layout, handleless variants)
// for kitchens, glass units, furniture, functional units and lift-up systems. Names are composed in
// English with an Albanian twin registered for the interface translation.

import { register } from '../core/registry.js';
import { defaultSpec, DEFAULT_PROFILE } from '../core/cabinet.js';

const D = (n, h = null, x = {}) => ({ kind: 'door', n, h, ...x });
const F = (h = null, n = 1) => ({ kind: 'drawer', n, h });
const PO = () => ({ kind: 'drawer', n: 1, h: null, runner: false }); // pull-out front, runners come with the fitting
const G = (n, h = null, x = {}) => ({ kind: 'glass', n, h, ...x });
const P = (h = null, x = {}) => ({ kind: 'flap', n: 1, h, ...x });
const A = (app, h) => ({ kind: 'appliance', app, n: 1, h });
const O = (h) => ({ kind: 'open', n: 1, h });
const lv = (w) => (w <= 500 ? 1 : 2);
const range = (a, b, s) => Array.from({ length: Math.floor((b - a) / s) + 1 }, (_, i) => a + i * s);
const NOHANDLE = { code: 'none', finish: 'M-STEEL', orient: 'auto', inset: 40 };
const HL = { handleless: { on: true, profile: DEFAULT_PROFILE, finish: 'M-ALU' }, handle: NOHANDLE };
const furn = (o) => ({ topMode: 'full', topPlace: 'over', bottomMode: 'between', kickboard: false, ...o });
const ALU = { glass: 'alu', glassW: 40 }, FRAMELESS = { glass: 'frameless' };

// ---- front layouts: (w, h) → { s: code suffix, en, sq, zones, over }
const doorsN = (n) => (n === 1 ? ['1 door', '1 derë'] : [`${n} doors`, `${n} dyer`]);
const L = {
  doors: (w, h, n = lv(w)) => ({ s: `${n}D`, en: doorsN(n)[0], sq: doorsN(n)[1], zones: [D(n)] }),
  door1: () => L.doors(0, 0, 1),
  door2: () => L.doors(0, 0, 2),
  drawerDoors: (w, h, n = lv(w)) => ({ s: `DR${n}D`, en: `drawer + ${doorsN(n)[0]}`, sq: `sirtar + ${doorsN(n)[1]}`, zones: [D(n), F(150)], over: { shelves: 1 } }),
  dr2: () => ({ s: '2DR', en: '2 drawers', sq: '2 sirtarë', zones: [F(), F()], over: { shelves: 0 }, type: 'drawers' }),
  dr3: (w, h) => ({ s: '3DR', en: '3 drawers', sq: '3 sirtarë', zones: [F(), F(), F(Math.round(Math.min(180, h * 0.22)))], over: { shelves: 0 }, type: 'drawers' }),
  dr4: () => ({ s: '4DR', en: '4 drawers', sq: '4 sirtarë', zones: [F(), F(), F(), F()], over: { shelves: 0 }, type: 'drawers' }),
  open: (w, h) => ({ s: 'OP', en: 'open', sq: 'e hapur', zones: [], over: { shelves: Math.max(1, Math.round(h / 360) - 1) } }),
  lift: () => ({ s: 'LF', en: 'lift-up', sq: 'ngritëse', zones: [P()], over: { shelves: 0 } }),
  tall2: (w, h, n = lv(w)) => ({ s: `${n}D2`, en: `${doorsN(n)[0]}, two-part`, sq: `${doorsN(n)[1]}, me dy pjesë`, zones: [D(n), D(n, Math.round(h * 0.33))] }),
  tallFull: () => ({ s: 'FD', en: 'full-height door', sq: 'derë e plotë', zones: [D(1)] }),
  larder: () => ({ s: 'PO', en: 'larder pull-out', sq: 'qilar tërheqës', zones: [PO()], over: { shelves: 0, mechanisms: [{ code: 'MX-KESS-DISP', qty: 1 }] } }),
  sinkDoors: (w) => ({ ...L.doors(w), over: { shelves: 0 } }),
  sinkDrawers: () => ({ s: '2DR', en: '2 drawers (U-cut)', sq: '2 sirtarë (prerje U)', zones: [F(), F(200)], over: { shelves: 0 } }),
};

const out = [], sq = {};
const add = (cat, code, en, sqn, type, over) => {
  const spec = defaultSpec(type, over);
  out.push({ code, category: cat, name: en, type, spec, w: spec.w, h: spec.h, d: spec.d });
  sq[en] = sqn;
};
/** One unit of a series: label [en, sq], layout key, base overrides; stdH hides the height in the name. */
const unit = (cat, pre, label, type, w, h, lay, base = {}, stdH = null, args = []) => {
  const l = typeof lay === 'function' ? lay(w, h, ...args) : lay;
  const dims = h === stdH ? `${w}` : `${w}×${h}`;
  add(cat, `${pre}-${w}-${h}-${l.s}`, `${label[0]} ${dims} · ${l.en}`, `${label[1]} ${dims} · ${l.sq}`, l.type && type === 'base' ? l.type : type, { w, h, ...base, ...l.over, zones: l.zones });
};
const cats = [];
const cat = (en, sqn) => { cats.push(en); sq[en] = sqn; return en; };

// ---------------------------------------------------------------- kitchen
const KB = cat('Base series', 'Seria bazë');
for (const w of [150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000, 1050, 1100, 1150, 1200]) {
  const lays = w <= 250 ? [L.door1, L.open] : w <= 450 ? [L.door1, L.drawerDoors, L.dr2, L.dr3, L.open] : w <= 600 ? [L.door1, L.door2, L.drawerDoors, L.dr2, L.dr3, L.dr4, L.open] : [L.door2, L.drawerDoors, L.dr2, L.dr3, ...(w <= 1000 ? [L.dr4] : []), L.open];
  for (const lay of lays) unit(KB, 'KB', ['Base unit', 'Element bazë'], 'base', w, 720, lay, {}, 720);
}
for (const h of [680, 780]) for (const w of [300, 400, 450, 500, 600, 800, 900, 1000, 1200]) for (const lay of [L.doors, L.dr3]) unit(KB, 'KB', ['Base unit', 'Element bazë'], 'base', w, h, lay, {}, 720);

const KW = cat('Wall series', 'Seria e murit');
for (const h of [360, 450, 576, 720, 900, 1200]) for (const w of [200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1100, 1200]) {
  const lays = h <= 450 ? [L.doors, ...(w >= 400 ? [L.lift] : []), L.open] : h <= 900 ? [L.doors, L.open] : [L.doors];
  for (const lay of lays) unit(KW, 'KW', ['Wall unit', 'Element muri'], 'wall', w, h, lay, { shelves: h >= 720 ? 2 : h >= 576 ? 1 : 0 });
}

const KT = cat('Tall series', 'Seria e kolonave');
for (const h of [1800, 2000, 2100, 2200, 2400]) for (const w of [300, 400, 450, 500, 600, 700, 800, 900, 1000, 1200]) {
  const lays = [L.tall2, ...(w <= 600 ? [L.tallFull] : []), ...(w >= 300 && w <= 600 && h <= 2200 ? [L.larder] : [])];
  for (const lay of lays) unit(KT, 'KT', ['Tall unit', 'Kolonë'], 'tall', w, h, lay, { shelves: 4 });
}

const KS = cat('Sink series', 'Seria e lavamanëve');
for (const w of [450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000, 1100, 1200]) for (const lay of [L.sinkDoors, L.sinkDrawers]) unit(KS, 'KS', ['Sink unit', 'Lavaman'], 'sink', w, 720, lay, {}, 720);

const KA = cat('Appliance housings', 'Strehime pajisjesh');
const app = (code, en, sqn, type, over) => add(KA, code, en, sqn, type, { shelves: 0, ...over });
app('KA-FR-600-2100-2D', 'Fridge-freezer housing 600×2100 · 2 doors', 'Strehë frigoriferi kombi 600×2100 · 2 dyer', 'tall', { w: 600, h: 2100, zones: [D(1, 1150, { shelves: 0, inner: 'fridge' }), D(1, null, { shelves: 0, inner: 'fridge' })] });
app('KA-FR-600-2068-2D', 'Fridge-freezer housing 600×2068 · 2 doors', 'Strehë frigoriferi kombi 600×2068 · 2 dyer', 'tall', { w: 600, h: 2068, d: 572, zones: [D(1, 1130, { shelves: 0, inner: 'fridge' }), D(1, null, { shelves: 0, inner: 'fridge' })] });
app('KA-FR-600-2100-1D', 'Fridge housing 600×2100 · 1 door', 'Strehë frigoriferi 600×2100 · 1 derë', 'tall', { w: 600, h: 2100, zones: [D(1, 1780, { shelves: 0, inner: 'fridge' }), D(1)] });
app('KA-FR-600-2100-3D', 'Fridge-freezer housing 600×2100 · 3 doors', 'Strehë frigoriferi 600×2100 · 3 dyer', 'tall', { w: 600, h: 2100, zones: [D(1, 700, { shelves: 0, inner: 'fridge' }), D(1, 1070, { shelves: 0, inner: 'fridge' }), D(1)] });
app('KA-FR-600-720-1D', 'Under-counter fridge 600 · 1 door', 'Frigorifer nën banak 600 · 1 derë', 'base', { w: 600, bottomMode: 'under', zones: [D(1, null, { shelves: 0, inner: 'fridge' })] });
for (const w of [450]) app(`KA-DW-${w}-720`, `Dishwasher front ${w}`, `Front pjatalarëse ${w}`, 'base', { w, bottomMode: 'under', zones: [D(1, null, { inner: 'dishwasher' })] });
app('KA-OV-600-720-DR', 'Oven base 600 · drawer', 'Bazë furre 600 · sirtar', 'oven', { w: 600, zones: [F(), A('oven', 595)] });
for (const h of [2000, 2100, 2200]) {
  app(`KA-OT-600-${h}`, `Oven tower 600×${h} · oven + drawers`, `Kolonë furre 600×${h} · furrë + sirtarë`, 'tall', { w: 600, h, zones: [F(), F(), A('oven', 595), D(1)] });
  app(`KA-OM-600-${h}`, `Oven tower 600×${h} · oven + microwave`, `Kolonë furre 600×${h} · furrë + mikrovalë`, 'tall', { w: 600, h, zones: [D(1, Math.round(h * 0.33)), A('oven', 595), A('micro', 380), D(1)] });
  app(`KA-MW38-600-${h}`, `Microwave tower 600×${h} · 38 cm niche`, `Kolonë mikrovale 600×${h} · kamare 38 cm`, 'tall', { w: 600, h, zones: [D(1, Math.round(h * 0.4)), A('micro', 380), D(1)] });
  app(`KA-MW45-600-${h}`, `Compact appliance tower 600×${h} · 45 cm niche`, `Kolonë kompakte 600×${h} · kamare 45 cm`, 'tall', { w: 600, h, zones: [D(1, Math.round(h * 0.4)), A('micro', 455), D(1)] });
}
app('KA-OMW-600-2100', 'Oven tower 600×2100 · oven + microwave + warming drawer', 'Kolonë 600×2100 · furrë + mikrovalë + sirtar ngrohës', 'tall', { w: 600, h: 2100, zones: [D(1, 560), A('warmer', 140), A('oven', 595), A('micro', 380), D(1)] });
app('KA-CF-600-2100', 'Coffee machine tower 600×2100', 'Kolonë makine kafeje 600×2100', 'tall', { w: 600, h: 2100, zones: [D(1, 700), A('coffee', 455), A('warmer', 140), D(1)] });
app('KA-MW-600-720', 'Wall unit 600×720 · built-in microwave', 'Muri 600×720 · mikrovalë inkaso', 'wall', { w: 600, h: 720, d: 360, zones: [A('micro', 380), D(1)] });

const KI = cat('Island series', 'Seria e ishujve');
for (const w of [600, 700, 800, 900, 1000, 1100, 1200]) for (const lay of [L.doors, L.drawerDoors, L.dr3, L.open]) unit(KI, 'KI', ['Island', 'Ishull'], 'island', w, 720, lay, { d: 600, endLeft: true, endRight: true }, 720);

const KO = cat('Open units', 'Elemente të hapura');
for (const w of range(300, 1000, 50)) unit(KO, 'KO', ['Open base', 'Bazë e hapur'], 'open', w, 720, L.open, {}, 720);
for (const h of [1800, 2100]) for (const w of [400, 600, 800]) unit(KO, 'KO', ['Open tall', 'Kolonë e hapur'], 'open', w, h, L.open, { d: 400 });

// ---------------------------------------------------------------- glass
const lay = (s, en, sqn, zones, over) => ({ s, en, sq: sqn, zones, over });
const GW = cat('Glass wall units', 'Elemente muri me xham');
for (const w of range(300, 1200, 100)) {
  for (const h of [360, 576, 720, 900]) unit(GW, 'GW', ['Glass wall', 'Muri me xham'], 'wall', w, h, lay(`${lv(w)}G`, 'framed glass', 'xham me kornizë', [G(lv(w))]), { shelves: h >= 720 ? 2 : 1 });
  for (const h of [576, 720, 900]) unit(GW, 'GA', ['Glass wall', 'Muri me xham'], 'wall', w, h, lay(`${lv(w)}G`, 'black aluminium frame', 'kornizë alumini e zezë', [G(lv(w), null, ALU)]), { shelves: h >= 720 ? 2 : 1 });
  for (const h of [576, 720]) unit(GW, 'GF', ['Glass wall', 'Muri me xham'], 'wall', w, h, lay(`${lv(w)}G`, 'frameless glass', 'xham pa kornizë', [G(lv(w), null, FRAMELESS)]), { shelves: h >= 720 ? 2 : 1 });
}
const GTB = cat('Glass top & bottom', 'Xham sipër & poshtë');
for (const h of [900, 1200]) for (const w of range(400, 1200, 100)) {
  const n = lv(w), gh = Math.round(h * 0.45);
  unit(GTB, 'GT', ['Wall', 'Muri'], 'wall', w, h, lay(`${n}GT`, 'glass top, doors below', 'xham sipër, dyer poshtë', [D(n), G(n, gh, ALU)]), { shelves: 2 });
  unit(GTB, 'GB', ['Wall', 'Muri'], 'wall', w, h, lay(`${n}GB`, 'glass bottom, doors above', 'xham poshtë, dyer sipër', [G(n, gh, ALU), D(n)]), { shelves: 2 });
}
const GC = cat('Glass display cabinets', 'Vitrina me xham');
for (const h of [1800, 2000, 2100, 2200]) for (const w of range(400, 1000, 100)) unit(GC, 'GC', ['Display column', 'Vitrinë kolonë'], 'tall', w, h, lay(`${lv(w)}G`, 'black aluminium frame', 'kornizë alumini e zezë', [G(lv(w), null, ALU)]), { d: 400, shelves: 4 });
for (const h of [2000, 2100]) for (const w of [400, 550, 700, 850, 1000]) unit(GC, 'GX', ['Display column', 'Vitrinë kolonë'], 'tall', w, h, lay(`${lv(w)}G`, 'frameless glass', 'xham pa kornizë', [G(lv(w), null, FRAMELESS)]), { d: 400, shelves: 4 });
for (const h of [720, 900]) for (const w of range(600, 1200, 100)) unit(GC, 'GD', ['Display dresser', 'Komo vitrinë'], 'base', w, h, lay(`${lv(w)}G`, 'black aluminium frame', 'kornizë alumini e zezë', [G(lv(w), null, ALU)]), furn({ d: 400, plinth: 100, kickboard: true, shelves: 1 }));

// ---------------------------------------------------------------- furniture
const LW = cat('Wardrobe series', 'Seria e gardërobave');
for (const h of [1800, 2100, 2400, 2500, 2600]) for (const w of range(400, 1200, 100)) {
  const n = w <= 500 ? 1 : w <= 1000 ? 2 : 3;
  unit(LW, 'LW', ['Wardrobe', 'Gardërobë'], 'wardrobe', w, h, L.doors(w, h, n), { d: 600, shelves: 2 });
  if (w >= 600) unit(LW, 'LW', ['Wardrobe', 'Gardërobë'], 'wardrobe', w, h, lay(`DR${n}D`, `${doorsN(n)[0]} + 2 drawers`, `${doorsN(n)[1]} + 2 sirtarë`, [F(200), F(200), D(n)]), { d: 600, shelves: 0, rail: true });
  unit(LW, 'LW', ['Wardrobe', 'Gardërobë'], 'wardrobe', w, h, L.open(w, h), { d: 600, rail: false });
}
const LB = cat('Bathroom series', 'Seria e banjës');
for (const h of [500, 600, 720]) for (const w of range(400, 1200, 100)) {
  const base = h < 720 ? { d: 480, plinth: 0, mountZ: 850 - h, shelves: 0 } : { d: 480, shelves: 1 };
  const label = h < 720 ? ['Wall-hung vanity', 'Lavaman i varur'] : ['Vanity', 'Lavaman'];
  for (const l of [L.doors, L.dr2, L.open]) unit(LB, 'LB', label, 'base', w, h, l, furn({ ...base, kickboard: h >= 720 }));
}
for (const h of [600, 720]) for (const w of [400, 600, 800, 1000]) unit(LB, 'LBW', ['Bathroom wall', 'Muri banje'], 'wall', w, h, L.doors(w), { d: 200, shelves: 2 });
for (const h of [1600, 1800]) for (const w of [300, 400, 500]) unit(LB, 'LBT', ['Bathroom tall', 'Kolonë banje'], 'tall', w, h, L.doors(w, h, 1), { d: 300, plinth: 0, mountZ: 150, shelves: 4 });

const LT = cat('TV & sideboards', 'TV & komo');
for (const h of [400, 500, 720, 900]) for (const w of range(600, 2400, 200)) {
  const low = h <= 500, n = Math.min(4, Math.max(1, Math.round(w / (low ? 600 : 500))));
  const base = furn({ d: 420, plinth: low ? 120 : 150, legStyle: low ? 4 : 1, shelves: low ? 0 : 1 });
  const label = low ? ['TV unit', 'Njësi TV'] : ['Sideboard', 'Komo'];
  const lays = low
    ? [lay(`${n}LF`, n === 1 ? 'flap door' : `${n} flap doors`, n === 1 ? 'derë ngritëse' : `${n} dyer ngritëse`, [{ kind: 'flap', n, h: null }]), lay(`${n}DR`, n === 1 ? 'drawer' : `${n} drawers`, n === 1 ? 'sirtar' : `${n} sirtarë`, [F(null, n)]), L.open(w, h)]
    : [lay(`${n}D`, doorsN(n)[0], doorsN(n)[1], [D(n)]), lay(`DR${n}D`, `drawers + ${doorsN(n)[0]}`, `sirtarë + ${doorsN(n)[1]}`, [D(n), F(150, n)]), L.open(w, h)];
  for (const l of lays) unit(LT, 'LT', label, 'base', w, h, l, base);
}
const LS = cat('Shoe cabinets', 'Këpucore');
for (const h of [720, 900, 1200, 1800, 2100]) for (const w of range(400, 1200, 100)) {
  const base = furn({ d: 350, plinth: 60, kickboard: true, shelves: Math.max(2, Math.round(h / 190)) });
  unit(LS, 'LS', ['Shoe cabinet', 'Këpucore'], h > 1200 ? 'tall' : 'base', w, h, L.doors(w), base);
  unit(LS, 'LS', ['Shoe cabinet', 'Këpucore'], h > 1200 ? 'tall' : 'base', w, h, L.open(w, h), { ...base, shelves: Math.max(2, Math.round(h / 190)) });
  if (h === 900 || h === 1200) { const k = h === 900 ? 2 : 3; unit(LS, 'LS', ['Shoe cabinet', 'Këpucore'], 'base', w, h, lay(`${k}TO`, `${k} tip-out flaps`, `${k} kapakë të pjerrët`, Array.from({ length: k }, () => P())), { ...base, shelves: 0 }); }
}
const LL = cat('Laundry units', 'Elemente lavanderie');
for (const h of [720, 900, 1800, 2100]) for (const w of [450, 500, 600, 700, 800, 900, 1000, 1200]) for (const l of [L.doors, L.open]) unit(LL, 'LL', ['Laundry', 'Lavanderi'], h > 900 ? 'tall' : 'base', w, h, l, { d: 650, shelves: h > 900 ? 4 : 1 });
for (const w of [600, 650, 700]) for (const h of [1800, 2100]) unit(LL, 'LLW', ['Washer tower', 'Kolonë larëse'], 'tall', w, h, lay('WT', 'open niche + door above', 'kamare e hapur + derë sipër', [O(h - 420), D(1)]), { d: 650, shelves: 0 });
const LO = cat('Office units', 'Elemente zyre');
for (const h of [720, 900, 1200, 1800]) for (const w of range(400, 1200, 100)) {
  const base = furn({ d: 500, plinth: 60, kickboard: true, shelves: Math.max(1, Math.round(h / 360) - 1) });
  const type = h > 1200 ? 'tall' : 'base';
  for (const l of [L.doors, L.open, ...(h === 720 && w <= 600 ? [L.dr3] : []), ...(h === 720 && w > 600 ? [L.drawerDoors] : [])]) unit(LO, 'LO', ['Office', 'Zyrë'], type, w, h, l, base);
}

// ---------------------------------------------------------------- functional kitchen units
const FX = cat('Functional kitchen units', 'Elemente funksionale kuzhine');
const fx = (code, en, sqn, type, over) => add(FX, code, en, sqn, type, over);
const mech = (code, qty = 1) => [{ code, qty }];
for (const w of [150, 200, 300]) fx(`FX-BT-${w}`, `Bottle & spice pull-out ${w}`, `Tërheqës shishesh & erëzash ${w}`, 'drawers', { w, shelves: 0, zones: [PO()], mechanisms: mech('MX-VS-SUB-SLIM') });
for (const w of [150, 200]) fx(`FX-TR-${w}`, `Tray & towel pull-out ${w}`, `Tërheqës tabakash & peshqirësh ${w}`, 'drawers', { w, shelves: 0, zones: [PO()], mechanisms: mech('MX-VS-SUB-RACK') });
for (const w of [450, 600]) fx(`FX-WS-${w}`, `Sink unit ${w} · waste-sorting pull-out`, `Lavaman ${w} · tërheqës për ndarjen e mbeturinave`, 'sink', { w, shelves: 0, zones: [PO()], mechanisms: mech('MX-VS-ENVI-SPAC') });
for (const w of [600, 900]) fx(`FX-HB-${w}`, `Hob unit ${w} · 3 drawers`, `Bazë gatimi ${w} · 3 sirtarë`, 'drawers', { w, shelves: 0, zones: [F(283), F(283), F()] });
for (const w of [300, 400, 450, 600]) fx(`FX-LP-${w}`, `Tall larder pull-out ${w}×2100`, `Qilar tërheqës ${w}×2100`, 'tall', { w, h: 2100, shelves: 0, zones: [PO()], mechanisms: mech('MX-KESS-DISP') });
for (const w of [450, 600]) fx(`FX-LD-${w}`, `Tall larder ${w}×2100 · door-mounted pull-out`, `Qilar ${w}×2100 · tërheqës në derë`, 'tall', { w, h: 2100, shelves: 0, zones: [D(1)], mechanisms: mech('MX-EMU-HARM-PULL-OUT-3') });
for (const w of [450, 600]) fx(`FX-CL-${w}`, `Cleaning tall unit ${w}×2100 · broom holder`, `Kolonë pastrimi ${w}×2100 · mbajtëse fshese`, 'tall', { w, h: 2100, shelves: 1, zones: [D(1)], mechanisms: mech('MX-VS-TAL-BROO') });
for (const w of [600, 800, 1000]) fx(`FX-PD-${w}`, `Wall ${w}×900 · pull-down shelf`, `Muri ${w}×900 · raft zbritës`, 'wall', { w, h: 900, shelves: 1, zones: [D(lv(w))], mechanisms: mech('MX-KESS-IMOV', lv(w)) });
for (const w of [600, 800, 900]) fx(`FX-DR-${w}`, `Wall ${w}×720 · plate rack & drainer`, `Muri ${w}×720 · kullues pjatash`, 'wall', { w, h: 720, shelves: 0, zones: [D(lv(w))], mechanisms: mech('MX-VS-DISH') });
for (const w of [600, 800, 900]) fx(`FX-HD-${w}`, `Wall ${w}×576 · integrated cooker hood`, `Muri ${w}×576 · aspirator i integruar`, 'wall', { w, h: 576, shelves: 0, zones: [P()], mechanisms: [{ code: 'AP-HOOD', name: 'Integrated cooker hood (appliance)', qty: 1, unit: 'pcs' }] });
for (const w of [600, 800]) fx(`FX-AG-${w}`, `Appliance garage ${w}×900 · parallel lift`, `Garazh pajisjesh ${w}×900 · ngritje paralele`, 'wall', { w, h: 900, d: 400, mountZ: 910, shelves: 1, lift: 'LF-BLUM-HL', zones: [P()] });

// ---------------------------------------------------------------- lift-up systems (AVENTOS family)
const LU = cat('Lift-up systems', 'Sisteme ngritëse');
const LIFT_FAMILIES = [
  ['HF', 'LF-BLUM-HF', 'bi-fold lift (2 fronts)', 'ngritje me palosje (2 fronte)', [720, 900], [450, 600, 800, 900, 1000, 1200], true],
  ['HS', 'LF-BLUM-HS', 'up-and-over lift', 'ngritje mbi korpus', [576, 720], [450, 600, 800, 900, 1000, 1200]],
  ['HL', 'LF-BLUM-HL', 'parallel lift', 'ngritje paralele', [450, 576], [450, 600, 800, 900, 1000, 1200]],
  ['HK', 'LF-BLUM-HK', 'stay lift', 'ngritje me ndalesë', [360, 450], [450, 600, 800, 900, 1000, 1200]],
  ['HKS', 'LF-BLUM-HKS', 'small stay lift', 'ngritje e vogël', [300, 360], [450, 600, 800, 900]],
  ['HKXS', 'LF-BLUM-HKXS', 'compact stay lift', 'ngritje kompakte', [240, 300], [450, 600, 800, 900]],
  ['HKI', 'LF-BLUM-HKI', 'integrated stay lift', 'ngritje e integruar', [450, 576], [450, 600, 800, 900]],
];
for (const [fam, code, en, sqn, hs, ws, bifold] of LIFT_FAMILIES) for (const h of hs) for (const w of ws) {
  const zones = bifold ? [P(null, { fold: 'lower' }), P(null, { fold: 'upper' })] : [P()];
  unit(LU, 'LU', ['Wall', 'Muri'], 'wall', w, h, lay(fam, `AVENTOS ${fam.replace('KS', 'K-S').replace('KXS', 'K-XS').replace('KI', 'Ki')} · ${en}`, `AVENTOS ${fam.replace('KS', 'K-S').replace('KXS', 'K-XS').replace('KI', 'Ki')} · ${sqn}`, zones), { shelves: h >= 576 ? 1 : 0, lift: code });
}

// ---------------------------------------------------------------- handleless (channel) series
const HB = cat('Handleless base', 'Bazë pa doreza');
for (const w of [300, 400, 450, 500, 600, 700, 800, 900, 1000, 1200]) {
  const lays = [L.doors, ...(w >= 400 ? [L.drawerDoors] : []), L.dr2, L.dr3, ...(w >= 400 && w <= 1000 ? [L.dr4] : [])];
  for (const l of lays) unit(HB, 'HB', ['Handleless base', 'Bazë pa doreza'], 'base', w, 720, l, HL, 720);
}
for (const w of [600, 800, 900, 1000, 1200]) unit(HB, 'HS', ['Handleless sink', 'Lavaman pa doreza'], 'sink', w, 720, L.sinkDoors, HL, 720);
for (const w of [800, 900, 1200]) unit(HB, 'HI', ['Handleless island', 'Ishull pa doreza'], 'island', w, 720, L.dr3, { ...HL, d: 600, endLeft: true, endRight: true }, 720);
const HWc = cat('Handleless wall', 'Muri pa doreza');
for (const h of [360, 576, 720, 900]) for (const w of [300, 400, 450, 500, 600, 800, 900, 1000, 1200]) {
  for (const l of [L.doors, ...(h <= 576 && w >= 400 ? [L.lift] : [])]) unit(HWc, 'HW', ['Handleless wall', 'Muri pa doreza'], 'wall', w, h, l, { ...HL, frontStyle: 'jpull', shelves: h >= 720 ? 2 : h >= 576 ? 1 : 0 });
}
const HT = cat('Handleless tall', 'Kolona pa doreza');
for (const h of [2000, 2100, 2200, 2400]) for (const w of [300, 400, 450, 500, 600]) unit(HT, 'HT', ['Handleless tall', 'Kolonë pa doreza'], 'tall', w, h, L.tall2, { ...HL, shelves: 4 });
for (const h of [2100, 2200]) for (const w of [450, 500, 600]) unit(HT, 'HV', ['Handleless tall', 'Kolonë pa doreza'], 'tall', w, h, lay('V', 'vertical channel', 'kanal vertikal', [D(1), D(1, Math.round(h * 0.33))]), { ...HL, handleless: { ...HL.handleless, vertical: true }, shelves: 4 });
for (const h of [2100, 2200]) {
  add(HT, `HT-OM-600-${h}`, `Handleless oven tower 600×${h} · oven + microwave`, `Kolonë furre pa doreza 600×${h} · furrë + mikrovalë`, 'tall', { ...HL, w: 600, h, shelves: 0, zones: [D(1, Math.round(h * 0.33)), A('oven', 595), A('micro', 380), D(1)] });
  add(HT, `HT-OT-600-${h}`, `Handleless oven tower 600×${h} · oven + drawers`, `Kolonë furre pa doreza 600×${h} · furrë + sirtarë`, 'tall', { ...HL, w: 600, h, shelves: 0, zones: [F(), F(), A('oven', 595), D(1)] });
  add(HT, `HT-FR-600-${h}`, `Handleless fridge housing 600×${h} · vertical channel`, `Strehë frigoriferi pa doreza 600×${h} · kanal vertikal`, 'tall', { ...HL, handleless: { ...HL.handleless, vertical: true }, w: 600, h, shelves: 0, zones: [D(1, 1150, { shelves: 0, inner: 'fridge' }), D(1, null, { shelves: 0, inner: 'fridge' })] });
}

register.category(...cats);
register.catalog(out);
register.sq(sq);
