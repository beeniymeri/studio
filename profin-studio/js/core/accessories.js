// Accessory & furniture families. Each family has numbered variants; a definition stores
// { family, variant } and the geometry is generated procedurally in local mm.

import { bounds } from './cabinet.js';

const P = (t, o) => ({ t, tag: 'Accessories', role: 'Accessory', ...o });
const B = (min, size, mat, o = {}) => P('box', { min, size, mat, ...o });
const C = (c, r, len, axis, mat, o = {}) => P('cyl', { c, r, len, axis, mat, ...o });
const K = (c, r, r2, len, mat, o = {}) => P('cone', { c, r, r2, len, axis: 'z', mat, ...o });
const T = (pts, r, mat, o = {}) => P('tube', { pts, r, mat, ...o });
const S = (c, r, mat, o = {}) => P('sphere', { c, r, mat, ...o });
const app = (o) => ({ ...o, tag: 'Appliances', role: 'Appliance' });

// ---------------------------------------------------------------- sinks (sit on the worktop)
function sink(W, v) {
  const D = 500;
  const list = [
    ['Stainless single bowl', 'S-STEEL', [[0.5, 0.78]]],
    ['Stainless bowl + drainer right', 'S-STEEL', [[0.33, 0.5]], 'right'],
    ['Stainless bowl + drainer left', 'S-STEEL', [[0.67, 0.5]], 'left'],
    ['Black granite single bowl', 'S-GRANITE', [[0.5, 0.8]]],
    ['Black granite + drainer', 'S-GRANITE', [[0.33, 0.5]], 'right'],
    ['White ceramic', 'S-CERAMIC', [[0.5, 0.78]]],
    ['Stainless 1.5 bowl', 'S-STEEL', [[0.35, 0.5], [0.78, 0.26]]],
    ['Stainless double bowl', 'S-STEEL', [[0.27, 0.42], [0.73, 0.42]]],
  ];
  const [name, m, bowls, drainer] = list[v % list.length];
  const prims = [B([0, 0, 0], [W, D, 2], m, { label: 'Sink rim' })];
  const inner = m === 'S-STEEL' ? 'S-DRAIN' : m;
  for (const [cx, fw] of bowls) {
    const bw = W * fw - 30, bd = D - 120;
    prims.push(B([W * cx - bw / 2, 40, 2], [bw, bd, 0.6], inner, { label: 'Bowl', darken: 0.6 }));
    prims.push(C([W * cx, 40 + bd * 0.6, 2.7], 22, 0.6, 'z', 'M-CHROME', { label: 'Waste' }));
  }
  if (drainer) {
    const x0 = drainer === 'right' ? W * 0.66 : 30;
    for (let i = 0; i < 7; i++) prims.push(B([x0, 60 + i * 48, 2], [W * 0.31, 10, 1.2], m, { darken: 0.85 }));
  }
  return { name: `${name} ${W / 10} cm`, prims, count: list.length };
}

// ---------------------------------------------------------------- hobs
function hob(v) {
  const list = [
    ['Induction 4 zones 60 cm', 590, 'ind', [[0.27, 0.3, 95], [0.27, 0.72, 75], [0.73, 0.3, 75], [0.73, 0.72, 95]]],
    ['Induction 5 zones 80 cm', 780, 'ind', [[0.22, 0.3, 100], [0.22, 0.72, 80], [0.78, 0.3, 80], [0.78, 0.72, 100], [0.5, 0.5, 70]]],
    ['Flex induction 60 cm', 590, 'flex'],
    ['Gas 4 burners stainless', 580, 'gas', [[0.27, 0.3, 45], [0.27, 0.72, 35], [0.73, 0.3, 35], [0.73, 0.72, 45]], 'A-STEEL'],
    ['Gas on glass 5 burners', 750, 'gas', [[0.2, 0.3, 38], [0.2, 0.72, 30], [0.5, 0.5, 60], [0.8, 0.3, 30], [0.8, 0.72, 38]]],
    ['Domino 2 zones 30 cm', 290, 'ind', [[0.5, 0.28, 75], [0.5, 0.72, 75]]],
    ['Induction with down-draft', 780, 'ind', [[0.2, 0.3, 90], [0.2, 0.72, 90], [0.8, 0.3, 90], [0.8, 0.72, 90]], 'A-GLASS', true],
  ];
  const [name, W, kind, zones = [], top = 'A-GLASS', vent] = list[v % list.length];
  const D = 520;
  const prims = [B([0, 0, 0], [W, D, 6], top, app({ label: 'Hob' }))];
  if (kind === 'flex') for (const x of [40, W * 0.54]) prims.push(B([x, 50, 6], [W * 0.42, D - 140, 0.4], 'A-ZONE', app({})));
  for (const [x, y, r] of zones) {
    if (kind === 'gas') {
      prims.push(C([W * x, D * (1 - y), 6], r, 14, 'z', 'P-BLACK', app({})));
      prims.push(C([W * x, D * (1 - y), 20], r * 0.55, 4, 'z', 'M-BLACK', app({})));
      for (const a of [0, 60, 120]) prims.push(P('box', app({ min: [-r * 1.3, -3, 0], size: [r * 2.6, 6, 6], mat: 'M-BLACK', pos: [W * x, D * (1 - y), 20], rotZ: a })));
    } else {
      prims.push(C([W * x, D * (1 - y), 6], r, 0.3, 'z', 'A-ZONE', app({})));
      prims.push(C([W * x, D * (1 - y), 6.2], r - 6, 0.3, 'z', 'A-GLASS', app({})));
    }
  }
  if (vent) prims.push(B([W * 0.38, 70, 6], [W * 0.24, D - 140, 0.6], 'M-BLACK', app({})));
  prims.push(B([W * 0.3, 18, 6], [W * 0.4, 24, 0.3], 'A-ZONE', app({ label: 'Touch controls' })));
  return { name, prims, count: list.length };
}

// ---------------------------------------------------------------- taps (authored around their own axis)
function tap(v) {
  const list = [['Gooseneck chrome', 'M-CHROME', 'goose'], ['Matt black L-spout', 'M-BLACK', 'l'], ['Pull-out stainless', 'M-STEEL', 'pull'], ['Square chrome', 'M-CHROME', 'square'], ['Brushed brass gooseneck', 'M-BRASS', 'goose'], ['Professional spring', 'M-STEEL', 'spring'], ['Bridge tap bronze', 'M-BRONZE', 'bridge']];
  const [name, m, kind] = list[v % list.length];
  const prims = [C([0, 0, 0], 27, 30, 'z', m)];
  if (kind === 'goose') prims.push(T([[0, 0, 20], [0, 0, 280], [0, -40, 360], [0, -150, 370], [0, -210, 320], [0, -215, 280]], 12, m));
  else if (kind === 'l') {
    prims.push(C([0, 0, 25], 15, 300, 'z', m), C([0, 0, 300], 12, 220, '-y', m), C([0, -210, 300], 12, 30, '-z', m), B([18, -12, 140], [40, 24, 10], m));
  } else if (kind === 'pull') {
    prims.push(T([[0, 0, 20], [0, 0, 240], [0, -50, 300], [0, -170, 300], [0, -200, 270]], 14, m), C([0, -200, 270], 18, 60, '-z', m));
  } else if (kind === 'square') {
    prims.push(B([-15, -15, 25], [30, 30, 260], m), B([-15, -210, 255], [30, 210, 30], m), B([18, -10, 180], [45, 20, 12], m));
  } else if (kind === 'spring') {
    const pts = [];
    for (let i = 0; i <= 40; i++) { const a = i * 0.9; pts.push([Math.cos(a) * 32, Math.sin(a) * 32, 40 + i * 6]); }
    prims.push(C([0, 0, 25], 14, 420, 'z', m), T(pts, 4, m), T([[0, 0, 440], [0, -80, 460], [0, -200, 420], [0, -220, 340]], 11, m));
  } else {
    prims.push(T([[-90, 0, 0], [-90, 0, 120], [0, 0, 120], [90, 0, 120], [90, 0, 0]], 13, m), T([[0, 0, 120], [0, 0, 260], [0, -100, 300], [0, -190, 260]], 12, m));
    for (const x of [-90, 90]) prims.push(C([x, 0, 120], 18, 40, 'z', m));
  }
  return { name: `Tap · ${name}`, prims, count: list.length };
}

// ---------------------------------------------------------------- hoods (back against the wall)
function hood(v) {
  const list = [['Box chimney 60', 600, 'box', 'A-STEEL'], ['Pyramid chimney 90', 900, 'pyramid', 'A-STEEL'], ['Angled black glass 80', 800, 'slant', 'A-GLASS'], ['T-shape glass 90', 900, 'tshape', 'A-STEEL'], ['Telescopic built-in 60', 600, 'telescopic', 'A-STEEL'], ['Black box 90', 900, 'box', 'M-BLACK']];
  const [name, W, kind, m] = list[v % list.length];
  const D = kind === 'telescopic' ? 290 : 500;
  const prims = [];
  const chimney = (h) => prims.push(B([W / 2 - 140, D - 260, 70], [280, 250, h], m, app({ label: 'Chimney' })));
  if (kind === 'box') { prims.push(B([0, 0, 0], [W, D, 70], m, app({})), B([20, 20, -1], [W - 40, D - 40, 1], 'M-ALU', app({ label: 'Grease filter' }))); chimney(800); }
  if (kind === 'pyramid') { prims.push(B([0, 0, 0], [W, D, 50], m, app({})), K([W / 2, D / 2, 50], Math.hypot(W, D) / 2 - 10, 160, 220, m, app({ segments: 4, rotZ: 45, scaleY: D / W }))); chimney(750); }
  if (kind === 'slant') prims.push(P('box', app({ min: [0, -D * 0.4, 0], size: [W, D * 0.75, 12], mat: m, pos: [0, D * 0.55, 160], rotX: 55 })), B([0, D - 120, 0], [W, 120, 420], 'M-BLACK', app({})));
  if (kind === 'tshape') { prims.push(B([0, 0, 0], [W, D, 10], 'A-GLASS', app({})), B([W / 2 - 160, 60, 10], [320, D - 60, 80], m, app({}))); chimney(720); }
  if (kind === 'telescopic') prims.push(B([0, 0, 0], [W, D, 160], 'A-STEEL', app({})), B([0, -40, 0], [W, 40, 18], 'A-STEEL', app({})));
  return { name: `Hood · ${name}`, prims, count: list.length };
}

// ---------------------------------------------------------------- appliances
function oven(v) {
  const list = [['Black glass oven', 'A-GLASS', 'A-STEEL', 595], ['Stainless oven', 'A-STEEL', 'A-GLASS', 595], ['White oven', 'A-WHITE', 'A-STEEL', 595], ['Compact steam oven 45', 'A-GLASS', 'A-STEEL', 455]];
  const [name, door, strip, H] = list[v % list.length];
  const W = 595;
  const prims = [
    B([0, 20, 0], [W, 550, H], 'A-INNER', app({})), B([0, 0, 0], [W, 20, H - 90], door, app({ label: 'Oven door' })), B([0, 0, H - 90], [W, 20, 90], strip, app({})),
    C([60, -25, H - 120], 7, W - 120, 'x', 'A-STEEL', app({})), B([W * 0.4, -1, H - 70], [W * 0.2, 1, 40], 'A-DISPLAY', app({ label: 'Display' })),
  ];
  for (const s of [70, W - 70]) prims.push(C([s, 0, H - 120], 5, 22, '-y', 'A-STEEL', app({})));
  return { name, prims, count: list.length };
}
function micro(v) {
  const list = [['Microwave 38 black', 380, 'A-GLASS'], ['Microwave 45 combi', 450, 'A-GLASS'], ['Microwave 38 stainless', 380, 'A-STEEL'], ['Microwave 45 white', 450, 'A-WHITE']];
  const [name, H, face] = list[v % list.length];
  const W = 595;
  return { name, count: list.length, prims: [
    B([0, 18, 0], [W, 400, H], 'A-INNER', app({})), B([0, 0, 0], [W * 0.74, 18, H], face, app({})),
    B([W * 0.74, 0, 0], [W * 0.26, 18, H], face === 'A-STEEL' ? 'A-GLASS' : 'A-STEEL', app({})), B([W * 0.8, -1, H * 0.7], [W * 0.14, 1, 30], 'A-DISPLAY', app({})),
  ] };
}
function fridge(v) {
  const list = [['American fridge stainless', 910, 'A-STEEL', 2], ['Freestanding fridge black', 600, 'M-BLACK', 1], ['Retro fridge cream', 600, '#E9E1CF', 1]];
  const [name, W, m, doors] = list[v % list.length];
  const H = 1800, D = 700;
  const prims = [B([0, 0, 0], [W, D, H], m, app({ label: 'Cabinet' }))];
  if (doors === 2) { prims.push(B([W / 2 - 2, -2, 0], [4, 2, H], 'M-BLACK', app({}))); for (const x of [W / 2 - 40, W / 2 + 32]) prims.push(C([x, -40, 700], 9, 700, 'z', 'M-STEEL', app({}))); prims.push(B([80, -1, 1000], [220, 1, 400], 'A-GLASS', app({ label: 'Dispenser' }))); }
  else { prims.push(B([0, -2, 1150], [W, 2, 4], 'M-BLACK', app({}))); prims.push(C([W - 50, -40, 1250], 9, 350, 'z', 'M-STEEL', app({})), C([W - 50, -40, 600], 9, 450, 'z', 'M-STEEL', app({}))); }
  return { name, prims, count: list.length };
}

// ---------------------------------------------------------------- electrical / lights
function socket(v) {
  const list = [['Single', 1], ['Double', 2], ['Triple', 3], ['Double + USB', 2, true], ['Switch + socket', 2, false, true]];
  const [name, n, usb, sw] = list[v % list.length];
  const prims = [B([0, -10, 0], [80 * n, 10, 80], 'P-WHITE', { label: 'Plate' })];
  for (let i = 0; i < n; i++) {
    const cx = 40 + i * 80;
    if (sw && i === 0) { prims.push(B([cx - 22, -12, 18], [44, 2, 44], 'P-WHITE', { darken: 0.92 })); continue; }
    prims.push(C([cx, -10, 40], 24, 2, '-y', 'P-WHITE', { darken: 0.92 }));
    for (const dx of [-9, 9]) prims.push(C([cx + dx, -12.2, 40], 2.4, 0.3, '-y', 'P-BLACK'));
    if (usb && i === n - 1) prims.push(B([cx - 7, -12.3, 14], [14, 0.3, 5], 'P-BLACK'));
  }
  return { name: `Socket · ${name}`, prims, count: list.length };
}
function pendant(v) {
  // hangs from the ceiling: origin at the ceiling, geometry goes down (negative Z)
  const list = [['Black dome', 'dome', 'L-SHADE'], ['Brass dome', 'dome', 'M-BRASS'], ['Glass globe', 'globe', 'G-FROST'], ['Linear bar 1200', 'linear', 'L-SHADE'], ['Cone white', 'cone', 'P-WHITE']];
  const [name, kind, m] = list[v % list.length];
  const drop = 700;
  const L = (o) => ({ ...o, tag: 'Lights' });
  const prims = [C([150, 150, -20], 40, 20, 'z', m, L({ label: 'Canopy' })), C([150, 150, -drop], 1.5, drop - 20, 'z', 'P-BLACK', L({ label: 'Cable' }))];
  if (kind === 'dome') { prims.push(K([150, 150, -drop - 160], 150, 30, 160, m, L({ open: true, label: 'Shade' }))); prims.push(S([150, 150, -drop - 120], 35, 'L-WARM', L({ role: 'Lamp', label: 'Bulb' }))); }
  if (kind === 'globe') prims.push(S([150, 150, -drop - 130], 130, m, L({ label: 'Globe' })), S([150, 150, -drop - 130], 35, 'L-WARM', L({ role: 'Lamp' })));
  if (kind === 'cone') prims.push(K([150, 150, -drop - 260], 110, 25, 260, m, L({ open: true })), S([150, 150, -drop - 220], 30, 'L-WARM', L({ role: 'Lamp' })));
  if (kind === 'linear') { prims.length = 0; for (const x of [0, 1200]) prims.push(C([x, 25, -drop], 1.5, drop, 'z', 'P-BLACK', L({}))); prims.push(B([0, 0, -drop - 50], [1200, 50, 50], m, L({ label: 'Body' })), B([10, 8, -drop - 52], [1180, 34, 3], 'L-WARM', L({ role: 'Lamp' }))); }
  return { name: `Pendant · ${name}`, prims, count: list.length };
}

// ---------------------------------------------------------------- furniture
function table(v) {
  const list = [['Oak dining table 160', 1600, 900, 'W-OAK', 'four'], ['Round marble table 110', 1100, 1100, 'W-MARBLE', 'ped'], ['Industrial table 180', 1800, 900, 'W-CONCRETE', 'frame'], ['Walnut table 200', 2000, 1000, 'F-WALNUT', 'four']];
  const [name, W, D, m, kind] = list[v % list.length];
  const H = 760;
  const prims = [];
  if (kind === 'ped') prims.push(C([W / 2, D / 2, H - 20], W / 2, 20, 'z', m), C([W / 2, D / 2, 0], 60, H - 20, 'z', 'M-BLACK'), C([W / 2, D / 2, 0], 260, 18, 'z', 'M-BLACK'));
  else {
    prims.push(B([0, 0, H - 38], [W, D, 38], m));
    if (kind === 'four') for (const x of [50, W - 100]) for (const y of [50, D - 100]) prims.push(B([x, y, 0], [50, 50, H - 38], 'D-WOOD'));
    else for (const x of [80, W - 120]) prims.push(B([x, 60, 0], [40, D - 120, 40], 'M-BLACK'), B([x, D / 2 - 20, 0], [40, 40, H - 38], 'M-BLACK'));
  }
  return { name, prims, count: list.length };
}
function barTop(v) {
  const list = [['Breakfast bar on legs 120', 1200, 400, 'W-OAK', 'legs'], ['Waterfall bar 140', 1400, 450, 'W-QUARTZ', 'waterfall']];
  const [name, W, D, m, kind] = list[v % list.length];
  const H = 1050;
  const prims = [B([0, 0, H - 38], [W, D, 38], m)];
  if (kind === 'legs') for (const x of [80, W - 80]) prims.push(C([x, D / 2, 0], 30, H - 38, 'z', 'M-CHROME'));
  else prims.push(B([W - 38, 0, 0], [38, D, H - 38], m), C([80, D / 2, 0], 30, H - 38, 'z', 'M-BLACK'));
  return { name, prims, count: list.length };
}
function stool(v) {
  const list = [['Oak four-leg', 'D-WOOD', 'four', 'D-WOOD'], ['Chrome pedestal', 'M-CHROME', 'ped', 'P-BLACK'], ['Black frame', 'M-BLACK', 'four', 'D-FABRIC'], ['With backrest', 'M-BLACK', 'back', 'D-LEATHER'], ['Brass & leather', 'M-BRASS', 'four', 'D-LEATHER'], ['White pedestal', 'P-WHITE', 'ped', 'P-WHITE']];
  const [name, m, kind, seat] = list[v % list.length];
  const H = 750, R = 190;
  const prims = [C([R, R, H - 40], R, 40, 'z', seat, { label: 'Seat' })];
  if (kind === 'ped') prims.push(C([R, R, 0], 28, H - 40, 'z', m), C([R, R, 0], 200, 12, 'z', m), P('torus', { c: [R, R, 280], R: 150, r: 9, mat: m }));
  else {
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) prims.push(T([[R + sx * R * 0.95, R + sy * R * 0.95, 0], [R + sx * R * 0.72, R + sy * R * 0.72, H - 40]], 12, m));
    prims.push(P('torus', { c: [R, R, 270], R: R * 0.84, r: 8, mat: m }));
  }
  if (kind === 'back') prims.push(T([[R - 140, 2 * R - 20, H - 20], [R - 140, 2 * R + 10, H + 260], [R + 140, 2 * R + 10, H + 260], [R + 140, 2 * R - 20, H - 20]], 10, m));
  return { name: `Bar stool · ${name}`, prims, count: list.length };
}
function chair(v) {
  const list = [['Oak dining chair', 'D-WOOD', 'D-WOOD'], ['Black metal + fabric', 'M-BLACK', 'D-FABRIC'], ['Leather & walnut', 'F-WALNUT', 'D-LEATHER'], ['White shell', 'M-CHROME', 'P-WHITE']];
  const [name, frame, seat] = list[v % list.length];
  const W = 450, D = 500, SH = 460;
  const prims = [B([0, 0, SH - 30], [W, D, 30], seat, { label: 'Seat' })];
  for (const x of [20, W - 50]) for (const y of [20, D - 50]) prims.push(B([x, y, 0], [30, 30, SH - 30], frame));
  prims.push(B([20, D - 40, SH], [W - 40, 25, 380], seat, { label: 'Back' }));
  for (const x of [20, W - 50]) prims.push(B([x, D - 45, SH], [30, 30, 380], frame));
  return { name, prims, count: list.length };
}
function desk(v) {
  const list = [['Oak desk 140', 1400, 'F-OAK', 'M-BLACK'], ['White desk with drawers 120', 1200, 'F-WHITE', 'F-WHITE'], ['Walnut writing desk 160', 1600, 'F-WALNUT', 'M-BRASS']];
  const [name, W, top, leg] = list[v % list.length];
  const D = 650, H = 750;
  const prims = [B([0, 0, H - 25], [W, D, 25], top, { label: 'Desk top' })];
  if (v % list.length === 1) {
    prims.push(B([W - 420, 0, 0], [420, D, H - 25], top, { label: 'Drawer pedestal' }), B([0, 20, 0], [18, D - 40, H - 25], top));
    for (let i = 0; i < 3; i++) prims.push(B([W - 410, -2, 20 + i * 235], [400, 2, 225], top, { darken: 0.97 }));
  } else for (const x of [30, W - 60]) for (const y of [30, D - 60]) prims.push(B([x, y, 0], [30, 30, H - 25], leg));
  return { name, prims, count: list.length };
}
function bed(v) {
  const list = [['Oak bed 160×200', 1600, 'F-OAK', 'D-FABRIC'], ['Upholstered bed 180×200', 1800, 'D-FABRIC', 'D-FABRIC'], ['Walnut bed 140×200', 1400, 'F-WALNUT', 'D-FABRIC']];
  const [name, Wm, frame, head] = list[v % list.length];
  const W = Wm + 60, D = 2000 + 60;
  return { name, count: list.length, prims: [
    B([0, 0, 120], [W, D, 230], frame, { label: 'Frame' }), B([30, 30, 350], [W - 60, D - 90, 200], 'P-WHITE', { label: 'Mattress' }),
    B([30, D - 60 - 500, 550], [W - 60, 500, 30], 'D-FABRIC', { label: 'Duvet fold', darken: 0.9 }), B([0, D - 60, 0], [W, 60, 1100], head, { label: 'Headboard' }),
    B([60, D - 400, 550], [W / 2 - 90, 280, 120], 'P-WHITE', { label: 'Pillow' }), B([W / 2 + 30, D - 400, 550], [W / 2 - 90, 280, 120], 'P-WHITE', { label: 'Pillow' }),
    ...[[40, 40], [W - 80, 40], [40, D - 80], [W - 80, D - 80]].map(([x, y]) => B([x, y, 0], [40, 40, 120], 'M-BLACK')),
  ] };
}
function sofa(v) {
  const list = [['Sofa 3-seat grey', 2200, 'D-FABRIC'], ['Sofa 2-seat leather', 1700, 'D-LEATHER']];
  const [name, W, m] = list[v % list.length];
  const D = 900;
  return { name, count: list.length, prims: [
    B([0, 0, 100], [W, D, 320], m, { label: 'Base' }), B([160, 40, 420], [W - 320, D - 220, 120], m, { label: 'Seat cushions', darken: 1.05 }),
    B([0, D - 220, 420], [W, 220, 400], m, { label: 'Back' }), B([0, 0, 420], [160, D, 220], m), B([W - 160, 0, 420], [160, D, 220], m),
    ...[[30, 30], [W - 60, 30], [30, D - 60], [W - 60, D - 60]].map(([x, y]) => B([x, y, 0], [30, 30, 100], 'D-WOOD')),
  ] };
}
function rug(v) {
  const list = [['Rug 160×230 grey', 1600, 2300, '#8C8780'], ['Rug 200×300 beige', 2000, 3000, '#CDBFA8'], ['Round rug Ø200', 2000, 2000, '#6E7B6A', true]];
  const [name, W, D, color, round] = list[v % list.length];
  const prims = round ? [C([W / 2, D / 2, 0], W / 2, 8, 'z', color, { label: 'Rug' })] : [B([0, 0, 0], [W, D, 8], color, { label: 'Rug' })];
  return { name, prims: prims.map((p) => ({ ...p, tex: 'fabric' })), count: list.length };
}

// ---------------------------------------------------------------- decor
function plant(v) {
  const list = [['Olive tree', 1500, 'D-CERAMIC'], ['Small herb pot', 300, 'D-CERAMIC'], ['Monstera', 1000, 'M-BLACK'], ['Hanging trailing plant', 400, 'D-CERAMIC']];
  const [name, H, pot] = list[v % list.length];
  const r = Math.max(70, H * 0.12);
  const prims = [K([r, r, 0], r * 0.75, r, r * 1.6, pot, { label: 'Pot' }), C([r, r, r * 1.55], r * 0.95, 4, 'z', 'D-SOIL')];
  const n = H > 900 ? 26 : 12;
  let s = 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  if (H > 1200) prims.push(T([[r, r, r * 1.5], [r + 10, r - 5, H * 0.55]], 18, 'D-WOOD'));
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, rr = (H > 1200 ? 0.35 : 0.5) * H * rnd() * 0.6;
    const z = H > 1200 ? H * (0.55 + rnd() * 0.45) : r * 1.6 + rnd() * H * 0.7;
    prims.push(S([r + Math.cos(a) * rr, r + Math.sin(a) * rr, z], (H > 1200 ? 90 : H * 0.11) * (0.6 + rnd() * 0.6), 'D-PLANT', { darken: 0.75 + rnd() * 0.4 }));
  }
  return { name, prims, count: list.length };
}
function products(v) {
  const items = [
    ['Coffee machine', (p) => p.push(B([0, 0, 0], [240, 380, 340], 'M-BLACK'), B([30, -10, 60], [180, 10, 120], 'A-STEEL'), C([120, -40, 200], 12, 40, 'z', 'A-STEEL'))],
    ['Kettle', (p) => p.push(C([110, 110, 0], 95, 20, 'z', 'M-BLACK'), K([110, 110, 20], 90, 70, 220, 'A-STEEL'), T([[110, 200, 60], [110, 250, 120], [110, 230, 220]], 12, 'M-BLACK'))],
    ['Toaster', (p) => p.push(B([0, 0, 0], [300, 170, 190], 'A-STEEL'), B([40, 40, 190], [220, 30, 1], 'M-BLACK'), B([40, 100, 190], [220, 30, 1], 'M-BLACK'))],
    ['Stand mixer', (p) => p.push(B([0, 0, 0], [220, 360, 120], 'D-RED'), B([150, 0, 120], [70, 360, 230], 'D-RED'), C([90, 180, 120], 85, 150, 'z', 'A-STEEL'))],
    ['Chopping boards', (p) => p.push(B([0, 0, 0], [450, 30, 320], 'D-WOOD'), B([60, 32, 0], [360, 25, 260], 'D-WOOD', { darken: 0.85 }))],
    ['Knife block', (p) => { p.push(B([0, 0, 0], [120, 160, 240], 'D-WOOD')); for (let i = 0; i < 4; i++) p.push(B([20 + i * 22, 50, 240], [6, 30, 80], 'M-BLACK')); }],
    ['Cookware set', (p) => p.push(C([130, 130, 0], 120, 130, 'z', 'A-STEEL'), C([130, 130, 130], 124, 6, 'z', 'G-CLEAR'), S([130, 130, 142], 14, 'M-BLACK'))],
  ];
  const [name, fn] = items[v % items.length];
  const prims = [];
  fn(prims);
  return { name, prims, count: items.length };
}
function fruit(v) {
  const sets = [['Red apples', ['D-RED']], ['Lemons', ['D-YELLOW']], ['Oranges', ['D-ORANGE']], ['Mixed fruit', ['D-RED', 'D-YELLOW', 'D-GREEN', 'D-ORANGE']]];
  const [name, cols] = sets[v % sets.length];
  const prims = [C([150, 150, 0], 70, 15, 'z', 'D-CERAMIC'), K([150, 150, 15], 85, 150, 70, 'D-CERAMIC', { open: true })];
  [[150, 150, 95, 42], [105, 120, 82, 38], [195, 125, 82, 38], [120, 195, 82, 38], [190, 190, 82, 38], [150, 150, 140, 36]].forEach(([x, y, z, r], i) => prims.push(S([x, y, z], r, cols[i % cols.length])));
  return { name: `Fruit bowl · ${name}`, prims, count: sets.length };
}
function vase(v) {
  const list = [['White ceramic', 'D-CERAMIC', 90, 300], ['Tall black', 'M-BLACK', 70, 450], ['Bronze', 'M-BRONZE', 80, 260], ['Glass', 'G-CLEAR', 75, 320], ['Sphere', 'D-CERAMIC', 120, 0]];
  const [name, m, r, h] = list[v % list.length];
  const prims = h ? [K([r, r, 0], r * 0.75, r, h * 0.6, m), K([r, r, h * 0.6], r, r * 0.45, h * 0.4, m)] : [S([r, r, r], r, m), C([r, r, r * 1.6], r * 0.3, 60, 'z', m)];
  const top = h || r * 1.9;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    prims.push(T([[r, r, top - 20], [r + Math.cos(a) * 40, r + Math.sin(a) * 40, top + 120], [r + Math.cos(a) * 110, r + Math.sin(a) * 110, top + 230]], 3, 'D-PLANT'), S([r + Math.cos(a) * 110, r + Math.sin(a) * 110, top + 235], 22, 'D-PLANT'));
  }
  return { name: `Vase · ${name}`, prims, count: list.length };
}

// ---------------------------------------------------------------- registry
// place: 'floor' | 'wall' (glued to a wall at mountZ) | 'surface' (on the face under the cursor) | 'ceiling'
export const FAMILIES = {
  sink60: { label: 'Sink 60', icon: '🚰', group: 'Kitchen', place: 'surface', fn: (v) => sink(600, v) },
  sink80: { label: 'Sink 80', icon: '🚰', group: 'Kitchen', place: 'surface', fn: (v) => sink(800, v) },
  hob: { label: 'Hob', icon: '🔥', group: 'Kitchen', place: 'surface', fn: hob },
  tap: { label: 'Tap', icon: '🚿', group: 'Kitchen', place: 'surface', fn: tap },
  hood: { label: 'Cooker hood', icon: '🌬️', group: 'Kitchen', place: 'wall', mountZ: 1550, fn: hood },
  oven: { label: 'Oven', icon: '♨️', group: 'Appliances', place: 'floor', fn: oven },
  micro: { label: 'Microwave', icon: '📟', group: 'Appliances', place: 'floor', fn: micro },
  fridge: { label: 'Fridge', icon: '🧊', group: 'Appliances', place: 'floor', fn: fridge },
  products: { label: 'Small appliances', icon: '☕', group: 'Decor', place: 'surface', fn: products },
  socket: { label: 'Socket', icon: '🔌', group: 'Room', place: 'wall', mountZ: 1100, fn: socket },
  pendant: { label: 'Pendant light', icon: '💡', group: 'Lighting', place: 'ceiling', fn: pendant },
  table: { label: 'Dining table', icon: '🍽️', group: 'Furniture', place: 'floor', fn: table },
  chair: { label: 'Dining chair', icon: '🪑', group: 'Furniture', place: 'floor', fn: chair },
  stool: { label: 'Bar stool', icon: '🪑', group: 'Furniture', place: 'floor', fn: stool },
  bar: { label: 'Bar top', icon: '🍸', group: 'Furniture', place: 'floor', fn: barTop },
  desk: { label: 'Desk', icon: '🖥️', group: 'Furniture', place: 'floor', fn: desk },
  bed: { label: 'Bed', icon: '🛏️', group: 'Furniture', place: 'floor', fn: bed },
  sofa: { label: 'Sofa', icon: '🛋️', group: 'Furniture', place: 'floor', fn: sofa },
  rug: { label: 'Rug', icon: '🟫', group: 'Decor', place: 'floor', fn: rug },
  plant: { label: 'Plant', icon: '🪴', group: 'Decor', place: 'floor', fn: plant },
  fruit: { label: 'Fruit bowl', icon: '🍎', group: 'Decor', place: 'surface', fn: fruit },
  vase: { label: 'Vase', icon: '🏺', group: 'Decor', place: 'surface', fn: vase },
};

export const variantCount = (family) => FAMILIES[family].fn(0).count;
export const accessoryName = (spec) => FAMILIES[spec.family].fn(spec.variant || 0).name;

export function buildAccessory(spec) {
  const r = FAMILIES[spec.family].fn(spec.variant || 0);
  const prims = r.prims.map((p, i) => ({ code: p.code || `${spec.family}-${i + 1}`, label: p.label || r.name, ...p }));
  return { prims, movers: [], parts: [], hardware: [{ code: `${spec.family.toUpperCase()}-${(spec.variant || 0) + 1}`, name: r.name, qty: 1, unit: 'pcs' }], bbox: bounds(prims), name: r.name };
}

// ---------------------------------------------------------------- worktop & free boards
/** Feature modules may take over worktop geometry (cut-outs, joints, edge profiles…): WORKTOP_EXT.build(spec, { bounds }). */
export const WORKTOP_EXT = { build: null };
export function buildWorktop(spec) {
  if (WORKTOP_EXT.build) return WORKTOP_EXT.build(spec, { bounds });
  const { w, d, t = 30, mat = 'W-QUARTZ', splash = 0, splashT = 12 } = spec;
  const prims = [{ t: 'box', code: 'WORKTOP', label: 'Worktop', role: 'Worktop', tag: 'Worktop', min: [0, 0, 0], size: [w, d, t], mat }];
  if (splash > 0) prims.push({ t: 'box', code: 'SPLASH', label: 'Upstand', role: 'Worktop', tag: 'Worktop', min: [0, d - splashT, t], size: [w, splashT, splash], mat });
  const parts = [{ code: 'WORKTOP', name: 'Worktop', role: 'Worktop', L: Math.round(w), W: Math.round(d), T: t, qty: 1, mat, edges: { L1: 'Polished', L2: '-', W1: '-', W2: '-' }, codes: ['WORKTOP'] }];
  if (splash > 0) parts.push({ code: 'SPLASH', name: 'Upstand', role: 'Worktop', L: Math.round(w), W: splash, T: splashT, qty: 1, mat, edges: { L1: 'Polished', L2: '-', W1: '-', W2: '-' }, codes: ['SPLASH'] });
  return { prims, movers: [], parts, hardware: [], bbox: bounds(prims) };
}

/** A free board ("panel") — the basic furniture building block: shelves, sides, tops, fillers. */
export function buildPanel(spec) {
  const { w = 600, d = 18, h = 720, mat = 'C-WHITE', edge = '1 mm', label = 'Panel' } = spec;
  const prims = [{ t: 'box', code: 'PANEL', label, role: 'Panel', tag: 'Cabinets', min: [0, 0, 0], size: [w, d, h], mat }];
  const dims = [w, d, h].sort((a, b) => a - b);
  const parts = [{ code: 'PANEL', name: label, role: 'Panel', L: dims[2], W: dims[1], T: dims[0], qty: 1, mat, edges: { L1: edge, L2: edge, W1: '-', W2: '-' }, codes: ['PANEL'] }];
  return { prims, movers: [], parts, hardware: [], bbox: bounds(prims) };
}
