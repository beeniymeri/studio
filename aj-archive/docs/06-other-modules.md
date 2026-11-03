# 06 — AJ STUDIO PRO: suite launcher and the non-cabinet modules

Reverse-engineered reference for re-implementation (web app + Windows app). Covers the root suite
launcher, AJ Click Change 2 and the nine embedded modules other than Cabinet Studio.

**Source root:** `C:\Users\Acer\Desktop\claude\aj-archive\source\`. File references are `path:line`
relative to that root, or to the module folder when the section header names one.

**Conventions used throughout**

- SketchUp stores lengths in **inches**. In the code `x.mm` converts mm to inches, and `*25.4` / `.to_mm`
  converts back. Every UI value and every `*_mm` attribute is in **mm**. Areas are shown in m²
  (`mm²/1e6`, or `in²·0.00064516`).
- "AABB" = world axis-aligned bounding box. "Local bounds" = `definition.bounds` (component) or
  `local_bounds` (group), transformed by the instance transform when needed.
- Ruby `%` takes the sign of the divisor. A JS port must use `((a % b) + b) % b`.
- `Random.new(seed)` is Ruby's MT19937. A JS port will not reproduce the same sequence, so seeded
  layouts (random stagger, random 3D-panel depth) will differ from old drawings unless MT19937 is ported.
- Albanian strings are quoted with an English gloss in parentheses.
- The UI language is Albanian. Every HTML dialog carries the same stacked theme CSS ("v110 … v123
  anthracite", gold `#d9a83d` on dark) and an identical `aj-design-system-js-v110` footer script that only
  shows an author-credit marquee and a "busy" indicator. Neither has any functional logic.

---

## 1. Suite launcher — AJ STUDIO PRO (`main.rb`, `assets\`)

### 1.1 Identity and constants (`main.rb:6-17`, `:49`)

| Constant | Value |
|---|---|
| `NAME` | `'AJ STUDIO PRO'` |
| `VERSION` | `'1.8.65'` |
| `BUILD` | `'AJ_LAUNCHER_MATCH_TOOLBAR_RESTORE_WARDROBE_V150'` |
| `MODULES_ROOT` / `ASSETS_ROOT` / `ICONS_ROOT` / `THEMED_ICONS_ROOT` | `modules`, `assets`, `assets/icons`, `assets/themed_icons` |
| `CONTACT` | author credit + location + contact string, shown in the activity loader |
| `PREF_SECTION` | `'AJ_STUDIO_PRO_V110'` |

### 1.2 Toolbar suppression (`main.rb:20-47`)

- `NullToolbar` is a stub that accepts `add_item`, `add_separator`, `show`, `restore` and any other call
  (`method_missing → nil`). `visible?` returns false.
- `suppress_original_toolbars?` is hard-coded `true`. `module_toolbar(name)` therefore always returns a
  `NullToolbar`. Every module calls `::AJStudioPro.module_toolbar(...)` instead of `UI::Toolbar.new`, so
  none of the module toolbars ever appear. Their menus, commands and observers stay active.
- The only real toolbar is the unified one (1.5).

### 1.3 Module registry (`MODULE_SPECS`, `main.rb:51-62`)

Each entry is `[key, title, require_path, loaded_probe]`. `load_original_modules` (`:138-154`) runs the probe.
If the probe already passes it records `already_loaded`. Otherwise it `require`s the path and probes again,
recording `embedded_original`, or on exception `error` with the message (one module failing does not stop
the rest). The status is kept in `@module_status`.

| key | title | probe (`respond_to?`) |
|---|---|---|
| cabinet | ARMENDI CABINET STUDIO PRO | `ArmendiCabinetStudioPro.open_home` |
| floor | AJ FLOOR STUDIO PRO | `AJ::FloorStudioPro::Controller.open_dialog` |
| decor | AJ Wall Decor Studio PRO | `AJ::WallDecorStudio.show` |
| worktop | Armendi Worktop PRO | `ArmendiJetishi::WorktopPro.show_dialog` |
| component | Armendi Component Controller PRO | `ArmendiJetishi::ComponentController.refresh_for_selection` |
| sink | AJ Lavaman PRO | `ArmendiJetishi::AJLavamanPro.show_dialog` |
| architect | ARMENDI ARCHITECT PRO | `Armendi::ArchitectPro.show_dialog` |
| wall_layout | Armendi Wall Layout PRO | `Armendi::WallLayoutPro.show_dialog` |
| radius_panel | AJ RADIUS PANEL PRO | `AJ::RadiusPanelPro.show_dialog` |
| offer | ARMENDI PROJECT & OFFER PRO | `ArmendiJetishi::ProjectOfferPro.open_dialog` |

### 1.4 Action catalogue (`ACTIONS`, `main.rb:66-136`; dispatch `:176-231`)

Each action is `{key, group, title, desc, icon}`. `icon` is relative to `assets/`.

- **Cabinet Studio (27 + radius):** cab_home, cab_standard, cab_gola, cab_builder, cab_quick, cab_door,
  cab_under_stairs, cab_structure, cab_cnc_front, cab_open_close, cab_smart, cab_components,
  cab_material_editor, cab_mechanisms, cab_material_finder, cab_hardware, cab_room, cab_openings,
  cab_cutlist, cab_saw, cab_cnc_machining ("Në proces", i.e. in progress, not active yet), cab_edge,
  cab_nesting, cab_supply (dispatches to the same `cutlist` tab), cab_offers, cab_reports, cab_license,
  cab_update, cab_about, plus `cab_radius_panel` → `AJ::RadiusPanelPro.show_dialog`. Covered in other docs.
- **Cabinet Studio — Extra:** cab_wardrobe, cab_corner, cab_part, cab_room_edit, cab_room_settings.
- **Floor Studio:** `floor_open` → `Controller.open_dialog`; `floor_4` → `open_dialog` then
  `start_four_point_boundary`.
- **Wall Decor:** `decor_open` → `AJ::WallDecorStudio.show`.
- **Worktop:** `worktop_open` → `WorktopPro.show_dialog`.
- **Component Controller:** `component_open` → `open_component_controller` (`:233-241`). With nothing
  controllable selected it shows "Selekto një Group ose Component dhe pastaj hape Component Controller PRO."
  (select a Group or Component, then open the controller).
- **Lavaman:** `sink_open`.
- **Architect:** `architect_open`; `architect_wall` → `launcher_architect_wall` (`:244-255`), an inputbox
  for height and thickness defaulting to prefs `wall_height` 2800 and `wall_thickness` 180, then
  `start_wall_tool`.
- **Wall Layout:** `wall_panel`, `wall_set` (`set_wall_from_selection`), `wall_live` (`toggle_live_dimensions`).
- **Project & Offer:** `offer_open`; `offer_quick` → `quick_save_current_project`, then the messagebox
  "Projekti u ruajt / përditësua.\n{code} — {name}" (project saved/updated).
- Unknown key: `ArgumentError "Komandë e panjohur"` (unknown command).

**`run_action(key, hide_launcher:)` (`:156-174`):** sets progress "Duke nisur {title}…" (starting) to 12%,
optionally closes the launcher, then after a 0.035 s timer: 56% "duke punuar" (working), dispatches, 100% "gati"
(ready), and resets after 1.15 s. On an error: red progress, plus the messagebox "{title} nuk u hap." (did not open).

### 1.5 Unified toolbar and menu (`main.rb:265-364`)

- The toolbar `'AJ STUDIO PRO — ALL TOOLS'` starts with the "AJ Studio Launcher" command, then a separator,
  then all actions ordered by group rank: Cabinet Studio, Floor Studio, Wall Decor, Worktop, Component
  Controller, Lavaman, Architect, Wall Layout, Project & Offer, Cabinet Studio — Extra. Ties keep their
  original index. A separator goes between groups.
  - Tooltip `"{title} — {desc}"`; status bar = `desc`.
- **Icons (`themed_icon`, `:265-276`):** style = `read_default('AJStudioPro','icon_style','blue')`.
  Any value outside `gold mono blue glass classic` becomes `gold`. Candidates in order:
  `assets/icon_styles/{style}/{key}_{size}.png`, the same with the `cab_` prefix removed, then
  `assets/themed_icons/{key}_{size}.png`. Sizes are 24 and 32. The launcher icon is
  `icon_styles/{style}/launcher_{24|32}.png`, falling back to `assets/icons/launcher_*.png`.
- `refresh_unified_toolbar` hides and rebuilds the toolbar, because SketchUp commands keep their icon paths
  once created.
- **One-off migration (`install`, `:668-671`):** if `AJStudioPro/blue_toolbar_migration_1854` is false, it
  sets `icon_style = 'blue'` and then sets the flag.
- **Menu (`:356-364`):** Extensions › AJ STUDIO PRO › "AJ Studio Launcher — të gjitha komandat" (all
  commands) | "RADIUS CABINET PRO" | "Statusi i moduleve" (module status: one OK/GABIM line per module,
  GABIM = error) | "Rreth AJ Studio Pro" (about).

### 1.6 Launcher dialog (`show_launcher`, `:366-406`; `assets\launcher.html`)

- `HtmlDialog`: title `'AJ STUDIO PRO v1.1.2 — FULL LAUNCHER'`, key `AJ_STUDIO_PRO_FULL_LAUNCHER_V111`,
  1240×820 (min 900×620), resizable, `STYLE_DIALOG`.
- Callbacks: `ready` → `push_launcher_data`; `runAction(key)` → `run_action(key, hide_launcher: true)`;
  `about`; `status`.
- Ruby → JS: `AJStudio.bootstrap(ACTIONS, module_status, license)` and
  `AJStudio.progress({text, percent, error})`.
- JS (`launcher.html:91-100`):
  - Filter buttons: "Të gjitha" (all), then one per group with a count.
  - Search `#search` matches a case-insensitive substring of `title desc group`. The counter reads
    "N funksione" (N functions).
  - Sections per group. Each tile uses `themed_icons/{key}_48.png`, with `onerror` falling back to `a.icon`.
  - The license strip `#licState/#licType/#licCustomer/#licDate` shows "Aktiv"/"Jo aktiv" (active/inactive).
- **`license_snapshot` (`:417-456`):** reads `::ArmendComponentFinder.@license_manager.check_license`
  (part of Cabinet Studio). Type labels: PERMANENT/LIFETIME/PERM → "E përhershme" (permanent);
  365/YEAR → "1 vit" (1 year); 30/MONTH → "30 ditë" (30 days); 7/WEEK → "7 ditë"; otherwise "Jo aktive".
  `activated_at` comes from `license_v1.json` in the manager's data dir, formatted `%d.%m.%Y`.

### 1.7 Activity loader, splash and observers (`:458-659`)

- **Activity loader** (`assets\activity_loader.html`): `STYLE_UTILITY` dialog, 1500×62 (min 620×58),
  key `AJ_STUDIO_PRO_RGB_TOOLBAR_LOADER_V103`. The pin mode pref `rgb_activity_loader_pin` is one of
  `top` (size 1500×62 at 72,66), `left` (860×62 at 56,86) or `free` (keeps the last position).
  Bootstrap call: `AJStudio.bootstrap(pin, CONTACT)`. `install` never shows it (per the about text, the
  startup loader is retired).
- **Splash** (`show_splash`): 760×350, auto-closes after 3.2 s. Not called by `install`.
- **`ActivityModelObserver`:** on transaction start shows 24% "Duke përpunuar veprimin…" (processing);
  on commit 100% "Veprimi u përfundua" (done); on abort, error "Veprimi u anulua" (cancelled).
- **`ActivityEntitiesObserver.onElementAdded`** (groups and instances only): 72% "Duke vendosur
  komponentin…" (placing component), then 100% after 0.22 s.
- **`install`** (`:661-691`): migration; preload the Cabinet `library_studio/license_manager` and
  `vendor_loader`; `load_original_modules`; `build_unified_toolbar`; `build_menu`; `install_activity_observer`.

---

## 2. AJ Click Change 2 – Shqip (`aj_click_change_2\main.rb`, `aj_click_change_2_shqip.rb`, `UDHEZIME_SHQIP.txt`)

**Purpose.** An Albanian clean-room re-implementation of the public behaviour of Click-Change 2
(TNT_ClickChange2). Each category command either places a kitchen accessory model or swaps the selected
object for the next variant in that family.

- **Registration (`aj_click_change_2_shqip.rb`):** `SketchupExtension 'AJ Click Change 2 – Shqip'`,
  v1.1.0, creator "Armend Jetishi Edition", loader `aj_click_change_2/main`. It is a separate
  extension and not part of `MODULE_SPECS`.
- **`CATALOG` (`main.rb:5-37`):** an ordered hash from category name to a list of `.skp` file names that
  should live in `aj_click_change_2\models\`. **That folder is not in the archive (only `icons\` is), so
  every command would fail with "Nuk u gjet modeli:" (model not found).**

| Category (gloss) | Files | Category (gloss) | Files |
|---|---|---|---|
| Pajisje kuzhine (kitchen products) | 1..24-PRODUITS CUISINE | Mikrovalë 35/40/45 (microwave) | MICRO H35 ×3, H40 ×6, H45 ×6 |
| Kuti / Korpus (box/carcass) | 1..6-BOX | Këmbë mobiljeje (furniture legs) | PIED MEUBLE BAS ×4 |
| Prerje djathtas 60/80 (right cut-off 60/80) | COUPE DROITE M60 ×18, M80 ×12 | Banak bari (bar counter) | PLATEAU BAR ×3 |
| Prerje majtas 60/80 (left cut-off) | COUPE GAUCHE M60 ×18, M80 ×12 | Fruta dekorative (decor fruit) | PNGFRUITS ×5 |
| Lavaman 60/80 (sink) | EVIER M60 ×18, M80 ×12 | Doreza (handles) | POIGNEE ×16 |
| Furrë (oven) | FOUR H60 ×6 | Priza (sockets) | PRISEELC ×7 |
| Aspirator (hood) | HOTTE ASPIRANTE ×7 | Rubinet (tap) | ROBINET ×7 |
| Cokëll (plinth) | SOCLE MEUBLE ×1 | Pllaka gatimi (hob) | TABLE DE CUISSON ×20 |
| Karrige bari (bar stool) | TABOURETBAR ×8 | Vazo (vase) | VASEFLEURS ×10 |
| + 8 single-file families | HOTTES ASPIRANTE, PIEDS MEUBLE 45D/45G/(plain) - EXPLOSER, PLAN BAR, PLAN DE TRAVAIL DYNAMIQUE, TABLE SUR PIED, TABLES DE CUISSON | | |

All file names end in ` CLC2.skp`.

**Algorithm (`choose(name)`, `main.rb:41-97`).**

1. `current` = the selection when exactly one entity is selected. It must be a ComponentInstance, Group or
   Face; otherwise "Zgjidh një komponent, grup ose faqe." (choose a component, group or face).
2. Variant cycling: module-level `@index[name]` (default 0) and `@last_pid[name]`. If
   `current.persistent_id == @last_pid[name]`, then `index = (index + 1) % files.length`; otherwise
   `index = 0`.
3. `definition = definitions.load(ROOT/models/file)`.
4. **With a selection:** one undo op `'Ndërro {name}'` (swap). `transform = current.transformation`
   (for a Face, `translation(bounds.center)`). Add the new instance in `current.parent.entities`, falling
   back to `active_entities`, erase the old one, select the new one and store its pid. **There is no
   rescaling.** The new model takes the old origin and axes.
5. **No selection:** `model.place_component(definition, false)` (interactive placement), then clear
   `@last_pid[name]`.

**UI.** Menu Extensions › "AJ Click Change 2 – Shqip" lists every category. The toolbar "AJ Click Change 2
– Shqip (ikonat origjinale)" (original icons) holds 18 categories with icons `change_01..19.png`
(`main.rb:104-123`). Status text: "Pa selektim: vendos modelin. Me selektim: nderroje direkt. Klikim
tjeter: varianti pasues." (no selection: place the model; with a selection: swap it directly; click again:
next variant). `UDHEZIME_SHQIP.txt` (instructions) says to disable the original Click-Change 2 and warns
that this version was never tested inside SketchUp.

---

## 3. AJ FLOOR STUDIO PRO v1.0.4 (`modules\aj_floor_studio_pro\`)

### 3.1 Entry, dialog, callbacks

- `main.rb:1-24` requires utils, library, face_data, clipper, pattern_engine, material_manager,
  floor_builder, skirting_builder, reporter and controller, then calls `Controller.register`
  (`core/controller.rb:249-279`).
- **Commands** (Extensions menu + suppressed toolbar):
  - "AJ FLOOR STUDIO PRO" (icons `floor_24/32.png`; status "Gjenerim profesional i dyshemeve parametrike",
    professional parametric floor generation).
  - "AJ FLOOR — 4 PIKA" (4 points; `floor4_*.png`) opens the dialog and starts the four-point tool.
- **HtmlDialog** (`controller.rb:303-327`): `'AJ FLOOR STUDIO PRO'`, key `AJ_FLOOR_STUDIO_PRO_DIALOG`,
  1240×780 (min 980×640), file `ui/index.html`. Callbacks are bound before `set_file`. `on_closed` clears
  the preview and the tool. A closed dialog is never reused; a new one is created. Showing the dialog
  activates the face-pick tool.
- Ruby → JS goes through `execute_script("fn(JSON)")`. Status messages use `AJ.status({message,type})`
  with type `info|ok|warn|error` (`:858-870`).

| JS → Ruby (`controller.rb:329-351`) | Action |
|---|---|
| `ready` | `Library.reload!` → `send_library`, `send_skirting_library`, `send_selection_state` |
| `select_face` / `align_edge` / `set_start_point` | FloorTool in `:face`, `:edge` or `:start_point` mode |
| `use_selection` | capture all selected Faces; if there are none, load a selected AJ floor group for editing |
| `four_point` | FourPointTool |
| `preview(params)` | `FloorBuilder.preview_polygons` + `view.invalidate` |
| `apply(params)` | build the floor (3.6) |
| `edit_selected`, `copy_style`, `paste_style` | load / copy / apply `params_json` |
| `optimize(params)` | `evaluate_layout` → `AJ.receiveOptimize` |
| `report` | `Reporter.save_for(group)` |
| `flip_side` | `face_data[0] = with_flip` |
| `cancel_preview`, `import_material`, `save_preset(params+texture)` | – |
| `start_skirting(params)`, `finish_skirting`, `undo_skirting_point`, `cancel_skirting` | SkirtingTool |

Ruby → JS (`ui/index.html:677`): `AJ.receiveLibrary(rows)`, `receiveSkirtingLibrary`,
`receiveSelection({selected,count,area_m2,editing,source_kind})`, `setRotation(deg)`,
`setStartPoint({x_mm,y_mm})`, `receiveStats`, `loadParams`, `receiveOptimize`, `receiveFourPointState`,
`refreshPreview`, `receiveSkirtingState`, `receiveSkirtingStats`, `receiveImportedMaterial`,
`selectPresetById`.

### 3.2 UI parameters (`ui/index.html:530-611`; server normalisation `geometry/floor_builder.rb:12-45`)

| id | default | units / options | notes |
|---|---|---|---|
| room_name | Room | text | group name and report |
| width_mm ("Width") / height_mm ("Length") | 600 / 600 | mm, min 1 | unit size along local x / y |
| thickness_mm | 10 | mm | extrusion; ≤0 takes the preset value |
| gap_mm (Grout) | 2 | mm, step 0.5, clamped ≥0 | joint |
| pattern | preset `default_pattern` | options from the preset's `allowed_patterns` | 3.4 |
| rotation_deg | 0 | °; quick buttons 0/90/45/−45; stored `% 360` | |
| grout_color | grey | white, light_grey, grey, dark_grey, black, beige, brown | |
| geometry_mode | 3d | `3d` "3D REAL GEOMETRY" / `2d` "2D FAST PREVIEW" (flat faces) | |
| start_x_mm, start_y_mm | 0 | mm, face-local | grid origin |
| minimum_edge_mm | 150 | mm | stored only |
| expansion_gap_mm | 0 | mm | stored only, **not applied** |
| z_offset_mm ("Offset nga Face", offset from the face) | 0 | mm, step 0.05 | along the face normal |
| seed | 12345 | int | random stagger |
| quality | balanced | fast / balanced / high | unused |
| mode (Workflow) | design | design / installation | reported only |
| underlay | none | none, foam, cork, acoustic, waterproof_membrane, tile_adhesive, screed | reported only, no geometry |
| price / price_unit | 0 / m2 | € ; m2, piece, box | cost |
| pieces_per_box / area_per_box | 1 / 0 | int / m² | boxes |
| waste_manual_pct | 0 | % | lower bound for waste |
| installation_per_m2 | 0 | €/m² | labour |

- Any input outside `sk_*`, search, room name and the cost fields triggers a preview, debounced 320 ms
  (`:663`, `:676`). Selecting a preset sets width, height, thickness, pattern, price, unit,
  pieces_per_box and area_per_box. `level_lock` is forced true on the server.
- localStorage keeps `ajfloor_favs` and `ajfloor_recent` (24 entries).
- Library categories: TË GJITHA (all), PLLAKA (tile), LAMINAT, PARKET, herringbone, chevron, marble, stone,
  mosaic, VINYL/SPC, carpet, outdoor, decking, special, plus Favorites, Recent and Custom.
- Layout: three columns `190px | 1fr | 330px`. The right pane has tabs LAYOUT, ADVANCED, COST and LLAJSNE
  (skirting). The footer shows NET AREA, WASTE, BOXES and TOTAL €.

### 3.3 Tools and room polygon (`core/controller.rb:10-247`, `geometry/face_data.rb`)

- **FloorTool** (`controller.rb:399-470`). Left click dispatches on the pick mode.
  - `pick_face`: the deepest Face in the pick path, transform `edit_transform.inverse * ph.transformation_at(0)`.
  - `pick_edge`: angle `atan2(dy,dx)·180/π` in face-local axes, rounded to 3 dp, sent as `setRotation`.
  - `pick_start_point`: local `x·25.4, y·25.4`.
  - Preview drawn as `GL_LINE_LOOP` RGB(224,172,52).
- **FourPointTool** (`:152-247`). The first click takes the plane of the face under the cursor (or the click
  point with normal Z). Every point is projected onto that plane; points closer than 0.5 mm to the
  previous one are rejected. It finishes automatically at 4 points; Backspace/Delete pops a point.
  `FaceData.from_polygon(points, source_kind:'four_point')`.
- **`FaceData.capture(face, flip:, transform:)`** (`face_data.rb:28-89`):
  1. Normal by Newell's method (fallback `face.normal`), reversed when `flip`.
  2. `xaxis` = the longest outer-loop edge projected onto the plane (fallback X, or Y when the normal is
     parallel to X). `yaxis = n × x`. Origin = the first outer vertex.
  3. `loops`: each loop becomes `{outer, points[[x,y]]}` in local 2D inches (holes kept).
  4. `triangles` from `face.mesh(0)` (hole-aware), fan-split.
  5. `area_mm2 = Σ|tri| · 25.4²`.
- **`from_polygon`** (`:94-149`): dedupe at 1e-6; Newell normal, flipped to face up if `|n.z| ≥ 0.35 && n.z < 0`;
  force CCW; **ear-clipping** triangulation (convex cross > 1e-9, no vertex inside, 1000-iteration guard).
  A crossing shape raises "Forma me 4 pika është e kryqëzuar" (the 4-point shape is crossed).
- `with_flip` (`:177-191`) negates y in loops and triangles and reverses the normal and y-axis, so the
  floor stays in place in the world.

### 3.4 Pattern engine (`patterns/pattern_engine.rb`)

Inputs are in inches: `width, height, gap, start_x, start_y, rotation_rad, pattern, seed`. The output is a list
of placements `{polygon, width, height, angle, key, kind 'rect'|'hex', unit_area}` (`:565-575`).
`rotated_rect(x,y,w,h,a)` puts the corner at (x,y): `p0, p0+ux·w, p0+ux·w+uy·h, p0+uy·h` with
`ux=(cos a, sin a)` and `uy=(−sin a, cos a)` (`:552-563`).

**Patterns (`:301-307`):** straight, stagger_50, stagger_33, stagger_25, running_bond, random_stagger,
diagonal_45/30/60, checkerboard, quarter_turn, ashlar, herringbone, double_herringbone, chevron_30/45/60,
mosaic_grid, hexagon, modular, basket_weave, pinwheel, windmill, diamond, european_fan, bookmatch, random.
**Dispatch (`:309-326`):** hexagon → hex; (double_)herringbone → herringbone; chevron_* → chevron;
modular → modular; basket_weave, pinwheel, windmill and european_fan all → the grid with `quarter_turn`
(`:546-550`); everything else → grid.

**Grid family (`:328-394`)**
- `angle = rotation + {diagonal_45 or diamond: π/4, diagonal_30: π/6, diagonal_60: π/3}`.
- The room bbox is rotated by −angle. `sx = w+gap`, `sy = h+gap`, `margin = 2·max(w,h) + gap`.
- First cell: `x0 = min_x − ((min_x − start_x) % sx)`, and the same for y.
- Row offset (subtracted from x): stagger_50/running_bond/ashlar `row odd ? sx/2 : 0`; stagger_33
  `(row%3)·sx/3`; stagger_25 `(row%4)·sx/4`; random_stagger/random `rng.rand·sx`.
- checkerboard (only when w≠h) and quarter_turn: when `(row+col)` is odd, add π/2 and swap w/h.
  bookmatch: odd columns add π. Keys are `r{row}c{col}`.

**Herringbone (`:396-437`)**
- `l = max(w,h)`, `w = min`, `pitch = (l+w+gap)·√0.5` on both axes.
- Each cell `(i·pitch, j·pitch)` places plank A at angle `base+π/4`, and plank B at A + `(cos a1, sin a1)·(l+gap)`
  with angle `base+3π/4`.
- double_herringbone adds C = A shifted `(w+gap)` along `a1+π/2`.

**Chevron (`:439-477`)**
- The angle comes from the name (30/45/60, default 45).
- `dx = max(l·cos a, w)`, `dy = max(w/max(cos a, 0.2), w)`.
- Piece 1 at angle `base+a`; piece 2 starts at its far end with angle `π+base−a`.
- x step `2dx+w`, y step `2dy`. **The gap is ignored**, and the pieces are rectangles, not mitred parallelograms.

**Hexagon (`:479-509`)**
- `r = max(width−gap, 0.1·width)/2`; vertices at `angle + i·60°` (flat top).
- `step_x = 1.5(r+gap/2)`, `step_y = √3(r+gap/2)`; odd columns shifted by `step_y/2`. The start point is ignored.

**Modular (`:511-544`)**
- A 4-unit module `(w,h)`, `(w/2,h)` at `x+w+gap`, `(w,h/2)` at `y+h+gap`, `(w/2,h/2)` diagonal.
- Module pitch `1.5w+2gap` × `1.5h+2gap`.

**Defects found by reading the formulas (fix in the port):**
1. Grid anchors are computed in rotated space but never rotated back (`:384`), so any rotation overlaps tiles.
2. Quarter-turn and bookmatch rotate about the corner instead of the cell centre.
3. Herringbone A/B overlap. The true lattice is `(l+g)√2 × (w+g)√2`.
4. Chevron overlaps.
5. The lattices of herringbone, chevron, hex and modular never rotate; only each piece's angle does.

### 3.5 Clipping (`geometry/clipper.rb`)

- **Sutherland–Hodgman** `clip_convex(subject, clip)` (`:239-263`). The clip polygon is forced CCW.
  Inside test: `(b−a)×(p−a) ≥ −1e-9`. The intersection returns `e` when `|den| < 1e-9`.
- `intersections_for(unit, triangles)` (`:297-311`) clips the convex unit against **each room triangle**,
  after a bbox pre-filter (eps 1e-7), and drops fragments under 1e-8 in². A cut tile is therefore several
  polygons. This handles concave rooms and holes.
- **Full piece** test (`floor_builder.rb:95`): `area/unit_area ≥ 0.9995`.

### 3.6 Builder (`geometry/floor_builder.rb`)

- Constants: `MAX_REAL_UNITS = 5000`, `MAX_PREVIEW_UNITS = 1200`, `DICT = 'AJ_FLOOR_STUDIO_PRO'` (`:8-10`).
- **`build` (`:60-116`):**
  1. Generate placements over `face_data.bounds` with limit 5001. Above 5000 units it switches to
     **proxy mode** (`:118-145`): flat face triangles with the floor material, manual waste, `proxy:true`
     plus a warning.
  2. `z = z_offset`; thickness = `thickness_mm` in 3D, 0 in 2D.
  3. Grout base (when gap > 0): flat triangles at `z+0.01 mm` (3D) or `z−0.001 mm` (2D) with the grout material.
  4. **Full rect:** a cached component definition `AJF_UNIT_{slug(sig)}` with
     `sig = [VERSION,'LEVEL_LOCK',preset_id,(w·1e4).round,(h·1e4).round,(t·1e4).round,mode]`, built as an
     explicit prism (0,0,0)–(w,h,t). Instance transform
     `face.axes * axes(p0@z, unit(p1−p0), unit(p3−p0), Z)` (`:302-342`); attribute `unit_key`.
  5. **Cut pieces:** a nested group `"Cut {key}"`. Each fragment is extruded with an explicit prism
     (bottom face reversed, top face, one quad per side). Attributes `cut_piece=true`, `base_level_in`,
     `top_level_in`. The cut size is the bbox of the fragments in the unit frame (`:344-362`); the cut list
     is a hash `"W×H" → count`. In 3D, full hexes are also counted as cut.
- **Materials (`materials/material_manager.rb`):**
  - Floor material `AJF_{preset_id}`, texture `size = [width_mm, height_mm]`, so one image spans one tile.
  - Without a texture, a deterministic colour: `v = fold((a·33+b)&0xffff)`, `r=120+v%95`, `g=110+(v/7)%95`,
    `b=100+(v/13)%95`, each capped at 235.
  - Grout `AJF_Grout_{key}` RGB: white 242,242,238; light_grey 205,205,202; grey 150,150,148;
    dark_grey 82,84,86; black 35,35,35; beige 196,181,153; brown 112,87,67.
  - No explicit UVs are written, so cut pieces have world-aligned textures.
- **Stats (`:364-426`):**
  ```
  net_m2      = area_mm2/1e6
  nominal_m2  = Σ unit_area of touched units (no gap)
  auto_waste  = max((nominal-net)/net·100, 0);   waste = max(auto_waste, waste_manual_pct)
  required    = net·(1+waste/100)
  boxes       = area_per_box>0 ? ceil(required/area_per_box) : 0
  purchased   = boxes>0 ? boxes·area_per_box : required     (3 dp)
  material    = m2: purchased·price | piece: ceil(purchased/(w·h/1e6))·price | box: boxes·price
  labor       = net·installation_per_m2 ;  total = material + labor
  ```
  Proxy mode costs `required` instead of `purchased`. Returned keys: room_name, floor_model, pattern,
  dimension_mm, grout_mm, angle_deg, base/top_level_mm, level_lock, net/covered_area_m2,
  full/cut/touched_pieces, auto_waste_pct, waste_pct, required_m2, boxes, purchased_m2,
  material/labor/total_cost, cut_list, proxy, underlay, mode.
- **Preview** (`:147-162`): at most 1200 placements and 1200 polygons, drawn at `z = max(z_offset, 0.5 mm)`.
- **Optimizer** (`evaluate_layout`, `:164-206`):
  - Five start candidates, with `W=w+gap`, `H=h+gap`: (sx,sy), +(W/2,H/2), +(W/4,H/4), +(W/2,0), +(0,H/2).
  - Each is evaluated with a limit of 3500 for waste % and minimum cut edge. Sorted by
    `[waste asc, min_edge desc]`, top 3 returned as options A..E.
- **Apply / Edit** (`controller.rb:496-547`):
  - Undo op `'AJ Floor — Apply'`, one group per face; with several faces the room name gets " 01", " 02"…
  - Edit (`'AJ Floor — Edit'`) clears the group and rebuilds from the stored `source_json`, so the original
    face is not needed.
  - Group name `"AJ Floor — {room} — {preset name}"`.

### 3.7 Skirting (`geometry/skirting_builder.rb`)

- `MIN_SEGMENT = 1 mm`. Each profile is a list of `[t,z]` fractions of (depth from wall, height); every
  non-rect profile starts `[0,0],[1,0]` (`:11-60`).

| id | H×D mm | profile tail | id | H×D | profile tail |
|---|---|---|---|---|---|
| flat_80 | 80×16 | rect | stepped | 100×20 | [1,.58],[.72,.58],[.72,.78],[.90,.78],[.90,1],[0,1] |
| flat_120 | 120×18 | rect | classic | 140×24 | [1,.48],[.82,.48],[.82,.63],[.96,.63],[.96,.76],[.78,.76],[.78,.88],[.90,.88],[.90,1],[0,1] |
| bevel | 100×18 | [1,.70],[.70,1],[0,1] | shadow | 100×18 | [1,.68],[.68,.68],[.68,.82],[.94,.82],[.94,1],[0,1] |
| round_top | 90×18 | [1,.70],[.98,.80],[.92,.89],[.83,.96],[.70,1],[0,1] | aluminium | 60×12 | [1,.88],[.82,1],[0,1] |
| bullnose | 100×20 | [1,.58],[.98,.70],[.92,.82],[.82,.92],[.70,.98],[.58,1],[0,1] | tile | 80×10 | rect |
| ogee | 120×22 | [1,.52],[.94,.60],[.82,.68],[.76,.76],[.82,.84],[.96,.91],[.88,.97],[.72,1],[0,1] | stone | 100×20 | [1,.84],[.92,.94],[.80,1],[0,1] |

- **Finishes:** material `"AJ Skirting — {label}"`. RGB: white 238,238,234; black 35,35,37; oak 179,132,81;
  walnut 92,58,38; grey 132,135,139; aluminium 172,177,181; brass 177,141,72; stone 194,188,176.
- **UI** (`index.html:592-603`):
  - `model_id` (flat_80), `sk_height_mm` 80 (min 10), `sk_depth_mm` 16 ("Trashësia", thickness).
  - `sk_offset_mm` 0 ("Offset nga muri", offset from the wall), `sk_z_offset_mm` 0 ("Ngritje nga dyshemeja",
    rise above the floor).
  - `sk_side` left ("ANA A", side A) / right ("ANA B").
  - `sk_finish`, `sk_close_loop` ("MBYLL RRETHIN", close the loop).
  - Height and depth fall back to the model's values unless > 0.1.
- **SkirtingTool:** each click adds a point (≥1 mm from the last), projected onto the floor plane. Up vector:
  the face normal if `|n·Z| ≥ 0.5`, else Z, flipped to point up. Double-click or Enter finishes;
  Backspace undoes a point; Esc cancels.
- **Build (`:102-185`):**
  - `side = up × first_dir` (left of travel), reversed for `right`.
  - Profile point: `base + side·(offset + depth·t) + up·(height·z)`.
  - FollowMe along the path gives automatic mitres. If FollowMe fails, the fallback is one prism per
    segment with no mitres (`:239-270`).
  - No door gaps.
  - Group name `"AJ Skirting — {name} — {m} m"`. Stats `{model,height_mm,depth_mm,length_mm,length_m,
    segments,closed,sweep_mode}`.

### 3.8 Library, reporter, attributes

- **`materials/library.json`:** `{version:1, library_version:"1.0.4", notes, presets[365]}`.
  - Preset keys: id, name, category, width_mm, height_mm, thickness_mm, default_pattern,
    allowed_patterns[], texture (in `assets/textures/`), price (0–70), price_unit ("m2"), pieces_per_box,
    area_per_box, manufacturer, product_code, pbr{normal,roughness,bump}, underfloor_heating_compatible.
  - Optional keys: module_width_mm, module_height_mm, piece_size_mm, display_pattern (unused),
    format_class, tags[], source_note.
  - Category counts: tile 30, laminate 140, parquet 40, herringbone 28, chevron 17, marble 8, stone 7,
    mosaic 15, vinyl 30, carpet 10, outdoor 10, decking 10, special 20.
- **Custom presets (`core/library.rb`):**
  - Stored in `~/.aj_floor_studio_pro/custom_presets.json` (`{presets:[]}`); textures in
    `~/.aj_floor_studio_pro/textures/`.
  - An imported texture (jpg/jpeg/png/webp) is copied as `custom_<epoch>_<rand><ext>`.
  - A saved preset gets id `custom_<epoch>_<rand>`, category `custom`, and
    `allowed_patterns=[pattern,'straight','stagger_50','diagonal_45']`.
- **Reporter (`reports/reporter.rb`):**
  - `UI.savepanel` "Ruaj AJ FLOOR REPORT" (save AJ floor report) → `AJ_Floor_Report_{slug}.html`
    (`lang="sq"`), opened with `openURL`.
  - Sections: Konfigurimi (configuration), Kalkulimi (calculation), Cut List, Kosto (cost: Material,
    Montim = installation, TOTAL, €, `%.2f`).
  - Layout SVG `viewBox 0 0 800 320`: scale `s = min(720/w, 280/h)`, y flipped, outer loops fill `#f4efe3`,
    holes `#fff`, direction arrow at `rotation_deg`.
  - Skirting is not reported.
- **Attribute dict `AJ_FLOOR_STUDIO_PRO`:**
  - Floor group: `AJ_FLOOR=true`, `floor_id` (UUID), `version`, `source_json`, `params_json`, `stats_json`.
  - Skirting group: `AJ_SKIRTING=true`, `skirting_id`, `version`, `skirting_params_json`,
    `skirting_points_json`, `skirting_up_json`, `skirting_length_mm`.
  - Unit instances carry `unit_key`; cut groups carry `cut_piece`, `base_level_in`, `top_level_in`.
- Utils: `EPS = 1e-7`, shoelace area, `slug` (lowercase, `[^a-z0-9]+→_`), and `operation` aborts the undo
  op on an exception (`core/utils.rb:93-103`).

---

## 4. AJ Wall Decor Studio PRO (`modules\aj_wall_decor_studio\`)

### 4.1 Entry and dialog

- Command 'AJ Wall Decor Studio PRO' (`main.rb:20-31`), status "Create and edit parametric wall decor.",
  icons `assets/icons/aj_wall_decor_24/32.png`. Constants `DICT = KEY_FLAG = 'AJ_WALL_DECOR'` (`core.rb:6-7`).
  `EXTENSION_VERSION` is never defined, so `version` is never written.
- HtmlDialog (`ui.rb:16-41`): `'AJ WALL DECOR STUDIO PRO'`, key `AJ_WALL_DECOR_STUDIO_PRO`, 1180×760,
  `set_file(assets/index.html)`, singleton. On close it clears the preview.
- There is **no mouse tool and no selection observer**: everything is selection-driven.

| JS → Ruby | Action (`ui.rb`) |
|---|---|
| `ready` | `push_library` + `sync_selection` (fired on window load) |
| `select_surface` | store the selected face's pid, otherwise the message "Select a Face in SketchUp, then click ZGJIDH SIPËRFAQEN again." (ZGJIDH SIPËRFAQEN = select surface) |
| `preview(cfg)` | clear the preview, `Geometry.build(face,cfg,preview:true)`, `setMetrics` |
| `apply(cfg)` | if `edit_pid` is set, erase that entity and rebuild; select the result |
| `cancel_preview`, `load_selected_decor`/`pick_decor` (identical) | – |
| `cutlist`, `report` | `Report.save_cutlist` / `save_html` |
| `copy_style` / `paste_style` | in-memory `@copied_style`; paste re-targets the selected face |

Ruby → JS (on `window.AJWallDecorUI`): `setLibrary(models)`;
`setSelection({face,decor,face_pid,width_mm,height_mm})` (sizes from the face UV bounds, 1 dp);
`setMetrics(m)`; `loadConfig(cfg,metrics)`.

### 4.2 Controls (`assets/index.html:479-494`; values in mm unless noted)

- Category list "KATEGORITË" (categories) + search "Kërko…" (search; matches name, category, material).
  Cards show the thumbnail, name and `W × D mm · Gap g mm`.
- `material` options: Classic Oak, Natural Oak, Light Oak, Rustic Oak, Smoked Oak, Walnut, Ash, White,
  Black, Anthracite, Beige, Grey, Travertine, White Marble, Black Marble.
- "ORIENTIMI" (orientation): angle buttons 0/90/45/−45/30/−30, and `angle` −360..360 (default 0, degrees).
  `pattern` (Straight, Alternating, Chevron, Herringbone, V, Inverted V, Zig-Zag, Cross, Diamond, Grid,
  Random, Radial, Fan, Wave, Basket, Staggered, Modular) is **stored and reported only; no geometry reads it**.
- "PARAMETRAT" (parameters): slat_width 30, slat_depth 18, gap 15, panel_width 600, panel_height 600,
  panel_depth 12, wall_offset 0, left/right/top/bottom_gap 0, edge_mode `full_slat | center_pattern |
  equal_margins | trim_last`.
- "PRODHIM / KOSTO" (production / cost): waste_pct 10, unit_price 0 (€/m²), seed 12345.
- `chooseModel` copies the library defaults into the inputs. `gap = default_gap_mm || 15`, so a library
  gap of 0 becomes 15. All config values are sent as **strings**.

### 4.3 Face frame (`core.rb:70-169`)

- **Wall** (`|n·Z| < 0.95`): `v = normalize(Z − n(Z·n))`, `u = normalize(v × n)`.
- **Floor/ceiling:** `u` = the longest outer edge, `v = n × u`. Origin = the first outer vertex.
- Mappings: `uv(p) = [(p−o)·u, (p−o)·v]`; `point(x,y,off) = o + u·x + v·y + n·off`.
- `face_bounds_uv` returns the min/max, the outer polygon and the hole polygons.
- `clip_polygon_rect` is Sutherland–Hodgman against an axis rectangle (ε 1e-9).

### 4.4 Geometry (`geometry.rb`)

- **Dispatch** (`:19-53`): undo op 'AJ Wall Decor (Preview)'. The group is named
  `"AJ WALL DECOR - {model_id}"` (or `…PREVIEW`) with attribute `preview`.
  - `slat`, `acoustic_slat`, `wpc` → slats; `fluted` → fluted.
  - `tile`, `geometric`, `3d`, `upholstered`, `rattan`, `stone`, `mixed` (and anything unknown) → tiles.
  - `perforated` → perforated.
- **Slats (`build_slats`, `:55-141`):**
  ```
  width=slat_width‖lib‖30, depth=slat_depth‖lib‖18, gap=gap‖lib‖15, rotate polygon+holes by −angle
  xmin=minX+left_gap, xmax=maxX−right_gap, ymin=minY+bottom_gap, ymax=maxY−top_gap
  usable=xmax−xmin ; pitch=width+gap ; count=max(floor((usable+gap)/pitch),1)
  pattern_width=count·width+(count−1)·gap
  start_x = edge_mode∈{equal_margins,center_pattern} ? xmin+(usable−pattern_width)/2 : xmin
  slat i: x1=start_x+i·pitch, x2=x1+width ; clipped=clip(poly,x1,ymin,x2,ymax)
  ```
  - A slat is **full** (a shared component `AJ_Slat_{w}_{L}_{d}`) when the clipped polygon is 4 points
    with full length and width **and the wall has no holes at all**. It is placed with
    `axes(o + px·x1 + py·ymin + n·offset, px, py, n)`, where `px = u cosA + v sinA` and `py = −u sinA + v cosA`.
  - Otherwise the slat is a face, rotated back by +angle, with the clipped holes punched (add the face,
    then erase it), then `pushpull(depth)`.
  - No slat is ever narrowed. `trim_last` behaves exactly like `full_slat`.
  - Metrics: `{type:'slat', quantity, lengths_mm[], linear_m, gross_m2 = net_m2 = outer area (holes not
    subtracted), waste_pct}`.
- **Fluted** (`:143-148`): the slat builder with fallbacks width 24, depth 12, gap 6, type `'fluted'`.
  The slats are plain rectangles; there is no flute profile.
- **Tiles** (`:150-192`):
  - Grid from (min_x,min_y), steps `w+gap` / `h+gap`, each tile trimmed to the bbox only.
  - A tile is kept when its centre is inside the outer polygon and outside every hole (ray casting).
  - **Angle and margins are ignored.**
  - Depth = `d`, or for `3d`/`geometric`/`upholstered` `d·(0.65 + rand·0.7)` with `Random.new(seed)`.
- **Perforated** (`:223-231`): tiles with 10000×10000 mm panels and gap 0 (effectively one slab). The
  reported `hole_diameter_mm` 12 and `pitch_x/y_mm` 32 are **not modelled**.
- **Materials** (`:233-255`): an existing material is reused by name. Otherwise RGB: Natural Oak
  190,150,105; Light Oak 220,190,145; Classic Oak 178,135,92; Rustic Oak 145,105,70; Smoked Oak 105,82,62;
  Walnut 95,65,45; Black 28,28,28; White 235,235,235; Anthracite 65,68,70; Beige 205,190,165; Grey
  145,145,145; Travertine 210,195,170; White Marble 225,225,220; Black Marble 35,35,38; anything else 180 grey.

### 4.5 Reports, library, attributes

- **CSV** (`report.rb:10-27`), `AJ_Wall_Decor_CutList.csv`, header
  `Part,Length_mm,Width_mm,Depth_mm,Quantity,Material`.
  - Slats: one row per length (rounded to 1 dp).
  - Other types: one row `[model_id, panel_height, panel_width, panel_depth, quantity, material]`.
- **HTML** (`:29-49`): `AJ_Wall_Decor_Report.html`. `calc_qty = net_m2·(1+waste/100)`;
  `total = calc_qty·unit_price`.
- **`assets/wall_decor_library.json`:** 160 entries, each with all 14 keys: id `AJWD_###`, name, category,
  thumbnail/preview `thumbnails/AJWD_###.svg`, geometry_type, default_width/height/depth/gap_mm, material,
  orientation_support (unused), manufacturer, notes.
  - Categories: WOOD SLATS / LISTELA (001-030, slat), FLUTED / RIBBED (031-050), ACOUSTIC SLAT PANELS
    (051-065), 3D WALL PANELS (066-085), ACOUSTIC GEOMETRIC (086-100), PERFORATED ACOUSTIC (101-110,
    600×2400×12), WPC (111-120), RATTAN / CANE (121-130), UPHOLSTERED (131-140), STONE / MARBLE (141-150,
    1200×2400), MIXED (151-160).
  - Dimensions cycle within each category, e.g. slat W 22/26/30/34/38/42, H 2800, D 12/14/16/18,
    gap 8/11/14/17/20.
- **Dict `AJ_WALL_DECOR`:** `AJ_WALL_DECOR` (flag), `preview`, `config_json`, `metrics_json`, `model_id`,
  `pattern`, `material_id`, `source_face_pid`.

---

## 5. AJ Radius Panel PRO v1.3.8 (`modules\aj_radius_panel_pro\main.rb`, 1421 lines)

### 5.1 Purpose, entry, dialog

- Applies a 90° radius to an **existing** cabinet ("korpus") without rebuilding it. Two modes:
  - **corner** ("Radius Cepi", corner radius): rounds one in-plane corner of a front/door.
  - **vertical** ("Korpus Radius 3D"): a plan-view corner radius that replaces only the front, top, bottom,
    side, shelves and front rail with curved parts.
- Constants (`:12-17`): `VERSION '1.3.8'`, `DICT 'AJ_RADIUS_PANEL_PRO'`, `PART_DICT 'AJ_CABINET_PART'`,
  **`SEGMENTS = 48`** per 90° arc, `FRONT_ROLE_RE = /(front|door|der[eë]|drawerfront|sirtar.*front)/i`
  (derë = door, sirtar = drawer).
- No menu or toolbar of its own. It is launched from suite action `cab_radius_panel` and from the menu
  "RADIUS CABINET PRO" (`source/main.rb:212`, `:360`).
- `show_dialog` (`:19-41`) needs exactly one Group or Component selected; otherwise "Selekto një korpus,
  panel, Group ose Component…" (select a cabinet, panel, Group or Component).
  - HtmlDialog key `AJ_RADIUS_PANEL_PRO_V138`, 640×790, inline HTML via `set_html` (`:223-267`), with
    `let root=<json>` holding `{name, root_w/h/d_mm, front_count, raw_geometry}`.
  - Callbacks `apply(json)`, `technical(json)`, `refresh()`, each wrapped in `safe_call`
    ("…— gabim:" = error).

| Payload key | Default | Options |
|---|---|---|
| mode | corner | corner / vertical |
| radius_mm | 100 | ≥1; presets R50/100/150/200/300 |
| corner | bottom_right | bottom_right / bottom_left / top_right / top_left |
| vertical_corner | front_right | front_right / front_left / back_right / back_left |
| radius_variant | curved_front | `curved_front` ("Radius komplet — front i lakuar", full radius with a curved front) / `fixed_side_square_front` ("Radius FIX", bent side with square doors) |
| radius_package | full | full (front+top+bottom+side) / front_tb / front_only / tb_only |
| front_gap_mm | 4 | read-only; **Ruby always uses 4.0** (`:310`) |
| radius_top / radius_bottom / radius_shelves / radius_traverses | true | – |
| report_door_detail | true | report only |
| report_detail | industrial | industrial / production / compact (printed only) |
| side_return_mm | 0 | ≥0; FIX variant ("Kthimi i anësores", side return) |
| fixed_package | side_tb | side_only / side_tb / side_tb_shelves |
| radius_profile | quarter | quarter / soft / production; stored, unused |
| paper | A3 | A3 / A4, landscape |

### 5.2 Part detection (`:88-503`)

- `panel_like?`: sorted dimensions with thinnest ≤ 60 mm, the other two ≥ 80, all ≥ 0.5.
- `role_for`: `AJ_CABINET_PART/role` or `AJ_RADIUS_PANEL_PRO/role`, read from the instance and then its definition.
- `resolve_front_target` (`:167-175`): front candidates found recursively by role or name; take min centre X
  for a left corner, max otherwise (`AUTO_FRONT`). Otherwise the root itself if it is panel-like (`SELECTED_PANEL`).
- `recursive_parts` gives root-local bounds from the 8 corners transformed through the chain
  (`bounds_in_root`). `flat_panel_score` (`:402-407`): `d0 ∈ [0.5, 60]`, `d1, d2 ≥ 70` → `1/max(d0,1)`.
- **`choose_parts_for_radius`** (`:413-475`). Front is −Y and right is +X.
  - Front: parts thin in Y, nearest the front plane, among the first 12 take max/min cx.
  - Top / bottom: thin in Z, names `/top|tavan/` (tavan = top) and `/bottom|fund/` (fund = bottom),
    nearest z1 / z0.
  - Side: thin in X, `/right|djatht|side.?r/` (djathtas = right), `/left|majt/` (majtas = left).
  - Shelves: `/shelf|raft|polic/` (raft = shelf), or interior horizontals with
    `rz0+10 < cz < rz1−10` and plan size above 30% of the root.
  - Rails ("traversë"): `/travers|rail|cross|shirit|lidh[eë]s/`, or strips with `min(dx,dy) ≤ 220`,
    `max ≥ 180`. Only rails on the front side are bent; rear rails stay straight.
- `replace_with_root_group` (`:493-503`) snapshots the name, material, layer and every attribute dictionary,
  erases the part, and recreates it **directly in the root's entities** (nesting is flattened).

### 5.3 Corner mode (`apply_corner_radius`, `:273-299`)

- Requires `r ≤ min(u,v)/2`; otherwise "Radiusi maksimal për këtë front është X mm" (the maximum radius
  for this front is X mm).
- Undo op 'AJ Radius Panel PRO — Corner Front'. It erases the target's raw faces and edges only, builds the
  `rounded_rect_points` profile on plane `w0`, and pushpulls `(w1−w0)·sign`.
- `rounded_rect_points` (`:1105-1116`): `arc(cu,cv,r,a0,a1)` = k=1..48 points `cu + r cos a, cv + r sin a`
  with `a = a0 + (a1−a0)k/48`.
  - bottom_right: `[(u0,v0),(u1−r,v0)] + arc(u1−r,v0+r,−90→0) + [(u1,v1),(u0,v1)]`.
  - bottom_left: `arc(u0+r,v0+r,180→270) + [(u1,v0),(u1,v1),(u0,v1)]`.
  - top_right: `[(u0,v0),(u1,v0),(u1,v1−r)] + arc(u1−r,v1−r,0→90) + [(u0,v1)]`.
  - top_left: `[(u0,v0),(u1,v0),(u1,v1),(u0+r,v1)] + arc(u0+r,v1−r,90→180)`.

### 5.4 Vertical mode (`apply_vertical_round` `:301-355`, `apply_radius_to_existing_cabinet` `:782-887`)

- **Checks:** `r ≤ min(a,b)` of the plan; `r ≥ 10 mm`, otherwise "Radiusi është shumë i vogël" (radius too small).
  Undo op 'AJ Radius Cabinet PRO — SAFE selective radius'.
- **Which parts are needed:** `fixed = variant=='fixed_side_square_front'`;
  `need_front = !fixed && pkg∈{full,front_tb,front_only}`; `need_tb = !fixed && pkg∈{full,front_tb,tb_only}`;
  `need_side = fixed || pkg=='full'`. Shelves and rails follow their checkboxes.
- **Reference planes** (`radius_reference`, `:512-538`):
  - `front_plane` = the real front part's outer Y (y0 for front corners, y1 for back).
  - `side_plane` = the side part's outer X.
  - Centre `cx = side_plane ∓ r`, `cy = front_plane ± r`.
- **Curved front** (`:674-733`):
  - One continuous panel: a straight run from the far door edge to the tangent at `cx`, then a 90° arc
    (outer radius r, inner `max(r−t, 1 mm)`, 48 segments).
  - Arc angles: front-right −90→0, front-left −90→−180, back-right 90→0, back-left 90→180.
  - Extruded z0→z1 and softened.
  - Formulas: `arc_length = πr/2`, `developed = |tangent_x − far_x| + πr/2`,
    `front_extension = developed − original_width`.
  - The left-corner polygon ordering may self-cross; verify before porting.
- **Top, bottom and shelves** (`shared_radius_polygon`, `:540-579`):
  - Clamp the planes to the part (`sx`, `fy`).
  - Front-right: `[(x0,fy),(cx,fy)] + arc(−90+90k/48) + [(sx,y1),(x0,y1)]`. The other corners are mirrored.
  - Extruded and softened.
- **Front rail** (`:586-637`): a concentric strip with `ro = max(r − o_outer, 1 mm)` and
  `ri = max(r − o_inner, 0.5 mm)`. If `ri ≤ 0.5 mm`: "Traversa është tepër e thellë" (rail too deep).
- **Trimmed side** (`:649-668`): front corners `y0' = clamp(front_plane + r + 4 mm, y0, y1−1 mm)`, and
  symmetrically for back corners. This gives the "exact 4 mm gap after the curve end".
- **FIX variant** (`:735-780`):
  - The side panel itself bends.
  - Front-right: outer path `[(x_side,far_y),(x_side,cy)] + arc 0→−90 + [(cx−ret, y_face)]`, inner path
    offset by t with radius `max(r−t, 1 mm)`.
  - Doors are unchanged (`doors_mode='SQUARE_UNCHANGED'`).
- `soften_curves`: edges whose adjacent face normals are < 18° apart are made soft and smooth.
- `infer_thickness_mm` (`:889-909`): the median of the smallest part dimension within [8,40] whose next
  dimension is ≥ 80; default 18.
- Result `modified_parts_json`: changed[], radius, `arc_length = πr/2`, `inner_arc = π·max(r−t,0)/2`,
  `chord = √2·r`, the options and reference planes.

### 5.5 Attributes and report

- **Root dict `AJ_RADIUS_PANEL_PRO`:** type (`CORNER_RADIUS_FRONT` | `SAFE_RADIUS_CABINET`), radius_mm,
  corner, target_mode, target_name, geometry_info, updated_at, plus every vertical-mode option,
  `gap_rule='EXACT_4MM_FROM_CURVE_END_TO_SIDE_START'`, modified_parts_json, version.
- **Generated parts:**
  - `part_type` ∈ CURVED_FRONT_CONTINUOUS, TAVAN_RADIUS, FUND_RADIUS, SHELF_RADIUS, TRAVERSE_RADIUS,
    SIDE_TANGENT_EXACT_GAP, SIDE_FIXED_RADIUS (plus `*_RADIUS_FIX`).
  - The front also carries `fabrication_blank_length_mm`, `_height_mm`, `_total` ("L x H mm"),
    `developed_front_length_mm`, etc.
  - `AJ_CABINET_PART/role` ∈ Front, Top, Bottom, Shelf, Traverse, SideRight, SideLeft.
- **Report** (`print_technical_report`, `:1308-1419`):
  - Written to `temp_dir/AJ_Cabinet_Reports/AJ_Radius_Shop_Drawing_{ts}.html`, `@page A3|A4 landscape`,
    margin 8 mm, `window.print()` on load.
  - Views: 01 Plan, 02 Front, 03 Side, 04 Detail A (radius), 05 Door development ("PANELI TOTAL PËR LAKIM:
    L × H mm", total panel for bending), 06 Detail B (4 mm gap), 07 Detail C.
  - Parts table, spec grid, "KONTROLLET PARA PRODHIMIT" (pre-production checks, 5 items).
- Not implemented: kerf/bending cuts, edge banding, concave radius, angles other than 90°, CSV.

---

## 6. AJ Lavaman PRO (`modules\aj_lavaman_pro\main.rb` 1350 lines, `ui\index.html`)

**Purpose.** Despite the brief, this is **not** a parametric sink/vanity builder. "Lavaman" means
washbasin/sink. It is a library browser for sink `.skp` files with a dimension editor, a placement tool that
orients the sink automatically toward the cabinet front, and an automatic cut of the opening through the
worktop. The code has no bowl, drain, tap-hole, vanity carcass, drawer or leg geometry.

### 6.1 Constants, settings, commands

- Constants (`:13-21`): `PLUGIN_ID 'armendi_jetishi_aj_lavaman_pro'`, `CUTOUT_NAME 'AJ_CUTOUT'`,
  `DEFAULT_MARGIN_MM 20`, `CUTTER_HALF_DEPTH_MM 5000`, `EPS 0.1 mm`.
- Prefs (`write_default`, section = PLUGIN_ID): `library_folder` '' ; `auto_cut` true ;
  `fallback_margin_mm` 20, clamped 0..300 (`:23-51`).
- Command "AJ Lavaman PRO" (`:1333-1348`), status "Biblioteka e lavamanave me Insert + Auto Cut" (sink library
  with Insert + Auto Cut), icon `icons/sink.svg`.
- HtmlDialog (`:53-75`): 520×760, min 420×540, `ui/index.html`, single instance.

| JS → Ruby | Payload | Action |
|---|---|---|
| ready / refresh | – | `send_state` → `AJLavaman.setState({folder,auto_cut,fallback_margin_mm,models[]})` |
| choose_folder | – | `UI.select_directory` "Zgjidh folderin me lavamana (.skp)" (choose the sinks folder) |
| save_settings | `{auto_cut, fallback_margin_mm}` | prefs |
| model_info | path | `receiveModelInfo({path,name,dimensions{x,y,z} mm})` (loads the definition into the model) |
| insert_model | `{path[, dimensions{x,y,z}]}` | start PlacementTool |

- Model entry: `{name, path, category (relative sub-folder), preview (data-URL ≤ 2.5 MB or null), has_cutout_hint}`.
- Library scan: `**/*.skp`, case-insensitive, sorted, at most 500.
- Preview lookup: `base.(png|jpg|jpeg|webp)` in the file's own dir, `previews/` and `preview/`. Fallback:
  `Sketchup.save_thumbnail` cached at `temp_dir/AJ_LAVAMAN_PRO_THUMBNAILS/{SHA1(path|mtime|size)}.png`
  (`:150-192`).
- **Dimension modal** "Dimensionet para vendosjes" (dimensions before placing; `html:495-515`):
  - Inputs dimX "Gjerësi" (width), dimY "Thellësi" (depth), dimZ "Lartësi" (height), 1..10000 mm.
  - `keepRatio` "Ruaj proporcionet" (keep proportions): `v_a = orig_a·val/orig_axis`, rounded to 0.1.
  - Ruby: `scale_a = req_a/orig_a`; invalid → 1; values clamped to 1..10000 (`:227-273`).
- Other UI: `autoCut` "Prerje automatike" (automatic cut, default on), `margin` "Margin rezervë"
  (fallback margin, 20), search "Kërko lavaman…" (search sinks).

### 6.2 Mount plane, cut-out outline, front direction

- **Mount plane** (`:334-431`):
  - Collect faces with `|n.z| ≥ 0.90` (recursive), cluster them by z within 2 mm.
  - A cluster is "broad" when it spans ≥ 52% of the definition's bbox in both x and y.
  - Choose the highest broad cluster. Fallback: the highest face with footprint ≥ 0.55·max footprint.
  - This fixes the old use of `bbox.max.z`, which put the tap on the worktop.
- **Cut-out outline** (`smart_cutout_points`, `:491-499`), in priority order:
  1. `AJ_CUTOUT`: a nested group/instance named exactly `AJ_CUTOUT`; its largest face's outer loop.
  2. `AUTO_INNER_LOOP`: the largest inner loop (≥ 40×40 mm²) of a horizontal face (`|n.z| ≥ 0.88`) within
     12 mm of the mount z.
  3. `AUTO_RIM_BOUNDS`: the footprint rectangle inset by `margin/scale_axis`, capped at 0.45·extent.
- **Anchor** (`:564-589`): the cut-out bbox centre at mount z, else the mount bbox centre, else the bbox
  centre with z clamped.
- **Local front direction** (`:523-562`):
  - Front-to-back axis = the shorter footprint extent.
  - "High" vertices (z > mount + 25 mm, i.e. the tap): if their centroid is > 20 mm off-centre, the front is
    the opposite side.
  - Fallback `(0,−1,0)`.

### 6.3 PlacementTool (`:951-1331`)

- Status "AUTO FRONT aktiv — KLIK = vendos/prerje, Q = rrotullo manualisht 90°, ESC = anulo" (click =
  place/cut, Q = rotate 90° manually, Esc = cancel). Q sets `rotation_steps = (steps+1)%4`.
- **Transform** (`:1122-1149`):
  - `z` = the picked face normal, flipped to point up.
  - `x` = X projected onto the plane (or Y), `y = z × x`.
  - `auto_angle = atan2(z·(ws×d), ws·d)`, where `ws` is the sink's front in world space and `d` the nearest
    cabinet front.
  - `T = translate(pt) · axes(x,y,z) · rotZ(auto_angle + steps·90°) · scale(sx,sy,sz) · translate(−anchor)`.
- **Nearest cabinet front** (`:1178-1274`):
  - A container with dict `AJ_CABINET_SYSTEM` becomes the cabinet context.
  - A front is `AJ_CABINET_PART.role=='front'`, or name/code matching `/\b(front|door|dera|dere|drawer front)\b/`.
  - Outward vector = front centre − cabinet centre, flattened.
  - Score = `horizontal + 0.20·|dz|`, limit 1800 mm; at most 3000 candidates, recursion depth 12.
- **Click** (`:1018-1072`): undo op "AJ Lavaman - Insert & Cut". Insert the instance (name = file base name),
  set its attributes, auto-cut, select it, exit the tool. If the cut fails: "Lavamani u vendos, por prerja
  nuk u krye." (sink placed, but the cut was not made).
- **Direct cut** (`cut_face_through`, `:755-911`):
  1. Map the cut-out points to the face's local space and project them onto the plane.
  2. `make_unique` a shared component.
  3. All points must lie on the face, else "Kontura e prerjes del jashtë pllakës…" (cut outline goes outside
     the worktop).
  4. Thickness = ray from the centre to the nearest parallel face (`|n·n2| ≥ 0.995`, skip ≤ 0.1 mm).
  5. `add_edges` + `find_faces`. Pick the smallest inner face containing the centre (area < base·0.999999).
  6. `pushpull(±thickness)` into the board.
  7. Erase the opposite cap if its area < 0.90·base, giving a through-hole.
- **Boolean fallback** (`:641-662`, `:913-934`): a prism cutter `AJ_LAVAMAN_TEMP_CUTTER` from `z−5000 mm`
  with height 10000 mm; `target.subtract(cutter)` when the target is manifold. Sets `cut_by='AJ Lavaman PRO'`.
- **Dict `armendi_jetishi_aj_lavaman_pro`** on the sink: `source_path`, `auto_cut`, `scale_x/y/z`,
  `width_mm`, `depth_mm`, `height_mm`, `cutout_mode` (`:1030-1044`). Reads `AJ_CABINET_SYSTEM` and
  `AJ_CABINET_PART{role,name,code}`. No reports.

---

## 7. ARMENDI ARCHITECT PRO (`modules\armendi_architect_pro\`, main.rb 1056 lines)

### 7.1 Scope, prefs, dialog

- Walls as solid groups drawn from a reference line, rectangular floor and ceiling slabs, and door/window
  openings (an `.skp` from a library folder plus a rectangular hole).
- **Not present:** rooms, dimensions, corner joins, tags, observers, editing of openings.
- Constants (`:10-16`): `PREF_SECTION = ATTR_DICT = 'ArmendiArchitectPro'`, `DEFAULT_LIBRARY_DIR =
  <plugin>/library/{doors,windows}`, `EPS 1e-6`, `WallTool::ENDPOINT_PIXELS = 18`.
- **Prefs:** wall_height 2800, wall_thickness 180, wall_side left, floor_thickness 120,
  ceiling_thickness 120, ceiling_level 2800, opening_width 900, opening_height 2100, sill_height 900,
  doors_dir, windows_dir.
- **Commands** (`:1019-1054`): menu "ARMENDI ARCHITECT PRO" opens the dialog. Toolbar "Krijo Mur" (create
  wall) opens an inputbox for height and thickness, then starts the wall tool with side left.
- **HtmlDialog** (`:82-135`): key `armendi.architect.pro.main`, 420×760 (min 360×580), `ui/index.html`.
  - Ruby → JS: `AJArchitect.loadData({doors_dir, windows_dir, doors[{name,path}], windows[], defaults{…}})`.
  - Library entries come from a recursive `**/*.skp` scan; the name is the relative path without extension.

| JS → Ruby | Payload |
|---|---|
| ready / refreshLibrary | – |
| chooseLibrary / openLibrary | `'door'` or `'window'` |
| drawWall | `{height, thickness, side}` |
| drawSlab | `{kind:'floor'\|'ceiling', thickness, level}` (floors send level 0) |
| placeOpening | `{kind, path, width, height, sill, flip, reverse, axis_mode, fit_depth}` |
| updateDefaults | (never called by the JS) |

- **UI:**
  - Wall card: `wallHeight` 2800, `wallThickness` 180, `wallSide` left ("Majtas nga vija", left of the line)
    or right ("Djathtas…").
  - Slab card: `floorThickness` 120, `ceilingThickness` 120, `ceilingLevel` 2800.
  - Door card: `doorModel`, `doorWidth` 900, `doorHeight` 2100.
  - Window card: `windowWidth` 1200, `windowHeight` 1200, `sillHeight` 900 ("Lartësia nga dyshemeja",
    height from the floor).
  - Each opening card: `*Axis` = auto ("zbulo boshtet", detect axes) or a permutation `xyz yxz xzy zxy yzx zyx`
    (local axes for width, depth, height), `*Flip` "Flip para/mbrapa" (front/back), `*Reverse` "Kthe 180°"
    (turn 180°), `*FitDepth` "Përshtat thellësinë me murin" (fit depth to the wall).
  - Quirk: both opening cards are filled from the same `opening_width`/`opening_height` prefs (`index.html:535`).

### 7.2 WallTool (`:734-890`)

- **State machine:** 0 = waiting for the start point; 1 = start point set.
- **Picking:** `@ip.pick` with no reference point (no axis inference). An endpoint snap within **18 px**
  overrides it (`nearest_wall_endpoint`, screen distance).
- **"ENDPOINT LOCK":** clicking on an AJ wall away from an endpoint beeps and is ignored ("mos kliko
  midpoint/facen e murit; kliko skajin e murit" = don't click the midpoint or face; click the wall end).
- Points are flattened to the start z. The VCB shows the length.
- **Second click** always opens the inputbox "Gjatesia e murit (mm)" (wall length) pre-filled with the
  measured length to 1 dp. Typing in the VCB (`onUserText`) skips the box.
- `exact_end = start + dir.normalize·len`. Walls do not chain; you continue by snapping to an endpoint.
- **Preview:** the footprint `p1, p2, p2+off, p1+off`, with `off = (Z×dir)·t` (reversed for right), plus
  the top loop and verticals.
- **Endpoint candidates:** `ref_p1`, `ref_p2`, `ref_p1+off`, `ref_p2+off`; legacy walls use `p±half`.

### 7.3 Wall geometry (`:209-457`)

- `create_wall`: `offset = Z × dir` (the left normal) × t, reversed for right. **The clicked line is a wall
  face**; the whole thickness goes to one side.
- The centre line `p ± offset/2` is stored as `p1/p2`. Group `'AJ Mur'` (wall), undo op 'Krijo mur'.
- **Dict `ArmendiArchitectPro` on the wall:** `type='wall'`, `p1`, `p2` (centre line, inches), `height_mm`,
  `thickness_mm`, `ref_p1`, `ref_p2` (inches), `side_mode` (left/right; legacy walls read as 'center'),
  `openings_json = [{kind, center_mm, width_mm, height_mm, sill_mm}]`.
- **Opening cut = grid-cell rebuild** (`rebuild_wall_geometry`, `:403-442`; no booleans):
  ```
  per opening: left=max(c−w/2,0) right=min(c+w/2,L) bottom=max(sill,0) top=min(sill+h,H)  (drop if <0.1mm)
  xcuts = uniq_sorted([0,L]+lefts+rights) ; zcuts = uniq_sorted([0,H]+bottoms+tops)   (merge within 0.01 mm)
  for each cell (x0,x1)×(z0,z1): skip if midpoint strictly inside any opening (±EPS)
     else sub-group 'AJ Wall Cell' = face at ref_start+dir·x+Z·z, oriented to depth_dir, pushpull(t)
  ```
  The result is a grid of box sub-groups. If there are zero cells, the operation is aborted.
- **Corners:** none. Walls butt or overlap depending on which endpoint you snap to.

### 7.4 Openings (`place_opening`, `:523-732`; OpeningTool `:954-1017`)

- Project the click onto the centre line, clamped to [0,L]. `insertion = (proj.x, proj.y, p1.z + sill)`.
- **Checks:**
  - `along − w/2 ≥ 1 mm` and `along + w/2 ≤ L − 1 mm`, else "Hapja del jashte skajit te murit" (opening
    goes past the wall end).
  - The height must fit the wall, else "Lartesia … del jashte murit" (height exceeds the wall).
  - Overlap with an existing opening (0.5 mm tolerance) → "Kjo hapje mbivendoset…" (this opening overlaps).
- The definition is loaded (`allow_newer`) **before** the wall is modified.
- Append to `openings_json`, rebuild, add the instance to `active_entities`. It is not nested in the wall.
  Name `'AJ Dere'` (door) / `'AJ Dritare'` (window). Attributes: type, source_path, width/height/sill_mm,
  flip, reverse, axis_mode, fit_depth.
- **Auto axes:** depth = the smallest model dimension. For both remaining permutations,
  `score = |ln((dw/dh)/(W/H))| − 0.05·[height_axis==z]`; the lowest score wins.
- **Transform:**
  - Scale width and height to W and H; depth to the wall thickness only when `fit_depth`.
  - Width → wall_dir, depth → depth_dir, height → Z. `reverse` negates width and depth; `flip` negates depth.
  - Anchor = bottom-centre of the model bbox. The model ends up centred in the wall thickness.
- The OpeningTool stays active ("Mund ta vendosesh nje tjeter; ESC per dalje" = you can place another;
  Esc to exit) and previews a W×H rectangle.

### 7.5 Slabs (`RectSlabTool` `:892-952`; `create_rect_slab` `:459-489`)

- Two clicks; the second uses the first as its inference reference. A world-axis rectangle (edges ≥ 1 mm),
  face normal +Z, `pushpull(−t)`.
- Floor occupies `[z0−t, z0]`; ceiling occupies `[level−t, level]`.
- Group `'AJ Dysheme'` (floor) / `'AJ Tavan'` (ceiling), attributes `type`, `thickness_mm`.

---

## 8. Armendi Wall Layout PRO v0.2.1 (`modules\armendi_wall_layout_pro\`, main.rb 1123 lines)

### 8.1 Purpose and storage

- A layout **analyser and aligner** for the components in front of one "active wall": it projects them onto
  the wall's (u,v) plane, computes used and free zones, clearances and collisions, moves the selection, and
  suggests standard fillers. It shows live viewport dimensions and an elevation SVG.
- No mouse tool, no VCB, no tags, no `write_default`.
- Constants (`:9-22`): `DICT 'armendi_wall_layout_pro'`; model keys `wall_pid`, `settings` (JSON),
  `live_dimensions`; `OVERLAY_ID 'armendi.wall_layout_pro.live_dimensions'`.
  `DEFAULT_SETTINGS = {scan_depth_mm 1200, snap_gap_mm 0, minimum_filler_mm 30, live_refresh_ms 350}`.
- Entity attributes: `is_wall=true` on the wall; `live_dimension_group=true` on the fallback dimension group.
- **Commands** (`:1060-1095`): "Wall Layout Panel", "Vendos si mur" (set as wall), "Dimensionet LIVE" (live
  dimensions), and the menu item "Rifresko preview" (refresh preview).

### 8.2 Wall frame (`wall_frame`, `:147-231`)

- Scalars are absolute projections `p·axis`, in inches.
- **Face:** rejected if `|n·Z| > 0.35`. `u = normalize(Z × n)`, `v = Z`. Size ≥ 50 mm both ways; thickness 0.
- **Instance:** uses definition bounds. If `|xaxis|·dx ≥ |yaxis|·dy` then `u = x̂, n = ŷ`, else `u = ŷ, n = x̂`;
  `v = ẑ` (requires `|v·Z| ≥ 0.5`). The 8 corners are projected onto u, v, n.
  Limitation: a diagonal Architect wall (identity transform) gets a wrong u.
- `likely_wall?`: faces always pass; instances need width ≥ 800, height ≥ 1200, thickness ≤ 600.
- `auto_detect_wall`: stored pid → a selected likely wall → the first entity named `wall`/`mur`.
- **Structural filter** (`:233`):
  - Furniture tokens force "component": `cabinet korpus carcass frigorifer fridge drawer sirtar dollap
    element kuzhin kitchen wardrobe base upper tall gola`.
  - Structural tokens: `aj mur`, ` mur`, `mur `, `wall`, `tavan`, `ceiling`, `plafon`, `dysheme`, `floor`, `slab`.
- **`components_on_wall`:** top-level visible groups and instances whose projected u and v overlap the wall
  (2 mm tolerance) and whose n-distance ≤ `scan_depth`. Their u/v are clipped to the wall, overhangs recorded,
  and the list sorted by umin.

### 8.3 Layout math (`:329-581`)

- `merge_intervals`, then a gap sweep from `umin`.
- **Band rule:** when a component is selected, only components whose v overlaps the selection's (1 mm) count
  for gaps, used and free. This keeps upper cabinets out of the base run.
- `used = Σ merged`, `free = width − used`. A gap warns when `0 < gap < minimum_filler`.
- **Collisions:** u and v overlap > 1 mm, with no n check.
- **Clearances:** left/right against v-overlapping peers, bottom/top against u-overlapping peers, else the wall edges.

| Move (callback) | delta along u (or v) |
|---|---|
| alignLeft | `f.umin + gap − p.umin` |
| alignRight | `f.umax − gap − p.umax` |
| alignCenter | `(f.umin+f.umax)/2 − (p.umin+p.umax)/2` |
| alignFloor / alignCeiling (v) | `f.vmin − p.vmin` / `f.vmax − p.vmax` |
| afterLast | `target = others? min(max(others.umax)+gap, f.umax) : f.umin+gap`; `target − p.umin` |

- Moves are applied as `transform!(translation(axis·delta))`, skipped when `|delta| < 1e-7`.
- **Distribute** (≥2 selected): sort by umin, `gap = (wall_width − Σwidths)/(n−1)`. A negative gap gives
  "…më të gjerë se muri" (wider than the wall). The first item ends flush left and the last flush right.
- **Filler suggestions:** standards `[150,200,250,300,350,400,450,500,600,700,800,900,1000,1200]`. For each gap,
  iterate descending: an exact single (±1 mm), or `a + nearest(b)` with `|a+b−gap| ≤ 10`; at most 3 combos.

### 8.4 Dialog, timer, live dimensions

- HtmlDialog key `armendi_wall_layout_pro_panel`, 900×780 (min 600×560), `ui/panel.html`. There is no
  `ready` callback; data arrives on the timer.
- **JS → Ruby:** setWall, refresh, alignLeft, alignRight, alignCenter, alignFloor, alignCeiling, afterLast,
  distribute, `selectEntity(pid)`, `saveSettings({scan_depth_mm, snap_gap_mm, minimum_filler_mm})`,
  toggleLiveDimensions, `fillSuggestions` (→ `AJWL.showFillSuggestions`).
- **Ruby → JS:** `AJWL.update(snapshot)` = `{ok, wall{…mm}, components[{pid,name,x_mm,y_mm,width_mm,height_mm,
  real_*,selected,outside_mm}], gaps[{index,x_mm,width_mm,warning}], totals{used,free,count}, selected{…clearances},
  collisions[], live_dimensions, settings}`.
- **Panel:**
  - Elevation `svg viewBox 0 0 500 300`, scale `sc = min(430/ww, 230/wh)`, y flipped.
  - Gap label "LIRË" (free).
  - Warnings "n mbivendosje" (n overlaps) / "dalin jashtë kufijve" (outside the bounds).
  - Buttons Majtas/Qendër/Djathtas (left/centre/right), Dysheme/Tavan (floor/ceiling), Pas fundit (after the
    last), Shpërndaj (distribute), Sugjero mbushjen (suggest filler).
  - Settings inputs scan (min 50), gap, filler. These are overwritten on every refresh (bug).
- **Timer:** `UI.start_timer(max(350/1000, 0.2), repeat)` while the dialog is visible or LIVE is on.
- **Overlay** (SU 2023+, `:1097-1115`):
  - Draw on the camera side: `n = nmax + 35 mm` or `nmin − 35 mm`.
  - Lines: wall width at `vmax−90` labelled "MURI" (wall), height at `umin+90` "LARTËSIA" (height), both
    RGB 33,91,220; free gaps (first 14, ≥ 3 mm) "LIRË" RGB 12,145,99; selection W/H RGB 229,126,34.
  - Ticks ±24 mm, text offset 30 mm, size 14 bold.
- **Fallback:** real `add_dimension_linear` in the locked group 'AJ LIVE WALL DIMENSIONS', rebuilt only when
  the signature (wall pid, size, selected pid, band components' bounds) changes.

---

## 9. Armendi Worktop PRO v1.0.0 (`modules\armendi_worktop_pro\main.rb`, 535 lines)

**Purpose.** Draws kitchen worktop slabs with the mouse: a straight run from 2 points, or any 4-corner slab.
**Not present:** generation from cabinets, overhang, joints (mitre/butt/mason), sink or hob cut-outs (use
Lavaman, §6), edge banding, upstands, corner handling, reports.

- Constants (`:10-31`):
  ```
  DICT='ArmendiWorktop'
  PRESETS: compact 'Kompakt' 600×12 RGB(58,58,58) | granite 'Granit' 600×30 (90,92,94)
           quartz 'Kuarc' 600×20 (218,216,207)     | board40 'Drrasë 4 cm' 600×40 (173,126,82)
           custom 'Custom' 600×38 (190,190,190)
  DEFAULTS: material quartz, depth 600, thickness 20, rounded_front false, round_radius 8, flip_depth false, mode 2point
  ```
  (Kompakt = compact laminate, Granit = granite, Kuarc = quartz, Drrasë = board.)
- **Sanitize** (`:73-89`): depth 50..2000, thickness 2..150, radius 0..75, mode `4point` or else `2point`,
  unknown material → custom. Every key is saved on Start with `write_default('armendi_worktop_pro', …)`.
- Command "Armendi Worktop PRO" (`:514-533`), plus the menu item "Rreth plugin-it" (about).
- HtmlDialog key `armendi.worktop.pro.dialog`, 470×690 (min 430×600), inline HTML.
  - Callbacks: `get_defaults` → `applyDefaults`; `preset_changed(key)` → `applyPreset({label,depth,thickness,
    color,key})`; `start_tool(json)` → WorktopTool.
  - UI sections: "Lloji i drrasës" (board type); "Thellësia/Trashësia" (depth/thickness); "Rrezja e
    rrumbullakimit ballor" (front rounding radius); toggles "Balli i rrumbullakët" (rounded front) and "Kthe
    thellësinë" (flip depth); "2 pika • Shpejt" (2 points, fast) / "4 pika • Formë" (4 points, shape);
    button "APLIKO & VENDOS NË SKETCHUP" (apply and place in SketchUp).
- **WorktopTool** (`:210-512`):
  - Plain InputPoint inference. Points after the first are flattened to the first z.
  - Esc clears the points, or exits the tool when there are none.
  - 4-point mode: Backspace/Delete removes the last point.
  - 2-point mode: the VCB "Gjatësia" (length) accepts `parse_length` along `last_direction`.
  - The tool stays active after each worktop.
- **2-point geometry** (`:351-434`): undo op "Krijo drrasë pune" (create worktop).
  ```
  dir = flat(p1−p0) (≥1mm) ; side = Z × dir (left of drawing direction), reversed if flip_depth
  drawn line = FRONT edge; bottom at click z; profile (y,z): rect [[0,0],[D,0],[D,T],[0,T]]
  rounded: r=min(radius, T−0.1mm, D−0.1mm); if r>0.1mm: [[0,0],[D,0],[D,T],[r,T]] + arc i=1..10:
           angle=90°+90°·i/10, y=r+r·cos, z=(T−r)+r·sin      (top-front edge only)
  solid = start loop p0+side·y+Z·z, end loop +dir·L, quads per profile edge (square ends, no mitre)
  ```
- **4-point** (`:391-414`): face at the first z, reversed if facing down, `pushpull(T)`. Depth, rounding
  and flip are ignored. Error "4 pikat nuk krijojnë një sipërfaqe të vlefshme…" (the 4 points do not form
  a valid face).
- **Material** `"AJ Worktop - {label}"`, colour overwritten with the preset each time, front and back.
- **Name:** `"Drrasa e punës - {label} - {L}x{D}x{T} mm"` (worktop - …).
- **Dict `ArmendiWorktop`:** version, type, label, length_mm, depth_mm (2-point), thickness_mm,
  rounded_front, round_radius_mm (raw value), placement_mode, perimeter_mm (4-point).

---

## 10. Armendi Component Controller PRO v1.3.0 (`modules\armendi_component_controller\`)

### 10.1 Behaviour, dialog, callbacks

- A selection-driven floating panel to move, rotate, align, snap, group and chain ("varg", a run of
  cabinets) Groups and Components. It has **no command of its own**: `install` (`:876-879`) attaches the
  observers, and the dialog opens by itself when 1..50 controllable items are selected (`MAX_SELECTION 50`)
  and closes at 0 or more than 50.
- **Observers** (`:16-101`):
  - `SelectionWatcher`: all four selection events, debounced with `UI.start_timer(0)` into
    `refresh_for_selection`.
  - `AppWatcher`: new/open model → reset the chain and re-attach the observer.
  - With a single selection, `maybe_auto_chain` runs first.
- **HtmlDialog** (`:113-135`): key `armendi_component_controller_pro`, 370×760 (min 330×560, max 560×980),
  `STYLE_UTILITY`. The JS positions it at `(availWidth−395, availTop+70)`.
- **No model attributes, no write_default.** All chain state lives in module memory.

| JS → Ruby | Payload | JS → Ruby | Payload |
|---|---|---|---|
| ready / undo | – | chain_start | `{direction, gap_mm}` |
| position | `{x,y}` | chain_auto | `{direction, enabled, gap_mm}` |
| move | `{direction, step_mm}` | chain_place | `{direction, gap_mm}` |
| rotate | `{axis X\|Y\|Z, degrees}` | chain_arrange | `{direction, gap_mm}` |
| join | – | chain_reset | – |
| snap / align | `{mode}` | | |

- Ruby → JS: `ACC.updateState({version, count, entities[{name,type,width_mm,depth_mm,height_mm (AABB),
  x/y/z_mm (origin)}], can_join, chain{started,auto,direction,gap_mm,count,start_name,last_name,status}})`.
- **UI** (`ui.html:494-638`):
  - Card "ZGJEDHJA AKTUALE" (current selection).
  - Card "VARG KORPUSESH / AUTO CHAIN" (cabinet run): `chainGapMm` 0 (step 0.1); "① CAKTO KORPUSIN 1 SI
    FILLIM" (set cabinet 1 as the start); AUTO ←/→; six "BASHKO…" (join) buttons left/right/Para (front)/
    Mbrapa (back)/Lart (up)/Poshtë (down); "Rendit krejt ←/→" (arrange all); "RESET VARGUN".
  - Single selection: "LËVIZ" (move) with six buttons and `stepMm` 10 (min 0.1); "ROTULLO" (rotate)
    X±/Y±/Z± with `angleDeg` 90.
  - Two selected: a 3×3 align grid, "NGJIT SMART + PARALEL" (smart snap + parallel), six "Ngjit" (snap)
    buttons, "KRIJO ASSEMBLY / GROUP".

### 10.2 Math

- **Move** (`:219-242`, one item only): world vectors left (−s,0,0), right (+s,0,0), forward (0,−s,0),
  back (0,+s,0), up (0,0,+s), down (0,0,−s), with `s = step_mm` (default 10).
- **Rotate** (`:244-267`): `rotation(entity.origin, world axis, deg)`. The pivot is the **instance origin**,
  not the bbox centre.
- **Align** (`:330-363`, 2 items, items[0] fixed): **world AABB** deltas: left `fb.min.x−mb.min.x`, right
  `max.x`, center_x by centres, and the same pattern for front/back/center_y (Y) and bottom/top/center_z (Z).
- **Parallelize** (`:629-661`):
  ```
  s = |mt.xaxis|,|mt.yaxis|,|mt.zaxis| (error if ≤1e-9) ; f = unit axes of fixed
  handed = (mt.x × mt.y)·mt.z ; tx = handed<0 ? −fx : fx
  moving.transformation = axes(mt.origin, tx·sx, fy·sy, fz·sz)
  then translate by (old_world_center − new_world_center)   # centre from 8 local-bounds corners
  ```
- **Projected intervals** (`:668-778`): the 8 transformed local-bounds corners dotted with the fixed piece's
  unit axes give `fi`, `mi` = `{x:[x0,x1], y:[y0,y1], z:[z0,z1]}`. Deltas are converted back with
  `ax·dx + ay·dy + az·dz`. In that frame front = −Y, bottom = −Z.
- **Smart snap** (`:299-328`, same context, no gap):
  - Parallelize first; `auto` picks the smallest `|gap|` among the six faces.
  - left: `(fi.x0−mi.x1, fi.y0−mi.y0, fi.z0−mi.z0)`; right: `(fi.x1−mi.x0, fi.y0−mi.y0, fi.z0−mi.z0)`.
  - front: `(0, fi.y0−mi.y1, 0)`; back: `(0, fi.y1−mi.y0, 0)`; bottom: `(0,0,fi.z0−mi.z1)`; top: `(0,0,fi.z1−mi.z0)`.
- **Chain placement** (`place_entity_after!`, `:519-555`): parallelize, `g = gap_mm`.

| dir | dx | dy | dz |
|---|---|---|---|
| right | fi.x1+g−mi.x0 | fi.y0−mi.y0 | fi.z0−mi.z0 |
| left | fi.x0−g−mi.x1 | fi.y0−mi.y0 | fi.z0−mi.z0 |
| front | fi.x0−mi.x0 | fi.y0−g−mi.y1 | fi.z0−mi.z0 |
| back | fi.x0−mi.x0 | fi.y1+g−mi.y0 | fi.z0−mi.z0 |
| top | fi.x0−mi.x0 | fi.y0−mi.y0 | fi.z1+g−mi.z0 |
| bottom | fi.x0−mi.x0 | fi.y0−mi.y0 | fi.z0−g−mi.z1 |

- **Chain state:** `@chain_start`, `@chain_last`, `@chain_direction` (right), `@chain_gap_mm` (≥0),
  `@chain_auto_enabled`, `@chain_members` (keyed by pid), `@chain_count`, `@chain_status`.
  - **AUTO:** selecting a new non-member entity in the same context places it after `@chain_last`
    (undo op 'Component Controller - AUTO Varg').
  - **place_next:** chain last + the selection, or 2 selected items.
  - **arrange:** in selection order.
  - Direction labels: MAJTAS (left), DJATHTAS (right), PARA (front), MBRAPA (back), LART (up), POSHTE (down).
- **Join** (`:273-297`): `add_group(items)` named 'Armendi Assembly'.
- "Same context" means `a.parent == b.parent == active_entities.parent`. Item order is
  `selection.to_a`, which is not click order.

---

## 11. ARMENDI PROJECT & OFFER PRO v0.7.0 (`modules\armendi_project_offer_pro\`)

### 11.1 Scope, commands, persistence

- A small CRM: projects (linked .skp + preview), clients, a product catalogue, offers, payments, a client
  ledger ("kartela") and printable HTML. **No model geometry is read**, so there is no m²/lm/material
  take-off; every price is typed or copied from a product.
- Commands (`:839-871`):
  - "ARMENDI PROJECT & OFFER PRO" (status "Hap qendrën e projekteve dhe ofertave", open the projects and
    offers centre).
  - "Ruaj projektin aktual" (save the current project; Quick Save).
- **Observers** (`:874-903`): `onPostSaveModel` → `sync_saved_model`. The project whose `skp_path` matches
  gets `updated_at` and a new preview: "Projekti u sinkronizua pas Save." (project synced after Save).
- **HtmlDialog** (`:161-183`): key `ArmendiJetishi_ProjectOfferPro_Main_v070`, 1380×820 (min 1050×620),
  `ui/index.html` + `style.css` + `app.js`.
- **Data** (`:18-159`):
  - Folder `%APPDATA%\ArmendiOfferPro` (`~/.local/share/ArmendiOfferPro` elsewhere), with `media/{designs,
    products,logos,projects}`, `prints`, `backups`.
  - `database.json` is written atomically via `.tmp` + `mv`. Before the first save of each day the current
    file is copied to `backups/database_YYYYMMDD.json`.
  - `default_db = {settings{company_name:'Kompania ime' (my company), address, phone, email, currency:'€',
    logo_path}, clients[], products[], offers[], payments[], projects[]}`. On load, `settings` is merged one
    level deep.
  - Legacy import from `%APPDATA%\ArmendJetishi\AJ_Project_Offer_Manager_PRO\database.json` runs on every load
    (de-duplicated by code or path).
- **Schemas** (`id` = UUID, ISO timestamps):
  - client `{name, company, phone, email, address, notes}`
  - product `{name, code, category, price, unit, description, image_path}`
  - project `{project_code, legacy_project_id?, name, client_id, location, status, notes, skp_path,
    preview_path, created_at, updated_at}`
  - offer `{number, date, valid_until, status, project_id, client_id, title, items[{product_id, name,
    description, image_path, qty, unit, price, discount, line_total}], design_image, global_discount, vat,
    advance, notes, subtotal, vat_amount, total, balance}`
  - payment `{number, client_id, offer_id, amount, date, type, method, reference, note}`
- **Numbering** (`:456-460`, `:631-641`): yearly max + 1. `OF-{yyyy}-%04d` (offer), `FP-{yyyy}-%04d`
  (payment slip, "fletëpagesë"), `PRJ-{yyyy}-%05d` (project).

### 11.2 Pricing (`normalize_offer`, `:604-629`; JS `recalc`, `app.js:18`)

```
line_total = round2(qty · price · (1 − clamp(discount,0,100)/100))
subtotal   = Σ line_total
discounted = subtotal · (1 − clamp(global_discount,0,100)/100)
vat_amount = discounted · clamp(vat,0,100)/100          # TVSH, default 0, per offer (no fixed 18 %)
total      = discounted + vat_amount ;  advance = max(advance,0) ;  balance = total − advance
(all stored round2; number(): trim, ',' → '.', Float, failure → 0)
```

- JS does not round line totals and does not clamp VAT or advance, so it can disagree with Ruby on screen.
- Money format: `'%.2f {currency}'`, no thousands separator.
- Units: copë (piece, default), m², m, set, orë (hour).
- Defaults: offer validity = today + 15 days. Offer statuses: Draft, Dërguar (sent), Pranuar (accepted),
  Refuzuar (rejected). Project statuses: Në punë (in progress), Ofertim (quoting), Aprovuar (approved),
  Prodhim (production), Montim (installation), Përfunduar (finished), Arkivuar (archived).
- Payment types: Avans (advance), Pagesë (payment), Kthim (refund). Methods: Cash, Bankë (bank), Kartë
  (card), Tjetër (other).
- **Ledger:**
  - UI: `paid = Σ advances + Σ payments` (a refund counts negative); `balance = offered − paid`.
  - Print (`:760-782`): each offer is a debit, its advance and each payment are credits, a refund is a debit.

### 11.3 Callbacks and outputs (`:185-401`, `:670-837`)

- Ruby → JS: `AOP.receiveState(db + next_offer_number, next_payment_number, next_project_code, today,
  current_model_path/title, current_project_id, message)`, plus `AOP.notify`, `onProductImage`,
  `onLogoPicked`, `onDesignCaptured`.
- JS → Ruby:
  - ready, get_state
  - save/delete_client, save/delete_product, pick_product_image, pick_logo
  - `capture_design` (`write_image` 1800×1200, quality 0.92)
  - save/duplicate/delete/print_offer
  - save/delete/print_payment, print_client_card
  - quick_save_current_project, save_project, save_project_as
  - open_project (`Sketchup.open_file`)
  - duplicate_project (copies to `{base}_COPY{n}.skp`)
  - remove_project (record only)
  - refresh_project_preview (1200×760), save_settings, open_data_folder
- Validation: an offer needs a client ("Zgjidh klientin.", choose the client) and at least one line ("Shto të
  paktën një pozicion.", add at least one line). Deletes do not cascade.
- **Project save** (`:483-558`):
  - Save As opens `UI.savepanel` → `model.save`.
  - If an existing record points to a different .skp than the open model, its `skp_path` is not re-linked.
  - `safe_filename` replaces `\/:*?"<>|`, max 100 characters.
- **Prints** (A4 HTML in `prints/`, button "Printo / Ruaj PDF" (print / save PDF) → `window.print()`,
  `@page A4 margin 0`, ink `#244663`):
  - Offer "OFERTË": company header with logo; Klienti (client); Projekti (project); Pozicionet table (#,
    Përshkrimi = description with image, Sasia = qty, Çmimi = price, Zbritja = discount, Totali = total);
    totals Nëntotali (subtotal), Zbritja globale (global discount, **prints "-" instead of the amount**),
    TVSH (VAT), TOTALI, Avansi (advance), Mbetja (balance due); design image; Shënime/Kushtet (notes/terms);
    two signatures.
  - Client ledger "KARTELA E KLIENTIT": Debit / Kredit / Bilanci (balance) and the history table.
  - Payment slip "FLETËPAGESË": "Shuma e pranuar" (amount received); signatures Paguesi (payer) and
    Arkëtari (cashier).
  - No CSV or native PDF.

---

## 12. Attribute dictionaries and preference sections (index)

| Owner | Dictionary / section | Where | Key items |
|---|---|---|---|
| Suite | prefs `AJ_STUDIO_PRO_V110`, `AJStudioPro` | write_default | rgb_activity_loader_pin; icon_style, blue_toolbar_migration_1854 |
| Floor | `AJ_FLOOR_STUDIO_PRO` | floor and skirting groups, units, cut groups | §3.8 |
| Wall Decor | `AJ_WALL_DECOR` | decor group | §4.5 |
| Radius | `AJ_RADIUS_PANEL_PRO`, `AJ_CABINET_PART` | cabinet root, parts | §5.5 |
| Lavaman | `armendi_jetishi_aj_lavaman_pro` (attrs + prefs); reads `AJ_CABINET_SYSTEM`, `AJ_CABINET_PART` | sink instance | §6 |
| Architect | `ArmendiArchitectPro` (attrs + prefs) | wall, slab, opening instances | §7 |
| Wall Layout | `armendi_wall_layout_pro` | model (wall_pid, settings, live_dimensions); `is_wall` on the wall | §8 |
| Worktop | `ArmendiWorktop`; prefs `armendi_worktop_pro` | worktop group | §9 |
| Controller | none | memory only | §10 |
| Offer | none in the model; `%APPDATA%\ArmendiOfferPro\database.json` | file store | §11 |
| Click Change | none | memory only (`@index`, `@last_pid`) | §2 |

---

## 13. Port notes (checklist)

- [ ] SUITE-01 Rebuild the launcher as an action registry `{key, group, title, desc, icon}` with group filters, search and per-module load status.
- [ ] SUITE-02 Keep group order Cabinet, Floor, Decor, Worktop, Controller, Lavaman, Architect, Wall Layout, Offer, Cabinet Extra.
- [ ] SUITE-03 Isolate module failures: a broken module shows an error status and the rest still load.
- [ ] SUITE-04 Icon themes gold/mono/blue/glass/classic, with fallback chain style → style-without-`cab_` → themed_icons.
- [ ] SUITE-05 Global progress/activity bar (start 12%, working 56%, done 100%, reset after 1.15 s; red on error).
- [ ] SUITE-06 License strip reads the Cabinet license manager (types permanent/365/30/7). Re-implement as a shared licensing service.
- [ ] SUITE-07 Drop the NullToolbar trick; one app shell hosts every module.
- [ ] CC-01 Model families as ordered lists; the same command on the same object cycles `(i+1) % n`, a new object resets to 0.
- [ ] CC-02 A swap keeps the old instance's transform with no rescale; with nothing selected, start interactive placement.
- [ ] CC-03 The `models\` folder is missing from the archive; source or replace the 300+ CLC2 assets before porting.
- [ ] FLR-01 Port FaceData: Newell normal, longest-edge x-axis, loops with holes, hole-aware triangulation (ear clipping for 4-point).
- [ ] FLR-02 Port all 27 pattern names. Fix grid rotation (rotate anchors back), the quarter-turn and bookmatch pivots, the herringbone lattice `(l+g)√2×(w+g)√2`, and chevron mitres plus gap.
- [ ] FLR-03 Replace per-triangle Sutherland–Hodgman with a polygon boolean against the room polygon with holes, so each cut tile is one piece.
- [ ] FLR-04 Keep the full-piece threshold 0.9995, the limits 5000 real / 1200 preview, and proxy mode.
- [ ] FLR-05 Keep the stats and cost formulas exactly (auto waste, max with manual, boxes ceil, purchased, piece/box/m² pricing, labour on net).
- [ ] FLR-06 Optimizer: 5 start offsets, rank by waste asc then min-edge desc, top 3.
- [ ] FLR-07 Write UVs aligned to each piece for cut tiles; texture size = one tile.
- [ ] FLR-08 Implement `expansion_gap_mm` (inward offset) and a `minimum_edge_mm` warning; both are stored but unused today.
- [ ] FLR-09 Skirting: the 12 profiles as `[t,z]` fractions, sweep with mitred corners, side A/B, offsets. Add door gaps and report linear metres.
- [ ] FLR-10 Migrate library.json (365 presets) and custom presets/textures; keep the preset schema.
- [ ] FLR-11 HTML report with layout SVG, cut list, cost; persist source, params and stats so floors stay rebuildable.
- [ ] DEC-01 Port the wall-frame rule (u horizontal, v = Z projected) and the slat count/pitch/centering formulas.
- [ ] DEC-02 Make `trim_last` actually trim, and subtract openings from the area.
- [ ] DEC-03 Implement the stored-but-ignored features: pattern, angle and margins for tiles, real flute profile, perforation holes Ø12 at 32×32.
- [ ] DEC-04 Coerce config numbers (the old UI sent strings and turned a 0 gap into 15).
- [ ] DEC-05 Migrate the 160-entry library and SVG thumbnails; CSV cut list and HTML cost report formulas.
- [ ] RAD-01 Corner mode: rounded-rect profile with 48 segments per 90°, max r = min(u,v)/2.
- [ ] RAD-02 Vertical mode: shared centre from the real front and side planes; curved front = straight run + πr/2 arc; developed length for fabrication.
- [ ] RAD-03 Keep the locked 4 mm gap measured from the end of the curve to the side start (side trimmed to front_plane ± (r+4)).
- [ ] RAD-04 Bend only the front rails (concentric, inner radius ≥ 0.5 mm); rear rails stay straight.
- [ ] RAD-05 FIX variant: bent side with optional return and square doors; packages side_only / side_tb / side_tb_shelves.
- [ ] RAD-06 Part detection by role attribute, then Albanian/English name regexes, then geometry heuristics; keep the thresholds (60/80/70/220/180).
- [ ] RAD-07 Check the left-corner polygon ordering for self-crossing; respect the UI gap value or remove the field.
- [ ] RAD-08 A3/A4 shop drawing with the 7 views, parts table and pre-production checklist.
- [ ] SNK-01 This is a library + placement + cut-out tool, not a parametric sink builder. Decide whether to add a builder as new scope.
- [ ] SNK-02 Library folder scan (≤500), preview lookup order, thumbnail cache keyed by SHA1(path|mtime|size).
- [ ] SNK-03 Dimension editor with keep-ratio; non-uniform scale about the anchor; fallback margin divided by the axis scale.
- [ ] SNK-04 Mount plane by z-clustering (2 mm, 52% span); cut-out priority AJ_CUTOUT → inner loop → inset rim.
- [ ] SNK-05 Auto-orient to the nearest cabinet front (score horizontal + 0.2·|dz|, ≤1800 mm); Q adds 90° steps.
- [ ] SNK-06 Worktop cut as a through-hole of measured thickness, with a boolean fallback; store sink attributes.
- [ ] ARC-01 Walls drawn from a reference face line, thickness to the left/right; exact length prompt; 18 px endpoint snap and lock.
- [ ] ARC-02 Store the centre line, the reference line and openings_json; keep legacy 'center' walls readable.
- [ ] ARC-03 Openings by grid-cell rebuild (or a real boolean); bounds checks 1 mm from the ends; 0.5 mm overlap tolerance.
- [ ] ARC-04 Opening model fitting: auto axis detection by log aspect ratio, scale to W×H (depth to the wall if fit_depth), flip/reverse, bottom-centre anchor.
- [ ] ARC-05 Floor and ceiling slabs extruded downward from their reference level; add room polygons, corner joins and dimensions as new scope.
- [ ] ARC-06 Fix the shared door/window size prefs; link opening instances to their wall so they can be edited.
- [ ] WL-01 Wall frame from a face or instance; fix diagonal Architect walls by using the stored p1/p2 direction.
- [ ] WL-02 Component filter: furniture and structural tokens, scan depth 1200 mm, 2 mm tolerance, sorted by u.
- [ ] WL-03 Gap sweep with the band rule, used/free totals, filler warning below 30 mm, collisions (add a depth check).
- [ ] WL-04 Align left/right/center/floor/ceiling/after-last with snap gap; distribute evenly flush to both ends.
- [ ] WL-05 Filler suggestions from the 14 standard widths (single ±1 mm, pair ±10 mm, max 3).
- [ ] WL-06 Live dimensions overlay on the camera side with the colour scheme; elevation SVG; stop the timer refresh from clobbering settings inputs.
- [ ] WT-01 Presets compact/granite/quartz/board40/custom with the clamps depth 50–2000, thickness 2–150, radius 0–75.
- [ ] WT-02 2-point run: the line is the front edge, depth to the left (flip option), optional 10-segment top-front round-over.
- [ ] WT-03 4-point free slab extruded upward; store the attributes and the dimensioned name.
- [ ] WT-04 New scope if wanted: cabinet-driven runs, overhangs, mitre/butt joints, sink and hob cut-outs (reuse SNK-06), upstands, edging.
- [ ] CTL-01 Selection-driven panel for 1..50 items; track click order explicitly (selection order is not reliable).
- [ ] CTL-02 World-axis move with step 10 mm; rotation about the instance origin by 90° (consider the bbox centre).
- [ ] CTL-03 Align by world AABB (9 modes); snap and chain in the fixed piece's oriented frame after parallelize.
- [ ] CTL-04 Parallelize keeps scale and handedness and re-centres on the old world centre.
- [ ] CTL-05 Chain table (6 directions with gap, aligning fronts, bottoms and left sides); AUTO mode places each newly selected item after the last one.
- [ ] CTL-06 Join two items into 'Armendi Assembly'; one undo step per operation.
- [ ] OFR-01 Port the JSON store (clients, products, projects, offers, payments, settings), atomic write, daily backup and legacy import.
- [ ] OFR-02 Numbering OF-/FP-yyyy-NNNN and PRJ-yyyy-NNNNN as yearly max + 1.
- [ ] OFR-03 Pricing exactly as `normalize_offer`; use the same rounding and clamping on client and server.
- [ ] OFR-04 Print the global discount amount (currently "-"); add thousands formatting and currency in labels.
- [ ] OFR-05 Ledger debit/credit rules (advances and payments are credits, refunds are debits); A4 offer, ledger and payment-slip templates.
- [ ] OFR-06 Projects link to a design file plus preview image; replace SketchUp save/open/screenshot with app equivalents.
- [ ] OFR-07 Optional new scope: derive offer lines from model quantities (floor m², skirting lm, worktop, cabinets), which the old tool never did.
- [ ] OFR-08 Add cascade or orphan handling on delete.
