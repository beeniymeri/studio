# PROFIN Studio — presentation round: data contracts

One section per team. Re-read before editing; edit only your own section.

## Team A — one-click staging

Files: `js/modules/staging.js` (planner, presets, tag, commands, UI, viewer hook), `js/modules/decor-items.js`
(27 procedural items, 79 variants, materials + PROFIN Render presets). Small additive core edits: `js/ui/reports.js`
`collect()` skips `def.staging`; `js/ui/drawings.js` walk skips `def.staging`; `js/ui/dialogs.js` wizard field
"Add styling" (`o.staging`: 0 none, 1 minimal, 2 lived-in, 3 showroom); `js/modules/index.js` module line.

### Data
- `def.kind === 'staged'`, `def.staging === true`, `spec: { item, v, …options }` (options: `h` stool seat height,
  `drop` pendant cable, `L` runner length, `W`/`D` rug size, `p` art print). One definition per distinct spec; copies share it.
  Build returns prims, `parts: []`, `hardware: []`. Prims are `t: 'sx'` (lathe / rounded box / tube / leaf / sheet,
  drawn by a `viewer.primObject` wrapper) plus native `sphere` bulbs (`role: 'Lamp'`, so PROFIN Render lights pendants).
  Every prim has `tag: 'Staging'`, `role: 'Decor'`, and `min`/`size` (local box).
- `instance.stg = { k: slot key, p: placed pos, r: placed rot }` marks auto-placed items (moved = pos/rot differs).
- `instance.stgOff = true`: a simple decor accessory (wizard coffee machine, fruit bowl, vase, plant) the staging stands in
  for. Hidden in the viewer/render only while the Staging tag is on; still in the model, reports and drawings unchanged.
- `model.room.staging = { preset, seed, keys, removed }` (keys deleted by the user are not brought back by Restage).
- Tag `Staging` is appended to `TAGS` (Tags list toggle).

### API (`app.STAGING` and module exports)
- `styleKitchen(app, preset, seed?)`, `restage(app)`, `unstage(app)` — each one undo step.
- `planStaging(model, buildDef, { preset, seed, skip, keep })` → `{ items: [{ key, spec, pos, rot }] }` (pure).
- `auditStaging(model, buildDef)` → `[{ id, item, issue }]`: collisions, keep-clear zones, overhangs (pure).
- Commands: `staging` (dialog), `staging-livedin`, `staging-shuffle`, `staging-restage`, `staging-remove`.
  Buttons anywhere may use `data-stg-run="livedin|shuffle|restage|remove|dialog"` (works while rendering).
- Render panel: a "✨ Stage it" row is added under the panel head (MutationObserver, no panels.js edit); after a
  change while rendering it calls `studio.applySettings({ rebuildScene: true })`.

### Rules the planner keeps
Sink ±150 mm + tap, hob ±200 mm (and up to the ceiling), hood, worktop cut-outs, appliance and dishwasher fronts
(750 mm; 450 mm for flat rugs), run walkways (900 mm), door swings; odd groups, tallest at the back, leaning pieces
only against wall (not windows); 22 mm from worktop edges; 25 mm under wall units; foliage has its own collision box.

## Team B — photographer camera, finish variations, presentation sheet

Files: `js/modules/photographer.js`, `js/modules/presentation.js`; small additive edits in `js/view/viewer.js`
(lens shift), `js/view/render.js` (`syncCamera`, scene lens in batches, `before` step, 1280×720 output),
`js/render/engine.js` + `js/render/shaders/integrator.wgsl` (camera shift uniform), `js/ui/panels.js` (one hook line).

### Shift lens (two-point perspective)
- `viewer.setLensShift(cam, sx, sy)` — off-centre frustum, shift in frame widths / heights (three.js view offset; the
  camera's aspect is kept). `viewer.lensShift(cam)` → `[sx, sy]`. Shift 0 = the ordinary camera (no view offset).
- `viewer.levelCamera(cam = viewer.camera, target = controls.target, maxShift = 0.5)` — keeps the camera level and
  frames the target with a vertical shift (idempotent; derived from position + target). Beyond ±0.5 the rest stays a
  tilt; near-vertical views (> 75°) get no shift. `viewer.straight = true` applies it every frame (render views).
- PROFIN Render: `ProfinRenderer.setCamera({ …, shift: [sx, sy] })` (`FrameU.lens_shift`, see PROFIN_RENDER.md).
  `RenderStudio.syncCamera` passes the viewer's shift, so viewport and render frame identically.
- `RenderStudio.settings.straight` (default **true**): "Straighten verticals" for render views. `studio.set({ straight })`
  and `studio.set({ fov })` change only the camera (no scene rebuild).

### Scenes (optional fields, old scenes unchanged)
`model.scenes[i]` may carry `fov` (vertical °), `straight` (bool), `dof` (aperture mm) + `focus` (mm),
`focal` (mm, full-frame equivalent, info), `photo: true`, `shot` (corner | elevation | island | three | detail |
doorway | reverse). `viewer.cameraState()` now also stores `fov`; `applyCameraState` restores it.
`RenderStudio.renderBatch` applies a scene's lens (`applySceneLens`) and, for list items with `before(studio)`, awaits
that step first (used for finish variations). Batch items need `name`, `p`, `t`.

### Photographer API (`photographer.js`)
- `findBestViews(app)` → `[{ key, name, scene, subject, ids, focal, vis, clutter, score, thumb }]` (4–6 shots).
- `proposeShots(sceneData(app))` (pure, Node-testable), `frameShot`, `runsOf`, `insideRoom`, `lineOfSight`.
- `glShot(app, scene, w, h)` → data URL of the exact WebGL frame of a scene (same projection as PROFIN Render).
- `addShotScenes(app, shots)` (one undo step), `renderScenes(app, scenes)` → `[{ name, url }]`.
- `RENDERS` (= `REGISTRY.photoRenders`): session map scene name → rendered PNG (not saved with the project).
- `focalToFov(mm, aspect)` / `fovToFocal(fov, aspect)`: 36 mm on the long side.
- `REGISTRY.renderPanel`: array of `(ui, studio, { chk, range, opt }) => html` sections appended to the Render
  panel (panels.js). Other teams may push their own render-panel sections here.

### Presentation API (`presentation.js`)
- Finish combo: `{ name?, style?, front?, worktop?, handle? (metal finish key), floor?, splash? }`;
  `applyCombo(snapshotObject, combo)`, `currentFinishes(model)`, `finishChoices(model)` (project / swatch materials of the matching groups first: Fronts, Worktops, Metals, Floors; splashback also Glass and Walls — e.g. a pasted tile swatch), `comboName(combo)`.
- `renderVariations(app, combos, { view })` → `[{ combo, name, url }]` (model switched with `model.restore`, no undo
  entries, restored at the end); `recompileStudio(app)` recompiles the running render, reusing the BVH when the
  triangles are unchanged; `comparisonSheet(app, results)` → PNG data URL.
- `presentationHTML(app, { hero, shots, plan, lang: 'en'|'sq', price: false })` → A3 landscape HTML;
  `openPresentation(app, { scenes, lang, price, render })` opens it in a print window; `finishLegend(app)`, `planSVG(app)`.
- Commands: `best-views`, `straighten-verticals`, `finish-options`, `presentation-sheet` (Tools ▸ Presentation, and
  buttons in the Render panel's Camera section).

## Team C — material from a swatch picture

Files: `js/modules/swatch.js` (new); `js/ui/dialogs.js` (`showImportTexture` now opens the swatch dialog, the old
plain import is kept as `showPlainImport` fallback). Small additive edits: `js/core/model.js` (`assetsJSON` also
writes the assets materials use), `js/core/materials.js` (`paletteGroups` also lists swatch materials under their use),
`js/modules/index.js` (module line).

### Getting a picture in
- Ctrl+V anywhere (not in a text field): a clipboard picture opens the swatch dialog; without a picture the in-app
  paste of units runs as before. A capture `keydown` listener lets the browser's `paste` event through (main.js would
  `preventDefault` it) and falls back to `app.cmd('paste')` after 250 ms when no paste event arrives.
- Drop on the Materials tab → dialog. Drop on a front / carcass / worktop / panel / model part or a wall in the 3D
  view → dialog with that use preselected, **Add and apply** paints it there (`app.paint`). Drops on the floor or empty
  space still go to the floor-plan import.
- File: Tools ▸ Materials ▸ "Material from a swatch image…" (`swatch-material`), "Paste a swatch picture"
  (`swatch-paste`, Clipboard API), and the material manager's "+ Photo…".
- API: `openSwatch(app, fileOrBlobOrDataURL, { target?, extra?, name? })`; `app.swatch.open(...)`.

### Material record (`model.materials[]`, a normal `U-…` material)
`{ code, name, group, mm, roughness, t, color, image (≤ 256 px JPEG preview), physical: 'swatch-<kind>-<finish>',
grain, asset, swatch: { v: 1, kind: board|stone|tile|paint|metal, finish: supermatt|matt|satin|gloss, aspect (mmH/mmW),
relief (0–1), grainDir: v|h|none, variety, flatten, wb, tile?: { w, h, grout, groutColor, layout: stack|half } } }`
plus `tex: 'wood'` (wood boards), `clearcoat: 1` (gloss boards/paint) and `sheetL/sheetW` (stone) for the production
class. `mm` = width of one repeat; height = `mm × swatch.aspect`. Paint has no picture (colour only). Records without
`swatch` (old photo materials) are untouched. Works with Paint, `boardsIn()` (finish variations), the cut list and quote.

### Asset (`model.assets`, saved with the project, IndexedDB for the autosave)
`{ id: 'SW…', type: 'swatch', name, data (JPEG data URL of the seamless repeat, ≤ ~2048 px), px: [w, h], created }`,
referenced by `material.asset`. `restoreSwatchAssets(app)` brings missing ones back from IndexedDB.

### Look
- PROFIN Render presets `swatch-<kind>-<finish>` are added to `PRESETS` at load (no `roughness` field: the material's
  roughness × the derived roughness map is used). Gloss boards / paint = clear coat, polished stone = coat 1 / 0.05,
  honed = none, glazed tiles = coat, metal = metallic (satin = anisotropic brushing).
- Viewport: `viewer.material` / `viewer.imageTexture` are wrapped at start-up (no viewer.js edit): swatch materials get
  the seamless map, a derived normal map (`normalScale = relief`) and roughness map (G multiplier), and become
  `MeshPhysicalMaterial` when the finish has a coat. The path tracer reads the same textures (`map` sRGB,
  `normalMap` / `roughnessMap` linear).

### Image pipeline (pure, Node-testable exports)
`suggestCrop` (white margins, text/logo bands, coloured caption strips) → `wbGains` (from the border) →
`flattenLighting` (quadratic + soft residual fit of log-luminance) → `makeTileable` (min-error boundary cuts, no
mirroring) → `varietyTexture` (2 × 2 shifted / 180°-turned cells with cuts) or `composeTiles` (grout, stacked or
half-offset, random 90° turns) → `deriveMaps`. `processSwatch(srcCanvas, state, maxSide)` runs it all.
