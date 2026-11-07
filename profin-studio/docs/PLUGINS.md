# Writing a PROFIN Studio plugin

A plugin is a JavaScript module and a `plugin.json` on any web server. A user installs it in **Tools ▸ Plugins…** by pasting the URL of its `plugin.json`. PROFIN shows what the plugin asks for, and when the user allows it, imports the module and calls its `activate(api)`. Installed plugins load again at every start-up.

The sample plugin is in [`plugins/hello-profin/`](../plugins/hello-profin/). Copy that folder to start your own; it can live in its own repository.

Plugin API version: **1.0** (`js/core/api.js`). Within 1.x, hooks are only added, never changed.

## plugin.json

```json
{
  "name": "hello-profin",
  "title": "Hello PROFIN",
  "version": "1.0.0",
  "author": "You",
  "description": "What it does, in a sentence or two.",
  "api": "1",
  "entry": "index.js",
  "permissions": ["commands", "reports", "model:read"]
}
```

| Field | |
|---|---|
| `name` | Lower-case letters, digits and `-`, 2 to 40 characters. It must be unique among installed plugins. |
| `version` | `x.y.z` |
| `entry` | The module, relative to `plugin.json` or a full URL. |
| `api` | The plugin API major version it was written for (`"1"`). |
| `permissions` | What it needs. Ask for the least. |

## Permissions

| Permission | Gives |
|---|---|
| `commands` | `register.command` |
| `catalog` | `register.catalog`, `register.category`, `register.placeEntry` |
| `inspector` | `register.inspector` |
| `reports` | `register.reportTab` |
| `kinds` | `register.defKind`, `register.cabinetType`, `register.texture` |
| `rules` | `register.constraint`, `register.afterPlace`, `register.applianceRule`, `register.instancePrice` |
| `model:read` | `api.model`: `instances()`, `definitions()`, `definition(id)`, `room()` (copies), `selection()`, `select(ids)`, `on(fn)` |
| `model:write` | `api.model.op(name, fn)`: `fn(model)` changes the project as **one undo step**. Change the model only here. |
| `storage` | `api.storage.get(key)` and `set(key, value)`, kept in this browser under the plugin's name |
| `network` | Says that the plugin talks to other servers. The user sees it at install. |

A hook the plugin was not granted throws an error that names the missing permission.

A plugin runs inside the page with the user's access. The permissions say what it gets through this API and what the user agreed to; they are not a sandbox. Users should install plugins only from people they trust.

## The api object

```js
export function activate(api) {
  api.version;                 // '1.0'
  api.plugin;                  // { name, version, permissions }
  api.register.command('my-cmd', (app) => { … }, { label: 'My command', desc: 'Shown in Tools ▸ Plugins and Ctrl K' });
  api.app.toast('Hello');      // also: status(msg), modal(title, html, opts), closeModal(), run(cmd), projectName()
  api.catalogItem({ code, category, name, type: 'base', w: 450 });   // a catalogue entry with the engine's defaults
}
```

The object is frozen. `activate` may be `async`; the default export works too.

## Hooks

Hook | Arguments | Notes
---|---|---
`command(name, fn, menu?)` | `fn(app)`; `menu = { label, desc?, group? }` | With `menu`, the command appears in the Tools menu (group "Plugins" unless given) and in Ctrl K; without it, it can still be run by name.
`catalog(items)` | `[{ code, category, name, type, spec, w, h, d }]` | Use `api.catalogItem(…)` for the spec.
`category(...names)` | | New catalogue categories, after the built-in ones.
`placeEntry(kind, fn)` | `fn(app, key)` | Placing a catalogue entry of your own kind.
`inspector(entry)` | `{ id, title, applies(spec, def), html(spec, helpers), kinds? }` | A cabinet section by default; `kinds: ['panel', …]` for other kinds. Fields with `data-bind="spec.path"` edit the spec.
`reportTab(entry)` | `{ id, label, html(model, ctx), actions?(model, ctx) }` | A tab in Reports.
`defKind(kind, entry)` | `{ build(def, lookup), describe(def), placement(def) }` | A new kind of object, with its own geometry (prims).
`cabinetType(type, entry)` | `{ label, floor, build(spec, kit) }` | A new cabinet type for the cabinet engine.
`texture(prefix, drawer)` | | Parametric textures for material types `prefix:…`.
`constraint(fn)` | `fn(model, { defs, insts, room, all })` → note, notes or nothing | Runs after every op, inside it. Its corrections join the same undo step, and the note says why.
`afterPlace(fn)` | `fn(instanceId, { wall })` | After a placement is committed.
`applianceRule(rule)` | See `js/modules/appliance-rules.js` | A planning check with an optional fix.
`instancePrice(fn)` | See `js/core/pricing.js` | Adjusts a unit's price.
`sq(dict)` | `{ 'English': 'Shqip' }` | Albanian strings for what the plugin shows.

Everything else in `REGISTRY` is internal and may change without notice.

## Hosting

- Serve `plugin.json` and the module over HTTPS (or `http://localhost` while developing).
- The module must have a JavaScript MIME type.
- On another origin than PROFIN, the server must send CORS headers (`Access-Control-Allow-Origin`), because module imports across origins need them.
- GitHub Pages, Netlify, Vercel or a CDN all work.

## Switching off and removing

In **Tools ▸ Plugins…** a plugin can be switched off or removed. Both take effect after a reload, because registered hooks stay until the page reloads. A plugin that fails to load is skipped at start-up, and the dialog shows its error.
