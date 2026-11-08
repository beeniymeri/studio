// Large projects (roadmap item 26): before the viewer builds a big project (WORKER_MIN units or more), the cabinet
// engine runs in a worker and fills the build cache, so opening it doesn't freeze the page. A sample of the worker's
// results is rebuilt here and compared first; any difference (a module the worker could not load, a setting it did
// not see) switches the worker off for the session and everything is built here as before.
import { REGISTRY } from './registry.js'; // catalog.js is loaded when needed: it imports the modules, and performance.js imports this

export const WORKER_MIN = 100;
const KINDS = new Set(['cabinet', 'worktop', 'accessory']);
let worker = null, seq = 0, broken = false;
export const engineStats = { runs: 0, built: 0, used: 0, ms: 0, broken: null };

/** Definitions the worker can build (plain engine kinds, no module kinds, no groups), one per distinct spec. */
function buildable(model) {
  const seen = new Set(), out = [];
  for (const d of model.definitions.values()) {
    if (!KINDS.has(d.kind) || REGISTRY.defKinds[d.kind]) continue;
    const key = d.kind + JSON.stringify(d.spec);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: d.kind, spec: d.spec });
  }
  return out;
}
/** The settings the engine reads (this app's own keys, small ones). */
function storageSnapshot() {
  const out = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); const v = localStorage.getItem(k); if (/^profin/.test(k) && v.length < 200000) out[k] = v; } } catch { /* storage off */ }
  return out;
}

/** Build the project's definitions in the worker and prime the cache. Resolves to the number used (0 = nothing). */
export async function prebuild(model, { timeout } = {}) {
  if (broken || typeof Worker === 'undefined') return 0;
  const { buildDef, primeCache } = await import('./catalog.js');
  const defs = buildable(model);
  if (defs.length < 8) return 0;
  // a cold worker first loads the engine and every module (most of its time); a warm one answers in milliseconds
  timeout ??= worker ? 4000 : 12000;
  worker ||= new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
  const id = ++seq, t0 = performance.now();
  const res = await new Promise((resolve) => {
    const t = setTimeout(() => { worker.removeEventListener('message', on); resolve(null); }, timeout);
    const on = (e) => { if (e.data.id !== id) return; clearTimeout(t); worker.removeEventListener('message', on); resolve(e.data); };
    worker.addEventListener('message', on);
    worker.postMessage({ id, storage: storageSnapshot(), defs });
  });
  engineStats.runs++;
  if (!res || res.error || !res.results?.length) return 0;
  // the check: one of each kind and cabinet type (and the first and last) built here must come out the same
  const byType = new Map();
  const defOf = new Map(defs.map((d) => [d.kind + JSON.stringify(d.spec), d]));
  for (const r of res.results) { const d = defOf.get(r.key), k = `${d?.kind}|${d?.spec?.type || ''}`; if (!byType.has(k)) byType.set(k, r); }
  const sample = [...new Set([res.results[0], ...byType.values(), res.results.at(-1)])].slice(0, 24);
  for (const s of sample) {
    const d = defOf.get(s.key);
    if (!d || JSON.stringify(buildDef(d)) !== JSON.stringify(s.r)) {
      broken = true; engineStats.broken = `worker result differs for ${s.key.slice(0, 60)}…`;
      console.warn('Cabinet engine worker switched off:', engineStats.broken);
      return 0;
    }
  }
  const n = primeCache(res.results);
  Object.assign(engineStats, { built: engineStats.built + res.results.length, used: engineStats.used + n, ms: Math.round(performance.now() - t0), workerMs: Math.round(res.ms) });
  return n;
}
