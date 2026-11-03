// PROFIN machine head set-up per machine (CNC workspace → Head): fixed drill bank spindles (banks V_X, V_Y,
// V_SINGLE, H_X, H_Y, H_SINGLE with offsets), tool-changer slots and routing rules. Machine settings are kept
// in this browser per machine id; an edited head replaces the profile's starter head everywhere
// (machine unit per op, simulator gang drilling, G-code tool numbers, audit).

import { setHeadSource, baseMachine, toolById } from './machining.js';

const KEY = 'profin-cnc-head';
const read = () => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (d) => { try { globalThis.localStorage?.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } };

export const BANKS = ['V_X', 'V_Y', 'V_SINGLE', 'H_X', 'H_Y', 'H_SINGLE'];
export const ROLES = ['SYSTEM32', 'MINIFIX_CAM', 'MINIFIX_EDGE', 'DOWEL', 'HINGE_CUP', 'GENERAL'];
export const DEFAULT_RULES = { preferFixed: true, hingeSource: 'ATC', routingSource: 'ATC', backGrooveSource: 'ATC', fallbackDrill: 'ATC', pitch: 32 };

/** Drill-bank presets (5 × 32 rows etc.) — starting points, the real spindle layout is on the machine plate. */
const sp = (id, bank, offset, tool, dia, role = 'SYSTEM32') => ({ id, bank, orient: bank.startsWith('H') ? 'H' : 'V', offset, tool, dia, role, enabled: true });
const row = (axis, n, pitch = 32) => Array.from({ length: n }, (_, i) => sp(`V${axis}${i + 1}`, `V_${axis}`, (i - (n - 1) / 2) * pitch, 'DRILL_5', 5));
export const HEAD_PRESETS = {
  SINGLE: { label: 'Single vertical spindle', fixed: () => [sp('V1', 'V_SINGLE', 0, 'DRILL_5', 5, 'GENERAL')] },
  BANK10: { label: 'Drill bank 10 (5 X + 5 Y, 32 mm)', fixed: () => [...row('X', 5), ...row('Y', 5)] },
  BANK17: { label: 'Drill bank 17 (+ horizontal 4 X / 2 Y)', fixed: () => [...row('X', 5), ...row('Y', 5), sp('VC15', 'V_SINGLE', 0, 'DRILL_15', 15, 'MINIFIX_CAM'), ...[-48, -16, 16, 48].map((o, i) => sp(`HX${i + 1}`, 'H_X', o, 'H_DRILL_8', 8, 'MINIFIX_EDGE')), ...[-16, 16].map((o, i) => sp(`HY${i + 1}`, 'H_Y', o, 'H_DRILL_8', 8, 'MINIFIX_EDGE'))] },
  GENERIC_5X32: { label: 'Generic 5 × 32 (+ 2 / 2 horizontal)', fixed: () => [...row('X', 5), sp('HX1', 'H_X', -16, 'H_DRILL_8', 8, 'MINIFIX_EDGE'), sp('HX2', 'H_X', 16, 'H_DRILL_8', 8, 'MINIFIX_EDGE'), sp('HY1', 'H_Y', -16, 'H_DRILL_8', 8, 'MINIFIX_EDGE'), sp('HY2', 'H_Y', 16, 'H_DRILL_8', 8, 'MINIFIX_EDGE')] },
};

const num = (v, lo, hi, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
/** Clean a head set-up: ≤ 80 fixed spindles on known banks (Ø 0.1–200), ≤ 120 tool-changer slots (Ø from the tool). */
export function sanitizeHead(h = {}) {
  const fixed = (h.fixed || []).filter((s) => s && BANKS.includes(s.bank)).slice(0, 80).map((s, i) => {
    const t = toolById(s.tool);
    return { id: String(s.id || `S${i + 1}`).slice(0, 12), bank: s.bank, orient: s.bank.startsWith('H') ? 'H' : 'V', offset: num(s.offset, -2000, 2000), tool: t ? t.id : 'DRILL_5', dia: num(s.dia ?? t?.dia, 0.1, 200, t?.dia || 5), role: ROLES.includes(s.role) ? s.role : 'GENERAL', enabled: s.enabled !== false };
  });
  const seen = new Set();
  const atc = (h.atc || []).map((a) => (Array.isArray(a) ? a : [a.slot, a.tool, a.enabled])).filter(([slot, tool]) => slot && toolById(tool)).slice(0, 120)
    .map(([slot, tool, en]) => [String(slot).toUpperCase().slice(0, 8), tool, en !== false]).filter(([slot]) => (seen.has(slot) ? false : seen.add(slot)));
  return { fixed, atc, rules: { ...DEFAULT_RULES, ...(h.rules || {}), pitch: num(h.rules?.pitch, 1, 100, 32) } };
}
/** Starter head of a machine profile (copied, so it can be edited). */
export function starterHead(machineId) {
  const m = baseMachine(machineId);
  return sanitizeHead({ fixed: (m.head?.fixed || []).map((s) => ({ ...s, enabled: true })), atc: (m.head?.atc || []).map(([slot, tool]) => [slot, tool, true]), rules: DEFAULT_RULES });
}
export function loadHead(machineId) {
  const s = read()[machineId];
  return s ? { ...sanitizeHead(s), status: s.status || 'USER_CONFIGURED_UNVERIFIED', updated: s.updated } : { ...starterHead(machineId), status: 'STARTER_VERIFY_MACHINE' };
}
export function saveHead(machineId, head) {
  const all = read();
  all[machineId] = { ...sanitizeHead(head), status: 'USER_CONFIGURED_UNVERIFIED', updated: new Date().toISOString() };
  return write(all) ? all[machineId] : null;
}
export function resetHead(machineId) { const all = read(); delete all[machineId]; write(all); }
export const headEdited = (machineId) => !!read()[machineId];

setHeadSource((id) => { const s = read()[id]; return s ? sanitizeHead(s) : null; });
