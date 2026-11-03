// Inspector sections for front styles, glazed doors, handleless channel options and extra fittings
// (pull-outs, corner fittings, waste sorting…). Fields use the generic data-bind="spec.path" binding.

import { register, REGISTRY } from '../core/registry.js';
import { FRONT_STYLES, frontParams, frontStyle, CNC_MODELS, CNC_FAMILIES, cncModel } from '../data/fronts.js';
import { PROFILES } from '../core/cabinet.js';
import { MECHANISMS, MECH_GROUPS } from '../data/hardware.js';
import { FINISHES } from '../core/materials.js';

const METALS = Object.entries(FINISHES).filter(([, f]) => f.group === 'Metals').map(([k, f]) => [k, f.name]);
const builtIn = (s) => !REGISTRY.cabinetTypes[s.type] && s.type !== 'cornerL';
const FITTINGS = MECHANISMS.filter((m) => m.group !== 'lift' && m.group !== 'flap')
  .map((m) => [m.code, `${MECH_GROUPS[m.group] || m.group} · ${m.name}`]).sort((a, b) => a[1].localeCompare(b[1]));

const selected = (app) => {
  const inst = app.model.selected()[0], def = inst && app.model.definitions.get(inst.defId);
  return def?.kind === 'cabinet' ? def : null;
};

register.inspector({
  id: 'front-style', title: 'Front style',
  applies: builtIn,
  actions: {
    cncStep: (s, d) => { const i = CNC_MODELS.indexOf(cncModel(frontParams(s).model)), n = CNC_MODELS.length; s.frontStyle = 'cnc'; s.frontParams = { ...s.frontParams, model: CNC_MODELS[(i + Number(d) + n) % n].id }; },
  },
  html(s, { num, sel, S, mats }) {
    const fp = frontParams(s), k = frontStyle(s.frontStyle).kind, P = (p) => S(`frontParams.${p}`);
    let f = sel(S('frontStyle'), 'Style', s.frontStyle || 'slab', FRONT_STYLES.map((x) => [x.id, x.name]), 'span');
    if (['shaker', 'raised', 'line', 'shakerGroove', 'frame5'].includes(k)) f += num(P('frame'), 'Frame width', fp.frame, 'min="15" max="200" step="5"');
    if (['shaker', 'raised', 'shakerGroove'].includes(k)) f += num(P('recess'), 'Recess depth', fp.recess, 'min="1" max="12" step="0.5"');
    if (k === 'raised') f += num(P('bevel'), 'Bevel width', fp.bevel, 'min="6" max="60" step="1"');
    if (['groove', 'shakerGroove', 'line'].includes(k)) f += num(P('groove'), 'Groove width', fp.groove, 'min="1" max="20" step="0.5"') + num(P('grooveDepth'), 'Groove depth', fp.grooveDepth, 'min="0.5" max="8" step="0.5"');
    if (['groove', 'shakerGroove'].includes(k)) f += num(P('spacing'), 'Groove spacing', fp.spacing, 'min="10" max="400" step="5"') + sel(P('dir'), 'Grooves', fp.dir, [['v', 'Vertical'], ['h', 'Horizontal']]);
    if (k === 'jpull') f += num(P('lip'), 'Lip height', fp.lip, 'min="10" max="60" step="1"');
    if (k === 'frame5') f += num(P('panelT'), 'Panel thickness', fp.panelT, 'min="4" max="16" step="1"');
    if (k === 'cnc') {
      const cur = cncModel(fp.model).id;
      f += `<label class="f span"><span>CNC model</span><select ${P('model')}>${Object.entries(CNC_FAMILIES).map(([fk, fl]) => `<optgroup label="${fl}">${CNC_MODELS.filter((m) => m.family === fk).map((m) => `<option value="${m.id}" ${m.id === cur ? 'selected' : ''}>${m.id} · ${m.name}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
      f += `<div class="btn-row span"><button class="btn" data-mact="cncStep" data-marg="-1">◀ Previous model</button><button class="btn" data-mact="cncStep" data-marg="1">Next model ▶</button></div>`;
    }
    if (!['slab', 'glass'].includes(k)) f += sel(P('drawers'), 'Drawer fronts', fp.drawers, [['same', 'Same style'], ['slab', 'Plain slab']]);
    if (k === 'glass' || (s.zones || []).some((z) => z.kind === 'glass')) {
      const zg = (s.zones || []).find((z) => z.kind === 'glass');
      f += sel(P('glass'), 'Glazed doors', s.frontParams?.glass || zg?.glass || fp.glass, [['frame', 'Board frame'], ['alu', 'Aluminium frame'], ['frameless', 'Frameless glass']]);
      f += num(P('glassW'), 'Glass frame width', s.frontParams?.glassW ?? zg?.glassW ?? fp.glassW, 'min="15" max="120" step="1"');
      f += sel(P('glassFinish'), 'Aluminium finish', fp.glassFinish, METALS) + sel(S('mat.glass'), 'Glass', s.mat.glass, mats('Glass'));
    }
    return `<div class="fields">${f}</div><p class="hint">One-piece styles stay a single part in the cut list with the routing in its note; 5-piece doors list stiles, rails and panel.</p>
      <div class="btn-row"><button class="btn" data-act="front-params-reset">Reset to style defaults</button></div>`;
  },
});

register.inspector({
  id: 'fittings', title: 'Channels & fittings',
  applies: builtIn,
  html(s, { num, sel, chk, S }) {
    const hl = s.handleless || {};
    let f = '';
    if (hl.on) {
      const pr = PROFILES[hl.profile || 0] || PROFILES[0];
      f += sel(S('handleless.finish'), 'Channel finish', hl.finish || 'M-ALU', [...METALS, ['FRONT', 'Same as fronts']]);
      f += chk(S('handleless.everyRow'), 'Channel between every row', hl.everyRow);
      f += chk(S('handleless.notch'), 'Notch the sides (full-width channel)', hl.notch !== false);
      const wallTop = s.type === 'wall' && !!(hl.wallTop ?? pr.onWall);
      if (s.type === 'wall') f += chk(S('handleless.wallTop'), 'Top channel on this wall unit', wallTop);
      if (s.type !== 'wall' || wallTop) f += num(S('handleless.gapTop'), 'Top visible gap', hl.gapTop ?? '', `min="0" max="80" step="0.5" placeholder="${pr.gap}"`);
      f += num(S('handleless.gapMid'), 'Mid visible gap', hl.gapMid ?? '', `min="1" max="100" step="0.5" placeholder="${pr.mid}"`);
      if (['tall', 'wardrobe'].includes(s.type)) {
        f += chk(S('handleless.vertical'), 'Vertical channel on doors', hl.vertical);
        if (hl.vertical) {
          f += sel(S('handleless.vSide'), 'Vertical channel side', hl.vSide || 'auto', [['auto', 'Opening edge'], ['left', 'Left'], ['right', 'Right']]);
          f += sel(S('handleless.vMount'), 'Vertical channel mounting', hl.vMount || 'auto', [['auto', 'Automatic (outside on fridge housings)'], ['inside', 'In the door gap'], ['outside', 'Outside the carcass side (48.3 mm)']]);
          f += num(S('handleless.vWidth'), 'Vertical channel width', hl.vWidth ?? '', `min="12" max="150" step="1" placeholder="${pr.vw ?? pr.gap}"`);
          f += num(S('handleless.vRecess'), 'Side recess (front edge)', hl.vRecess ?? '', 'min="0" max="60" step="1" placeholder="0 = off"');
          f += num(S('handleless.vInset'), 'Profile depth inset', hl.vInset ?? '', 'min="0" max="100" step="1" placeholder="= recess"');
          f += num(S('handleless.vLateral'), 'Profile lateral inset', hl.vLateral ?? '', 'min="0" max="60" step="1" placeholder="0"');
          f += num(S('handleless.vFrontW'), 'Door width (manual)', hl.vFrontW ?? '', 'min="0" step="1" placeholder="auto"');
        }
      }
    }
    const list = (s.mechanisms || []).map((m, i) => (m?.code ? sel(S(`mechanisms.${i}.code`), `Fitting ${i + 1}`, m.code, [['', '— remove —'], ...FITTINGS], 'span') + num(S(`mechanisms.${i}.qty`), 'Quantity', m.qty || 1, 'min="1" max="20"') : '')).join('');
    return `${f ? `<div class="fields">${f}</div>` : ''}<div class="fields">${list || '<p class="hint span">No extra fittings. Add pull-outs, corner fittings, waste sorting or organisers — they go to the bill of materials and are checked against the unit size.</p>'}</div>
      <div class="btn-row"><button class="btn" data-act="mech-add">+ Add fitting</button></div>`;
  },
});

register.command('front-params-reset', (app) => { const d = selected(app); if (d) app.editDef(d.id, 'Reset front style', (s) => { delete s.frontParams; }); });
register.command('mech-add', (app) => {
  const d = selected(app);
  const first = (s) => (s.type === 'tall' ? 'MX-KESS-DISP' : s.type === 'wall' ? 'MX-KESS-IMOV' : s.type === 'sink' ? 'MX-VS-ENVI-SPAC' : 'MX-VS-SUB-BASK');
  if (d) app.editDef(d.id, 'Add fitting', (s) => { s.mechanisms = [...(s.mechanisms || []).filter((m) => m?.code), { code: first(s), qty: 1 }]; });
});

const SQ = {
  'Front style': 'Stili i frontit', 'Style': 'Stili', 'Frame width': 'Gjerësia e kornizës', 'Recess depth': 'Thellësia e uljes', 'Bevel width': 'Gjerësia e pjerrësisë',
  'Groove width': 'Gjerësia e kanalit', 'Groove depth': 'Thellësia e kanalit', 'Groove spacing': 'Hapi i kanaleve', 'Grooves': 'Kanalet', 'Vertical': 'Vertikale', 'Horizontal': 'Horizontale',
  'Lip height': 'Lartësia e buzës', 'Panel thickness': 'Trashësia e panelit', 'Drawer fronts': 'Frontet e sirtarëve', 'Same style': 'I njëjti stil', 'Plain slab': 'Pllakë e thjeshtë',
  'Glazed doors': 'Dyer me xham', 'Board frame': 'Kornizë pllake', 'Aluminium frame': 'Kornizë alumini', 'Frameless glass': 'Xham pa kornizë', 'Glass frame width': 'Gjerësia e kornizës së xhamit',
  'Aluminium finish': 'Përfundimi i aluminit', 'Reset to style defaults': 'Kthe vlerat e stilit',
  'CNC model': 'Modeli CNC', 'CNC routed model': 'Model i frezuar CNC', '◀ Previous model': '◀ Modeli i mëparshëm', 'Next model ▶': 'Modeli tjetër ▶',
  'Notch the sides (full-width channel)': 'Prerje në anësore (kanal në gjithë gjerësinë)', 'Top visible gap': 'Fuga e dukshme sipër', 'Mid visible gap': 'Fuga e dukshme në mes',
  'Vertical channel side': 'Ana e kanalit vertikal', 'Opening edge': 'Ana e hapjes', 'Left': 'Majtas', 'Right': 'Djathtas', 'Vertical channel width': 'Gjerësia e kanalit vertikal',
  'Side recess (front edge)': 'Tërheqja e anësores (buza e përparme)', 'Profile depth inset': 'Futja e profilit në thellësi', 'Profile lateral inset': 'Futja anësore e profilit',
  'Door width (manual)': 'Gjerësia e derës (me dorë)', '0 = off': '0 = joaktive', '= recess': '= tërheqja',
  // CNC families
  'Classic frame': 'Kornizë klasike', 'Double frame': 'Kornizë e dyfishtë', 'Triple frame': 'Kornizë e trefishtë', 'Shaker pocket': 'Xhep shaker', 'Shaker pocket + line': 'Xhep shaker + vijë',
  'Panels, vertical': 'Panele vertikale', 'Panels, horizontal': 'Panele horizontale', 'Panel grid': 'Rrjetë panelesh', 'Soft arch': 'Hark i butë', 'Double arch': 'Hark i dyfishtë', 'Cathedral': 'Katedrale',
  'Diamond': 'Romb', 'Cross': 'Kryq', 'Lines, vertical': 'Vija vertikale', 'Lines, horizontal': 'Vija horizontale', 'Frame + lines': 'Kornizë + vija', 'Diagonal': 'Diagonale',
  'Slats': 'Lamela', 'Chevron': 'Shevron', 'Combined': 'Të kombinuara', 'Drawer fronts': 'Frontet e sirtarëve', 'Modern lines': 'Vija moderne', 'Premium': 'Premium',
  'One-piece styles stay a single part in the cut list with the routing in its note; 5-piece doors list stiles, rails and panel.': 'Stilet një-copëshe mbeten një pjesë në listën e prerjes me frezimin në shënim; dyert me 5 pjesë listojnë anësoret, traversat dhe panelin.',
  'Anthracite aluminium': 'Alumin antracit', 'White powder-coated aluminium': 'Alumin i bardhë me bojë pluhur', 'Champagne anodised aluminium': 'Alumin i anodizuar shampanjë', 'Gold anodised aluminium': 'Alumin i anodizuar ari',
  'Vertical channel mounting': 'Montimi i kanalit vertikal', 'Automatic (outside on fridge housings)': 'Automatik (jashtë te strehët e frigoriferit)', 'In the door gap': 'Në hapësirën e derës', 'Outside the carcass side (48.3 mm)': 'Jashtë anësores së trupit (48.3 mm)',
  'Channels & fittings': 'Kanalet & mekanizmat', 'Channel finish': 'Përfundimi i kanalit', 'Same as fronts': 'Si frontet', 'Channel between every row': 'Kanal mes çdo rreshti',
  'Vertical channel on doors': 'Kanal vertikal te dyert', 'Quantity': 'Sasia', '— remove —': '— hiqe —', '+ Add fitting': '+ Shto mekanizëm',
  'No extra fittings. Add pull-outs, corner fittings, waste sorting or organisers — they go to the bill of materials and are checked against the unit size.': 'Pa mekanizma shtesë. Shto tërheqës, mekanizma këndi, ndarje mbeturinash ose organizues — shkojnë në listën e materialeve dhe kontrollohen me përmasat e elementit.',
  // style names
  'Slab (flat)': 'Pllakë (e sheshtë)', 'Shaker': 'Shaker', 'Slim shaker': 'Shaker i hollë', 'Wide-frame shaker': 'Shaker me kornizë të gjerë', 'Raised panel': 'Panel i ngritur',
  'Raised panel, slim frame': 'Panel i ngritur, kornizë e hollë', 'Routed frame line': 'Vijë kornize e frezuar', 'Routed frame line, narrow': 'Vijë kornize e frezuar, e ngushtë',
  'V-groove, vertical': 'Kanale V, vertikale', 'V-groove, horizontal': 'Kanale V, horizontale', 'Fluted (narrow vertical)': 'Me kanale të dendura vertikale', 'Reeded, horizontal': 'Me kanale të dendura horizontale',
  'Shaker with grooved panel': 'Shaker me panel me kanale', 'Frame + glass (doors)': 'Kornizë + xham (dyer)', 'Aluminium frame + glass (doors)': 'Kornizë alumini + xham (dyer)',
  'Frame & panel (5-piece)': 'Kornizë & panel (5 pjesë)', 'J-pull integrated edge': 'Buzë J e integruar',
  // channel families
  'Handleless top channel': 'Kanal i sipërm pa doreza', 'Handleless mid channel': 'Kanal i mesëm pa doreza', 'Integrated J-pull': 'Kapëse J e integruar', 'Flat channel 57/60': 'Kanal i sheshtë 57/60',
  'Slim channel 45/60': 'Kanal i hollë 45/60', 'Deep channel 57/73': 'Kanal i thellë 57/73', 'Soft-radius channel': 'Kanal me rreze të butë', 'Square-edge channel': 'Kanal me kënd të drejtë',
  'Round channel': 'Kanal i rrumbullakët', 'Mini channel': 'Kanal mini', 'Wide channel': 'Kanal i gjerë', 'L-profile classic': 'Profil L klasik', 'L-profile slim': 'Profil L i hollë', 'L-profile deep': 'Profil L i thellë', 'Full channel 57.6 / 70.2 (front under the profile)': 'Kanal i plotë 57.6 / 70.2 (fronti nën profil)', 'Top channel on this wall unit': 'Kanal sipër në këtë njësi muri',
  'With handles': 'Me doreza',
  // fitting groups
  'Lift-up fittings': 'Mekanizma ngritës', 'Drop-down flaps': 'Kapakë që ulen', 'Base pull-outs': 'Tërheqës bazë', 'Tall pull-outs': 'Tërheqës kolone', 'Pull-outs': 'Tërheqës', 'Corner fittings': 'Mekanizma këndi',
  'Wall unit fittings': 'Mekanizma muri', 'Waste sorting': 'Ndarje mbeturinash', 'Sink unit fittings': 'Mekanizma lavamani', 'Organisers': 'Organizues', 'Sliding doors': 'Dyer rrëshqitëse', 'Pocket doors': 'Dyer që futen anash',
  'Wardrobe fittings': 'Mekanizma gardërobe', 'Laundry': 'Lavanderi', 'Electric opening': 'Hapje elektrike', 'Push-to-open': 'Hapje me shtypje', 'Dampers': 'Amortizues', 'Lighting': 'Ndriçim', 'Table fittings': 'Mekanizma tavoline', 'Heavy-duty runners': 'Shina të rënda', 'Accessories': 'Aksesorë',
};
register.sq(SQ);
