// Extension registry. Feature modules (js/modules/*.js) register what they add here instead of
// editing the core files, so modules stay independent and can be ported/maintained separately.
//
// Modules must not import js/core/catalog.js (catalog.js imports the modules).

export const REGISTRY = {
  /** Extra catalog items: { code, category, name, type, spec, w, h, d } (spec from defaultSpec + overrides). */
  catalog: [],
  /** Extra catalog categories, in display order (appended after the built-in ones). */
  categories: [],
  /** Cabinet types: type → { label, floor, build(spec, kit) }. `kit` = { cutList, bounds, LEG_STYLES, HANDLES }. */
  cabinetTypes: {},
  /** Extra definition kinds: kind → { build(def, lookup), describe(def), placement(def) }. */
  defKinds: {},
  /** Inspector sections for cabinets: [{ id, title, applies(spec), html(spec, helpers) }]. Fields use data-bind="spec.path". */
  inspector: [],
  /** Report tabs: [{ id, label, html(model, ctx), actions?(model, ctx) }]. */
  reportTabs: [],
  /** Commands: name → (app) => void. Shown in menus via `menu`. */
  commands: {},
  /** Menu entries: [{ menu: 'file'|'edit'|'view'|'tools', label, cmd }]. */
  menu: [],
  /** Albanian translations for strings a module shows: { 'English text': 'Shqip' }. */
  sq: {},
  /** Parametric texture providers: prefix → drawer for material types 'prefix:…' (see textures.js). */
  textures: {},
  /** Callbacks run once the app has started: (app) => void. */
  onStart: [],
  /** Optional project title for drawings/offers: (model) => string. */
  projectTitle: null,
  /** After a placement is committed (its own op): (instanceId, { wall }) => void; may amend that op. */
  afterPlace: [],
  /** Rules run after every op, inside it: (model, { defs, insts, room, all }) => note | note[] | void (js/core/constraints.js). */
  constraints: [],
  /** Scene hooks: save(app, scene) when a view is saved as a scene (inside its op); apply(app, scene) when one is opened;
   *  row(scene, i) → extra buttons (data-act) on its row; acts[act](app, scene, i) handles them. */
  scenes: { save: [], apply: [], row: [], acts: {} },
  /** Extra HTML under the Outliner's tag (layer) list: [(app) => html]. */
  tagsPanel: [],
};

export const register = {
  catalog: (items) => REGISTRY.catalog.push(...items),
  category: (...names) => { for (const n of names) if (!REGISTRY.categories.includes(n)) REGISTRY.categories.push(n); },
  cabinetType: (type, entry) => { REGISTRY.cabinetTypes[type] = entry; },
  defKind: (kind, entry) => { REGISTRY.defKinds[kind] = entry; },
  inspector: (entry) => REGISTRY.inspector.push(entry),
  reportTab: (entry) => REGISTRY.reportTabs.push(entry),
  sq: (dict) => Object.assign(REGISTRY.sq, dict),
  command: (name, fn, menu) => { REGISTRY.commands[name] = fn; if (menu) REGISTRY.menu.push({ ...menu, cmd: name }); },
};
Object.freeze(register); // plugins get the public hooks through js/core/api.js (docs/PLUGINS.md); REGISTRY itself is internal
