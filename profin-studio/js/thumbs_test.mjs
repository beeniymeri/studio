import { appearance } from 'file:///C:/Users/Acer/Desktop/claude/profin-studio/js/core/materials.js';
import { FAMILIES } from 'file:///C:/Users/Acer/Desktop/claude/profin-studio/js/core/accessories.js';
const textureSwatch = () => "";
import { frontStyle } from 'file:///C:/Users/Acer/Desktop/claude/profin-studio/js/data/fronts.js';

/** Swatch CSS background for any material key (texture thumbnail when it has one). */
export function swatchCSS(key) {
  const a = appearance(key);
  if (a.image) return `url(${a.image}) center/cover, ${a.color}`;
  return a.tex ? `url(${textureSwatch(a.tex, a.color)}) center/cover, ${a.color}` : a.color;
}

/** Front elevation of a cabinet spec as an SVG thumbnail. */
export function cabinetThumb(spec, size = 40) {
  const W = spec.w, H = spec.h + (spec.plinth || 0);
  const s = (size - 4) / Math.max(W, H);
  const ox = (size - W * s) / 2, oy = (size - H * s) / 2;
  const body = appearance(spec.mat.body).color, front = appearance(spec.mat.front).color;
  const X = (x) => (ox + x * s).toFixed(1), Y = (z) => (oy + (H - z) * s).toFixed(1);
  const rect = (x0, z0, x1, z1, fill, extra = '') => `<rect x="${X(x0)}" y="${Y(z1)}" width="${((x1 - x0) * s).toFixed(1)}" height="${((z1 - z0) * s).toFixed(1)}" fill="${fill}" ${extra}/>`;
  const z0 = spec.plinth || 0, g = spec.gaps;
  let out = rect(0, z0, W, H, body, 'stroke="#555" stroke-width="0.6"');
  if (z0) out += rect(0, 0, W, z0 - 2, '#4a4a4a');
  const zones = spec.zones || [];
  if (!zones.length) {
    const n = spec.shelves || 0;
    for (let i = 1; i <= n; i++) { const z = z0 + (spec.h * i) / (n + 1); out += `<line x1="${X(18)}" x2="${X(W - 18)}" y1="${Y(z)}" y2="${Y(z)}" stroke="#777" stroke-width="0.8"/>`; }
    return svg(size, out);
  }
  const hl = spec.handleless?.on;
  const top = z0 + spec.h - g.top - (hl && spec.type !== 'wall' ? 30 : 0), bot = z0 + g.bottom;
  let fixed = 0, flex = 0;
  zones.forEach((z) => (z.h ? (fixed += z.h) : flex++));
  const flexH = flex ? (top - bot - g.between * (zones.length - 1) - fixed) / flex : 0;
  const blind = spec.type === 'corner' ? spec.blindWidth || 0 : 0, bl = spec.blindSide === 'left';
  const fx0 = g.side + (blind && bl ? blind + g.between : 0), fx1 = W - g.side - (blind && !bl ? blind + g.between : 0);
  if (blind) out += rect(bl ? g.side : W - g.side - blind, bot, bl ? g.side + blind : W - g.side, top, front, 'stroke="#666" stroke-width="0.5"');
  const fk = frontStyle(spec.frontStyle).kind;
  // front style hint: inner frame line, grooves or a J-pull lip
  const deco = (x0, z0, x1, z1, kind) => {
    const ln = 'stroke="#000" stroke-opacity="0.28" stroke-width="0.5" fill="none"';
    const fw = Math.min(70, (x1 - x0) * 0.25, (z1 - z0) * 0.25);
    if (['shaker', 'raised', 'line', 'shakerGroove', 'frame5'].includes(fk) && fw > 14) return rect(x0 + fw, z0 + fw, x1 - fw, z1 - fw, 'none', ln);
    if (fk === 'groove') {
      let o = '';
      const v = spec.frontParams?.dir !== 'h' && !(spec.frontStyle || '').endsWith('-h'), n = Math.max(2, Math.round((v ? x1 - x0 : z1 - z0) / 90));
      for (let k = 1; k < n; k++) o += v ? `<line x1="${X(x0 + ((x1 - x0) * k) / n)}" x2="${X(x0 + ((x1 - x0) * k) / n)}" y1="${Y(z0)}" y2="${Y(z1)}" ${ln}/>` : `<line x1="${X(x0)}" x2="${X(x1)}" y1="${Y(z0 + ((z1 - z0) * k) / n)}" y2="${Y(z0 + ((z1 - z0) * k) / n)}" ${ln}/>`;
      return o;
    }
    if (fk === 'jpull') { const z = spec.type === 'wall' && kind !== 'drawer' ? z0 + 22 : z1 - 22; return `<line x1="${X(x0)}" x2="${X(x1)}" y1="${Y(z)}" y2="${Y(z)}" ${ln}/>`; }
    return '';
  };
  let zc = bot;
  zones.forEach((zn, i) => {
    if (i) zc += g.between;
    const h = zn.h || flexH, n = zn.n || 1;
    const lw = (fx1 - fx0 - (n - 1) * g.between) / n;
    for (let k = 0; k < n; k++) {
      const x0 = fx0 + k * (lw + g.between);
      if (zn.kind === 'open') continue;
      const glass = zn.kind === 'glass' || (zn.kind === 'door' && fk === 'glass');
      const fill = zn.kind === 'appliance' ? '#1b1c1f' : glass ? '#cfe7ee' : front;
      out += rect(x0, zc, x0 + lw, zc + h, fill, 'stroke="#666" stroke-width="0.5"');
      const gw = zn.glass === 'frameless' ? 0 : zn.glassW || 60;
      if (glass && gw) out += rect(x0 + gw, zc + gw, x0 + lw - gw, zc + h - gw, '#eef8fb', 'stroke="#888" stroke-width="0.4"');
      else if (zn.kind !== 'appliance') out += deco(x0, zc, x0 + lw, zc + h, zn.kind);
      if (!hl && fk !== 'jpull' && spec.handle?.code !== 'none' && zn.kind !== 'appliance') {
        const left = n === 1 ? spec.hingeSide !== 'right' : k < n / 2;
        if (zn.kind === 'drawer' || zn.kind === 'flap') {
          const hz = zn.kind === 'flap' ? zc + 50 : zc + h - 50;
          out += `<line x1="${X(x0 + lw / 2 - 70)}" x2="${X(x0 + lw / 2 + 70)}" y1="${Y(hz)}" y2="${Y(hz)}" stroke="#333" stroke-width="1.4" stroke-linecap="round"/>`;
        } else {
          const hx = left ? x0 + lw - 45 : x0 + 45;
          const hz = spec.type === 'wall' ? zc + 130 : spec.type === 'tall' || spec.type === 'wardrobe' ? Math.min(zc + h - 130, 1100) : zc + h - 130;
          out += `<line x1="${X(hx)}" x2="${X(hx)}" y1="${Y(hz - 80)}" y2="${Y(hz + 80)}" stroke="#333" stroke-width="1.4" stroke-linecap="round"/>`;
        }
      }
    }
    zc += h;
  });
  return svg(size, out);
}
const svg = (size, inner) => `<svg viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;

export function defThumb(def, size = 40) {
  if (!def) return '';
  if (def.kind === 'cabinet') return cabinetThumb(def.spec, size);
  if (def.kind === 'worktop') return svg(size, `<rect x="2" y="${size * 0.42}" width="${size - 4}" height="${size * 0.14}" fill="${appearance(def.spec.mat).color}" stroke="#666" stroke-width="0.6"/>`);
  if (def.kind === 'panel') return svg(size, `<rect x="${size * 0.3}" y="3" width="${size * 0.4}" height="${size - 6}" fill="${appearance(def.spec.mat).color}" stroke="#666" stroke-width="0.6"/>`);
  if (def.kind === 'group') return '<span>📦</span>';
  if (def.kind === 'opening') return `<span>${def.spec.type === 'door' ? '🚪' : '🪟'}</span>`;
  return `<span>${FAMILIES[def.spec?.family]?.icon || '◻'}</span>`;
}

/** Small plan icon for wizard layouts. */
export function layoutIcon(key) {
  const c = 'fill="#0f6e6a"';
  const runs = {
    I: `<rect x="10" y="8" width="80" height="12" ${c}/>`,
    L: `<rect x="10" y="8" width="80" height="12" ${c}/><rect x="78" y="20" width="12" height="40" ${c}/>`,
    U: `<rect x="10" y="8" width="80" height="12" ${c}/><rect x="78" y="20" width="12" height="40" ${c}/><rect x="10" y="20" width="12" height="40" ${c}/>`,
    galley: `<rect x="10" y="8" width="80" height="12" ${c}/><rect x="10" y="52" width="80" height="12" ${c}/>`,
    Iisland: `<rect x="10" y="8" width="80" height="12" ${c}/><rect x="28" y="40" width="44" height="14" ${c} opacity="0.7"/>`,
    Lisland: `<rect x="10" y="8" width="80" height="12" ${c}/><rect x="78" y="20" width="12" height="40" ${c}/><rect x="24" y="40" width="40" height="14" ${c} opacity="0.7"/>`,
  }[key];
  return `<svg viewBox="0 0 100 72"><rect x="4" y="2" width="92" height="68" fill="none" stroke="#999" stroke-width="2" rx="2"/>${runs}</svg>`;
}
