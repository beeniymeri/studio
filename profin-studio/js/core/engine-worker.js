// The cabinet engine in a worker (roadmap item 26): builds definitions (prims, parts, hardware, bounds) off the main
// thread for large projects. Modules that need three.js can't load here (workers have no import map); the main
// thread checks a sample of the results against its own builds before it uses any (js/core/engine-pool.js).
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; }, clear: () => store.clear() };

// modules that need three.js are skipped here on purpose: their "failed to load" messages are expected, not errors
const error = console.error.bind(console);
console.error = (...a) => { if (!/failed to load and was skipped/.test(String(a[0]))) error(...a); };

let cat = null;
self.onmessage = async (e) => {
  const { id, storage, defs } = e.data;
  try {
    if (storage) for (const [k, v] of Object.entries(storage)) store.set(k, v);
    cat ||= await import('./catalog.js');
    const { REGISTRY } = await import('./registry.js');
    const t0 = performance.now(), out = [];
    for (const d of defs) {
      try { out.push({ key: d.kind + JSON.stringify(d.spec), r: cat.buildDef(d) }); } catch { /* the main thread builds this one */ }
    }
    self.postMessage({ id, results: out, ms: performance.now() - t0, types: Object.keys(REGISTRY.cabinetTypes), failed: REGISTRY.failedModules || [] });
  } catch (err) { self.postMessage({ id, error: String(err?.message || err) }); }
};
