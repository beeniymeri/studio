// The public plugin API (roadmap item 23). Plugins get a frozen object made here, never REGISTRY itself:
// the hooks in HOOKS are the supported, versioned surface (docs/PLUGINS.md); everything else in REGISTRY is
// internal and may change. Each hook needs a permission the user granted when installing the plugin.
//
// A plugin runs inside the page with the user's access — the permissions say what it was given through this
// API and what the user agreed to, they are not a sandbox. Install plugins only from people you trust.

import { REGISTRY, register } from './registry.js';
import { defaultSpec } from './cabinet.js';

export const API_VERSION = '1.0';

/** Permissions a manifest can ask for, with the words the install prompt shows. */
export const PERMISSIONS = {
  commands: 'Add commands to the Tools menu',
  catalog: 'Add units and categories to the catalogue',
  inspector: 'Add sections to the inspector',
  reports: 'Add report tabs',
  kinds: 'Add new kinds of objects, cabinet types and parametric textures',
  rules: 'Add design rules that run after every change, placement hooks, appliance checks and price adjustments',
  'model:read': 'Read the project (units, room, selection)',
  'model:write': 'Change the project (each change is one undo step)',
  storage: 'Keep its own settings in this browser',
  network: 'Talk to servers on the internet',
};

/** The hooks: name → [permission, (args) => registration]. */
const HOOKS = {
  command: ['commands', (name, fn, menu) => register.command(name, fn, menu && { menu: 'tools', group: 'Plugins', ...menu })],
  catalog: ['catalog', (items) => register.catalog(items)],
  category: ['catalog', (...names) => register.category(...names)],
  placeEntry: ['catalog', (kind, fn) => { (REGISTRY.placeEntry ||= {})[kind] = fn; }],
  inspector: ['inspector', (entry) => register.inspector(entry)],
  reportTab: ['reports', (entry) => register.reportTab(entry)],
  defKind: ['kinds', (kind, entry) => register.defKind(kind, entry)],
  cabinetType: ['kinds', (type, entry) => register.cabinetType(type, entry)],
  texture: ['kinds', (prefix, drawer) => { REGISTRY.textures[prefix] = drawer; }],
  constraint: ['rules', (fn) => REGISTRY.constraints.push(fn)],
  afterPlace: ['rules', (fn) => REGISTRY.afterPlace.push(fn)],
  applianceRule: ['rules', (rule) => (REGISTRY.applianceRules ||= []).push(rule)],
  instancePrice: ['rules', (fn) => (REGISTRY.instancePrice ||= []).push(fn)],
  sq: [null, (dict) => register.sq(dict)],
};
export const HOOK_NAMES = Object.keys(HOOKS);

const deepFreeze = (o) => { Object.freeze(o); for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v); return o; };
const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/**
 * The API object one plugin gets: { version, plugin, register: {…granted hooks}, app: {…}, model?: {…}, storage? }.
 * Hooks it was not granted throw, saying which permission is missing.
 */
export function createAPI(app, manifest, granted = []) {
  const has = (p) => !p || granted.includes(p);
  const deny = (hook, p) => () => { throw new Error(`Plugin "${manifest.name}" has no "${p}" permission (needed for register.${hook}).`); };
  const reg = {};
  for (const [hook, [perm, fn]] of Object.entries(HOOKS)) reg[hook] = has(perm) ? fn : deny(hook, perm);
  const M = app.model;
  const api = {
    version: API_VERSION,
    plugin: copy({ name: manifest.name, version: manifest.version, permissions: granted }),
    register: reg,
    /** A catalogue entry for register.catalog: the cabinet engine's defaults for `type` with your overrides (w, h, d, doors …). */
    catalogItem: ({ code, category, name, type = 'base', ...over }) => { const spec = defaultSpec(type, over); return { code, category, name, type, spec, w: spec.w, h: spec.h, d: spec.d }; },
    app: {
      toast: (msg) => app.toast(`${manifest.title || manifest.name}: ${msg}`),
      status: (msg) => app.status?.(msg),
      modal: (title, html, opts) => app.modal(title, html, opts),
      closeModal: () => app.closeModal(),
      run: (cmd) => app.cmd(cmd),
      projectName: () => app.projectName(),
      onStart: (fn) => fn(api),
    },
  };
  if (has('model:read')) {
    api.model = {
      instances: () => [...M.instances.values()].map(copy),
      definitions: () => [...M.definitions.values()].map(copy),
      definition: (id) => copy(M.definitions.get(id)),
      room: () => copy(M.room),
      selection: () => [...M.selection],
      select: (ids) => M.select(ids),
      on: (fn) => M.on((type, data) => { try { fn(type, copy(data)); } catch (e) { console.error(`Plugin ${manifest.name}:`, e); } }),
      ...(has('model:write') ? { op: (name, fn) => M.op(`${name} (${manifest.title || manifest.name})`, () => fn(M)) } : {}),
    };
  }
  if (has('storage')) {
    const key = (k) => `profin-plugin:${manifest.name}:${k}`;
    api.storage = {
      get: (k) => { try { return JSON.parse(localStorage.getItem(key(k))); } catch { return null; } },
      set: (k, v) => { try { localStorage.setItem(key(k), JSON.stringify(v)); return true; } catch { return false; } },
    };
  }
  return deepFreeze(api);
}

/** Check a plugin.json: returns the problems, [] when it is fine. */
export function checkManifest(m) {
  const e = [];
  if (!m || typeof m !== 'object') return ['plugin.json is not a JSON object'];
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(m.name || '')) e.push('name: lower-case letters, digits and -, 2 to 40 characters');
  if (!/^\d+\.\d+\.\d+([-+][\w.]+)?$/.test(m.version || '')) e.push('version: x.y.z');
  if (typeof m.entry !== 'string' || !/\.m?js$/.test(m.entry)) e.push('entry: the plugin\'s JavaScript module (….js)');
  if (String(m.api ?? '1').split('.')[0] !== API_VERSION.split('.')[0]) e.push(`api: this PROFIN has plugin API ${API_VERSION}, the plugin needs ${m.api}`);
  if (!Array.isArray(m.permissions)) e.push('permissions: a list (it may be empty)');
  else for (const p of m.permissions) if (!PERMISSIONS[p]) e.push(`permissions: "${p}" is not one of ${Object.keys(PERMISSIONS).join(', ')}`);
  return e;
}
