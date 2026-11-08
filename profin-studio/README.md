# PROFIN Studio

PROFIN Studio is a kitchen and furniture planner for the browser. It works the SketchUp way (components, groups, tags, scenes, a Measurements box), is simpler to use, and has a built-in photoreal path-tracing renderer.
It's plain HTML and JavaScript with no build step.

## Run

```bash
node profin-studio/serve.mjs
```

Open http://localhost:5178. The first load needs internet, because Three.js and the path tracer load from the jsDelivr CDN. To publish it, upload the folder to any static host (Netlify, GitHub Pages, an Nginx or Apache folder). Opening `index.html` straight from disk doesn't work, because ES modules need `http://`.

To rename the product, edit `js/config.js`.

## What's inside

| Area | Where | Notes |
|---|---|---|
| Component model | `js/core/model.js` | Definitions (stored once) and instances, groups (Make group / Explode), Make unique, tags, scenes, undo/redo for every change |
| Cabinet engine | `js/core/cabinet.js` | Parametric units: carcass, rails or full top, back panel (nailed on or in a groove), shelves, dividers, front zones (door, drawer, glass, lift-up, appliance), handles, handleless channels, legs, kickboard, LED strip, cut list, hardware |
| Catalog | `js/core/catalog.js` | 176 templates: base, drawer, sink, oven, blind and L-shaped corners (folding doors), island, wall, lift-up, glass, tall, fridge, wardrobes, bookcases, TV units, chests, nightstands, sideboards, shoe cabinets, vanities and free boards |
| Accessories | `js/core/accessories.js` | 22 families with variants (sinks, hobs, taps, hoods, appliances, pendant lights, tables, chairs, stools, desks, beds, sofas, rugs, plants, decor) |
| Room | `js/core/room.js` | Walls drawn as segments with real corners, windows and doors cut into them, floor and ceiling |
| Kitchen wizard | `js/core/wizard.js` | Straight, L, U, galley, plus island options: room, units, worktops, window, door, appliances, lights and decor |
| Materials | `js/core/materials.js`, `js/core/textures.js` | PROFIN board library, metals, room finishes, 8 one-click styles, and procedural wood, marble, granite, concrete, parquet, tile and fabric textures at real scale. **Supplier boards:** 1,748 real decors (AlfaWood, Kastamonu, Kronospan, Egger, Starwood, Yıldız Entegre, Fundermax compact fronts, RAL Classic, Kastamonu/compact/quartz worktops, laminate) in `js/data/board-library.js`, photos in `library/boards/`. Materials tab ▸ 🏭 Supplier boards; a decor joins the unit material lists once used |
| Viewport | `js/view/viewer.js` | SketchUp axes, edges, X-ray, parallel projection, cut-away walls, glue-to-wall placement, magnetic snapping, move/rotate gizmo, paint, walls, tape, Board (rectangle + height) and Push/Pull tools |
| Drawings | `js/ui/drawings.js` | A4 sheets: dimensioned floor plan and an elevation of every wall with units (door swings, unit codes, width and height chains, title block). Print or save as PDF, or download SVG |
| Your textures | `js/ui/dialogs.js` | Import a photo as a front, carcass, worktop, wall or floor material at real scale. It is saved inside the project file |
| Shell | `js/ui/shell.js`, `index.html`, `css/app.css` | The interface frame, dark by default: the 3D view fills the window and every control floats over it as a glass card. Top left: brand and project name; top centre: the tool dock; top right: search (`Ctrl K`), undo/redo, Drawings, Reports, Render and one menu (File / Edit / View / Tools tabs, language and theme). Left: an icon rail that opens the Add / Materials / Outliner / Scenes card (`[`, closed by default, resizable). Right: the inspector card appears when something is selected, or stays pinned with `]` (the rail's Scene button shows the room settings). Bottom: the status pill with Measurements, the contextual Quick swap strip, the view controls. Also: grouped Tools menu, command palette, tooltips with shortcuts, shortcut sheet (`?`), stacked toasts; design tokens in `app.css` |
| Languages | `js/ui/i18n.js` | English and Albanian (Shqip), switched with the EN/SQ button |
| Renderer | `js/render/`, `js/view/render.js` | **PROFIN Render**, our own WebGPU path tracer (design and GPU data contracts in `docs/PROFIN_RENDER.md`; the WGSL shaders are meant to be reused by a future Windows app). It has layered kitchen materials, a physical sun and sky, automatic window portals, real light units and lamp profiles, adaptive sampling, a denoiser, live LightMix per light group, camera and look controls, and render-element export. Browsers without WebGPU use the Classic engine (three-gpu-pathtracer) |
| Reports | `js/ui/reports.js` | Summary, cut list with edging, hardware, sheet layout (nesting), and a quote with editable rates, labour and VAT. CSV export and print |

## Feature modules (ported from the old suite)

Feature modules live in `js/modules/` and `js/production/` and plug in through `js/core/registry.js`, adding catalogue items, unit types, inspector sections, report tabs and Tools-menu commands. The porting status per feature is in `../aj-archive/docs/PORTING_STATUS.md`.

| Module | Files | What it adds |
|---|---|---|
| Catalogue series | `catalog-series.js` | About 1,800 templates in 33 categories (handleless, lift-up, glass, functional, bathroom, laundry, office…) |
| Front styles | `front-styles.js`, `data/fronts.js` | 17 door styles (shaker, grooved, 5-piece, glass frames…), 14 handleless channel families |
| Hardware | `data/hardware.js` | 95 hinges, 121 drawer systems, 131 mechanisms, 56 handles |
| Wardrobes, under-stairs, corners | `wardrobe.js`, `stairs.js`, `corners.js`, `partkit.js` | Sectioned wardrobes with sliding doors, sloped/stepped under-stairs units, 90° post and L corners, per-part edges/trims |
| CNC & production | `production/*`, `production.js` | Machining from geometry, DXF/CSV/JSON/G-code (post-processors as data) and saw-list exports, shop-floor stations, Code-128 labels, assembly/packing/work-order/purchasing/edging/profile reports |
| Nesting | `nesting.js` | Sheet optimiser with grain, kerf, trims and offcuts |
| Floors, decor, radius, worktops | `floors.js`, `floor-pattern.js`, `decor.js`, `radius.js`, `worktop-pro.js` | Herringbone/chevron/tile floors with skirting, wall panels, curved units, L/U worktops with cut-outs |
| Project & offer | `project.js` | Client details, numbering, offer with discounts/VAT/advance and A4 print, wall layout, tools launcher |
| Library & editing tools | `library-tools.js`, `quick-edit.js`, `material-manager.js`, `structure-editor.js`, `room-templates.js` | Favourites/recent, size filters, quick edits, material folders, smart group resize, L/U room templates |
| Cabinet editors | `drawer-editor.js`, `door-tools.js`, `column-editor.js`, `cabinet-tools.js`, `wardrobe-masters.js`, `core/contours.js` | Front stack editor, front resize/corner shaping, door-gap rules, tall-unit column editor, units list, 185 CNC front models, 7 bedroom wardrobe presets; handleless notch plan in `cabinet.js` |
| CNC workspace | `production/workspace.js`, `edits.js`, `editor2d.js`, `simulator.js`, `audit.js`, `process.js`, `learn.js`, `dxfref.js`, `prodmat.js` | Barcode scan, 2D drag editor with stored manual edits, machining simulator with time estimate, health audit, 31 machine profiles, per-machine process and coordinate settings, learning from sample files (saw templates incl. HOLZ-HER) — outputs say "verify on your machine" |
| Shop drawings | `shop-drawings.js`, `exploded.js`, `drawkit.js`, `ui/drawings.js` | Per-unit shop sheets with barcode part cards, one-document production set, animated exploded view, wardrobe/radius/exploded sheets, island elevations |
| Offers & import | `offer-tools.js`, `offer-register.js`, `offer-import.js`, `legacy-import.js` | Offer versions, payments, offer register, EN/SQ/DE print; CSV/JSON line import with catalogue matching; import of old V5 project files with a report |
| Sinks, floors, arrange, suite | `sinks.js`, `floor-presets.js`, `nest-manual.js`, `arrange.js`, `arc-detect.js`, `suite.js` | Sink library with keep-ratio sizing, 124 floor presets, hand nesting, parallel/align tools, boards-on-an-arc to curved board, icon themes and a global progress bar (`app.busy`) |
| Round 3 additions | `wardrobe-editor.js`, `stair-run.js`, `material-roles.js`, `openings.js`, `pick-tool.js`, `ui/vlist.js`, `production/head.js`, `recipes.js`, `printables.js`, `cabinet3d.js` | 2D wardrobe editor with nested zones, one stair line across a run, role material profiles and texture mapping, openings from left/right/centre, click-points tool (floor areas, holes, free slabs), virtual lists, CNC tool-bank editor, operation recipes, A4 production printouts, cabinet 3D view in the CNC workspace |
| Free design | `model-import.js`, `plan-import.js`, `shape-editor.js`, `profiles.js`, `mirror-scale.js`, `annotations.js`, `sections.js`, `joinery.js`, `production/joints.js` | Import of 3D models (GLB/glTF, OBJ, DAE, STL) and floor plans (DXF, images, PDF) with calibration and walls from the plan; shaped boards (curves, cut-outs, notches, edge profiles); profiles along a path (cornice, pelmet, plinth, skirting, handle rails); mirror that flips cabinet handing; scale by resizing; 3D dimensions and labels; section cuts; automatic joinery, hardware and CNC for Board-tool furniture. Data contracts in `docs/FREE_DESIGN.md` |
| Classic series | `classic-series.js`, `data/classic-series.js` | 2,820 cabinets of the old catalogue at their old sizes in 16 "Classic ·" categories (base, wall, glass, tall, appliance housings, wardrobes, bathroom, TV, shoe, laundry, office…), generated and checked part by part against the old templates by `aj-archive/tools/catalogue-compare/classic.mjs` |
| Sinks & hobs | `product-models.js`, `data/product-models.js` | 23 manufacturers' sinks and 3 hobs (converted from SketchUp to Collada in `library/models/`) in the Add library. They sit in the worktop at the right depth, measured from each model, and Worktop PRO cuts the matching hole automatically |
| Photographer & presentation | `photographer.js`, `presentation.js` | Straight verticals in renders (level camera + lens shift, same framing in viewport and PROFIN Render); "Find best views" proposes corner, elevation, three-quarter, detail (with depth of field) and doorway shots as scenes; "Show me options" renders 2–4 finish combinations from one view into a labelled comparison sheet; A3 client presentation sheet (renders, plan, finishes, details, optional price; EN/SQ). Contracts in `docs/PRESENTATION.md` |

Modules load one by one (`js/modules/index.js`); a module that fails is skipped and named in a message, and the rest of the app keeps working.

## Using it

1. **File ▸ New kitchen** (or the start screen, or the card in the empty viewport). Pick a layout, the room size and a style, and you get a complete kitchen.
2. **Click** anything and the inspector card appears on the right (press `]` to keep it open; its Scene button on the rail shows the room settings). A badge shows how many copies share that definition. **Make unique** splits one off. The tools (Select, Move, Rotate, Paint, Board, Push/Pull, Walls, Measure, Doors, Worktop) are in the dock at the top; hover any button for its name and shortcut. The library opens from the icon rail on the left and closes again with the same button, so the model keeps the whole window.
3. **Quick swap** strip (bottom of the viewport) follows the selection: with a unit selected, step through handles, finishes, legs, front layouts, colours and handleless options; with an accessory selected, its family comes first and shows the variant you are on; with nothing selected it becomes **Quick add**, and a click places an accessory.
4. **Search everything** with `Ctrl K`: tools, menu commands, the 40+ module tools, catalogue units, materials, styles and saved scenes, with the arrow keys and Enter. In the Add panel, the **category picker** (first chip) lists every catalogue category with counts; `/` jumps to the search box.
5. **Materials** tab: apply a whole-kitchen style, or pick a material and paint fronts, carcasses, worktops, walls and floors. Alt+click paints a single part.
6. **Render**: choose lighting (sunny, overcast, golden hour, studio, evening) and quality. You can orbit freely while it renders; the image refines when you stop. Use **Save image** to download.
   - **Ready-made lighting** (top of the render panel) sets up a balanced image in one click: Bright daylight, Soft overcast, Golden hour, Cosy evening, Studio product or Night drama. Each one sets the sky, sun height, haze, clouds, lamps and exposure together, and aims the sun. With the camera inside a room that has windows, the sun comes through the biggest window, angled so the patch of light lands where the camera looks. Otherwise the sun comes from behind the camera, 40° to its left, so the fronts you see are lit and the shadows fall to the side. **Aim sun** re-aims it after you move the camera.
   - **Tips for this shot** checks the current settings and the room, and lists what will spoil the image first (⚠): lamps off at night, daylight in a room without windows, a high midday sun, Draft quality, exposure pushed too far, the denoiser off, low resolution, or leaning verticals. Then it gives advice for the chosen setup. The code is in `js/modules/light-recipes.js`, which adds a section through the `REGISTRY.renderPanelTop` hook.
   - In PROFIN VRAY, a setup with a different lamp layout (for example Cosy evening, which adds ceiling spots) compiles new shaders the first time it is used, which takes a few minutes on a GTX 1650.
7. **Drawings**: plan and elevations with dimensions for the client and the installer. Use **Print / Save as PDF**.
8. **Reports**: cut list, hardware, sheet layout and quote.
9. **Custom furniture**: with the **Board** tool (`D`), click a corner, click the opposite corner, then lift for the height (or type `w,d` and then `h` in Measurements). **Push/Pull** (`P`) drags any face of a board, worktop or unit to resize it. Select boards and press `G` to make a group, then ⭐ save it to My library.

Navigation and selection: left drag orbits, right drag pans, the wheel zooms to the cursor. **Ctrl+drag** draws a selection box (left to right selects what it encloses, right to left what it touches; Shift adds). **Right-click** anything for a menu of what applies to it. **Drag** an item out of the library and drop it in the scene. The **view cube** (bottom right) turns with the camera; click a face to look from that side. **Walk** (`V`) puts the camera at eye height: W A S D or the arrows move, drag looks around, Q / E go up and down, Shift runs, Esc leaves. `F` frames the selection.

**Exact moves (precision input)**: drag the Move or Rotate gizmo, or a face with Push/Pull, then just type: a distance in mm (or `dx,dy,dz`), an angle, or the face's new size, and press Enter. The value replaces the drag in the same undo step and can be typed again until you do something else. While the Move gizmo is held, `→` locks the drag to X (red), `←` to Y (green), `↑` to Z (blue), and `↓` unlocks. The status bar shows the axis and the live value ("Move X: 412 mm"). Code: `exactTarget`, `applyExactMove/Rotate/Push` and `setDragLock` in `js/view/viewer.js`, `exactValue` in `js/main.js`; a drag and its typed value share one step through `model.op(name, fn, { amend })`.

**Inference** (View ▸ Inference, on by default): while placing, dragging the Move gizmo or drawing walls, a corner of what moves clicks onto a neighbour's corner, an edge midpoint onto a midpoint and a face centre onto a face centre (so a hood centres over a hob), or a corner slides onto a neighbour's edge or a wall line, extended. A coloured dot and a label show what was found: green Endpoint, cyan Midpoint, magenta On face, red / green / blue On axis, orange On edge extension; "(in line)" means lined up with a point above or below. It works at any angle: a unit turned 30° clicks corner to corner onto another. Units square to the walls are first made flush by the magnetic snap, and inference then refines or confirms. Hold `Shift` to keep the inference that is showing (a point pins the unit, a line lets it slide only along that line). A new wall starts exactly on the end of an existing one. Code: `js/view/inference.js` (candidate index rebuilt after model changes, matched in screen pixels with a cap in millimetres so oblique views don't jump), hooked into `updatePlacement`, `inferDrag` and `wallPoint` in `js/view/viewer.js`.

**Smart wall runs** (`js/modules/runs.js`): units standing against a wall form a run per height band (floor: base and tall units with their fillers; wall: wall and tall units). A unit remembers the wall it was glued to while placing (`inst.glued`); otherwise its back within 40 mm of the wall counts. Dropping a unit that partly overlaps a neighbour slides it to the nearest free spot in the same undo step and says what gap is left. With a unit of a run selected, each gap gets a chip in the 3D view (amber under 60 mm); its popover offers a filler in the front plane (up to 150 mm), catalogue units of that width in the neighbours' series and style, or two standard widths, and at an empty square corner a blind corner (with the filler that completes it) or an L-corner. **Inspector ▸ Run** shows the wall, the length used and the gaps, and sets the plinth height (worktops over the run follow), worktop depth, handle and front material for every unit of the run in one undo step; definitions shared with units outside the run are split off first. Hook for modules: `REGISTRY.afterPlace`.

**Families: edit one, apply to its siblings** (`js/modules/families.js`, `js/core/families.js`). Units of one type that the wizard makes together form a family, whatever their width: every three-drawer base unit is one family, every 720 mm wall unit another (`spec.familyId`). A unit that fills a gap in a run joins the family of its type.
- Change one of them (a front height, the handle, the plinth, a module setting) and a message offers **Apply to N siblings**. It applies exactly what changed to the others, joined to the same undo step, so one Undo takes it all back. Each unit keeps its own width; painting and resizing are not offered.
- **Inspector ▸ Siblings** lists the family. **Always apply to siblings** sends every change to the whole family without asking. **Select siblings** selects them all, and **Detach from family** lets one unit go its own way.

**Visibility per scene** (`js/modules/scene-vis.js`). Saving a view as a scene also keeps which layers (tags) are on and which units are hidden. Opening the scene puts them back in one undo step, "Apply scene", so a "Plumbing" scene can hide the furniture and show the **Services** layer (sockets, pipes and radiators from a site survey) on every visit.
- The 👁 button on a scene's row turns this off or on; turning it on keeps the visibility as it is now.
- Under the Outliner's tag list, **Save as set** keeps the current visibility under a name, and the dropdown applies a set. Sets are saved with the project.
- The tag list also shows the modules' layers: Dimensions, Services, Staging.
- Hooks for modules: `REGISTRY.scenes` (`save`, `apply`, `row`, `acts`) and `REGISTRY.tagsPanel`.

**Mirroring a run or the whole kitchen** (`js/modules/mirror-scale.js`).
- **Tools ▸ Mirror the whole kitchen** flips it left ↔ right about the middle of the room, in one undo step. Units swap their handing (hinges, blind and corner sides, end panels, handles), so every door still opens the same way relative to its corner. Worktops follow their units. In a symmetric room the windows and doors are mirrored too, which gives the plan for the mirrored flat.
- **Mirror / flip** with everything selected also flips about the middle of the room.
- **Inspector ▸ Run ▸ Mirror run** flips everything along that wall (base and wall units, worktop, appliances, hood) about the middle of the run.

**Custom unit builder** (Tools ▸ Design ▸ **Custom unit builder…**, `js/modules/unit-builder.js`).
- **Building it:** start from a unit type, or from the selected unit. The inspector's own sections set the size, look, fronts, construction, hardware and the modules' options, and a live 3D picture with the count of parts and hardware follows every change.
- **Rules tab:** the smallest and largest width, the allowed depths and a price class. The run solver offers the unit, stretched to fit, for gaps inside its width range. The price class picks the per-unit labour from the price book.
- **Save to catalogue** gives it a code (e.g. `U450-PULL-OUT-LARDER`) and puts it in Add ▸ **My units** and in My library. Its price comes from its parts like any unit.
- Custom units are kept in this browser; Tools ▸ **Remove custom units…** forgets them.

**Awkward rooms** (Kitchen wizard ▸ **Room feature**; `js/core/awkward.js`, `js/core/wizard.js`). One wall can have a **chimney breast**, a **column**, a **bay window** or a **sloped ceiling**: set its wall, its distance from the corner, its width and depth (or the lowest headroom). Wall segments get a `kind` (`chimney`, `column`, `bay`, `sloped` with a `headroom` profile), and Create kitchen first shows **three proposals** with a plan picture each.
- **Chimney breast or column:** the runs are filled around it (one worktop per free stretch, fillers to close), and the hob goes on the run **opposite the breast**, facing it, when the layout has one (the galley is then recommended).
- **Bay window:** the walls step out with a window in the bay's face, the sink is centred in the bay, and no wall units hang across it.
- **Sloped ceiling:** wall units and tall units are left out wherever the headroom is too low for them.
- Not done yet: units that follow the slope (the under-stairs units of `stairs.js` are not used) and shallower units in a bay.

**Ceilings, bulkheads and cornices** (Scene ▸ **Ceiling**, Tools ▸ Room ▸ **Bulkhead over the wall units**; `js/modules/bulkheads.js`).
- **Bulkheads** run along a wall, all of it or part of it, with a depth and an underside height. By default the underside sits on the top of the wall units. They are drawn from the underside up to the ceiling, with an optional cornice where the face meets the ceiling.
- **Recessed downlights** sit along the middle of the underside. The render uses them as real downlights (`REGISTRY.ceilingLights` in `js/view/render.js`), and the ceiling's own grid of lights leaves the bulkheads out.
- **Lowered ceiling zones** drop the ceiling over a rectangle (an island, say).
- Bulkheads and zones are saved with the room, and every change is one undo step.

**Electrical and plumbing** (Tools ▸ Services, Scene ▸ **Services**; `js/modules/services.js`). Sockets, switches, water points, waste pipes, gas points and radiators sit in `room.services`, the same list the site survey fills. They are drawn on the **Services** layer.
- **Placing:** **Add socket** (and the other kinds) works like a window, a click on a wall places the point there. Scene ▸ Services lists every point to adjust its wall, position and height, or to remove it.
- **Drawings:** the floor plan and the elevations show each point as a symbol with its height. The drawing set ends with an **Installer** sheet listing every point: kind, wall, centre from the wall's start, height and size.
- **Checks:** once the room has any service point, a sink or dishwasher without a water point within 1 m, or an appliance that needs power (dishwasher, oven, hob, fridge, hood, microwave) without a socket within 1 m, is flagged.

**Standards per country** (Scene ▸ **Standard**, Kitchen wizard ▸ Standard; `js/core/standards.js`, `js/modules/standards-ui.js`).

| Profile | Carcass | Plinth | Wall units from | Gaps |
|---|---|---|---|---|
| Generic | 720 | 100 | 1450 | 2 / 3 |
| Germany (DIN) | 780 | 100 | 1450 | 2 / 3 |
| United Kingdom | 720 | 150 | 1400 | 3 / 3 |
| Italy | 720 | 120 | 1450 | 2 / 2.5 |
| Turkey | 720 | 100 | 1500 | 2 / 3 |

- **Custom** starts from the current profile and keeps its own values with the room.
- New units and catalogue units follow the room's profile (`room.standard`, saved with the project), and the wizard builds the kitchen with it.
- **Switching** re-derives every unit that still has the old profile's values, in one undo step: carcass height, plinth, gaps, wall units on the old band, the band itself, and the sink, hob and taps on the worktops. Worktops follow their units. Values changed by hand stay; **Re-apply standard** gives them the profile's values (to the selection, or to all units).
- Each profile also records System 32 drilling and the drawer-box kind for reference; the CNC output does not read them yet.

**Plan beside 3D** (View ▸ Plan beside 3D, or `Shift P`): the floor plan opens on the left, live and editable, and the 3D view moves aside (drag the divider to resize; it stays open next time). It is the printed floor plan (walls, openings, footprints, door swings, width chains) drawn by the same code (`planSVG` in `js/ui/drawings.js`). Click a unit to select it (Shift adds; click again on the same spot to reach the unit underneath, e.g. the base unit under a wall unit); drag it to move it, with the same magnetic snap as in 3D. Drag a wall to move it sideways (the walls joined to it stretch), or drag a round handle to stretch a wall from its end (it stays square within 3° and snaps to other wall ends). Units standing against a wall move and turn with it; openings keep their place. Double-click a wall to add a window. The wheel zooms, dragging empty paper pans, `F` over the plan fits it. The red wedge shows where the 3D camera stands and looks; with Walk on, a click in the plan puts the walker there. Selection and hover follow between both views, and every edit is one undo step. **Elevations**: the tabs on the plan's bar (Plan · A · B · C · D, walls with units only) or a click on a wall's letter show that wall's elevation, drawn by the same code as the printed one (`elevationSVG`). Drag the blue line to lift or lower every wall unit on that wall together; drag the orange line to set the splashback (upstand) of the worktops on it; drag a unit's grip to change its width, and the units to its right move along so the run stays tight (a shared definition is made unique first). Each is one undo step. Code: `js/view/plan.js`.

Shortcuts: `Space` select · `M` move · `Q` rotate · `B` paint · `D` board · `P` push/pull · `L` walls · `T` measure · `R` render, or rotate while placing · `O` open doors · `W` worktop · `G` group · `F` zoom to selection · `V` walk · arrows nudge · `1–6` views · `Shift Z` zoom to fit · `Shift P` plan beside 3D · `[` / `]` library and inspector panels · `Ctrl K` search · `?` shortcut sheet · `Esc` cancel.

## Rules (constraint-aware units)

Every change runs the rules in `REGISTRY.constraints` inside the same op, so a correction is part of the same undo step, and the status bar says what was kept and why (`model.op` → `applyConstraints`; code in `js/core/constraints.js`).

- **Worktops follow their units**: a worktop made by the wizard or with `W` remembers the units under it (`spec.over`); when one of them moves or changes (width, depth, plinth, height) the worktop is fitted again: length, position and height. Extra length past the units (end fillers, overhangs) and a depth set by hand (`spec.extend`, `spec.dFixed`) are kept. Changing the plinth on a run moves its worktop.
- **Wall-unit band**: the wizard sets `room.wallBand` (bottom 1450 mm, top = bottom + the wall-unit height). A wall unit moved or resized outside it is put back inside. A unit can be freed from the band (Inspector ▸ Rules), the band values and switch are in Scene ▸ Rules, and dragging the blue band line in an elevation moves the band with the units.
- **Tall units and the wall units' top line**: a tall unit whose top misses the top of the wall units on its wall gets a warning in the inspector (not a silent change) with **Match the wall units**.

## Appliance checks

`js/modules/appliance-rules.js` knows what each appliance needs (`APPLIANCES`: door swing, ventilation, socket and water; sizes come from the model) and checks the plan like a fitter, after every change: a hob at least 300 mm from a side wall or a tall unit; the extractor 650–750 mm above the hob and centred over it (a hob without one is noted); the dishwasher next to the sink; the fridge door's swing free of other items (and a note when the fridge stands against a side wall); an oven at eye level only inside a tall unit. Each finding is `{ rule, severity, text, ids, fix? }` from a pure function over the model (more can be added in `REGISTRY.applianceRules`). The status bar shows a badge ("⚠ 2 checks"; click to step through them and select the items), the inspector has a **Checks** section on the items involved, and Reports ▸ **Checks** lists them all. Mechanical fixes are one click and one undo step: *Move extractor to 700 mm*, *Centre the extractor over the hob*, *Move the hob … mm away*.

## Live pricing

The project's price is always on screen: the status pill shows the total incl. VAT (🔒 when locked) and opens the Quote report; the inspector's **Price** section shows the selected item's price excl. and incl. VAT, with a **Breakdown** popover (boards, edging, hardware, labour, margin, VAT). A change shows within a frame or two (a front material change in ~40 ms on a laptop).

- **Price book** (Tools ▸ Price book…), stored with the company: boards per m² by material group, edge banding per metre, hardware per category and **per code** (the codes used in the project are listed), labour as % of materials plus a fixed amount **per unit type** (base, drawers, sink, wall, tall, corner), **margin %**, VAT and currency. The Quote tab's rates are the same book (the old keys stay as aliases), so the quote, the status pill, the inspector and the offers always agree.
- **Price lock**: issuing an offer (Quick offer or a new offer version) stores the price book with the project; later price-book changes leave it alone, and edits made while it is locked change only that project. **Use today's prices** (Quote tab or Price book) removes the lock.
- Code: `js/core/pricing.js` (`priceOf`, `instancePrice`; quantities memoised per definition id + spec, so only a changed definition is measured again) and `js/ui/pricing.js`; `quote()` in `js/ui/reports.js` delegates to `priceOf`.

## Cloud projects

Sign in with an e-mail link (File ▸ **Sign in to the cloud…**) and projects open on any computer and can be shared with your company. File ▸ **Cloud projects…** lists your companies' projects: open one, save this project there, or open an older version. File ▸ **Save to the cloud** saves now. A project opened from or saved to the cloud stays linked: each change is saved there 2.5 s after the last one, and the save dot shows the state (green synced, blue saving, grey ring offline, red conflict). The browser copy stays the working copy, so work goes on offline and the waiting changes go out when the connection is back. Every save builds on a version number; if someone saved in between, you choose: load their version, keep yours as a copy, or overwrite (all versions stay on the server). After the first sign-in you can upload this browser's project and the versions saved by name. A new project (wizard, new room, new) is not linked until you save it to the cloud.

The client is `js/cloud/cloud.js` (API) and `js/cloud/ui.js` (dialogs, sync, save dot). The server is in `../cloud/` (see its README): run `cd cloud && npm run dev` and a studio on localhost finds it.

## Walkthrough tests

`tools/walkthrough/` drives the real app headless in the installed Edge or Chrome (playwright-core, no browser download): it serves the folder, builds the wizard kitchen and runs each file in `tests/` with real mouse and keyboard input. Run it before merging:

```bash
cd profin-studio/tools/walkthrough && npm install && npm test
```

`node run.mjs precision` runs only the matching tests; `HEADED=1` shows the browser. Three.js still comes from the CDN, so it needs internet.

What they cover:

- **Units** (`00-units`): every catalogue entry builds a sound cut list (positive sizes, whole quantities, a material, no NaN, sound bounds), and the sheet nesting places every part of a whole kitchen and of a stress set once, inside its sheet, without overlaps and with the grain respected.
- **Features** (`01`–`14`): one file per roadmap item, driven with real mouse and keyboard input.
- **Screenshots** (`15-visual`): three fixed scenes (iso view, top view, the plan pane) compared with the pictures in `tools/walkthrough/baselines/<platform>/`. A few pixels may differ; a changed look fails. A platform without baselines stores them on the first run (commit them); `UPDATE_BASELINES=1 node run.mjs visual` replaces them after an intended change.
- **Render** (`16-render`): a Good-quality PROFIN Render of the wizard kitchen against its baseline. It needs WebGPU, so it runs with `GPU=1` on a machine with a GPU and skips itself elsewhere.

Every push and pull request runs the cloud API tests and the walkthrough on GitHub Actions (`.github/workflows/tests.yml`, Node 22, Playwright's pinned Chromium with `PW_CHROMIUM=1`). The pictures each run takes are kept as the `walkthrough-artifacts` download; to start the Linux baselines, take them from there into `baselines/linux/`. The render job runs only on a self-hosted runner labelled `gpu`, switched on with the repository variable `GPU_RUNNER=true`.

## Real-life look: photographic materials and real props

- **Photographic textures** (Materials pane, on by default): for every textured finish (oak, walnut, parquet, marble, quartz, granite, terrazzo, concrete, tiles, fabric, brushed metal) `js/render/photo-materials.js` fetches a CC0 texture set from Poly Haven (colour, normal and roughness maps, 1k) the first time the finish is used, tints it so its average matches the catalogue colour, and swaps it into the material. The viewport and PROFIN Render both use it; the renderer keeps the set's own normal and roughness maps instead of deriving them. The asset list is cached for a week; without internet the procedural textures stay. The render studio waits up to 6 s for pending sets.
- **Real props** (Add ▸ Real props, `js/modules/photo-props.js`): plants, ferns, vases, bowls, stools, kettles, cups, bottles, boards, baskets, books, bread and jars as CC0 glTF models from Poly Haven, imported through the model importer on first use (so they live in the project and render with their own materials). Tools ▸ Presentation ▸ **Real plants, vases and bowls…** replaces the simple accessory plants, vases and fruit bowls in place.

- **Wizard finish**: every wizard kitchen gets a pencil-round worktop front edge (Worktop PRO), double sockets 220 mm above the worktop about every 1200 mm (kept clear of the hob, sink, corner units and windows), a 2 mm dark shadow reveal along the back of each wall unit's bottom (`spec.shadowGap`, drawn only, never a part or priced) and skirting along the free walls: `room.skirting.skip` lists the spans behind the units, which the skirting leaves out (`js/core/wizard.js`, `js/modules/floors.js`). With **Plants & bowls ▸ Real 3D models** (on when online) the wizard swaps its plant, vases and fruit bowl for the Poly Haven props right after building.
- **Film grain and lens fringing** (Render ▸ Camera & look, both 0 by default): monochrome grain, stronger in the shadows, and lateral chromatic aberration (red a touch larger, blue smaller towards the corners), applied in PROFIN Render's display pass before tone mapping (`display.wgsl`; they travel in the unused `w` of the white-balance rows, so the display uniform layout is unchanged).
- **Photo** lighting recipe (Ready-made lighting): soft daylight, auto exposure to key 0.18, glare 0.2, vignette 0.3, grain 0.15, fringing 0.3, and the lens by shot: 24 mm for a room, 35 mm with depth of field focused on the target when the camera is within 1.8 m of it.

## Scanning a material sample

- **Perspective** (swatch dialog, next to Auto crop): the crop becomes four corners to drag onto the sample's corners; the picture is straightened through a homography (`homography`, `warpQuad` in `js/modules/swatch.js`, 2 × 2 sub-samples), then evened out, made seamless and given its normal and roughness maps as before. Seen at an angle, a sample's height can't be read from the photo, so **Sample height (mm)** sets it (empty: taken from the corners).
- **Stored maps**: saving keeps the normal and roughness maps with the material (`model.materials[].maps`, as PNG assets saved with the project and in the cloud), so the viewport and PROFIN Render use exactly what the dialog made; older materials still derive them on the fly.
- **Scan with the phone** (Tools ▸ Materials ▸ Scan a sample with your phone…, needs a cloud sign-in): the computer opens a 15-minute slot in the cloud and shows a QR code for `scan.html`; the phone takes the photo (camera, shrunk to 3000 px) and sends it with the slot's key; the computer picks it up and opens the swatch dialog in perspective mode. The QR code comes from `qrcode-generator` on jsDelivr; offline the link is shown instead. A studio on `localhost` can't be opened by a phone: use the hosted studio or the computer's network address.

## 360° panoramas and 3D links

- **360° panorama** (Tools ▸ Presentation): six 90° views from where the camera stands, stitched into a 2:1 equirectangular JPG (`cubeFaces`, `equirectFromFaces` in `js/modules/panorama.js`). From the 3D view it takes a second; with the render studio open, each face is path-traced at the quality set there (output "1024×1024 (panorama face)"), so a Final-quality panorama takes six renders. **Look around** opens it in `viewer.html`; the JPG also works in any 360° viewer.
- **Share a 3D link…** (needs a cloud sign-in): the model goes to the cloud as GLB (textures baked in, the room included) with the last panorama, as a public read-only link to `viewer.html#share=…`. The client turns and zooms the kitchen, can **Walk** through it at eye height (W A S D, drag to look), switches to the **360°** view, and taps the numbered dots for each unit's finish (and its price incl. VAT if you ticked *Show prices*). The link can be revoked; a revoked link says so. Server side: `/api/shares` in `cloud/server.mjs`.

## AR on site

A shared 3D link also carries the kitchen for augmented reality: a USDZ for iPhone and iPad (AR Quick Look) and the GLB for Android (Scene Viewer), both at true scale and not resizable, plus a **1 m test cube** with a 10 cm grid to check the scale with a tape measure on site. `viewer.html` shows **View in your room** and **1 m test cube** on phones and tablets (on a computer the button says to open the link on a phone). Tools ▸ Presentation ▸ **Export for AR (USDZ)** saves the USDZ directly. For a light file the AR copy keeps each material's colour map at up to 512 px and drops its normal and roughness maps (about 10 MB for a wizard kitchen). Code: `js/modules/ar.js` (three.js USDZExporter and GLTFExporter on `Viewer.exportWrap()`: metres, Y up). Not yet tried on a phone in this repository's tests: the walkthrough checks the files, their scale and the links each platform gets.

## Client portal

Tools ▸ Project ▸ **Client portal…** (needs a cloud sign-in; the project is saved to the cloud first) opens a page for the client, `portal.html`: the kitchen as designed and in each saved scene, the floor plan, the offer, and the options you prepared: **finishes** (kitchen styles, each pictured and priced against the design by applying it for a moment and undoing it) and **layouts** (versions saved by name, drawn and priced without touching the open project). The client picks, and the total follows. The server works out every total from the option prices, so the page can't change a price. The client approves with their typed name, a signature drawn with finger or mouse, and a tick. After that the choices are locked and they can pay the deposit (default 30 %). The studio's dialog shows the state, the signature and the project **timeline**: portal opened, viewed, each choice, approval, payment.

Payments: with `STRIPE_SECRET_KEY` the cloud server opens Stripe Checkout and its webhook (`STRIPE_WEBHOOK_SECRET`, signature checked) marks the deposit paid. With `PAYMENTS_DEV=1` (development only) the deposit is marked paid without any money moving. With neither, the client is told the designer will send payment details. The Stripe path is written against Stripe's API but has not been run here: it needs your keys. Code: `js/modules/portal.js`, `portal.html`, `/api/portals` in `cloud/server.mjs`.

## Production bridge: post-processors and the shop floor

**Post-processors as data.** Each machine family has one JSON file in `js/production/posts/`:

- **Generic ISO**: the reference program.
- **HOMAG**: woodWOP conventions.
- **Biesse**: bSolid.
- **SCM**: Xilog / Maestro, one job file with a sub-program per panel.
- **HOLZ-HER**: NC-HOPS.

A post describes:

- the zero corner, and whether Z0 is the panel top or the table;
- the work offset and the tool numbers;
- the header, footer, tool-change, drilling-cycle and turn-over macros;
- the number format, comments, line numbers and file layout.

How they are used:

- Tools ▸ **Export G-code** and the CNC job package render through the machine's post. Point-to-point centres now get ISO programs as well as the DXF/CSV.
- CNC workspace ▸ **Post** shows the panel's program as the post writes it, reads it back and checks it against the reference program: the same holes, cut points, tool numbers and stops. The program is drawn on the panel. **Check every panel** runs the check over the whole job.
- **Edit a copy** saves your own post (zero corner, tools, macros) in this browser. **Test piece through this post** writes the 300 × 200 test panel for a trial on an offcut.

The family posts are drafts: they follow each family's usual conventions and must be checked on the machine before production. Native programs (CIX, MPR, PGM, HOP) are still not generated. Code: `js/production/posts.js` and `postview.js`.

**Shop floor.** Tools ▸ Project ▸ **Send to production…** sends the project's parts to the cloud as an order. Each part carries:

- its label barcode, size, material and edges;
- its route: cut → edge (if banded) → drill (if machined) → assembly (cabinets);
- its assembly step, plus the unit's boxes and hardware.

**Station links** open `station.html` (or `index.html?station=…`) on a tablet at each station, with no account. The station lists the open jobs. Scanning a part's barcode (a scanner types it and presses Enter) shows:

- the part and its route;
- the assembly step, with an exploded drawing: the part in yellow, the parts already in place pale;
- the unit's hardware at assembly, the operations at the CNC and the edges at the bander;
- a warning when an earlier station has not marked the part yet.

**Mark done** records the part at that station, and the progress flows back:

- the studio's status bar shows "12 of 48 parts cut";
- the project timeline gets each finished station;
- the client portal shows the stage ("In production: Edge banding").

Code: `js/modules/shopfloor.js`, `js/station.js`, `js/production/assembly.js`, and `/api/projects/:id/orders`, `/api/stations` and `/api/station/:token` in `cloud/server.mjs`.

## Assembly instructions

Tools ▸ Production ▸ **Assembly booklet (A4)** prints one section per cabinet. Each section has:

- the parts table in assembly order, with step numbers and label barcodes;
- one exploded drawing per step: bottom, sides, top and rails, back, shelves, drawer boxes, fronts, plinth. The step's parts are in yellow, the parts already in place pale and the later ones left out;
- hardware callouts with codes on the step where each item is fitted: cam connectors and dowels with the sides, legs with the bottom, shelf pins with the shelves, hinges, plates and handles with the fronts, kickboard clips with the plinth.

**Assembly overview (wall page)** is one A4 landscape page with every unit assembled (size, parts, steps) and the hardware totals for the project. Both are also on the Assembly report tab. The drawings use the exploded view's rules by role, so they match the 3D viewer and the shop-floor station. Code: `js/production/booklet.js`, `js/production/assembly.js`, `js/modules/assembly-booklet.js`.

## Live editing and comments

Tools ▸ Project ▸ **Live editing…** joins the cloud project's room, and everyone in it edits the same kitchen. Joining takes the current state from those already there.

- **Changes travel as they happen.** Every change (and every undo or redo) goes out as the parts of the project it touched: units, unit types, the room and its scenes. Others see it at once.
- **Undo stays your own.** Other people's changes add nothing to your undo list. While live, undo keeps your last 20 steps and never takes back what others did.
- **The last change wins** when two people change the same unit at the same moment. That change is kept for everyone, and both people get a message saying so.
- **Presence.** A marker with each person's name stands where they point in 3D, and their selection is outlined in their colour.
- **Comments pinned to units.** The inspector's **Comments** section holds the selected unit's thread (type and press Enter). The live panel lists every open and resolved thread, with reply, resolve and go-to-unit. New comments reach everyone live.

The status bar shows **Live** with each person's initial and the number of open comments. A dropped connection reconnects on its own, and a project that was live rejoins after a reload.

Saving keeps working while live: a version conflict saves on top, because everyone has the same model. Viewers can watch and read but not edit. Code: `js/modules/collab.js`, and the WebSocket room `/api/live` plus `/api/projects/:id/comments` in `cloud/server.mjs` (no new dependency). One server process keeps the rooms.

## Plugins

Tools ▸ **Plugins…** installs a plugin from the URL of its `plugin.json`. A prompt shows:

- the plugin's name, version and author;
- the site it comes from;
- the permissions it asks for, in plain words.

After the user allows it, the plugin's module is imported and its `activate(api)` runs. Installed plugins load again at every start-up; one that fails is skipped and the dialog shows why. Switching a plugin off or removing it takes effect after a reload.

Plugins get the **plugin API 1.0** (`js/core/api.js`): a frozen object with the supported hooks:

- commands, catalogue units and categories, inspector sections, report tabs;
- new kinds of objects, cabinet types and textures;
- design rules, placement hooks, appliance checks and price adjustments;
- Albanian strings.

Each hook needs its permission. The project is read through copies (`model:read`) and changed only through `api.model.op`, one undo step per change (`model:write`). A plugin runs in the page with the user's access: the permissions are what it gets and what the user agreed to, not a sandbox, and the prompt says so.

How to write one: [`docs/PLUGINS.md`](docs/PLUGINS.md). The sample plugin is [`plugins/hello-profin/`](plugins/hello-profin/). It adds a command, a report tab, an inspector section, a catalogue unit and a design rule, and keeps a setting.

## Large projects

- **Identical units drawn together.** Units placed from the same definition are drawn as one `InstancedMesh` per part of their template, and their edge lines as one merged line set (`js/view/batching.js`). In the walkthrough's 255-unit project, draw calls drop from 19,868 to 1,379 for the same picture. Each unit's own copy stays in the scene for picking, selection, the gizmo, opening doors, exploded views, exports and the path tracers. A selected, opening, exploded or edited unit draws itself until it is done. Renders switch the grouping off while they run.
- **Level of detail.** An imported model over 30 k triangles is drawn in the viewport with about a quarter of them, using the same vertex clustering as on import. Renders swap the full mesh in and back afterwards.
- **The cabinet engine in a worker.** A project of 100 units or more is built in a worker while it opens (`js/core/engine-worker.js`), and the results fill the engine's cache. A sample of each kind and cabinet type is rebuilt on the main thread and compared first. Any difference switches the worker off for the session, and everything is built as before.
- **The budget.** Tools ▸ View ▸ **Performance…** measures the viewport: frame time over 60 frames (average and 95 %), draw calls and triangles, against the budget of a frame under 16 ms with 200 units on an integrated GPU. It also switches the grouping on or off. Measured on an RTX 4070 (Windows, ANGLE/D3D11) with 233 units in view: 10.7 ms at the 95th percentile with the grouping, 21.9 ms without. An integrated GPU has not been measured yet. Groups are culled as a whole, so they trade some off-screen triangles for far fewer draw calls. The walkthrough checks the draw calls everywhere, but the 16 ms only with a real GPU (`GPU=1`), because the headless browser draws in software.

## Live light

The **sun button** in the view controls (or Shift L, or Tools ▸ View ▸ Live light) turns the viewport into a live path-traced preview. PROFIN Render runs at a quarter of the viewport resolution with 3 bounces and about one sample per frame. It shows a denoised image every 8th sample, and the camera stays free.

- When a sample takes more than 40 ms, the resolution drops to a sixth; it goes back under 12 ms.
- The status pill shows the sample count and the resolution.
- A change to the project rebuilds the render scene.
- The sun button, the pill or Esc turns it off, and the render settings it replaced come back.

It needs WebGPU; without it, the button says so. Measured headless on an RTX 4070 (`GPU=1 node run.mjs live`): 359 fps while orbiting (no vsync), and the image settles at 32 samples 0.16 s after the camera stops. A laptop GPU has not been measured yet.

Running the walkthrough with `GPU=1` on a machine with a GPU also checks the render regression and the 16 ms frame budget:

- Render: the Good-quality render matches its stored baseline in `baselines/win32-gpu`.
- Budget: 255 units take 12.4 ms per frame (95 %) with the instanced drawing.

## Cloud render farm

Tools ▸ Presentation ▸ **Render in the cloud…** sends the project to the cloud queue. You choose:

- the views: the current view and any saved scenes;
- the quality (Draft, Good, High or Final) and the size (640×360 up to 4K);
- optionally the render elements (albedo, normal and depth).

The dialog shows the price before sending. The server works out the price itself: per view, € 0.15 × megapixels × the quality factor (Draft ½, Good 1, High 2½, Final 6), at least € 0.10, and +25 % for the render elements. Billing is not connected yet: the price is kept with the job.

The job list shows each job's progress and lets you cancel it or download the images. The project timeline records when a job is sent and when it finishes.

GPU machines run `cloud/render-worker.mjs`:

```bash
API=… WORKER_TOKEN=… STUDIO_URL=… npm run worker
```

It claims jobs and opens the studio in a headless Chromium with WebGPU. It renders each view with PROFIN Render, the same engine as on your screen, and uploads the PNGs, reporting progress as it goes. It also notices a cancel. A job without a heartbeat for 10 minutes goes back to the queue.

The walkthrough (`GPU=1 node run.mjs render-farm`) checks the whole loop on an RTX 4070: two views at 640×360 in about 6 s. Without a GPU it only checks the dialog and the queue, because software rendering takes minutes per view. Code: `js/modules/render-farm.js`, and `/api/renders` plus `/api/worker/*` in `cloud/server.mjs`.

## Supplier catalogues

Tools ▸ Materials ▸ **Supplier catalogues…** imports three kinds of supplier list:

- **Price lists.**
- **Decor lists**, for example Egger or Kronospan.
- **Hardware catalogues**, for example Blum or Hettich.

Files can be CSV, TSV, Excel (XLSX, read with SheetJS loaded on demand) or a PROFIN catalogue file (JSON with `supplier`, `kind`, `version`, `url` and `items`).

**Column mapping.** You match columns to fields once. The importer guesses the mapping from the header in English, German or Albanian (Artikelnummer, Bezeichnung, Preis, Dekor, Stärke …), and remembers it for later files with the same columns. Prices are read the way suppliers write them: `1.234,56`, `1,234.56`, `12,50`, `€ 7.90`.

**Apply** puts a catalogue to use:

- **Hardware and price lists** set the company price book's price for each PROFIN code. A supplier article reaches PROFIN through its own code or a "PROFIN code" column. The live price follows at once.
- **Decor lists** add each decor as a project material, with its colour, thickness, wood grain and use, priced per m². The price book now has a price per decor that overrides its group.
- **3D models.** A hardware row with a glTF URL attaches the model to its code. Hinges and drawer runners with that code are drawn with the supplier's model, including in the exploded view.

**Check for updates** fetches a catalogue that has a URL, shows the price changes (was, now, %) with the new and removed items, and applies the new version when you take it. Code: `js/core/supplier-import.js` (pure, no browser needed) and `js/modules/suppliers.js`.

## Site survey

Tools ▸ Room ▸ **Site survey…** opens a full-screen sketch for a tablet on site:

1. **Tap the corners** of the room. Taps snap to 50 mm and to square angles. Tap the first corner again to close the room.
2. **Type each wall's measured length** from the laser meter. The corners after that wall move along with it. The closing wall is the check: its measured length is compared with the drawing, either "closes ✓" or the number of mm it is off.
3. **Mark what is on each wall**: windows, doors, sockets, water and waste pipes, radiators. Each mark has its position from the wall's start, its width and height, and its height above the floor (the sill for windows).
4. **Take a photo** of each wall with the camera.

**Build room** turns the survey into the project's room:

- Walls are made clockwise, with the thickness outside. A sketch drawn the other way round is turned, and its marks stay on their walls.
- Windows and doors become openings.
- Sockets, pipes and radiators become `room.services`, drawn on their walls.

The survey stays with the project for the installer, and reopening it shows the photos and marks. The photos go into the project's asset store, so they are saved with the project but kept out of the undo history. Code: `js/modules/survey.js`.

## Marketplace

Tools ▸ Project ▸ **Marketplace…** has three tabs.

**Browse.** Search units, styles and whole kitchens that other companies published. Each shows its picture, publisher, licence, price, rating and number of installs.

- Free items install at once.
- Paid ones are bought first, through Stripe Checkout on the cloud server; with `PAYMENTS_DEV=1` they are marked owned and no money moves.
- What an install does depends on the kind: a unit goes to My library (Add tab), a style joins the style list, and a kitchen opens as the project.

**My items.** Everything this company installed, with:

- a flag when a newer version is out, and a one-click update;
- "Apply to this project" for styles;
- reviews (1–5 stars, by companies that installed the item, not by its publisher).

**Publish.** Publish any of these with a title, tags, description, a licence (free, attribution, commercial, paid) and a price:

- the selected unit, with its custom materials;
- this project's style: fronts, carcass, worktop, handle, handleless finish, walls and floor;
- the whole kitchen.

The picture is the current 3D view. You can publish new versions with notes or withdraw an item; companies that have it keep it. Code: `js/modules/marketplace.js`, `/api/market*` in `cloud/server.mjs`.

## Assistant

Tools ▸ Kitchen ▸ **Assistant…** takes a request in your own words, for example "Move the tall unit 600 mm to the right and make the fronts oak".

1. The request and a compact description of the project (units with their ids, sizes and positions; the styles, materials, handles and catalogue codes it may use) go to the cloud server.
2. The server asks Claude (`claude-opus-5-5` by default, `ASSISTANT_MODEL` to change it) for a plan. The plan comes back as structured output in a fixed schema: a summary and a list of typed actions — move, rotate, delete, set width, set style, set material, set handle, add a unit, open or close.
3. The plan is shown with every action ticked. An action naming a unit or code the project doesn't have is refused, with the reason.
4. **Do it** runs the ticked actions as one undo step, so a single undo takes all of it back.

**Suggest layouts** tries three wizard layouts that fit the room: straight, L, U, galley or with an island. Each is scored, with a picture: appliance checks cost points (item 7), so does a work triangle (sink–hob–fridge) outside 4–7.9 m, and so does a missing triangle member. Trying them leaves the project and its undo history as they were, and **Use this layout** builds the chosen one.

**Finishes in plain words** ("oak fronts, white worktop, grey floor") go through the plan. They also work offline: when no assistant is set up, a built-in parser matches the words against the material names of each part.

**Setting it up.** Run `npm install @anthropic-ai/sdk` in `cloud/` and give the server credentials (`ANTHROPIC_API_KEY`, or an `ant auth login` profile). The key never reaches the browser. Without them, the endpoint answers that the assistant is not set up, and the studio falls back to the offline parser. Refusals are retried on another model on the server (fallbacks), and every action is checked again in the studio before it runs.

The walkthrough checks the whole flow with a stand-in for the model that answers in the same schema; no request to Claude has been made from this repository's tests. Code: `js/modules/assistant.js` (the action API, the context, the parser, the layout scores), and `/api/assistant` in `cloud/server.mjs`.

## Accessibility and languages

**Screen readers and keyboard.**

- **Names and roles.** The toolbars, library and inspector have names; the library tabs are tabs with the selected one marked; the 3D view is a labelled image; the status bar and toasts are announced. Every visible button has a name: icon-only buttons take their title, and the view-cube faces say which side they show.
- **Dialogs.** Each dialog is a labelled modal. Focus moves into it, Tab and Shift+Tab stay inside, and Esc closes it and returns focus to the button that opened it.
- **Clickable cards.** Cards and rows in dialogs that aren't buttons (marketplace cards, job lists …) get the button role, a place in the tab order, and Enter / Space.
- **Shortcuts.** Space and Enter on a focused control press that control instead of triggering the Select-tool shortcut.

**Languages.** The language button opens a list of six languages:

- English and Shqip (Albanian) cover the whole studio.
- Deutsch, Italiano, Türkçe and Español cover the menus, tools, library, materials, outliner and the inspector's main settings: about 28 % of the 739 core interface strings. The rest stays in English.
- Prices and numbers follow the language's own format, for example `4.070 €` in German.

Tools ▸ **Export strings for translators** downloads every interface string (7,650, most of them catalogue names) with the translations so far as CSV, and shows the coverage per language. New translations go in `js/ui/locales/<lang>.js`.

**Right-to-left.** View ▸ **Right-to-left layout** (also in the language list) mirrors the interface: panels, toolbars and text alignment (`css/rtl.css`). The 3D view and the drawings keep their geometry. A future RTL language switches it on by itself. Code: `js/modules/a11y.js`, `js/ui/i18n.js`, `js/ui/locales/`.

## Privacy, usage data and crash recovery

Tools ▸ **Privacy & diagnostics…**

**Anonymous usage data (opt-in).** Off until you tick it.

- **What is sent:** the names of the commands and tools used, how long the first kitchen took, and error messages, with an anonymous id for this browser. Never the project, names, prices, pictures or files.
- **How:** events go in batches to the connected cloud service (`/api/telemetry`). The dialog shows what is waiting to be sent.
- **Who can read it:** the service keeps only counts per command, tool and milestone. The summary (`/api/telemetry/summary`) is readable with `TELEMETRY_ADMIN_TOKEN` only.

**Crash recovery (always on, stays in this browser).** An uncaught error or unhandled promise keeps the error and a snapshot of the project as it was. The snapshot goes in IndexedDB, so it never crowds out the autosave. On the next start the studio offers **Recover last session**, which puts the kept project back as one undo step, or you can keep what autosave has. Code: `js/modules/telemetry.js`.

## Security and your data

**What the cloud does with your data** (the server side is in `cloud/server.mjs`):

- **Encryption at rest.** With `DATA_KEY` set, every saved project version and every stored file (pictures, scans, renders) is encrypted with AES-256-GCM. Each one is bound to its own id, so encrypted data cannot be moved to another project. Data cannot be read with a different key; the server refuses it rather than returning garbage.
- **Signed download links.** Render images download through links that are signed and expire after an hour. No session token goes into a URL.
- **Roles are enforced on the server.** A viewer can read but cannot save, send, order, publish, comment or ask the assistant.

**Tools ▸ Your data (export / delete)…**

- **Download my data** gives one JSON file: your account, your companies and roles, what you wrote (versions, comments, timeline entries, reviews, certificates) and the projects of the companies you own, readable.
- **Delete my account** asks you to type your e-mail.
  - It removes the account and its sign-ins, and your name is taken off what you wrote.
  - A company with only you in it is deleted with its projects and files.
  - If you own a company with other members, make one of them owner first.

**Tools ▸ Audit log…** (owners) lists the offers sent, the client's choices and approval, deposits, production orders and marketplace purchases.

- Each entry carries the hash of the one before it, so the log can only grow. The dialog checks the chain and says where it was broken if an entry was changed or removed.
- A signature is kept as its SHA-256 fingerprint, not the picture.
- Code: `js/modules/compliance.js`.

## Help, videos and certification

**Help inside the studio.**

- **The command palette (Ctrl K)** also answers questions. It finds the "How do I …" recipes (`js/data/recipes.js`: short steps and the command that does it) and the sections of this manual.
- **Tools ▸ Help ▸ Help… (or F1)** opens the help reader: search, every recipe, the videos and the manual.
- The manual is not deployed as a file, so `node tools/build-help.mjs` turns README.md into `js/data/help-index.js`. Run it after editing the README.

**Tool videos.** Tooltips of tools with a video say "F1: video"; F1 while pointing at the tool plays it.

- The clips are short (6–11 s), captioned recordings of the real app: move, rotate, push/pull, walls, measure, paint.
- `cd tools/walkthrough && node make-videos.mjs` records them again (`GPU=1` for a smooth picture). The page records itself with MediaRecorder (WebM in `media/videos/`), so no ffmpeg is needed. Browser-recorded WebM has no length in its header, so players don't show the total time.

**Dealer certification.** Tools ▸ Help ▸ **Dealer certification…** asks 15 questions picked from a bank of 24, one at a time; the keyboard works throughout.

- The questions and answers live on the cloud server (`cloud/quiz.json`), and the browser never gets the answers.
- The server grades exactly the set it handed out (a signed ticket, valid for two hours), then shows what was right and why.
- At 80 % it issues a certificate with a code. The certificate prints from the studio (A4 landscape), and anyone can check the code at `certificate.html`. Code: `js/modules/help.js`, `js/modules/academy.js`.

## Versions, history, tour, offline

- **Version history** (File menu): a version is saved in the browser (IndexedDB) a few minutes after the first change since the last one, and whenever you save one yourself; the newest 40 are kept. Restore any of them; the current state is kept as "Before restore". `js/ui/history.js`.
- **Undo history** (Edit menu): the list of steps; click one to undo back to it.
- **Scenes** keep a thumbnail of the view when they are saved.
- **Show me around** (View menu) replays the five-step tour that runs after the first kitchen. `js/ui/tour.js`.
- **Installable and offline**: `sw.js` caches the app, three.js and the fonts after the first visit (same-origin files are network first, so a deploy shows at once); `manifest.webmanifest` lets browsers install it as an app.

## Start-up and interaction speed

- **Modules load in parallel.** `index.html` carries a `modulepreload` for every script (regenerate with `python3 tools/preload-list.py` after adding a file), so the browser fetches the whole graph at once; `js/modules/index.js` still evaluates the feature modules one by one, in order.
- **The Classic series is lazy.** Its 2,820 entries live in `js/data/classic-series.json` (850 KB) and are fetched after start-up; the categories join the library when they arrive.
- **Textures are drawn off the main thread.** `js/core/textures-gen.js` holds the pixel generators; `js/core/textures.js` creates each material texture at once as a 64 px preview and gets the full 1024 px tile and its normal map from `js/core/textures-worker.js`, swapping them in when ready. Palette swatches are drawn from a small tile in idle time. The render studio waits for pending textures before compiling the scene.
- **The viewport draws only when something changes** (camera, animation, model edit, pointer input) plus a 2 fps heartbeat, so an idle tab costs almost nothing. Code that changes the scene directly can set `viewer.needsRender = true` or call `viewer.wake()`.
- `serve.mjs` sends gzip and ETags; Vercel does the same in production.

## Render performance

PROFIN Render (WebGPU, the default), measured on an Intel UHD 630: it starts in about 3–5 s, and a 1280×720 interior looks clean after about 18–20 s at "Good". A dedicated GPU is many times faster. LightMix and look changes apply instantly, without re-rendering. GPU work is split into pieces of 120 ms or less, so Windows never resets the GPU. If the GPU is lost, the studio switches to the Classic engine.

The Classic engine (for browsers without WebGPU) compiles its shaders on the first render, which can take a minute or more on integrated graphics.

## PROFIN VRAY (third engine, for comparison)

**Render ▸ Engine ▸ PROFIN VRAY** is the Classic library (three-gpu-pathtracer 0.0.23) with the fixes that matched it to V-Ray 7 in side-by-side tests on material test cards:

1. Shadow rays start on the viewer's side of the surface. Before, they could start below rough surfaces and lose the light, so matte and fabric surfaces came out 16–25% dark under low light.
2. Sky importance sampling uses exact 32-bit CDF tables, and its probability is read from the same table.
3. Reflections use the exact Fresnel equations instead of Schlick's approximation, which was about 10% low.
4. The clear coat uses the same exact Fresnel.
5. Bump shadowing (Chiang, Li & Burley 2019): normal-mapped fabric no longer brightens under grazing light.
6. Window portals. With the camera inside a room whose ceiling is shown, 75% of the sky samples aim at a random point on a window pane (up to 8 panes) instead of a random sky direction. Direct samples and rays that reach the sky by bouncing share one mixture probability, so the result stays unbiased. While portals are on, the portal panes act as clear openings (no glass reflection, about 8% more light through the window), because light passing through refracting glass would otherwise be counted twice. Portals switch off automatically for cut-away or open views.

While PROFIN VRAY is active, the studio also:
- makes every surface double-sided, as V-Ray does;
- lights the scene in **PROFIN Render's physical units** (`js/render/vray-sky.js`):
  - The sky is PROFIN Render's model, rendered as a 2048×1024 HDR map with the sun as a real 0.267° disc. This replaces the Classic sky gradient and its point-like directional sun, so shadows have soft edges.
  - Studio uses large soft boxes, and HDRIs are scaled to their preset's lux.
  - Each lamp gets its rated lumens with inverse-square falloff. The Classic engine's spots have no falloff and are about 18× brighter than daylight, which is what washed interiors out to white.
- **meters exposure automatically**, like PROFIN Render: it takes the trimmed mean of log luminance between the 10th and 90th percentile and exposes it to a key of 0.18;
- traces every output pixel, with 4/6/10/12 bounces for Draft/Good/High/Final;
- denoises with **Intel Open Image Denoise** (AI, `js/render/vray-denoise.js`) when the browser has WebGPU:
  - At 32, 128 and 512 samples, and again at the quality target, the raw HDR image goes to OIDN's HDR network. It gets two guides from quick raster passes of the same camera: albedo (base colour and texture) and normals. Each result stays on screen until the next one is ready.
  - The render counts as done, and **Save image** saves, only after the final denoise is drawn.
  - The input is first scaled by the metered exposure, as desktop OIDN does automatically, and scaled back afterwards.
  - Without WebGPU, or if the network fails to load, it uses the Classic engine's firefly filter and bilateral denoiser instead. With **Denoise** off, you see the raw accumulation.
- tone maps with AgX.

All of this is restored when you leave render mode, so PROFIN Render and Classic are unaffected.

**Known weakness: interior noise.** PROFIN VRAY converges much more slowly than PROFIN Render in rooms. Portals help only a little. On the wizard kitchen, with the camera inside at eye height, they reduced per-pixel noise by about 6–7% at equal samples (Golden hour: 42% vs 45% median at 600 samples; Overcast: 60% vs 64% at 300), with no measurable bias. Most of the noise is light bouncing around the room, for example sunlight reflected off a bright floor patch, which portals don't target. The usual view from outside, where PROFIN cuts away the walls and ceiling, is open to the sky and doesn't use portals. It is still grainy at 600 samples, for the same reason.

**The AI denoiser closes most of that gap.** Test: wizard kitchen, Golden hour, Good (200 samples), 563×455 view, GTX 1650. Noise is measured as the mean pixel deviation from its 4 neighbours in smooth areas:

| Display | Noise (mean) | 90th percentile | Edge sharpness (vs raw) |
|---|---|---|---|
| Raw accumulation | 4.1% | 10.7% | 100% |
| Bilateral denoiser (no WebGPU) | 2.0% | 5.3% | 95% |
| Open Image Denoise | 0.8–0.9% | 2.1–2.2% | 87% |

Each denoise took 0.5–2.3 s at this size, sharing the GPU with the path tracer, so the final image arrives about half a second after the last sample. Brightness is unchanged (mean sRGB 130.5 vs 129.5). Marble veins, oven glass, handles and stool edges stay sharp. Some of the raw image's edge "sharpness" is just noise, which is why the denoised score is lower. What still separates PROFIN VRAY from PROFIN Render is adaptive sampling: PROFIN Render spends more samples where the image is still noisy.

- **Files:** `vendor/profin-vray/pathtracer.module.js` is generated by `vendor/profin-vray/build.mjs` from the original bundle. Edit the patches there, then rebuild:
  ```bash
  node profin-studio/vendor/profin-vray/build.mjs
  ```
  Each patch must match exactly once, or the build stops. The library's MIT licence is in the same folder.
- **AI denoiser files:** `vendor/oidn/` holds the oidn-web 0.5.0 module (MIT) and the OIDN HDR+albedo+normal weights (1.8 MB, Apache 2.0). Its README lists the sources and how to update them. The weights load on the first PROFIN VRAY render, which takes about 3 s.
- **Comparing engines by hand:** use the same scene, lighting, quality and output size. Render, use **Save image**, switch the engine, and render again. The first PROFIN VRAY render compiles its shaders, which takes about 3–4 minutes on a GTX 1650; later renders start straight away.
- **Name:** "V-Ray" is a trademark of Chaos. Rename the engine (`VRAY_ENGINE_LABEL` in `js/view/render.js`) before it ships to customers.
