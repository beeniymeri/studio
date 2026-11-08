# PROFIN Studio — engineering roadmap

How to build the features that take the studio from a strong planner to the first choice for kitchen and furniture
makers. Each item names where it plugs into the code, the steps in order, the size (S = days, M = one to two weeks,
L = three to six weeks, XL = a quarter), and what "done" means. Items are grouped into phases of about a quarter each.

Conventions used throughout:

- Every change to the model goes through `model.op(name, fn)` (`js/core/model.js`) so undo, versions and autosave keep
  working. Never mutate definitions or instances outside an op.
- New behaviour is a module in `js/modules/` registered through `js/core/registry.js` (`register.command`,
  `register.inspector`, `register.reportTab`, `register.catalog`, `REGISTRY.onStart`). Core files change only when a
  hook is missing; add the hook, then build the feature as a module.
- Anything the user types or sees gets an Albanian string (`register.sq` or `js/ui/i18n.js`) and a line in `README.md`.
- Verify in the headless walkthrough (Playwright with locally served three.js; see the `tools/` scripts referenced in
  the README) before merging. Renderer changes need a real GPU: ask for a render from a machine that has one.

---

## Phase 1 — win the designer's hour

### 1. Precision input while moving and rotating (M)

Goal: start a move, type `600`, Enter, and the selection moves exactly 600 mm along the drag direction; type an angle
during a rotate. The same for the Push/Pull tool.

Where: `js/view/viewer.js` (gizmo events `onGizmoDrag`, `onGizmoChange`, `startPush`, `updatePush`), the Measurements box in
`js/main.js` (`bindVCB`).

Steps:
1. In `onGizmoDrag(start)` record the drag start positions of the selection and the axis the gizmo is on
   (`this.gizmo.axis`). Keep a `this.dragInfo = { ids, from: Map(id → pos), axis, dir }` while dragging.
2. On gizmo `objectChange`, also update the status bar with the live delta (already emitted as `dragging`); add the
   axis letter so the user sees "Move X: 412 mm".
3. Extend `bindVCB` so that when `viewer.dragInfo` exists (or existed in the last two seconds), Enter applies the typed
   value as the exact delta along `dir` from `from`: `viewer.applyExactMove(value)` runs `model.op('Move', …)` and
   clears `dragInfo`. Rotation: `applyExactRotate(deg)` about the selection centre (reuse `rotateSelected` in main.js).
4. Push/Pull: `updatePush` already shows `key = value`; add `applyExactPush(value)` that sets the face's dimension.
5. Typing digits while the canvas has focus should focus the Measurements box (the library already does this for `/`):
   in `bindKeys`, a digit key with no modifier while a drag is active or a selection exists focuses `#vcb` and inserts
   the digit.
6. Axis lock: while a gizmo drag is active, the arrow keys set `dragInfo.axis` and the gizmo's `showX/showY/showZ`.

Done when: a move of 600 typed during a drag lands within 0.1 mm; the undo list shows one step; the walkthrough script
drags a unit, types a value and reads the instance position.

### 2. Inference engine (L)

Goal: while placing or moving, the pointer snaps to endpoints, midpoints, face centres, edge extensions and wall lines
of neighbouring objects, with a coloured dot and a label ("Endpoint", "On axis", "Midpoint").

Where: `js/view/viewer.js` (`snapToNeighbors`, `updatePlacement`, `onMove`, `bboxLines`), a new `js/view/inference.js`.

Steps:
1. Build an **inference index** per frame of interaction: for every visible instance, its oriented box corners (from
   `instanceBounds`) and face centres; for walls, their start, end and mid points. Cache it and rebuild on model events.
2. In `inference.js`, `find(pointerRay, candidates, tolerancePx)` projects candidates with `viewer.project` and returns
   the closest within tolerance, with its kind. Also test the pointer against the extension lines of the current
   object's edges (project an infinite line, measure screen distance).
3. `updatePlacement` and the move drag ask `inference.find` first; if a hit exists, the position is adjusted so the
   moving object's nearest corner lands on the hit (corner-to-corner), then falls back to the magnetic snap.
4. Draw the cue: a small sphere or ring sprite at the hit (green endpoint, cyan midpoint, magenta on-face, red/green/blue
   on-axis) and a `.dim-label` style text. Reuse the label element pattern (`makeLabel`).
5. Lock with Shift: holding Shift keeps the current inference active while the pointer moves (SketchUp behaviour).
6. Setting: Display menu → "Inference" toggle, stored in `localStorage`.

Done when: dragging a unit toward another makes its corner click onto the neighbour's corner at any angle; a wall
drawn from the end of another wall starts exactly there; the cue appears within one frame.

### 3. Smart wall runs (L)

Goal: units placed against a wall form a run; gaps are detected and filled; a run can be edited as one thing.

Where: new `js/modules/runs.js`; uses `wallFrame`, `projectOnWall` (`js/core/room.js`), `instanceBounds`, the existing
`wallItems`, `gapsOf` and `fillerSuggestions` in `js/modules/project.js` (the wall layout module).

Steps:
1. Define a run as the ordered list of instances glued to the same wall (`inst.glued === wallId`, which placement already
   sets) sorted by their offset along the wall. `runs.js` computes `runsOf(model)` → `[{ wallId, items, gaps }]`.
2. On placement commit next to a wall, if the unit overlaps a neighbour by less than its width, slide it to the first
   free offset (`model.op('Place', …)`) and show a toast with the remaining gap.
3. Gap handling: for a gap under 60 mm propose a filler (panelDef filler, already in the wizard code); for a gap that fits
   a catalogue width propose that unit (search `CATALOG` by type and width, prefer the current series). Offer both in a
   small popover anchored to the gap in 3D (a `.floating` element positioned with `viewer.project`).
4. Run inspector: select any unit → section "Run" (registered with `register.inspector`, `kinds: ['cabinet']`) showing
   the wall, length used, gaps, and controls that apply to all units of the run: plinth height, worktop depth, handle,
   front material (`app.editDef` on each definition in one op).
5. Corner solver: when two runs meet at a corner, propose a blind corner or L corner unit from the catalogue and the
   filler sizes; one click inserts them.

Done when: dropping five units on a wall produces a tight run without typing; "Plinth 120" in the Run section changes all
five in one undo step; the gap popover inserts a filler.

### 4. Editable plan view and split screen (L)

Goal: a true 2D plan that can be edited (drag units, stretch walls, see dimension strings) next to the 3D view.

Where: `js/ui/drawings.js` already builds a dimensioned SVG plan; `js/view/viewer.js` has the orthographic top view.
New `js/view/plan.js`.

Steps:
1. Split-screen layout: `#main` gets an optional second pane `#plan` (left or bottom), toggled from the View menu and
   `Shift+P`; `#viewport` keeps the three.js canvas, `#plan` holds an SVG. Both resize with a divider like the panels.
2. `plan.js` draws from the model: walls as thick polygons, openings, unit footprints with door swings (reuse the SVG
   generation in `drawings.js`, refactored into a `planSVG(model, opts)` function used by both), dimension strings between
   wall ends and unit edges.
3. Interaction on the SVG: pointer down on a footprint selects (`model.select`), drag moves along the plane with the same
   snapping as 3D (`viewer.snapToNeighbors`), wall end handles drag the wall end (`model.updateRoom`), a double-click on a
   wall adds an opening. All edits are ops; the 3D view follows through model events.
4. Keep both views in sync: selection highlight, hover, and a camera marker in the plan showing the 3D view direction;
   clicking a point in the plan with the Walk tool places the walker there.
5. Printing: the existing drawings dialog keeps using `planSVG`.

Done when: a unit moved in the plan is at the same position in 3D; a wall stretched in the plan updates openings and
units glued to it; the plan prints identically to today's drawing.

### 5. Elevation editing (M)

Where: `js/ui/drawings.js` (elevations exist as SVG), `plan.js` pattern.

Steps:
1. Factor `elevationSVG(model, wallId)` out of `drawings.js`.
2. In the plan pane, a wall click switches the pane to that wall's elevation; drag handles on wall-unit bottoms change
   `mountZ` for every wall unit on that wall (op), a splashback line sets the upstand height of worktops on that wall.
3. Unit widths can be dragged in elevation (changes `spec.w` through `editDef`, with the run solver keeping neighbours
   tight).

Done when: wall units on a wall can be lifted together by dragging one line; the change is one undo step.

### 6. Constraint-aware units (M)

Goal: wall units keep their height band, worktops follow base units, tall units align their top line.

Where: `js/core/model.js` (an `afterOp` hook), new `js/core/constraints.js`.

Steps:
1. Add `REGISTRY.constraints = []` and run each after every op inside the same op (so a correction is part of the same
   undo step): `model.op` calls `applyConstraints(model, changed)` before emitting.
2. Constraint 1: worktops spanning base units resize when those units change (`worktopFor` in `js/core/wizard.js` already
   computes a worktop from units; store the unit ids a worktop was made from in `spec.over`).
3. Constraint 2: wall-unit band: a project setting `room.wallBand = { bottom: 1450, top: 2170 }`; moving or resizing a
   wall unit keeps `mountZ` inside the band unless the user turns the band off for that unit.
4. Constraint 3: tall-unit top line equals wall-unit top line for the same run; a unit edited to a different height gets
   a warning badge in the inspector rather than a silent correction.
5. Settings section in the Scene inspector ("Rules") with on/off switches and the band values.

Done when: changing the plinth on a run moves the worktop; raising a wall unit above the band snaps it back and shows
why in the status bar.

### 7. Appliance awareness (M)

Where: `js/core/accessories.js` (families), `js/data/product-models.js`, new `js/modules/appliance-rules.js`.

Steps:
1. Give appliances data: `{ w, h, d, swing, ventilation: { top, back }, needs: ['socket', 'water'] }` per family variant.
2. Rules as pure functions over the model: hob to wall ≥ 300 mm, hob to extractor 650–750 mm, dishwasher adjacent to the
   sink, fridge door clearance, oven at eye level only in tall units. Each returns `{ severity, text, ids }`.
3. Show them: an inspector section "Checks" on the selected appliance and a scene-level badge in the status bar
   ("2 checks"); clicking selects the offending items. Also a report tab ("Checks") through `register.reportTab`.
4. Quick fixes where mechanical: "Move extractor to 700 mm" as a button running an op.

Done when: placing a hob next to a wall shows the warning within a second and the fix button clears it.

---

## Phase 2 — beat the renderers

### 8. Finish the real-life look (M)

Where: `js/core/wizard.js`, `js/modules/profiles.js`, `js/render/shaders/display.wgsl`, `js/render/look.js`,
`js/ui/panels.js` (render panel).

Steps:
1. Wizard defaults: skirting along free walls (profiles module, `profileFromSelection` with the room walls), a 2 mm shadow
   gap under wall units (a thin dark board behind the bottom edge, or an ambient-occlusion strip in the renderer),
   worktop edge profile (Worktop PRO), sockets above the worktop every 1200 mm (socket accessory).
2. Display pass: add `grain` and `chroma` to the look record; in `display.wgsl` apply film grain (hash noise scaled by
   luminance, stronger in shadows) and lateral chromatic aberration (sample R and B with a small radial offset) before
   tone mapping. Two sliders in "Camera & look", zero by default; the Photo recipe sets 0.15 and 0.3.
3. "Photo" recipe in `js/modules/light-recipes.js`: 24 mm lens for rooms, 35 mm for details, exposure key 0.18, glare
   0.2, vignette 0.3, DOF on for detail shots, grain and chroma on.
4. Default props: when "Real props" are available, the wizard's decor slots use them (staging module: map
   `plant`/`vase`/`fruit` stand-ins to `photo-props.js` keys).

Done when: a Photo-recipe render of the wizard kitchen from a GPU machine shows skirting, shadow gaps, sockets, real
props and film grain; the reviewer cannot point to a geometric primitive.

### 9. Interactive path-traced preview (L)

Where: `js/view/render.js`, `js/render/engine.js`.

Steps:
1. Add a "Preview" mode to the studio: the engine runs at quarter resolution with 1 sample per frame and the denoiser
   at every 8th frame, and the camera stays fully interactive (the engine already restarts accumulation on movement).
2. A toggle in the view controls ("Live light"); while on, `viewer.frame` always calls the render hook.
3. Budget: measure frame time and drop to 1/6 resolution when it exceeds 40 ms; show the sample count in the status pill.

Done when: on a laptop GPU, orbiting with Live light on stays above 20 fps and the image settles in under two seconds.

### 10. Material scanning from a phone photo (M)

Where: `js/modules/swatch.js` (crop, real size, seamless tiling and relief exist), `js/render/photo-materials.js`.

Steps:
1. Perspective correction: four draggable corners on the photo, homography to a rectangle (existing crop extended).
2. Lighting flattening: divide by a large-radius blur of luminance (removes gradients), then normalise exposure.
3. Derive roughness and normal: roughness from high-pass variance per block, normal from the existing Sobel path;
   store all three with the custom material (`model.materials[].maps`).
4. Compile: `compile-materials.js` treats a custom material with maps like a photo set (`userData.photo` path).
5. Phone path: a QR code in the dialog opens a tiny upload page; the desktop session polls for the image (needs the
   cloud project service from item 19; until then, the phone drops the file through the browser's share sheet).

Done when: a photographed laminate sample tiles without visible seams and renders with correct gloss.

### 11. Cloud render farm (XL, needs 19)

Steps:
1. Service with GPU workers running the same engine headless (Chromium with WebGPU, or a native port of the WGSL
   integrator); the job is the project JSON plus render settings.
2. Client: "Render in the cloud" sends the job, shows progress from a queue endpoint, downloads the PNG and the render
   elements.
3. Pricing tiers by resolution and samples; batch of all scenes as one job.

### 12. Panoramas and a shareable web viewer (L)

Steps:
1. Panorama: render six cube faces (the engine already takes a camera; add a 90° FOV preset and a loop) → equirectangular
   stitch on a canvas → export JPG; a viewer page (`viewer.html`) with three.js sphere and hotspots.
2. 3D share link: export glTF with baked materials and the room; a static viewer page that loads it from a cloud project
   id (item 19) with orbit and walk, finishes and prices as hotspots.

### 13. AR on site (M after 12)

Steps: USDZ export (three.js `USDZExporter`) for iOS Quick Look and glTF for Android Scene Viewer; a "View in your room"
button in the share viewer; scale checked with a 1 m test cube.

---

## Phase 3 — from design to money to the factory

### 14. Live pricing (M)

Where: `js/ui/reports.js` (`quote(model, rates)`), `js/modules/project.js` (offers, rates per m², discounts), the status pill.

Steps:
1. Price model: a `pricebook` object stored with the company (`COMPANY_DEFAULT`): board price per m² per material
   group, edge per m, hardware per code (from `js/data/hardware.js`), labour per unit type, margin %, VAT.
2. `priceOf(model, pricebook)` memoised per definition (`def.id` + spec hash) so it recomputes only what changed.
3. Status pill shows the live total; the inspector shows the unit's price with a breakdown popover.
4. Quote dialog uses the same numbers (replace the ad-hoc `rates` with the pricebook; keep the old keys as aliases).
5. "Price lock": once an offer is sent, the project stores the pricebook snapshot so later price changes do not alter it.

Done when: changing a front material updates the total within 100 ms; the quote PDF equals the live total.

### 15. Supplier integrations (L)

Steps:
1. Importers for the common formats dealers already have: CSV price lists, Egger/Kronospan decor lists, hardware
   catalogues (Blum, Hettich) as CSV or XLSX (the `anthropic-skills:xlsx`-style parsing can be done with SheetJS loaded
   on demand). Map columns in a dialog once; remember the mapping.
2. Hardware 3D: glTF models per hinge and runner from supplier downloads, attached by code; shown in exploded views.
3. Update check: a catalogue carries a version and a URL; "Check for updates" fetches and diffs prices.

### 16. Production bridge, closed loop (XL)

Where: `js/production/*` (machining, exports, labels, workspace, simulator).

Steps:
1. Post-processors as data: one JSON per machine family (Homag, Biesse, SCM, Holz-Her) describing coordinate system,
   tool numbers, macros and file layout; `exports.js` renders through the selected post. Verify each with the simulator.
2. Shop-floor screen: a route `?station=assembly` that opens a full-screen page listing jobs; scanning a part barcode
   shows its exploded step, hardware and the next operation; marks the part done (status stored with the order).
3. Order status flows back: the project shows "12 of 48 parts cut"; the client portal (21) shows the stage.

### 17. Assembly instructions (M)

Where: `js/modules/exploded.js`, `js/ui/drawings.js`, `js/production/printables.js`.

Steps: order parts by assembly (bottom, sides, back, shelves, fronts, hardware) from the cabinet engine's part roles; render
one exploded step per group with the parts already placed shown faded; hardware callouts with codes; A4 booklet per unit
and a wall-mountable one-page summary per project.

### 18. Site survey on a tablet (M)

Steps: a survey mode that works with touch: tap wall corners on a grid, type lengths from a laser meter, mark windows,
doors, sockets, pipes and radiators with heights; photo per wall attached to the survey; "Build room" creates walls and
openings (reuse `rectangleWalls` and the walls tool); the survey stays attached to the project for the installer.

---

## Phase 4 — become a platform

### 19. Accounts and cloud projects (XL)

Steps:
1. Backend: a small service (Node or Go) with Postgres and object storage: users, companies, projects (JSON per
   version), assets (textures, models), renders. Authentication with email magic links and OAuth; companies with roles.
2. Client: a `js/cloud/` package: sign-in, project list dialog (replaces the browser-only start screen when signed in),
   save/open to the cloud with optimistic local autosave, conflict detection by version number.
3. Migration: "Upload this browser's projects" on first sign-in (localStorage and IndexedDB versions).
4. Offline-first: keep IndexedDB as the working copy; sync when online; show sync state in the save dot.

### 20. Real-time collaboration (XL, needs 19)

Steps: broadcast ops (the model already represents every change as an op) over a WebSocket; apply remote ops through
`model.op` with a `remote` flag that skips re-broadcast; last-writer-wins per instance with a conflict toast; presence
cursors as small 3D markers; comments pinned to instance ids with a thread panel.

### 21. Client portal (L, needs 19)

Steps: a public page per project token: renders, plan, quote; option sets the designer prepares (two finishes, two
layouts) that the client toggles; approve with name and e-signature; deposit payment through Stripe; everything logged
to the project timeline.

### 22. Templates and marketplace (L, needs 19)

Steps: publish a library item, style or whole kitchen with a licence; search and install into "My library"; paid
catalogues with checkout; reviews and version updates.

### 23. Public API and plugins (M)

Steps: freeze `REGISTRY` as the public surface, document the hooks (catalog, inspector, reportTab, commands, defKinds,
textures, placeEntry, constraints), a plugin manifest (`plugin.json` with name, version, entry, permissions), loading
from a URL with a permission prompt, and a sample plugin repository.

### 24. AI assistant (L)

Steps:
1. A structured action API over the app (`app.cmd`, placement, `editDef`, wizard generation) exposed as tools to a model.
2. Prompt → plan: the model proposes a list of actions; the user sees the plan and approves; actions run as one op.
3. Layout suggestions: generate three candidate layouts with the wizard parameters varied, score them with the rules from
   item 7 and the work-triangle distance, and show thumbnails.
4. Natural-language finish changes ("oak fronts, white worktop") through the style engine.

---

## Phase 5 — quality, scale and trust

### 25. Automated tests (M)

Steps: GitHub Actions running the headless walkthrough (install Chromium, serve the folder, mock Poly Haven) with
screenshot comparison against stored images; unit tests for `cabinet.js` (cut lists for every catalogue entry: no NaN,
positive sizes, hardware counts) and for `nesting.js`; a render regression set rendered on a self-hosted GPU runner.

### 26. Large-project performance (M)

Steps: instanced meshes for identical definitions (`InstancedMesh` per template part), level of detail for props (loaded
glTF simplified for the viewport, full for renders), the cabinet engine in a worker for projects over 100 units, and a
profile budget (frame under 16 ms with 200 units on an integrated GPU).

### 27. Accessibility and localisation (M)

Steps: ARIA roles and labels on the shell, focus order, keyboard operation of every dialog; a right-to-left stylesheet
switch; extract strings for German, Italian, Turkish and Spanish; number and unit formatting per locale.

### 28. Telemetry and crash recovery (S)

Steps: an opt-in event log (feature used, time to first kitchen, errors) sent to a small endpoint; `window.onerror` and
unhandled rejections stored with the last version snapshot; on the next start offer "Recover last session".

### 29. Documentation and learning (M)

Steps: a help search in the command palette (index of README sections and short task recipes); per-tool one-minute
videos linked from tooltips; a certification quiz for dealers.

### 30. Security and compliance (M, with 19)

Steps: encryption at rest for projects and assets, signed URLs for renders, role permissions enforced server-side, data
export and deletion for GDPR, an audit log for quotes and approvals.

---

## Second tier (depth inside each area)

Same rules as above: a module, a registry hook, every change inside `model.op`, Albanian strings, a README line and
a walkthrough check. Sizes: S = days, M = one to two weeks, L = three to six weeks.

### Design workflow, deeper

**31. Parametric groups: edit one, apply to siblings (M).** Where: `js/core/wizard.js` (creates units), `js/modules/runs.js`
(item 3), inspector. Steps: (1) when the wizard or the run solver creates several units of one type, stamp them with a
shared `spec.family` id; (2) in `UI.onChange` (panels.js) after an `editDef`, if the definition has a family, show a
toast with "Apply to 4 siblings" that re-applies the same path and value to the sibling definitions inside one op;
(3) an inspector section "Siblings" listing them with a checkbox "always apply"; (4) breaking out: "Detach from family".
Done when: changing a drawer front height on one unit and clicking the toast changes all five in one undo step.

**32. Layer and visibility sets per scene (S).** Where: `model.tags` (already drives visibility), `model.scenes`,
`js/ui/panels.js` (`renderScenes`). Steps: (1) `add-scene` stores a copy of `model.tags` and the hidden-instance set in
the scene; (2) applying a scene restores them (op "Apply scene"); (3) a toggle per scene "remembers visibility";
(4) the Outliner tags list gets "Save as set" and a dropdown of sets. Done when: a "Plumbing" scene hides the furniture
and shows the services layer on every visit.

**33. Mirror a run or the whole kitchen (S).** Where: `js/modules/mirror-scale.js` (per-unit mirror exists). Steps:
(1) extend `mirrorSelection` to compute the mirror axis from the selection bounds (or the room centre for Select all);
(2) mirror positions and rotations of instances, then apply the per-definition handing flip for cabinets (`hingeSide`,
blind side, corner side); (3) worktops and runs re-solve through item 6. Done when: an L kitchen mirrored left to right
keeps every door opening away from the corner.

**34. Custom unit builder (L).** Where: new `js/modules/unit-builder.js`, `js/core/cabinet.js` (`defaultSpec`, zones),
`js/ui/thumbs.js`. Steps: (1) a dialog with a live 3D preview (a second small `Viewer` on a canvas, or the existing
`modelThumb` approach rendered on change); (2) controls for carcass construction, shelves, dividers, front zones (reuse the
inspector's `cabinetSections` HTML through `UI.sec`), handle, legs; (3) "Save to catalogue" writes a template to
`register.catalog` and to My library with a generated code and `cabinetThumb`; (4) "Rules" tab: min/max width, allowed
depths, price class, used by the run solver and pricing. Done when: a 450 mm pull-out larder built here appears in Add
and in the quote with its parts.

**35. Awkward-room solvers (M).** Where: `js/core/room.js` (walls), `js/core/wizard.js`. Steps: (1) wall segments get a
`kind` (wall, chimney, bay, column, sloped) and sloped walls a `headroom` profile; (2) the wizard's layout generator treats
chimney and column segments as obstacles (skip units, place fillers), bays as a window run with shortened depth, slopes
with the under-stairs units from `js/modules/stairs.js`; (3) three proposals shown as thumbnails before generating.
Done when: a room with a chimney breast generates without overlap and with a hob opposite the breast.

**36. Ceilings, bulkheads and cornices (M).** Where: `js/core/room.js`, `js/view/viewer.js` (`buildRoom`), `js/modules/profiles.js`.
Steps: (1) room gains `bulkheads: [{ wall, depth, height }]` and the ceiling becomes editable (height per zone);
(2) `buildRoom` builds bulkhead boxes and cuts the ceiling; (3) cornice profiles follow bulkheads; (4) recessed lights
snap into bulkheads and the renderer's light compiler reads their positions. Done when: a bulkhead over the wall units
renders with downlights inside it.

**37. Electrical and plumbing layer (M).** Where: new `js/modules/services.js`, drawings, item 7 rules. Steps:
(1) `room.services = [{ kind: 'socket'|'switch'|'water'|'waste'|'gas'|'radiator', wall, at, z, w, h }]` with a placement
tool like openings; (2) drawn in 3D as small plates and in the plan and elevations as symbols with heights; (3) an
"Installer" drawing sheet; (4) rules: appliances needing water or power find a point within 1 m. Done when: a dishwasher
without a water point within reach shows a check and the installer sheet lists every point with a height.

**38. Standards profiles per country (M).** Where: `js/core/cabinet.js` (`defaultSpec`, `gapRule`, `BOX_HEIGHTS`), `js/data/`.
Steps: (1) a `standards` object (system 32 drilling, gaps, plinth, worktop height, wall-unit band, drawer heights) with
built-in profiles DE/UK/IT/TR and custom; (2) `defaultSpec` reads the active profile from `model.meta.standard`;
(3) switching the profile re-derives units that still carry defaults (a "re-apply standard" command for the rest);
(4) the wizard offers the profile. Done when: switching UK to DIN changes plinth and wall-unit band on a fresh kitchen.

**39. Imperial units end to end (M).** Where: `js/modules/model-import.js` has `UNIT_MM`; the Measurements box, inspector
numbers, drawings, reports. Steps: (1) a project unit setting with mm, cm, in; (2) a `fmt(mm)` / `parse(text)` pair
that reads fractions (`3 1/2"`, `2' 6"`) and formats to the chosen unit, used by `bindVCB`, `num()` fields in
panels.js and the dimension strings in drawings; (3) the catalogue shows nominal inch sizes when imperial. Done when:
typing `24"` as a width gives 609.6 mm internally and the plan prints in feet and inches.

**40. Tablet and pen (M).** Where: `js/view/viewer.js` (`bindPointer`, OrbitControls), `css/app.css`. Steps: (1) palm
rejection: ignore touch points wider than 20 px while a pen is active; (2) a touch toolbar variant with 44 px targets
(the coarse-pointer media query exists); (3) two-finger orbit and pan, pinch zoom through OrbitControls' touch settings;
(4) long-press opens the context menu. Done when: a kitchen can be placed and edited on an iPad without a keyboard.

### Rendering and presentation, deeper

**41. Day and night per scene (S).** Where: `model.scenes`, `js/view/render.js` (`settings`), `js/modules/light-recipes.js`.
Steps: (1) `add-scene` stores the render recipe and lighting settings; (2) applying a scene restores them when the render
studio is open; (3) a "Daylight" slider in the render panel animates the sun hour and re-aims. Done when: Scene 1 renders
noon and Scene 2 renders evening with lamps on, with no manual change between them.

**42. Material comparison sheets with real props (S after 8).** Where: `js/modules/presentation.js` ("Show me options").
Steps: (1) the option renderer waits for `photoReady` and `texturesReady`; (2) finish combinations come from the pricebook
with their price difference printed under each image; (3) export as one A3 sheet or separate PNGs. Done when: four
finishes render from one view with prices.

**43. Video walkthroughs (M).** Where: `js/view/viewer.js` (`cameraState`, `flyTo`), item 9's preview mode. Steps:
(1) a camera path through the saved scenes with Catmull-Rom interpolation and per-leg duration; (2) render frames with
the preview path tracer at 1280×720, 24 fps, two to four samples with the denoiser; (3) encode with WebCodecs
(`VideoEncoder`, H.264) into an MP4 through a small muxer; fall back to a WebM via `MediaRecorder` on a canvas;
(4) progress in the render bar. Done when: a 20 s clip through three scenes downloads as MP4 on Chrome.

**44. Section perspective renders (S).** Where: `js/modules/sections.js` (section planes), `js/view/render.js`
(cut-away). Steps: (1) the render compiler respects the active section plane (clip triangles in `compile-geometry.js`
or discard in the integrator by a plane uniform); (2) the cut faces get a neutral material; (3) a "Section" recipe sets
an exterior camera. Done when: a kitchen cut at 1.2 m renders with the interior lit by its windows.

**45. White-label brochure builder (M).** Where: `js/modules/presentation.js` (A3 sheet exists), `js/modules/project.js`
(company, logo). Steps: (1) a page model: cover, renders, plan, elevations, specification table, quote, terms; (2) a
dialog to reorder and toggle pages, with the company's logo, colours and fonts; (3) one PDF through the print pipeline
with page breaks; (4) saved as a project asset for the portal (item 21). Done when: a six-page branded brochure prints
from one button.

**46. Render presets per client type (S).** Where: `js/modules/light-recipes.js`, `js/view/render.js` (`OUTPUT`).
Steps: output presets (Showroom 16:9 4K, Catalogue A4 300 dpi, Social square, Story 9:16) with matching lens, DOF and
look; a chip row in the render panel. Done when: "Story" produces a 1080×1920 image with the right framing.

### Business, deeper

**47. CRM lite (L, needs 19).** Where: cloud service (projects and companies), `js/modules/project.js` (`STATUSES`).
Steps: (1) entities: lead (name, contact, source), appointment, task, note, linked to projects; (2) a pipeline board
dialog (columns by status) and a today list; (3) reminders by email from the service; (4) import leads from CSV.
Done when: a lead becomes a project with one click and its offer status shows on the board.

**48. Multi-currency and tax regimes (S).** Where: `js/modules/project.js` (currency, VAT), `js/ui/reports.js`.
Steps: (1) company currency plus per-project currency with a stored rate; (2) tax rules per country (VAT, reduced rates
per line kind, reverse charge); (3) rounding rules (line, total, 0.05 steps); (4) formatted with `Intl.NumberFormat`.
Done when: a quote in CHF with 8.1 % VAT rounds to 0.05 and prints correctly.

**49. Discount and margin policies (S).** Where: `js/modules/project.js` (offer discounts), pricebook (item 14).
Steps: policy per dealer: max line discount, max global discount, minimum margin; an offer above the limit shows a
warning and, with cloud accounts, requests approval from a manager. Done when: a 25 % discount on a 20 % policy blocks
sending until approved.

**50. Order confirmation and invoice (M).** Where: `js/modules/offer-tools.js`, `js/modules/offer-register.js`.
Steps: (1) from an accepted offer, generate an order confirmation and the invoices (advance, final) with sequential
numbers (`nextNumber`); (2) e-signature in the portal (item 21) or a signed PDF upload; (3) payment status per invoice;
(4) PDF layouts share the brochure builder's branding. Done when: an accepted offer yields a numbered confirmation and an
advance invoice without retyping.

**51. Delivery and installation scheduling (M, needs 19).** Where: cloud service. Steps: capacity calendar per
factory and per installation team; a project gets production start, delivery and installation dates from the accepted
order; conflicts shown on the board; the portal shows the dates. Done when: accepting an order proposes the first free
slot.

**52. Stock awareness (M).** Where: `js/modules/nesting.js` (sheets), pricebook. Steps: a stock list per material
(sheets on hand, hardware counts); nesting reports which sheets come from stock and what must be ordered; lead time
estimate = max of supplier lead times for missing items. Done when: the quote shows "ready in 10 working days" and the
purchasing report lists only the shortfall.

**53. Remake workflow (S).** Where: `js/production/*`, order status (item 16). Steps: mark a part damaged from the
shop-floor screen or the installer; a remake job with only those parts, same machining and labels, linked to the order;
cost booked to a reason code. Done when: a scratched door becomes a one-part CNC job in two clicks.

### Production, deeper

**54. Grain matching (M).** Where: `js/modules/nesting.js`, `js/core/cabinet.js` (part grain), the viewer's material
mapping. Steps: (1) a "match group" on fronts (per run or per unit) with one texture origin so grain continues across
doors; (2) nesting places the group's parts adjacent, same orientation, in order; (3) the cut list marks the group and
the sequence; (4) worktop runs continue the pattern across joints. Done when: three drawer fronts show one continuous
grain in the render and sit side by side on the sheet.

**55. Offcut library (S).** Where: `js/modules/nesting.js`, `js/modules/nest-manual.js`. Steps: nesting output stores
usable remnants per material (size, sheet id); the next job's nesting tries remnants before full sheets; a dialog to
edit the library; labels for remnants. Done when: a job that fits a stored remnant uses it and the library shrinks.

**56. Edge banding and drilling optimisation per machine (M).** Where: `js/production/machining.js`, `process.js`.
Steps: per-machine settings for edge feed, tool changes and clamping; order operations to minimise rotations and tool
changes; estimate time per part and per job; show it in the production report and use it in pricing (labour).
Done when: the estimated time for a 40-part job is within 15 % of the machine's real time on two tests.

**57. Hardware packing lists with QR codes (S).** Where: `js/production/labels.js`, `printables.js`. Steps: a packing
list per unit (hinges, runners, screws) with a QR that opens the unit's assembly page (item 17); bag labels; a project
summary for the warehouse. Done when: scanning a bag shows which unit it belongs to and its assembly steps.

**58. Quality checklist with photos (M, needs 19).** Where: shop-floor screen (item 16), cloud storage. Steps: a
checklist per station (cut, edged, drilled, assembled, packed) with pass/fail and an optional photo; stored with the
order; the installer's app shows the photos; a report of failures by reason. Done when: a failed check at "edged" blocks
the next station until resolved.

### Platform, deeper

**59. Offline-first sync (L, needs 19).** Where: `js/core/model.js` (ops), cloud service. Steps: (1) every op gets an id,
author and a Lamport clock; (2) the client keeps an outbox in IndexedDB and replays on reconnect; (3) the server orders
ops per project and rebroadcasts; (4) conflicts (two edits of the same instance within a window) are shown as a diff
dialog with "keep mine / keep theirs". Done when: two tabs edit offline and reconcile without losing either change.

**60. Single sign-on and roles (M, needs 19).** Where: cloud service. Steps: OAuth (Google, Microsoft) and SAML for
dealer networks; roles designer, sales, production, admin with permissions checked server-side (who can send offers,
change prices, see margins); role-based menus in the client. Done when: a production user opens a project and sees the
cut list but not the margin.

**61. Webhooks and ERP exports (M).** Where: cloud service, `js/modules/offer-tools.js` (CSV exists). Steps: webhooks on
offer sent, order accepted, production done; exports in CSV and JSON with a stable schema; connectors for two common
ERPs via their APIs. Done when: an accepted order appears in the ERP within a minute.

**62. Supplier catalogue API (M, needs 19).** Where: cloud service, `js/data/board-library.js` format. Steps: a
documented JSON schema for decors and hardware (code, name, size, price, images, 3D); a signed upload endpoint for
suppliers; the client checks for catalogue updates at start-up. Done when: a supplier publishes a price change and every
dealer sees it the next morning.

**63. Dealer analytics (S, needs 28).** Where: telemetry endpoint. Steps: per-company funnel (designs → offers → orders),
average time per stage, most used units and finishes; a dashboard page. Done when: a manager sees the conversion rate
by designer.

### Quality and growth, deeper

**64. Design review mode (M, needs 20).** Where: comments (item 20), renders. Steps: markup on renders (arrows, text) and
pins on objects; a checklist of open points; "resolved" with who and when; the portal shows the client's comments.
Done when: a client's note on a render becomes a task on the designer's list.

**65. Survey templates and import (S, with 18).** Where: `js/modules/plan-import.js` (images, DXF). Steps: a printable
A4 survey sheet (grid, legend); a photo of the filled sheet is calibrated like a floor plan and the wall lengths are typed
from it; later, OCR of the numbers. Done when: a photographed survey becomes a room in two minutes.

**66. Macro recorder (S).** Where: `js/main.js` (`cmd`), `js/ui/panels.js` (`onChange`). Steps: record `cmd` names and
inspector edits (path, value) into a macro; replay on the current selection; save macros to the library and bind to the
palette. Done when: "set all handles to brass 160 and plinth 120" replays on another kitchen.

**67. Onboarding by role (S).** Where: `js/ui/tour.js`. Steps: three tours (designer, sales, workshop) chosen at sign-in or
in View; each with its own steps and sample project. Done when: a salesperson's first run ends on the quote.

**68. Community gallery and referrals (M, needs 19 and 22).** Where: cloud service. Steps: publish a render and the
project's style as a gallery card with attribution; "Use this style" installs it; referral links with a credit.
Done when: a published kitchen can be opened as a template by another company.

## Sequencing summary

Quarter 1: items 1, 2, 4, 14, 8 (the daily workflow and the price always on screen).
Quarter 2: 3, 5, 6, 7, 19 (runs, elevations, rules; the cloud foundation starts).
Quarter 3: 10, 12, 13, 21, 25 (materials from photos, sharing and AR, the client portal, tests).
Quarter 4: 16, 17, 20, 23, 26 (the factory loop, collaboration, plugins, scale).
Beyond: 9, 11, 15, 18, 22, 24 and the second tier, in the order customers ask.
