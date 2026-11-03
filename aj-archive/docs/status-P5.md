# Status P5: nesting, library tools, quick editors, material manager, structure editor, room templates

Checklist from `05-cabinet-ui-and-library-tools.md` §7. ✅ done (in PROFIN, new or already there), ◐ partly done, ✗ not done or not applicable.

**New files:** `js/modules/nesting.js`, `library-tools.js`, `material-manager.js`, `structure-editor.js`, `quick-edit.js`, `room-templates.js` (each registered in `js/modules/index.js`).
**Small hooks added:**
- `js/ui/reports.js`: `nest()` now calls the engine, and the Sheet layout tab is rendered by `renderNestTab`.
- `js/ui/panels.js`:
  - `REGISTRY.catalogView` / `REGISTRY.materialView` hooks.
  - Inspector sections with `kinds: [...]`, for groups and multi-selection.
  - Library entries now carry w/h/d.
- `js/ui/dialogs.js`: `showImportTexture(app, file, extra)` takes extra fields (the folder).

**Verified in Node (scratchpad tests):**
- `nest_test.mjs` runs 6 wizard kitchens. Every case packs with 0 overlaps, kerf gaps respected, nothing outside the trims and no grained part rotated. The new nester never uses more sheets than the old shelf packer:

  | Layout | Old | New |
  |---|---|---|
  | I | 10 | 8 |
  | L | 12 | 11 |
  | U | 15 | 14 |
  | Galley | 13 | 12 |
  | I + island | 11 | 11 |
  | L + island | 14 | 14 |

  Yield went up by as much as 12 points (I-kitchen: 50.3 → 62.8 %). Auto/advanced takes about 0.2 s per kitchen.
- `resize_test.mjs`: smart resize of a shelf unit, a mixed group and undo.
- `mods_test.mjs`: room outlines, quick-edit helpers, finder filters and the material helpers.

## Cabinet UI (UI-)
- ✅ UI-01 Two-level inspector: PROFIN already had it (unit inspector, plus part inspector in Edit-parts mode). Selection sync is synchronous, so no debounce is needed.
- ✅ UI-02 Every edit is one `model.op` with a single rebuild. Quick-edit buttons apply to all selected units in one undo step.
- ✅ UI-03 Parts are addressed by a stable `code` (`spec.overrides[code]`, already in PROFIN). "— as the unit —" removes an override; Quick edit → "↺ Part colours" clears them all.
- ◐ UI-04 Search is now tokenised AND over name, code, category and size (`library-tools.js`). The list is still capped at 200 rows (filters narrow it); there is no virtual scrolling.
- ✅ UI-05 Plinth/legs come from data per catalogue item. PROFIN `TYPES[type].floor` sets the default plinth.
- ◐ UI-06 PROFIN has a real 3D viewport and catalogue thumbnails. The live handleless-channel re-layout belongs to P1 (cabinet engine).
- ✅ UI-07 Interactive placement already existed (click to place, Alt+click to place several). Auto-linear placement = "Copy ⇥" with a gap, plus "Line up side by side".
- ✅ UI-08 Quick edit has board presets 16/18/19/22, and the Construction field takes a custom thickness. The outer size stays fixed.
- ◐ UI-09 Handles have an orientation setting (`handle.orient`). The rotation-snap UI belongs to P1.
- ◐ UI-10 Material edit (Material manager ✎) sets the scale ("mm across", 50/100/150/200 % presets) and the surface. There is no H/V or stretch toggle: PROFIN always maps at real scale, and the grain follows the longer side.
- ◐ UI-11 Role vocabulary exists in PROFIN: `spec.mat` body/front/back/kick/glass/drawer. Splitting the visual decor from the production material is P2's job.
- ✗ UI-12 Machine material aliases: not ported (P2 production / machine export).
- ◐ UI-13 Edging is set per unit for carcass and fronts, and the cut list carries L1/L2/W1/W2. There is no per-part batch edge editor (it needs part overrides in `cabinet.js`, which is P1's).
- ✅ UI-14 The auto-edge rule was already in PROFIN `cutList()`: fronts on 4 sides, carcass on the front edge, backs none.
- ✅ UI-15 `nesting.js` ports:
  - MaxRects bssf / baf / blsf.
  - Guillotine with the 4 split rules.
  - Panel-saw strips with 4 strip orders.
  - Search levels quick / standard / advanced / extreme, including 18 seeded multi-starts and the sheet turned 90°.
  - The lexicographic score vectors for the material / balanced / saw objectives.

  It runs on the main thread with a result cache, not in a Worker.
- ✅ UI-16 Panels are grouped by material code + thickness (in PROFIN the code is the physical finish). Gola/profile roles are excluded, and worktops can be left out.
- ◐ UI-17 Sheet size order: per-material size saved from the layout tab → custom size for all → the material's own sheet. There is no machine sheet, and the settings live in localStorage (try/catch).
- ✅ UI-18 With "Respect the grain" on, grained boards (and parts with explicit grain) are not rotated; `grain:'locked'` always blocks rotation and grain "width" is pre-turned. Kerf is added to every placement, with a trim per side. The far-edge kerf may run into the trim, which fixes the original's loss of exact-fit pieces.
- ✗ UI-19 Manual drag-and-drop nesting with smart snap: not ported.
- ✗ UI-20 The quick offer / offer-engine merge is P4's (offer).
- ◐ UI-21 Drawer stacks: PROFIN zones support fixed or auto heights, and Quick edit has "Equal drawers". There is no 12-row limit or overflow refusal (P1 cabinet engine).
- ✗ UI-22 Column editor (fridge/oven auto top): P1 (tall units).
- ◐ UI-23 Back modes surface/groove with groove depth already exist in PROFIN, and the gap fields exist. There is no live gap validation.
- ◐ UI-24 `nestParts()` returns a structured export:
  - Per sheet: placements with cut order, x/y and rotation, yield, remnant and cut length.
  - Per group: stats, overflow and the algorithm used.

  No server-side jobs.
- ✅ UI-25 PROFIN already had many shortcuts. New: "/" focuses the library search.

## Component Finder (CF-)
- ✗ CF-01 Licensing: not applicable (not ported, by design).
- ✅ CF-02 One canonical id `<kind>:<key>` (`lib:<name>`) for favourites, recents and usage counts.
- ✅ CF-03 Size filters are labelled and applied in mm (no 10× bug).
- ✅ CF-04 Real scale: PROFIN textures always map at real size ("mm across"), and the manager can rescale them.
- ✅ CF-05 Tokenised AND search (`matches()` in `library-tools.js`).
- ◐ CF-06 "/" focuses the search. Arrow-key navigation of the list is not done.
- ✅ CF-07 The PROFIN paint tool already routes the surface role to the cabinet field; Alt paints one part only.
- ✗ CF-08 .skm previews: not applicable (photos are imported as JPEG data and shown directly).
- ✅ CF-09 Single-page app: every list re-renders after any change.
- ◐ CF-10 Rows are capped at 200, with filters and sort. There is no virtual scrolling.
- ✅ CF-11 Item providers: PROFIN `entries()` kinds (cab/board/acc/opening/lib) plus `REGISTRY.catalog` for modules.
- ✅ CF-12 Collections are explicit catalogue categories (data), so no keyword-regex tables are needed.
- ✅ CF-13 Favourites (☆), Recent and "Most used" chips are implemented; unused collections are dropped.
- ✗ CF-14 Admin PIN: not applicable.
- ✗ CF-15 Remote library packs / Drive sync: not applicable.
- ✗ CF-16 Library update mirror mode: not applicable.
- ✗ CF-17 Hard-link backups: not applicable.
- ✅ CF-18 Filters use definition sizes (spec w/h/d, library item bbox), never rotated world bounds.
- ✅ CF-19 Theme and language have one store each (`profin-theme`, `profin-lang`), already in PROFIN.
- ✅ CF-20 Painting a unit routes to its spec role (front/body/back/kick/glass), already in PROFIN `paint()`.

## Redakto Komponenten (RK-)
- ✅ RK-01 Groups are edited through definition references. The data is re-read after every op, so there are no stale index paths.
- ✅ RK-02 Everything is in mm, with X = width, Y = depth, Z = height. No axis swap.
- ✅ RK-03 Real WebGL viewport with a z-buffer (existing).
- ✅ RK-04 The Move/Rotate/Push-Pull tools give live feedback (existing).
- ✅ RK-05 Smart resize (`structure-editor.js`):
  - Per-axis stretch zones: board thickness intervals and legs/plinth stay fixed, and the gaps between them stretch.
  - Free axes remap through that map; thin-board thickness is detected from geometry.
  - Hardware keeps its distance to the nearest edge.
  - It falls back to proportional scaling, with a warning, when the new size is smaller than all fixed parts together.
  - Manual per-part lock is not ported.
- ✅ RK-06 A shared group is made unique first, and shared child definitions are cloned before resizing (verified).
- ◐ RK-07 Roles come from definition kinds (panel/cabinet/worktop/accessory) plus thin-board detection. There is no manual role or name regex.
- ✅ RK-08 Cabinets inside a group get new spec w/d/h and rebuild parametrically; they are never scaled.
- ◐ RK-09 Atomic: one `model.op`, rolled back on error. There is no separate ±0.8 mm verification pass (the Node test checks positions).
- ✅ RK-10 Inspector follows the selection live (existing).
- ✗ RK-11 Dead functions: not applicable.
- ✅ RK-12 One undo step per action ("Resize group", each quick edit).
- ✅ RK-13 The cut list is always computed from the definitions, so nothing has to be synced.

## Room Builder (RB-)
- ✅ RB-01 Lengths are stored in mm.
- ✅ RB-02 Corner joins: PROFIN `buildRoom` extends joined walls by their thickness (existing).
- ✅ RB-03 Template walls follow the room face with the thickness outside (`room-templates.js`). At inside (reflex) corners the next wall starts 2 mm along, so the corner join no longer pokes into the room.
- ✅ RB-04 "Wall by wall" uses absolute headings (0° = +X), closes the outline itself and fixes the winding by signed area.
- ✅ RB-05 Walls run z 0..H; floor and ceiling slabs come from the room (existing).
- ✅ RB-06 Floor placement is the same everywhere (one slab, existing).
- ◐ RB-07 Floor and ceiling use the bounding box of the walls, so L/U rooms get a rectangular slab.
- ✅ RB-08 Openings are parametric records `{wall, at, w, h, sill}` and survive wall edits. A template replaces the walls and warns that their openings go too.
- ✅ RB-09 Walls are room data, not nested instances (existing).
- ◐ RB-10 Openings are placed by "From wall start" (edge-based). There is no right-side or centre mode.
- ✅ RB-11 Opening types with default sills: door 0, window 1000 (existing `OPENING_TYPES`).
- ✅ RB-12 Walls are edited individually and keep their shape; template settings are remembered.
- ✅ RB-13 Walls are typed room data, and all strings are in English (with Albanian translations).
- ✅ RB-14 All inputs are mm numbers.

## Offer Pro (OF-)
- ✗ OF-01 Offer database: P4 (offer / client info).
- ✗ OF-02 Totals on client and server: P4.
- ✗ OF-03 Cost and margin off customer documents: P4.
- ✗ OF-04 Two "margin" labels: P4.
- ✗ OF-05 Document numbering: P4.
- ✗ OF-06 Version history: P4.
- ✗ OF-07 Axis mapping: P4.
- ✗ OF-08 Non-SketchUp import feed: P4.
- ✗ OF-09 Catalogue match confidence: P4.
- ✗ OF-10 Discount on the print: P4.
- ✅ OF-11 The PROFIN Quote tab already prices board m² by group, edge banding metres, hardware and labour %.
- ✗ OF-12 One ledger function: P4.
- ✗ OF-13 Print template: P4.
- ✗ OF-14 Media paths and currency label: P4.

## Licensing (LIC-)
- ✗ LIC-01 Hardware fingerprint: not applicable (licensing is not ported).
- ✗ LIC-02 Signed tokens: not applicable.
- ✗ LIC-03 Licence types: not applicable.
- ✗ LIC-04 Clock-rollback guard: not applicable.
- ✗ LIC-05 Licence check: not applicable.

## Also added (outside the checklist)
- Sheet layout tab:
  - Settings: algorithm, level, objective, strip direction and order, kerf, 4 trims, minimum offcut, sheet size, rotation, grain, worktops, and offcuts in stock (`L×W×qty`) for a chosen material.
  - Totals: sheets, pieces, yield, waste, saw-cut metres, reusable offcuts and overflow.
  - Per material: a sheet-size override.
  - Per sheet: a numbered SVG, the reusable offcut, and a cutting-order table.
- Material manager:
  - Folders: create, rename, and delete (in-use materials are kept and moved to Unsorted).
  - Move materials by select.
  - Import one photo, several photos, or a whole folder (it becomes the folder name), with editable names.
  - Edit name, use, scale, surface and thickness.
  - Search and sort.
- Quick edit (single unit or multi-selection):
  - Width presets, door split 1–4, mirror, on the floor.
  - All white, front ↔ carcass swap.
  - Copy look to all units; copy size & build to units of the same type.
- Room from template (Tools menu): rectangle, L, U, or wall by wall, measured inside or outside, with a live outline preview.

**Not done / left:**
- Manual nesting (UI-19).
- Per-part edge and size overrides (need P1 `cabinet.js` support).
- Virtual scrolling.
- Footprint-shaped floor slabs for L/U rooms.
- A browser check of the UI (only Node-verified).
