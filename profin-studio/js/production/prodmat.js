// PROFIN production materials:
//   • machine material aliases (per machine id, kept in this browser): key `material|decor|T.TT` →
//     the material name the saw / CNC software knows; lookup falls back to `material|*|T.TT`.
//   • production-material mode (project, saved in room.production): 'design' keeps the design boards,
//     'real' rewrites material + thickness per role from the project's role profile before any export.
//   • import of the machine's own material list (.hhm / .xml / .csv / .txt) to pick names from.

import { materialName, board, productionClass } from '../core/materials.js';

const KEY = 'profin-cnc-aliases';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage unavailable */ } };
export const DEFAULT_ALIAS_MACHINE = 'holzher_cut85';

export const aliasKey = (mat, decor, T) => `${mat}|${decor ?? ''}|${(+T || 0).toFixed(2)}`;
export const machineDB = (machineId) => { const d = read()[machineId] || {}; return { aliases: d.aliases || {}, materials: d.materials || [] }; };
export function lookupAlias(machineId, mat, decor, T) {
  const a = machineDB(machineId).aliases;
  return a[aliasKey(mat, decor, T)] || a[aliasKey(mat, '*', T)] || null;
}
export function setAlias(machineId, mat, decor, T, name, { anyDecor = false, role } = {}) {
  const all = read(), m = (all[machineId] ||= { aliases: {}, materials: [] });
  m.aliases ||= {};
  const k = aliasKey(mat, anyDecor ? '*' : decor, T);
  if (!name) delete m.aliases[k];
  else m.aliases[k] = { machine_material: String(name).trim(), material: mat, decor: anyDecor ? '*' : decor, thickness: +T, ...(role ? { role } : {}), updated_at: new Date().toISOString() };
  write(all);
  return m.aliases[k] || null;
}
export function saveMachineMaterials(machineId, list) {
  const all = read(), m = (all[machineId] ||= { aliases: {}, materials: [] });
  const seen = new Set((m.materials || []).map((x) => `${x.name.toLowerCase()}|${x.format}`));
  for (const x of list) { const k = `${x.name.toLowerCase()}|${x.format}`; if (!seen.has(k)) { (m.materials ||= []).push(x); seen.add(k); } }
  write(all);
  return m.materials;
}

/** Material names from a machine material file: HOLZ-HER .hhm, XML attributes, or key = value text / CSV. */
export function parseMachineMaterials(fileName, text) {
  const ext = (fileName.match(/\.[^.]+$/)?.[0] || '').toLowerCase(), s = String(text).replace(/^﻿/, '');
  const T = (n) => +(String(n).match(/(\d+[.,]?\d*)\s*mm/i)?.[1] || '0').replace(',', '.') || 0;
  const pick = (names) => names.find((n) => /MDF|HDF|MEL|PANEL|16mm|18mm|19mm|22mm/i.test(n)) || names[0];
  const stem = fileName.replace(/\.[^.]+$/, '');
  if (ext === '.hhm' || /^"?HHOS VS/.test(s)) {
    const lines = s.split(/\r?\n/), oe = lines.find((l) => /^OE/.test(l)) || '', m0 = lines.find((l) => /^M0 /.test(l)) || '';
    const names = [...oe.matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter(Boolean);
    const nums = (m0.replace(/^M0\s*/, '').match(/-?\d+(?:[.,]\d+)?/g) || []).map((v) => +v.replace(',', '.'));
    const name = pick(names) || stem;
    return [{ name, sheetL: nums[1] || nums[0] || 0, sheetW: nums[2] || nums[1] || 0, T: T(name), format: 'HHM', source: fileName }];
  }
  if (ext === '.xml' || /^\s*</.test(s)) {
    const out = [];
    for (const m of s.matchAll(/\b(?:MatCode|Material|MaterialName|Decor|Name)\s*=\s*"([^"]+)"/g)) out.push(m[1]);
    return [...new Set(out)].map((name) => ({ name, T: T(name), format: 'XML', source: fileName }));
  }
  const out = [];
  for (const l of s.split(/\r?\n/)) {
    const kv = l.match(/^\s*(?:material|matcode|decor|board)\s*[:=]\s*(.+)$/i);
    if (kv) out.push(kv[1].trim());
    else if (ext === '.csv' && l.trim() && !/^material|^name/i.test(l)) out.push(l.split(/[;,\t]/)[0].replace(/"/g, '').trim());
  }
  return [...new Set(out.filter(Boolean))].map((name) => ({ name, T: T(name), format: ext.slice(1).toUpperCase() || 'TXT', source: fileName }));
}

// ------------------------------------------------------------------ production-material mode
export const PROD_ROLES = [['body', 'Carcass'], ['front', 'Fronts'], ['back', 'Back panels'], ['drawer', 'Drawer boxes'], ['plinth', 'Kickboards'], ['filler', 'Fillers & end panels']];
export function roleKey(role) {
  if (role === 'Front' || role === 'Frame') return 'front';
  if (role === 'Back') return 'back';
  if (/^Drawer/.test(role)) return 'drawer';
  if (role === 'Kick') return 'plinth';
  if (role === 'EndPanel' || role === 'Filler') return 'filler';
  return 'body';
}
export const productionSettings = (src) => ({ mode: 'design', machine: DEFAULT_ALIAS_MACHINE, roles: {}, ...(src?.room?.production || src?.production || {}) });

/**
 * Material of a cut-list row as it goes to the machine: REAL mode swaps material/thickness from the
 * role profile, then the machine alias gives the machine's own material name.
 */
export function productionMaterial(job, row) {
  const S = productionSettings(job);
  const src = { mat: row.mat, T: row.T };
  let mat = row.mat, T = row.T, real = false;
  // project classification (Material roles & profiles): class + thickness per role — after the explicit
  // production settings, before the board's own data
  let pc = null;
  try { pc = productionClass(row.role, row.mat, row.T); } catch { pc = null; }
  if (S.mode === 'real') {
    const p = S.roles?.[roleKey(row.role)] || {};
    if (p.mat) { mat = p.mat; real = true; }
    if (+p.T > 0) { T = +p.T; real = true; }
    else if (pc?.industrial && +pc.t > 0 && +pc.t !== +T) { T = +pc.t; real = true; }
  }
  const decor = materialName(mat);
  const alias = lookupAlias(S.machine || DEFAULT_ALIAS_MACHINE, mat, decor, T);
  return { mat, T, decor, matName: alias?.machine_material || decor, machineMat: alias?.machine_material || '', sourceMat: src.mat, sourceT: src.T, real, grain: board(mat)?.grain ? 1 : 0, prodClass: pc?.name || '' };
}

/** Distinct material|decor|thickness keys used by the job (for the alias editor). */
export function materialKeys(job) {
  const m = new Map();
  for (const u of job.units) for (const p of u.data.parts) {
    if (p.role === 'Glass' || p.role === 'Worktop') continue;
    const pm = productionMaterial(job, p), k = aliasKey(pm.mat, pm.decor, pm.T);
    const e = m.get(k) || m.set(k, { key: k, mat: pm.mat, decor: pm.decor, T: pm.T, machineMat: pm.machineMat, pieces: 0, roles: new Set() }).get(k);
    e.pieces += p.qty; e.roles.add(roleKey(p.role));
  }
  return [...m.values()].map((e) => ({ ...e, roles: [...e.roles] }));
}
